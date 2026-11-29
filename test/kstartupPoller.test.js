import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createKstartupPoller } from '../src/sources/kstartupPoller.js';

const notices = (...ids) => ids.map((id) => ({ id: `k-${id}` })); // 최신순

function makePoller({ latest, known = [], maxPerCheck, onNewNotice }) {
  const delivered = [];
  const poller = createKstartupPoller({
    intervalMs: 1_000_000,
    maxPerCheck,
    fetchLatest: async () => latest,
    isKnown: (id) => known.includes(id),
    onNewNotice: onNewNotice ?? (async (n) => { delivered.push(n.id); }),
  });
  return { poller, delivered };
}

test('처음 보는 공고만 오래된 순으로 넘긴다', async () => {
  const { poller, delivered } = makePoller({ latest: notices(5, 4, 3, 2), known: ['k-3'] });
  await poller.checkOnce();
  assert.deepEqual(delivered, ['k-2', 'k-4', 'k-5']);
  assert.equal(poller.status().foundCount, 3);
  assert.ok(poller.status().lastCheckedAt);
});

test('maxPerCheck 상한을 넘기면 건너뛴 건수만 센다', async () => {
  const { poller, delivered } = makePoller({ latest: notices(7, 6, 5, 4, 3, 2, 1), maxPerCheck: 3 });
  await poller.checkOnce();
  assert.deepEqual(delivered, ['k-5', 'k-6', 'k-7']);
  assert.equal(poller.status().foundCount, 3);
  assert.equal(poller.status().skippedCount, 4);
});

test('기본 상한은 5건', async () => {
  const { poller, delivered } = makePoller({ latest: notices(1, 2, 3, 4, 5, 6, 7) });
  await poller.checkOnce();
  assert.equal(delivered.length, 5);
  assert.equal(poller.status().skippedCount, 2);
});

test('onNewNotice가 던져도 다음 공고와 다음 확인이 계속된다', async () => {
  const delivered = [];
  let failOnce = true;
  const { poller } = makePoller({
    latest: notices(3, 2, 1),
    onNewNotice: async (n) => {
      if (n.id === 'k-1' && failOnce) { failOnce = false; throw new Error('저장 실패'); }
      delivered.push(n.id);
    },
  });
  await poller.checkOnce();
  assert.deepEqual(delivered, ['k-2', 'k-3']);
  assert.match(poller.status().lastError, /k-1.*저장 실패/);
  assert.equal(poller.status().foundCount, 2);

  await poller.checkOnce(); // 실패한 공고는 저장되지 않았으니 다시 시도된다
  assert.ok(delivered.includes('k-1'));
  assert.equal(poller.status().lastError, null);
});

test('fetchLatest가 던져도 폴러는 살아 있다', async () => {
  let fail = true;
  const delivered = [];
  const poller = createKstartupPoller({
    intervalMs: 1_000_000,
    fetchLatest: async () => { if (fail) throw new Error('네트워크'); return notices(1); },
    isKnown: () => false,
    onNewNotice: async (n) => { delivered.push(n.id); },
  });
  await poller.checkOnce();
  assert.equal(poller.status().lastError, '네트워크');
  fail = false;
  await poller.checkOnce();
  assert.deepEqual(delivered, ['k-1']);
});
