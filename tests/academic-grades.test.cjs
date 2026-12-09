const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../dist/academic-engine.js');
const { prepare } = require('../dist/academic-grades.js');

const year = 2026;
const firstDay = '2026-03-01';
const monday = '2026-03-09';

function event(id, scope, target, type = 'closed') {
  return { id, title: id, type, scope, target, start: monday, end: monday };
}

function version(from, mondayLessons) {
  return { from, week: [mondayLessons, [null], [null], [null], [null]] };
}

test('학급이 없는 자료에도 독립된 여섯 학년 시간표를 만든다', () => {
  const source = E.createYear(year);
  const prepared = prepare(source);
  assert.equal(Object.hasOwn(prepared, 'classes'), false);
  assert.deepEqual(prepared.grades.map(row => [row.id, row.grade, row.name]),
    Array.from({ length: 6 }, (_, index) => ['grade-' + (index + 1), index + 1, (index + 1) + '학년']));
  assert.deepEqual(prepared.grades[5].versions[0], { from: firstDay, week: E.makeWeek(6) });
  prepared.grades[0].versions[0].week[0][0] = { subjectId: 'korean' };
  assert.equal(prepared.grades[1].versions[0].week[0][0], null);
  assert.deepEqual(source.classes, []);
});

test('학년 공통 과목과 첫 학기 목표를 유지하고 학급 개별 일정은 확대하지 않는다', () => {
  const source = E.createYear(year);
  const math = { subjectId: 'math' };
  const art = { subjectId: 'art' };
  const after = '2026-09-01';
  source.secondTerm = '2026-08-25';
  source.gradeHours = { base: { 3: [4, 5, 5, 5, 5] }, weeks: { [monday]: { 3: [3] } } };
  source.allocations = { 3: { targets: { math: 135 } } };
  source.classes = [
    { id: 'b', grade: 3, term1Targets: { math: 60, art: 32 }, versions: [
      version(firstDay, [math, art, { subjectId: 'music', teacherId: 'a' }]),
      version(after, [math, art, math])] },
    { id: 'a', grade: 3, term1Targets: { math: 60, art: 30 }, versions: [
      version(firstDay, [math, math, { subjectId: 'music', teacherId: 'b' }, art])] },
    { id: 'x', grade: 4, versions: [version(firstDay, [math])] }
  ];
  source.events = [event('전교', 'school', ''), event('학년', 'grade', 3), event('학급', 'class', 'x')];
  const prepared = prepare(source);
  const g3 = prepared.grades[2];
  assert.deepEqual(g3.term1Targets, { math: 60 });
  assert.deepEqual(g3.versions[0].week[0], [math, null, { subjectId: 'music' }, null, null]);
  assert.equal(g3.versions[1].from, after);
  assert.equal(g3.versions[1].week[0][2], null);
  assert.deepEqual(prepared.grades[3].versions[0].week[0], [math]);
  assert.deepEqual(prepared.events.map(item => item.id), ['전교', '학년']);
  assert.equal(prepared.secondTerm, source.secondTerm);
  assert.deepEqual(prepared.gradeHours, source.gradeHours);
  assert.deepEqual(prepared.allocations, source.allocations);
  const reordered = prepare({ ...source, classes: [...source.classes].reverse() });
  assert.deepEqual(reordered, prepared);
  prepared.allocations[3].targets.math = 140;
  assert.equal(source.allocations[3].targets.math, 135);
  assert.equal(source.events.length, 3);
});

test('저장한 학년별 버전·목표·일정을 다시 열 때 그대로 복원한다', () => {
  const plan = prepare(E.createYear(year));
  plan.grades[1].versions.push(version('2026-08-22', [{ subjectId: 'math' }]));
  plan.grades[1].term1Targets = { math: 75 };
  plan.events.push(event('현장체험', 'grades', [1, 3]));
  plan.gradeHours = { weeks: { [monday]: { 3: [3, null, null, null, null] } } };
  const { grades, ...stored } = JSON.parse(JSON.stringify(plan));
  assert.deepEqual(prepare({ ...stored, classes: grades }), plan);
  assert.deepEqual(prepare({ ...stored, grades, classes: [] }), plan);
  const restored = prepare(JSON.parse(JSON.stringify(plan)));
  assert.deepEqual(restored, plan);
  restored.grades[1].versions[1].week[0][0].subjectId = 'korean';
  assert.equal(plan.grades[1].versions[1].week[0][0].subjectId, 'math');
});

test('복수 학년 수업일과 교시 변경은 선택한 학년의 날짜와 시수에만 반영된다', () => {
  const plan = prepare(E.createYear(year));
  plan.events.push(event('휴업', 'school', ''));
  const resume = event('개학', 'grades', [1, 3], 'open');
  assert.equal(E.validateEvent(plan, resume), null);
  plan.events.push(resume);
  const shorter = { ...event('단축', 'grades', [1, 3], 'length'), periods: 2 };
  assert.equal(E.validateEvent(plan, shorter), null);
  plan.events.push(shorter);
  assert.deepEqual(plan.grades.map(row => E.resolveDay(plan, row.id, monday).lessons.length), [2, 0, 2, 0, 0, 0]);
  assert.ok(E.validateEvent(plan, { ...shorter, id: '다른교시', target: [3, 5], periods: 3 }));
  for (const target of [[], [0, 1], [1, 7], [1, 1], [1.5], ['1'], null, 1]) {
    assert.match(E.validateEvent(plan, { ...resume, target }), /학년/);
  }
});
