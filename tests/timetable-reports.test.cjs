const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../dist/academic-engine.js');
const I = require('../dist/integrated-schedule.js');
const ClassReport = require('../dist/academic-class-report.js');
const Layout = require('../dist/academic-office-layout.js');
const Reports = require('../dist/timetable-reports.js');
const Files = require('../dist/document-files.js');
require('../dist/zip.js');
require('../dist/hwpx.js');
require('../dist/xlsx.js');

function example() {
  const classes = [{id:'a',name:'4학년 1반',grade:4},{id:'b',name:'4학년 2반',grade:4}];
  const teachers = [{id:'kim',name:'김교사',maxWeeklyHours:15},{id:'lee',name:'이교사'},{id:'guest',name:'박강사'}];
  const rooms = [{id:'hall',name:'강당',kind:'auditorium',capacity:2}];
  const subjects = [{id:'conversation',name:'영어회화',academicSubjectId:'english'},{id:'music',name:'음악'}];
  const requirements = [
    {id:'a1',classId:'a',subjectId:'conversation',teacherId:'kim',roomId:'hall',hours:1},
    {id:'b1',classId:'b',subjectId:'conversation',teacherId:'lee',roomId:'hall',hours:1},
    {id:'a2',classId:'a',subjectId:'music',teacherId:'kim',hours:2,consecutive:true}
  ];
  const common = {classId:'a',teacherId:'guest',role:'예술강사',title:'도예'};
  const visits = [
    {...common,id:'rot1',rotationId:'rot',slot:16,start:'2026-03-11',end:'2026-03-11',academicSubjectId:'art'},
    {...common,id:'weekly',slot:8,start:'2026-03-02',end:'2026-03-16'}
  ];
  const model = {classes,teachers,rooms,subjects,requirements,visits,rotations:[{id:'rot',targets:[{classId:'a',hours:1}]}]};
  const plan = {...E.createYear(2026),schoolClasses:classes,teachers,secondTerm:'2026-03-16',
    grades:[{id:'grade-4',grade:4,versions:[{from:'2026-03-01',week:E.makeWeek(4)}]}],
    events:[{id:'vacation',type:'closed',scope:'school',title:'휴업',start:'2026-03-03'},
      {id:'trip',type:'replace',scope:'class',target:'a',title:'체험',start:'2026-03-09',
        fromPeriod:1,toPeriod:1,subjectId:'creative'}]};
  const result = {ok:true,lessons:[{requirementId:'a1',slot:0},{requirementId:'b1',slot:0},
    {requirementId:'a2',slot:25},{requirementId:'a2',slot:26}]};
  return {model,result,plan,year:2026,term:1,schoolName:'새봄초',status:'편성 초안'};
}

test('주당 배정은 교사별 학급 수와 시수를 구분하고 학급별 배정 합계와 일치한다',() => {
  const ctx = example();
  const [overview] = Reports.assignments(ctx);
  const [details] = Reports.classAssignments(ctx);
  assert.deepEqual(overview.rows[0],['김교사','영어회화 (1)\n음악 (2)','4학년 1반',1,3,15]);
  assert.deepEqual(overview.rows[1].slice(-3),[1,1,'—']);
  assert.equal(overview.rows.at(-1)[4],4);
  assert.deepEqual(details.rows[0],['4학년 1반','영어회화','김교사','강당','1차시씩',1,3]);
  assert.deepEqual(details.rows[1],['','음악','김교사','—','2차시씩 연속',2,'']);
  assert.equal(Layout.grid(details).body[0][0].rowSpan,2);
  assert.equal(details.rows.reduce((n,row) => n+row.at(-2),0),overview.rows.at(-1)[4]);
  const [noRoom] = Reports.classAssignments({...ctx,showLocations:false});
  assert.equal(noRoom.headers.includes('특별실'),false);
  assert.doesNotMatch(JSON.stringify(noRoom),/강당/);
  assert.doesNotThrow(() => Layout.grid(noRoom));
});

test('학교 미연결 시 주간 배정과 등록 기간은 유지하고 학기 시수는 제공하지 않는다',() => {
  const {model,result,term} = example();
  const ctx = {model,result,term};
  const [schedule] = Reports.visits(ctx);
  assert.match(schedule.subtitle,/학교 미연결/);
  assert.doesNotMatch(schedule.title,/undefined/);
  assert.deepEqual(schedule.rows.map(row => row.slice(0,3)),[
    ['2026-03-02 ~ 2026-03-16','매주 화 1교시','기간'],['2026-03-11','수 1교시','순환']]);
  assert.equal(Reports.assignments(ctx).length,1);
  assert.equal(Reports.classAssignments(ctx).length,1);
  assert.deepEqual(Reports.semester(ctx),[]);
  for (const fn of [Reports.assignments,Reports.classAssignments,Reports.visits]) {
    assert.deepEqual(fn({model:{},term:1}),[]);
  }
});

