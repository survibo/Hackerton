import test from 'node:test';
import { guardByTitle } from '../src/extract/titleGuard.js';
import assert from 'node:assert/strict';
import { judge, stageOf, ageBandOf, VERDICT } from '../src/domain/eligibility.js';
import { buildReport, programKey, redactForFreePlan } from '../src/domain/report.js';
import { createRequirementResolver } from '../src/domain/requirements.js';
import { dueReminders, TRACK_STATUS } from '../src/domain/tracking.js';
import { isTrustworthyRule } from '../src/extract/requirementStructurer.js';

const junho = { region: '서울', yearsInBusiness: 2, industry: 'AI·SW', ceoAge: 34 };

const openToAll = {
  forStartups: true,
  regions: ['전국'],
  stages: ['1년미만', '2년미만', '3년미만'],
  ageBands: ['만 20세 이상 ~ 만 39세 이하', '만 40세 이상'],
  industries: ['전체'],
};

test('업력 2년은 3년미만 구간, 34세는 20~39세 구간', () => {
  assert.equal(stageOf(2), '3년미만');
  assert.equal(stageOf(0.5), '1년미만');
  assert.equal(stageOf(12), '10년이상');
  assert.equal(ageBandOf(34), '만 20세 이상 ~ 만 39세 이하');
});

test('모든 조건을 충족하면 충족', () => {
  assert.equal(judge(junho, openToAll).verdict, VERDICT.PASS);
});

test('지역이 다르면 미충족', () => {
  const result = judge(junho, { ...openToAll, regions: ['부산'] });
  assert.equal(result.verdict, VERDICT.FAIL);
  assert.equal(result.checks.find((c) => c.name === '지역').verdict, VERDICT.FAIL);
});

test('조건을 모르면 충족으로 세지 않고 확인 필요', () => {
  assert.equal(judge(junho, { ...openToAll, industries: null }).verdict, VERDICT.UNKNOWN);
});

test('미충족이 하나라도 있으면 확인 필요보다 미충족이 우선', () => {
  assert.equal(judge(junho, { ...openToAll, industries: null, regions: ['부산'] }).verdict, VERDICT.FAIL);
});

test('창업기업 대상이 아닌 공고는 미충족', () => {
  assert.equal(judge(junho, { ...openToAll, forStartups: false }).verdict, VERDICT.FAIL);
});

test('리포트: 마감된 보조금만 놓친 지원금 합계에 넣는다', () => {
  const notice = (id, applyEnd, supportType, maxAmountKrw, conditions = openToAll) =>
    ({ id, applyEnd, supportType, maxAmountKrw, conditions });
  const report = buildReport(junho, [
    notice('마감-보조금-1억', '2026-11-20', '보조금', 100_000_000),
    notice('마감-보조금-금액미상', '2026-11-25', '보조금', null),
    notice('마감-투자-5억', '2026-11-21', '투자', 500_000_000),
    notice('마감-교육', '2026-11-22', '비현금', null),
    notice('접수중-5천', '2026-12-10', '보조금', 50_000_000),
    notice('오래전마감', '2026-09-01', '보조금', 900_000_000),
    notice('지역불일치', '2026-11-20', '보조금', 300_000_000, { ...openToAll, regions: ['부산'] }),
    notice('확인필요', '2026-12-01', '보조금', 70_000_000, { ...openToAll, industries: null }),
  ], '2026-11-29');

  assert.equal(report.scanned, 7);
  assert.equal(report.missedFunding.count, 3);
  assert.deepEqual(report.missedFunding.grant, { count: 2, amountKnownCount: 1, totalMaxAmountKrw: 100_000_000 });
  assert.deepEqual(report.missedFunding.otherCash, [{ type: '투자', count: 1, amountKnownCount: 1, totalMaxAmountKrw: 500_000_000 }]);
  assert.equal(report.missedFunding.items[0].notice.id, '마감-보조금-1억');
  assert.equal(report.missedOther.count, 1);
  assert.equal(report.open.count, 1);
  assert.equal(report.open.items[0].daysLeft, 11);
  assert.equal(report.needsCheck.count, 1);
});

test('조회 기간을 늘리면 더 오래전에 마감된 공고도 포함한다', () => {
  const old = { id: '9월', applyEnd: '2026-09-01', supportType: '보조금', maxAmountKrw: 900_000_000, conditions: openToAll };
  assert.equal(buildReport(junho, [old], '2026-11-29', 30).missedFunding.count, 0);
  assert.equal(buildReport(junho, [old], '2026-11-29', 365).missedFunding.grant.totalMaxAmountKrw, 900_000_000);
});

test('판정할 수 없는 추가 조건이 있으면 충족으로 세지 않는다', () => {
  assert.equal(judge(junho, { ...openToAll, extraRequirements: [] }).verdict, VERDICT.PASS);
  const result = judge(junho, { ...openToAll, extraRequirements: ['투자 유치 실적 1천만 원 이상'] });
  assert.equal(result.verdict, VERDICT.UNKNOWN);
  assert.match(result.checks.at(-1).reason, /투자 유치 실적/);
});

