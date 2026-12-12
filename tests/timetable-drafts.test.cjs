'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const academic = require('../dist/academic-engine.js');
require('../dist/engine.js');
require('../dist/room-allocations.js');
require('../dist/integrated-schedule.js');
const D = require('../dist/timetable-drafts.js');
const engine = globalThis.TimetableEngine;

function fixture(slots = [[0],[9]], paired = []) {
  const classes = [{id:'a',name:'4학년 1반',grade:4},{id:'b',name:'4학년 2반',grade:4}];
  const model = {
    periods:6, spreadDays:true, classes,
    teachers:[{id:'kim',name:'김교사'},{id:'lee',name:'이교사'}],
    subjects:[{id:'science',name:'과학'},{id:'music',name:'음악'}],
    rooms:[{id:'lab',name:'과학실'}],
    requirements:[
      {id:'r1',teacherId:'kim',classId:'a',subjectId:'science',roomId:'lab'},
      {id:'r2',teacherId:'lee',classId:'b',subjectId:'music'}
    ].map((req,i)=>({...req,hours:slots[i].length,consecutive:Boolean(paired[i])}))
  };
  const lessons = model.requirements.flatMap(({id,teacherId,classId,subjectId},i) =>
    slots[i].map(slot=>({requirementId:id,teacherId,classId,subjectId,slot})));
  assert.equal(engine.validateSchedule(model,lessons),null);
  return {model,result:{ok:true,lessons}};
}

const placement = rows => rows.map(row => [row.requirementId,row.slot]);
const bounds = {start:'2026-03-09',end:'2026-03-22'};
function schoolWeek() {
  const ctx = fixture();
  ctx.plan = {...academic.createYear(2026),secondTerm:'2026-03-23',schoolClasses:ctx.model.classes,
    grades:[{id:'grade-4',grade:4,versions:[{from:'2026-03-01',week:academic.makeWeek(4)}]}]};
  return ctx;
}

function revisedWeek(from) {
  const ctx = schoolWeek();
  ctx.plan.events = [{id:'holiday',title:'대체공휴일',type:'closed',scope:'school',start:'2026-03-02'}];
  const versions = ctx.plan.grades[0].versions, week = versions[0].week;
  ctx.model.integration = {year:2026,term:1,grades:{4:{hours:week.map(day=>day.length),week}}};
  const changed = structuredClone(week);
  changed[0][0] = {subjectId:'math'};
  versions.push({from,week:changed});
  return ctx;
}

test('학기 중 기본표가 바뀌어 실제 0차시가 된 배정과 기간 수업을 ID별로 구별한다',() => {
  const ctx = revisedWeek('2026-03-03');
  const visit = {teacherId:'kim',role:'강사',classId:'a',title:'도예',slot:1,start:'2026-03-09',end:'2026-03-09'};
  ctx.model.visits = [{...visit,id:'r1'}, {...visit,id:'r2',start:'2026-03-16',end:'2026-03-16'}];
  ctx.plan.events = [{id:'short',title:'단축',scope:'class',target:'a',type:'length',periods:1,start:'2026-03-16'}];
  const check = D.inspect(ctx,null,bounds);
  assert.equal(check.issue,null);
  assert.equal(check.actual,check.requested);
  assert.deepEqual(check.conflicts,[]);
  assert.deepEqual(check.unrealized.map(({lesson})=>[lesson.requirementId,lesson.visitId]),[['r1',undefined],[undefined,'r2']]);
  assert.deepEqual(check.unrealized.map(row=>[row.date,row.period]),[['2026-03-09',1],['2026-03-16',2]]);
  assert.match(check.unrealized[0].reason,/학급 기본시간표 변경/);
  assert.match(check.unrealized[1].reason,/운영 교시 밖/);
  assert.deepEqual(D.inspect(revisedWeek('2026-03-16'),null,bounds).unrealized,[]);
});

test('생성기는 실제 수업이 열리는 교시를 먼저 찾고 지정 시간 외에 대안이 없으면 경고할 주간표를 보존한다',() => {
  const ctx = revisedWeek('2026-03-03');
  ctx.model.timeRules = [{id:'only',subjectId:'science',grade:4,mode:'only',slots:[0,1]}];
  ctx.model.preferences = {teachers:{kim:{periods:[0]}}};
  const input = D.generationModel(ctx.model,ctx.plan);
  assert.deepEqual([...input.integration.unavailable.get('r1')],[0]);
  assert.equal(ctx.model.integration.unavailable,undefined);
  ctx.result = engine.generate(structuredClone(input));
  assert.equal(ctx.result.ok,true);
  assert.equal(ctx.result.lessons.find(row=>row.requirementId==='r1').slot,1);
  assert.deepEqual(D.inspect(ctx,null,bounds).unrealized,[]);
  ctx.model.timeRules[0].slots = [0];
  ctx.result = engine.generate(D.generationModel(ctx.model,ctx.plan));
  assert.equal(ctx.result.ok,true);
  const review = D.inspect(ctx,null,bounds);
  assert.equal(review.unrealized[0].lesson.requirementId,'r1');
  assert.match(review.unrealized[0].reason,/기본시간표 변경/);
  assert.equal(review.deltas.find(row=>row.name==='4학년 1반').after,0);
  const partial = revisedWeek('2026-03-16');
  assert.equal(D.generationModel(partial.model,partial.plan),partial.model);
  assert.equal(D.generationModel(ctx.model,null),ctx.model);
});

