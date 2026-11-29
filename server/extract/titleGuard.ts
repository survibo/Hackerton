// 제목과 어긋나는 추출 결과를 "확인하지 못함"으로 낮춘다.
// 제목은 "청년", "보령시"처럼 대상을 좁히는데 추출된 조건은 누구나 가능하다고 되어 있으면,
// 본문에 그 조건이 적혀 있지 않았을 가능성이 높다. 충족으로 세는 것보다 확인 필요로 두는 편이 안전하다.
import { AGE_BANDS, NATIONWIDE, REGIONS } from '../../shared/constants.js';
import type { Conditions, Notice } from '../../shared/types.js';

const OVER_40 = AGE_BANDS[AGE_BANDS.length - 1]; // '만 40세 이상'

// 시·군·구로 끝나지만 지명이 아닌 낱말
const NOT_A_PLACE = ['상시', '수시', '임시', '동시', '도시', '즉시', '기구', '지구', '연구', '도구', '요구', '탐구', '강구', '촉구', '추구', '공시', '전시', '게시', '명시', '표시', '실시', '제시', '개시', '예시', '중시', '감시', '무시', '출시', '입구', '출구', '창구', '항구', '가구', '농구', '야구', '축구', '문구', '완구'];
const PLACE = /(?:^|[\s\[(「『"'·,/])([가-힣]{1,4}[시군구])(?=$|[\s\])」』"'·,/])/g;

// 제목에 드러나는 대상 한정. 본문 추출이 놓쳤더라도 "누구나 가능"으로 세지 않는다.
const RESTRICTED_AUDIENCES = ['소상공인', '사회적기업', '여성', '장애인', '체육인', '농업인', '어업인', '재창업', '대학생', '사내벤처', '전통시장'];

function mentionsLocalArea(title: string): boolean {
  if (REGIONS.some((region) => new RegExp(`[\\[(【]\\s*${region}`).test(title))) return true; // "[경남] …" 같은 머리말
  return [...title.matchAll(PLACE)].some(([, word]) => !NOT_A_PLACE.includes(word));
}

/** @returns 조건을 고친 공고. 고칠 것이 없으면 받은 공고를 그대로 돌려준다. */
export function guardByTitle<T extends Pick<Notice, 'title' | 'conditions'>>(notice: T): T {
  const { title, conditions } = notice;
  if (!title || !conditions) return notice;

  const patch: Conditions = {};
  if (title.includes('청년') && conditions.ageBands?.includes(OVER_40)) patch.ageBands = null;
  if (mentionsLocalArea(title) && conditions.regions?.includes(NATIONWIDE)) patch.regions = null;
  const audience = RESTRICTED_AUDIENCES.find((word) => title.includes(word));
  if (audience && conditions.extraRequirements?.length === 0) patch.extraRequirements = [`${audience} 대상 사업인지 확인`];
  return Object.keys(patch).length ? { ...notice, conditions: { ...conditions, ...patch } } : notice;
}
