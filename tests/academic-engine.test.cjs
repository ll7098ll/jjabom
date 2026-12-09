const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../dist/academic-engine.js');

const date = '2026-03-09'; // Monday
const cell = (subjectId, teacherId) => ({ subjectId, teacherId });

function school() {
  const plan = E.createYear(2026);
  for (const [id, grade] of [['4-1', 4], ['4-2', 4], ['5-1', 5]]) {
    const week = [[cell('math'), cell('english', 'teacher1')], [null, cell('music')], [null], [null], [null]];
    plan.classes.push({ id, grade, name: id, versions: [{ from: '2026-03-01', week }] });
  }
  return plan;
}

function event(id, type, extra = {}) {
  return { id, type, title: id, start: date, end: date, scope: 'school', ...extra };
}

function save(plan, item) {
  assert.equal(E.validateEvent(plan, item), null);
  plan.events = [...plan.events.filter(old => old.id !== item.id), item];
}

function fieldTrip(extra = {}) {
  return event('trip', 'replace', { scope: 'class', target: '4-1', fromPeriod: 1, toPeriod: 2, subjectId: 'creative', ...extra });
}

test('행사 교시만 대체하고 휴일·미배정·학급·교사 합계를 구분한다', () => {
  const plan = school();
  const before = E.summarize(plan, '4-1');
  const other = E.summarize(plan, '4-2');
  save(plan, fieldTrip());
  const after = E.summarize(plan, '4-1');
  assert.equal(after.annual.schoolDays, before.annual.schoolDays);
  assert.equal(after.annual.unassigned, before.annual.unassigned);
  assert.equal(after.annual.periods, before.annual.periods);
  assert.equal(after.annual.subjects.math, before.annual.subjects.math - 1);
  assert.equal(after.annual.subjects.english, before.annual.subjects.english - 1);
  assert.equal(after.annual.subjects.creative, 2);
  assert.equal(after.annual.teachers.teacher1, before.annual.teachers.teacher1 - 1);
  assert.deepEqual(E.summarize(plan, '4-2').annual, other.annual);
  const lesson = E.resolveDay(plan, '4-1', date).lessons[1];
  assert.deepEqual(lesson.original, { subjectId: 'english', teacherId: 'teacher1' });
  assert.deepEqual(lesson.eventIds, ['trip']);
  assert.equal(lesson.teacherId, null);
  plan.events = [];
  assert.deepEqual(E.summarize(plan, '4-1').annual, before.annual);
});

test('윤년 2월 말, 학기와 월별 소계가 연간 값과 일치한다', () => {
  const plan = school();
  plan.year = 2027;
  plan.secondTerm = '2027-08-20';
  const { days, terms, annual, months } = E.summarize(plan, '4-1');
  assert.equal(days.length, 366);
  assert.equal(days[0].date, '2027-03-01');
  assert.equal(days.at(-1).date, '2028-02-29');
  assert.equal(days.find(day => day.date === '2027-08-19').term, 1);
  assert.equal(days.find(day => day.date === '2027-08-20').term, 2);
  assert.equal(Object.keys(months).length, 12);
  for (const field of ['schoolDays', 'periods', 'unassigned']) {
    assert.equal(annual[field], terms[0][field] + terms[1][field]);
    assert.equal(annual[field], Object.values(months).reduce((sum, month) => sum + month[field], 0));
  }
  assert.equal(annual.periods, Object.values(annual.subjects).reduce((a, b) => a + b, annual.unassigned));
});

test('요일 변경과 단축·연장 적용 전 원래 교시를 확인할 수 있다', () => {
  const plan = school();
  save(plan, event('exchange', 'weekday', { weekday: 1, scope: 'grade', target: 4 }));
  save(plan, event('extra', 'length', { periods: 4, scope: 'class', target: '4-1' }));
  const changed = E.resolveDay(plan, '4-1', date);
  assert.deepEqual(changed.lessons.map(item => item.subjectId), [null, 'music', null, null]);
  assert.deepEqual(changed.baseLessons.map(item => item.subjectId), ['math', 'english']);
  assert.equal(E.resolveDay(plan, '4-2', date).lessons.length, 2);
  assert.equal(E.resolveDay(plan, '5-1', date).lessons[0].subjectId, 'math');
  save(plan, event('extra', 'length', { periods: 1, scope: 'class', target: '4-1' }));
  assert.equal(E.resolveDay(plan, '4-1', date).lessons.length, 1);
  assert.equal(E.resolveDay(plan, '4-1', date).open, true);
});

