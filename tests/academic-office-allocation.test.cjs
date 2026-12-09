const test = require('node:test');
const assert = require('node:assert/strict');
const B = require('../dist/academic-band-allocation.js');
const A = require('../dist/academic-office-allocation.js');
const L = require('../dist/academic-office-layout.js');

test('시간 배당 기준은 선택한 학년도의 학년군별 교과와 증감 범위를 표시한다', () => {
  const table = A.standards(2028);
  const grid = L.grid(table);
  assert.deepEqual(grid.headers[0].map(c=>[c.text,c.col,c.colSpan]), [
    ['1~2학년군',0,3], ['3~4학년군',3,3], ['5~6학년군',6,3]]);
  assert.ok(table.rows.some(row => row[0] === '건강한 생활'));
  const pe = table.rows.find(row => row[3] === '체육');
  assert.deepEqual(pe.slice(4,6),[204,'204~244']);
  assert.deepEqual(grid.body.at(-1).filter(c=>c.colSpan===2).map(c=>c.text),[1744,1972,2176]);
});

test('두 학년도의 실제 본교시수와 국가 기준 간 증감은 교과군 단위로 계산한다', () => {
  const state = B.read({grade:4,year:2027,
    plan:{year:2027,allocations:{4:{targets:{social:105,ethics:33,math:0}}}},
    pairedPlan:{year:2026,allocations:{3:{targets:{social:105,ethics:34}}}},
    record:{goals:{society:285}}});
  const report = A.cohort(state,2027);
  const body = L.grid(report).body;
  const social = body.find(row=>row.some(c=>c.text === '사회'));
  assert.deepEqual(social.map(c=>c.text),['사회/도덕','사회',272,105,105,277,5]);
  assert.deepEqual(social.map(c=>c.rowSpan),[2,1,2,1,1,2,2]);
  const ethics = body.find(row=>row.some(c=>c.text === '도덕'));
  assert.deepEqual(ethics.map(c=>[c.col,c.text]),[[1,'도덕'],[3,34],[4,33]]);
  const math = report.rows.find(row=>row[0]==='수학');
  assert.deepEqual(math.slice(3),['미입력',0,'미입력','—']);
  assert.equal(body.at(-1)[0].role,'total');
});

test('이전 자료의 교과군 합계는 개별 과목 시수를 추정하지 않고 보존한다', () => {
  const state=B.read({grade:4,year:2027,plan:{year:2027,allocations:{4:{
    targets:{social:100,ethics:35},companion:{society:140}}}}});
  const row=A.cohort(state,2027).rows.find(r=>r[0]==='사회/도덕');
  assert.deepEqual(row,['사회/도덕','',272,140,135,275,3]);
});
