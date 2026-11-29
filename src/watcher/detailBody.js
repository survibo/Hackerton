// 새 글의 상세 페이지에서 본문 텍스트만 뽑는다. 목록 제목만으로는 자격 판정 근거가 부족하기 때문이다.
import * as cheerio from 'cheerio';

const MAX_BODY_LENGTH = 4000;
const ENTITIES = { '&quot;': '"', '&lt;': '<', '&gt;': '>', '&nbsp;': ' ', '&amp;': '&' };

// 일부 게시판(중기부)은 본문이 이중 이스케이프로 내려와 .text()에 엔티티가 그대로 남는다.
function decodeEntities(text) {
  return text.replace(/&(quot|lt|gt|nbsp|amp);/g, (entity) => ENTITIES[entity]);
}

export function extractBodyText(html, selector) {
  const text = cheerio.load(html)(selector).first().text();
  return decodeEntities(text).replace(/\s+/g, ' ').trim().slice(0, MAX_BODY_LENGTH);
}

/** 실패하면 빈 문자열을 돌려준다 (본문 없이 제목만으로 진행). */
export async function fetchDetailBody(url, selector, fetchPage) {
  try {
    return extractBodyText(await fetchPage(url), selector);
  } catch {
    return '';
  }
}
