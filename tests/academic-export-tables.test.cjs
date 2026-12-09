const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../dist/academic-engine.js');
const {prepare} = require('../dist/academic-grades.js');
const S = require('../dist/academic-school-report.js');
require('../dist/academic-periods.js');
require('../dist/academic-report.js');
const T = require('../dist/academic-export-tables.js');

function fixture() {
  const plan = prepare(E.createYear(2027));
  plan.gradeHours = {base:{1:[4,0,null,null,null]}, weeks:{}};
  const row = plan.grades[0];
  row.versions[0].week[0][0] = {subjectId:'korean'};
  const later = structuredClone(row.versions[0]);
  later.from = '2027-08-24';
  later.week[0][0] = {subjectId:'math'};
  later.week[2] = [null,null];
  row.versions.push(later);
  plan.events.push(
    {id:'holiday', type:'closed', scope:'school', title:'재량휴업', start:'2027-04-09'},
    {id:'saturday', type:'open', scope:'grade', target:1, title:'토요수업', start:'2027-04-10'},
    {id:'spring', type:'length', category:'adjustmentPeriod', scope:'grades', target:[1,3],
      title:'봄 단축기', start:'2027-04-05', end:'2027-04-16',
      gradePeriods:{1:[null,3,null,null,4],3:[5,5,5,5,5]}},
    {id:'fall', type:'length', category:'adjustmentPeriod', scope:'grades', target:[5],
      title:'가을 단축기', start:'2027-11-08', end:'2027-11-19', gradePeriods:{5:[5,5,5,5,5]}},
    {id:'winter', type:'closed', category:'winterBreak', scope:'school', title:'겨울방학',
      start:'2027-12-27', end:'2028-01-31'},
    {id:'reopen', type:'open', category:'reopening', yearEndRole:'reopening', scope:'school',
      title:'겨울방학 후 개학', start:'2028-02-01'},
    {id:'finish', type:'note', category:'closingCeremony', yearEndRole:'closing', scope:'grades', target:[1,2,3,4,5],
      title:'종업식', start:'2028-02-04'},
    {id:'graduation', type:'note', category:'graduation', yearEndRole:'graduation', scope:'grade', target:6,
      title:'졸업식', start:'2028-02-03'}
  );
  return {year:plan.year, plan, E, school:S.summary(plan)};
}

test('한글 연간 학사일정의 월 경계, 윤일, 학기별 수업일수는 저장된 달력과 일치한다', () => {
  const view = fixture();
  const [days, ...months] = T.calendar(view);
  assert.equal(months.length,12);
  assert.deepEqual(months[0].headers, ['월','화','수','목','금','토','일']);
  assert.match(months[0].title,/2027년 3월/);
  assert.match(months.at(-1).title,/2028년 2월/);
  assert.match(months[1].rows.flat().find(cell=>cell.startsWith('4/9 ')),/재량휴업/);
  assert.match(months.at(-1).rows.at(-1)[1],/^2\/29 /);
  assert.deepEqual(months.at(-1).rows.at(-1).slice(2),Array(5).fill(''));
  const april = days.rows.find(row=>row[0]==='2027년 4월');
  const first = days.rows.find(row=>row[0]==='1학기 합계');
  const year = days.rows.find(row=>row[0]==='연간 합계');
  for (const g of view.plan.grades) {
    const summary = view.school.byGradeId.get(g.id);
    assert.equal(april[g.grade],summary.months['2027-04'].schoolDays);
    assert.equal(first[g.grade],summary.terms[0].schoolDays);
    assert.equal(year[g.grade],summary.annual.schoolDays);
  }
});

test('요일별 기본 배당과 해당 주 실제 편성표는 0교시·단축·휴업·토요 수업을 구분한다', () => {
  const view = fixture();
  const [basic, annual] = T.weekly(view);
  assert.deepEqual(basic.rows.filter(r=>r[0]==='1학년'),[
    ['1학년','2027-03-01',4,0,4,5,5,18],
    ['1학년','2027-08-24',4,0,2,5,5,16]
  ]);
  const [week] = T.weekly(view,'2027-04-07');
  assert.deepEqual(week.rows[0],['1학년',4,3,4,5,'휴업',4,20]);
  assert.equal(week.rows[2].at(-2),'휴업');
  assert.equal(annual.rows.find(row=>row[1]==='4/5~4/11')[2],20);
  const [sundayOnly] = T.weekly({...view,year:2026,plan:prepare(E.createYear(2026)),school:null},'2026-03-01');
  assert.equal(sundayOnly.rows[0].at(-1),0);
  assert.deepEqual(sundayOnly.rows[0].slice(1,-1),Array(5).fill('—'));
});

test('적용일별 기본시간표를 분리하고 선택한 학년·요일의 과목과 미배정을 보존한다', () => {
  const view = fixture();
  const tables = T.timetable({...view,cls:view.plan.grades[0],subjects:[
    {id:'korean',name:'국어'}, {id:'math',name:'수학'}
  ]});
  assert.equal(tables.length,2);
  assert.match(tables[0].subtitle,/2027-03-01 ~ 2027-08-23/);
  assert.match(tables[1].subtitle,/2027-08-24 ~ 2028-02-29/);
  assert.deepEqual(tables[0].rows[0].slice(1,4),['국어','—','미배정']);
  assert.deepEqual(tables[1].rows[0].slice(1,4),['수학','—','미배정']);
  assert.deepEqual(tables[1].rows.at(-1),['운영 교시 수',4,0,2,5,5]);
});

test('선택한 조정기만 저장하며 방학 후 개학·종업·졸업일과 학년을 구별한다', () => {
  const view = fixture();
  const before = JSON.stringify(view.plan);
  const [spring] = T.adjustments(view,'spring');
  assert.equal(spring.title,'봄 단축기');
  assert.match(spring.subtitle,/2027-04-05 ~ 2027-04-16/);
  assert.deepEqual(spring.rows,[
    ['1학년','기존 편성',3,'기존 편성','기존 편성',4],['3학년',5,5,5,5,5]
  ]);
  assert.deepEqual(T.adjustments(view).map(t=>t.title),['봄 단축기','가을 단축기']);
  assert.deepEqual(T.adjustments(view,'missing'),[]);
  const [ranges] = T.ranges(view);
  assert.deepEqual(ranges.rows.find(row=>row[0]==='겨울방학'),['겨울방학','2027-12-27','2028-01-31','전교']);
  assert.deepEqual(ranges.rows.find(row=>row[0]==='겨울방학 후 개학'),['겨울방학 후 개학','2028-02-01','2028-02-01','전교']);
  assert.deepEqual(ranges.rows.find(row=>row[0]==='종업식'),['종업식','2028-02-04','2028-02-04','1·2·3·4·5학년']);
  assert.deepEqual(ranges.rows.find(row=>row[0]==='졸업식'),['졸업식','2028-02-03','2028-02-03','6학년']);
  assert.equal(JSON.stringify(view.plan),before);
});
