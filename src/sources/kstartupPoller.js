// K-Startup 폴러: 주기적으로 최신 공고 한 페이지를 읽고, 처음 보는 공고만 onNewNotice로 넘긴다.
// 저장은 onNewNotice가 책임지므로 폴러는 본 공고를 따로 기억하지 않는다(isKnown이 기준).

const DEFAULT_MAX_PER_CHECK = 5;

/**
 * @param {{intervalMs: number, maxPerCheck?: number,
 *          fetchLatest: () => Promise<object[]>, isKnown: (id: string) => boolean,
 *          onNewNotice: (notice: object) => Promise<void>}} options
 */
export function createKstartupPoller({ intervalMs, maxPerCheck = DEFAULT_MAX_PER_CHECK, fetchLatest, isKnown, onNewNotice }) {
  const status = { lastCheckedAt: null, lastError: null, foundCount: 0, skippedCount: 0 };
  let timer = null;
  let running = false;

  // 응답은 최신순이므로, 상한을 넘으면 가장 최신 maxPerCheck건만 남기고 오래된 쪽을 건너뛴다.
  // 건너뛴 공고는 저장되지 않으므로 다음 확인에서 다시 처음 보는 공고로 잡힌다(의도된 동작).
  // 첫 확인에서 LLM 추출 호출이 한꺼번에 몰리는 것을 막기 위한 상한이다.
  function pickTargets(latest) {
    const fresh = latest.filter((notice) => !isKnown(notice.id));
    status.skippedCount += Math.max(0, fresh.length - maxPerCheck);
    return fresh.slice(0, maxPerCheck).reverse(); // 오래된 것부터 처리
  }

  async function deliver(notice) {
    try {
      await onNewNotice(notice);
      status.foundCount += 1;
    } catch (error) {
      // 한 건 실패가 나머지 공고를 막지 않게 한다.
      status.lastError = `${notice.id}: ${error.message}`;
    }
  }

  async function checkOnce() {
    if (running) return; // 이전 확인이 끝나지 않았으면 건너뛴다
    running = true;
    status.lastError = null;
    try {
      for (const notice of pickTargets(await fetchLatest())) await deliver(notice);
    } catch (error) {
      status.lastError = error.message;
    } finally {
      status.lastCheckedAt = new Date().toISOString();
      running = false;
    }
  }

  return {
    checkOnce,
    start() {
      if (timer) return;
      checkOnce();
      timer = setInterval(checkOnce, intervalMs);
      timer.unref(); // 폴러가 프로세스 종료를 막지 않게 한다
    },
    stop() {
      clearInterval(timer);
      timer = null;
    },
    status: () => ({ ...status }),
  };
}
