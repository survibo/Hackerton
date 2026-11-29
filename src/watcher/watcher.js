// 게시판 감시기: 주기적으로 글 목록을 읽고, 처음 보는 글만 onNewPost로 넘긴다.
// 본 글의 id를 파일에 저장하므로 서버를 재시작해도 같은 글을 다시 알리지 않는다.
import { readFile, writeFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseBoard } from './boardParser.js';
import { fetchDetailBody } from './detailBody.js';

const USER_AGENT = 'MissedGrantsWatcher/0.1 (contest demo)';

async function loadState(statePath) {
  try {
    return JSON.parse(await readFile(statePath, 'utf8'));
  } catch {
    return {};
  }
}

/**
 * @param {{targets: Array<{id: string, name: string, url: string, intervalMs: number, preview?: boolean,
 *            selectors: object}>,
 *          statePath: string|URL,
 *          onNewPost: (post, target, meta?: {silent: boolean}) => Promise<void>,
 *          previewCount?: number,   처음 방문한 게시판에서 기존 글 최신 N개를 silent로 넘긴다
 *          detailDelayMs?: number,  상세 페이지 요청 사이 간격 (사이트 부담을 줄이려고)
 *          fetchImpl?: typeof fetch}} options
 */
export function createWatcher({ targets, statePath, onNewPost, previewCount = 0, detailDelayMs = 1000, fetchImpl = globalThis.fetch }) {
  const status = new Map(targets.map((t) => [t.id, { lastCheckedAt: null, lastError: null, seenCount: 0 }]));
  const timers = [];
  let state = {};

  async function fetchPage(url) {
    const response = await fetchImpl(url, {
      headers: { 'user-agent': USER_AGENT },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.text();
  }

  // detailBody 선택자가 있는 대상만 상세 페이지를 읽는다. 실패하면 목록에서 얻은 본문을 그대로 쓴다.
  async function withDetailBodies(posts, target) {
    const selector = target.selectors.detailBody;
    if (!selector) return posts;
    const filled = [];
    for (const [index, post] of posts.entries()) {
      if (index > 0) await sleep(detailDelayMs);
      const body = await fetchDetailBody(post.url, selector, fetchPage);
      filled.push(body ? { ...post, body } : post);
    }
    return filled;
  }

  // 알릴 글과 알림 방식을 정한다. 최초 방문은 기준선만 잡고, 미리보기 대상이면 최신 글 몇 개만 silent로 보여준다.
  function chooseDeliveries(target, posts, fresh, isFirstVisit) {
    if (!isFirstVisit) return fresh.map((post) => ({ post, meta: undefined }));
    if (target.preview === false) return [];
    // 목록은 최신순이므로 뒤집어 넘겨야 로그(최신이 위)에서 최신 글이 맨 위에 온다.
    return posts.slice(0, previewCount).reverse().map((post) => ({ post, meta: { silent: true } }));
  }

  async function check(target) {
    const info = status.get(target.id);
    try {
      const posts = parseBoard(await fetchPage(target.url), target.selectors, target.url);

      const isFirstVisit = !state[target.id];
      const seen = new Set(state[target.id] ?? []);
      const fresh = posts.filter((post) => !seen.has(post.id));
      const deliveries = chooseDeliveries(target, posts, fresh, isFirstVisit);

      state[target.id] = [...seen, ...fresh.map((post) => post.id)];
      await writeFile(statePath, JSON.stringify(state));
      Object.assign(info, { lastCheckedAt: new Date().toISOString(), lastError: null, seenCount: state[target.id].length });

      const withBodies = await withDetailBodies(deliveries.map((d) => d.post), target);
      for (const [index, { meta }] of deliveries.entries()) {
        await (meta ? onNewPost(withBodies[index], target, meta) : onNewPost(withBodies[index], target));
      }
    } catch (error) {
      Object.assign(info, { lastCheckedAt: new Date().toISOString(), lastError: error.message });
    }
  }

  return {
    async start() {
      state = await loadState(statePath);
      for (const target of targets) {
        let running = false;
        const tick = async () => {
          if (running) return; // 이전 확인이 끝나지 않았으면 건너뛴다
          running = true;
          await check(target).finally(() => { running = false; });
        };
        tick();
        timers.push(setInterval(tick, target.intervalMs));
      }
    },
    stop: () => timers.forEach(clearInterval),
    status: () => targets.map(({ id, name, url, intervalMs }) => ({ id, name, url, intervalMs, ...status.get(id) })),
  };
}
