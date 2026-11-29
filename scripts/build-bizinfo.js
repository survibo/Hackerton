// 사전 수집: 기업마당 공고를 받아 조건을 추출하고 data/bizinfo-notices.json에 저장한다.
// 실행: npm run collect:bizinfo -- [며칠 전에 마감된 공고까지, 기본 365]
import { fetchNoticesSince } from '../src/sources/bizinfo.js';
import { collect, isoDaysAgo } from './lib/collect.js';

const lookbackDays = Number(process.argv[2] ?? 365);
const FUNDING_CATEGORIES = ['창업', '금융', '기술'];

await collect({
  label: '기업마당',
  fetched: await fetchNoticesSince(isoDaysAgo(lookbackDays)),
  output: new URL('../data/bizinfo-notices.json', import.meta.url),
  isPriority: (notice) => FUNDING_CATEGORIES.includes(notice.category),
});
