'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
require('../dist/engine.js');

const { defaultModel, generate, validate, gradeOf, classesToAdd, fitsTimeRules, fitsRoomRules } = globalThis.TimetableEngine;
const req = (id, classId, teacherId, subjectId) => ({ id, classId, teacherId, subjectId, hours: 1 });
const rule = (id, mode, slots, hours) => ({ id, grade: 3, subjectId: 'english', mode, slots, hours });

test('배정 오류는 같은 이름의 학급·교사가 있어도 실제 대상 ID와 가능한 교시로 연결한다', () => {
  const draft = model();
  draft.teachers[1].name = draft.teachers[0].name;
  draft.rooms = [{ id: 'lab', name: '과학실' }];
  draft.requirements = [{ ...req('r', 'b', 't2', 'english'), roomId: 'lab', hours: 2 }];
  draft.timeRules = [rule('only-friday', 'only', [32])];
  const issue = generate(draft);
  assert.equal(issue.ok, false);
  assert.deepEqual(issue.conflict, { teacherId: 't2', classId: 'b', roomId: 'lab', availableSlots: [32], ruleId: 'only-friday' });
});

function model() {
  return {
    classes: [{ id: 'a', name: '3학년 1반' }, { id: 'b', name: '햇살반', grade: 3 }, { id: 'c', name: '4-1' }],
    subjects: [{ id: 'english', name: '영어' }, { id: 'music', name: '음악' }],
    teachers: [{ id: 't1', name: '김교사' }, { id: 't2', name: '이교사' }],
    requirements: [
      req('a1', 'a', 't1', 'english'), req('a2', 'a', 't2', 'english'),
      req('b1', 'b', 't1', 'english'), req('b2', 'b', 't2', 'english'),
      req('c1', 'c', 't1', 'english'), req('a3', 'a', 't2', 'music')
    ],
    periods: 2, spreadDays: false, classBlocked: {}
  };
}

test('학교 통합 편성은 학년 운영 교시와 고정 교과를 지키며 하루짜리 기간 수업과 겹치는 전담 배정을 막는다', () => {
  const m = model();
  m.requirements = [req('a1','a','t1','english')];
  m.integration = {year:2026,term:1,grades:{3:{hours:[2,0,0,0,0], week:[[{subjectId:'music'},{subjectId:'english'}],[],[],[],[]]}}};
  m.visits = [{id:'guest',teacherId:'t2',classId:'a',role:'예술강사',title:'연극',start:'2026-04-06',end:'2026-04-06',slot:1}];
  const clash = generate(m);
  assert.equal(clash.ok, false);
  assert.match(clash.message, /2026-04-06.*2교시.*3학년 1반.*겹칩니다/);
  assert.equal(fitsRoomRules(m, [{requirementId:'a1',slot:1}]), false);
  m.visits[0].slot = 0;
  const result = generate(m);
  assert.equal(result.ok, true, result.message);
  assert.equal(result.lessons[0].slot, 1);
  assert.equal(fitsRoomRules(m,result.lessons), true);
  assert.equal(fitsRoomRules(m,[{...result.lessons[0],slot:0}]), false);
  assert.equal(fitsRoomRules(m,[{...result.lessons[0],slot:8}]), false);
});

test('학교의 교사 주당 상한은 여러 반·과목의 배정을 합산하고 상한과 같은 시수를 허용한다', () => {
  const m=model();
  m.integration={grades:{3:{hours:[2,2,2,2,2]},4:{hours:[2,2,2,2,2]}}};
  m.teachers[1].maxWeeklyHours=2;
  const over=generate(m);
  assert.equal(over.ok,false);
  assert.match(over.message,/이교사.*배정은 3차시.*상한 2차시.*1차시/);
  m.teachers[1].maxWeeklyHours=3;
  assert.equal(generate(m).ok,true);
  delete m.integration;
  m.teachers[1].maxWeeklyHours=0;
  assert.equal(generate(m).ok,true);
});

test('연속 편성은 같은 날 두 교시씩 배정하고 둘째 교시의 최소 배정·교사 불가·학급 교과를 검사한다', () => {
  const m = model();
  m.requirements = [{...req('a1','a','t1','english'),hours:4,consecutive:true}];
  m.spreadDays = true;
  m.integration = {grades:{3:{hours:[2,2,2,2,0],week:[]}},classes:{a:{week:[[{subjectId:'music'}],[],[],[],[]]}}};
  m.teachers[0].blocked = [17];
  m.timeRules = [rule('second','minimum',[9,25],2)];
  const result = generate(m);
  assert.equal(result.ok,true,result.message);
  assert.deepEqual(result.lessons.map(l=>l.slot),[8,9,24,25]);
  assert.equal(globalThis.TimetableEngine.fitsDistribution(m,result.lessons),true);
  assert.equal(globalThis.TimetableEngine.fitsDistribution(m,result.lessons.map(l=>l.slot===9?{...l,slot:16}:l)),false);
  m.requirements[0].hours=3;
  assert.match(validate(m),/짝수/);
});

