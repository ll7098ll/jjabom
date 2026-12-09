const test=require('node:test');
const assert=require('node:assert/strict');
const {plan}=require('../dist/rotation.js');
function fixture() {
  const model={teachers:[{id:'t'}],classes:[{id:'a'},{id:'b'}],requirements:[],periods:4,rooms:[{id:'r'}]};
  const config={id:'g',teacherId:'t',roomId:'r',start:'2026-04-06',end:'2026-04-22',slots:[0,16],
    extraSlots:[],excludedDates:[],targets:[{classId:'a',hours:2},{classId:'b',hours:2}]};
  return {model,config};
}
test('학급별 차시를 차례로 배정하고 제외일과 중복 교시를 반영한다',()=>{
  const {model,config}=fixture();config.excludedDates=['2026-04-08'];config.extraSlots=[{date:'2026-04-06',slot:0},{date:'2026-04-07',slot:9}];
  const r=plan(model,[],config);
  assert.deepEqual(r.missing,[]);assert.deepEqual(r.sessions.map(s=>[s.classId,s.date]),[['a','2026-04-06'],['b','2026-04-07'],['a','2026-04-13'],['b','2026-04-15']]);
});
test('비정기 교시만으로 제한이 있는 반까지 목표를 채우고 부족한 차시를 계산한다',()=>{
  const {model,config}=fixture();config.targets.forEach(t=>t.hours=1);
  config.slots=[];config.extraSlots=[{date:'2026-04-06',slot:0},{date:'2026-04-07',slot:8}];
  model.classBlocked={b:[8]};
  assert.deepEqual(plan(model,[],config).sessions.map(s=>s.classId),['b','a']);
  model.rooms[0].bookings=[{slot:8}];
  assert.deepEqual(plan(model,[],config).missing,[{classId:'b',hours:1}]);
});
test('재편성은 해당 그룹만 교체하며 기존 전담·기간 수업과 충돌하지 않는다',()=>{
  const {model,config}=fixture();config.slots=[0];config.end='2026-04-20';
  model.visits=[{rotationId:'g',teacherId:'t',start:'2026-04-06',end:'2026-04-06',slot:0},
    {teacherId:'other',roomId:'r',start:'2026-04-13',end:'2026-04-13',slot:0}];
  assert.deepEqual(plan(model,[],config).sessions.map(s=>s.date),['2026-04-06','2026-04-20']);
  assert.equal(plan(model,[{classId:'a',teacherId:'t',slot:0}],config).sessions.length,0);
  delete config.id;assert.equal(plan(model,[],config).sessions.length,1);
});

test('순환 미리보기는 강당 남은 정원을 사용하고 초과한 날짜·교시·실을 알려 준다', () => {
  const {model,config} = fixture();
  model.rooms[0] = {id:'r',name:'강당',capacity:2};
  config.targets = [{classId:'a',hours:1}];
  config.end = config.start;
  config.slots = [0];
  model.requirements = [{id:'q',classId:'b',teacherId:'other',roomId:'r'}];
  const weekly = [{requirementId:'q',slot:0}];
  assert.equal(plan(model,weekly,config).sessions.length, 1);
  model.rooms[0].bookings = [{slot:0,classId:'c',label:'체육'}];
  const full = plan(model,weekly,config);
  assert.equal(full.sessions.length, 0);
  assert.match(full.conflicts[0], /2026-04-06 1교시.*강당.*2학급.*겹칩니다/);
  model.rooms[0].bookings = [];
  model.requirements[0].classId = 'a';
  assert.match(plan(model,weekly,config).conflicts[0], /1교시.*a.*기존 전담 수업.*겹칩니다/);
  model.requirements[0].classId = 'b';
  model.requirements[0].teacherId = 't';
  assert.match(plan(model,weekly,config).conflicts[0], /1교시.*t 선생님.*기존 전담 수업.*겹칩니다/);
});