test('같은 사업의 차수·기간연장 공고는 한 건으로 묶는다', () => {
  assert.equal(
    programKey('2026년 특허출원·등록 비용 바우처 지원사업 (상반기 / 5차)'),
    programKey('2026년 특허출원·등록 비용 바우처 지원사업 (하반기 1차)'),
  );
  assert.notEqual(programKey('바른동행 3차 모집'), programKey('바른동행 SEED 투자 프로그램 참여기업 모집'));

  const round = (id, title, applyEnd, maxAmountKrw) => ({ id, title, applyEnd, supportType: '보조금', maxAmountKrw, conditions: openToAll });
  const report = buildReport(junho, [
    round('a', '특허 바우처 지원사업 (상반기 / 5차)', '2026-11-01', 2_500_000),
    round('b', '특허 바우처 지원사업 (하반기 1차)', '2026-11-20', 2_500_000),
  ], '2026-11-29');
  assert.equal(report.missedFunding.count, 1);
  assert.equal(report.missedFunding.items[0].rounds, 2);
  assert.equal(report.missedFunding.grant.totalMaxAmountKrw, 2_500_000);
});

test('마감된 공고는 마감 당시의 업력으로 판정한다', () => {
  // 지금 2년 차(3년미만 구간). 1년 전에는 1년 차였으므로 "2년미만" 대상 공고에 자격이 있었다.
  const under2 = { id: 'x', title: '초기기업 지원', applyEnd: '2025-12-01', supportType: '보조금', maxAmountKrw: 10_000_000, conditions: { ...openToAll, stages: ['2년미만'] } };
  assert.equal(buildReport(junho, [under2], '2026-11-29', 365).missedFunding.count, 1);
  const openNow = { ...under2, applyEnd: '2026-12-10' };
  assert.equal(buildReport(junho, [openNow], '2026-11-29', 365).open.count, 0);
});

test('무료 플랜은 목록마다 앞의 3건만 판정 근거를 내려준다', () => {
  const notices = Array.from({ length: 5 }, (_, i) => ({
    id: `n${i}`, title: `서로 다른 사업 ${'가나다라마'[i]}`, applyEnd: '2026-12-10', supportType: '보조금', maxAmountKrw: 1_000_000,
    conditions: openToAll, evidence: { amount: '최대 100만원' },
  }));
  const free = redactForFreePlan(buildReport(junho, notices, '2026-11-29'));
  assert.equal(free.open.items[2].locked, undefined);
  assert.equal(free.open.items[3].locked, true);
  assert.equal(free.open.items[3].checks[0].reason, null);
  assert.deepEqual(free.open.items[3].notice.evidence, {});
  assert.equal(free.open.grant.totalMaxAmountKrw, 5_000_000); // 요약 숫자는 그대로
});

test('헤드라인: 확정 금액과 "추가 조건만 맞았다면"의 최대 금액을 따로 낸다', () => {
  const grant = (id, title, applyEnd, maxAmountKrw, conditions) => ({ id, title, applyEnd, supportType: '보조금', maxAmountKrw, conditions });
  const clear = { ...openToAll, extraRequirements: [] };
  const report = buildReport(junho, [
    grant('a', '확정 사업', '2026-11-10', 10_000_000, clear),
    grant('b', '투자 실적 필요 사업', '2026-10-05', 100_000_000, { ...openToAll, extraRequirements: ['투자 유치 실적'] }),
    grant('c', '업종 불명 사업', '2026-10-06', 500_000_000, { ...clear, industries: null }),
  ], '2026-11-29', 365);

  assert.equal(report.headline.confirmedKrw, 10_000_000);
  assert.equal(report.headline.maxKrw, 110_000_000); // 기본 자격을 확인하지 못한 c는 넣지 않는다
  assert.equal(report.headline.biggest.title, '투자 실적 필요 사업');
  assert.equal(report.headline.latest.title, '확정 사업');
  assert.equal(report.missedConditional.count, 1);
  assert.equal(report.needsCheck.count, 1);
  const october = report.monthly.find((entry) => entry.month === '2026-10');
  assert.deepEqual([october.confirmedKrw, october.conditionalKrw], [0, 100_000_000]);
  assert.equal(report.monthly.length, 12);
});

test('조건 하나 차이: 미충족이 하나뿐인 자금 지원만 모으고 무엇이 다른지 알려준다', () => {
  const grant = (id, title, conditions, supportType = '보조금') => ({ id, title, applyEnd: '2026-12-20', supportType, maxAmountKrw: 10_000_000, conditions });
  const clear = { ...openToAll, extraRequirements: [] };
  const report = buildReport(junho, [
    grant('a', '부산 기업 지원', { ...clear, regions: ['부산'] }),
    grant('b', '부산 바이오 지원', { ...clear, regions: ['부산'], industries: ['바이오·헬스'] }), // 두 가지가 다르다
    grant('c', '부산 교육', { ...clear, regions: ['부산'] }, '비현금'),
    grant('d', '주관기관 모집', { ...clear, forStartups: false }),
  ], '2026-11-29', 365);

  assert.deepEqual(report.nearMiss.items.map((item) => item.notice.id), ['a']);
  assert.equal(report.nearMiss.items[0].gap.name, '지역');
});

