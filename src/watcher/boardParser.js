// 게시판 HTML → 글 목록. 감시 대상마다 선택자만 다르게 주면 된다.
import * as cheerio from 'cheerio';

/**
 * @param {string} html
 * @param {{item: string, title: string, body?: string, link?: string, href?: (item) => string|undefined}} selectors
 *   href: 링크가 <a href>가 아니라 onclick 등에 들어 있는 게시판용. 항목(cheerio 객체)에서 주소를 직접 뽑는다.
 * @param {string} baseUrl 상대 링크를 절대 주소로 바꿀 기준
 */
export function parseBoard(html, selectors, baseUrl) {
  const $ = cheerio.load(html);
  return $(selectors.item).map((_, element) => {
    const item = $(element);
    const title = item.find(selectors.title).text().trim();
    const href = selectors.href ? selectors.href(item) : selectors.link ? item.find(selectors.link).attr('href') : null;
    return {
      id: item.attr('data-id') ?? href ?? title,
      title,
      body: selectors.body ? item.find(selectors.body).text().trim() : '',
      url: href ? new URL(href, baseUrl).href : baseUrl,
    };
  }).get().filter((post) => post.title);
}
