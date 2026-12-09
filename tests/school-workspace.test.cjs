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
