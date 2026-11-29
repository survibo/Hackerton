// 게시판 감시기: 주기적으로 글 목록을 읽고, 처음 보는 글만 onNewPost로 넘긴다.
// 본 글의 id를 파일에 저장하므로 서버를 재시작해도 같은 글을 다시 알리지 않는다.
import { readFile, writeFile } from 'node:fs/promises';
import { parseBoard } from './boardParser.js';

const USER_AGENT = 'MissedGrantsWatcher/0.1 (contest demo)';

async function loadState(statePath) {
  try {
    return JSON.parse(await readFile(statePath, 'utf8'));
  } catch {
    return {};
  }
}

/**
 * @param {{targets: Array<{id: string, name: string, url: string, intervalMs: number, selectors: object}>,
 *          statePath: string|URL, onNewPost: (post, target) => Promise<void>}} options
 */
export function createWatcher({ targets, statePath, onNewPost }) {
  const status = new Map(targets.map((t) => [t.id, { lastCheckedAt: null, lastError: null, seenCount: 0 }]));
  const timers = [];
  let state = {};

  async function check(target) {
    const info = status.get(target.id);
    try {
      const response = await fetch(target.url, {
        headers: { 'user-agent': USER_AGENT },
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const posts = parseBoard(await response.text(), target.selectors, target.url);

      const isFirstVisit = !state[target.id];
      const seen = new Set(state[target.id] ?? []);
      const fresh = posts.filter((post) => !seen.has(post.id));

      state[target.id] = [...seen, ...fresh.map((post) => post.id)];
      await writeFile(statePath, JSON.stringify(state));
      Object.assign(info, { lastCheckedAt: new Date().toISOString(), lastError: null, seenCount: state[target.id].length });

      // 처음 등록한 게시판의 기존 글은 기준선으로만 삼고 알리지 않는다.
      if (isFirstVisit) return;
      for (const post of fresh) await onNewPost(post, target);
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
