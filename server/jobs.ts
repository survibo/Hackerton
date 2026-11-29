// 주기 작업: 새 공고 확인(K-Startup, 기업마당, 기관 게시판), 사용자별 판정과 알림, 담은 공고의 마감 전 재알림.
// 서버리스 함수의 실행 시간 안에 끝나도록 한 번에 처리하는 양에 상한을 둔다. 남은 것은 다음 실행에서 이어진다.
import { createHash } from 'node:crypto';
import { APP_NAME, VERDICT } from '../shared/constants.js';
import type { Notice } from '../shared/types.js';
import {
  emailRecipient, knownNoticeIds, listSubscribers, loadAllWatching, loadNotices, loadRules, loadSourceStates, markReminded,
  saveAlerts, saveNotices, saveSourceState, type NewAlert, type SourceState,
} from './db.js';
import { judge } from './domain/eligibility.js';
import { daysBetween } from './domain/report.js';
import { createRequirementResolver } from './domain/requirements.js';
import { dueReminders } from './domain/tracking.js';
import { extractNotice, type RawNotice } from './extract/extractor.js';
import { guardByTitle } from './extract/titleGuard.js';
import { describeAmount, describeDeadline, DISCLAIMER, sendEmail, sendPush } from './notify.js';
import { BIZINFO, fetchNoticesSince as fetchOpenBizinfoNotices } from './sources/bizinfo.js';
import { BOARD_TARGETS, describePage, extractBodyText, fetchHtml, looksLikeSupportNotice, parseBoard, type BoardTarget } from './sources/boards.js';
import { fetchLatestNotices, KSTARTUP } from './sources/kstartup.js';

const NOTICES_PER_RUN = 5; //    공식 API 출처 하나에서 한 번에 추출하는 새 공고 수
const BOARDS_PER_RUN = 3; //     한 번에 확인하는 게시판 수 (확인한 지 가장 오래된 곳부터)
const POSTS_PER_BOARD = 3; //    게시판 하나에서 한 번에 추출하는 새 글 수
const FRESH_DAYS = 2; //         접수 시작이 이보다 오래된 공고는 뒤늦게 수집된 것으로 보고 메일을 보내지 않는다
const MAX_SEEN_IDS = 1000;
const LIST_ATTEMPTS = 3; //      게시판 목록에서 글을 못 찾았을 때 다시 받아 보는 횟수 (처음 포함)

/** 한국 시간 기준 오늘 (YYYY-MM-DD) */
export const today = () => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * 새 공고를 사용자마다 따로 판정해서 알림 내역에 남기고, 모든 조건을 충족한 사람에게만 메일(유료 플랜)과 푸시를 보낸다.
 * 미충족인 사람에게는 아무것도 남기지 않는다.
 * @param silent 기존 글을 처음 수집할 때처럼, 내역에는 남기되 메일은 보내지 않는다
 */
export async function publishNotice(notice: Notice, { silent }: { silent: boolean }): Promise<void> {
  const [subscribers, rules] = await Promise.all([listSubscribers(), loadRules()]);
  const { conditions } = guardByTitle(notice);
  const asOf = today();
  const alerts: NewAlert[] = [];

  for (const subscriber of subscribers) {
    const { verdict, checks } = judge(subscriber.profile!, conditions, createRequirementResolver({ rules, facts: subscriber.facts }));
    if (verdict === VERDICT.FAIL) continue;

    const headline = [`자격 ${verdict}`, describeDeadline(notice.applyEnd, asOf), describeAmount(notice)].filter(Boolean).join(' · ');
    const shouldSend = !silent && verdict === VERDICT.PASS;
    const mailTo = emailRecipient(subscriber);
    const [notified] = await Promise.all([
      shouldSend && mailTo
        ? sendEmail(mailTo, `[${APP_NAME}] ${headline}`, [notice.title, `출처: ${notice.source}`, notice.url, '', DISCLAIMER])
        : false,
      shouldSend && subscriber.ntfyTopic ? sendPush(subscriber.ntfyTopic, headline, notice.title, notice.url) : false,
    ]);
    alerts.push({ userId: subscriber.userId, source: notice.source, noticeTitle: notice.title, url: notice.url, headline, verdict, checks, notified });
  }
  await saveAlerts(alerts);
}

