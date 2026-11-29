// 작은 JSON 파일 저장소. 서버를 재시작해도 구독자와 알림 내역이 남도록 한다.
import { readFile, writeFile } from 'node:fs/promises';

export async function readJson(path, fallback) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch {
    return fallback;
  }
}

export const writeJson = (path, value) => writeFile(path, JSON.stringify(value, null, 1));
