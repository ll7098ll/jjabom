'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
require('../dist/engine.js');
const engine = globalThis.TimetableEngine;
const dates = require('../dist/visits.js');

function model() {
  return {
    periods: 3, spreadDays: true, classBlocked: {},
    classes: [{ id: 'a', name: '3-1' }, { id: 'b', name: '4-1' }],
    subjects: [{ id: 's', name: '음악' }],
    teachers: [{ id: 't', name: '김교사' }, { id: 'u', name: '이교사' }],
    rooms: [{ id: 'r', name: '음악실' }, { id: 'x', name: '미술실' }],
    requirements: [], visits: []
  };
}

function visit(override = {}) {
  return { id: 'v1', teacherId: 't', classId: 'a', roomId: 'r', role: '예술강사',
    title: '합주', start: '2026-12-02', end: '2026-12-31', slot: 0, ...override };
}

test('기간 수업이 휴업·단축으로 한 번도 열리지 않을 때만 운영 교시를 다시 선택한다', () => {
  const academic = require('../dist/academic-engine.js');
  const m = model(), date = '2026-03-09', plan = academic.createYear(2026);
  m.integration = {year:2026,term:1};
  m.classes.forEach(cls => {cls.grade = 4;});
  m.visits = [visit({start:date,end:date,slot:2})];
  plan.events = [{id:'short',scope:'class',target:'a',type:'length',periods:2,start:date,title:'단축'}];
  let involved;
  assert.match(dates.validate(m, [], plan, ids => {involved=ids;}), /실제 수업이 0차시/);
  assert.deepEqual(involved,['v1']);
  m.visits[0].slot = 1;
  assert.equal(dates.validate(m, [], plan),null);
  plan.events[0].type = 'closed';
  assert.match(dates.validate(m, [], plan), /실제 수업이 0차시/);
  m.visits[0].end = '2026-03-16';
  assert.equal(dates.validate(m, [], plan),null);
});

test('순환 수업 한 건만 미지정으로 바꿔 저장하고 다시 열어도 다른 차시의 교과 상속은 보존된다', t => {
  const academic = require('../dist/academic-engine.js');
  const integrated = require('../dist/integrated-schedule.js');
  require('../dist/visit-editor.js');
  const m = model(), plan = academic.createYear(2026);
  m.integration = {year:2026,term:1};
  m.classes.forEach(cls => {cls.grade = 4;});
  m.rotations = [{id:'rotation',academicSubjectId:'music',teacherId:'t',targets:[{classId:'a',hours:2}]}];
  m.visits = ['2026-03-09','2026-03-16'].map((date,i) => visit({id:'v'+i,rotationId:'rotation',start:date,end:date}));
  m.visits[0].academicSubjectId = 'music';
  const listeners = {}, editor = {querySelector:()=>null}, feedback = {replaceChildren(){}};
  const dialog = {setAttribute(){},showModal(){},close(){},
    querySelector:selector => selector === '.ve-editor' ? editor : selector === '.ve-feedback' ? feedback : {},
    addEventListener(name,fn){listeners[name] = fn;}};
  const before = {document:globalThis.document,EditorGuard:globalThis.EditorGuard,AcademicCurriculum:globalThis.AcademicCurriculum};
  t.after(()=>Object.assign(globalThis,before));
  globalThis.AcademicCurriculum = require('../dist/curriculum.js');
  globalThis.document = {createElement:()=>dialog,body:{append(){}}};
  globalThis.EditorGuard = {attach(){}};
  let saved;
  const open = current => VisitEditor.open(current,[],result=>{saved = result;},{schoolPlan:plan});
  const save = () => listeners.click({target:{closest:()=>({dataset:{visitAction:'save'}})}});
  open(m);
  assert.match(editor.innerHTML,/value="music" selected/);
  listeners.input({target:{dataset:{visitField:'academicSubjectId'},value:'',removeAttribute(){}}});
  save();
  assert.ok(saved,feedback.textContent);
  open(JSON.parse(JSON.stringify(saved)));
  assert.match(editor.innerHTML,/value="" selected>미지정/);
  save();
  assert.equal(saved.visits[0].academicSubjectId,'');
  assert.equal(Object.hasOwn(saved.visits[1],'academicSubjectId'),false);
  const projector = integrated.createProjector({plan,model:saved,result:{lessons:[]}});
  assert.deepEqual(saved.visits.map(v=>projector.resolveDay(saved.classes[0],v.start).lessons[0].subjectId),[null,'music']);
  const legacy = structuredClone(m);
  delete legacy.visits[0].academicSubjectId;
  open(legacy);
  assert.match(editor.innerHTML,/value="music" selected/);
  listeners.input({target:{dataset:{visitField:'academicSubjectId'},value:'',removeAttribute(){}}});
  save();
  assert.equal(saved.visits[0].academicSubjectId,'');
});

