const test=require('node:test');
const assert=require('node:assert/strict');
const E=require('../dist/academic-engine.js');
const Grades=require('../dist/academic-grades.js');
const School=require('../dist/academic-school-report.js');
globalThis.AcademicCurriculum=require('../dist/curriculum.js');
const Session=require('../dist/academic-session.js');
require('../dist/integrated-schedule.js');
require('../dist/academic-periods.js');
require('../dist/academic-report.js');
const Impact=require('../dist/academic-impact.js');
const Exchange=require('../dist/academic-class-exchange.js');
const Review=require('../dist/academic-review.js');
const monday='2027-03-08';
const classes=[{id:'a',grade:3,name:'3학년 1반'},{id:'b',grade:3,name:'3학년 2반'}];
const teachers=[{id:'t',name:'영어 전담'}];
const event={id:'trip',scope:'class',target:'a',type:'replace',title:'체험학습',start:monday,
  fromPeriod:1,toPeriod:1,subjectId:'creative'};

function fixture(events=[],secondTerm=false) {
  const plan=Grades.prepare({...E.createYear(2027),schoolClasses:classes,teachers,events});
  const subject={id:'course',name:'영어',academicSubjectId:'english'};
  const model={classes,teachers,subjects:[subject],integration:true,requirements:[
    {id:'r',classId:'a',teacherId:'t',subjectId:'course'}]};
  const result={ok:true,lessons:[{requirementId:'r',slot:0}]};
  const session=Session.open(2027,{
    readPlan:()=>plan,loadTimetable:(_,term)=>term===1 || secondTerm ? {confirmed:{model,result}} : null
  },()=>null);
  return {E,year:plan.year,plan,school:School.summary(plan),getProjector:session.getProjector};
}

test('학년 교과 변경은 시작일부터 다음 적용일 직전까지만 전담과 교과 시수에 반영하고 원본을 보존한다',()=>{
  const view=fixture();
  const row=view.plan.grades[2];
  row.versions.push({from:'2027-03-19',week:E.makeWeek(3)});
  const original=JSON.stringify(view.plan);
  const week=E.makeWeek(3);
  week[0][0]={subjectId:'math'};
  const versions=[row.versions[0],{from:monday,week},row.versions[1]];
  const grades=view.plan.grades.map(g=>g===row ? {...g,versions} : g);
  const result=Impact.compare(view,{...view.plan,grades});
  assert.deepEqual(result.changes.map(c=>c.date),[monday,'2027-03-15']);
  assert.equal(result.totals.removed,2);
  assert.equal(result.changes[0].period,1);
  assert.equal(result.changes[0].className,'3학년 1반');
  assert.match(result.changes[0].before,/영어 전담/);
  assert.match(result.changes[0].after,/수학/);
  assert.match(result.changes[0].reason,/기본시간표 변경/);
  const diff=result.rows.find(row=>row.id==='a').deltas.join(' ');
  assert.match(diff,/영어 -2차시/);
  assert.match(diff,/수학 \+2차시/);
  assert.match(diff,/영어 전담 담당 -2차시/);
  assert.equal(JSON.stringify(view.plan),original);
});

test('개별 학급 행사 추가와 장소·교사 충돌은 같은 날짜에 영향받는 다른 학급도 표시한다',()=>{
  const view=fixture();
  const trip=Impact.compare(view,{...view.plan,events:[event]});
  assert.deepEqual(trip.rows.map(row=>row.id),['a']);
  assert.match(trip.changes[0].reason,/체험학습/);
  const occupied=Impact.compare(view,{...view.plan,events:[{...event,target:'b',teacherId:'t'}]});
  assert.equal(occupied.changes[0].classId,'a');
  assert.match(occupied.changes[0].reason,/겹칩니다/);
  assert.deepEqual(occupied.rows.map(row=>row.id),['a','b']);
});

test('안내만 바꾸면 전교 수업을 재계산하지 않고 대체 행사와 안내 간 전환은 계산한다',()=>{
  const note={...event,type:'note',start:'2027-03-01',end:'2028-02-29'};
  const view=fixture([note]);
  const noCalculation={...view,getProjector(){assert.fail('안내 일정에 학급별 계산이 호출되었습니다.');}};
  for (const events of [[],[{...note,title:'다른 안내'}],[note,{...note,id:'extra'}]]) {
    assert.deepEqual(Impact.compare(noCalculation,{...view.plan,events}).rows,[]);
  }
  assert.equal(Impact.compare(view,{...view.plan,events:[event]}).totals.removed,1);
  const old=fixture([event]);
  assert.equal(Impact.compare(old,{...old.plan,events:[note]}).totals.added,1);
});

