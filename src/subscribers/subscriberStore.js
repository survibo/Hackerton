// 구독자: 회사 프로필과 알림을 받을 곳. 새 공고가 뜨면 구독자마다 따로 자격을 판정한다.
import { randomBytes } from 'node:crypto';
import { readJson, writeJson } from '../storage/jsonFile.js';

export const GUEST_ID = 'guest'; // 로그인하지 않은 방문자가 함께 쓰는 체험용 구독자

const newTopic = () => `jiwon-${randomBytes(5).toString('hex')}`;

/**
 * @param {string} path 저장 파일
 * @param {{profile: object, ntfyTopic: string|null}} guestDefaults
 */
export async function createSubscriberStore(path, guestDefaults) {
  const subscribers = await readJson(path, {});
  subscribers[GUEST_ID] = { id: GUEST_ID, email: null, ...guestDefaults, ...subscribers[GUEST_ID], ntfyTopic: guestDefaults.ntfyTopic };

  const save = () => writeJson(path, subscribers);

  return {
    get: (id) => subscribers[id] ?? null,
    all: () => Object.values(subscribers),
    /** 처음 보는 사용자는 개인 알림 주제를 만들어 등록한다. */
    async ensure(id, email) {
      if (!subscribers[id]) {
        subscribers[id] = { id, email, profile: null, ntfyTopic: newTopic(), joinedAt: new Date().toISOString() };
        await save();
      }
      return subscribers[id];
    },
    /**
     * 구독자 한 명을 고친다. 계정에 쌓이는 값: profile, facts(회사 사실), answers(공고별 확인 결과),
     * tracked(담은 공고), reminded(보낸 재알림), lastVisitAt·previousVisitAt.
     * @param {(current: object) => object} change 현재 값을 받아 바꿀 항목만 돌려준다
     */
    async update(id, change) {
      subscribers[id] = { ...subscribers[id], ...change(subscribers[id]) };
      await save();
      return subscribers[id];
    },
  };
}
