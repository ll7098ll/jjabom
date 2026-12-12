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

test('독립 편성의 상대 학기 비교안과 제거된 교사 조건은 정리하고 남은 교사의 고정은 유지한다', () => {
  const first = snapshot(TimetableEngine.defaultModel());
  const model = load(first,2).model;
  model.teachers[0].blocked=[];
  const result = TimetableEngine.generate(model);
  const fixed = id => {
    const {requirementId,slot} = result.lessons.find(row => row.teacherId===id);
    return {requirementId,slot};
  };
  model.lockedLessons=[fixed('t1'),fixed('t2')];
  model.preferences={teachers:{t1:{days:[0]},t2:{periods:[1]}},subjects:{english:'am'}};
  const drafts={options:[result.lessons],previous:result.lessons};
  const record=update(first,2,{model,result,drafts},model);
  const before=load(record,1).model;
  const keep=update(record,1,{model:before},before);
  assert.deepEqual(keep.secondTerm.drafts,drafts);
  const after=structuredClone(before);
  after.requirements=after.requirements.filter(row=>row.teacherId!=='t1');
  after.teachers=after.teachers.filter(t=>t.id!=='t1');
  const next=update(record,1,{model:after},before);
  assert.equal(next.secondTerm.result,undefined);
  assert.equal(next.secondTerm.drafts,undefined);
  assert.deepEqual(next.secondTerm.model.lockedLessons,[fixed('t2')]);
  assert.deepEqual(next.secondTerm.model.preferences,{teachers:{t2:{periods:[1]}},subjects:{english:'am'}});
  assert.equal(record.secondTerm.model.lockedLessons.length,2);
});
