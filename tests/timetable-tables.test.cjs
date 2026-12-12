'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const academic = require('../dist/academic-engine.js');
require('../dist/engine.js');
require('../dist/integrated-schedule.js');
require('../dist/room-allocations.js');
const {build, available} = require('../dist/timetable-tables.js');
const output = require('../dist/timetable-output.js');
require('../dist/timetable-reports.js');
require('../dist/document-files.js');
require('../dist/timetable-exports.js');

const monday = '2026-03-09';
function setup(weekStart = '') {
  const model = {
    periods:6, spreadDays:true,
    classes:[{id:'a',grade:4,name:'4학년 1반'}, {id:'b',grade:3,name:'3학년 1반'}, {id:'c',grade:4,name:'4학년 2반'}],
    teachers:[{id:'kim',name:'김교사'}, {id:'lee',name:'이교사'}],
    subjects:[{id:'science',name:'과학',color:'blue'}, {id:'music',name:'음악',color:'mint'}],
    rooms:[{id:'lab',name:'과학실'}, {id:'studio',name:'음악실'}],
    requirements:[
      {id:'r1',classId:'a',teacherId:'kim',subjectId:'science',roomId:'lab',hours:1},
      {id:'r2',classId:'b',teacherId:'lee',subjectId:'music',roomId:'studio',hours:1},
      {id:'r3',classId:'c',teacherId:'lee',subjectId:'music',roomId:'studio',hours:1}
    ]
  };
  const lessons = model.requirements.map(({id,classId,teacherId,subjectId},i) =>
    ({requirementId:id,classId,teacherId,subjectId,slot:[1,1,17][i]}));
  return {model,result:{ok:true,lessons},year:2026,term:1,plan:academic.createYear(2026),
    weekStart,schoolName:'봄초',status:'편성 초안'};
}
const byId = tables => Object.fromEntries(tables.map(table => [table.id,table]));
const cell = (table, day, period) => table.rows[period - 1].cells[day];
const subjects = (table, day, period) => cell(table,day,period).map(entry => entry.subject);

function mondayAndFriday() {
  const ctx = setup(monday);
  ctx.model.requirements.pop();
  ctx.result.lessons.pop();
  ctx.model.requirements[1].classId = 'a';
  Object.assign(ctx.result.lessons[1],{classId:'a',slot:33});
  return ctx;
}

test('같은 교육과정 영어에 연결한 두 과목을 기본표·날짜표와 변경 내역에서 따로 필터링한다', () => {
  const ctx = mondayAndFriday();
  Object.assign(ctx.model.subjects[0],{name:'영어 회화',academicSubjectId:'english'});
  Object.assign(ctx.model.subjects[1],{name:'영어 독해',academicSubjectId:'english'});
  for (const weekStart of ['',monday]) {
    const table = byId(build({...ctx,weekStart},undefined,'science'))['all/all'];
    assert.equal(table.count,1);
    assert.deepEqual(subjects(table,0,2),['영어 회화']);
    assert.deepEqual(subjects(table,4,2),[]);
  }
  const projector = IntegratedSchedule.createProjector(ctx);
  const credit = [monday,'2026-03-13'].map(date => projector.resolveDay(ctx.model.classes[0],date).lessons[1].subjectId);
  assert.deepEqual(credit,['english','english']);
  ctx.plan.events.push({id:'trip',type:'replace',scope:'class',target:'a',start:'2026-03-13',
    title:'체험',subjectId:'creative',fromPeriod:2,toPeriod:2});
  assert.deepEqual(byId(build(ctx,undefined,'science'))['all/all'].impacts,[]);
  assert.equal(byId(build(ctx,undefined,'music'))['all/all'].impacts.length,1);
  ctx.model.visits = [{id:'v',title:'영어 캠프',academicSubjectId:'english',classId:'a',teacherId:'kim',
    start:'2026-03-10',end:'2026-03-10',slot:8}];
  assert.deepEqual(subjects(byId(build(ctx,undefined,'science'))['all/all'],1,1),['영어 캠프']);
});

