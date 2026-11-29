// 새로 발견한 공고를 받아들이는 입구: 조건 추출 → 저장(리포트에 잡히도록) → 알림 발행.
import { createHash } from 'node:crypto';
import { extractConditions } from '../extract/extractor.js';
import { applyExtraction } from '../extract/merge.js';
import { EXTRACTION_VERSION } from '../extract/schema.js';
import { daysBetween } from '../domain/report.js';

const FRESH_DAYS = 2; // 접수 시작이 이보다 오래된 공고는 뒤늦게 수집된 것으로 보고 알림을 울리지 않는다

// 게시판에는 지원사업 공고가 아닌 글(선정 결과, 채용, 입찰, 서식)도 섞여 있다.
// 제목으로 먼저 걸러서 LLM 호출을 아낀다.
const NOTICE_WORDS = /(모집|공고|지원\s*사업|참여\s*기업|참가\s*기업|공모|입주|선발|신청|접수|바우처)/;
const NOT_A_CALL = /(결과|발표|합격|채용|입찰|낙찰|휴무|양식|서식|취소|설문|만족도)/;
export const looksLikeSupportNotice = (title) => NOTICE_WORDS.test(title) && !NOT_A_CALL.test(title);

const shortHash = (text) => createHash('sha1').update(text).digest('hex').slice(0, 12);

/** 게시판 글 → 리포트가 쓰는 공고 형태. */
function boardNotice(post, target, extracted) {
  const { evidence, applyEnd, supportType, maxAmountKrw, ...conditions } = extracted;
  return {
    id: `board-${target.id}-${shortHash(post.id)}`,
    source: target.name,
    title: post.title,
    org: target.name,
    category: '기관 게시판',
    url: post.url,
    applyStart: null,
    applyEnd,
    conditions,
    supportType,
    maxAmountKrw,
    extractionVersion: EXTRACTION_VERSION,
    evidence,
  };
}

/**
 * @param {{alerts: {publish: Function}, kstartupNotices: {add: Function}, boardNotices: {add: Function},
 *          getToday: () => string}} deps
 */
export function createIntake({ alerts, kstartupNotices, boardNotices, getToday }) {
  /** 게시판 감시기가 찾은 글. 본문이 자유 서술이라 조건을 전부 추출한다. */
  async function fromBoardPost(post, target, { silent = false } = {}) {
    if (!looksLikeSupportNotice(post.title)) return;
    try {
      const notice = boardNotice(post, target, await extractConditions(`공고명: ${post.title}\n${post.body}`, getToday()));
      if (target.persist !== false) await boardNotices.add(notice);
      await alerts.publish({ ...notice, sourceName: target.name }, { silent });
    } catch (error) {
      await alerts.publish({ title: post.title, url: post.url, sourceName: target.name, conditions: null }, { silent, error: error.message });
    }
  }

  /** K-Startup 폴러가 찾은 공고. API가 준 구조화 값에 본문 추출 결과를 합친다. */
  async function fromKstartupNotice(notice) {
    const today = getToday();
    const { text, ...merged } = applyExtraction(notice, await extractConditions(notice.text, today));
    await kstartupNotices.add(merged);
    const isFresh = merged.applyStart && daysBetween(merged.applyStart, today) <= FRESH_DAYS;
    await alerts.publish({ ...merged, sourceName: 'K-Startup' }, { silent: !isFresh });
  }

  return { fromBoardPost, fromKstartupNotice };
}
