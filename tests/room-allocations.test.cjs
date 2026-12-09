'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../dist/room-allocations.js');

const monday = '2026-03-09', later = '2026-03-16';
const use = (id, target, slot = 0) => ({id, ...target, slot});
const visit = (id, classId, date, roomId = '') => ({
  id, classId, start: date, end: date, slot: 0, roomId, title: '방문 ' + id
});
function setup() {
  return {periods: 2, classes: [
    {id: 'a', name: '3학년 1반'}, {id: 'b', name: '3학년 2반'}, {id: 'c', name: '4학년 1반'}
  ], rooms: [{id: 'lab', name: '과학실'}, {id: 'hall', name: '강당', capacity: 2}],
  requirements: [{id: 'weekly', classId: 'a', roomId: 'hall'}]};
}

test('전담 위치가 먼저 확정되며 같은 반이나 남은 강당 자리를 초과한 신청만 미배정된다', () => {
  const m = setup(), [lab, hall] = m.rooms;
  lab.allocations = [use('same-class', {classId: 'a'})];
  hall.allocations = [use('free-seat', {classId: 'b'}), use('over', {classId: 'c'})];
  const lessons = [{requirementId: 'weekly', slot: 0}];
  const result = A.resolve(m, lessons);
  assert.deepEqual(result.assigned, [{...hall.allocations[0], roomId: 'hall'}]);
  assert.match(result.conflicts[0].message, /월요일 1교시.*과학실.*3학년 1반.*전담.*겹칩니다/);
  assert.match(result.conflicts[1].message, /강당.*전담.*3학년 2반.*최대 2학급/);
  assert.equal(A.availableSlots(m, lessons, 'lab', {classId: 'b'}).includes(0), false);
  assert.equal(A.availableSlots(m, lessons, 'hall', {classId: 'b'}, 'free-seat').includes(1), true);
  assert.equal(A.availableSlots(m, lessons, 'hall', {classId: 'b'}, 'free-seat').includes(0), true);
});

test('동시 학년 공용 시간마다 실제 사용할 반이 하나씩 남아야 하고 특정 학급 배정은 그 반을 차지한다', () => {
  const m = setup(), [lab, hall] = m.rooms;
  const grade = {grade: 3};
  lab.allocations = [use('shared', grade)];
  hall.allocations = [use('fixed', {classId: 'a'}), use('another', grade)];
  const result = A.resolve(m, []);
  assert.deepEqual(result.assigned.map(r => r.id), ['shared', 'fixed']);
  assert.deepEqual(result.conflicts.map(r => r.id), ['another']);
  assert.equal(A.availableSlots(m, [], 'lab', {classId: 'a'}, 'shared').includes(0), false);
  hall.allocations = [use('shared-hall', grade)];
  assert.equal(A.resolve(m, []).assigned.length, 2);
  assert.equal(A.availableSlots(m, [], 'hall', {classId: 'a'}).includes(0), false);
  assert.equal(A.availableSlots(m, [], 'hall', {classId: 'c'}).includes(0), true);
});

test('학년 공용 시간은 날짜별로 다른 반이 사용할 수 있고 날짜가 다른 방문 수업은 합산하지 않는다', () => {
  const m = setup(), [lab] = m.rooms;
  lab.allocations = [use('shared', {grade: 3})];
  m.visits = [visit('first', 'a', monday), visit('second', 'b', later)];
  assert.equal(A.resolve(m).assigned.length, 1);
  m.visits[0].end = later;
  const result = A.resolve(m);
  assert.equal(result.assigned.length, 0);
  assert.match(result.conflicts[0].message, /2026-03-16 1교시.*3학년.*0개/);
  assert.equal(A.resolveDate(m, [], monday).assigned.length, 1);
  assert.equal(A.resolveDate(m, [], later).assigned.length, 0);
  assert.equal(A.resolveDate(m, [], '2026-03-10').conflicts.length, 0);
});