test('행사 이동과 삭제 시 이전 날짜의 전담 복원과 새 날짜의 제외를 각각 기록한다',()=>{
  const view=fixture([event]);
  const moved=Impact.compare(view,{...view.plan,events:[{...event,start:'2027-03-15'}]});
  assert.deepEqual(moved.changes.map(c=>[c.date,c.type]),[[monday,'added'],['2027-03-15','removed']]);
  assert.deepEqual(moved.rows[0].deltas,[]);
  const removed=Impact.compare(view,{...view.plan,events:[]});
  assert.deepEqual(removed.totals,{added:1,removed:0,changed:0});
  assert.match(removed.changes[0].after,/영어 전담/);
});

test('학기 경계, 주간 예외, 휴업, 요일 변경에 따라 실제 수업이 바뀌는 교시만 집계한다',()=>{
  const view=fixture();
  const shifted=Impact.compare(view,{...view.plan,secondTerm:'2027-08-23'});
  assert.deepEqual(shifted.changes.map(c=>c.date),['2027-08-23']);
  assert.match(shifted.rows.find(r=>r.id==='a').deltas.join(' '),/1학기 영어 -1차시/);
  const gradeHours={base:{},weeks:{[monday]:{3:[0,null,null,null,null]}}};
  const shortened=Impact.compare(view,{...view.plan,gradeHours});
  assert.equal(shortened.totals.removed,1);
  assert.equal(shortened.rows.find(row=>row.id==='a').days,0);
  const closed=Impact.compare(view,{...view.plan,events:[{id:'holiday',type:'closed',scope:'school',start:monday}]});
  assert.equal(closed.totals.removed,1);
  assert.equal(closed.rows.find(row=>row.id==='a').days,-1);
  const projected=Impact.compare(view,{...view.plan,events:[{id:'swap',type:'weekday',scope:'class',target:'a',
    start:'2027-03-19',weekday:0}]});
  assert.deepEqual(projected.changes.map(c=>[c.date,c.type]),[['2027-03-19','added']]);
});

test('교시 교환은 선택한 학기와 반에 발생하는 실제 전담 변동을 반영한다',()=>{
  const view=fixture();
  assert.deepEqual(Impact.compare(view,view.plan).rows,[]);
  view.plan.grades[2].versions[0].week[1][1]={subjectId:'math'};
  view.school=School.summary(view.plan);
  const proposal=Exchange.propose(view.plan,classes[0],1,{first:{day:0,period:1},second:{day:1,period:2}});
  const result=Impact.compare(view,proposal.plan);
  assert.ok(result.totals.removed>0);
  assert.ok(result.changes.every(c=>c.classId==='a' && c.period===1 && c.date<view.plan.secondTerm));
});

test('전교 시수 점검은 미배정, 0차시 목표, 목표 미입력, 학기 차이와 학교자율시간 자동 목표를 구별한다',()=>{
  const ctx={
    cls:{id:'a',grade:3,name:'3학년 1반',term1Targets:{math:3,art:5}},
    allocation:{targets:{english:0,math:7,art:4,'autonomy-science':3},autonomyTerm1Targets:{'autonomy-science':2}},
    subjects:['math','english','science','art','autonomy-science'].map(id=>({id,name:id})),
    summary:{
      annual:{unassigned:1,subjects:{math:6,english:1,art:4,'autonomy-science':3}},
      terms:[{unassigned:1,subjects:{math:4,english:1,art:4,'autonomy-science':2}},
        {unassigned:0,subjects:{math:2,'autonomy-science':1}}]
    }
  };
  const annual=Review.inspect(ctx,0).issues;
  assert.deepEqual(annual.map(issue=>issue.kind),['unassigned','short','over','missing','invalid']);
  assert.match(annual.find(issue=>issue.kind==='over').text,/english.*1\/0/);
  const second=Review.inspect(ctx,2).issues;
  assert.ok(!second.some(issue=>issue.kind==='unassigned' || issue.text.includes('autonomy-science')));
  assert.match(second.find(issue=>issue.kind==='short').text,/math.*2\/4/);
  assert.equal(second.filter(issue=>issue.text.includes('art')).length,1);
});
