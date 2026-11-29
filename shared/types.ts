// 서버와 화면이 주고받는 데이터의 형태.
import type { DEADLINE_KIND, SUPPORT_TYPE, TRACK_STATUS, VERDICT } from './constants.js';

type ValueOf<T> = T[keyof T];
export type Verdict = ValueOf<typeof VERDICT>;
export type SupportType = ValueOf<typeof SUPPORT_TYPE>;
export type TrackStatus = ValueOf<typeof TRACK_STATUS>;
export type DeadlineKind = ValueOf<typeof DEADLINE_KIND>;
export type Plan = 'free' | 'paid';

/** 회사 프로필. yearsInBusiness가 음수면 예비창업자. industries는 하나 이상이고 하나라도 겹치면 업종을 충족한다. */
export interface Profile {
  region: string;
  industries: string[];
  yearsInBusiness: number;
  ceoAge: number;
}

/** 공고 조건. null은 "공고에서 확인하지 못함". extraRequirements가 undefined면 추가 조건을 추출하지 않은 출처. */
export interface Conditions {
  forStartups?: boolean | null;
  regions?: string[] | null;
  stages?: string[] | null;
  ageBands?: string[] | null;
  industries?: string[] | null;
  extraRequirements?: string[] | null;
}

export interface Evidence {
  target?: string | null;
  industry?: string | null;
  amount?: string | null;
}

export interface Notice {
  id: string;
  /** 출처 이름. 예: K-Startup, 기업마당, 중소벤처기업부 사업공고 */
  source: string;
  title: string;
  org: string | null;
  category: string | null;
  url: string;
  applyStart: string | null; // YYYY-MM-DD
  applyEnd: string | null;
  conditions: Conditions;
  supportType: SupportType | null;
  maxAmountKrw: number | null;
  evidence: Evidence;
}

/** 추가 조건 문장 하나의 해소 상태. by: '내 확인' | '회사 정보' | null */
export interface RequirementState {
  text: string;
  met: boolean | null;
  by: string | null;
}

/** 조건 하나의 판정. reason이 null이면 무료 플랜에서 가려진 것. */
export interface Check {
  name: string;
  verdict: Verdict;
  reason: string | null;
  requirements?: RequirementState[];
}

export interface Judgement {
  verdict: Verdict;
  checks: Check[];
}

export interface ReportItem extends Judgement {
  notice: Notice;
  /** 마감까지 남은 날. 음수면 마감된 지 그만큼 지났다. */
  daysLeft: number;
  /** 같은 사업의 차수 공고를 묶은 건수 */
  rounds?: number;
  /** 조건 하나 차이로 미충족인 경우 그 항목. reason·margin·close는 무료 플랜에서 가려지면 null. */
  gap?: Gap;
  /** 무료 플랜에서 판정 근거가 가려진 항목 */
  locked?: boolean;
}

/** 하나만 어긋난 조건과 그 정도 */
export interface Gap {
  name: string;
  reason: string | null;
  /** 얼마나 어긋났는지. 예: "기준(3년 미만)을 1년 이내로 넘음". 지역·업종처럼 정도를 잴 수 없으면 null */
  margin: string | null;
  /** 근소한 차이인지 (업력 1년 이내, 나이 2세 이내, 예비창업자가 창업만 하면 되는 경우) */
  close: boolean | null;
}

export interface Totals {
  count: number;
  amountKnownCount: number;
  totalMaxAmountKrw: number;
}

export interface ReportGroup {
  count: number;
  /** 보조금만 집계한 값 */
  grant: Totals;
  /** 투자·융자·상금 (있는 유형만) */
  otherCash: (Totals & { type: SupportType })[];
  items: ReportItem[];
}

export interface HeadlineBrief {
  title: string;
  url: string;
  amountKrw: number;
  daysAgo: number;
}

export interface Headline {
  confirmedKrw: number;
  confirmedCount: number;
  maxKrw: number;
  maxCount: number;
  latest?: HeadlineBrief;
  biggest?: HeadlineBrief;
}

