// 감시 대상 목록. 공식 API가 없는 기관 게시판을 선택자만으로 추가한다.
// 원 출처 게시판만 넣고, robots.txt가 해당 경로를 막지 않는 곳만 허용한다 (확인일 2026-11-29).
import { TEST_BOARD_SELECTORS } from '../board/testBoard.js';

const REAL_SITE_INTERVAL_MS = 1_800_000; // 외부 기관 서버 부담을 줄이려고 30분 간격

// 중기부 게시판은 링크가 onclick="doBbsFView('게시판번호','글번호',...)"에 들어 있다.
function mssPostHref(item) {
  const match = /doBbsFView\('(\d+)','(\d+)'/.exec(item.attr('onclick') ?? '');
  return match && `/site/smba/ex/bbs/View.do?cbIdx=${match[1]}&bcIdx=${match[2]}`;
}

export function createTargets(port) {
  return [
    {
      id: 'test-board',
      name: '테스트 창업지원센터 (시연용)',
      url: `http://localhost:${port}/board`,
      intervalMs: 10_000, // 우리 서버라서 가능한 시연용 주기
      selectors: TEST_BOARD_SELECTORS,
    },
    {
      // robots.txt: User-agent * Allow: / (게시판 경로 금지 없음)
      id: 'mss-biz-notice',
      name: '중소벤처기업부 사업공고',
      url: 'https://www.mss.go.kr/site/smba/ex/bbs/List.do?cbIdx=310',
      intervalMs: REAL_SITE_INTERVAL_MS,
      selectors: { item: 'tbody tr[onclick]', title: 'a.pc-detail', href: mssPostHref },
    },
    {
      // robots.txt: User-agent * 은 /webroot, /webroot2, /main/main/popup_open 만 금지 (/s040101 허용)
      id: 'tipa-notice',
      name: '중소기업기술정보진흥원(TIPA) 공지사항',
      url: 'https://www.tipa.or.kr/s040101',
      intervalMs: REAL_SITE_INTERVAL_MS,
      selectors: { item: 'tbody tr', title: 'td.subject a', link: 'td.subject a' },
    },
  ];
}
