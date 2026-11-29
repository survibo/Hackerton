// DB 접근. Supabase에 service_role 키로 접속하므로 이 파일의 함수는 서버에서만 쓴다.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { TRACK_STATUS } from '../shared/constants.js';
import { normalizeProfile } from '../shared/profile.js';
import type { AlertEntry, Check, Notice, Plan, Profile, SourceStatus, TrackStatus, Verdict } from '../shared/types.js';
import type { Answers, RequirementRule, RequirementRules } from './domain/requirements.js';
import type { Tracked } from './domain/tracking.js';
import { EXTRACTION_VERSION } from './extract/schema.js';
import { guardByTitle } from './extract/titleGuard.js';

let client: SupabaseClient | null = null;

export function db(): SupabaseClient {
  if (client) return client;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY 환경 변수가 필요합니다');
  client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

/** Supabase 응답에서 오류를 예외로 바꾸고 데이터만 꺼낸다. */
function unwrap<T>({ data, error }: { data: T; error: { message: string } | null }): T {
  if (error) throw new Error(`DB 오류: ${error.message}`);
  return data;
}

const PAGE = 1000; // Supabase가 한 번에 돌려주는 최대 행 수

// ── 공고 ─────────────────────────────────────────────────────────────

const toNotice = (row: any): Notice => ({
  id: row.id,
  source: row.source,
  title: row.title,
  org: row.org,
  category: row.category,
  url: row.url,
  applyStart: row.apply_start,
  applyEnd: row.apply_end,
  conditions: row.conditions,
  supportType: row.support_type,
  maxAmountKrw: row.max_amount_krw,
  evidence: row.evidence,
});

/** 저장할 때만 쓰는 형태: 추출에 쓴 본문을 함께 남긴다. 화면으로는 내려보내지 않는다. */
export type StoredNotice = Notice & { body?: string };
const NOTICE_COLUMNS = 'id, source, title, org, category, url, apply_start, apply_end, conditions, support_type, max_amount_krw, evidence';

const toNoticeRow = (notice: StoredNotice) => ({
  id: notice.id,
  source: notice.source,
  title: notice.title,
  org: notice.org,
  category: notice.category,
  url: notice.url,
  apply_start: notice.applyStart,
  apply_end: notice.applyEnd,
  conditions: notice.conditions,
  support_type: notice.supportType,
  max_amount_krw: notice.maxAmountKrw,
  evidence: notice.evidence ?? {},
  extraction_version: EXTRACTION_VERSION,
  ...(notice.body ? { body: notice.body } : {}),
});

const NOTICE_CACHE_MS = 60_000;
const LOOKBACK_DAYS = 400; // 리포트의 가장 긴 조회 기간(365일)보다 조금 넉넉하게
let noticeCache: { at: number; list: Notice[] } | null = null;

/**
 * 리포트에 쓰는 공고 전체 (마감일이 있고 최근 약 1년 안에 마감했거나 접수 중인 것). 제목 검사까지 적용한 상태다.
 * 요청마다 수천 건을 읽지 않도록 잠시 기억해 두고, 이 인스턴스가 공고를 저장하면 바로 버린다.
 */
export async function loadNotices(): Promise<Notice[]> {
  if (noticeCache && Date.now() - noticeCache.at < NOTICE_CACHE_MS) return noticeCache.list;
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86_400_000).toISOString().slice(0, 10);
  const rows: any[] = [];
  for (let from = 0; ; from += PAGE) {
    const page = unwrap(await db().from('notices').select(NOTICE_COLUMNS).gte('apply_end', since).order('id').range(from, from + PAGE - 1));
    rows.push(...page!);
    if (page!.length < PAGE) break;
  }
  noticeCache = { at: Date.now(), list: rows.map(toNotice).map(guardByTitle) };
  return noticeCache.list;
}

export async function countNotices(): Promise<number> {
  const { count, error } = await db().from('notices').select('id', { count: 'exact', head: true });
  if (error) throw new Error(`DB 오류: ${error.message}`);
  return count ?? 0;
}

export async function saveNotices(notices: StoredNotice[]): Promise<void> {
  for (let from = 0; from < notices.length; from += 500) {
    unwrap(await db().from('notices').upsert(notices.slice(from, from + 500).map(toNoticeRow)));
  }
  noticeCache = null;
}

/** 주어진 id 가운데 현재 추출 버전으로 이미 저장된 것. */
export async function knownNoticeIds(ids: string[]): Promise<Set<string>> {
  const known = new Set<string>();
  for (let from = 0; from < ids.length; from += 200) {
    const rows = unwrap(await db().from('notices').select('id').in('id', ids.slice(from, from + 200)).eq('extraction_version', EXTRACTION_VERSION));
    for (const row of rows!) known.add(row.id);
  }
  return known;
}

// ── 사용자 ───────────────────────────────────────────────────────────