test('학교 백업을 복원해도 순환 수업의 명시적 교과 미지정과 기존 계획 상속을 보존한다', t => {
  require('../dist/academic-engine.js');
  require('../dist/academic-grades.js');
  require('../dist/academic-holidays.js');
  const workspace = require('../dist/school-workspace.js');
  const integrated = require('../dist/integrated-schedule.js');
  const previous = Object.getOwnPropertyDescriptor(globalThis,'localStorage'), storage = new Map();
  globalThis.localStorage = {getItem:key=>storage.get(key) ?? null,setItem:(key,value)=>storage.set(key,String(value)),
    removeItem:key=>storage.delete(key)};
  t.after(()=>{if (previous) Object.defineProperty(globalThis,'localStorage',previous); else delete globalThis.localStorage;});
  workspace.saveProfile({...workspace.defaultProfile(2026),schoolName:'통합초등학교',classes:[{id:'a',name:'4학년 1반',grade:4}],
    teachers:[{id:'t',name:'김교사'}],rooms:[{id:'r',name:'음악실'}]});
  const draft = workspace.syncModel(2026,null,1);
  draft.rotations = [{id:'rotation',academicSubjectId:'music',teacherId:'t',targets:[{classId:'a',hours:2}]}];
  draft.visits = ['2026-03-09','2026-03-16'].map((date,i)=>visit({id:'v'+i,rotationId:'rotation',start:date,end:date}));
  draft.visits[0].academicSubjectId = '';
  const snapshot = {model:draft,result:{ok:true,lessons:[]}};
  workspace.saveTimetable(2026,{...snapshot,confirmed:snapshot},1);
  const data = JSON.parse(JSON.stringify(workspace.backup(2026)));
  storage.clear();
  workspace.restore(data);
  const restored = workspace.loadTimetable(2026,1).confirmed;
  const projector = integrated.createProjector({plan:workspace.readPlan(2026),...restored});
  assert.deepEqual(restored.model.visits.map(v=>projector.resolveDay(restored.model.classes[0],v.start).lessons[0].subjectId),[null,'music']);
});

test('날짜 계산은 윤일·연도 경계를 보존하고, 지정한 주에 실제 있는 수업만 요일·교시순으로 반환한다', () => {
  assert.equal(dates.mondayOf('2027-01-02'), '2026-12-28');
  assert.equal(dates.shiftDate('2024-02-28', 1), '2024-02-29');
  assert.equal(dates.shiftDate('2024-03-01', -1), '2024-02-29');
  assert.equal(dates.mondayOf('2025-02-29'), null);
  assert.match(dates.today(), /^\d{4}-\d{2}-\d{2}$/);
  const single = visit({ start: '2026-12-07', end: '2026-12-07', slot: 1 });
  const friday = visit({ slot: 32 });
  const ongoing = visit({ start: '0001-01-01', end: '9999-12-31' });
  assert.equal(dates.firstDate(visit()), '2026-12-07');
  assert.equal(dates.firstDate(visit({ end: '2026-12-06' })), null);
  const result = dates.forWeek([friday, single, ongoing], '2026-12-07');
  assert.deepEqual(result, [
    { visit: ongoing, date: '2026-12-07' }, { visit: single, date: '2026-12-07' },
    { visit: friday, date: '2026-12-11' }
  ]);
  assert.deepEqual(dates.forWeek([single], '2026-12-14'), []);
});

