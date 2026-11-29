// 기업마당 지원사업 공고 (공공데이터포털 15157820) 수집기.
// 중앙부처·지자체·유관기관 공고를 한 번에 준다. 접수 중인 공고만 제공되고, 조건은 구조화되어 있지 않아 본문에서 전부 추출한다.
import type { RawNotice } from '../extract/extractor.js';

const ENDPOINT = 'https://apis.data.go.kr/1421000/bizinfo/pblancBsnsService';
const PER_PAGE = 500;
const MAX_PAGES = 10;

export const BIZINFO = { id: 'bizinfo', name: '기업마당', url: 'https://www.bizinfo.go.kr' };

const stripHtml = (html: string | null) => (html ?? '')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/\s+/g, ' ')
  .trim();

/** "2026-11-24 ~ 2026-12-22" → 시작일과 마감일. "예산 소진 시까지" 같은 값은 둘 다 null. */
function parsePeriod(value: string | null) {
  const match = /(\d{4}-\d{2}-\d{2})\s*~\s*(\d{4}-\d{2}-\d{2})/.exec(value ?? '');
  return match ? { applyStart: match[1], applyEnd: match[2] } : { applyStart: null, applyEnd: null };
}

async function fetchPage(pageNo: number): Promise<{ rows: Record<string, string | null>[]; totalCount: number }> {
  const url = new URL(ENDPOINT);
  url.searchParams.set('serviceKey', process.env.DATA_GO_KR_KEY ?? '');
  url.searchParams.set('dataType', 'json');
  url.searchParams.set('pageNo', String(pageNo));
  url.searchParams.set('numOfRows', String(PER_PAGE));

  const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`기업마당 API 실패 ${response.status}`);
  const { body } = (await response.json()).response;
  return { rows: body.items?.item ?? [], totalCount: body.totalCount ?? 0 };
}

export function toNotice(row: Record<string, string | null>): RawNotice {
  return {
    id: `bizinfo-${row.pblancId}`,
    source: BIZINFO.name,
    title: row.pblancNm?.trim() ?? '',
    org: row.jrsdInsttNm,
    category: row.pldirSportRealmLclasCodeNm,
    url: row.pblancUrl ?? BIZINFO.url,
    ...parsePeriod(row.reqstBeginEndDe),
    conditions: { forStartups: null, regions: null, stages: null, ageBands: null, industries: null },
    supportType: null,
    maxAmountKrw: null,
    evidence: {},
    text: [
      `공고명: ${row.pblancNm}`,
      `소관 기관: ${row.jrsdInsttNm} (${row.excInsttNm})`,
      `지원 분야: ${row.pldirSportRealmLclasCodeNm}`,
      `지원 대상 구분: ${row.trgetNm}`,
      `공고 내용: ${stripHtml(row.bsnsSumryCn)}`,
    ].join('\n'),
  };
}

/** 접수 마감일이 since(YYYY-MM-DD) 이후인 공고를 모두 가져온다. 마감일이 날짜가 아닌 공고는 제외한다. */
export async function fetchNoticesSince(since: string): Promise<RawNotice[]> {
  const notices: RawNotice[] = [];
  for (let pageNo = 1; pageNo <= MAX_PAGES; pageNo += 1) {
    const { rows, totalCount } = await fetchPage(pageNo);
    notices.push(...rows.map(toNotice).filter((notice) => notice.applyEnd && notice.applyEnd >= since));
    if (pageNo * PER_PAGE >= totalCount || rows.length === 0) break;
  }
  return notices;
}