export type ReportGroupKey = 'missedFunding' | 'missedConditional' | 'missedOther' | 'open' | 'needsCheck' | 'nearOpen' | 'nearMiss';

export interface Report extends Record<ReportGroupKey, ReportGroup> {
  asOf: string;
  windowDays: number;
  scanned: number;
  headline: Headline;
  /** 최근 12개월, 오래된 달부터 */
  monthly: { month: string; confirmedKrw: number; conditionalKrw: number }[];
}

export interface TrackedItem extends Judgement {
  notice: Notice;
  daysLeft: number;
  status: TrackStatus;
}

export interface DeadlineEntry {
  id: string;
  title: string;
  url: string;
  applyEnd: string;
  daysLeft: number;
  kind: DeadlineKind;
  status: TrackStatus | null;
  supportType: SupportType | null;
  maxAmountKrw: number | null;
}

// ── API ──────────────────────────────────────────────────────────────

/** GET /api/meta */
export interface MetaResponse {
  noticeCount: number;
  sourceCount: number;
  asOf: string;
}

/** POST /api/report 요청. view가 summary면 공고 목록을 빼고 숫자만 받는다 (open은 앞의 3건). */
export interface ReportRequest {
  profile: Profile;
  /** 회사 사실. 로그인하지 않았을 때만 쓴다 (로그인하면 계정에 저장된 값을 쓴다). */
  facts?: Record<string, boolean>;
  windowDays?: number;
  view?: 'summary' | 'full';
}

/** POST /api/report 응답. 로그인하지 않으면 tracked·tracking·deadlines의 담은 공고는 비어 있고 plan은 free. */
export interface ReportResponse extends Report {
  plan: Plan;
  deadlines: DeadlineEntry[];
  tracked: TrackedItem[];
  /** 공고 id → 담은 상태 */
  tracking: Record<string, TrackStatus>;
}

/** GET /api/me (로그인 필요) */
export interface MeResponse {
  email: string | null;
  profile: Profile | null;
  facts: Record<string, boolean>;
  plan: Plan;
  /** 메일 알림 설정값. 실제 발송은 유료 플랜일 때만 한다. */
  notifyEmail: boolean;
  /** 푸시 알림(ntfy)을 켰으면 구독할 주소, 껐으면 null */
  pushUrl: string | null;
  activity: {
    /** 지난 방문 시각 (ISO) */
    since: string | null;
    newAlerts: number;
    trackedCount: number;
    nextDeadlineDays: number | null;
  };
}

/** PUT /api/me — 보낸 항목만 바꾼다. 응답은 { ok: true } */
export interface MeUpdateRequest {
  profile?: Profile;
  facts?: Record<string, boolean>;
  notifyEmail?: boolean;
  /** 푸시 알림을 켜거나 끈다. 켤 때마다 새 구독 주소가 만들어진다. */
  push?: boolean;
}

/** PUT /api/me/tracked/:noticeId — status가 null이면 담은 것을 뺀다. 응답은 { ok: true } */
export interface TrackRequest {
  status: TrackStatus | null;
}

/** PUT /api/me/answers/:noticeId — met이 null이면 확인을 되돌린다. 응답은 { ok: true } */
export interface AnswerRequest {
  requirement: string;
  met: boolean | null;
}

export interface AlertEntry {
  id: number;
  at: string; // ISO
  source: string;
  noticeTitle: string;
  url: string;
  /** 예: "자격 충족 · 마감 D-7 · 보조금 최대 5,000만 원" */
  headline: string;
  verdict: Verdict | null;
  checks: Check[];
  /** 메일을 보냈는지 */
  notified: boolean;
}

export interface SourceStatus {
  id: string;
  name: string;
  url: string;
  lastCheckedAt: string | null;
  lastError: string | null;
}

/** GET /api/alerts (로그인 필요) */
export interface AlertsResponse {
  alerts: AlertEntry[];
  sources: SourceStatus[];
}

/** 오류 응답은 모두 이 형태다 (HTTP 4xx/5xx) */
export interface ErrorResponse {
  error: string;
}