test('요일 교체로 수업이 사라진 교사도 원래 수업의 제외 사유와 함께 기본 배부 대상에 남는다', () => {
  const ctx = mondayAndFriday();
  ctx.plan.events.push({id:'swap',type:'weekday',weekday:0,start:'2026-03-13',scope:'class',target:'a',title:'요일 교체'});
  const schedules = TimetableExports.documents(ctx,'schedules').filter(output.hasContent);
  const rows = byId(schedules);
  assert.equal(rows['teachers/lee'].count,0);
  assert.equal(rows['teachers/kim'].count,2);
  assert.deepEqual(subjects(rows['classes/a'],4,2),['과학']);
  for (const id of ['teachers/lee','rooms/studio']) {
    const [report] = output.individual([rows[id]]);
    assert.equal(report.tables[1].rows.length,1);
    assert.match(report.tables[1].rows[0][0],/2026-03-13.*음악.*이교사.*월요일.*수업 제외/);
  }
  for (const id of ['teachers/kim','rooms/lab']) {
    assert.equal(rows[id].impacts.length,1);
    assert.match(rows[id].impacts[0],/2026-03-13.*과학.*김교사.*월요일.*수업 추가/);
  }
  for (const id of ['all/all','grades/4','classes/a']) assert.equal(rows[id].impacts.length,2);
  assert.equal(TimetableExports.documents(ctx,'changes')[0].rows.length,2);
  assert.deepEqual(TimetableExports.documents(ctx,'conflicts'),[]);
  assert.equal(byId(build(ctx,undefined,'science'))['classes/a'].impacts.length,1);
  ctx.plan.secondTerm = '2026-03-14';
  const [classes] = TimetableReports.semester(ctx);
  assert.equal(classes.rows[0][3],1);
});

test('학기 경계에서는 등록 ID가 충돌해도 연결 원본과 과목명이 맞는 수업만 따라간다', () => {
  const ctx = mondayAndFriday();
  ctx.plan.secondTerm = '2026-03-11';
  const {model,result} = mondayAndFriday();
  ctx.other = {model,result};
  model.subjects[0].name = '과학 실험';
  model.subjects[1] = {...ctx.model.subjects[0],id:'science-2',assignmentSubjectId:'science'};
  model.requirements[1].subjectId = result.lessons[1].subjectId = 'science-2';
  assert.equal(byId(build(ctx,undefined,'science'))['all/all'].count,2);
  model.requirements[1].subjectId = result.lessons[1].subjectId = 'science';
  assert.equal(byId(build(ctx,undefined,'science'))['all/all'].count,1);
});

test('요일을 바꿔도 똑같은 수업과 적용되지 않은 수업은 중복 표시하지 않는다', () => {
  const ctx = mondayAndFriday();
  ctx.plan.events.push({id:'swap',type:'weekday',weekday:0,start:'2026-03-13',scope:'class',target:'a',title:'요일 교체'});
  ctx.model.requirements[1] = {...ctx.model.requirements[0],id:'r2'};
  ctx.result.lessons[1] = {...ctx.result.lessons[0],requirementId:'r2',slot:33};
  assert.deepEqual(TimetableExports.documents(ctx,'changes'),[]);
  assert.equal(byId(build(ctx))['teachers/kim'].count,2);
  ctx.model.teachers[0].blocked = [33];
  assert.deepEqual(TimetableExports.documents(ctx,'changes'),[]);
  assert.equal(TimetableExports.documents(ctx,'conflicts')[0].rows.length,1);
});

test('기본 주간표의 동시 수업은 전체에 한 번씩, 각 학년·교사·학급·특별실에 해당 수업만 배정한다', () => {
  const ctx = setup();
  const tables = build(ctx), rows = byId(tables);
  assert.equal(Object.keys(rows).length,tables.length);
  assert.deepEqual(tables.filter(t => t.group === 'grades').map(t => t.id), ['grades/3','grades/4']);
  assert.deepEqual(subjects(rows['all/all'],0,2),['과학','음악']);
  assert.equal(rows['all/all'].count,3);
  assert.equal(rows['grades/4'].count,2);
  assert.equal(rows['teachers/lee'].count,2);
  for (const id of ['grades/4','teachers/kim','classes/a','rooms/lab']) {
    assert.deepEqual(subjects(rows[id],0,2),['과학']);
    assert.equal(cell(rows[id],0,2)[0].location,'과학실');
  }
  for (const id of ['grades/3','teachers/lee','classes/b','rooms/studio'])
    assert.deepEqual(subjects(rows[id],0,2),['음악']);
  assert.deepEqual(subjects(rows['classes/c'],0,2),[]);
  assert.deepEqual(subjects(rows['classes/c'],2,2),['음악']);
  assert.match(rows['grades/4'].context,/봄초.*2026학년도.*1학기.*편성 초안.*기본 주간표/);
});

