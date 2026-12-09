const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../dist/academic-engine.js');
const {prepare} = require('../dist/academic-grades.js');
const S = require('../dist/academic-school-report.js');
const Layout = require('../dist/academic-office-layout.js');
globalThis.AcademicCurriculum = require('../dist/curriculum.js');
require('../dist/academic-periods.js');
require('../dist/academic-report.js');
require('../dist/academic-export-tables.js');
require('../dist/academic-office-calendar.js');
require('../dist/academic-plan-forms.js');

test('교육계획서 서식은 최종 배정 과목과 연결한 시수만 분류한다', () => {
  const plan = prepare(E.createYear(2027));
  const row = plan.grades[2];
  row.versions[0].week[1][0] = {subjectId:'creative'};
  row.versions[0].week[1][1] = {subjectId:'korean'};
  plan.events = [{id:'trip',type:'note',scope:'grade',target:3,title:'체험학습',start:'2027-03-02'},
    {id:'closed',type:'closed',scope:'school',title:'재량휴업',start:'2027-03-09'}];
  const first = {grade:3,date:'2027-03-02',period:1};
  plan.documentDetails = {
    creative:[{...first,area:'자율·자치활동',activity:'자치회의'},
      {...first,date:'2027-03-09',area:'동아리 활동',activity:'휴업일 활동'}],
    cross:[{...first,topic:'인성교육'},{...first,period:2,topic:'인성교육'},{...first,date:'2027-03-09',topic:'안전교육'}],
    events:[{event:'trip',place:'학교 숲',content:'생태 관찰'}],
    autonomy:[{item:'3/local',purpose:'지역 이해',content:'마을 지도 만들기'}],
    bell:[{label:'급식',scope:0,start:'12:00',end:'12:50'},{label:'급식',scope:3,start:'12:30',end:'13:20'}]
  };
  const view = {plan,year:plan.year,schoolName:'예시초등학교',E,school:S.summary(plan)};
  const F = AcademicPlanForms;
  const [firstTerm,secondTerm] = F.weekly(view,3);
  const firstWeek = firstTerm.rows[0];
  assert.equal(firstWeek[firstTerm.headers.indexOf('자율·자치활동')],1);
  assert.equal(firstWeek[firstTerm.headers.indexOf('국어')],1);
  assert.match(firstWeek.at(-1),/체험학습/);
  assert.equal(firstTerm.rows.at(-1).at(-2)+secondTerm.rows.at(-2).at(-2),secondTerm.rows.at(-1).at(-2));
  assert.equal(secondTerm.rows.at(-1).at(-2),view.school.byGradeId.get(row.id).annual.periods);
  const cross = F.cross(view);
  assert.deepEqual(cross.rows,[['인성교육',0,0,0,0,1,1,0,0,0,0,0,0]]);
  const creative = F.creative(view);
  assert.equal(creative.rows[0].at(-1),1);
  assert.doesNotMatch(JSON.stringify(creative.rows),/휴업일 활동/);
  const bell = F.bell(view);
  assert.deepEqual(bell.rows,[['급식','12:00~12:50','','','','12:30~13:20','']]);
  const events = F.events(view);
  assert.deepEqual(events.rows,[['3.2.','체험학습','3학년','학교 숲','생태 관찰']]);
  const autonomy = F.autonomy(view,[{cls:row,allocation:{autonomy:{enabledTerms:[1],items:[
    {id:'local',term:1,kind:'activity',name:'우리 고장',groupId:'society',hours:29},
    {id:'saved',term:2,kind:'activity',name:'미운영',groupId:'society',hours:12}
  ]}}}]);
  assert.equal(autonomy.rows.length,1);
  assert.deepEqual(autonomy.rows[0].slice(-3),[29,'지역 이해','마을 지도 만들기']);
  for (const table of [firstTerm,secondTerm,cross,creative,bell,events,autonomy]) assert.doesNotThrow(()=>Layout.grid(table));
});
