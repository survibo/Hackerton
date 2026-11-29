// 추출이 끝난 공고 목록(data/notices.json). 수집 스크립트가 파일을 바꾸면 다시 읽는다.
import { readFile, stat } from 'node:fs/promises';
import { writeJson } from './jsonFile.js';

export function createNoticeStore(path) {
  let list = [];
  let mtimeMs = 0;

  // 쓰는 도중이라 읽기에 실패하면 이전 목록을 유지한다.
  async function load() {
    try {
      const current = (await stat(path)).mtimeMs;
      if (current !== mtimeMs) {
        list = JSON.parse(await readFile(path, 'utf8'));
        mtimeMs = current;
      }
    } catch { /* 이전 목록 유지 */ }
    return list;
  }

  async function addNow(notice) {
    await load();
    if (list.some((existing) => existing.id === notice.id)) return;
    list = [notice, ...list];
    await writeJson(path, list);
    mtimeMs = (await stat(path)).mtimeMs;
  }

  // 여러 감시 대상이 동시에 추가해도 서로의 쓰기를 덮어쓰지 않도록 한 줄로 세운다.
  let queue = Promise.resolve();

  return {
    load,
    has: (id) => list.some((notice) => notice.id === id),
    add(notice) {
      queue = queue.then(() => addNow(notice)).catch(() => {});
      return queue;
    },
  };
}