test('고정 사용과 불가 시간, 학년 운영 교시를 제외하고 학급 없는 예약은 강당 전체를 차지한다', () => {
  const m = setup(), [lab, hall] = m.rooms;
  m.classBlocked = {a: [0]};
  m.integration = {grades: {3: {hours: [1, 2, 2, 2, 2]}, 4: {hours: [2, 2, 2, 2, 2]}}};
  hall.bookings = [{id: 'event', slot: 0, label: '전교 행사'}, {id: 'class', slot: 8, classId: 'b', label: '학급 체육'}];
  lab.blocked = [8];
  assert.deepEqual(A.availableSlots(m, [], 'lab', {classId: 'a'}).slice(0, 3), [9, 16, 17]);
  assert.ok(A.availableSlots(m, [], 'lab', {grade: 3}).includes(0));
  assert.ok(!A.availableSlots(m, [], 'hall', {classId: 'c'}).includes(0));
  assert.ok(A.availableSlots(m, [], 'hall', {classId: 'c'}).includes(8));
  assert.ok(!A.availableSlots(m, [], 'hall', {classId: 'b'}).includes(8));
});

test('실제 날짜는 학사일정의 요일 변경과 단축·휴업을 따라가고 이미 반영된 방문 수업을 한 번만 센다', () => {
  const m = setup(), [lab, hall] = m.rooms;
  lab.allocations = [use('one', {classId: 'a'})];
  hall.allocations = [use('two', {classId: 'b'}), use('closed', {classId: 'c'})];
  const academic = {kind: 'academic', subjectId: 'math'};
  const days = m.classes.map((cls, i) => ({cls, day: {lessons: i === 2 ? [] : [i === 0 ?
    {kind: 'rotation', title: '순환 수업', roomId: 'hall'} : academic]}}));
  m.visits = [visit('rot', 'a', monday, 'hall')];
  const moved = A.resolveDate(m, [{requirementId: 'weekly', slot: 0}], monday, days);
  assert.deepEqual(moved.assigned.map(r => r.id), ['two']);
  assert.deepEqual(moved.conflicts.map(r => r.id), ['one']);
  assert.match(moved.conflicts[0].message, /2026-03-09.*순환 수업/);
  assert.deepEqual(A.resolveDate(m, [], monday, days.map(({cls}) => ({cls, day: {lessons: []}}))), {assigned: [], conflicts: []});
});

test('이전 자료의 빈 배정, 범위를 벗어난 교시와 중복 식별자는 다른 정상 배정을 손상시키지 않는다', () => {
  const m = setup();
  assert.equal(A.validate(m), null);
  assert.deepEqual(A.resolve(m), {assigned: [], conflicts: []});
  m.rooms[0].allocations = [use('outside', {classId: 'a'}, 45), use('old', {classId: 'b'}, 3),
    use('ok', {classId: 'c'}), use('ok', {classId: 'b'}, 8)];
  const result = A.resolve(m);
  assert.match(A.validate(m), /교시/);
  assert.deepEqual(result.assigned.map(r => r.id), ['ok']);
  assert.equal(result.conflicts.length, 3);
});

test('먼저 신청한 빈 시간에도 전담 생성과 방문·순환 배정이 우선한다', () => {
  require('../dist/engine.js');
  const E = globalThis.TimetableEngine;
  const V = require('../dist/visits.js'), R = require('../dist/rotation.js');
  const m = {...setup(), subjects:[{id:'science', name:'과학'}],
    teachers:[{id:'t', name:'김교사'}], spreadDays:false};
  m.requirements = [{id:'r', classId:'b', teacherId:'t', subjectId:'science', roomId:'lab', hours:1}];
  m.timeRules = [{id:'rule', grade:3, subjectId:'science', mode:'only', slots:[0]}];
  m.rooms[0].allocations = [use('담임', {classId:'a'})];
  const weekly = E.generate(m);
  assert.equal(weekly.ok, true, weekly.message);
  assert.equal(weekly.lessons[0].slot, 0);
  assert.match(A.resolve(m, weekly.lessons).conflicts[0].message, /과학실.*전담 수업/);

  m.requirements = [];
  const rotation = R.plan(m, [], {id:'rotation', teacherId:'t', roomId:'lab', start:monday, end:monday,
    slots:[0], extraSlots:[], excludedDates:[], targets:[{classId:'b', hours:1}]});
  assert.deepEqual(rotation.sessions, [{classId:'b', date:monday, slot:0}]);
  m.visits = [{...visit('강사', 'b', monday, 'lab'), teacherId:'t', role:'예술강사'}];
  assert.equal(V.validate(m, []), null);
  assert.equal(A.resolveDate(m, [], monday).conflicts.length, 1);
  assert.equal(A.resolveDate(m, [], later).assigned[0].id, '담임');
});
