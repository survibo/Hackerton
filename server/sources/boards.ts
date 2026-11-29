// 기관 게시판: 공식 API가 없는 기관의 공고 게시판을 선택자만으로 읽는다.
// 원 출처 게시판만 넣고, robots.txt가 해당 경로를 막지 않는 곳만 허용한다 (확인일 2026-11-29).
import * as cheerio from 'cheerio';

const USER_AGENT = 'MissedGrantsWatcher/1.0';
const MAX_BODY_LENGTH = 4000;

type Item = ReturnType<cheerio.CheerioAPI>;

export interface BoardTarget {
  id: string;
  name: string;
  url: string;
  /** 글 한 줄 */
  item: string;
  /** 줄 안의 제목 겸 링크 */
  title: string;
  /** 링크가 <a href>가 아니라 onclick 등에 들어 있는 게시판용 */
  href?: (item: Item) => string | null | undefined;
  /** 상세 페이지의 본문 영역 */
  detailBody: string;
}

export interface BoardPost {
  id: string;
  title: string;
  url: string;
}

// 중기부 게시판은 링크가 onclick="doBbsFView('게시판번호','글번호',...)"에 들어 있다.
function mssPostHref(item: Item) {
  const match = /doBbsFView\('(\d+)','(\d+)'/.exec(item.attr('onclick') ?? '');
  return match && `/site/smba/ex/bbs/View.do?cbIdx=${match[1]}&bcIdx=${match[2]}`;
}

const gnuboard = { item: 'tbody tr', title: 'td.td_subject .bo_tit a', detailBody: '#bo_v_con' };

export const BOARD_TARGETS: BoardTarget[] = [
  { id: 'mss-biz-notice', name: '중소벤처기업부 사업공고', url: 'https://www.mss.go.kr/site/smba/ex/bbs/List.do?cbIdx=310', item: 'tbody tr[onclick]', title: 'a.pc-detail', href: mssPostHref, detailBody: '.view_contents' },
  { id: 'tipa-notice', name: '중소기업기술정보진흥원(TIPA) 공지사항', url: 'https://www.tipa.or.kr/s040101', item: 'tbody tr', title: 'td.subject a', detailBody: '.bbs-html' },
  { id: 'snu-startup-notice', name: '서울대학교 창업지원단 공지사항', url: 'https://startup.snu.ac.kr/bbs/board.php?bo_table=sub5_1', ...gnuboard },
  { id: 'skku-startup-notice', name: '성균관대학교 창업지원단 공지사항', url: 'https://startup.skku.edu/%ea%b3%b5%ec%a7%80%ec%82%ac%ed%95%ad/', item: '.gdlr-core-blog-full-frame', title: 'h3.gdlr-core-blog-title a', detailBody: '.kingster-single-article-content' },
  // 마감일이 본문 영역 상단에 있어 .bbs_view 전체를 읽는다
  { id: 'jbtp-business-notice', name: '전북테크노파크 사업공고', url: 'https://www.jbtp.or.kr/board/list.jbtp?boardId=BBS_0000006&menuCd=DOM_000000102001000000&contentsSid=9&cpath=', item: 'tbody tr', title: 'td.txt_left a', detailBody: '.bbs_view' },
  { id: 'nipa-business-notice', name: '정보통신산업진흥원(NIPA) 사업공고', url: 'https://www.nipa.kr/home/2-2', item: 'table.tbgg tbody tr', title: 'td.tl a', detailBody: '.tbCont' },
  { id: 'cbtp-business-notice', name: '충북테크노파크 사업공고', url: 'https://www.cbtp.or.kr/bbs/list.do?key=2608180019', item: 'tbody tr', title: 'td.tit a', detailBody: '.bbs-view-st1' },
  { id: 'cbtp-other-notice', name: '충북테크노파크 타기관공고', url: 'https://www.cbtp.or.kr/bbs/list.do?key=2608260003', item: 'tbody tr', title: 'td.tit a', detailBody: '.bbs-view-st1' },
  { id: 'sjtp-business-notice', name: '세종테크노파크 사업공고', url: 'https://sjtp.or.kr/bbs/board.php?bo_table=business01', item: 'tbody tr', title: 'td.td_subject .bo_title a', detailBody: '#bo_v' },
  { id: 'utp-support-notice', name: '울산테크노파크 지원사업공고', url: 'https://www.utp.or.kr/board/board.php?bo_table=sub0203_02&menu_group=1&sno=0103', item: 'tbody tr', title: 'td a[href*=wr_id]', detailBody: '.board_table_view' },
  { id: 'knu-startup-notice', name: '경북대학교 창업지원단 공지사항', url: 'https://startup.knu.ac.kr/bbs/board.php?bo_table=noti2', ...gnuboard },
  { id: 'kaia-rnd-notice', name: '국토교통과학기술진흥원(KAIA) 국토교통R&D 공고', url: 'https://www.kaia.re.kr/KAIA/contents/K30101000000.do', item: 'tbody tr', title: 'td.tit a', detailBody: '.viewcontentbox' },
];

/** 게시판 목록 HTML → 글 목록 (화면에 보이는 순서, 보통 최신순). */
export function parseBoard(html: string, target: BoardTarget): BoardPost[] {
  const $ = cheerio.load(html);
  return $(target.item).map((_, element) => {
    const item = $(element);
    const title = item.find(target.title).text().trim();
    const href = target.href ? target.href(item) : item.find(target.title).attr('href');
    return {
      id: item.attr('data-id') ?? href ?? title,
      title,
      url: href ? new URL(href, target.url).href : target.url,
    };
  }).get().filter((post) => post.title);
}

// 일부 게시판(중기부)은 본문이 이중 이스케이프로 내려와 .text()에 엔티티가 그대로 남는다.
const ENTITIES: Record<string, string> = { '&quot;': '"', '&lt;': '<', '&gt;': '>', '&nbsp;': ' ', '&amp;': '&' };

/** 상세 페이지 HTML에서 본문 텍스트만 뽑는다. 목록 제목만으로는 자격 판정 근거가 부족하다. */
export function extractBodyText(html: string, selector: string): string {
  const text = cheerio.load(html)(selector).first().text();
  return text.replace(/&(quot|lt|gt|nbsp|amp);/g, (entity) => ENTITIES[entity]).replace(/\s+/g, ' ').trim().slice(0, MAX_BODY_LENGTH);
}

/** 글을 못 찾았을 때 무엇을 받았는지 남긴다 (차단 페이지인지, 구조가 바뀐 것인지 가리려고). */
export function describePage(html: string): string {
  const title = cheerio.load(html)('title').first().text().replace(/\s+/g, ' ').trim().slice(0, 60);
  return `받은 페이지: ${title ? `"${title}"` : '제목 없음'}, ${html.length.toLocaleString('en-US')}자`;
}

/** 운영 서버에서 게시판 목록을 받아 보기만 한다 (저장하지 않음). */
export async function probeBoard(target: BoardTarget) {
  const response = await fetch(target.url, { headers: { 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(15_000) });
  const html = await response.text();
  const posts = parseBoard(html, target);
  return { status: response.status, url: response.url, redirected: response.redirected, page: describePage(html), posts: posts.length, first: posts[0]?.title ?? null, head: posts.length ? undefined : html.slice(0, 1500) };
}

export async function fetchHtml(url: string): Promise<string> {
  const response = await fetch(url, { headers: { 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
}

// 게시판에는 지원사업 공고가 아닌 글(선정 결과, 채용, 입찰, 서식)도 섞여 있다. 제목으로 먼저 걸러서 LLM 호출을 아낀다.
const NOTICE_WORDS = /(모집|공고|지원\s*사업|참여\s*기업|참가\s*기업|공모|입주|선발|신청|접수|바우처)/;
const NOT_A_CALL = /(결과|발표|합격|채용|입찰|낙찰|휴무|양식|서식|취소|설문|만족도)/;
export const looksLikeSupportNotice = (title: string) => NOTICE_WORDS.test(title) && !NOT_A_CALL.test(title);
