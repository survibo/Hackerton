import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseBoard } from '../src/watcher/boardParser.js';
import { extractBodyText } from '../src/watcher/detailBody.js';
import { createWatcher } from '../src/watcher/watcher.js';

const BASE = 'https://example.org/board';
const SELECTORS = { item: 'li', title: 'a', link: 'a', detailBody: '.body' };

function boardHtml(titles) {
  return `<ul>${titles.map((t) => `<li><a href="/post/${t}">글 ${t}</a></li>`).join('')}</ul>`;
}

test('parseBoard: link 선택자로 상대 주소를 절대 주소로 바꾼다', () => {
  const posts = parseBoard(boardHtml(['a', 'b']), SELECTORS, BASE);
  assert.deepEqual(posts.map((p) => p.url), ['https://example.org/post/a', 'https://example.org/post/b']);
  assert.equal(posts[0].title, '글 a');
});

test('parseBoard: href 옵션은 onclick 같은 곳에서 주소를 뽑고, 제목 없는 행은 버린다', () => {
  const html = `<table><tr onclick="go('7')"><td><a>공고</a></td></tr><tr onclick="go('8')"><td><a></a></td></tr></table>`;
  const href = (item) => `/view?id=${/go\('(\d+)'/.exec(item.attr('onclick'))[1]}`;
  const posts = parseBoard(html, { item: 'tr', title: 'a', href }, BASE);
  assert.equal(posts.length, 1);
  assert.equal(posts[0].url, 'https://example.org/view?id=7');
});

test('extractBodyText: 공백을 정리하고 엔티티를 풀고 4000자로 자른다', () => {
  assert.equal(extractBodyText('<div class="body"> a  &amp;quot;b&amp;quot;\n c </div>', '.body'), 'a "b" c');
  assert.equal(extractBodyText(`<div class="body">${'가'.repeat(5000)}</div>`, '.body').length, 4000);
});

// fetch를 흉내 낸다: 목록 주소는 현재 게시판 HTML을, 상세 주소는 본문을 돌려준다. 'broken' 글은 실패한다.
function fakeFetch(board) {
  const requested = [];
  const impl = async (url) => {
    requested.push(url);
    if (url === BASE) return new Response(boardHtml(board.titles));
    if (url.endsWith('/broken')) return new Response('', { status: 500 });
    return new Response(`<div class="body">본문 ${url.split('/').pop()}</div>`);
  };
  return { impl, requested };
}

async function until(condition) {
  for (let i = 0; i < 200 && !condition(); i++) await new Promise((r) => setTimeout(r, 10));
  assert.ok(condition(), '조건이 시간 안에 충족되지 않음');
}

async function withWatcher(options, run) {
  const dir = await mkdtemp(join(tmpdir(), 'watcher-test-'));
  const calls = [];
  const watcher = createWatcher({
    statePath: join(dir, 'state.json'),
    onNewPost: async (post, target, meta) => { calls.push({ post, target, meta }); },
    detailDelayMs: 0,
    ...options,
  });
  try {
    await run(watcher, calls, join(dir, 'state.json'));
  } finally {
    watcher.stop();
    await rm(dir, { recursive: true, force: true });
  }
}

const target = (extra = {}) => ({ id: 't', name: '테스트', url: BASE, intervalMs: 3_600_000, selectors: SELECTORS, ...extra });

test('처음 방문하면 최신 previewCount개만 silent로 넘기고 본문을 채운다', async () => {
  const board = { titles: ['e', 'd', 'c', 'b', 'a'] }; // 최신순
  const { impl } = fakeFetch(board);
  await withWatcher({ targets: [target()], previewCount: 2, fetchImpl: impl }, async (watcher, calls) => {
    await watcher.start();
    await until(() => calls.length === 2);
    assert.deepEqual(calls.map((c) => c.post.title), ['글 d', '글 e']); // 최신 글이 마지막
    assert.ok(calls.every((c) => c.meta?.silent === true));
    assert.equal(calls[1].post.body, '본문 e');
    assert.equal(watcher.status()[0].seenCount, 5); // 나머지도 본 글로 기록
  });
});

test('previewCount 기본값 0이거나 preview:false인 대상은 처음 방문에 아무것도 넘기지 않는다', async () => {
  for (const options of [{ targets: [target()] }, { targets: [target({ preview: false })], previewCount: 3 }]) {
    const { impl } = fakeFetch({ titles: ['b', 'a'] });
    await withWatcher({ ...options, fetchImpl: impl }, async (watcher, calls) => {
      await watcher.start();
      await until(() => watcher.status()[0].lastCheckedAt);
      await new Promise((r) => setTimeout(r, 30));
      assert.equal(calls.length, 0);
    });
  }
});

test('두 번째 방문부터는 새 글만 silent 없이 넘긴다', async () => {
  const board = { titles: ['b', 'a'] };
  const { impl } = fakeFetch(board);
  await withWatcher({ targets: [target()], previewCount: 1, fetchImpl: impl }, async (watcher, calls, statePath) => {
    await watcher.start();
    await until(() => calls.length === 1);
    watcher.stop();

    board.titles = ['c', 'broken', ...board.titles]; // 재시작 후 새 글 2개 (하나는 상세 페이지 실패)
    const restarted = createWatcher({
      targets: [target()], statePath, previewCount: 1, detailDelayMs: 0, fetchImpl: impl,
      onNewPost: async (post, t, meta) => { calls.push({ post, meta }); },
    });
    await restarted.start();
    await until(() => calls.length === 3);
    restarted.stop();

    const fresh = calls.slice(1);
    assert.deepEqual(fresh.map((c) => c.post.title), ['글 c', '글 broken']);
    assert.ok(fresh.every((c) => !c.meta?.silent));
    assert.equal(fresh[0].post.body, '본문 c');
    assert.equal(fresh[1].post.body, ''); // 상세 실패 시 제목만으로 진행
  });
});
