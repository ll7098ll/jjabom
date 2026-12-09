const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../dist/academic-engine.js');
const I = require('../dist/integrated-schedule.js');

const monday = '2026-03-09';
const friday = '2026-03-13';
const first = {id: '4a', name: '4학년 1반', grade: 4};
const second = {id: '4b', name: '4학년 2반', grade: 4};
const week = () => Array.from({length: 5}, () => [{subjectId:'math'}, {subjectId:'english'}, null]);

function setup() {
  const plan = {...E.createYear(2026), schoolClasses: [first,second],
    grades:[{id:'grade-4', grade:4, versions:[{from:'2026-03-01', week:week()}]}]};
  const model = {classes:[first,second], teachers:[{id:'teacher'},{id:'guest'}], rooms:[{id:'lab', name:'영어실'}],
    subjects:[{id:'english-course',name:'어학 활동',academicSubjectId:'english'}],
    requirements:[{id:'r1',classId:first.id,subjectId:'english-course',teacherId:'teacher',roomId:'lab'},
      {id:'r2',classId:second.id,subjectId:'english-course',teacherId:'teacher',roomId:'lab'}]};
  const result = {ok:true, lessons:[{requirementId:'r1',slot:1}, {requirementId:'r2',slot:2}]};
  return {plan,model,result,cls:first,date:monday};
}
const event = (id,type,scope,target,start=monday) => ({id,title:id,type,scope,target,start});
const guest = (fields={}) => ({id:'v',title:'다문화 놀이',teacherId:'guest',role:'강사',roomId:'lab',
  classId:first.id,slot:1,start:monday,end:monday,...fields});

test('one student cell shares academic and teacher/room hours, grade targets stay independent', () => {
  const ctx=setup();
  const projector=I.createProjector(ctx);
  const day=projector.resolveDay(first,monday);
  assert.deepEqual(day.lessons.map(l=>[l.kind,l.subjectId]),[['academic','math'],['weekly','english'],['academic',null]]);
  assert.equal(day.lessons[1].teacherId,'teacher');
  assert.equal(day.lessons[1].roomId,'lab');
  assert.equal(projector.resolveDay(second,monday).lessons[2].kind,'weekly');
  const report=projector.summarize(first);
  assert.equal(report.annual.periods,report.annual.unassigned+Object.values(report.annual.subjects).reduce((a,b)=>a+b,0));
  assert.equal(report.annual.teachers.teacher,report.annual.rooms.lab);
  assert.equal(report.annual.teachers.teacher,report.annual.specialistPeriods);
  assert.equal(report.annual.subjects.english,report.annual.schoolDays);
  assert.equal(report.annual.periods,report.terms[0].periods+report.terms[1].periods);
});

test('class and grade events override attendance, teaching day, length and subject independently', () => {
  const ctx=setup();
  ctx.plan.events=[{...event('체험','replace','class',first.id),fromPeriod:2,toPeriod:2,subjectId:'creative'},
    {...event('단축','length','grade',4,friday),periods:1},event('휴업','closed','school',null,'2026-03-16')];
  const p=I.createProjector(ctx);
  const field=p.resolveDay(first,monday);
  assert.equal(field.open,true);
  assert.equal(field.lessons[1].kind,'event');
  assert.equal(field.lessons[1].subjectId,'creative');
  assert.equal(field.impacts[0].code,'event');
  assert.equal(p.resolveDay(second,monday).lessons[2].kind,'weekly');
  assert.equal(p.resolveDay(first,'2026-03-16').impacts[0].code,'closed');
  assert.equal(p.resolveDay(first,'2026-03-14').impacts.length,0);
  ctx.plan.events.push({...event('요일','weekday','school',null,friday),weekday:0});
  const short=I.resolveDay({...ctx,date:friday});
  assert.equal(short.lessons.length,1);
  assert.equal(short.impacts[0].code,'shortened');
});

test('a visit or rotation happens on its civil date, and overwrites one weekly period only', () => {
  const ctx=setup();
  ctx.plan.events.push({...event('요일','weekday','school',null,friday),weekday:0});
  ctx.model.rotations=[{id:'rot',subjectId:'english-course'}];
  ctx.model.visits=[guest({rotationId:'rot',start:friday,end:friday,slot:33})];
  const p=I.createProjector(ctx);
  assert.equal(p.resolveDay(first,monday).lessons[1].kind,'weekly');
  const day=p.resolveDay(first,friday);
  assert.equal(day.lessons[1].kind,'rotation');
  assert.equal(day.lessons[1].title,'다문화 놀이');
  assert.equal(day.lessons[1].teacherId,'guest');
  assert.equal(day.lessons[1].subjectId,'english');
  assert.equal(day.impacts[0].lesson.requirementId,'r1');
  assert.equal(p.resolveDay(first,'2026-03-20').lessons[1].kind,'academic');
});

