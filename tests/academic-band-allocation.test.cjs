const test = require('node:test');
const assert = require('node:assert/strict');
const B = require('../dist/academic-band-allocation.js');

function plan(year, grade, targets = {}, companion = {}) {
  return {year, allocations:{[grade]:{targets, companion}}};
}

const row = (state, id) => B.evaluate(state).rows.find(item => item.id === id);

test('같은 학생의 서로 다른 학년도만 합산하고 어느 연차에서 열어도 같은 배당표를 만든다', () => {
  const first = plan(2027,3,{music:55,art:60});
  first.allocations[4] = {targets:{music:999,art:999}};
  const second = plan(2028,4,{music:74,art:74});
  const record = B.patch(null,[{scope:'goal',id:'arts',value:272}]);
  const a = B.read({grade:3,year:2027,plan:first,pairedPlan:second,record});
  const b = B.read({grade:4,year:2028,plan:second,pairedPlan:first,record});
  assert.deepEqual(a,b);
  assert.deepEqual(a.years.map(y=>[y.grade,y.year]),[[3,2027],[4,2028]]);
  const arts = row(a,'arts');
  assert.equal(arts.total,263);
  assert.equal(arts.status,'under');
  assert.equal(arts.goalStatus,'within');
  assert.equal(arts.remaining,9);
  assert.equal(B.annual(b,4).companion.arts,115);
  assert.equal(B.annual(a,3).companion.arts,148);
  const wrongYear = B.read({grade:3,year:2027,plan:first,pairedPlan:first});
  assert.equal(row(wrongYear,'arts').total,null);
});

test('옛 다른 학년 교과군 합계는 과목별 수치로 복제하지 않고 부분 입력이 생기면 재계산한다', () => {
  const older = plan(2027,5,{music:72,art:65},{arts:140});
  const record = B.patch({},[{scope:'goal',id:'arts',value:280}]);
  const read = rec => B.read({grade:5,year:2027,plan:older,record:rec});
  const preserved = read(record), oldArt = row(preserved,'arts');
  assert.deepEqual(preserved.years[1].targets,{});
  assert.deepEqual([oldArt.years[1].source,oldArt.total,oldArt.remaining],['legacy',277,3]);
  const changed = B.patch(record,[{scope:'second',id:'music',value:80}]);
  const partial = row(read(changed),'arts');
  assert.deepEqual([partial.years[1].source,partial.total,partial.remaining],['partial',null,63]);
  const filled = B.patch(changed,[{scope:'second',id:'art',value:63}]);
  assert.equal(row(read(filled),'arts').total,280);
  assert.equal(B.annual(read(filled),5).companion.arts,143);
  assert.deepEqual(changed.targets[1],{music:80});
  assert.deepEqual(older.allocations[5].companion,{arts:140});
});

test('학교의 2년 목표는 연차 시수와 별도 저장되며 학교의 명시적 0과 미입력을 구별한다', () => {
  const p = plan(2027,3,{music:75,art:65});
  const second = plan(2028,4,{music:68,art:64});
  const entry = {grade:3,year:2027,plan:p,pairedPlan:second};
  const initial = B.read(entry);
  assert.equal(row(initial,'arts').goal,null);
  assert.equal(row(initial,'arts').total,272);
  const changes = [{scope:'first',id:'music',value:null},{scope:'second',id:'music',value:0},
    {scope:'goal',id:'arts',value:0}];
  const record = B.patch(undefined,changes);
  const updated = B.read({...entry,record});
  const art = row(updated,'arts');
  assert.equal(art.goal,0);
  assert.equal(art.total,null);
  assert.equal(art.knownTotal,129);
  assert.equal(art.remaining,-129);
  assert.equal(art.goalStatus,'under');
  assert.equal(B.annual(updated,3).targets.music,undefined);
  assert.equal(B.annual(updated,4).targets.music,0);
  assert.equal(B.read({...entry,record:JSON.parse(JSON.stringify(record))}).years[0].targets.music,undefined);
  assert.throws(()=>B.patch(record,[{scope:'goal',id:'arts',value:1.5}]),/0 이상/);
});

test('총시수는 각 교과군과 창체가 모두 입력된 뒤 판정하며 자율시간을 두 번 더하지 않는다', () => {
  const base = {grade:5,year:2027};
  const seed = B.read(base);
  const changes = [];
  for (const group of seed.years[0].profile.groups) {
    changes.push({scope:'goal',id:group.id,value:group.hours});
    for (const scope of ['first','second']) {
      const ordinary = group.subjects.filter(s=>!s.optional);
      for (const [index,subject] of ordinary.entries()) {
        changes.push({scope,id:subject.id,value:index ? 0 : group.hours/2});
      }
    }
  }
  changes.push({scope:'first',id:'korean',value:187},{scope:'first',id:'autonomy-korean',value:17});
  const record = B.patch(undefined,changes);
  const finished = B.evaluate(B.read({...base,record}));
  assert.deepEqual([finished.total,finished.goalTotal,finished.minimumTotal,finished.remaining],[2176,2176,2176,0]);
  assert.deepEqual([finished.totalStatus,finished.goalStatus],['within','within']);
  assert.deepEqual(finished.yearTotals,[1088,1088]);
  const partial = B.patch(record,[{scope:'goal',id:'creative',value:null},{scope:'first',id:'math',value:null}]);
  const next = B.evaluate(B.read({...base,record:partial}));
  assert.deepEqual([next.total,next.goalTotal,next.goalStatus,next.totalStatus],[null,null,'missing','missing']);
});

test('전환기 교과 개설·기준이 다른 두 연차는 해당 연도의 교과로 배당한다', () => {
  const state = B.read({grade:1,year:2027,plan:plan(2027,1,{joyful:200}),
    pairedPlan:plan(2028,2,{joyful:128,healthy:72})});
  const health = row(state,'healthy'), joy = row(state,'joyful');
  assert.deepEqual(health.years.map(y=>y.offered),[false,true]);
  assert.equal(health.years[0].source,'notOffered');
  assert.equal(health.total,72);
  assert.equal(health.standard,null);
  assert.equal(joy.status,'transition');
  assert.equal(joy.total,328);
  assert.equal(row(state,'korean').standard,482);
});