test('생성 후보는 선택한 학기의 단축, 행사 대체, 요일 변경을 학급별로 반영한다',() => {
  const ctx = revisedWeek('2026-03-23');
  ctx.plan.grades[0].versions.pop();
  ctx.plan.events = [
    {id:'first',title:'체험',scope:'class',target:'a',type:'replace',subjectId:'creative',fromPeriod:1,toPeriod:1,start:'2026-03-02'},
    {id:'second',title:'휴업',scope:'class',target:'a',type:'closed',start:'2026-03-09'},
    {id:'third',title:'화요일표',scope:'class',target:'a',type:'weekday',weekday:1,start:'2026-03-16'},
    {id:'short',title:'단축',scope:'class',target:'b',type:'length',periods:1,start:'2026-03-02',end:'2026-03-20'}
  ];
  const first = D.generationModel(ctx.model,ctx.plan).integration.unavailable;
  assert.ok(first.get('r1').has(0));
  assert.ok(first.get('r2').has(9));
  assert.equal(first.get('r2').has(0),false);
  ctx.model.integration.term = 2;
  assert.equal(D.generationModel(ctx.model,ctx.plan),ctx.model);
});

test('학기 실제 수업 0차시를 확인하기 전에는 초안 적용을 실행할 수 없다',t => {
  require('../dist/timetable-tools.js');
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) elements.set(id,{addEventListener(){},replaceChildren(){},querySelectorAll:()=>[],showModal(){},close(){}});
    return elements.get(id);
  }
  const before = globalThis.document;
  globalThis.document = {getElementById:element};
  t.after(()=>{globalThis.document = before;});
  const ctx = revisedWeek('2026-03-03');
  let applied = 0;
  const tools = TimetableTools.bind({state:()=>({...ctx,ctx,term:1,bounds,canApply:true}),apply:()=>{applied++;},escape:String});
  tools.review();
  assert.match(element('draft-body').innerHTML,/실제 수업 0차시 1건.*4학년 1반 · 과학 · 김교사/);
  assert.match(element('draft-body').innerHTML,/id="confirm-review" disabled/);
  const ack = element('acknowledge-empty'), confirm = element('confirm-review');
  confirm.onclick();
  assert.equal(applied,0);
  ack.checked = true;
  ack.onchange();
  assert.equal(confirm.disabled,false);
  confirm.onclick();
  assert.equal(applied,1);
});

test('정렬되지 않은 연속 수업의 어느 교시를 잡아도 같은 쌍만 옮기고 원본과 나머지 쌍을 보존한다',() => {
  const {model,result:{lessons}} = fixture([[9,1,8,0],[20,21]],[true,true]);
  const before = structuredClone(lessons);
  assert.deepEqual(D.block(model,lessons,0),[2,0]);
  assert.deepEqual(D.block(model,lessons,1),[3,1]);
  const moved = D.move(model,lessons,1,26);
  assert.deepEqual(placement(moved.lessons),[['r1',8],['r1',9],['r2',20],['r2',21],['r1',26],['r1',27]]);
  assert.deepEqual(moved,D.move(model,lessons,3,26));
  assert.equal(engine.validateSchedule(model,moved.lessons),null);
  assert.deepEqual(placement(D.changes(lessons,moved.lessons)),[['r1',26],['r1',27]]);
  assert.deepEqual(lessons,before);
});

test('연속 수업의 마지막 교시를 교환 대상으로 골라도 두 쌍의 시작 시각을 기준으로 교환한다',() => {
  const {model,result:{lessons}} = fixture([[0,1],[20,21]],[true,true]);
  const first = D.move(model,lessons,0,20,2);
  assert.deepEqual(placement(first.lessons),[['r2',0],['r2',1],['r1',20],['r1',21]]);
  assert.deepEqual(D.move(model,lessons,1,21,3),first);
  assert.match(D.move(model,lessons,0,21).error,/교시/);
  const single = fixture();
  const swapped = D.move(single.model,single.result.lessons,0,9,1);
  assert.deepEqual(placement(swapped.lessons),[['r2',0],['r1',9]]);
});

