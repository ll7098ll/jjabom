const test = require('node:test');
const assert = require('node:assert/strict');
require('../dist/academic-engine.js');
require('../dist/academic-grades.js');
require('../dist/academic-holidays.js');
require('../dist/engine.js');
const W = require('../dist/school-workspace.js');
const I = require('../dist/integrated-schedule.js');

function memoryStorage() {
  const items = new Map();
  return {
    items, failOn: null,
    getItem(key) { return items.get(key) ?? null; },
    setItem(key, value) {
      if (key === this.failOn) throw new Error('저장 공간 부족');
      items.set(key, String(value));
    },
    removeItem(key) { items.delete(key); }
  };
}
test.beforeEach(() => { globalThis.localStorage = memoryStorage(); });

const cls = {id:'real-4a', name:'4학년 1반', grade:4};
function school(year=2026) {
  return {...W.defaultProfile(year), schoolName:'통합초등학교', classes:[{...cls}],
    teachers:[{id:'teacher',name:'김선생'}], rooms:[{id:'lab',name:'과학실'}]};
}
function put(key, value) { localStorage.setItem(key, JSON.stringify(value)); }

test('shared class identity, translated names and grade-day bounds persist across terms and years', () => {
  const initial=W.saveProfile(school());
  const model=W.syncModel(2026,null,1);
  const req={id:'req',teacherId:'teacher',classId:cls.id,roomId:'lab',subjectId:'science',hours:1};
  model.requirements=[req];
  model.classes[0].name='하늘반';
  const result={ok:true,lessons:[{...req,requirementId:req.id,slot:1}]};
  W.saveTimetable(2026,{model,result,confirmed:{model:structuredClone(model),result}},1);
  assert.equal(W.read(2026).classes[0].id,cls.id);
  assert.equal(W.read(2026).classes[0].name,'하늘반');
  assert.equal(W.loadTimetable(2026,1).model.requirements[0].classId,cls.id);
  assert.equal(W.syncModel(2026,null,2).classes[0].name,'하늘반');
  assert.equal(W.loadTimetable(2026,2),null);
  assert.throws(()=>W.saveProfile(initial,initial.revision),/변경/);
  W.saveProfile({...school(2027),schoolName:'새학년도'});
  assert.equal(W.read(2026).schoolName,'통합초등학교');
  assert.equal(W.loadTimetable(2027,1),null);
});

test('a term-specific class exchange reaches the solver, the dated report and a restored backup', () => {
  const profile=school();
  const second={id:'real-4b',name:'4학년 2반',grade:4};
  profile.classes.push(second);
  W.saveProfile(profile);
  const plan=W.readPlan(2026), week=plan.grades[3].versions[0].week;
  week[0][0]={subjectId:'science'};
  week[0][1]={subjectId:'math'};
  plan.classPlans={[cls.id]:{...cls,termSwaps:{1:[{first:{day:0,period:1},second:{day:0,period:2}}]}}};
  W.savePlan(2026,plan);
  const model=W.syncModel(2026,null,1);
  assert.equal(model.integration.classes[cls.id].week[0][1].subjectId,'science');
  assert.equal(W.syncModel(2026,null,2).integration.classes[cls.id].week[0][1].subjectId,'math');
  W.restore(W.backup(2026));
  const current=W.readPlan(2026);
  const result={ok:true,lessons:[{slot:0,classId:cls.id,teacherId:'teacher',subjectId:'science'}]};
  const day=I.resolveDay({plan:current,cls,date:'2026-03-09',model,result});
  assert.equal(day.lessons[0].subjectId,'math');
  assert.equal(day.lessons[1].subjectId,'science');
  assert.equal(day.impacts[0].code,'template-change');
  assert.equal(I.resolveDay({plan:current,cls:second,date:'2026-03-09',model,result}).lessons[0].subjectId,'science');
});

test('optional teacher weekly limit persists through timetable edits and can be cleared', () => {
  const profile=school();
  profile.teachers[0].maxWeeklyHours=0;
  const first=W.saveProfile(profile);
  const model=W.syncModel(2026,null,1);
  W.saveTimetable(2026,{model,result:{ok:false}},1);
  assert.equal(W.read(2026).teachers[0].maxWeeklyHours,0);
  delete first.teachers[0].maxWeeklyHours;
  W.saveProfile(first,first.revision);
  assert.equal(W.syncModel(2026,model,1).teachers[0].maxWeeklyHours,undefined);
});

test('공통 담당 교사와 학기마다 반·교과·시수가 바뀌는 교사의 적용본을 날짜와 반별 시수에 반영한다', () => {
  const profile = school();
  const second = {id:'4b', name:'4학년 2반', grade:4};
  profile.classes.push(second);
  profile.teachers[0].assignmentMode = 'separate';
  profile.teachers.push({id:'shared', name:'영어 전담', assignmentMode:'shared'});
  profile.gradeHours[4] = [3,0,0,0,0];
  W.saveProfile(profile);

  function apply(term, model) {
    const result = TimetableEngine.generate(model);
    assert.equal(result.ok, true, result.message);
    W.saveTimetable(2026, {model, result, confirmed:structuredClone({model,result})}, term);
  }
  const firstTerm = W.syncModel(2026, null, 1);
  firstTerm.requirements = [
    {id:'en', teacherId:'shared', classId:cls.id, subjectId:'english', hours:1},
    {id:'sci', teacherId:'teacher', classId:cls.id, subjectId:'science', hours:1}
  ];
  apply(1, firstTerm);
  const secondTerm = W.syncModel(2026, W.loadTimetable(2026,2)?.model, 2);
  secondTerm.spreadDays = false;
  secondTerm.requirements = [
    ...secondTerm.requirements.filter(row => row.teacherId === 'shared'),
    {id:'mus', teacherId:'teacher', classId:second.id, subjectId:'music', hours:2}
  ];
  apply(2, secondTerm);

  const plan = W.readPlan(2026);
  const confirmed = [1,2].map(term => W.loadTimetable(2026,term).confirmed);
  const projector = I.createProjector({plan, timetableForTerm:term => confirmed[term-1]});
  const subjects = (classroom, date) => projector.resolveDay(classroom, date).lessons
    .filter(lesson => lesson.kind === 'weekly').map(lesson => lesson.subjectId).sort();
  assert.deepEqual(subjects(cls,'2026-03-09'), ['english','science']);
  assert.deepEqual(subjects(second,'2026-03-09'), []);
  assert.deepEqual(subjects(cls,plan.secondTerm), ['english']);
  assert.deepEqual(subjects(second,plan.secondTerm), ['music','music']);
  const a = projector.summarize(cls), b = projector.summarize(second);
  assert.equal(a.terms[0].teachers.teacher, a.terms[0].teachers.shared);
  assert.equal(a.terms[1].teachers.teacher, undefined);
  assert.equal(b.terms[0].specialistPeriods, 0);
  assert.equal(b.annual.teachers.teacher, 2 * a.terms[1].teachers.shared);
});

