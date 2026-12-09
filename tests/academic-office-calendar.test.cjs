const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../dist/academic-engine.js');
const {prepare} = require('../dist/academic-grades.js');
const S = require('../dist/academic-school-report.js');
require('../dist/academic-periods.js');
require('../dist/academic-report.js');
require('../dist/academic-export-tables.js');
const Office = require('../dist/academic-office-calendar.js');

function fixture() {
  const plan = prepare(E.createYear(2027));
  plan.secondTerm = '2027-08-19';
  plan.schoolClasses = [{id:'c1',name:'1학년 1반',grade:1}];
  plan.events.push(
    {id:'field',type:'note',title:'현장체험',scope:'class',target:'c1',start:'2027-08-18',end:'2027-08-20'},
    {id:'holiday-2027-08-16',type:'closed',title:'대체공휴일',scope:'school',start:'2027-08-16'},
    {id:'sat',type:'open',title:'토요 수업',scope:'grade',target:1,start:'2027-08-21'},
    {id:'break',type:'closed',title:'여름방학',category:'summerBreak',scope:'school',start:'2027-08-10',end:'2027-08-15'}
  );
  const later = structuredClone(plan.grades[0].versions[0]);
  later.from = '2027-04-01';
  later.week[1] = [];
  plan.grades[0].versions.push(later);
  return {year:plan.year,plan,E,school:S.summary(plan)};
}

test('주요 학사일정의 적용 대상, 학기 경계 월의 일수, 방학, 변경된 요일별 배당을 보존한다', () => {
  const view = fixture();
  const [events, months, allocation] = Office.overview(view);
  assert.deepEqual(events.headers,['행사','기간','비고']);
  assert.deepEqual(events.rows.find(row => row[0] === '현장체험'), ['현장체험','2027. 8. 18.(수) ~ 2027. 8. 20.(금)','1학년 1반']);
  assert.equal(events.rows.find(row => row[0] === '여름방학')[2],'6일간');
  const term1 = months.rows.findIndex(row => row[0] === '1학기');
  const term2 = months.rows.findIndex(row => row[0] === '2학기');
  for (const [term,index] of [[1,term1],[2,term2]]) {
    const august = months.rows[index].indexOf('8월');
    const day = view.school.byGradeId.get('grade-1').days;
    assert.equal(months.rows[index+1][august], day.filter(d => d.term === term && d.open && d.date.startsWith('2027-08')).length);
  }
  assert.equal(months.rows.find(row => row[1] === '방학 일수').at(-1),6);
  assert.deepEqual(allocation.rows.filter(row => row[0] === '1학년'),[
    ['1학년','2027-03-01',4,5,4,5,5,23],['1학년','2027-04-01',4,0,4,5,5,18]]);
});

test('학기·월 경계에서 주별 누계를 중복 집계하지 않고 토요 수업, 공휴일, 학급 행사까지 기록한다', () => {
  const view = fixture();
  const [,,,first,second,summary] = Office.annual(view);
  assert.equal(first.headers.includes('토'),false);
  assert.equal(second.headers.includes('토'),true);
  for (const [i,table] of [first,second].entries()) {
    for (const g of view.plan.grades) {
      const col = table.headers.indexOf(g.name);
      const hours = table.rows.slice(0,-1).reduce((sum,row) => sum+row[col],0);
      assert.equal(hours,view.school.byGradeId.get(g.id).terms[i].periods);
      assert.equal(table.rows.at(-1)[col],hours);
    }
  }
  const preceding = first.rows.find(row => row.at(-1).includes('대체공휴일'));
  assert.match(preceding.at(-2),/8\.18\. 현장체험 \(1학년 1반\)/);
  const after = second.rows.find(row => row.at(-2).includes('토요 수업'));
  assert.match(after.at(-2),/8\.19\.~8\.20\. 현장체험 \(1학년 1반\)/);
  assert.match(after.at(-1),/1학년 3일/);
  assert.equal(after[second.headers.indexOf('토')],21);
  assert.equal(after[second.headers.indexOf('수업 일수')],'2~3');
  assert.equal(summary.rows[2][summary.headers.indexOf('1학년 수업 일수')],view.school.byGradeId.get('grade-1').annual.schoolDays);
  assert.equal(summary.rows[2].at(-1),view.school.byGradeId.get('grade-6').annual.periods);
});

test('출력 표는 머리글과 동일한 열 수를 유지하고 모든 본문 병합 범위 안을 비워 둔다', () => {
  const view = fixture();
  for (const change of [false,true]) {
    if (change) {
      view.plan.events = [];
      view.plan.grades[0].versions.length = 1;
      view.school = S.summary(view.plan);
    }
    const tables = Office.annual(view);
    for (const t of tables) {
      assert.equal(t.widths.length,t.headers.length);
      for (const row of t.rows) assert.equal(row.length,t.headers.length,t.title);
      for (const {row,col,rowSpan=1,colSpan=1} of t.office.merges || []) {
        for (let r=row; r<row+rowSpan; r++) for (let c=col; c<col+colSpan; c++) {
          if (r!==row || c!==col) assert.equal(t.rows[r][c],'',t.title);
        }
      }
    }
    if (change) {
      assert.deepEqual(tables[0].rows,[['등록된 학사일정이 없습니다.','','']]);
      assert.deepEqual(tables[2].headers,['학년','월','화','수','목','금','계']);
      assert.deepEqual(tables[2].rows[0],['1학년',4,5,4,5,5,23]);
      assert.equal(tables[5].headers[1],'수업 일수');
    }
  }
});

