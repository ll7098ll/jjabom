const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../dist/academic-engine.js');
const grades = require('../dist/academic-grades.js');
const integrated = require('../dist/integrated-schedule.js');
const school = require('../dist/academic-school-report.js');
const report = require('../dist/academic-class-report.js');
require('../dist/academic-report.js');

const date = '2027-03-08';
const classes = [{id:'a',name:'3학년 1반',grade:3},{id:'b',name:'3학년 2반',grade:3}];
const event = {id:'trip',title:'1반 체험학습',scope:'class',target:'a',type:'replace',start:date,end:date,
  fromPeriod:1,toPeriod:1,subjectId:'creative'};

test('학교 학급에 연결한 종전 반별 시간표와 일정을 보존하고 학년 공통표에 합산하지 않는다',()=>{
  const raw = E.createYear(2027);
  raw.schoolClasses=classes;
  raw.classes=classes.map(cls=>({...cls,versions:[{from:'2027-03-01',week:[[{subjectId:cls.id==='a'?'math':'korean'}],[],[],[],[]]}]}));
  raw.events=[event,{...event,id:'old',target:'unlinked'}];
  const plan=grades.prepare(raw);
  assert.deepEqual(plan.events,[event]);
  assert.deepEqual(grades.prepare(plan),plan);
  assert.equal(plan.classPlans.b.versions[0].week[0][0].subjectId,'korean');
  assert.equal(E.resolveDay(plan,'a',date).lessons[0].subjectId,'creative');
  assert.equal(E.resolveDay(plan,'b',date).lessons[0].subjectId,'korean');
  assert.equal(E.resolveDay(plan,'grade-3',date).lessons[0].subjectId,null);
  assert.equal(E.validateEvent(plan,{...event,id:'other',target:'b'}),null);
  assert.match(E.validateEvent(plan,{...event,id:'conflict'}),/3학년 1반.*겹칩니다/);
  const calendar=school.build({plan,school:school.summary(plan)});
  assert.ok(calendar.tables.find(table=>table.title==='일정 목록').rows.some(row=>row[3]===classes[0].name));
  assert.equal(raw.events.length,2);
});

test('학급별 출력과 날짜 추적은 학교 행사에 대체된 전담을 한 번만 계산한다',()=>{
  const plan=grades.prepare({...E.createYear(2027),schoolClasses:classes,events:[event]});
  plan.secondTerm='2027-08-23';
  plan.teachers=[{id:'teacher',name:'영어 전담'}];
  const room={id:'room',name:'영어실'};
  const model={classes,teachers:plan.teachers,rooms:[room],subjects:[{id:'en',name:'영어'}],visits:[]};
  const result={ok:true,lessons:classes.map((cls,i)=>({classId:cls.id,subjectId:'en',teacherId:'teacher',roomId:'room',slot:i}))};
  const projector=integrated.createProjector({plan,classes,timetableForTerm:term=>term===1?{model,result}:null});
  const view={year:2027,plan,getProjector:()=>projector,rooms:[room]};
  const detail=(_,grade)=>({year:view.year,plan,subjects:[{id:'english',name:'영어'},{id:'creative',name:'창체'}],
    allocation:{targets:{english:60}},cls:grade});
  const overview=report.overview(view);
  const a=overview.rows[0],b=overview.rows[1];
  assert.equal(a[0],classes[0].name);
  assert.equal(a[2],b[2]);
  assert.equal(a[3]+1,b[3]);
  assert.equal(a[6],0);
  const totals=report.resourceTable(view).rows;
  assert.deepEqual(totals.map(row=>[row[1],row[4]]),[['영어 전담',a[3]+b[3]],['영어실',a[3]+b[3]]]);
  const exports=report.tables(view,detail,classes[0]);
  assert.deepEqual(exports[0].rows.find(row=>row[0]==='영어').slice(1,4),[a[3],0,a[3]]);
  assert.ok(exports.at(-1).rows.some(row=>row[0]===date && row[1]===1 && row[4].includes('1반 체험학습')));
  const trace=AcademicReport.trace({summary:projector.summarize(classes[0])},'english');
  assert.ok(trace.some(row=>row.date===date && row.before.subjectId==='english' && row.after.subjectId==='creative'));
});