test('room or teacher occupied on the real weekday blocks a swapped assignment', () => {
  const ctx=setup();
  ctx.plan.events.push({...event('요일','weekday','class',first.id,friday),weekday:0});
  ctx.model.rooms[0].bookings=[{slot:33,label:'교직원 회의'}];
  const day=I.resolveDay({...ctx,date:friday});
  assert.equal(day.lessons[1].kind,'academic');
  assert.equal(day.impacts[0].code,'resource');
  assert.match(day.impacts[0].reason,/교직원 회의/);
  // A visit by another class also competes for this room on Friday.
  ctx.model.rooms[0].bookings=[];
  ctx.model.visits=[guest({classId:second.id,slot:33,start:friday,end:friday})];
  const p=I.createProjector(ctx);
  assert.equal(p.resolveDay(first,friday).impacts[0].code,'resource');
  assert.equal(p.resolveDay(second,friday).lessons[1].kind,'visit');
});

test('grade mapping, custom subjects and unattributed visits keep traceable totals', () => {
  const ctx=setup();
  ctx.model.subjects[0].academicByGrade={4:'art'};
  ctx.model.subjects.push({id:'custom',name:'도예'});
  ctx.model.requirements[1].subjectId='custom';
  const p=I.createProjector(ctx);
  assert.equal(p.resolveDay(first,monday).lessons[1].subjectId,'art');
  assert.equal(p.resolveDay(second,monday).lessons[2].subjectName,'도예');
  assert.equal(p.resolveDay(second,monday).lessons[2].subjectId,'custom:custom');
  ctx.model.visits=[guest()];
  const day=I.resolveDay(ctx);
  assert.equal(day.lessons[1].subjectId,null);
  assert.equal(day.lessons[1].kind,'visit');
  const summary=I.summarize(ctx);
  assert.equal(summary.annual.teachers.guest,1);
  assert.equal(summary.annual.rooms.lab,summary.annual.teachers.teacher+1);
});

test('explicitly linked event and visit share attendance and resource hours', () => {
  const ctx=setup();
  ctx.plan.events=[{...event('방문 공연','replace','class',first.id),fromPeriod:2,toPeriod:2,visitId:'v',subjectId:'music'}];
  ctx.model.visits=[guest()];
  const day=I.resolveDay(ctx);
  assert.equal(day.lessons[1].kind,'event');
  assert.equal(day.lessons[1].teacherId,'guest');
  assert.equal(day.lessons[1].subjectId,'music');
  assert.equal(day.impacts.length,1);
  assert.equal(day.impacts[0].lesson.kind,'weekly');
});

test('an academic class override, weekend opening, and ninth/tenth periods survive projection', () => {
  const ctx=setup(), sat='2026-03-14';
  const local=week();
  local[0][0]={subjectId:'pe'};
  ctx.plan.classPlans={[first.id]:{versions:[{from:'2026-03-01',week:local}]}};
  ctx.plan.events=[event('토요수업','open','class',first.id,sat),
    {...event('연장','length','class',first.id,sat),periods:10},
    {...event('악기','replace','class',first.id,sat),fromPeriod:9,toPeriod:10,subjectId:'music'}];
  const p=I.createProjector(ctx), day=p.resolveDay(first,sat);
  assert.equal(day.lessons[0].subjectId,'pe');
  assert.equal(day.lessons.length,10);
  assert.equal(day.lessons[9].subjectId,'music');
  assert.equal(p.resolveDay(second,sat).open,false);
  assert.equal(p.resolveDay(first,'2026-02-28').outsideYear,true);
});

test('semester switch takes effect on the boundary and missing confirmation keeps the academic template', () => {
  const ctx=setup();
  ctx.plan.secondTerm='2026-03-16';
  const secondTermModel={...ctx.model,requirements:ctx.model.requirements.map(r=>({...r,teacherId:'guest'}))};
  const p=I.createProjector({...ctx,timetableForTerm:term=>term===1 ? ctx : {model:secondTermModel,result:ctx.result}});
  assert.equal(p.resolveDay(first,monday).lessons[1].teacherId,'teacher');
  assert.equal(p.resolveDay(first,'2026-03-16').lessons[1].teacherId,'guest');
  assert.equal(I.resolveDay({...ctx,timetableForTerm:()=>null}).lessons[1].kind,'academic');
});

test('an explicitly empty or unavailable grade subject and a visit title never create curriculum credit', () => {
  const ctx=setup();
  ctx.model.subjects[0]={id:'english-course',name:'영어',academicSubjectId:''};
  assert.equal(I.resolveDay(ctx).lessons[1].subjectId,null);
  assert.equal(I.resolveDay(ctx).lessons[1].title,'영어');
  ctx.model.subjects[0].academicByGrade={4:'healthy'};
  assert.equal(I.resolveDay(ctx).lessons[1].subjectId,null);
  ctx.model.visits=[guest({title:'영어'})];
  assert.equal(I.resolveDay(ctx).lessons[1].subjectId,null);
  ctx.model.visits[0].academicSubjectId='english';
  assert.equal(I.resolveDay(ctx).lessons[1].subjectId,'english');
});

