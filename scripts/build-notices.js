// 사전 수집: K-Startup 공고를 받아 조건을 추출하고 data/notices.json에 저장한다.
// 실행: npm run collect -- [며칠 전까지, 기본 30] [전체 분류를 수집할 기간, 기본은 앞의 값]
// 예: npm run collect -- 335 90 → 최근 90일은 전부, 그 이전은 자금성 분류만
import { fetchNoticesSince, isFundingCategory } from '../src/sources/kstartup.js';
import { WINDOW_DAYS } from '../src/domain/report.js';
import { collect, isoDaysAgo } from './lib/collect.js';

const lookbackDays = Number(process.argv[2] ?? WINDOW_DAYS);
const allCategoryDays = Number(process.argv[3] ?? lookbackDays);
const allCategorySince = isoDaysAgo(allCategoryDays);

await collect({
  label: 'K-Startup',
  fetched: (await fetchNoticesSince(isoDaysAgo(lookbackDays)))
    .filter((notice) => notice.applyEnd >= allCategorySince || isFundingCategory(notice)),
  output: new URL('../data/notices.json', import.meta.url),
  isPriority: isFundingCategory,
});