test('auditorium capacity survives term changes and cannot be reduced below simultaneous use', () => {
  const profile=school();
  profile.rooms=[{id:'hall',name:'다목적실'}];
  profile.classes.push({id:'4b',name:'4학년 2반',grade:4},{id:'4c',name:'4학년 3반',grade:4});
  profile.teachers.push({id:'guest',name:'예술강사'});
  W.saveProfile(profile);
  const first=W.syncModel(2026,null,1);
  Object.assign(first.rooms[0],{kind:'auditorium',capacity:3});
  W.saveTimetable(2026,{model:first,result:{ok:true,lessons:[]}},1);

  const second=W.syncModel(2026,null,2);
  assert.equal(second.rooms[0].kind,'auditorium');
  assert.equal(second.rooms[0].capacity,3);
  const req={id:'pe-1',teacherId:'teacher',classId:cls.id,roomId:'hall',subjectId:'pe',hours:1};
  second.requirements.push(req);
  second.visits=[{id:'acting',teacherId:'guest',classId:'4b',roomId:'hall',slot:1,
    start:'2026-09-07',end:'2026-09-07',role:'예술강사',title:'연극'}];
  second.rooms[0].bookings=[{id:'fixed',label:'체육',classId:'4c',slot:1}];
  const applied={model:second,result:{ok:true,lessons:[{...req,requirementId:req.id,slot:1}]}};
  W.saveTimetable(2026,{...applied,confirmed:structuredClone(applied)},2);

  const smaller=W.read(2026);
  smaller.rooms[0].capacity=2;
  assert.throws(()=>W.saveProfile(smaller),/2학기 편성안.*월요일 2교시.*다목적실.*겹칩니다/);
  // Only the applied version still has three concurrent classes.
  const edited=structuredClone(applied);
  edited.model.rooms[0].bookings=[];
  W.saveTimetable(2026,{...edited,confirmed:applied},2);
  const draft=W.syncModel(2026,null,1);
  draft.rooms[0].capacity=2;
  assert.throws(()=>W.saveTimetable(2026,{model:draft,result:{ok:true,lessons:[]}},1),/2학기 적용본/);
  assert.equal(W.read(2026).rooms[0].capacity,3);
  W.saveTimetable(2026,{...edited,confirmed:edited},2);
  W.saveProfile(smaller);
  W.restore(W.backup(2026));
  assert.equal(W.syncModel(2026,second,2).rooms[0].capacity,2);
  assert.throws(()=>W.saveProfile({...smaller,rooms:[{...smaller.rooms[0],capacity:0}]}),/학급 수/);
});

test('school hours change both directions; a class-only adjustment never changes grade defaults', () => {
  const profile=school();
  profile.gradeHours[4]=[4,6,5,5,6];
  W.saveProfile(profile);
  let plan=W.readPlan(2026);
  assert.deepEqual(plan.gradeHours.base[4],[4,6,5,5,6]);
  plan.gradeHours.base[4]=[0,4,5,6,10];
  plan.events.push({id:'field',title:'체험학습',type:'replace',scope:'class',target:cls.id,
    start:'2026-03-10',fromPeriod:2,toPeriod:2,subjectId:'creative'});
  W.savePlan(2026,plan);
  assert.deepEqual(W.read(2026).gradeHours[4],[0,4,5,6,10]);
  assert.deepEqual(W.syncModel(2026,null).integration.grades[4].hours,[0,4,5,6,10]);
  const next=W.read(2026);
  next.gradeHours[4][1]=3;
  W.saveProfile(next,next.revision);
  plan=W.readPlan(2026);
  const date=I.resolveDay({plan,cls,date:'2026-03-10'});
  assert.equal(date.lessons.length,3);
  assert.equal(date.lessons[1].kind,'event');
  assert.equal(date.lessons[1].subjectId,'creative');
  const monday=I.resolveDay({plan,cls,date:'2026-03-09'});
  assert.equal(monday.open,true);
  assert.equal(monday.lessons.length,0);
});

test('학교 기본정보의 운영 교시 감축으로 학급 행사가 사라지면 학교·계획 모두 원본을 유지한다', () => {
  W.saveProfile(school(2027));
  const plan=W.readPlan(2027);
  plan.events.push({id:'trip',title:'창체행사',scope:'class',target:cls.id,type:'replace',
    fromPeriod:5,toPeriod:5,subjectId:'creative',start:'2027-03-08'});
  W.savePlan(2027,plan);
  const before=structuredClone(localStorage.items), profile=W.read(2027);
  profile.gradeHours[4][0]=4;
  assert.throws(()=>W.saveProfile(profile,profile.revision),/2027-03-08.*4학년 1반.*창체행사.*마지막 교시/);
  assert.deepEqual(localStorage.items,before);
  assert.equal(AcademicEngine.summarize(W.readPlan(2027),cls.id).annual.subjects.creative,1);

  plan.gradeHours.weeks={'2027-03-08':{4:[5,null,null,null,null]}};
  W.savePlan(2027,plan);
  W.saveProfile(profile);
  const updated=W.readPlan(2027);
  assert.equal(AcademicEngine.resolveDay(updated,cls.id,'2027-03-08').lessons[4].subjectId,'creative');
  assert.equal(AcademicEngine.resolveDay(updated,cls.id,'2027-03-15').lessons.length,4);
});

