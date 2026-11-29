// 돈과 자격에 직접 영향을 주는 규칙만 확인한다: 판정, 리포트 집계, 무료 플랜 가림, 추가 조건 해소, 재알림.
import { expect, test } from 'vitest';
import { TRACK_STATUS, VERDICT } from '../shared/constants.js';
import type { Conditions, Notice, SupportType } from '../shared/types.js';
import { ageMargin, judge, stageMargin, stageOf } from '../server/domain/eligibility.js';
import { buildReport, programKey, redactForFreePlan, withoutItems } from '../server/domain/report.js';
import { normalizeProfile } from '../shared/profile.js';
import { createRequirementResolver } from '../server/domain/requirements.js';
import { dueReminders } from '../server/domain/tracking.js';
import { isQuoted } from '../server/extract/extractor.js';
import { isTrustworthyRule } from '../server/extract/requirementStructurer.js';
import { guardByTitle } from '../server/extract/titleGuard.js';

const junho = { region: '서울', yearsInBusiness: 2, industries: ['AI·SW'], ceoAge: 34 };
const TODAY = '2026-11-29';

const openToAll: Conditions = {
  forStartups: true,
  regions: ['전국'],
  stages: ['1년미만', '2년미만', '3년미만'],
  ageBands: ['만 20세 이상 ~ 만 39세 이하', '만 40세 이상'],
  industries: ['전체'],
};
const clear: Conditions = { ...openToAll, extraRequirements: [] };

function notice(id: string, applyEnd: string, maxAmountKrw: number | null, conditions: Conditions = openToAll, supportType: SupportType = '보조금', title = id): Notice {
  return { id, title, applyEnd, maxAmountKrw, conditions, supportType, source: '테스트', org: null, category: null, url: 'https://example.com', applyStart: null, evidence: { amount: '최대 금액' } };
}

test('판정: 모두 충족하면 충족, 하나라도 다르면 미충족, 모르는 조건이 있으면 확인 필요', () => {
  expect(stageOf(2)).toBe('3년미만');
  expect(stageOf(-1)).toBe('예비창업자');
  expect(judge(junho, openToAll).verdict).toBe(VERDICT.PASS);
  expect(judge(junho, { ...openToAll, regions: ['부산'] }).verdict).toBe(VERDICT.FAIL);
  expect(judge(junho, { ...openToAll, industries: null }).verdict).toBe(VERDICT.UNKNOWN);
  expect(judge(junho, { ...openToAll, industries: null, regions: ['부산'] }).verdict).toBe(VERDICT.FAIL); // 미충족이 우선
  expect(judge(junho, { ...openToAll, forStartups: false }).verdict).toBe(VERDICT.FAIL);
  expect(judge(junho, { ...openToAll, extraRequirements: ['투자 유치 실적 1천만 원 이상'] }).verdict).toBe(VERDICT.UNKNOWN);
});

test('리포트: 마감된 보조금만 놓친 지원금 합계에 넣는다', () => {
  const report = buildReport(junho, [
    notice('마감-보조금-1억', '2026-11-20', 100_000_000),
    notice('마감-보조금-금액미상', '2026-11-25', null),
    notice('마감-투자-5억', '2026-11-21', 500_000_000, openToAll, '투자'),
    notice('마감-교육', '2026-11-22', null, openToAll, '비현금'),
    notice('접수중-5천', '2026-12-10', 50_000_000),
    notice('오래전마감', '2026-09-01', 900_000_000),
    notice('지역불일치', '2026-11-20', 300_000_000, { ...openToAll, regions: ['부산'] }),
    notice('확인필요', '2026-12-01', 70_000_000, { ...openToAll, industries: null }),
  ], TODAY);

  expect(report.scanned).toBe(7);
  expect(report.missedFunding.count).toBe(3);
  expect(report.missedFunding.grant).toEqual({ count: 2, amountKnownCount: 1, totalMaxAmountKrw: 100_000_000 });
  expect(report.missedFunding.otherCash).toEqual([{ type: '투자', count: 1, amountKnownCount: 1, totalMaxAmountKrw: 500_000_000 }]);
  expect(report.missedOther.count).toBe(1);
  expect(report.open.items[0].daysLeft).toBe(11);
  expect(report.needsCheck.count).toBe(1);
  expect(buildReport(junho, [notice('9월', '2026-09-01', 900_000_000)], TODAY, 365).missedFunding.grant.totalMaxAmountKrw).toBe(900_000_000);
});

