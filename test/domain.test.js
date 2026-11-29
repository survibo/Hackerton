import test from 'node:test';
import assert from 'node:assert/strict';
import { judge, stageOf, ageBandOf, VERDICT } from '../src/domain/eligibility.js';
import { buildReport } from '../src/domain/report.js';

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