test('전년도 교시를 올해 첫 학교 설정에 복사할 때 기존 학년 일정의 교시도 검사한다', () => {
  const prior=school(2026);
  prior.gradeHours[4][0]=4;
  W.saveProfile(prior);
  const plan=W.readPlan(2027);
  plan.events.push({id:'festival',title:'학년 축제',scope:'grade',target:4,type:'replace',
    fromPeriod:5,toPeriod:5,subjectId:'creative',start:'2027-03-08'});
  W.savePlan(2027,plan);
  const before=structuredClone(localStorage.items);
  const copied={...school(2027),gradeHours:W.read(2026).gradeHours};
  assert.throws(()=>W.saveProfile(copied),/2027-03-08.*4학년.*학년 축제.*마지막 교시/);
  assert.deepEqual(localStorage.items,before);
});

function legacyRecords() {
  const model=TimetableEngine.defaultModel();
  const legacy={model,result:TimetableEngine.generate(model),showLocations:true};
  const teacher={id:'academic-teacher',name:model.teachers[0].name};
  const week=AcademicEngine.makeWeek(3);
  week[0][0]={subjectId:'science',teacherId:teacher.id};
  const academic={year:2026,secondTerm:'2026-08-24',teachers:[teacher],
    classes:[{id:'academic-31',name:'3-1',grade:3,versions:[{from:'2026-03-01',week}]}],
    events:[{id:'class-trip',type:'replace',scope:'class',target:'academic-31',title:'과학관',
      start:'2026-03-09',fromPeriod:1,toPeriod:1,subjectId:'science',teacherId:teacher.id,
      assignments:{1:{subjectId:'science',teacherId:teacher.id}}}]};
  put('sigan.academic.v1.2026',academic);
  put('sigan.timetable.v1',legacy);
  return {legacy,academic};
}
test('legacy import maps real classes, retains bookings/results and never duplicates a second import', () => {
  const {legacy,academic}=legacyRecords();
  const raw=[localStorage.getItem('sigan.timetable.v1'),localStorage.getItem('sigan.academic.v1.2026')];
  const profile={...W.defaultProfile(2026),schoolName:'옛자료초'};
  const preview=W.migration(2026,profile);
  assert.equal(W.read(2026),null);
  assert.equal(preview.next.classes.length,legacy.model.classes.length);
  const saved=W.importLegacy(2026,profile,0);
  const plan=W.readPlan(2026);
  assert.deepEqual(saved.classes.map(c=>c.id),legacy.model.classes.map(c=>c.id));
  assert.deepEqual(W.loadTimetable(2026,1).result,legacy.result);
  assert.equal(plan.events.find(e=>e.id==='class-trip').target,legacy.model.classes[0].id);
  assert.equal(plan.classPlans.c31.versions[0].week[0][0].subjectId,academic.classes[0].versions[0].week[0][0].subjectId);
  assert.deepEqual([localStorage.getItem('sigan.timetable.v1'),localStorage.getItem('sigan.academic.v1.2026')],raw);
  const before=[...localStorage.items.entries()];
  assert.throws(()=>W.importLegacy(2026,saved,saved.revision),/이미/);
  assert.deepEqual([...localStorage.items.entries()],before);
});

test('두 학기의 독립 전담표를 각각 학교 초안으로 가져오고 기존 2학기 편성안을 보호한다', () => {
  const {legacy} = legacyRecords();
  const change = legacy.model.requirements[0];
  const teacher = legacy.model.teachers.find(item => item.id === change.teacherId);
  teacher.assignmentMode = 'separate';
  const secondModel = structuredClone(legacy.model);
  secondModel.requirements = secondModel.requirements.filter(item => item.id !== change.id);
  const secondTerm = {model:secondModel, result:TimetableEngine.generate(secondModel), weekStart:'2026-09-07'};
  assert.equal(secondTerm.result.ok, true);
  put('sigan.timetable.v1', {...legacy,secondTerm});
  const profile = {...W.defaultProfile(2026),schoolName:'학기별 전담초'};
  const existing = {model:legacy.model,result:legacy.result};
  put('sigan.school.timetable.v1.2026.2', existing);
  assert.throws(() => W.importLegacy(2026,profile,0), /2학기.*이미/);
  assert.deepEqual(W.loadTimetable(2026,2), existing);
  assert.equal(W.loadTimetable(2026,1), null);
  localStorage.removeItem('sigan.school.timetable.v1.2026.2');

  const saved = W.importLegacy(2026,profile,0);
  assert.equal(saved.teachers.find(item => item.id === teacher.id).assignmentMode, 'separate');
  assert.deepEqual(W.loadTimetable(2026,1), {...legacy,confirmed:null});
  assert.deepEqual(W.loadTimetable(2026,2), {...secondTerm,confirmed:null});
  const backup = W.backup(2026);
  W.restore(backup);
  assert.deepEqual(W.backup(2026).terms, backup.terms);
  assert.deepEqual(W.legacyTimetable(), {...legacy,secondTerm});
});

test('legacy class and grade room allocations follow the original timetable IDs into its school term', () => {
  const {legacy}=legacyRecords();
  const requests=[{id:'class-use',slot:0,classId:legacy.model.classes[0].id},{id:'grade-use',slot:1,grade:3}];
  legacy.model.rooms[0].allocations=requests;
  put('sigan.timetable.v1',legacy);
  W.importLegacy(2026,{...W.defaultProfile(2026),schoolName:'옛자료초'},0);
  const table=W.syncModel(2026,W.loadTimetable(2026,1).model);
  assert.deepEqual(table.rooms[0].allocations,requests);
  assert.ok(table.classes.some(cls=>cls.id===requests[0].classId));
  assert.equal(W.read(2026).rooms[0].allocations,undefined);
  assert.equal(W.syncModel(2026,null,2).rooms[0].allocations,undefined);
});