test('고정과 해제는 연속 쌍 단위로 처리하며 교환 상대의 고정도 지킨다',() => {
  const {model,result:{lessons}} = fixture([[0,1],[8,9]],[true,true]);
  const pinned = D.lock(model,lessons,1);
  assert.equal(model.lockedLessons,undefined);
  assert.deepEqual(placement(pinned.lockedLessons),[['r1',0],['r1',1]]);
  assert.ok(D.locked(pinned,lessons[0]));
  assert.equal(D.locked(pinned,lessons[2]),false);
  assert.equal(engine.validateSchedule(pinned,lessons),null);
  assert.match(D.move(pinned,lessons,1,24).error,/고정/);
  assert.match(D.move(pinned,lessons,2,0,0).error,/고정/);
  const both = D.lock(pinned,lessons,2);
  const released = D.lock(both,lessons,0);
  assert.deepEqual(placement(released.lockedLessons),[['r2',8],['r2',9]]);
  assert.ok(D.move(released,lessons,0,24).lessons);
  assert.equal(both.lockedLessons.length,4);
});

test('이동 범위·길이·요일 분산·시간 조건·담당 교사 제약을 어기면 교시를 바꾸지 않는다',() => {
  const {model,result:{lessons}} = fixture([[0,1,8,9],[20]],[true,false]);
  const before = structuredClone(lessons);
  for (const slot of [-1,5,6,7,40,3.5]) assert.ok(D.move(model,lessons,0,slot).error);
  assert.ok(D.move(model,lessons,99,16).error);
  assert.match(D.move(model,lessons,0,0).error,/다른 교시/);
  assert.match(D.move(model,lessons,0,20,4).error,/같은 길이/);
  assert.match(D.move(model,lessons,0,10).error,/분산/);
  assert.match(D.move(model,lessons,0,8,2).error,/바뀌지 않/);
  model.teachers[0].blocked = [17];
  assert.match(D.move(model,lessons,0,16).error,/수업 불가/);
  model.timeRules = [{id:'only',mode:'only',subjectId:'science',grade:4,slots:[0,1,8,9]}];
  assert.match(D.move(model,lessons,0,24).error,/시간 조건/);
  assert.deepEqual(lessons,before);
});

test('기존 특별실 보류와 이동 때문에 새로 생길 보류를 구별한다',() => {
  const {model,result:{lessons}} = fixture();
  const lab = model.rooms[0];
  lab.allocations = [{id:'hold',classId:'b',slot:16}];
  assert.match(D.move(model,lessons,0,16).error,/과학실/);
  lab.allocations[0].slot = 0;
  assert.equal(D.inspect({model,result:{ok:true,lessons}}).held[0].id,'hold');
  assert.ok(D.move(model,lessons,1,17).lessons);
  const next = D.move(model,lessons,0,16);
  assert.deepEqual(D.inspect({model,result:{ok:true,lessons:next.lessons}}).held,[]);
});

test('후보와 이전안은 배치 순서와 무관하며 현재 고정·교사·배정 시수에 맞는 자료만 복원한다',() => {
  const {model,result} = fixture(), original = result.lessons;
  const moved = D.move(model,original,0,16).lessons;
  const other = D.move(model,original,1,18).lessons;
  const reversed = [...original].reverse();
  assert.equal(D.signature(original),D.signature(reversed));
  assert.deepEqual(D.changes(original,reversed),[]);
  assert.deepEqual(D.history(model,null),{previous:null,options:[]});
  const stored = {previous:other,options:[original,reversed,moved,other]};
  assert.deepEqual(D.history(model,stored),{previous:other,options:[original,moved]});
  assert.deepEqual(D.remember(model,stored,result,{ok:true,lessons:moved}).previous,original);
  assert.deepEqual(D.remember(model,stored,result,{ok:true,lessons:reversed}).previous,other);
  assert.deepEqual(D.remember(model,stored,result,{ok:false}).previous,other);
  const locked = D.lock(model,original,0);
  assert.deepEqual(D.history(locked,{previous:moved,options:[original,other,moved]}),
    {previous:null,options:[original,other]});
  const stale = structuredClone(original);
  stale[0].teacherId = 'lee';
  assert.deepEqual(D.history(model,{previous:stale,options:[[null],[],original.slice(1)]}),{previous:null,options:[]});
  model.teachers[1].blocked = [9];
  assert.deepEqual(D.history(model,stored),{previous:other,options:[]});
});

