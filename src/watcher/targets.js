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
      preview: false, // 시연 중 직접 글을 올리며 보여주는 게시판이라 기존 글 미리보기는 건너뛴다
      persist: false, // 가상 공고라서 리포트의 실제 공고 목록에는 넣지 않는다
    },
    {
      // robots.txt: User-agent * Allow: / (게시판 경로 금지 없음)
      id: 'mss-biz-notice',
      name: '중소벤처기업부 사업공고',
      url: 'https://www.mss.go.kr/site/smba/ex/bbs/List.do?cbIdx=310',
      intervalMs: REAL_SITE_INTERVAL_MS,
      selectors: { item: 'tbody tr[onclick]', title: 'a.pc-detail', href: mssPostHref, detailBody: '.view_contents' },
    },
    {
      // robots.txt: User-agent * 은 /webroot, /webroot2, /main/main/popup_open 만 금지 (/s040101 허용)
      id: 'tipa-notice',
      name: '중소기업기술정보진흥원(TIPA) 공지사항',
      url: 'https://www.tipa.or.kr/s040101',
      intervalMs: REAL_SITE_INTERVAL_MS,
      selectors: { item: 'tbody tr', title: 'td.subject a', link: 'td.subject a', detailBody: '.bbs-html' },
    },
    {
      // robots.txt: User-agent * 은 /_sgate/, /data/, /adm/, 로그인·가입 경로만 금지 (게시판 /bbs/board.php 허용)
      id: 'snu-startup-notice',
      name: '서울대학교 창업지원단 공지사항',
      url: 'https://startup.snu.ac.kr/bbs/board.php?bo_table=sub5_1',
      intervalMs: REAL_SITE_INTERVAL_MS,
      selectors: { item: 'tbody tr', title: 'td.td_subject .bo_tit a', link: 'td.td_subject .bo_tit a', detailBody: '#bo_v_con' },
    },
    {
      // robots.txt: User-agent * 는 /wp-admin/ 과 업로드 폼 폴더만 금지 (공지사항 글 경로 허용)
      id: 'skku-startup-notice',
      name: '성균관대학교 창업지원단 공지사항',
      url: 'https://startup.skku.edu/%ea%b3%b5%ec%a7%80%ec%82%ac%ed%95%ad/',
      intervalMs: REAL_SITE_INTERVAL_MS,
      selectors: {
        item: '.gdlr-core-blog-full-frame',
        title: 'h3.gdlr-core-blog-title a',
        link: 'h3.gdlr-core-blog-title a',
        detailBody: '.kingster-single-article-content',
      },
    },
    {
      // robots.txt: User-agent * Disallow 가 비어 있음 (전체 허용). 마감일이 본문 영역 상단에 있어 .bbs_view 를 쓴다
      id: 'jbtp-business-notice',
      name: '전북테크노파크 사업공고',
      url: 'https://www.jbtp.or.kr/board/list.jbtp?boardId=BBS_0000006&menuCd=DOM_000000102001000000&contentsSid=9&cpath=',
      intervalMs: REAL_SITE_INTERVAL_MS,
      selectors: { item: 'tbody tr', title: 'td.txt_left a', link: 'td.txt_left a', detailBody: '.bbs_view' },
    },
    {
      // robots.txt: Googlebot 에만 /sea, /tota 금지 규칙이 있고 User-agent * 규칙은 없음 (/home/2-2 허용)
      id: 'nipa-business-notice',
      name: '정보통신산업진흥원(NIPA) 사업공고',
      url: 'https://www.nipa.kr/home/2-2',
      intervalMs: REAL_SITE_INTERVAL_MS,
      selectors: { item: 'table.tbgg tbody tr', title: 'td.tl a', link: 'td.tl a', detailBody: '.tbCont' },
    },
    {
      // robots.txt: User-agent * 는 /adm/ 만 금지 (/bbs/list.do, /bbs/view.do 허용)
      id: 'cbtp-business-notice',
      name: '충북테크노파크 사업공고',
      url: 'https://www.cbtp.or.kr/bbs/list.do?key=2608180019',
      intervalMs: REAL_SITE_INTERVAL_MS,
      selectors: { item: 'tbody tr', title: 'td.tit a', link: 'td.tit a', detailBody: '.bbs-view-st1' },
    },
    {
      // robots.txt: User-agent * 는 /adm/ 만 금지 (타기관공고 /bbs/list.do 허용)
      id: 'cbtp-other-notice',
      name: '충북테크노파크 타기관공고',
      url: 'https://www.cbtp.or.kr/bbs/list.do?key=2608260003',
      intervalMs: REAL_SITE_INTERVAL_MS,
      selectors: { item: 'tbody tr', title: 'td.tit a', link: 'td.tit a', detailBody: '.bbs-view-st1' },
    },
    {
      // robots.txt: User-agent * 규칙 없음 (Yeti 에만 Allow) — /bbs/board.php 허용
      id: 'sjtp-business-notice',
      name: '세종테크노파크 사업공고',
      url: 'https://sjtp.or.kr/bbs/board.php?bo_table=business01',
      intervalMs: REAL_SITE_INTERVAL_MS,
      selectors: { item: 'tbody tr', title: 'td.td_subject .bo_title a', link: 'td.td_subject .bo_title a', detailBody: '#bo_v' },
    },
    {
      // robots.txt: User-agent * 는 Allow 만 있고 Disallow 없음 (/board/ 허용)
      id: 'utp-support-notice',
      name: '울산테크노파크 지원사업공고',
      url: 'https://www.utp.or.kr/board/board.php?bo_table=sub0203_02&menu_group=1&sno=0103',
      intervalMs: REAL_SITE_INTERVAL_MS,
      selectors: { item: 'tbody tr', title: 'td a[href*=wr_id]', link: 'td a[href*=wr_id]', detailBody: '.board_table_view' },
    },
    {
      // robots.txt: User-agent * allow: / (전체 허용). 관련기관 공지(IBK창공 등 외부 창업 프로그램)도 올라온다
      id: 'knu-startup-notice',
      name: '경북대학교 창업지원단 공지사항',
      url: 'https://startup.knu.ac.kr/bbs/board.php?bo_table=noti2',
      intervalMs: REAL_SITE_INTERVAL_MS,
      selectors: { item: 'tbody tr', title: 'td.td_subject .bo_tit a', link: 'td.td_subject .bo_tit a', detailBody: '#bo_v_con' },
    },
    {
      // robots.txt: User-agent * 는 /*.pdf 와 /afile/fileDownload/ 만 금지 (Allow: /)
      id: 'kaia-rnd-notice',
      name: '국토교통과학기술진흥원(KAIA) 국토교통R&D 공고',
      url: 'https://www.kaia.re.kr/KAIA/contents/K30101000000.do',
      intervalMs: REAL_SITE_INTERVAL_MS,
      selectors: { item: 'tbody tr', title: 'td.tit a', link: 'td.tit a', detailBody: '.viewcontentbox' },
    },
  ];
}
