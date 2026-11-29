// LLM에 요구하는 추출 결과의 형태와, 받은 값을 허용 값으로 걸러내는 검증.
import { AGE_BANDS, ALL_INDUSTRIES, INDUSTRIES, INDUSTRY_HINTS, NATIONWIDE, OTHER_INDUSTRY, REGIONS, STAGES, SUPPORT_TYPE, SUPPORT_TYPES } from '../../shared/constants.js';
import type { Evidence, SupportType } from '../../shared/types.js';

// 추출 기준이 바뀌면 올린다. 수집 스크립트가 이전 버전으로 추출한 공고를 다시 추출한다.
export const EXTRACTION_VERSION = 4;
const MAX_EXTRA_REQUIREMENTS = 5;

export interface Extraction {
  forStartups: boolean | null;
  regions: string[] | null;
  stages: string[] | null;
  ageBands: string[] | null;
  industries: string[] | null;
  extraRequirements: string[] | null;
  supportType: SupportType | null;
  maxAmountKrw: number | null;
  applyEnd: string | null;
  evidence: Required<Evidence>;
}

const nullableList = (values: readonly string[], description: string) => ({
  type: ['array', 'null'],
  items: { type: 'string', enum: values },
  description,
});

export const EXTRACTION_SCHEMA = {
  type: 'object',
  properties: {
    forStartups: {
      type: ['boolean', 'null'],
      description: '창업기업·(예비)창업자가 지원을 받는 공고면 true. 주관기관·운영사·평가위원·전문가·투자자 모집이면 false. 알 수 없으면 null.',
    },
    regions: nullableList([NATIONWIDE, ...REGIONS], '신청 가능한 지역. "도내", "관내", "○○시 소재"처럼 지역을 한정하거나 특정 지역 센터의 입주·보육 공고면 그 지역. "비수도권"이나 "수도권 제외"면 서울·경기·인천을 뺀 나머지 지역을 모두 나열한다. 지역 제한이 없다고 볼 근거가 있으면 ["전국"]. 판단할 수 없으면 null.'),
    stages: nullableList(STAGES, '신청 가능한 업력 구간 전부. 예: "창업 3년 이내" → 1년미만, 2년미만, 3년미만. 본문에 없으면 null.'),
    ageBands: nullableList(AGE_BANDS, '신청 가능한 대표자 연령대 전부. 예: "만 39세 이하" → 앞의 두 구간. 연령 제한이 없으면 세 구간 모두. 판단할 수 없으면 null.'),
    industries: nullableList([ALL_INDUSTRIES, ...INDUSTRIES], `신청 가능한 업종. 특정 산업·기술 분야로 한정한 경우만 해당하는 업종을 모두 쓴다. 업종 언급 없이 창업기업·창업자 전반이 대상이면 ["전체"]. "딥테크"나 기술창업 전반이 대상이면 기술 업종(AI·SW, 바이오·헬스케어, 제조·하드웨어, 반도체·로봇, 모빌리티·항공·해양, 에너지·환경)을 모두 쓴다. 목록 어디에도 맞지 않는 분야가 있을 때만 "${OTHER_INDUSTRY}"를 쓴다. 창업기업 대상 공고가 아니라서 판단할 수 없으면 null. 업종별 범위 — ${INDUSTRIES.map((industry) => `${industry}: ${INDUSTRY_HINTS[industry]}`).join(' / ')}`),
    extraRequirements: {
      type: 'array',
      items: { type: 'string' },
      description: '지역·업력·대표 나이·업종 말고, 서류로 객관적으로 확인되는 필수 자격 요건만 짧은 명사구로 나열한다. 해당하는 것: 투자 유치·매출·기업가치·고용 인원 같은 수치 기준, 특정 신분(체육인, 여성, 장애인, 대학(원)생, 재창업자, 군 장병, 저소득·저신용 등), 특정 기관 입주·졸업·추천, 특정 인증·특허·수상 보유. 쓰지 않는 것: 창업기업이면 누구나 해당하는 일반 요건(사업자등록, 세금 체납 없음, 신청서 제출), 사업 분야나 기술 적합성("○○ 분야 혁신 기술 보유", "협업·PoC 가능", "○○ 아이템 보유" 등은 업종 항목에서 다룬다), 선정 평가 기준, 우대·가점 사항, 예비창업자·기창업자 구분(업력 항목에서 다룬다). 없으면 빈 배열.',
    },
    supportType: {
      type: ['string', 'null'],
      enum: [...SUPPORT_TYPES, null],
      description: '주된 지원의 유형. 보조금 = 선정된 기업에 지급하는 갚지 않는 사업화 자금·지원금·바우처. 투자 = 지분 투자나 투자 검토. 융자 = 대출·보증. 상금 = 대회·경진대회·공모전·챌린지에서 순위에 따라 주는 돈 (대상·우수상 등의 시상금은 보조금이 아니라 상금). 비현금 = 교육, 멘토링, 공간, 행사, 네트워킹처럼 돈이 지급되지 않는 지원. 판단할 수 없으면 null.',
    },
    maxAmountKrw: {
      type: ['integer', 'null'],
      description: '기업(팀) 한 곳이 받을 수 있는 최대 금액(원). supportType이 비현금이면 null. 본문에 기업당 금액이 명시된 경우만 쓴다. 전체 사업 예산, 대회 총 상금, 여러 팀의 합계는 쓰지 않고 null로 둔다.',
    },
    applyEnd: { type: ['string', 'null'], description: '접수 마감일 YYYY-MM-DD. 본문에 없으면 null.' },
    evidence: {
      type: 'object',
      description: '판단 근거가 된 본문 문장을 그대로 인용. 없으면 null.',
      properties: {
        target: { type: ['string', 'null'] },
        industry: { type: ['string', 'null'] },
        amount: { type: ['string', 'null'] },
      },
      required: ['target', 'industry', 'amount'],
    },
  },
  required: ['forStartups', 'regions', 'stages', 'ageBands', 'industries', 'extraRequirements', 'supportType', 'maxAmountKrw', 'applyEnd', 'evidence'],
};