test('priority room requests survive term saves and backups even when higher-priority lessons use all seats', () => {
  const profile=school();
  profile.rooms[0]={id:'hall',name:'강당',kind:'auditorium',capacity:2};
  profile.classes.push({id:'b',name:'4학년 2반',grade:4});
  W.saveProfile(profile);
  const model=W.syncModel(2026,null);
  const requests=[{id:'class-use',slot:0,classId:'b'},{id:'grade-use',slot:0,grade:4}];
  model.rooms[0].allocations=requests;
  const req={id:'weekly',classId:cls.id,teacherId:'teacher',roomId:'hall',subjectId:'science',hours:1};
  model.requirements=[req];
  const snapshot={model,result:{ok:true,lessons:[{...req,requirementId:req.id,slot:0}]}};
  W.saveTimetable(2026,{...snapshot,confirmed:structuredClone(snapshot)});
  const smaller=W.read(2026);
  smaller.rooms[0].capacity=1;
  W.saveProfile(smaller,smaller.revision);
  const data=W.backup(2026);
  W.restore(data);
  assert.deepEqual(W.loadTimetable(2026).confirmed.model.rooms[0].allocations,requests);
  const synced=W.syncModel(2026,W.loadTimetable(2026).model);
  assert.equal(synced.rooms[0].capacity,1);
  assert.deepEqual(synced.rooms[0].allocations,requests);
  assert.equal(W.syncModel(2026,null,2).rooms[0].allocations,undefined);

  const changed=W.read(2026);
  changed.classes=changed.classes.filter(c=>c.id!=='b');
  assert.throws(()=>W.saveProfile(changed),/4학년 2반.*연결/);
  // Keep an applied room reference even after removing the draft requests.
  synced.rooms[0].allocations=[];
  W.saveTimetable(2026,{model:synced,result:snapshot.result,confirmed:W.loadTimetable(2026).confirmed});
  assert.throws(()=>W.saveProfile(changed),/4학년 2반.*연결/);
  W.saveTimetable(2026,{model:synced,result:snapshot.result,confirmed:null});
  W.saveProfile(changed);
  assert.deepEqual(W.read(2026).classes.map(c=>c.id),[cls.id]);
});

test('school room requests reject damaged references before saving or replacing a backup', () => {
  W.saveProfile(school());
  const model=W.syncModel(2026,null);
  model.rooms[0].allocations=[{id:'use',slot:0,grade:4}];
  const snapshot={model,result:{ok:true,lessons:[]}};
  W.saveTimetable(2026,snapshot);
  const removed=W.read(2026);
  removed.rooms=[];
  assert.throws(()=>W.saveProfile(removed),/과학실.*연결/);
  const before=[...localStorage.items.entries()];
  const bad=structuredClone(snapshot);
  bad.model.rooms[0].allocations[0]={id:'use',slot:0,classId:'missing'};
  assert.throws(()=>W.saveTimetable(2026,bad));
  const data=W.backup(2026);
  data.terms[0].confirmed=bad;
  assert.throws(()=>W.restore(data),/1학기 적용본/);
  delete data.terms[0].confirmed;
  data.profile.rooms=[];
  assert.throws(()=>W.restore(data),/기본정보/);
  assert.deepEqual([...localStorage.items.entries()],before);
  // Grade-level requests remain meaningful even while a grade has no registered class.
  const emptyGrade=W.read(2026);
  emptyGrade.classes=[];
  W.saveProfile(emptyGrade);
  assert.deepEqual(W.syncModel(2026,W.loadTimetable(2026).model).rooms[0].allocations,
    [{id:'use',slot:0,grade:4}]);
});

test('legacy unambiguous teacher matches use one identifier in both class templates and event period assignments', () => {
  const {legacy}=legacyRecords();
  const saved=W.importLegacy(2026,{...W.defaultProfile(2026),schoolName:'옛자료초'},0);
  const plan=W.readPlan(2026);
  const id=legacy.model.teachers[0].id;
  assert.equal(saved.teachers.filter(t=>t.name===legacy.model.teachers[0].name).length,1);
  assert.equal(plan.classPlans.c31.versions[0].week[0][0].teacherId,id);
  const field=plan.events.find(e=>e.id==='class-trip');
  assert.equal(field.teacherId,id);
  assert.equal(field.assignments[1].teacherId,id);
});

test('backup and restore undo edits to both term snapshots, school events and related cohort records', () => {
  W.saveProfile(school());
  const plan=W.readPlan(2026);
  plan.events.push({id:'note',type:'note',title:'학년 행사',scope:'grade',target:4,start:'2026-03-11'});
  W.savePlan(2026,plan);
  for (const term of [1,2]) {
    const model=W.syncModel(2026,null,term);
    const result={ok:true,lessons:[]};
    W.saveTimetable(2026,{model,result,confirmed:{model:structuredClone(model),result}},term);
  }
  put('sigan.academic.band.v1.2025.3',{hours:45});
  const backup=JSON.parse(JSON.stringify(W.backup(2026)));
  W.saveProfile({...W.read(2026),schoolName:'임시 명칭'});
  W.saveProfile(school(2027));
  put('sigan.school.timetable.v1.2026.2',null);
  put('sigan.academic.band.v1.2025.3',{hours:2});
  W.restore(backup);
  assert.equal(W.read(2026).schoolName,backup.profile.schoolName);
  assert.equal(W.read(2027).schoolName,'통합초등학교');
  assert.equal(W.readPlan(2026).events.at(-1).id,'note');
  assert.deepEqual(W.backup(2026).terms,backup.terms);
  assert.deepEqual(W.backup(2026).bands,backup.bands);
});