test('3월~4월, 4월~5월의 수업 주간을 각각 한 행에 기록하고 주중 다수 날짜의 월로 묶는다', () => {
  const plan = prepare(E.createYear(2026));
  plan.events = [
    {id:'holiday-2026-03-01',type:'closed',scope:'school',title:'삼일절',start:'2026-03-01'},
    {id:'arts',type:'replace',scope:'grades',target:[3,4],title:'문화 체험',start:'2026-03-31',
      fromPeriod:2,toPeriod:4,subjectId:'arts'},
    {id:'short',type:'length',scope:'grade',target:1,title:'단축 수업',start:'2026-04-03',periods:3}
  ];
  const [events,,,first] = Office.annual({plan,year:plan.year,E,school:S.summary(plan)});
  assert.match(events.rows.find(row => row[0] === '문화 체험')[2],/3~4학년 · 2~4교시 \(3차시\)/);
  assert.equal(first.rows[0][1],1);
  assert.deepEqual(first.rows[0].slice(2,7),[2,3,4,5,6]);
  assert.match(first.rows[0].at(-1),/3\.1\. 삼일절/);
  const marchApril = first.rows[4], aprilMay = first.rows[8];
  assert.deepEqual(marchApril.slice(0,9),['4월',5,30,31,1,2,3,5,21]);
  assert.match(marchApril.at(-2),/문화 체험.*3~4학년.*2~4교시/);
  assert.match(marchApril.at(-1),/단축 수업.*1학년.*3교시/);
  assert.deepEqual(aprilMay.slice(0,9),['',9,27,28,29,30,1,5,23]);
  assert.equal(first.rows[9][0],'5월');
});

test('학기가 주말에 시작하고 실제 수업이 있으면 주말만 있는 첫 주도 시수에 반영한다', () => {
  const plan = prepare(E.createYear(2026));
  plan.secondTerm = '2026-08-23';
  plan.events = [{id:'sunday',type:'open',scope:'grade',target:3,title:'일요 수업',start:plan.secondTerm}];
  const [,,,,second] = Office.annual({plan,E,year:plan.year,school:S.summary(plan)});
  const first = second.rows[0];
  assert.equal(first[second.headers.indexOf('일')],23);
  assert.deepEqual(first.slice(2,7),['','','','','']);
  assert.equal(first[second.headers.indexOf('3학년')],5);
  assert.match(first.at(-2),/일요 수업.*3학년/);
  assert.match(first.at(-1),/3학년 1일/);
  assert.equal(second.rows[1][1],2);
});

test('학교 교육계획서용 한글 자료에는 선택한 1학기 주간표와 그 학년별 소계만 들어간다', () => {
  require('../dist/academic-exports.js');
  const Layout = require('../dist/academic-office-layout.js');
  const view = fixture();
  view.schoolName = '예시초등학교';
  view.plan.events.push({id:'spring-sat',type:'open',start:'2027-04-10',scope:'grade',target:3,title:'토요 체험'});
  view.school = S.summary(view.plan);
  const report = AcademicExports.printReport(view,{type:'firstTermPlan'});
  assert.equal(report.tables.length,1);
  const [table] = report.tables;
  assert.match(table.subtitle,/예시초등학교.*2027학년도/);
  assert.doesNotMatch(table.subtitle,/겨울방학|잠정/);
  assert.equal(table.office.orientation,'landscape');
  assert.ok(table.headers.includes('토'));
  const weeks = table.rows.slice(0,-1), subtotal = table.rows.at(-1);
  assert.equal(subtotal[0],'1학기 소계');
  assert.deepEqual(table.office.totalRows,[weeks.length]);
  const days = view.plan.grades.map(g => view.school.byGradeId.get(g.id).terms[0].schoolDays);
  assert.equal(subtotal[table.headers.indexOf('수업 일수')],Math.min(...days)+'~'+Math.max(...days));
  assert.ok(subtotal.at(-2).includes('3학년 '+days[2]+'일'));
  assert.match(weeks.flat().join(' '),/토요 체험/);
  assert.doesNotMatch(weeks.flat().join(' '),/8\.21\. 토요 수업/);
  for (const grade of view.plan.grades) {
    const col = table.headers.indexOf(grade.name);
    assert.equal(subtotal[col],view.school.byGradeId.get(grade.id).terms[0].periods);
    assert.equal(subtotal[col],weeks.reduce((sum,row) => sum+row[col],0));
  }
  assert.equal(Layout.grid(table).body.at(-1)[0].colSpan,table.headers.indexOf('수업 일수'));
  view.plan.events = [];
  view.school = S.summary(view.plan);
  const [plain] = AcademicExports.printReport(view,{type:'firstTermPlan'}).tables;
  assert.match(plain.subtitle,/잠정 자료.*여름방학/);
  assert.doesNotMatch(plain.subtitle,/겨울방학/);
  assert.equal(plain.office.orientation,'portrait');
  assert.equal(plain.rows.at(-1)[plain.headers.indexOf('수업 일수')],view.school.byGradeId.get('grade-1').terms[0].schoolDays);
});