test('학교 연동 기간 수업은 실제 요일에 펼치고 휴업과 순환 및 학기 경계를 반영한다',() => {
  const ctx = example();
  ctx.model.visits[1].end = '2026-03-20';
  ctx.model.visits[1].roomId = 'hall';
  const [schedule] = Reports.visits(ctx);
  assert.deepEqual(schedule.rows.map(row => [row[0],row[2],row.at(-1)]),[
    ['2026-03-03','기간','휴업일'],['2026-03-10','기간','편성'],['2026-03-11','순환','편성']]);
  assert.equal(schedule.rows[1].at(-2),'강당');
  const [second] = Reports.visits({...ctx,term:2,showLocations:false});
  assert.deepEqual(second.rows.map(row => row[0]),['2026-03-17']);
  assert.equal(second.headers.includes('특별실'),false);
});

test('학기 미리보기 집계는 교육과정의 학급별 시수와 일치하고 강당 동시 사용을 한 번 센다',() => {
  const ctx = example();
  const [classes,subjects,teachers,rooms] = Reports.semester(ctx);
  const projection = I.createProjector(ctx);
  const view = {...ctx,rooms:ctx.model.rooms,getProjector:() => projection};
  const overview = ClassReport.overview(view);
  const room = ClassReport.resourceTable(view).rows.find(row => row[0] === '특별실');
  assert.deepEqual(classes.rows.map(row => row.slice(0,3)),overview.rows.map(row => [row[0],row[2],row[3]]));
  assert.deepEqual(classes.rows.map(row => row.slice(-2)),[[7,2],[2,0]]);
  assert.deepEqual(teachers.rows,[['김교사',5],['이교사',2],['박강사',2]]);
  assert.deepEqual(rooms.rows,[['강당',2]]);
  assert.equal(room[2],rooms.rows[0][1]);
  assert.deepEqual(subjects.rows.find(row => row[1] === '교과 미지정'),['4학년 1반','교과 미지정',1]);
  assert.equal(subjects.rows.reduce((n,row)=>n+row[2],0),9);
  const second = Reports.semester({...ctx,term:2,status:'학사일정 적용본'});
  assert.equal(second[3].rows[0][1],room[3]);
  assert.match(second[0].subtitle,/학사일정 적용본/);
});

test('기본 주간표 미편성 상태에서도 기간 수업과 명시적으로 연결한 행사는 한 번만 센다',() => {
  const ctx = example();
  ctx.result.ok = false;
  ctx.plan.events.push({id:'linked',type:'replace',scope:'class',target:'a',title:'미술 행사',start:'2026-03-11',
    fromPeriod:1,toPeriod:1,subjectId:'art',visitId:'rot1'});
  const [classes,subjects,teachers,rooms] = Reports.semester(ctx);
  assert.ok([classes,subjects,teachers,rooms].every(t => t.subtitle.includes('기본 주간표 미편성')));
  assert.deepEqual(classes.rows[0].slice(-2),[2,1]);
  assert.deepEqual(teachers.rows,[['김교사',0],['이교사',0],['박강사',2]]);
  assert.deepEqual(rooms.rows,[]);
  assert.equal(subjects.rows.reduce((n,row) => n+row[2],0),2);
});

test('7종 서식은 입력을 변경하지 않고 미리보기와 한글·엑셀·ZIP 출력에 같은 정보를 제공한다',async () => {
  const ctx = example();
  const before = structuredClone(ctx);
  const tables = [Reports.assignments,Reports.classAssignments,Reports.visits,Reports.semester].flatMap(fn => fn(ctx));
  assert.deepEqual(ctx,before);
  assert.equal(new Set(tables.map(t => t.id)).size,7);
  assert.equal(new Set(tables.map(t => t.sheetName)).size,7);
  for (const table of tables) {
    assert.match(table.title,/2026학년도 1학기/);
    assert.match(table.subtitle,/새봄초 · 편성 초안/);
    assert.equal(table.widths.length,table.headers.length);
    assert.equal(table.office.standalone,true);
    assert.doesNotThrow(() => Layout.grid(table));
  }
  for (const ext of ['hwpx','xlsx']) {
    const report = {title:'전담 자료',tables};
    const merged = await Files.create(report,ext).text();
    const zip = await (await Files.zip(report,ext)).text();
    for (const table of tables) {
      assert.ok(merged.includes(table.title));
      assert.ok(zip.includes(table.title+'.'+ext));
    }
    for (const value of ['휴업일','새봄초','강당','박강사','영어회화']) assert.ok(merged.includes(value));
  }
});