test('주간 점검은 주당 목표·실제와 희망 반영도를 분리하고 미편성 및 시수 오류를 설명한다',() => {
  const ctx = fixture();
  ctx.model.preferences = {teachers:{kim:{days:[4]}}};
  const check = D.inspect(ctx);
  assert.equal(check.issue,null);
  assert.deepEqual([check.requested,check.actual,check.mismatch],[2,2,[]]);
  assert.deepEqual(check.quality,engine.quality(ctx.model,ctx.result.lessons));
  assert.match(check.quality.unmet[0],/김교사.*선호 요일/);
  assert.deepEqual(check.deltas,[]);
  const partial = D.inspect({...ctx,result:{ok:true,lessons:ctx.result.lessons.slice(1)}});
  assert.match(partial.issue,/주당 시수/);
  assert.deepEqual(partial.mismatch,[{...ctx.model.requirements[0],actual:0}]);
  assert.equal(partial.quality,null);
  const failed = D.inspect({...ctx,result:{ok:false,message:'배정 불가'}});
  assert.deepEqual([failed.issue,failed.actual,failed.mismatch.length],['배정 불가',0,2]);
});

test('학기 점검은 적용본과 초안의 총시수가 같아도 옮긴 날짜·교시를 각각 제외와 추가로 센다',() => {
  const ctx = schoolWeek();
  const first = D.inspect(ctx,null,bounds);
  assert.equal(first.actual,2);
  assert.deepEqual(first.deltas.map(row=>[row.before,row.after,row.added,row.removed]),[[0,2,2,0],[0,2,2,0]]);
  const confirmed = structuredClone(ctx);
  confirmed.result.lessons.reverse();
  assert.deepEqual(D.inspect(ctx,confirmed,bounds).deltas,[]);
  ctx.result.lessons[1].slot = 8;
  const moved = D.inspect(ctx,confirmed,bounds);
  assert.deepEqual(moved.deltas,[{name:'4학년 2반',before:2,after:2,added:2,removed:2}]);
  assert.deepEqual(moved.removed,[]);
  assert.equal(confirmed.result.lessons[0].slot,9);
});

test('지정 학기의 첫 충돌 이후 날짜까지 점검하고 휴업·행사 대체·특별실 보류를 따로 센다',() => {
  const ctx = schoolWeek();
  ctx.model.teachers[0].blocked = [32];
  ctx.model.rooms[0].allocations = [{id:'request',classId:'b',slot:0}];
  ctx.plan.events = [
    ...['2026-03-06','2026-03-13','2026-03-20','2026-03-27'].map(start =>
      ({id:start,title:'월요일표',scope:'class',target:'a',type:'weekday',weekday:0,start})),
    {id:'trip',title:'체험학습',scope:'class',target:'b',type:'replace',subjectId:'creative',
      fromPeriod:2,toPeriod:2,start:'2026-03-10'},
    {id:'closed',title:'휴업',scope:'class',target:'a',type:'closed',start:'2026-03-16'}
  ];
  const confirmed = structuredClone(ctx);
  confirmed.result.lessons[1].slot = 8;
  const check = D.inspect(ctx,confirmed,bounds);
  assert.equal(check.issue,null);
  assert.deepEqual(check.conflicts.map(row=>[row.date,row.period,row.code]),
    [['2026-03-13',1,'resource'],['2026-03-20',1,'resource']]);
  assert.deepEqual(check.removed.map(row=>[row.date,row.className,row.code]),
    [['2026-03-10','4학년 2반','event'],['2026-03-16','4학년 1반','closed']]);
  assert.deepEqual(check.held.map(row=>[row.date,row.id,row.period]),[['2026-03-09','request',1]]);
  assert.deepEqual(check.deltas,[{name:'4학년 2반',before:2,after:1,added:1,removed:2}]);
});

test('정규 수업이 미편성이어도 날짜가 정해진 기간 수업의 여러 충돌을 점검한다',() => {
  const ctx = schoolWeek();
  ctx.model.requirements = [];
  ctx.result = {ok:false,message:'기본 주간표 미편성'};
  ctx.model.visits = [{id:'v',teacherId:'kim',role:'예술강사',classId:'a',title:'도예',slot:0,...bounds}];
  ctx.plan.events = [bounds.start,'2026-03-16'].map(start => ({
    id:start,title:'공연',type:'replace',scope:'class',target:'a',fromPeriod:1,toPeriod:1,subjectId:'creative',start
  }));
  const check = D.inspect(ctx,null,bounds);
  assert.deepEqual(check.conflicts.map(row=>[row.date,row.code,row.lesson.visitId]),
    [['2026-03-09','overlap','v'],['2026-03-16','overlap','v']]);
  assert.deepEqual(check.removed,[]);
  assert.deepEqual(check.deltas,[]);
});