test('리포트: 같은 사업의 차수 공고는 한 건으로 묶는다', () => {
  expect(programKey('2026년 특허출원·등록 비용 바우처 지원사업 (상반기 / 5차)')).toBe(programKey('2026년 특허출원·등록 비용 바우처 지원사업 (하반기 1차)'));
  expect(programKey('바른동행 3차 모집')).not.toBe(programKey('바른동행 SEED 투자 프로그램 참여기업 모집'));

  const report = buildReport(junho, [
    notice('a', '2026-11-01', 2_500_000, openToAll, '보조금', '특허 바우처 지원사업 (상반기 / 5차)'),
    notice('b', '2026-11-20', 2_500_000, openToAll, '보조금', '특허 바우처 지원사업 (하반기 1차)'),
  ], TODAY);
  expect(report.missedFunding.count).toBe(1);
  expect(report.missedFunding.items[0].rounds).toBe(2);
  expect(report.missedFunding.grant.totalMaxAmountKrw).toBe(2_500_000);
});

test('리포트: 마감된 공고는 마감 당시의 업력으로 판정한다', () => {
  // 지금 2년 차(3년미만 구간). 1년 전에는 1년 차였으므로 "2년미만" 대상 공고에 자격이 있었다.
  const under2 = { ...openToAll, stages: ['2년미만'] };
  expect(buildReport(junho, [notice('x', '2025-12-01', 10_000_000, under2)], TODAY, 365).missedFunding.count).toBe(1);
  expect(buildReport(junho, [notice('x', '2026-12-10', 10_000_000, under2)], TODAY, 365).open.count).toBe(0);
});

test('리포트: 헤드라인은 확정 금액과 "추가 조건만 맞았다면"의 최대 금액을 따로 낸다', () => {
  const report = buildReport(junho, [
    notice('확정 사업', '2026-11-10', 10_000_000, clear),
    notice('투자 실적 필요 사업', '2026-10-05', 100_000_000, { ...openToAll, extraRequirements: ['투자 유치 실적'] }),
    notice('업종 불명 사업', '2026-10-06', 500_000_000, { ...clear, industries: null }),
  ], TODAY, 365);

  expect(report.headline.confirmedKrw).toBe(10_000_000);
  expect(report.headline.maxKrw).toBe(110_000_000); // 기본 자격을 확인하지 못한 공고는 넣지 않는다
  expect(report.headline.biggest?.title).toBe('투자 실적 필요 사업');
  // 조건부로 놓친 목록에는 기본 조건을 확인하지 못한 공고도 들어가고, 추가 조건만 남은 것이 앞에 온다.
  expect(report.missedConditional.items.map((item) => item.notice.id)).toEqual(['투자 실적 필요 사업', '업종 불명 사업']);
  expect(report.needsCheck.count).toBe(0); // 확인 필요는 접수 중인 공고만
  expect(report.monthly).toHaveLength(12);
  expect(report.monthly.find((entry) => entry.month === '2026-10')).toMatchObject({ confirmedKrw: 0, conditionalKrw: 100_000_000 });
});

test('리포트: 조건 하나 차이는 미충족이 하나뿐인 자금 지원만 모은다', () => {
  const report = buildReport(junho, [
    notice('a', '2026-12-20', 10_000_000, { ...clear, regions: ['부산'] }),
    notice('b', '2026-12-20', 10_000_000, { ...clear, regions: ['부산'], industries: ['농식품'] }), // 두 가지가 다르다
    notice('c', '2026-12-20', 10_000_000, { ...clear, regions: ['부산'] }, '비현금'),
    notice('d', '2026-12-20', 10_000_000, { ...clear, forStartups: false }),
  ], TODAY, 365);
  expect(report.nearOpen.items.map((item) => item.notice.id)).toEqual(['a']);
  expect(report.nearOpen.items[0].gap).toMatchObject({ name: '지역', margin: null, close: false });
  expect(report.nearMiss.count).toBe(0); // 접수 중인 공고는 마감 쪽에 넣지 않는다
});

test('업종: 회사 업종 중 하나라도 대상이면 충족하고, 분류하지 못한 분야(기타)가 있으면 미충족으로 단정하지 않는다', () => {
  const industryOf = (industries: string[], mine: string[]) =>
    judge({ ...junho, industries: mine }, { ...clear, industries }).checks.find((check) => check.name === '업종')!.verdict;
  expect(industryOf(['농식품'], ['AI·SW'])).toBe(VERDICT.FAIL);
  expect(industryOf(['농식품'], ['AI·SW', '농식품'])).toBe(VERDICT.PASS); // 두 분야에 걸친 회사
  expect(industryOf(['전체'], ['기타'])).toBe(VERDICT.PASS);
  expect(industryOf(['기타'], ['AI·SW'])).toBe(VERDICT.UNKNOWN);
  expect(industryOf(['기타'], ['기타'])).toBe(VERDICT.UNKNOWN); // 서로 다른 '기타'일 수 있다
  expect(industryOf(['농식품', '기타'], ['농식품'])).toBe(VERDICT.PASS);
  expect(industryOf(['농식품', '기타'], ['AI·SW'])).toBe(VERDICT.UNKNOWN);

  // 업종을 하나만 저장하던 예전 프로필도 읽는다.
  expect(normalizeProfile({ region: '서울', industry: 'AI·SW', yearsInBusiness: 2, ceoAge: 34 })).toEqual(junho);
  expect(normalizeProfile({ region: '서울', industries: [], yearsInBusiness: 2, ceoAge: 34 })).toBeNull();
});

