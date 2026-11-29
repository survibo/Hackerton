// "전체"로 분류된 공고 다시 확인: 업종이 "전체"(제한 없음)로 저장된 공고 가운데 실제로는 분야가 정해진 것을 본문으로 다시 가려낸다.
// 본문은 출처 API에서 다시 받아 DB에도 남긴다(notices.body). 게시판 출처는 다시 받지 않는다.
//   npm run recheck:all            전부 확인해서 저장
//   npm run recheck:all -- --dry   앞의 마흔 묶음(160건)만 확인해 보고 저장하지 않는다
import { ALL_INDUSTRIES, INDUSTRIES, INDUSTRY_HINTS, OTHER_INDUSTRY } from '../shared/constants.js';
import { db } from '../server/db.js';
import { isQuoted, MAX_BODY_LENGTH, type RawNotice } from '../server/extract/extractor.js';
import { extractStructured, llmUsage } from '../server/extract/llm.js';
import * as bizinfo from '../server/sources/bizinfo.js';
import * as kstartup from '../server/sources/kstartup.js';

const LOOKBACK_DAYS = 400;
const BATCH_SIZE = 4;
const CONCURRENCY = 4;
const MIN_INTERVAL_MS = 650; // LLM 게이트웨이 한도(분당 120회) 아래로 유지
const TEXT_LENGTH = 5000;
const dry = process.argv.includes('--dry');

interface Row { id: string; title: string; conditions: { industries?: string[] | null }; evidence: Record<string, string | null> }

const SYSTEM = `너는 한국의 창업 지원사업 공고가 신청 대상을 특정 업종으로 한정하는지 판단한다.
공고마다 industries와 evidence를 정한다.
- 업종·산업·기술 분야와 무관하게 창업기업·창업자 전반이 신청할 수 있으면 industries는 ["${ALL_INDUSTRIES}"], evidence는 null.
- 신청 대상이나 모집 분야를 특정 산업·기술 분야로 한정하면 아래 목록에서 해당하는 업종을 모두 고르고, 그렇게 판단한 본문 문장을 evidence에 그대로 옮긴다.
- "딥테크", "기술창업", "혁신 기술 보유"처럼 기술 분야 전반으로 한정하면 기술 업종(AI·SW, 바이오·헬스케어, 제조·하드웨어, 반도체·로봇, 모빌리티·항공·해양, 에너지·환경)을 모두 고른다.
- 구체적인 분야로 한정하는데 그 분야가 목록 어디에도 맞지 않거나, "모집 분야에 해당하는 기업"처럼 한정은 분명하지만 분야 목록이 본문에 없으면 ["${OTHER_INDUSTRY}"]로 하고 근거 문장을 옮긴다.
- 우대·가점 분야, 주관기관의 이름이나 성격, 지원 내용(교육 주제 등)만으로는 한정으로 보지 않는다. 확실하지 않으면 ["${ALL_INDUSTRIES}"]로 둔다.
- 근거 문장에는 구체적인 산업·기술 분야의 이름(예: 바이오, 로봇, 콘텐츠, 관광, 농식품)이 직접 적혀 있어야 한다. 그런 문장이 없으면 ["${ALL_INDUSTRIES}"]로 둔다.
- "혁신적인 기술 또는 서비스 보유", "유망 스타트업", "혁신성장", "기술 기반 창업", "우수 아이템"처럼 어느 업종에나 해당할 수 있는 포괄적인 표현은 한정이 아니다.
- 소셜벤처, 사회적기업, 여성기업, 청년, 장애인기업, 벤처 인증 같은 기업의 신분·인증 요건은 업종이 아니다.
- 창업보육센터·기관·프로그램의 이름에 들어 있는 분야(예: "생명공학창업보육센터")만으로는 한정으로 보지 않는다. 모집 대상 문장에서 한정해야 한다.
- 음식점·도소매 등 여러 생활 업종을 예로 든 소상공인 일반 지원은 ["${ALL_INDUSTRIES}"]로 둔다.

업종 목록:
${INDUSTRIES.map((industry) => `- ${industry}: ${INDUSTRY_HINTS[industry]}`).join('\n')}`;