function keepAllowed(list: unknown, allowed: readonly string[]): string[] | null {
  if (!Array.isArray(list)) return null;
  const kept = list.filter((value) => allowed.includes(value));
  return kept.length ? kept : null;
}

const textOrNull = (value: unknown) => (typeof value === 'string' && value ? value : null);

/** LLM 출력에서 허용 값만 남긴다. 형식이 어긋난 값은 "모름(null)"으로 떨어뜨린다. */
export function sanitizeExtraction(raw: Record<string, any> | null | undefined): Extraction {
  const supportType: SupportType | null = SUPPORT_TYPES.includes(raw?.supportType) ? raw!.supportType : null;
  const hasAmount = supportType !== SUPPORT_TYPE.NON_CASH && Number.isFinite(raw?.maxAmountKrw) && raw!.maxAmountKrw > 0;
  const amount = hasAmount ? Math.round(raw!.maxAmountKrw) : null;
  return {
    forStartups: typeof raw?.forStartups === 'boolean' ? raw.forStartups : null,
    regions: keepAllowed(raw?.regions, [NATIONWIDE, ...REGIONS]),
    stages: keepAllowed(raw?.stages, STAGES),
    ageBands: keepAllowed(raw?.ageBands, AGE_BANDS),
    industries: keepAllowed(raw?.industries, [ALL_INDUSTRIES, ...INDUSTRIES]),
    extraRequirements: Array.isArray(raw?.extraRequirements)
      ? raw.extraRequirements
        .filter((item: unknown): item is string => typeof item === 'string' && Boolean(item.trim()))
        .map((item: string) => item.trim().slice(0, 60))
        .slice(0, MAX_EXTRA_REQUIREMENTS)
      : null,
    supportType,
    maxAmountKrw: amount,
    applyEnd: /^\d{4}-\d{2}-\d{2}$/.test(raw?.applyEnd ?? '') ? raw!.applyEnd : null,
    evidence: {
      target: textOrNull(raw?.evidence?.target),
      industry: textOrNull(raw?.evidence?.industry),
      amount: amount ? textOrNull(raw?.evidence?.amount) : null,
    },
  };
}