test('조건 하나 차이: 업력과 나이는 얼마나 벗어났는지 재고, 근소한 차이를 앞에 둔다', () => {
  expect(stageMargin(2, ['1년미만', '2년미만'])).toEqual({ margin: '기준(2년 미만)을 1년 이내로 넘음', close: true });
  expect(stageMargin(6, ['1년미만', '2년미만', '3년미만'])).toMatchObject({ close: false });
  expect(stageMargin(2, ['5년미만', '7년미만'])).toEqual({ margin: '기준(3년 이상)까지 1년 이내 남음', close: true });
  expect(stageMargin(-1, ['1년미만'])).toMatchObject({ close: true }); // 창업하면 풀린다
  expect(stageMargin(3, ['예비창업자'])).toBeNull();
  expect(ageMargin(41, ['만 20세 이상 ~ 만 39세 이하'])).toEqual({ margin: '상한(만 39세)보다 2세 많음', close: true });
  expect(ageMargin(34, ['만 40세 이상'])).toMatchObject({ margin: '하한(만 40세)보다 6세 적음', close: false });

  const report = buildReport(junho, [
    notice('지역이 다름', '2026-12-05', 10_000_000, { ...clear, regions: ['부산'] }),
    notice('업력을 조금 넘음', '2026-12-20', 10_000_000, { ...clear, stages: ['1년미만', '2년미만'] }),
  ], TODAY);
  expect(report.nearOpen.items.map((item) => item.notice.id)).toEqual(['업력을 조금 넘음', '지역이 다름']);
  const free = redactForFreePlan(report, 0);
  expect(free.nearOpen.items[0].gap).toEqual({ name: '업력', reason: null, margin: null, close: null });
});

test('무료 플랜은 목록마다 앞의 3건만 판정 근거를 내려주고, 요약은 건수를 유지한다', () => {
  const notices = Array.from({ length: 5 }, (_, i) => notice(`n${i}`, '2026-12-10', 1_000_000, openToAll, '보조금', `서로 다른 사업 ${'가나다라마'[i]}`));
  const free = redactForFreePlan(buildReport(junho, notices, TODAY));
  expect(free.open.items[2].locked).toBeUndefined();
  expect(free.open.items[3].locked).toBe(true);
  expect(free.open.items[3].checks[0].reason).toBeNull();
  expect(free.open.items[3].notice.evidence).toEqual({});
  expect(free.open.grant.totalMaxAmountKrw).toBe(5_000_000);

  const summary = withoutItems(free);
  expect(summary.open.items).toHaveLength(3);
  expect(summary.open.count).toBe(5);
});

test('추가 조건: 직접 확인한 결과와 회사 사실로 해소되고, 직접 확인이 우선한다', () => {
  const conditions = { ...openToAll, extraRequirements: ['소상공인', '일본어 발표 가능'] };
  const rules = { 소상공인: { fact: 'smallBusiness', expect: true } };
  const verdict = (known: { facts?: Record<string, boolean>; answers?: Record<string, boolean> }) =>
    judge(junho, conditions, createRequirementResolver({ rules, ...known })).verdict;

  expect(verdict({ facts: { smallBusiness: true } })).toBe(VERDICT.UNKNOWN); // 하나가 남았다
  expect(verdict({ facts: { smallBusiness: false } })).toBe(VERDICT.FAIL);
  expect(verdict({ facts: { smallBusiness: true }, answers: { 일본어발표가능: true } })).toBe(VERDICT.PASS);
  expect(verdict({ facts: { smallBusiness: false }, answers: { 소상공인: true, 일본어발표가능: true } })).toBe(VERDICT.PASS);
});