test('기간이 겹쳐도 공통 수업일이 없으면 같은 슬롯을 사용하고, 종료일과 시작일이 같은 실제 수업은 충돌한다', () => {
  const m = model();
  const first = visit({ end: '2026-12-10' }); // Only Monday, December 7.
  const second = visit({ id: 'v2', title: '타악기', start: '2026-12-09', end: '2026-12-14' });
  m.visits = [second, first];
  assert.equal(dates.validate(m), null);
  first.end = '2026-12-14';
  second.start = '2026-12-14';
  assert.match(dates.validate(m), /2026-12-14.*김교사/);
  second.teacherId = 'u';
  assert.match(dates.validate(m), /2026-12-14.*3-1/);
  second.classId = 'b';
  assert.match(dates.validate(m), /2026-12-14.*음악실/);
  second.roomId = 'x';
  assert.equal(engine.validate(m), null);
});

test('기간 수업은 교사·학급·특별실 불가 시간과 특별실·학급 고정 사용을 확인한다', () => {
  for (const [change, expected] of [
    [m => { m.teachers[0].blocked = [0]; }, /김교사.*불가 시간/],
    [m => { m.classBlocked.a = [0]; }, /3-1.*불가 시간/],
    [m => { m.rooms[0].blocked = [0]; }, /음악실.*불가 시간/],
    [m => { m.rooms[0].bookings = [{ id: 'b', label: '동아리', slot: 0 }]; }, /음악실.*고정 사용/],
    [m => { m.rooms[1].bookings = [{ id: 'b', label: '동아리', classId: 'a', slot: 0 }]; }, /3-1.*고정 사용/]
  ]) {
    const m = model();
    m.visits = [visit()];
    change(m);
    assert.match(dates.validate(m), expected);
    assert.match(engine.validate(m), expected);
    assert.equal(engine.generate(m).ok, false);
  }
});

test('저장된 주간 전담과 교사·반·현재 지정실 중 하나라도 겹치면 거절하고, 생성기는 그 슬롯을 피한다', () => {
  for (const [teacherId, classId, roomId, resource] of [
    ['t', 'b', 'x', '김교사'], ['u', 'a', 'x', '3-1'], ['u', 'b', 'r', '음악실']
  ]) {
    const m = model();
    m.visits = [visit({ start: '2026-12-07', end: '2026-12-07' })];
    m.requirements = [{ id: 'q', teacherId, classId, roomId, subjectId: 's', hours: 1 }];
    const stale = [{ requirementId: 'q', teacherId, classId, roomId: 'old-room', subjectId: 's', slot: 0 }];
    assert.match(dates.validate(m, stale), new RegExp(resource + '.*기존 전담 수업'));
    assert.equal(engine.fitsRoomRules(m, stale), false);
    m.timeRules = [{ id: 'w', grade: engine.gradeOf(m.classes.find(c => c.id === classId)), subjectId: 's',
      mode: 'only', slots: [0, 8] }];
    const generated = engine.generate(m);
    assert.equal(generated.ok, true, generated.message);
    assert.deepEqual(generated.lessons.map(l => l.slot), [8]);
    assert.equal(engine.fitsRoomRules(m, generated.lessons), true);
    assert.equal(dates.validate(m, generated.lessons), null);
  }
});

test('독립 기간 수업은 주간 시수에 합산하지 않고 이전 모델과 하루 수업을 지원한다', () => {
  const m = model();
  m.rooms = [];
  m.visits = [visit({ roomId: '', start: '2026-12-07', end: '2026-12-07' })];
  assert.equal(dates.validate(m, []), null);
  assert.deepEqual(engine.generate(m), { ok: true, lessons: [] });
  delete m.visits;
  assert.equal(engine.generate(m).ok, false);
});

test('잘못된 날짜·요일·교시·참조와 중복된 기간 수업 식별자를 안내한다', () => {
  for (const bad of [{ start: '2026-02-30' }, { end: '2026-01-01' }, { start: '2026-12-08', end: '2026-12-08' },
    { slot: 3 }, { slot: 40 }, { id: '' }, { role: ' ' }, { title: '' }, { teacherId: 'missing' },
    { classId: 'missing' }, { roomId: 'missing' }]) {
    const m = model();
    m.visits = [visit(bad)];
    assert.equal(typeof dates.validate(m), 'string');
    assert.equal(engine.generate(m).ok, false);
  }
  const m = model();
  m.visits = [visit(), visit()];
  assert.match(dates.validate(m), /식별자/);
});

