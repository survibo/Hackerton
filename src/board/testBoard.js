// 시연용 테스트 게시판. API가 없는 기관 공지 게시판을 흉내 낸 것으로, 발표 중에 새 공고를 올린다.
import express from 'express';
import { readFile, writeFile } from 'node:fs/promises';

const escapeHtml = (text) =>
  String(text).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

const SEED_POSTS = [
  { id: 'seed-2', title: '센터 입주기업 대상 세무·회계 교육 안내', body: '입주기업 대표자를 대상으로 세무·회계 기초 교육을 진행합니다.', createdAt: '2026-11-20' },
  { id: 'seed-1', title: '공용 회의실 이용 수칙 변경 안내', body: '12월부터 공용 회의실 예약 방식이 변경됩니다.', createdAt: '2026-11-12' },
];

const DRAFT = {
  title: '2026년 AI 스타트업 사업화 지원 프로그램 참여기업 모집',
  body: `□ 신청 자격: 서울 소재, 창업 3년 이내 AI·소프트웨어 분야 기업 (대표자 만 39세 이하)
□ 지원 내용: 사업화 자금 최대 5,000만 원, 클라우드 크레딧, 전문가 멘토링
□ 접수 기간: 2026. 11. 29. ~ 2026. 12. 6. 18:00까지
□ 신청 방법: 센터 누리집 온라인 접수`,
};

function renderPage(posts) {
  const items = posts.map((post) => `
    <article class="post" data-id="${escapeHtml(post.id)}">
      <h2 class="post-title">${escapeHtml(post.title)}</h2>
      <p class="post-date">${escapeHtml(post.createdAt)}</p>
      <div class="post-body">${escapeHtml(post.body)}</div>
    </article>`).join('');

  return `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>테스트 창업지원센터 공지사항</title>
<style>
  body{font-family:'Malgun Gothic',sans-serif;max-width:820px;margin:0 auto;padding:24px;color:#222;background:#f4f5f7}
  header{background:#1d3a6e;color:#fff;padding:18px 22px;border-radius:6px}
  header small{opacity:.8}
  .post,form{background:#fff;border:1px solid #d8dbe2;border-radius:6px;padding:16px 20px;margin-top:14px}
  .post-title{font-size:17px;margin:0 0 4px}.post-date{color:#777;font-size:13px;margin:0 0 8px}
  .post-body{white-space:pre-wrap;font-size:14px;line-height:1.6}
  input,textarea{width:100%;box-sizing:border-box;padding:8px;font:inherit;border:1px solid #bbb;border-radius:4px;margin:4px 0 10px}
  button{background:#1d3a6e;color:#fff;border:0;padding:10px 18px;border-radius:4px;font:inherit;cursor:pointer}
</style></head><body>
<header><strong>테스트 창업지원센터 · 공지사항</strong><br>
<small>시연용 가상 게시판입니다. 공식 API가 없는 기관 게시판을 대신합니다. <a href="/live.html">← 실시간 알림으로 돌아가기</a></small></header>
<form method="post" action="/board/posts">
  <strong>새 공고 올리기</strong>
  <input name="title" value="${escapeHtml(DRAFT.title)}" required>
  <textarea name="body" rows="6" required>${escapeHtml(DRAFT.body)}</textarea>
  <button>게시</button>
</form>
${items}
</body></html>`;
}

export function createTestBoard(storePath) {
  const load = async () => {
    try {
      return JSON.parse(await readFile(storePath, 'utf8'));
    } catch {
      return SEED_POSTS;
    }
  };

  const router = express.Router();
  router.get('/', async (_req, res) => res.send(renderPage(await load())));
  router.post('/posts', express.urlencoded({ extended: false }), async (req, res) => {
    const title = req.body.title?.trim();
    const body = req.body.body?.trim();
    if (title && body) {
      const post = { id: `post-${Date.now()}`, title, body, createdAt: new Date().toISOString().slice(0, 10) };
      await writeFile(storePath, JSON.stringify([post, ...(await load())], null, 1));
    }
    res.redirect('/board');
  });
  return router;
}

export const TEST_BOARD_SELECTORS = { item: 'article.post', title: '.post-title', body: '.post-body' };