test('multi-key edit and restore roll back the first key if later writes reach storage quota', () => {
  W.saveProfile(school());
  const prior=[...localStorage.items.entries()];
  const changed=W.read(2026);
  changed.gradeHours[4][0]=1;
  localStorage.failOn='sigan.academic.v2.2026';
  assert.throws(()=>W.saveProfile(changed,changed.revision),/저장 공간/);
  assert.deepEqual([...localStorage.items.entries()],prior);
  const backup=W.backup(2026);
  backup.plan.events=[];
  assert.throws(()=>W.restore(backup),/저장 공간/);
  assert.deepEqual([...localStorage.items.entries()],prior);
});

test('restore rejects damaged grade rows and confirmed models without overwriting a working year', () => {
  W.saveProfile(school());
  const original=W.backup(2026), before=[...localStorage.items.entries()];
  const badGrades=structuredClone(original);
  badGrades.plan.grades={};
  assert.throws(()=>W.restore(badGrades));
  assert.deepEqual([...localStorage.items.entries()],before);
  const badConfirmed=structuredClone(original);
  badConfirmed.terms[0]={model:W.syncModel(2026,null),confirmed:{model:{classes:{},subjects:{}},result:{lessons:[]}}};
  assert.throws(()=>W.restore(badConfirmed));
  assert.deepEqual([...localStorage.items.entries()],before);
});

test('주당 상한을 낮춘 뒤 실패한 초안은 복원하고 같은 조건의 적용본은 거절한다', () => {
  W.saveProfile(school());
  const original = W.syncModel(2026, null, 1);
  original.requirements = [{id:'r', classId:cls.id, teacherId:'teacher', subjectId:'english', hours:5}];
  const result = TimetableEngine.generate(original);
  assert.equal(result.ok, true);
  W.saveTimetable(2026, {model:original, result});
  const profile = W.read(2026);
  profile.teachers[0].maxWeeklyHours = 4;
  W.saveProfile(profile, profile.revision);
  const model = W.syncModel(2026, W.loadTimetable(2026).model, 1);
  const failed = TimetableEngine.generate(model);
  assert.equal(failed.ok, false);
  W.saveTimetable(2026, {model, result:failed});
  const data = JSON.parse(JSON.stringify(W.backup(2026)));
  W.restore(data);
  const draft = W.loadTimetable(2026);
  assert.equal(draft.model.requirements[0].hours, 5);
  assert.equal(draft.result.ok, false);
  draft.model.requirements[0].hours = 4;
  assert.equal(TimetableEngine.generate(draft.model).ok, true);
  data.terms[0].confirmed = {model, result};
  assert.throws(() => W.restore(data), /적용본.*상한/);
  delete data.terms[0].confirmed;
  data.terms[0].model.requirements[0].teacherId = 'missing';
  assert.throws(() => W.restore(data), /편성안/);
});

test('불완전한 학사자료를 교체 전에 거절하고 빈 교시 상속과 정상 서식·일정은 유지한다', () => {
  W.saveProfile(school());
  const data = W.backup(2026);
  data.profile.schoolName = '복원할 학교';
  const day = {grade:4, date:'2026-03-10', period:2};
  data.plan.documentDetails = {
    bell:[{label:'1교시', scope:0, start:'09:00', end:'09:40'}],
    creative:[{...day, area:'자율', activity:'학급 회의'}], cross:[{...day, topic:'안전'}],
    events:[{event:'입학식', place:'강당'}], autonomy:[{item:'마을 탐구', content:'체험'}]
  };
  data.plan.gradeHours = {base:{4:[null, 5, 0, 6, 10]}, weeks:{'2026-03-09':{4:[5, null, 4, null, null]}}};
  const event = {id:'e', title:'학급 행사', type:'closed', start:day.date, scope:'class', target:cls.id};
  data.plan.events.push(event);
  const before = [...localStorage.items];
  for (const damage of [
    p => { p.teachers = {}; }, p => { p.teachers = [null]; },
    p => { p.gradeHours.base[4][4] = 11; }, p => { p.gradeHours.weeks['2026-03-09'][4] = [5]; },
    p => { p.gradeHours.weeks['2026-03-10'] = {}; },
    p => { p.documentDetails.bell = {}; }, p => { p.documentDetails.creative = [null]; },
    p => { p.documentDetails.cross[0].date = '2026-02-30'; },
    p => { p.documentDetails.events[0].event = {}; }, p => { p.documentDetails.autonomy[0].item = ''; },
    p => { p.events.at(-1).target = 'missing'; }, p => { p.events.push(event); },
    p => { p.events.at(-1).type = 'replace'; },
    p => { Object.assign(p.events.at(-1), {type:'length', periods:11}); },
    p => { Object.assign(p.events.at(-1), {type:'weekday', weekday:5}); }
  ]) {
    const bad = structuredClone(data);
    damage(bad.plan);
    assert.throws(() => W.restore(bad), /백업 파일/, String(damage));
    assert.deepEqual([...localStorage.items], before);
  }
  W.restore(JSON.parse(JSON.stringify(data)));
  const plan = W.readPlan(2026);
  assert.deepEqual(plan.events.at(-1), event);
  assert.deepEqual(plan.documentDetails, data.plan.documentDetails);
  assert.deepEqual(plan.gradeHours, data.plan.gradeHours);
});

test('저장 자료 읽기 실패는 빈 값과 구별하고 훼손된 원문도 보관할 수 있다', () => {
  W.saveProfile(school());
  const plan = W.readPlan(2026);
  put('sigan.academic.v1.2026', plan);
  for (const key of ['sigan.academic.band.v1.2025.3', 'sigan.school.timetable.v1.2026.2', 'sigan.academic.v2.2026']) {
    localStorage.setItem(key, '{');
    const before = [...localStorage.items];
    assert.throws(() => W.backup(2026), /읽지 못해 작업을 중단/);
    if (!key.includes('.band.')) {
      const profile = W.read(2026);
      profile.schoolName = '변경 후 백업';
      assert.throws(() => W.saveProfile(profile, profile.revision), /읽지 못해 작업을 중단/);
    }
    assert.equal(W.yearRecords(2026)[key], '{');
    assert.deepEqual([...localStorage.items], before);
    localStorage.removeItem(key);
  }
  assert.deepEqual(W.backup(2026).plan, plan);
});