test('학년만 선택해도 수업이 남으며 과목 필터와 장소 숨김은 기본표와 날짜별 표에 똑같이 적용된다', () => {
  const scope = {all:false,grades:true,teachers:[],classes:[],rooms:[]};
  for (const week of ['',monday]) {
    const ctx = {...setup(week),showLocations:false};
    const tables = build(ctx,scope,'science');
    assert.deepEqual(tables.map(t => [t.id,t.count]),[['grades/3',0],['grades/4',1]]);
    const [lesson] = cell(tables[1],0,2);
    assert.equal(lesson.subject,'과학');
    assert.equal(lesson.location,'');
    assert.match(tables[1].subtitle,/과학/);
  }
});

test('특별실 고정 사용과 학년 공동 배정은 전담 시수에서 빼고 사용 불가 표시는 해당 실에만 싣는다', () => {
  const ctx = setup();
  Object.assign(ctx.model.rooms[0],{
    blocked:[24],bookings:[{id:'booking',label:'탐구',slot:8,classId:'c'}],
    allocations:[{id:'request',slot:16,grade:4},{id:'class',slot:32,classId:'b'}]
  });
  const rows = byId(build(ctx));
  for (const id of ['all/all','grades/4','classes/c','rooms/lab'])
    assert.equal(cell(rows[id],1,1)[0].kind,'booking');
  for (const id of ['all/all','grades/4','rooms/lab'])
    assert.equal(cell(rows[id],2,1)[0].className,'4학년 공동 사용');
  for (const id of ['all/all','grades/3','classes/b','rooms/lab'])
    assert.equal(cell(rows[id],4,1)[0].kind,'allocation');
  assert.deepEqual(subjects(rows['rooms/lab'],3,1),['사용 불가']);
  assert.deepEqual(subjects(rows['all/all'],3,1),[]);
  assert.equal(rows['classes/c'].allocationCount,0);
  assert.equal(rows['grades/4'].bookingCount,1);
  assert.equal(rows['rooms/lab'].allocationCount,2);
  assert.equal(rows['all/all'].count,3);
});

test('한 반의 행사 대체는 해당 수업과 연결된 표에만 변경 내역으로 남고 다른 반 수업은 유지된다', () => {
  const ctx = setup(monday);
  ctx.plan.events.push({id:'trip',type:'replace',scope:'class',target:'a',start:monday,
    title:'생태 체험',subjectId:'creative',fromPeriod:2,toPeriod:2});
  const rows = byId(build(ctx));
  const affected = ['all/all','grades/4','teachers/kim','classes/a','rooms/lab'];
  assert.deepEqual(Object.keys(rows).filter(id => rows[id].impacts.length),affected);
  for (const id of affected) {
    assert.equal(rows[id].impacts.length,1);
    assert.match(rows[id].impacts[0],/2026-03-09.*4학년 1반.*2교시.*과학.*김교사.*생태 체험/);
    assert.deepEqual(rows[id].conflicts,[]);
  }
  assert.equal(rows['teachers/kim'].count,0);
  assert.deepEqual(subjects(rows['all/all'],0,2),['음악']);
  assert.equal(rows['grades/4'].count,1);
  assert.equal(byId(build(ctx,undefined,'music'))['all/all'].impacts.length,0);
});