test('학년별 목표에서 기존 학급과 이름을 유지하고 비어 있는 작은 반 번호부터 채운다', () => {
  const existing = Object.freeze([
    { id: 'seed', grade: 3, name: '햇살반' },
    { id: 'two', name: ' ０３ － ０２ ' },
    { id: 'four', name: '3학년 004반' },
    { id: 'custom', grade: 4, name: '3-01' },
    { id: 'short', grade: 4, name: '02반' }
  ].map(Object.freeze));
  const counts = Object.freeze([1, 0, 5, 3, 0, 0]);
  const additions = classesToAdd(existing, counts);
  assert.deepEqual(additions, [
    { grade: 1, name: '1학년 1반' },
    { grade: 3, name: '3학년 3반' }, { grade: 3, name: '3학년 5반' },
    { grade: 4, name: '4학년 1반' }
  ]);
  assert.equal(gradeOf(existing[1]), 3);
  assert.equal(gradeOf(existing[3]), 4);
  assert.deepEqual(classesToAdd([...existing, ...additions], counts), []);
  assert.deepEqual(classesToAdd(existing, [0, 0, 1, 0, 0, 0]), []);
});

test('학년 수와 학급 수를 검증하고 0부터 99까지 허용한다', () => {
  const sizes = [0, 0, 0, 0, 0, 99];
  const additions = classesToAdd([], sizes);
  assert.equal(additions.length, 99);
  assert.deepEqual(additions[98], { grade: 6, name: '6학년 99반' });
  for (const invalid of [null, [], [0, 0, 0, 0, 0], Array(6), [0, 0, 0, 0, 0, 0, 0]]) {
    assert.throws(() => classesToAdd([], invalid), RangeError);
  }
  for (const invalid of [-1, 0.5, 100, Infinity, NaN, '1', null]) {
    assert.throws(() => classesToAdd([], [0, 0, 0, 0, 0, invalid]), RangeError);
  }
});

test('각 반의 영어를 지정 시간에만 배정하고, 담당 교사를 합쳐 반마다 최소 시수를 채운다', () => {
  const m = model();
  m.timeRules = [
    rule('days', 'only', [0, 1, 8, 9, 16, 17]),
    rule('period', 'only', [0, 8, 16, 24, 32]),
    rule('monday', 'minimum', [0, 1], 1),
    rule('tuesday', 'minimum', [8, 9], 1)
  ];
  const result = generate(m);
  assert.equal(result.ok, true, result.message);
  for (const classId of ['a', 'b']) {
    const slots = result.lessons.filter(l => l.classId === classId && l.subjectId === 'english').map(l => l.slot);
    assert.deepEqual(slots.sort((a, b) => a - b), [0, 8]);
  }
  assert.equal(fitsTimeRules(m, result.lessons), true);
  const stale = result.lessons.map(l => l.requirementId === 'b1' ? { ...l, slot: 32 } : l);
  assert.equal(fitsTimeRules(m, stale), false);
});

test('중첩되는 최소 시수 조건은 같은 한 차시로 충족할 수 있다', () => {
  const m = model();
  m.requirements = [m.requirements[0]];
  m.timeRules = [rule('monday', 'minimum', [0, 1], 1), rule('first', 'minimum', [0, 8], 1)];
  const result = generate(m);
  assert.equal(result.ok, true, result.message);
  assert.equal(result.lessons[0].slot, 0);
});

test('한 교사가 한 칸에서 두 반을 동시에 맡아야 하는 조건은 충돌로 처리한다', () => {
  const m = model();
  m.requirements = [m.requirements[0], m.requirements[2]];
  m.timeRules = [rule('fixed', 'only', [0])];
  assert.equal(generate(m).ok, false);
});

function sameTimeModel() {
  const m = model();
  m.requirements = [req('a1', 'a', 't1', 'english'), req('b1', 'b', 't2', 'english')];
  m.timeRules = [rule('fixed', 'only', [0])];
  return m;
}

test('이전 모델과 특별실 미지정 수업은 같은 교시에 서로 다른 반과 교사를 배정할 수 있다', () => {
  const m = sameTimeModel();
  const legacy = generate(m);
  assert.equal(legacy.ok, true, legacy.message);
  assert.equal(fitsRoomRules(m, legacy.lessons), true);
  m.rooms = [{ id: 'lab', name: '과학실' }];
  m.requirements[0].roomId = '  ';
  assert.equal(fitsRoomRules(m, legacy.lessons), true);
  m.requirements[1].roomId = 'missing';
  assert.match(validate(m), /특별실/);
  assert.equal(fitsRoomRules(m, legacy.lessons), false);
  const sample = defaultModel();
  assert.ok(sample.requirements.some(r => r.subjectId === 'science' && r.roomId));
  assert.ok(sample.requirements.some(r => r.subjectId === 'music' && r.roomId));
  assert.equal(generate(sample).ok, true);
});