export interface Subscriber {
  userId: string;
  email: string | null;
  profile: Profile | null;
  facts: Record<string, boolean>;
  plan: Plan;
  notifyEmail: boolean;
  /** 푸시 알림(ntfy)을 켠 계정의 전용 토픽 */
  ntfyTopic: string | null;
  lastVisitAt: string | null;
  previousVisitAt: string | null;
}

const toSubscriber = (row: any): Subscriber => ({
  userId: row.user_id,
  email: row.email,
  profile: normalizeProfile(row.profile),
  facts: row.facts ?? {},
  plan: row.plan,
  notifyEmail: row.notify_email,
  ntfyTopic: row.ntfy_topic ?? null,
  lastVisitAt: row.last_visit_at,
  previousVisitAt: row.previous_visit_at,
});

/** 로그인한 사용자의 행을 돌려준다. 처음 온 사용자면 만든다. */
export async function ensureSubscriber(userId: string, email: string | null): Promise<Subscriber> {
  const existing = unwrap(await db().from('profiles').select('*').eq('user_id', userId).maybeSingle());
  if (existing) return toSubscriber(existing);
  const created = unwrap(await db().from('profiles').upsert({ user_id: userId, email }).select('*').single());
  return toSubscriber(created);
}

export async function updateSubscriber(
  userId: string,
  change: Partial<{ profile: Profile; facts: Record<string, boolean>; notify_email: boolean; ntfy_topic: string | null; last_visit_at: string; previous_visit_at: string; plan: Plan; paid_order: string | null }>,
): Promise<void> {
  unwrap(await db().from('profiles').update(change).eq('user_id', userId));
}

/** 환불된 결제 번호로 유료가 된 계정을 무료로 되돌린다. 되돌린 계정 수를 돌려준다. */
export async function revokePaidOrder(merchantUid: string): Promise<number> {
  const rows = unwrap(await db().from('profiles').update({ plan: 'free', paid_order: null }).eq('paid_order', merchantUid).select('user_id'));
  return rows!.length;
}

/** 회사 정보를 입력한 모든 사용자. 새 공고가 뜨면 이 사람들마다 따로 판정한다. */
/** 이메일 알림은 유료 플랜 전용이다. 유료이고 메일 알림을 켠 계정이면 받을 주소, 아니면 null */
export const emailRecipient = (subscriber: Subscriber): string | null =>
  (subscriber.plan === 'paid' && subscriber.notifyEmail ? subscriber.email : null);

export async function listSubscribers(): Promise<Subscriber[]> {
  const rows = unwrap(await db().from('profiles').select('*').not('profile', 'is', null));
  return rows!.map(toSubscriber);
}

// ── 담은 공고 · 확인 결과 ────────────────────────────────────────────

export async function loadTracked(userId: string): Promise<Tracked> {
  const rows = unwrap(await db().from('tracked_notices').select('notice_id, status, reminded').eq('user_id', userId));
  return Object.fromEntries(rows!.map((row) => [row.notice_id, { status: row.status as TrackStatus, reminded: row.reminded ?? [] }]));
}

/** 모든 사용자의, 담아 두고 아직 신청하지 않은("관심") 공고 (재알림용). */
export async function loadAllWatching(): Promise<Map<string, Tracked>> {
  const rows = unwrap(await db().from('tracked_notices').select('user_id, notice_id, status, reminded').eq('status', TRACK_STATUS.WATCHING).limit(10_000));
  const byUser = new Map<string, Tracked>();
  for (const row of rows!) {
    const tracked = byUser.get(row.user_id) ?? {};
    tracked[row.notice_id] = { status: row.status, reminded: row.reminded ?? [] };
    byUser.set(row.user_id, tracked);
  }
  return byUser;
}

/** status가 null이면 담은 것을 뺀다. 이미 담은 공고는 상태만 바꾼다. */
export async function setTracked(userId: string, noticeId: string, status: TrackStatus | null): Promise<void> {
  const table = db().from('tracked_notices');
  if (status === null) unwrap(await table.delete().eq('user_id', userId).eq('notice_id', noticeId));
  else unwrap(await table.upsert({ user_id: userId, notice_id: noticeId, status }));
}

export async function markReminded(userId: string, noticeId: string, reminded: number[]): Promise<void> {
  unwrap(await db().from('tracked_notices').update({ reminded }).eq('user_id', userId).eq('notice_id', noticeId));
}

/** 공고 id → (조건 문장 키 → 해당 여부) */
export async function loadAnswers(userId: string): Promise<Record<string, Answers>> {
  const rows = unwrap(await db().from('requirement_answers').select('notice_id, requirement_key, met').eq('user_id', userId));
  const byNotice: Record<string, Answers> = {};
  for (const row of rows!) (byNotice[row.notice_id] ??= {})[row.requirement_key] = row.met;
  return byNotice;
}