test('공제 사유가 겹쳐도 한 번만 제외하고 명시한 범위만 수업일로 다시 연다', () => {
  const plan = school();
  const baseline = E.summarize(plan, '4-1').annual;
  save(plan, event('holiday', 'closed'));
  save(plan, event('vacation', 'closed'));
  assert.equal(E.summarize(plan, '4-1').annual.schoolDays, baseline.schoolDays - 1);
  const closed = E.resolveDay(plan, '4-1', date);
  assert.equal(closed.lessons.length, 0);
  assert.equal(closed.baseLessons.length, 2);
  assert.match(E.validateEvent(plan, fieldTrip()), /휴업일/);
  save(plan, event('resume', 'open', { scope: 'grade', target: '4' }));
  assert.equal(E.resolveDay(plan, '4-1', date).open, true);
  assert.equal(E.resolveDay(plan, '5-1', date).open, false);
  save(plan, event('one-again', 'closed', { scope: 'class', target: '4-1' }));
  assert.equal(E.resolveDay(plan, '4-1', date).open, false);
  const weekend = { start: '2026-03-14', end: '2026-03-14' };
  save(plan, event('saturday', 'open', weekend));
  assert.deepEqual(E.resolveDay(plan, '4-1', weekend.start).lessons.map(item => item.subjectId), ['math', 'english']);
});

test('교시별 대체, 겹치는 안내, 대상 교시 밖의 수업과 충돌을 판별한다', () => {
  const plan = school();
  const first = fieldTrip({ assignments: { 2: cell('art') } });
  save(plan, first);
  assert.deepEqual(E.resolveDay(plan, '4-1', date).lessons.map(l => l.subjectId), ['creative', 'art']);
  save(plan, event('notice', 'note'));
  assert.match(E.validateEvent(plan, { ...first, id: 'same' }), /1교시/);
  assert.match(E.validateEvent(plan, { ...first, id: 'different', fromPeriod: 2, assignments: { 2: cell('math') } }), /2교시/);
  assert.match(E.validateEvent(plan, event('shorter', 'length', { periods: 1 })), /운영 교시/);
  assert.match(E.validateEvent(plan, event('close', 'closed')), /휴업일/);
  save(plan, event('second-class', 'replace', { scope: 'class', target: '4-2', fromPeriod: 1, toPeriod: 2, subjectId: 'math' }));
  save(plan, { ...first, title: '수정한 이름' });
});

test('새 기본시간표는 적용 시작일부터 해당 학급에만 반영된다', () => {
  const plan = school();
  const cls = plan.classes[0];
  cls.versions.unshift({ from: '2026-08-24', week: [[cell('art')], [], [], [], []] });
  assert.equal(E.resolveDay(plan, cls.id, '2026-08-17').lessons[0].subjectId, 'math');
  assert.equal(E.resolveDay(plan, cls.id, '2026-08-24').lessons[0].subjectId, 'art');
  assert.equal(E.resolveDay(plan, '4-2', '2026-08-24').lessons[0].subjectId, 'math');
});

test('잘못된 날짜·범위·수업 정보는 저장 전에 안내한다', () => {
  const plan = school();
  for (const invalid of [
    event('bad', 'closed', { start: '2026-02-29' }),
    event('bad', 'closed', { end: '2027-03-01' }),
    event('bad', 'closed', { end: '2026-03-01' }),
    event('bad', 'note', { scope: 'class', target: 'none' }),
    event('bad', 'length', { periods: 11 }),
    fieldTrip({ fromPeriod: 3 }),
    fieldTrip({ subjectId: undefined, assignments: { 2: cell('music') } })
  ]) assert.equal(typeof E.validateEvent(plan, invalid), 'string');
  assert.equal(E.makeWeek(4).length, 5);
  assert.ok(E.makeWeek(4).flat().every(item => item === null));
});

test('수업일 지정 또는 연장 취소가 남아 있는 행사에 미치는 영향을 확인한다', () => {
  const plan = school();
  const dates = { start: '2026-03-14', end: '2026-03-14' };
  save(plan, event('saturday', 'open', dates));
  save(plan, event('longer', 'length', { ...dates, periods: 3 }));
  save(plan, fieldTrip({ ...dates, fromPeriod: 3, toPeriod: 3 }));
  assert.match(E.validateRemoval(plan, 'saturday'), /휴업일/);
  assert.match(E.validateRemoval(plan, 'longer'), /운영 교시/);
  assert.equal(E.validateRemoval(plan, 'trip'), null);
  assert.match(E.validateEvent(plan, event('longer', 'note', dates)), /운영 교시/);
});