test('문장 연결 규칙: 수치 기준, 복합 조건, 의향이 섞인 문장은 받아들이지 않는다', () => {
  expect(isTrustworthyRule('소상공인', { fact: 'smallBusiness', expect: true })).toBe(true);
  expect(isTrustworthyRule('투자 유치 이력 없음', { fact: 'invested', expect: false })).toBe(true);
  expect(isTrustworthyRule('투자 유치 이력 없음', { fact: 'invested', expect: true })).toBe(false);
  expect(isTrustworthyRule('투자 유치 희망', { fact: 'invested', expect: true })).toBe(false);
  expect(isTrustworthyRule('2025년 매출액 1억원 이하 소상공인', { fact: 'smallBusiness', expect: true })).toBe(false);
  expect(isTrustworthyRule('1인 창조기업', { fact: 'soleCreative', expect: true })).toBe(true);
});

test('제목 검사: 제목이 대상을 좁히는데 조건이 열려 있으면 확인하지 못한 것으로 낮춘다', () => {
  const guarded = (title: string, conditions: Conditions = {}) => guardByTitle({ title, conditions: { ...openToAll, ...conditions } }).conditions;
  expect(guarded('보령시 청년창업 육성사업 모집')).toMatchObject({ ageBands: null, regions: null });
  expect(guarded('[경남] 함안군 지원사업').regions).toBeNull();
  expect(guarded('2026년 창업기업 상시 모집 공고').regions).toEqual(['전국']); // "상시"는 지명이 아니다
  expect(guarded('부산시 창업 지원', { regions: ['부산'] }).regions).toEqual(['부산']); // 이미 좁혀져 있으면 그대로
});

test('금액 근거: 본문에 없는 인용문은 인정하지 않는다', () => {
  const body = '선정 기업에 사업화 자금 최대 5,000만 원을 지원합니다.';
  expect(isQuoted('사업화 자금 최대 5,000만 원', body)).toBe(true);
  expect(isQuoted('최대 1억 원 지원', body)).toBe(false);
  expect(isQuoted(null, body)).toBe(false);
});

test('재알림: 관심으로 담은 접수 중 공고만, 단계마다 한 번씩', () => {
  const notices = [
    notice('far', '2026-06-30', null), notice('week', '2026-06-06', null), notice('tomorrow', '2026-06-02', null),
    notice('applied', '2026-06-02', null), notice('closed', '2026-05-30', null),
  ];
  const stages = (reminded: Record<string, number[]>) => {
    const watching = (id: string) => ({ status: TRACK_STATUS.WATCHING, reminded: reminded[id] ?? [] });
    const tracked = { far: watching('far'), week: watching('week'), tomorrow: watching('tomorrow'), closed: watching('closed'), applied: { status: TRACK_STATUS.APPLIED, reminded: [] } };
    return dueReminders(tracked, notices, '2026-06-01').map((due) => `${due.notice.id}:${due.stage}`);
  };
  expect(stages({})).toEqual(['week:7', 'tomorrow:1']);
  expect(stages({ week: [7], tomorrow: [7] })).toEqual(['tomorrow:1']);
  expect(stages({ week: [7], tomorrow: [7, 1] })).toEqual([]);
});

test('그로블 웹훅: 서명과 시각이 맞아야 받고, 참조값에서 계정 id를 꺼낸다', async () => {
  const { createHmac } = await import('node:crypto');
  const { parseEvent, verifySignature } = await import('../server/groble.js');
  const now = Date.parse('2026-11-29T00:00:00Z');
  const timestamp = String(now / 1000);
  const raw = '{"type":"payment.completed","data":{"object":{"sellerReference":"3f2b8c1e-1111-4222-8333-444455556666"}}}';
  const signature = createHmac('sha256', 'secret').update(`${timestamp}.${raw}`).digest('hex');

  expect(verifySignature('secret', timestamp, raw, [signature], now)).toBe(true);
  expect(verifySignature('secret', timestamp, raw, [undefined, signature], now)).toBe(true); // 이전 비밀 값의 서명
  expect(verifySignature('other', timestamp, raw, [signature], now)).toBe(false);
  expect(verifySignature('secret', timestamp, `${raw} `, [signature], now)).toBe(false);
  expect(verifySignature('secret', timestamp, raw, [signature], now + 6 * 60_000)).toBe(false);
  expect(parseEvent(JSON.parse(raw))).toMatchObject({ type: 'payment.completed', userId: '3f2b8c1e-1111-4222-8333-444455556666' });
  // 테스트 발송의 참조값은 계정 id가 아니다
  expect(parseEvent({ type: 'payment.completed', data: { object: { merchantUid: 'test_merchant_0001', sellerReference: 'usr_sample_42' } } }))
    .toMatchObject({ userId: null, merchantUid: 'test_merchant_0001' });
  expect(parseEvent({ type: 'payment.refunded', data: { object: { merchantUid: 'm1', refund: { partialRefund: true } } } }))
    .toMatchObject({ type: 'payment.refunded', userId: null, merchantUid: 'm1', partialRefund: true });
});