const SCHEMA = {
  type: 'object',
  properties: {
    results: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          index: { type: 'integer', description: '공고 번호' },
          industries: { type: 'array', items: { type: 'string', enum: [ALL_INDUSTRIES, ...INDUSTRIES] } },
          evidence: { type: ['string', 'null'], description: '업종을 한정한다고 판단한 본문 문장 그대로' },
        },
        required: ['index', 'industries', 'evidence'],
      },
    },
  },
  required: ['results'],
};

// 모델이 업종이 아닌 조건(인증, 신분, 교육 주제)을 업종 한정으로 잘못 보는 일이 있어, 근거 문장으로 한 번 더 거른다.
// 근거에 그 업종을 가리키는 낱말이 실제로 있어야 하고, 모집 대상을 말하는 문장이어야 한다.
const KEYWORDS: Record<string, string[]> = {
  'AI·SW': ['AI', '인공지능', '소프트웨어', 'SW', '데이터', 'ICT', 'SaaS', '정보통신', '정보보호', '메타버스'],
  '바이오·헬스케어': ['바이오', '헬스', '의료', '제약', '신약', '생명'],
  '제조·하드웨어': ['제조', '소재', '부품', '장비', '기계', '뿌리'],
  '반도체·로봇': ['반도체', '로봇', '센서', '양자', '디스플레이'],
  '모빌리티·항공·해양': ['모빌리티', '자동차', '드론', '항공', '우주', '조선', '해양', '교통', '물류'],
  '에너지·환경': ['에너지', '환경', '기후', '탄소', '배터리', '이차전지', '수소', '자원순환'],
  '농식품': ['농업', '농식품', '식품', '축산', '수산', '푸드', '농촌', '농산', '농생명'],
  '콘텐츠·문화': ['콘텐츠', '문화', '게임', '영상', '음악', '웹툰', '예술', '디자인', '미디어', '영화', '방송', '출판'],
  '패션·뷰티': ['패션', '뷰티', '화장품', '의류', '섬유'],
  '유통·커머스': ['유통', '커머스', '도소매', '쇼핑'],
  '핀테크': ['핀테크', '금융', '결제', '보험', '블록체인'],
  '관광': ['관광', '여행', '숙박', '레저', '스포츠', 'MICE'],
  '교육': ['에듀테크', '교육 서비스', '교육산업', '교육 분야'],
  '건설·부동산': ['건설', '건축', '부동산', '프롭테크', '스마트시티', '국토'],
  '외식·생활서비스': ['외식', '음식점', '카페', '미용'],
};
const ORGANIZATION_NAME = /\S*(센터|진흥원|재단|대학교|대학|공사|공단|협회|연구원|연구소|유통원|허브|캠퍼스|테크노파크)/g;
// 한정이 아닌 문장의 표지: 우대·가점, 예외 조항("단, ○○ 분야는 10년까지"), 여러 트랙·부문 중 하나, 일반창업까지 받는 모집 분야.
const NOT_A_RESTRICTION = /우대|가점|단,|분야\)?는|Track|트랙|섹션|부문|일반\s*창업|교육\s*:/;
const TARGET_WORDS = ['분야', '산업', '업종', '영위', '기업', '스타트업', '창업'];

/** 근거 문장이 뒷받침하는 업종만 남긴다. 뒷받침하지 못한 업종이 있었으면 "기타"를 붙여 미충족으로 단정하지 않게 한다. */
export function supportedIndustries(industries: string[], evidence: string): string[] {
  if (!TARGET_WORDS.some((word) => evidence.includes(word)) || NOT_A_RESTRICTION.test(evidence)) return [];
  // 기관·시설 이름에 들어 있는 분야("생명공학창업보육센터")는 모집 대상의 한정이 아니다.
  const sentence = evidence.replace(ORGANIZATION_NAME, ' ');
  const specific = industries.filter((industry) => industry !== OTHER_INDUSTRY);
  const supported = specific.filter((industry) => KEYWORDS[industry]?.some((word) => sentence.includes(word)));
  if (supported.length === 0) return [];
  return supported.length < industries.length ? [...supported, OTHER_INDUSTRY] : supported;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
let nextSlot = 0;
async function paced<T>(task: () => Promise<T>): Promise<T> {
  const wait = Math.max(0, nextSlot - Date.now());
  nextSlot = Math.max(Date.now(), nextSlot) + MIN_INTERVAL_MS;
  await sleep(wait);
  return task();
}

async function loadAllIndustryRows(): Promise<Map<string, Row>> {
  const rows = new Map<string, Row>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db().from('notices').select('id, title, conditions, evidence').order('id').range(from, from + 999);
    if (error) throw new Error(error.message);
    for (const row of data as Row[]) if (row.conditions.industries?.includes(ALL_INDUSTRIES)) rows.set(row.id, row);
    if (data.length < 1000) break;
  }
  return rows;
}