test('편성안만 복원하면 기존 학사 적용이 해제되는 학기를 구별한다', () => {
  W.saveProfile(school());
  const model = W.syncModel(2026, null, 1);
  model.requirements = [{id:'r', classId:cls.id, teacherId:'teacher', subjectId:'science', hours:1}];
  const draft = {model, result:TimetableEngine.generate(model)};
  W.saveTimetable(2026, {...draft, confirmed:draft}, 1);
  const data = W.backup(2026);
  assert.deepEqual(W.prepareRestore(data).clearedAppliedTerms, []);
  delete data.terms[0].confirmed;
  const preview = W.prepareRestore(data);
  assert.deepEqual(preview.clearedAppliedTerms, [1]);
  assert.deepEqual(preview.clearedTerms, []);
});

test('복원 대기 중 저장본이 바뀌면 삭제 예정 학기·인접 학년군을 포함한 모든 항목을 보호한다', () => {
  W.saveProfile(school());
  const empty = W.backup(2026);
  const band = 'sigan.academic.band.v1.2025.3';
  put(band, {hours:20});
  W.saveTimetable(2026, {model:W.syncModel(2026, null, 2)}, 2);
  for (const key of [band, 'sigan.school.timetable.v1.2026.2', 'sigan.academic.v2.2026', 'sigan.school.v1.2026']) {
    const preview = W.prepareRestore(empty);
    assert.deepEqual(preview.clearedTerms, [2]);
    assert.equal(preview.clearedBands, 1);
    localStorage.setItem(key, localStorage.getItem(key) + ' ');
    const changed = [...localStorage.items];
    assert.throws(() => preview.apply(), /다른 창/);
    assert.deepEqual([...localStorage.items], changed);
  }
  W.prepareRestore(empty).apply();
  assert.equal(W.loadTimetable(2026, 2), null);
  assert.equal(W.backup(2026).bands[band], null);
  assert.deepEqual(W.prepareRestore(empty).clearedTerms, []);
});

test('백업의 학년군 배당 누락과 손상은 복원 전에 차단하고 명시적인 빈 값과 0은 보존한다', () => {
  W.saveProfile(school());
  const key='sigan.academic.band.v1.2025.3';
  const band={goals:{math:150},targets:[{math:0},{math:null}],autonomy:[null,{
    enabledTerms:[2],items:[{id:'course',name:'마을',groupId:'math',kind:'activity',hours:3,term:2}]
  }]};
  put(key,band);
  const original=W.backup(2026);
  const before=[...localStorage.items.entries()];
  for (const damage of [
    data=>delete data.bands, data=>{data.bands=null;}, data=>delete data.bands[key],
    data=>{data.bands[key]=[];}, data=>{data.bands[key].goals.math=-1;},
    data=>data.bands[key].targets.pop(), data=>{data.bands[key].targets[0].math='0';},
    data=>{data.bands[key].autonomy[1].items[0].hours=-1;}
  ]) {
    const bad=structuredClone(original);
    damage(bad);
    for (const validate of [W.validateBackup,W.restore]) {
      assert.throws(()=>validate(bad),/학년군/);
      assert.deepEqual([...localStorage.items.entries()],before);
    }
  }
  const empty=structuredClone(original);
  empty.bands[key]=null;
  W.restore(empty);
  assert.equal(W.backup(2026).bands[key],null);
  W.restore(original);
  assert.deepEqual(W.backup(2026).bands[key],band);
});

test('적용본은 주당 시수와 담당 수업·학교 목록의 참조를 모두 대조하고 미완성 초안은 유지한다', () => {
  W.saveProfile(school());
  const data=W.backup(2026), model=W.syncModel(2026,null,2);
  model.requirements=[{id:'r',classId:cls.id,teacherId:'teacher',subjectId:'science',roomId:'lab',hours:1}];
  const result=TimetableEngine.generate(model);
  assert.equal(result.ok,true);
  data.terms[1]={model,result:{ok:true,lessons:[]},confirmed:structuredClone({model,result})};
  const before=[...localStorage.items.entries()];
  for (const damage of [
    snap=>delete snap.result, snap=>{snap.result.ok=false;}, snap=>{snap.result.lessons=[];},
    snap=>{snap.model.requirements[0].hours=2;},
    ...['classId','teacherId','subjectId','roomId','requirementId'].map(field=>
      snap=>{snap.result.lessons[0][field]='missing';}),
    ...['classes','teachers','rooms'].map(type=>(snap,profile)=>{profile[type]=[];})
  ]) {
    const bad=structuredClone(data);
    damage(bad.terms[1].confirmed,bad.profile);
    for (const validate of [W.validateBackup,W.restore]) {
      assert.throws(()=>validate(bad),/2학기 적용본/);
      assert.deepEqual([...localStorage.items.entries()],before);
    }
  }
  data.terms[1].confirmed.model.teachers.push({id:'former',name:'이전 교사'});
  W.restore(data);
  assert.deepEqual(W.loadTimetable(2026,2),data.terms[1]);
});

