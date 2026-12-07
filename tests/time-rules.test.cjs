'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
require('../dist/engine.js');

const { generate, fitsTimeRules } = globalThis.TimetableEngine;
const req = (id, classId, teacherId, subjectId) => ({ id, classId, teacherId, subjectId, hours: 1 });
const rule = (id, mode, slots, hours) => ({ id, grade: 3, subjectId: 'english', mode, slots, hours });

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