test('강당 정원은 같은 날짜의 전담·기간 수업·고정 예약을 합산하고, 각 교사와 반은 단독 배정한다', () => {
  const m = model();
  m.rooms[0] = {id:'r', name:'본관 강당', capacity:3, bookings:[{slot:0, classId:'c', label:'체조'}]};
  m.classes.push({id:'c',name:'5-1'},{id:'d',name:'6-1'});
  m.teachers.push({id:'w',name:'박교사'});
  m.requirements = [{id:'q', teacherId:'w', classId:'d', roomId:'r'}];
  const lessons = [{requirementId:'q',slot:0}];
  m.visits = [visit({end:'2026-12-13'}), visit({id:'v2',classId:'b',teacherId:'u',start:'2026-12-14'})];
  assert.equal(dates.peakVisitRoomUse(m.visits).get('r').get(0), 1);
  assert.equal(dates.validate(m, lessons), null);
  m.visits[0].end = '2026-12-14';
  assert.equal(dates.peakVisitRoomUse(m.visits).get('r').get(0), 2);
  assert.match(dates.validate(m, lessons), /2026-12-14 1교시.*강당.*3학급.*체조.*겹칩니다/);
  m.rooms[0].capacity = 4;
  assert.equal(dates.validate(m, lessons), null);
  m.visits[1].classId = 'a';
  assert.match(dates.validate(m, lessons), /3-1.*겹칩니다/);
  m.visits[1].classId = 'b';
  m.visits[1].teacherId = 't';
  assert.match(dates.validate(m, lessons), /김교사.*겹칩니다/);
  delete m.rooms[0].bookings[0].classId;
  assert.match(dates.validate(m, lessons), /강당.*체조.*겹칩니다/);
  m.rooms[0].kind = 'standard';
  assert.equal(dates.roomCapacity(m.rooms[0]), 1);
  assert.equal(dates.roomCapacity({kind:'auditorium'}), 1);
});

test('학사 요일 변경으로 실제 방문일에 옮겨 온 전담과 반복 방문의 충돌을 표시한다', () => {
  const academic = require('../dist/academic-engine.js');
  const m = model();
  const plan = academic.createYear(2026);
  m.integration = {year:2026,term:1};
  m.classes.forEach(cls => {cls.grade = 4;});
  const weekly = [{teacherId:'t',classId:'a',slot:0}];
  plan.events = [{id:'swap',scope:'class',target:'a',type:'weekday',weekday:0,start:'2026-03-20',title:'월요일 수업'}];
  m.visits = [visit({teacherId:'t',classId:'b',start:'2026-03-13',end:'2026-03-27',slot:32})];
  assert.equal(dates.validate(m, weekly), null);
  assert.match(dates.validate(m, weekly, plan), /2026-03-20 1교시.*김교사.*기존 전담 수업/);
  m.visits[0].teacherId = 'u';
  assert.equal(dates.validate(m, weekly, plan), null);
});

test('행사와 명시적으로 연결한 방문은 같은 강당 자리 하나만 사용한다', () => {
  const academic = require('../dist/academic-engine.js');
  const m = model(), date = '2026-03-09', plan = academic.createYear(2026);
  m.integration = {year:2026,term:1};
  m.classes.forEach(cls => {cls.grade = 4;});
  m.rooms[0] = {id:'r',kind:'auditorium',name:'체육관',capacity:2};
  m.visits = [visit({start:date,end:date}), visit({id:'v2',teacherId:'u',classId:'b',start:date,end:date})];
  plan.events = [{id:'performance',scope:'class',target:'a',type:'replace',fromPeriod:1,toPeriod:1,
    start:date,title:'합주 공연',subjectId:'music',teacherId:'t',roomId:'r',visitId:'v1'}];
  assert.equal(dates.validate(m, [], plan), null);
  m.rooms[0].capacity = 1;
  let involved;
  assert.match(dates.validate(m, [], plan, ids => {involved = ids;}), /체육관.*겹칩니다/);
  assert.deepEqual(new Set(involved), new Set(['v1','v2']));
});