test('다른 교사·학급도 같은 실을 함께 쓸 수 없고, 사용 불가 시간을 제외한 서로 다른 칸을 사용한다', () => {
  const m = sameTimeModel();
  m.rooms = [{ id: 'lab', name: '과학실', blocked: [1] }];
  for (const r of m.requirements) r.roomId = 'lab';
  const conflict = generate(m);
  assert.equal(conflict.ok, false);
  assert.match(conflict.message, /과학실/);
  m.timeRules = [rule('window', 'only', [0, 1, 8]), rule('minimum', 'minimum', [0, 8], 1)];
  const result = generate(m);
  assert.equal(result.ok, true, result.message);
  assert.deepEqual(result.lessons.map(l => l.slot).sort((a, b) => a - b), [0, 8]);
  assert.equal(fitsRoomRules(m, result.lessons), true);
  assert.equal(result.lessons.some(l => 'roomId' in l), false);
});

test('시간표 복원은 현재 수업의 방 지정을 따르며 방 재지정·불가 시간·고정 사용 충돌을 감지한다', () => {
  const m = sameTimeModel();
  m.rooms = [{ id: 'lab', name: '과학실' }, { id: 'music', name: '음악실' }];
  m.requirements[0].roomId = 'lab';
  m.requirements[1].roomId = 'music';
  const result = generate(m);
  assert.equal(result.ok, true, result.message);
  const saved = result.lessons.map(l => ({ ...l, roomId: 'old-room' }));
  assert.equal(fitsRoomRules(m, saved), true);
  m.requirements[1].roomId = 'lab';
  assert.equal(fitsRoomRules(m, saved), false);
  m.requirements[1].roomId = '';
  assert.equal(fitsRoomRules(m, saved), true);
  m.rooms[0].blocked = [0];
  assert.equal(fitsRoomRules(m, saved), false);
  m.rooms[0].blocked = [];
  m.rooms[1].bookings = [{ id: 'club', slot: 0, classId: 'a', label: '학급 합주' }];
  assert.equal(fitsRoomRules(m, saved), false);
  assert.equal(generate(m).ok, false);
  delete m.rooms[1].bookings[0].classId;
  assert.equal(fitsRoomRules(m, saved), true);
  m.requirements[0].roomId = 'music';
  assert.equal(fitsRoomRules(m, saved), false);
  assert.equal(generate(m).ok, false);
});

test('서로 다른 특별실을 지정해도 같은 교사나 같은 학급은 한 교시에 한 수업만 배정한다', () => {
  const m = sameTimeModel();
  m.rooms = [{ id: 'lab', name: '과학실' }, { id: 'music', name: '음악실' }];
  m.requirements[0].roomId = 'lab';
  m.requirements[1].roomId = 'music';
  m.requirements[1].teacherId = 't1';
  assert.equal(generate(m).ok, false);
  m.requirements[1].teacherId = 't2';
  m.requirements[1].classId = 'a';
  assert.equal(generate(m).ok, false);
});

test('고정 사용은 특별실과 선택 학급만 점유하고, 전담 수업이 없어도 실 시간표를 열 수 있다', () => {
  const m = sameTimeModel();
  m.rooms = [{ id: 'music', name: '음악실', bookings: [{ id: 'club', slot: 0, classId: 'c', label: '합주' }] }];
  assert.equal(generate(m).ok, true);
  m.requirements = [];
  assert.deepEqual(generate(m), { ok: true, lessons: [] });
  assert.equal(fitsRoomRules(m, []), true);
  m.rooms[0].bookings = [];
  assert.deepEqual(generate(m), { ok: true, lessons: [] });
  m.rooms = [];
  assert.equal(generate(m).ok, false);
});

test('고정 사용의 실·학급 충돌과 범위를 벗어난 교시는 입력 단계에서 안내한다', () => {
  const booking = { id: 'b1', slot: 0, label: '합주', classId: 'a' };
  const cases = [
    [[{ id: 'r1', name: '음악실', blocked: [0], bookings: [booking] }], {}, /음악실.*사용 불가 시간/],
    [[{ id: 'r1', name: '음악실', bookings: [booking, { ...booking, id: 'b2' }] }], {}, /음악실.*다른 고정 사용/],
    [[{ id: 'r1', name: '음악실', bookings: [booking] }, { id: 'r2', name: '과학실', bookings: [booking] }], {}, /3학년 1반.*다른 특별실 고정 사용/],
    [[{ id: 'r1', name: '음악실', bookings: [booking] }], { a: [0] }, /3학년 1반.*수업 불가 시간/],
    [[{ id: 'r1', name: '음악실', bookings: [{ ...booking, slot: 2 }] }], {}, /교시/],
    [[{ id: 'r1', name: '음악실', bookings: [{ ...booking, classId: 'unknown' }] }], {}, /등록된 학급/]
  ];
  for (const [rooms, classBlocked, message] of cases) {
    const m = { ...model(), rooms, classBlocked, requirements: [] };
    assert.match(validate(m), message);
    assert.equal(generate(m).ok, false);
    assert.equal(fitsRoomRules(m, []), false);
  }
});
