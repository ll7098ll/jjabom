const test = require('node:test');
const assert = require('node:assert/strict');
require('../dist/engine.js');
require('../dist/school-workspace.js');
require('../dist/standalone-terms.js');

const {load, update} = StandaloneTerms;
const rows = (model, teacherId) => model.requirements.filter(row => row.teacherId === teacherId);
const snapshot = model => ({model, result: TimetableEngine.generate(model)});

test('example status survives opening and saving the second term but clears after a real edit', () => {
  const original = snapshot(TimetableEngine.defaultModel());
  const second = load(original, 2).model;
  assert.equal(StandaloneTerms.isExample(second), true);
  const record = update(original, 2, snapshot(second), second);
  assert.equal(StandaloneTerms.isExample(load(record, 1).model), true);
  assert.equal(StandaloneTerms.isExample(load(record, 2).model), true);
  const changed = structuredClone(second);
  changed.requirements[0].hours = 1;
  assert.equal(StandaloneTerms.isExample(changed), false);
  changed.requirements[0].hours = second.requirements[0].hours;
  changed.teachers[0].assignmentMode = 'separate';
  assert.equal(StandaloneTerms.isExample(changed), false);
});

test('older sample models without room assignments retain their example status', () => {
  const model = TimetableEngine.defaultModel();
  delete model.rooms;
  for (const row of model.requirements) delete row.roomId;
  assert.equal(StandaloneTerms.isExample(model), true);
});

test('a standalone teacher can split an existing timetable, teach only in fall, then share the fall assignments', () => {
  const original = snapshot(TimetableEngine.defaultModel());
  const before = load(original, 1).model;
  const first = structuredClone(before);
  first.teachers[0].assignmentMode = 'separate';
  first.requirements = first.requirements.filter(r => r.teacherId !== 't1');
  const split = update(original, 1, snapshot(first), before);
  assert.equal(rows(load(split, 1).model, 't1').length, 0);
  const fall = load(split, 2).model;
  assert.deepEqual(rows(fall, 't1'), rows(original.model, 't1'));
  const edited = structuredClone(fall);
  rows(edited, 't1')[0].hours = 3;
  rows(edited, 't2')[0].hours = 1;
  const record = update(split, 2, snapshot(edited), fall);
  assert.equal(rows(record.model, 't1').length, 0);
  assert.deepEqual(rows(record.model, 't2'), rows(edited, 't2'));
  assert.equal(record.result, undefined);
  assert.equal(record.secondTerm.result.ok, true);
  const common = structuredClone(edited);
  common.teachers[0].assignmentMode = 'shared';
  const merged = update(record, 2, snapshot(common), edited);
  assert.deepEqual(rows(load(merged, 1).model, 't1'), rows(common, 't1'));
  assert.equal(load(merged, 1).model.teachers[0].assignmentMode, 'shared');
});

test('standalone period visits stay in their semester and protect connected resources on cross-term edits', () => {
  const model = TimetableEngine.defaultModel();
  model.teachers[0].blocked = [];
  model.visits = [{id:'v', classId:'c31', teacherId:'t1', title:'체험', role:'강사', start:'2026-05-04', end:'2026-05-04', slot:0}];
  const spring = {model, weekStart:'2026-05-04'};
  const fall = load(spring, 2).model;
  assert.equal(fall.visits?.length || 0, 0);
  const edited = structuredClone(fall);
  edited.teachers.shift();
  edited.requirements = edited.requirements.filter(r => r.teacherId !== 't1');
  assert.throws(() => update(spring, 2, {model:edited}, fall), /1학기/);
  assert.equal(spring.model.visits[0].teacherId, 't1');
});