/**
 * 공식 API 출처 하나를 확인한다. 아직 저장하지 않은 공고를 앞에서부터 몇 건만 추출해 저장하고, 남은 것은 다음 실행에서 이어간다.
 */
async function pollApiSource(sourceId: string, fetchCandidates: () => Promise<RawNotice[]>): Promise<{ added: number; failed: number; waiting: number }> {
  try {
    const candidates = await fetchCandidates();
    const known = await knownNoticeIds(candidates.map((notice) => notice.id));
    const fresh = candidates.filter((notice) => !known.has(notice.id));
    const asOf = today();

    const results = await Promise.allSettled(fresh.slice(0, NOTICES_PER_RUN).map(async (raw) => {
      const notice = await extractNotice(raw, asOf);
      await saveNotices([notice]);
      const isFresh = Boolean(notice.applyStart) && daysBetween(notice.applyStart!, asOf) <= FRESH_DAYS;
      await publishNotice(notice, { silent: !isFresh });
    }));
    const failures = results.filter((result) => result.status === 'rejected');
    await saveSourceState(sourceId, { lastError: failures.length ? messageOf(failures[0].reason) : null });
    return { added: results.length - failures.length, failed: failures.length, waiting: Math.max(0, fresh.length - NOTICES_PER_RUN) };
  } catch (error) {
    await saveSourceState(sourceId, { lastError: messageOf(error) });
    throw error;
  }
}

/** K-Startup: 최신 공고 한 페이지(공고 번호 내림차순)를 본다. */
export const pollKstartup = () => pollApiSource(KSTARTUP.id, fetchLatestNotices);

/** 기업마당: 접수 중인 공고 전체를 받아, 접수를 늦게 시작한 것부터 본다. */
export const pollBizinfo = () => pollApiSource(BIZINFO.id, async () =>
  (await fetchOpenBizinfoNotices(today())).sort((a, b) => (b.applyStart ?? '').localeCompare(a.applyStart ?? '')));

const shortHash = (text: string) => createHash('sha1').update(text).digest('hex').slice(0, 12);

/**
 * 게시판 하나를 확인한다. 이미 본 글의 id를 저장해 두고 새 글만 처리한다.
 * 처음 확인하는 게시판은 최신 글 몇 건만 메일 없이 수집하고, 나머지 기존 글은 본 것으로 친다.
 */
