// 출처가 구조화해 준 조건과 LLM이 본문에서 추출한 조건을 합친다.
import { EXTRACTION_VERSION, NATIONWIDE } from './schema.js';

// 둘 다 있으면 교집합(더 엄격한 쪽)을 쓴다. 교집합이 비면 추출 오류로 보고 출처 값을 믿는다.
function stricter(fromSource, fromText) {
  if (!fromSource) return fromText;
  if (!fromText) return fromSource;
  const both = fromSource.filter((value) => fromText.includes(value));
  return both.length ? both : fromSource;
}

// 출처가 "전국"이라고 해도 본문이 특정 지역으로 한정하면 본문을 따른다 (출처의 지역 값이 부정확한 경우가 있다).
function narrowRegions(fromSource, fromText) {
  if (!fromSource) return fromText;
  if (!fromText || fromText.includes(NATIONWIDE)) return fromSource;
  return fromSource.includes(NATIONWIDE) ? fromText : stricter(fromSource, fromText);
}

export function applyExtraction(notice, extracted) {
  const { conditions } = notice;
  return {
    ...notice,
    applyEnd: notice.applyEnd ?? extracted.applyEnd,
    conditions: {
      forStartups: extracted.forStartups,
      regions: narrowRegions(conditions.regions, extracted.regions),
      stages: stricter(conditions.stages, extracted.stages),
      ageBands: stricter(conditions.ageBands, extracted.ageBands),
      industries: extracted.industries,
      extraRequirements: extracted.extraRequirements,
    },
    supportType: extracted.supportType,
    maxAmountKrw: extracted.maxAmountKrw,
    extractionVersion: EXTRACTION_VERSION,
    evidence: extracted.evidence,
  };
}
