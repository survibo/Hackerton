// K-Startup 공식 오픈API (공공데이터포털 15125364) 수집기.
// 응답은 공고 번호 내림차순이므로, 기간 안의 공고가 더 나오지 않으면 멈춘다.
import type { RawNotice } from '../extract/extractor.js';

const OPERATION = 'getAnnouncementInformation02';
const PER_PAGE = 200;
const MAX_PAGES = 40;

export const KSTARTUP = { id: 'kstartup', name: 'K-Startup', url: 'https://www.k-startup.go.kr' };

const toIsoDate = (yyyymmdd: string | null) =>
  (yyyymmdd && /^\d{8}$/.test(yyyymmdd) ? `${yyyymmdd.slice(0, 4)}-${yyyymmdd.slice(4, 6)}-${yyyymmdd.slice(6)}` : null);

// 돈이 지급되는 사업이 주로 속한 분류. 오래된 공고는 이 분류만 수집한다.
const FUNDING_CATEGORIES = ['사업화', '정책자금', '기술개발(R&D)', '융자ㆍ보증', '글로벌', '판로ㆍ해외진출'];
export const isFundingCategory = (notice: RawNotice) => FUNDING_CATEGORIES.includes(notice.category ?? '');

const splitList = (value: string | null) =>
  (value ? value.split(',').map((part) => part.trim()).filter(Boolean) : null);

// API의 지역 값 중 표준 시도명과 다른 것
const REGION_ALIASES: Record<string, string[]> = { 전남광주: ['전남', '광주'] };
const normalizeRegions = (value: string | null) =>
  splitList(value)?.flatMap((region) => REGION_ALIASES[region] ?? [region]) ?? null;

async function fetchPage(page: number): Promise<Record<string, string | null>[]> {
  const url = new URL(`${process.env.KSTARTUP_BASE_URL}/${OPERATION}`);
  url.searchParams.set('serviceKey', process.env.DATA_GO_KR_KEY ?? '');
  url.searchParams.set('page', String(page));
  url.searchParams.set('perPage', String(PER_PAGE));
  url.searchParams.set('returnType', 'json');

  const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`K-Startup API 실패 ${response.status}`);
  return (await response.json()).data ?? [];
}

/** API 한 건 → 정규화된 공고. API가 구조화해 준 조건(지역, 업력, 연령)을 그대로 쓴다. */
export function toNotice(row: Record<string, string | null>): RawNotice {
  return {
    id: `kstartup-${row.pbanc_sn}`,
    source: KSTARTUP.name,
    title: row.biz_pbanc_nm?.trim() ?? '',
    org: row.pbanc_ntrp_nm,
    category: row.supt_biz_clsfc?.replace(/&amp;/g, '&') ?? null,
    url: row.detl_pg_url ?? KSTARTUP.url,
    applyStart: toIsoDate(row.pbanc_rcpt_bgng_dt),
    applyEnd: toIsoDate(row.pbanc_rcpt_end_dt),
    conditions: {
      forStartups: null,
      regions: normalizeRegions(row.supt_regin),
      stages: splitList(row.biz_enyy),
      ageBands: splitList(row.biz_trgt_age),
      industries: null,
    },
    supportType: null,
    maxAmountKrw: null,
    evidence: {},
    text: [
      `공고명: ${row.biz_pbanc_nm}`,
      `지원 분야: ${row.supt_biz_clsfc}`,
      `신청 대상 구분: ${row.aply_trgt}`,
      `신청 대상: ${row.aply_trgt_ctnt}`,
      row.aply_excl_trgt_ctnt && `제외 대상: ${row.aply_excl_trgt_ctnt}`,
      `공고 내용: ${row.pbanc_ctnt}`,
      row.support_ctnt && `지원 내용: ${row.support_ctnt}`,
    ].filter(Boolean).join('\n'),
  };
}

/** 최신 공고 1페이지만 가져온다(기간 필터 없음). 새 공고 확인용. */
export async function fetchLatestNotices(): Promise<RawNotice[]> {
  return (await fetchPage(1)).map(toNotice);
}

/** 접수 마감일이 since(YYYY-MM-DD) 이후인 공고를 모두 가져온다. */
export async function fetchNoticesSince(since: string): Promise<RawNotice[]> {
  const notices: RawNotice[] = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const inWindow = (await fetchPage(page)).map(toNotice).filter((notice) => notice.applyEnd && notice.applyEnd >= since);
    if (inWindow.length === 0) break;
    notices.push(...inWindow);
  }
  return notices;
}