test('날짜별 순환 수업과 겹친 특별실 배정은 관련 학년·반·특별실의 보류 내역으로만 넘긴다', () => {
  const ctx = setup(monday);
  ctx.model.rooms[0].allocations = [{id:'request',slot:8,classId:'b'}];
  ctx.model.rotations = [{id:'tour',subjectId:'science'}];
  ctx.model.visits = [{id:'visit',rotationId:'tour',title:'생명 관찰',role:'강사',classId:'c',
    teacherId:'kim',roomId:'lab',start:'2026-03-10',end:'2026-03-10',slot:8}];
  const rows = byId(build(ctx));
  const affected = Object.keys(rows).filter(id => rows[id].conflicts.length);
  assert.deepEqual(affected,['all/all','grades/3','classes/b','rooms/lab']);
  for (const id of affected) {
    assert.equal(rows[id].allocationCount,0);
    assert.deepEqual(rows[id].impacts,rows[id].conflicts);
    assert.match(rows[id].impacts[0],/배정 보류.*과학실.*3학년 1반/);
  }
  for (const id of ['all/all','grades/4','classes/c','teachers/kim','rooms/lab']) {
    assert.deepEqual(subjects(rows[id],1,1),['생명 관찰']);
    assert.equal(cell(rows[id],1,1)[0].rotation,true);
    assert.equal(rows[id].visitCount,1);
  }
  ctx.weekStart = '2026-03-16';
  const next = byId(build(ctx))['rooms/lab'];
  assert.equal(next.allocationCount,1);
  assert.equal(next.visitCount,0);
  assert.deepEqual(next.conflicts,[]);
});

test('일요일 등교 및 9·10교시 행사의 담당 교사와 특별실을 날짜별 시간표에 표시한다', () => {
  const ctx = setup(monday);
  const date = {scope:'class',target:'a',start:'2026-03-15'};
  ctx.plan.events = [
    {...date,id:'open',type:'open',title:'등교'},
    {...date,id:'length',type:'length',periods:10,title:'연장'},
    {...date,id:'show',type:'replace',title:'발표회',subjectId:'music',fromPeriod:9,toPeriod:10,
      teacherId:'lee',roomId:'studio'}
  ];
  const rows = byId(build(ctx));
  for (const id of ['all/all','grades/4','teachers/lee','classes/a','rooms/studio']) {
    assert.equal(rows[id].days[6],'일요일 03/15');
    assert.equal(rows[id].rows.length,10);
    assert.deepEqual(subjects(rows[id],6,9),['발표회']);
    assert.deepEqual(subjects(rows[id],6,10),['발표회']);
    assert.match(rows[id].subtitle,/2026-03-15/);
  }
  assert.deepEqual(subjects(rows['grades/3'],6,10),[]);
});

test('학기 경계를 지난 날짜에만 반대 학기 적용본을 쓰며 미적용이면 정규 배정을 비운다', () => {
  const ctx = setup(monday);
  ctx.plan.secondTerm = '2026-03-11';
  const {model,result} = setup();
  model.rooms[0].name = '이전 과학실';
  const changes = {teacherId:'kim',subjectId:'science',roomId:'lab'};
  Object.assign(model.requirements[2],changes);
  Object.assign(result.lessons[2],changes);
  ctx.other = {model,result};
  const original = structuredClone(ctx);
  const rows = byId(build(ctx));
  assert.deepEqual(subjects(rows['classes/b'],0,2),['음악']);
  assert.deepEqual(subjects(rows['classes/c'],2,2),['과학']);
  assert.equal(cell(rows['teachers/kim'],2,2)[0].location,'과학실');
  assert.deepEqual(subjects(rows['rooms/studio'],2,2),[]);
  assert.deepEqual(ctx,original);
  ctx.other = null;
  assert.deepEqual(subjects(byId(build(ctx))['all/all'],2,2),[]);
});

test('학교 미연결 상태에서 날짜별 기간 수업만 편성해도 관련 표에 출력하고 미편성 상태를 표시한다', () => {
  const ctx = {...setup(monday),plan:null,schoolName:'',result:{ok:false}};
  ctx.model.visits = [{id:'v',title:'악기 체험',role:'강사',classId:'c',teacherId:'lee',roomId:'studio',
    start:'2026-03-10',end:'2026-03-10',slot:8}];
  assert.equal(available(ctx),true);
  const rows = byId(build(ctx));
  for (const id of ['all/all','grades/4','teachers/lee','classes/c','rooms/studio']) {
    assert.equal(rows[id].visitCount,1);
    assert.equal(rows[id].count,1);
    assert.match(rows[id].subtitle,/학교 미연결.*기본 주간표 미편성/);
    assert.equal(cell(rows[id],1,1)[0].visitId,'v');
  }
  assert.equal(rows['classes/a'].count,0);
  assert.equal(available({...ctx,weekStart:''}),false);
  assert.equal(available({...ctx,result:{ok:false,conflict:{saved:true}}}),false);
});
