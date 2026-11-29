// 회사 프로필을 지금의 형태로 맞춘다. 예전에는 업종을 하나(industry)만 저장했다.
import { INDUSTRIES, MAX_PROFILE_INDUSTRIES, REGIONS } from './constants.js';
import type { Profile } from './types.js';

const known = (list: readonly string[], value: unknown): value is string => typeof value === 'string' && list.includes(value);

/** 저장돼 있던 값이나 요청 본문을 프로필로 바꾼다. 쓸 수 없는 값이면 null. */
export function normalizeProfile(raw: unknown): Profile | null {
  if (!raw || typeof raw !== 'object') return null;
  const { region, industries, industry, yearsInBusiness, ceoAge } = raw as Record<string, unknown>;
  const picked = [...new Set(Array.isArray(industries) ? industries : [industry])]
    .filter((value): value is string => known(INDUSTRIES, value))
    .slice(0, MAX_PROFILE_INDUSTRIES);
  if (!known(REGIONS, region) || picked.length === 0) return null;
  if (typeof yearsInBusiness !== 'number' || !Number.isFinite(yearsInBusiness)) return null;
  if (typeof ceoAge !== 'number' || !Number.isFinite(ceoAge)) return null;
  return { region, industries: picked, yearsInBusiness, ceoAge };
}