/** met이 null이면 확인을 되돌린다. */
export async function setAnswer(userId: string, noticeId: string, key: string, met: boolean | null): Promise<void> {
  const table = db().from('requirement_answers');
  if (met === null) unwrap(await table.delete().eq('user_id', userId).eq('notice_id', noticeId).eq('requirement_key', key));
  else unwrap(await table.upsert({ user_id: userId, notice_id: noticeId, requirement_key: key, met }));
}

// ── 추가 조건 연결 규칙 ──────────────────────────────────────────────

const RULES_CACHE_MS = 10 * 60_000;
let rulesCache: { at: number; rules: RequirementRules } | null = null;

export async function loadRules(): Promise<RequirementRules> {
  if (rulesCache && Date.now() - rulesCache.at < RULES_CACHE_MS) return rulesCache.rules;
  const rows = unwrap(await db().from('requirement_rules').select('key, fact, expect').not('fact', 'is', null).limit(10_000));
  rulesCache = { at: Date.now(), rules: Object.fromEntries(rows!.map((row) => [row.key, { fact: row.fact, expect: row.expect }])) };
  return rulesCache.rules;
}

/** 분류를 마친 문장 키 전부 (연결되지 않은 것 포함). */
export async function loadSeenRuleKeys(): Promise<Set<string>> {
  const keys = new Set<string>();
  for (let from = 0; ; from += PAGE) {
    const page = unwrap(await db().from('requirement_rules').select('key').order('key').range(from, from + PAGE - 1));
    for (const row of page!) keys.add(row.key);
    if (page!.length < PAGE) break;
  }
  return keys;
}

export async function saveRules(entries: { key: string; rule: RequirementRule | null }[]): Promise<void> {
  const rows = entries.map(({ key, rule }) => ({ key, fact: rule?.fact ?? null, expect: rule?.expect ?? null }));
  for (let from = 0; from < rows.length; from += 500) unwrap(await db().from('requirement_rules').upsert(rows.slice(from, from + 500)));
  rulesCache = null;
}

// ── 알림 내역 ────────────────────────────────────────────────────────

export interface NewAlert {
  userId: string;
  source: string;
  noticeTitle: string;
  url: string;
  headline: string;
  verdict: Verdict | null;
  checks: Check[];
  notified: boolean;
}

export async function saveAlerts(alerts: NewAlert[]): Promise<void> {
  if (alerts.length === 0) return;
  unwrap(await db().from('alerts').insert(alerts.map((alert) => ({
    user_id: alert.userId,
    source: alert.source,
    notice_title: alert.noticeTitle,
    url: alert.url,
    headline: alert.headline,
    verdict: alert.verdict,
    checks: alert.checks,
    notified: alert.notified,
  }))));
}

export async function listAlerts(userId: string, limit = 50): Promise<AlertEntry[]> {
  const rows = unwrap(await db().from('alerts').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(limit));
  return rows!.map((row) => ({
    id: row.id,
    at: row.created_at,
    source: row.source,
    noticeTitle: row.notice_title,
    url: row.url,
    headline: row.headline,
    verdict: row.verdict,
    checks: row.checks,
    notified: row.notified,
  }));
}

export async function countAlertsSince(userId: string, since: string): Promise<number> {
  const { count, error } = await db().from('alerts').select('id', { count: 'exact', head: true }).eq('user_id', userId).gt('created_at', since);
  if (error) throw new Error(`DB 오류: ${error.message}`);
  return count ?? 0;
}

// ── 수집 출처 상태 ───────────────────────────────────────────────────

export interface SourceState {
  id: string;
  seenIds: string[] | null;
  lastCheckedAt: string | null;
  lastError: string | null;
}

export async function loadSourceStates(): Promise<Map<string, SourceState>> {
  const rows = unwrap(await db().from('source_state').select('*'));
  return new Map(rows!.map((row) => [row.id, { id: row.id, seenIds: row.seen_ids, lastCheckedAt: row.last_checked_at, lastError: row.last_error }]));
}

/** 확인한 시각과 결과를 남긴다. seenIds를 주지 않으면 기존 값을 그대로 둔다. */
export async function saveSourceState(id: string, state: { seenIds?: string[]; lastError: string | null }): Promise<void> {
  unwrap(await db().from('source_state').upsert({
    id,
    last_checked_at: new Date().toISOString(),
    last_error: state.lastError,
    ...(state.seenIds ? { seen_ids: state.seenIds } : {}),
  }));
}

export async function listSourceStatus(sources: { id: string; name: string; url: string }[]): Promise<SourceStatus[]> {
  const states = await loadSourceStates();
  return sources.map(({ id, name, url }) => ({
    id,
    name,
    url,
    lastCheckedAt: states.get(id)?.lastCheckedAt ?? null,
    lastError: states.get(id)?.lastError ?? null,
  }));
}