test('class-specific closures free the room booked by that class and zero-period days award no hours', () => {
  const ctx=setup();
  ctx.model.rooms[0].bookings=[{slot:1,classId:second.id,label:'모둠 활동'}];
  assert.equal(I.resolveDay(ctx).lessons[1].kind,'academic');
  ctx.plan.events.push(event('두번째 반 휴업','closed','class',second.id));
  assert.equal(I.resolveDay(ctx).lessons[1].kind,'weekly');
  ctx.plan.gradeHours={base:{4:[0,0,0,0,0]}};
  const p=I.createProjector(ctx);
  assert.equal(p.resolveDay(first,monday).open,true);
  assert.equal(p.resolveDay(first,monday).impacts[0].code,'shortened');
  const total=p.summarize(first).annual;
  assert.ok(total.schoolDays>0);
  assert.equal(total.periods,0);
  assert.equal(total.specialistPeriods,0);
  assert.deepEqual(Object.keys(total.subjects),[]);
});

test('blocked teacher cannot return through a grade-template fallback and an absent linked visit is not counted', () => {
  const ctx=setup();
  ctx.plan.grades[0].versions[0].week[0][1]={subjectId:'english',teacherId:'teacher'};
  ctx.model.teachers[0].blocked=[1];
  const day=I.resolveDay(ctx);
  assert.equal(day.lessons[1].subjectId,'english');
  assert.equal(day.lessons[1].teacherId,null);
  ctx.plan.events.push({...event('강사 공연','replace','class',first.id),fromPeriod:2,toPeriod:2,subjectId:'art',visitId:'missing'});
  assert.equal(I.resolveDay(ctx).lessons[1].visitId,null);
});

test('날짜별 강당 정원에 정규·순환 수업과 학급 고정 사용을 함께 반영한다', () => {
  const ctx = setup(), third = {id:'4c', name:'4학년 3반', grade:4};
  ctx.model.classes.push(third);
  ctx.model.rooms[0] = {id:'lab', name:'다목적 강당', capacity:2};
  ctx.result.lessons = [{requirementId:'r1', slot:1}];
  ctx.model.visits = [guest({classId:second.id, rotationId:'tour'})];
  const lesson = p => p.resolveDay(first, monday).lessons[1];
  let p = I.createProjector(ctx);
  assert.equal(lesson(p).kind, 'weekly');
  assert.equal(p.resolveDay(second, monday).lessons[1].kind, 'rotation');
  ctx.model.rooms[0].bookings = [{slot:1, classId:third.id, label:'3반 체육'}];
  p = I.createProjector(ctx);
  assert.equal(lesson(p).kind, 'academic');
  assert.match(p.resolveDay(first, monday).impacts[0].reason, /강당.*3반 체육.*겹칩니다/);
  assert.equal(p.resolveDay(second, monday).lessons[1].kind, 'rotation');
  delete ctx.model.rooms[0].bookings[0].classId;
  assert.equal(I.createProjector(ctx).resolveDay(second, monday).lessons[1].kind, 'academic');
});

test('강당을 공유해도 담당자는 같은 교시에 한 반만 맡고 행사와 연계된 방문은 한 자리만 쓴다', () => {
  const ctx = setup();
  ctx.model.rooms[0] = {id:'lab', name:'체육관', kind:'auditorium', capacity:2};
  ctx.model.requirements[1].teacherId = 'guest';
  ctx.result.lessons[1].slot = 1;
  ctx.plan.events = [{...event('영어 놀이', 'replace', 'class', first.id), fromPeriod:2, toPeriod:2,
    visitId:'v', roomId:'lab', teacherId:'teacher', subjectId:'english'}];
  ctx.model.visits = [guest({teacherId:'teacher'})];
  let p = I.createProjector(ctx);
  assert.equal(p.resolveDay(first, monday).lessons[1].visitId, 'v');
  assert.equal(p.resolveDay(second, monday).lessons[1].kind, 'weekly');
  ctx.model.requirements[1].teacherId = 'teacher';
  p = I.createProjector(ctx);
  assert.equal(p.resolveDay(second, monday).lessons[1].kind, 'academic');
  assert.match(p.resolveDay(second, monday).impacts[0].reason, /4학년 1반.*겹칩니다/);
});

test('적용 전에 학사 요일 변경과 기존 학급 담당 수업에 생긴 배정 충돌을 날짜별로 찾는다', () => {
  const ctx = setup();
  ctx.model.visits = [guest({classId:second.id, start:friday, end:friday, slot:33})];
  ctx.plan.events = [{...event('요일 변경', 'weekday', 'class', first.id, friday), weekday:0}];
  let p = I.createProjector(ctx);
  assert.equal(p.firstSpecialistConflict(monday, '2026-03-12'), null);
  const clash = p.firstSpecialistConflict(monday, friday);
  assert.equal(clash.date, friday);
  assert.equal(clash.period, 2);
  assert.match(clash.reason, /영어실.*4학년 2반.*겹칩니다/);
  ctx.model.visits = [guest()];
  ctx.plan.grades[0].versions[0].week[0][1].teacherId = 'teacher';
  ctx.result.lessons = [];
  p = I.createProjector(ctx);
  assert.equal(p.resolveDay(first, monday).lessons[1].teacherId, 'teacher');
  assert.match(p.firstSpecialistConflict(monday, friday).reason, /다문화 놀이.*학급 기본 수업.*겹칩니다/);
});
