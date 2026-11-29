// 추가 조건 해소: 공고마다 다른 "추가 조건" 문장을, 계정에 쌓인 정보로 충족/미충족으로 바꾼다.
// 근거는 두 가지다. ① 사용자가 그 공고에서 직접 누른 확인 결과  ② 회사 사실(예/아니오) + 문장을 사실에 연결한 규칙.
import { COMPANY_FACTS } from '../../shared/constants.js';
import type { RequirementResolver } from './eligibility.js';

export interface RequirementRule {
  fact: string;
  expect: boolean;
}
/** 문장 키 → 연결된 회사 사실 */
export type RequirementRules = Record<string, RequirementRule>;
/** 문장 키 → 해당 여부 */
export type Answers = Record<string, boolean>;

const FACT_KEYS = new Set<string>(COMPANY_FACTS.map((fact) => fact.key));
export const isFactKey = (key: string) => FACT_KEYS.has(key);

export const MET_BY = { ANSWER: '내 확인', FACT: '회사 정보' } as const;

/** 문장 비교용 키. 띄어쓰기만 다른 문장은 같은 조건으로 본다. */
export const requirementKey = (text: string) => text.replace(/\s+/g, '');

/** 요청으로 받은 회사 사실에서 아는 항목의 예/아니오만 남긴다. */
export function sanitizeFacts(input: unknown): Record<string, boolean> {
  return Object.fromEntries(
    Object.entries(input ?? {}).filter((entry): entry is [string, boolean] => isFactKey(entry[0]) && typeof entry[1] === 'boolean'),
  );
}

/** 직접 확인한 결과가 회사 사실보다 우선한다. */
export function createRequirementResolver(known: { rules?: RequirementRules; facts?: Record<string, boolean>; answers?: Answers }): RequirementResolver {
  const { rules = {}, facts = {}, answers = {} } = known;
  return (text) => {
    const key = requirementKey(text);
    if (typeof answers[key] === 'boolean') return { met: answers[key], by: MET_BY.ANSWER };
    const rule = rules[key];
    if (rule && typeof facts[rule.fact] === 'boolean') return { met: facts[rule.fact] === rule.expect, by: MET_BY.FACT };
    return { met: null, by: null };
  };
}