test('backup preview and restore reject applied overlaps while an old draft remains editable', () => {
  W.saveProfile(school());
  const data=W.backup(2026), model=W.syncModel(2026,null,1);
  const req={id:'r',classId:cls.id,teacherId:'teacher',subjectId:'science',roomId:'lab',hours:1};
  model.requirements=[req];
  model.visits=[{id:'v',classId:cls.id,teacherId:'teacher',roomId:'lab',title:'발표',role:'강사',
    slot:0,start:'2026-03-09',end:'2026-03-09'}];
  const snapshot={model,result:{ok:true,lessons:[{...req,requirementId:req.id,slot:0}]}};
  data.terms[0]={...snapshot,confirmed:structuredClone(snapshot)};
  const before=[...localStorage.items.entries()];
  for (const validate of [W.validateBackup,W.restore]) {
    assert.throws(()=>validate(data),/1학기 적용본.*2026-03-09 1교시.*김선생.*겹칩니다/);
    assert.deepEqual([...localStorage.items.entries()],before);
  }
  delete data.terms[0].confirmed;
  W.restore(data);
  assert.deepEqual(W.loadTimetable(2026,1),snapshot);
});

test('shared teacher rows seed a new term, then can split, clear and rejoin without changing an applied table', () => {
  W.saveProfile(school());
  const first = W.syncModel(2026, null, 1);
  first.subjects[0].name = '영어 회화';
  first.subjects[0].academicSubjectId = 'english';
  const req = {id:'course', teacherId:'teacher', classId:cls.id, subjectId:'english', hours:2};
  first.requirements = [req];
  W.saveTimetable(2026, {model:first}, 1);
  assert.equal(W.loadTimetable(2026, 2), null);
  assert.equal(W.syncModel(2026, null, 2).subjects[0].name, '영어 회화');

  first.teachers[0].assignmentMode = 'separate';
  first.requirements = [];
  W.saveTimetable(2026, {model:first}, 1);
  const second = W.syncModel(2026, W.loadTimetable(2026, 2).model, 2);
  assert.equal(second.teachers[0].assignmentMode, 'separate');
  assert.deepEqual(second.requirements, [req]);
  const result = TimetableEngine.generate(second);
  assert.equal(result.ok, true, result.message);
  const applied = structuredClone({model:second, result});
  W.saveTimetable(2026, {model:second, result, confirmed:applied}, 2);
  first.teachers[0].assignmentMode = 'shared';
  W.saveTimetable(2026, {model:first}, 1);
  const joined = W.loadTimetable(2026, 2);
  assert.deepEqual(joined.model.requirements, []);
  assert.equal(joined.result, null);
  assert.deepEqual(joined.confirmed, applied);
  W.restore(W.backup(2026));
  assert.deepEqual(W.loadTimetable(2026, 2), joined);
});

test('cross-term common edits reject stale saves and roll back both drafts and the school revision on failure', () => {
  W.saveProfile(school());
  const first = W.syncModel(2026, null, 1);
  first.requirements = [{id:'course', teacherId:'teacher', classId:cls.id, subjectId:'english', hours:1}];
  W.saveTimetable(2026, {model:first}, 1);
  const second = W.syncModel(2026, null, 2);
  W.saveTimetable(2026, {model:second}, 2);
  first.requirements[0].hours = 2;
  const original = W.backup(2026);
  localStorage.failOn = 'sigan.school.timetable.v1.2026.2';
  assert.throws(() => W.saveTimetable(2026, {model:first}, 1), /저장 공간/);
  assert.deepEqual(W.backup(2026), original);
  localStorage.failOn = null;
  W.saveTimetable(2026, {model:first}, 1);
  assert.throws(() => W.saveTimetable(2026, {model:second}, 2), /새로고침/);
  assert.equal(W.loadTimetable(2026, 2).model.requirements[0].hours, 2);
});

test('공통 수업 변경 시 상대 학기 비교안과 사라진 고정만 정리하고 기존 적용본은 보존한다', () => {
  const profile=school();
  profile.teachers.push({id:'unused',name:'담당 없음'});
  W.saveProfile(profile);
  const first=W.syncModel(2026,null,1);
  first.requirements=['english','science'].map(id=>({id,subjectId:id,teacherId:'teacher',classId:cls.id,hours:1}));
  W.saveTimetable(2026,{model:first},1);
  const second=W.syncModel(2026,null,2);
  second.lockedLessons=[{requirementId:'english',slot:1},{requirementId:'science',slot:2}];
  second.preferences={teachers:{teacher:{maxDaily:3},unused:{days:[2]}},subjects:{english:'am'},sameGrade:true};
  const result=TimetableEngine.generate(second);
  assert.equal(result.ok,true,result.message);
  const confirmed=structuredClone({model:second,result});
  const drafts={previous:result.lessons,options:[result.lessons]};
  W.saveTimetable(2026,{model:second,result,confirmed,drafts},2);
  W.restore(W.backup(2026));
  assert.deepEqual(W.loadTimetable(2026,2).drafts,drafts);
  const active=W.syncModel(2026,W.loadTimetable(2026,1).model,1);
  active.requirements.shift();
  active.teachers.pop();
  W.saveTimetable(2026,{model:active},1);
  const peer=W.loadTimetable(2026,2);
  assert.equal(peer.result,null);
  assert.equal(peer.drafts,undefined);
  assert.deepEqual(peer.confirmed,confirmed);
  assert.deepEqual(peer.model.lockedLessons,[{requirementId:'science',slot:2}]);
  assert.deepEqual(peer.model.preferences,{teachers:{teacher:{maxDaily:3}},subjects:{english:'am'},sameGrade:true});
  W.restore(W.backup(2026));
});

test('초안에서 고정·교사 한도 충돌은 복원 후 편집할 수 있고 손상된 비교안과 적용본은 복원 전에 중단한다', () => {
  W.saveProfile(school());
  const model=W.syncModel(2026,null);
  model.requirements=[{id:'one',classId:cls.id,teacherId:'teacher',subjectId:'science',hours:2,consecutive:true}];
  model.lockedLessons=[{requirementId:'one',slot:0},{requirementId:'one',slot:1}];
  const result=TimetableEngine.generate(model);
  assert.equal(result.ok,true);
  model.preferences={teachers:{teacher:{maxDaily:1}}};
  const drafts={options:[result.lessons],previous:null};
  W.saveTimetable(2026,{model,result:{ok:false},drafts});
  const backup=W.backup(2026);
  W.restore(backup);
  const before=[...localStorage.items.entries()];
  for (const damage of [
    term=>{term.drafts.options[0][0].slot=41;},
    term=>{term.drafts.previous={};},
    term=>{term.model.lockedLessons[0].requirementId='missing';},
    term=>{term.confirmed={model,result};}
  ]) {
    const bad=structuredClone(backup);
    damage(bad.terms[0]);
    assert.throws(()=>W.restore(bad),/1학기/);
    assert.deepEqual([...localStorage.items.entries()],before);
  }
});