/** 묶음을 판단한다. 근거 문장이 본문에 실제로 있는 것만 받아들인다 (지어낸 한정을 막는다). */
async function recheck(batch: RawNotice[]): Promise<Map<string, { industries: string[]; evidence: string }>> {
  const user = batch.map((notice, index) => `<공고 번호="${index}">\n${notice.text.slice(0, TEXT_LENGTH)}\n</공고>`).join('\n\n');
  const raw = await paced(() => extractStructured({ system: SYSTEM, user, toolName: 'record_industries', inputSchema: SCHEMA, timeoutMs: 90_000, maxTokens: 2048 }));
  const narrowed = new Map<string, { industries: string[]; evidence: string }>();
  for (const result of Array.isArray(raw.results) ? raw.results : []) {
    const notice = batch[result?.index];
    const industries = Array.isArray(result?.industries) ? [...new Set<string>(result.industries)].filter((value) => (INDUSTRIES as readonly string[]).includes(value)) : [];
    if (!notice || industries.length === 0 || result.industries.includes(ALL_INDUSTRIES)) continue;
    if (typeof result.evidence !== 'string' || !isQuoted(result.evidence, notice.text)) continue;
    const supported = supportedIndustries(industries, result.evidence);
    if (supported.length) narrowed.set(notice.id, { industries: supported, evidence: result.evidence.slice(0, 300) });
  }
  return narrowed;
}

const since = new Date(Date.now() - LOOKBACK_DAYS * 86_400_000).toISOString().slice(0, 10);
const rows = await loadAllIndustryRows();
const fetched = [...await kstartup.fetchNoticesSince(since), ...await bizinfo.fetchNoticesSince(since)];
const targets = fetched.filter((notice) => rows.has(notice.id));
const batches = Array.from({ length: Math.ceil(targets.length / BATCH_SIZE) }, (_, i) => targets.slice(i * BATCH_SIZE, (i + 1) * BATCH_SIZE)).slice(0, dry ? 40 : undefined);
console.log(`"전체" 공고 ${rows.size}건 중 본문을 다시 받은 것 ${targets.length}건 → 호출 ${batches.length}회${dry ? ' (저장하지 않음)' : ''}`);

let next = 0;
let changed = 0;
let failed = 0;
await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
  while (next < batches.length) {
    const batch = batches[next++];
    try {
      const narrowed = await recheck(batch);
      for (const notice of batch) {
        const row = rows.get(notice.id)!;
        const result = narrowed.get(notice.id);
        if (result) changed += 1;
        if (dry) {
          if (result) console.log(`${row.title.slice(0, 60)}\n  근거: ${result.evidence.slice(0, 110)}\n  전체 → ${result.industries.join(', ')}`);
          continue;
        }
        const { error } = await db().from('notices').update({
          body: notice.text.slice(0, MAX_BODY_LENGTH),
          ...(result ? { conditions: { ...row.conditions, industries: result.industries }, evidence: { ...row.evidence, industry: result.evidence } } : {}),
        }).eq('id', notice.id);
        if (error) throw new Error(error.message);
      }
    } catch (error) {
      failed += 1;
      console.error(`묶음 실패 (다시 실행하면 남은 "전체" 공고만 다시 본다): ${error instanceof Error ? error.message : error}`);
    }
  }
}));

console.log(`특정 업종으로 바뀐 공고 ${changed}건, 실패한 묶음 ${failed}개`);
console.log('LLM 사용량', llmUsage());