test('제목 검사: 제목이 대상을 좁히는데 조건이 열려 있으면 확인하지 못한 것으로 낮춘다', () => {
  const notice = (title, conditions) => guardByTitle({ title, conditions: { ...openToAll, ...conditions } }).conditions;
  assert.equal(notice('보령시 청년창업 육성사업 모집', {}).ageBands, null);
  assert.equal(notice('보령시 청년창업 육성사업 모집', {}).regions, null);
  assert.equal(notice('[경남] 함안군 지원사업', {}).regions, null);
  assert.deepEqual(notice('2026년 창업기업 상시 모집 공고', {}).regions, ['전국']); // "상시"는 지명이 아니다
  assert.deepEqual(notice('부산시 창업 지원', { regions: ['부산'] }).regions, ['부산']); // 이미 좁혀져 있으면 그대로
  assert.deepEqual(notice('청년 창업 지원', { ageBands: ['만 20세 이상 ~ 만 39세 이하'] }).ageBands, ['만 20세 이상 ~ 만 39세 이하']);
});

// ---------- 계정에 쌓이는 정보: 추가 조건 해소, 담은 공고 ----------

const OPEN_CONDITIONS = { forStartups: true, regions: ['전국'], stages: ['3년미만'], ageBands: ['만 20세 이상 ~ 만 39세 이하'], industries: ['전체'] };
const MEMBER = { region: '서울', yearsInBusiness: 2, industry: 'AI·SW', ceoAge: 34 };

test('추가 조건: 직접 확인한 결과와 회사 사실로 해소되고, 직접 확인이 우선한다', () => {
  const conditions = { ...OPEN_CONDITIONS, extraRequirements: ['소상공인', '일본어 발표 가능'] };
  const rules = { 소상공인: { fact: 'smallBusiness', expect: true } };
  const extra = (known) => judge(MEMBER, conditions, createRequirementResolver({ rules, ...known }));

  assert.equal(judge(MEMBER, conditions).verdict, VERDICT.UNKNOWN);
  assert.equal(extra({ facts: { smallBusiness: true } }).verdict, VERDICT.UNKNOWN); // 하나가 남았다
  assert.equal(extra({ facts: { smallBusiness: false } }).verdict, VERDICT.FAIL);
  assert.equal(extra({ facts: { smallBusiness: true }, answers: { 일본어발표가능: true } }).verdict, VERDICT.PASS);
  assert.equal(extra({ facts: { smallBusiness: false }, answers: { 소상공인: true, 일본어발표가능: true } }).verdict, VERDICT.PASS);
});

test('문장 연결 규칙: 수치 기준, 복합 조건, 의향이 섞인 문장은 받아들이지 않는다', () => {
  assert.equal(isTrustworthyRule('소상공인', { fact: 'smallBusiness', expect: true }), true);
  assert.equal(isTrustworthyRule('투자 유치 이력 없음', { fact: 'invested', expect: false }), true);
  assert.equal(isTrustworthyRule('투자 유치 이력 없음', { fact: 'invested', expect: true }), false);
  assert.equal(isTrustworthyRule('투자 유치 희망', { fact: 'invested', expect: true }), false);
  assert.equal(isTrustworthyRule('2025년 매출액 1억원 이하 소상공인', { fact: 'smallBusiness', expect: true }), false);
  assert.equal(isTrustworthyRule('공무원 5급 이상 경력', { fact: 'sme', expect: true }), false);
  assert.equal(isTrustworthyRule('1인 창조기업', { fact: 'soleCreative', expect: true }), true);
});

test('재알림: 관심으로 담은 접수 중 공고만, 단계마다 한 번씩', () => {
  const notices = [
    { id: 'far', applyEnd: '2026-06-30' }, { id: 'week', applyEnd: '2026-06-06' },
    { id: 'tomorrow', applyEnd: '2026-06-02' }, { id: 'applied', applyEnd: '2026-06-02' }, { id: 'closed', applyEnd: '2026-05-30' },
  ];
  const watching = { status: TRACK_STATUS.WATCHING };
  const tracked = { far: watching, week: watching, tomorrow: watching, closed: watching, applied: { status: TRACK_STATUS.APPLIED } };
  const stages = (reminded) => dueReminders(tracked, reminded, notices, '2026-06-01').map(({ notice, stage }) => `${notice.id}:${stage}`);

  assert.deepEqual(stages({}), ['week:7', 'tomorrow:1']);
  assert.deepEqual(stages({ week: [7], tomorrow: [7] }), ['tomorrow:1']);
  assert.deepEqual(stages({ week: [7], tomorrow: [7, 1] }), []);
});