test('pre-existing different drafts remain independent and reassigning a colliding ID retains both courses', () => {
  const profile = school();
  profile.teachers.push({id:'other', name:'과학 전담'});
  // Two term records created before assignment modes existed.
  put('sigan.school.v1.2026', {...profile, revision:1});
  const old = W.syncModel(2026, null, 1);
  old.teachers.forEach(t => delete t.assignmentMode);
  const firstRow = {id:'old', teacherId:'teacher', classId:cls.id, subjectId:'science', hours:2};
  const secondRow = {...firstRow, hours:1, subjectId:'music'};
  put('sigan.school.timetable.v1.2026.1', {model:{...old, requirements:[firstRow]}});
  put('sigan.school.timetable.v1.2026.2', {model:{...old, requirements:[secondRow]}});
  const current = W.syncModel(2026, W.loadTimetable(2026, 1).model, 1);
  assert.deepEqual(current.teachers.map(t => t.assignmentMode), ['separate','shared']);
  current.subjects.push({id:'custom', name:'생태 탐구', academicSubjectId:'science'});
  current.requirements[0] = {...firstRow, teacherId:'other', subjectId:'custom'};
  W.saveTimetable(2026, {model:current}, 1);
  const other = W.loadTimetable(2026, 2).model;
  assert.equal(other.requirements.length, 2);
  assert.deepEqual(other.requirements.find(row => row.teacherId === 'teacher'), secondRow);
  assert.equal(new Set(other.requirements.map(row => row.id)).size, 2);
  assert.equal(other.subjects.find(s => s.id === 'custom').academicSubjectId, 'science');
  assert.equal(TimetableEngine.validate(other), null);
});

test('sharing a conflicting subject keeps local courses and curriculum credit, and reuses the linked IDs on edits', () => {
  const profile = school();
  profile.teachers[0].assignmentMode = 'separate';
  profile.teachers.push({id:'other', name:'회화 전담', assignmentMode:'separate'});
  W.saveProfile(profile);
  const open = term => W.syncModel(2026, W.loadTimetable(2026,term)?.model, term);
  const save = (term, model) => W.saveTimetable(2026, {model}, term);
  const assigned = model => model.subjects.find(s => s.id === model.requirements.find(r => r.teacherId === 'teacher').subjectId);
  const common = {id:'common', teacherId:'teacher', classId:cls.id, subjectId:'science', hours:1};
  let first = open(1);
  first.subjects.find(s => s.id === 'science').name = '생태 과학';
  first.requirements = [common];
  save(1, first);
  let second = open(2);
  const local = second.subjects.find(s => s.id === 'science');
  Object.assign(local, {name:'영어 회화', academicSubjectId:'english'});
  second.requirements = [{...common, subjectId:'music'}, {...common, id:'local', teacherId:'other'}];
  save(2, second);
  first = open(1);
  first.teachers[0].assignmentMode = 'shared';
  save(1, first);

  second = open(2);
  const peerId = assigned(second).id;
  assert.notEqual(peerId, 'science');
  assert.equal(assigned(second).name, '생태 과학');
  assert.deepEqual(second.subjects.find(s => s.id === 'science'), local);
  assert.equal(second.requirements.find(r => r.teacherId === 'other').subjectId, 'science');
  const result = {ok:true, lessons:[{requirementId:'common', slot:0}, {requirementId:'local', slot:1}]};
  const lessons = I.resolveDay({plan:W.readPlan(2026), model:second, result, cls, date:'2026-09-07'}).lessons;
  assert.deepEqual(lessons.slice(0,2).map(row => [row.title, row.subjectId]), [['생태 과학','science'],['영어 회화','english']]);
  const count = second.subjects.length;
  assigned(second).name = '우리 고장 탐구';
  assigned(second).academicByGrade = {4:'social'};
  save(2, second);
  first = open(1);
  assert.equal(assigned(first).id, 'science');
  assert.equal(assigned(first).name, '우리 고장 탐구');
  assert.deepEqual(assigned(first).academicByGrade, {4:'social'});
  assigned(first).name = '우리 고장 조사';
  save(1, first);
  second = open(2);
  assert.equal(assigned(second).id, peerId);
  assert.equal(assigned(second).name, '우리 고장 조사');
  assert.equal(second.subjects.length, count);
  assert.deepEqual(second.subjects.find(s => s.id === 'science'), local);
});

test('equivalent independently created subject IDs are reused across term merges', () => {
  const annual = {id:'source', name:'생활 과학', academicSubjectId:'science'};
  const local = {...annual, id:'local'};
  const a = {subjects:[annual], teachers:[{id:'t', assignmentMode:'separate'}],
    requirements:[{id:'r', teacherId:'t', subjectId:'source'}]};
  const b = {...structuredClone(a), subjects:[local], requirements:[{...a.requirements[0], subjectId:'local'}]};
  const shared = {...a, teachers:[{id:'t', assignmentMode:'shared'}]};
  const peer = W.reconcileTermAssignments(a, shared, b);
  assert.deepEqual(peer.requirements, b.requirements);
  assert.equal(peer.subjects.length, 1);
  const edited = structuredClone(peer);
  edited.subjects[0].name = '생활 속 과학';
  const back = W.reconcileTermAssignments(peer, edited, shared);
  assert.deepEqual(back.requirements, a.requirements);
  assert.deepEqual(back.subjects, [{...annual, name:'생활 속 과학'}]);
});
