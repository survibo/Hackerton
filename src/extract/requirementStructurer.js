// 추가 조건 문장 → 회사 사실 연결. 짧은 문장 여러 개를 한 번에 보내, 회사 사실 하나로 판정되는 문장만 골라낸다.
// 공고 본문을 다시 읽지 않으므로 호출 수가 적다 (문장 80개에 한 번).
import { extractStructured } from './llmClient.js';
import { COMPANY_FACTS, isFactKey, requirementKey } from '../domain/requirements.js';

// LLM이 연결한 결과를 그대로 믿지 않는다. 문장에 그 사실을 가리키는 낱말이 있고, 다른 조건이 섞이지 않았을 때만 받아들인다.
// 잘못 연결하면 자격이 되는 공고가 목록에서 사라지므로, 놓치는 쪽이 틀리는 쪽보다 낫다.
const FACT_WORDS = {
  sme: /중소기업|중소벤처기업/,
  corporation: /법인/,
  smallBusiness: /소상공인/,
  womanCeo: /여성/,
  student: /대학생|대학\(원\)생|대학원생|재학생/,
  manufacturer: /제조/,
  exporter: /수출/,
  invested: /투자/,
  ventureCertified: /벤처기업|벤처인증|벤처확인|이노비즈/,
  patentHolder: /특허|지식재산|지재권/,
  socialEnterprise: /사회적기업|사회적경제|소셜벤처/,
  restart: /재창업|재도전|폐업/,
  soleCreative: /1인창조/,
};
const MIXED_OR_VAGUE = /또는|및|이상|이하|미만|이내|초과|\d|희망|예정|준비|계획|가능|소재|도전중|우대/; // 수치 기준, 복합 조건, 의향
const NEGATION = /없음|없을것|없는|아닐것|아닌|제외|미보유/;

/** @param {string} sentence 추가 조건 문장  @param {{fact: string, expect: boolean}} rule */
export function isTrustworthyRule(sentence, rule) {
  const text = requirementKey(sentence).replace('1인창조', '일인창조');
  const words = rule.fact === 'soleCreative' ? /일인창조/ : FACT_WORDS[rule.fact];
  return Boolean(words?.test(text)) && !MIXED_OR_VAGUE.test(text) && NEGATION.test(text) === !rule.expect;
}

const SYSTEM = `너는 한국 창업 지원사업 공고의 신청 자격 문장을 분류한다.
각 문장이 아래 "회사 사실" 가운데 정확히 하나의 예/아니오만으로 충족 여부가 결정되면 그 사실에 연결한다.

회사 사실:
${COMPANY_FACTS.map((fact) => `- ${fact.key}: ${fact.label}`).join('\n')}

규칙:
- expect는 그 문장을 충족하려면 회사 사실이 어떤 값이어야 하는지다. "소상공인" → smallBusiness, true. "투자 유치 이력 없음" → invested, false.
- 다음은 연결하지 않고 결과에서 뺀다: 금액·인원·기간 같은 수치 기준이 붙은 문장, 조건이 둘 이상 섞인 문장("또는", "및"),
  희망·의지·계획("투자 유치 희망", "수출 예정"), 특정 지역·기관·시설·프로그램 소속, 기술 분야, 그 밖에 위 사실만으로 단정할 수 없는 문장.
- 확신이 없으면 연결하지 않는다. 잘못 연결하면 자격이 되는 공고가 사라진다.`;

const SCHEMA = {
  type: 'object',
  properties: {
    matches: {
      type: 'array',
      description: '회사 사실 하나로 판정되는 문장만. 나머지 문장은 넣지 않는다.',
      items: {
        type: 'object',
        properties: {
          index: { type: 'integer', description: '문장 번호' },
          fact: { type: 'string', enum: COMPANY_FACTS.map((fact) => fact.key) },
          expect: { type: 'boolean' },
        },
        required: ['index', 'fact', 'expect'],
      },
    },
  },
  required: ['matches'],
};

/**
 * @param {string[]} sentences
 * @returns {Promise<({fact: string, expect: boolean}|null)[]>} 문장과 같은 순서. 연결되지 않은 문장은 null
 */
export async function structureRequirements(sentences) {
  const { matches } = await extractStructured({
    system: SYSTEM,
    user: sentences.map((sentence, index) => `${index}. ${sentence}`).join('\n'),
    toolName: 'record_matches',
    inputSchema: SCHEMA,
    maxTokens: 3000,
    timeoutMs: 60_000,
  });
  const rules = sentences.map(() => null);
  for (const { index, fact, expect } of Array.isArray(matches) ? matches : []) {
    const valid = Number.isInteger(index) && index in rules && isFactKey(fact) && typeof expect === 'boolean';
    if (valid && isTrustworthyRule(sentences[index], { fact, expect })) rules[index] = { fact, expect };
  }
  return rules;
}
