const test = require('node:test');
const assert = require('node:assert/strict');
const B = require('../dist/academic-band-allocation.js');

function yearPlan(year, grade, targets) {
  return {year, allocations:{[grade]:{targets}}};
}

const context = {grade:3, year:2027, plan:yearPlan(2027,3,{korean:175,'autonomy-korean':29}),
  pairedPlan:yearPlan(2028,4,{korean:204})};
const empty = {enabledTerms:[],items:[]};
const read = (record, ctx = context) => B.read({...ctx,record});
const annual = (record, grade = 3) => B.annual(read(record),grade);
const save = (record, id, previous, value, ctx = context) =>
  B.patch(record,[{scope:'autonomy',id,previous,value}],ctx);
const course = {id:'wetlands',name:'우리 마을 습지',kind:'subject',groupId:'korean',term:1,hours:17};

test('연간 배당을 학기로 옮겨도 동일 시수를 한 번만 집계하며 원래 배당과 2년 목표를 보존한다', () => {
  const record = B.patch(null,[{scope:'first',id:'autonomy-korean',value:30},
    {scope:'goal',id:'korean',value:409}]);
  const before = annual(record);
  const [legacy] = before.autonomy.items;
  assert.deepEqual([legacy.term,legacy.groupId,legacy.hours],[0,'korean',30]);
  assert.equal(before.autonomyTerm1Targets['autonomy-korean'],undefined);
  const moved = {...legacy,term:2,name:'동네 이야기',kind:'subject'};
  const next = save(record,'first',before.autonomy,{enabledTerms:[2],items:[moved]});
  const updated = annual(next);
  assert.equal(updated.targets.korean,175);
  assert.equal(updated.targets['autonomy-korean'],30);
  assert.equal(updated.autonomyTerm1Targets['autonomy-korean'],0);
  assert.deepEqual(updated.autonomy,{enabledTerms:[2],items:[moved]});
  const row = B.evaluate(read(next)).rows.find(row => row.id === 'korean');
  assert.deepEqual([row.goal,row.total,row.remaining],[409,409,0]);
  assert.equal(record.autonomy,undefined);
  assert.equal(context.plan.allocations[3].targets['autonomy-korean'],29);
  const reversed = {grade:4,year:2028,plan:context.pairedPlan,pairedPlan:context.plan};
  assert.deepEqual(read(next),read(JSON.parse(JSON.stringify(next)),reversed));
});

test('학기·교과군별 여러 과목과 활동을 합산하고 비활성 학기는 보존하며 연간 미배정과 공존한다', () => {
  const before = annual().autonomy;
  const second = {...course,id:'book',name:'우리 학교 책방',kind:'activity',term:2,hours:12};
  const math = {...course,id:'maps',name:'마을 지도',groupId:'math',term:1,hours:8};
  const selected = {enabledTerms:[1,2],items:[...before.items,course,second,math]};
  let record = save(null,'first',before,selected);
  let updated = annual(record);
  assert.equal(updated.targets['autonomy-korean'],58);
  assert.equal(updated.autonomyTerm1Targets['autonomy-korean'],undefined);
  assert.equal(updated.autonomyTerm1Targets['autonomy-math'],8);
  const assigned = {enabledTerms:[1,2],items:[course,second,math]};
  record = save(record,'first',selected,assigned);
  updated = annual(record);
  assert.equal(updated.targets['autonomy-korean'],29);
  assert.equal(updated.autonomyTerm1Targets['autonomy-korean'],17);
  const disabled = {...assigned,enabledTerms:[2]};
  record = save(record,'first',assigned,disabled);
  updated = annual(record);
  assert.deepEqual(updated.autonomy.items,assigned.items);
  assert.equal(updated.targets['autonomy-korean'],12);
  assert.equal(updated.autonomyTerm1Targets['autonomy-korean'],0);
  assert.equal(updated.targets['autonomy-math'],undefined);
  record = save(record,'first',disabled,assigned);
  assert.equal(annual(record).targets['autonomy-math'],8);
  record = save(record,'first',assigned,empty);
  assert.equal(annual(record).targets['autonomy-korean'],undefined);
  assert.deepEqual(annual(record).autonomy,empty);
  assert.throws(()=>B.patch(record,[{scope:'first',id:'autonomy-korean',value:29}]),/학기별/);
});

test('직전 편성 대비 같은 학년의 충돌만 검출하며 다른 학년·일반 교과 배당을 유지한다', () => {
  const first = annual().autonomy;
  const edited = {enabledTerms:[1],items:[course]};
  const record = save(null,'first',first,edited);
  assert.throws(()=>save(record,'first',first,empty),/다른 창/);
  const subjectPatch = B.patch(record,[{scope:'second',id:'math',value:120}]);
  const merged = save(subjectPatch,'second',empty,edited);
  assert.deepEqual(annual(merged,3).autonomy,edited);
  assert.deepEqual(annual(merged,4).autonomy,edited);
  assert.equal(annual(merged,4).targets.math,120);
  assert.deepEqual(annual(record,4).autonomy,empty);
  assert.throws(()=>B.patch(merged,[{scope:'second',id:'math',value:99},
    {scope:'autonomy',id:'first',previous:first,value:empty}],context),/다른 창/);
  assert.equal(annual(merged,4).targets.math,120);
});

test('새 과목·활동의 배당값과 적용 학년을 검증하고 기존 연간 0시간도 보존한다', () => {
  const initial = annual().autonomy;
  const invalid = [
    [{name:' '},/과목·활동명/], [{kind:'other'},/과목 또는 활동/],
    [{groupId:'creative'},/교과\(군\)/], [{term:0},/운영 학기/], [{term:3},/운영 학기/],
    [{hours:0},/1 이상의 정수/], [{hours:-2},/1 이상의 정수/], [{hours:1.5},/1 이상의 정수/]
  ];
  for (const [fields,error] of invalid) {
    assert.throws(()=>save(null,'first',initial,{enabledTerms:[1],items:[{...course,...fields}]}),error);
  }
  assert.throws(()=>save(null,'first',initial,{enabledTerms:[1],items:[course,course]}),/중복/);
  assert.throws(()=>save(null,'first',initial,{enabledTerms:[3],items:[]}),/운영 학기/);
  for (const ctx of [{grade:1,year:2027},{grade:2,year:2027},{grade:5,year:2025}]) {
    const index = ctx.grade % 2 ? 0 : 1, id = index ? 'second' : 'first';
    const before = read(null,ctx).years[index].autonomy;
    assert.throws(()=>save(null,id,before,empty,ctx),/3~6학년/);
  }
  const prev = B.patch(null,[{scope:'first',id:'autonomy-math',value:0}]);
  const old = annual(prev).autonomy;
  const updated = {...old,enabledTerms:[2],items:old.items.map(item => ({...item,term:2}))};
  const record = save(prev,'first',old,updated);
  assert.equal(annual(record).targets['autonomy-math'],0);
  assert.equal(annual(record).autonomyTerm1Targets['autonomy-math'],0);
});
