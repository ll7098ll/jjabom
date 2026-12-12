'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
require('../dist/engine.js');
const engine = globalThis.TimetableEngine;

function model(count) {
  const ids = Array.from({length: count}, (_, i) => i + 1);
  return {
    periods: 2, spreadDays: false,
    classes: ids.map(i => ({id: 'c' + i, grade: 3, name: '3학년 ' + i + '반'})),
    teachers: ids.map(i => ({id: 't' + i, name: '교사' + i})),
    subjects: [{id: 'pe', name: '체육'}],
    rooms: [{id: 'hall', name: '강당', capacity: 2}],
    requirements: ids.map(i => ({id: 'r' + i, classId: 'c' + i, teacherId: 't' + i,
      roomId: 'hall', subjectId: 'pe', hours: 1})),
    timeRules: [{id: 'pinned', grade: 3, subjectId: 'pe', mode: 'only', slots: [0]}]
  };
}

test('완성된 시간표는 부분 배정과 달리 필수 시수, 시간 조건, 교과 배정과 요일 분산까지 확인한다', () => {
  const m = model(1);
  const {lessons} = engine.generate(m);
  assert.equal(engine.validateSchedule(m, lessons), null);
  assert.equal(engine.validate(m, []), null);
  assert.match(engine.validateSchedule(m, []), /주당 시수.*0차시/);
  const excess = [...lessons, {...lessons[0], slot:8}];
  assert.match(engine.validateSchedule(m, excess), /주당 시수.*2차시/);
  assert.match(engine.validateSchedule(m, excess.slice(1)), /시간 조건/);
  m.requirements[0].hours = 2;
  m.timeRules = [];
  m.spreadDays = true;
  assert.match(engine.validateSchedule(m, [...lessons, {...lessons[0], slot:1}]), /요일 분산/);
  m.integration = {grades:{3:{hours:[2,0,2,2,2]}}};
  assert.match(engine.validateSchedule(m, excess), /기본시간표/);
  m.requirements = [];
  assert.equal(engine.validateSchedule(m, []), null);
});

test('강당 동시 배정에서도 학급과 담당 교사의 중복은 생성·저장 검증에서 같은 오류를 낸다', () => {
  for (const [key, sharedId, expected] of [['teacherId', 't1', /교사1/], ['classId', 'c1', /3학년 1반/]]) {
    const m = model(2);
    m.requirements[1][key] = sharedId;
    const lessons = m.requirements.map(r => ({requirementId: r.id, slot: 0}));
    const message = engine.validate(m, lessons);
    assert.match(message, /월요일 1교시.*겹칩니다/);
    assert.match(message, expected);
    assert.equal(engine.fitsRoomRules(m, lessons), false);
    assert.equal(engine.generate(m).message, message);
  }
});

test('강당은 설정한 학급 수만큼 연속 두 교시를 공유하며 일반실은 한 학급만 받는다', () => {
  const m = model(2);
  m.requirements.forEach(req => { req.hours = 2; req.consecutive = true; });
  m.timeRules[0].slots.push(1);
  const shared = engine.generate(m);
  assert.equal(shared.ok, true, shared.message);
  assert.deepEqual(shared.lessons.map(l => l.slot), [0, 0, 1, 1]);
  const room = m.rooms[0];
  for (const fields of [{kind: 'standard'}, {kind: 'auditorium', capacity: 1}, {kind: undefined, capacity: undefined}]) {
    Object.assign(room, fields);
    assert.match(engine.validate(m, shared.lessons), /월요일 1교시.*강당.*겹칩니다/);
    assert.equal(engine.generate(m).ok, false);
  }
});

test('강당의 정기 학급 예약과 같은 날짜에 실제로 만나는 방문 수업만큼 주간 자리를 차감한다', () => {
  const m = model(4);
  m.rooms[0].capacity = 3;
  m.rooms[0].bookings = [{id: 'b', slot: 0, classId: 'c4', label: '학급 체육'}];
  m.requirements = m.requirements.slice(0, 1);
  m.visits = [2, 3].map((i, index) => ({id: 'v' + i, classId: 'c' + i, teacherId: 't' + i,
    roomId: 'hall', slot: 0, role: '예술강사', title: '무용' + i,
    start: index ? '2026-03-16' : '2026-03-09', end: index ? '2026-03-16' : '2026-03-09'}));
  const remaining = engine.generate(m);
  assert.equal(remaining.ok, true, remaining.message);
  assert.equal(engine.validate(m, remaining.lessons), null);
  m.visits[0].end = '2026-03-16';
  assert.match(engine.validate(m, remaining.lessons), /2026-03-16.*1교시.*강당.*겹칩니다/);
  assert.equal(engine.generate(m).ok, false);
  m.visits = [];
  delete m.rooms[0].bookings[0].classId;
  assert.match(engine.validate(m, remaining.lessons), /학급 체육.*겹칩니다/);
  assert.equal(engine.generate(m).ok, false);
});

test('강당 정원 초과 오류는 같은 교시의 전담 수업과 고정 예약, 정원을 함께 표시한다', () => {
  const m = model(4);
  m.rooms[0].capacity = 3;
  m.requirements = m.requirements.slice(0, 2);
  m.rooms[0].bookings = [3, 4].map(i => ({id: 'b' + i, label: i + '반 활동', slot: 0, classId: 'c' + i}));
  const lessons = m.requirements.map(req => ({requirementId: req.id, slot: 0}));
  const issue = engine.validate(m, lessons);
  assert.match(issue, /월요일 1교시.*강당.*최대 3학급.*3반 활동.*4반 활동.*교사1.*교사2.*겹칩니다/);
  assert.equal(engine.generate(m).message, issue);
});

test('한 교사의 세 수업이 같은 두 교시로 제한되면 해당 교사와 겹치는 시간대를 알려 준다', () => {
  const m = model(3);
  m.timeRules[0].slots = [0, 8];
  m.requirements.forEach(req => { req.teacherId = 't1'; req.roomId = ''; });
  assert.match(engine.generate(m).message, /교사1.*3차시.*월요일 1교시.*화요일 1교시.*겹칩니다/);
});