async function checkBoard(target: BoardTarget, state: SourceState | undefined): Promise<number> {
  // 일부 기관(TIPA)은 가끔 목록 대신 다른 페이지(영문 메인)를 준다. 글이 안 잡히면 잠깐 뒤 다시 받아 본다.
  let html = '';
  let posts: ReturnType<typeof parseBoard> = [];
  for (let attempt = 0; attempt < LIST_ATTEMPTS && posts.length === 0; attempt += 1) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 1_500));
    html = await fetchHtml(target.url);
    posts = parseBoard(html, target);
  }
  // 글이 하나도 안 잡히면 본 것으로 기록하지 않는다. 빈 기준선이 남으면 다음에 기존 글이 전부 새 글로 잡힌다.
  if (posts.length === 0) throw new Error(`글 목록을 찾지 못했습니다 (페이지 구조가 바뀌었거나 접근이 막혔습니다). ${describePage(html)}`);
  const isFirstVisit = !state?.seenIds;
  const seen = new Set(state?.seenIds ?? []);
  const candidates = posts.filter((post) => !seen.has(post.id) && looksLikeSupportNotice(post.title));
  const picked = candidates.slice(0, POSTS_PER_BOARD); // 목록은 최신순
  // 이번에 처리하지 못한 새 글은 본 것으로 치지 않아, 다음 확인에서 다시 잡힌다.
  const later = new Set(isFirstVisit ? [] : candidates.slice(POSTS_PER_BOARD).map((post) => post.id));
  const asOf = today();
  let lastError: string | null = null;
  let added = 0;

  for (const post of picked.reverse()) { // 오래된 것부터
    try {
      const body = await fetchHtml(post.url).then((html) => extractBodyText(html, target.detailBody)).catch(() => ''); // 실패하면 제목만으로 진행
      const notice = await extractNotice({
        id: `board-${target.id}-${shortHash(post.id)}`,
        source: target.name,
        title: post.title,
        org: target.name,
        category: '기관 게시판',
        url: post.url,
        applyStart: null,
        applyEnd: null,
        conditions: {},
        supportType: null,
        maxAmountKrw: null,
        evidence: {},
        text: `공고명: ${post.title}\n${body}`,
      }, asOf);
      await saveNotices([notice]);
      await publishNotice(notice, { silent: isFirstVisit });
      added += 1;
    } catch (error) {
      lastError = `${post.title}: ${messageOf(error)}`; // 실패한 글도 본 것으로 친다 (같은 글에 추출을 되풀이하지 않는다)
    }
  }

  const seenIds = [...seen, ...posts.map((post) => post.id).filter((id) => !seen.has(id) && !later.has(id))].slice(-MAX_SEEN_IDS);
  await saveSourceState(target.id, { seenIds, lastError });
  return added;
}

/** 확인한 지 가장 오래된 게시판부터 몇 곳을 확인한다. */
export async function watchBoards(): Promise<{ checked: string[]; added: number }> {
  const states = await loadSourceStates();
  const lastChecked = (target: BoardTarget) => states.get(target.id)?.lastCheckedAt ?? '';
  const due = [...BOARD_TARGETS].sort((a, b) => lastChecked(a).localeCompare(lastChecked(b))).slice(0, BOARDS_PER_RUN);

  const added = await Promise.all(due.map((target) =>
    checkBoard(target, states.get(target.id)).catch(async (error) => {
      await saveSourceState(target.id, { lastError: messageOf(error) });
      return 0;
    })));
  return { checked: due.map((target) => target.id), added: added.reduce((sum, count) => sum + count, 0) };
}

/** 담아 두고 아직 신청하지 않은 공고의 마감 7일 전, 1일 전에 메일(유료 플랜)과 푸시를 보낸다. 같은 단계는 한 번만 보낸다. */
export async function sendReminders(): Promise<{ sent: number }> {
  const [notices, watching, subscribers] = await Promise.all([loadNotices(), loadAllWatching(), listSubscribers()]);
  const asOf = today();
  let sent = 0;

  for (const subscriber of subscribers) {
    const tracked = watching.get(subscriber.userId);
    const mailTo = emailRecipient(subscriber);
    const topic = subscriber.ntfyTopic;
    if (!tracked || (!mailTo && !topic)) continue;
    for (const { notice, daysLeft, stage } of dueReminders(tracked, notices, asOf)) {
      const subject = ['담아 둔 공고', daysLeft === 0 ? '오늘 마감' : `마감 D-${daysLeft}`, describeAmount(notice)].filter(Boolean).join(' · ');
      const results = await Promise.all([
        mailTo ? sendEmail(mailTo, `[${APP_NAME}] ${subject}`, [notice.title, notice.url, '', '아직 신청 완료로 표시하지 않았습니다.']) : false,
        topic ? sendPush(topic, subject, notice.title, notice.url) : false,
      ]);
      if (!results.some(Boolean)) continue; // 어느 쪽으로도 못 보냈으면 다음 실행에서 다시 시도한다
      await markReminded(subscriber.userId, notice.id, [...tracked[notice.id].reminded, stage]);
      sent += 1;
    }
  }
  return { sent };
}
