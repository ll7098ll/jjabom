const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../dist/academic-engine.js');
require('../dist/academic-periods.js');
require('../dist/academic-exports.js');

test('unfinished vacation dates mark exported tables as provisional without changing data or office layout', () => {
  const plan = E.createYear(2027);
  const tables = [{title:'수업일수', subtitle:'2027학년도', headers:['일수'], rows:[[247]],
    office:{orientation:'portrait', merges:[]}}];
  const before = JSON.stringify(tables);
  const result = AcademicExports.withPlanStatus(tables, plan);
  assert.match(result[0].subtitle, /잠정 자료.*여름방학·겨울방학.*확정 전/);
  assert.deepEqual(result[0].rows, [[247]]);
  assert.deepEqual(result[0].office, tables[0].office);
  assert.equal(JSON.stringify(tables), before);
  plan.events.push({id:'summer', type:'closed', category:'summerBreak', scope:'school',
    start:'2027-07-24', end:'2027-08-23'});
  assert.match(AcademicExports.statusNote(plan), /겨울방학/);
  assert.doesNotMatch(AcademicExports.statusNote(plan), /여름방학/);
  plan.events.push({id:'winter', type:'closed', category:'winterBreak', scope:'school',
    start:'2027-12-25', end:'2028-02-29'});
  assert.equal(AcademicExports.statusNote(plan), '');
  assert.deepEqual(AcademicExports.withPlanStatus(tables, plan), tables);
});
