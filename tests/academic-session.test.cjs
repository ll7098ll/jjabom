const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../dist/academic-engine.js');
const {prepare} = require('../dist/academic-grades.js');
const Session = require('../dist/academic-session.js');
const School = require('../dist/academic-school-report.js');
const Layout = require('../dist/academic-office-layout.js');
const Band = require('../dist/academic-band-allocation.js');
const Files = require('../dist/document-files.js');
globalThis.AcademicCurriculum = require('../dist/curriculum.js');
require('../dist/integrated-schedule.js');
require('../dist/academic-periods.js');
require('../dist/academic-report.js');
require('../dist/academic-class-report.js');
require('../dist/academic-office-allocation.js');
require('../dist/academic-office-calendar.js');
require('../dist/academic-export-tables.js');
require('../dist/academic-plan-forms.js');
require('../dist/academic-exports.js');
require('../dist/zip.js');
require('../dist/hwpx.js');
require('../dist/xlsx.js');

function fixture() {
  const year = 2027;
  const cls = {id:'c',grade:3,name:'3학년 1반'};
  const plan = prepare({...E.createYear(year),schoolClasses:[cls]});
  const key = 'sigan.academic.v2.'+year;
  const storage = new Map();
  const workspace = {
    readPlan:()=>plan,
    savePlan:(_,value)=>storage.set(key,JSON.stringify(value)),
    loadTimetable:()=>null
  };
  const session = Session.open(year,workspace,name=>storage.get(name) ?? null);
  const view = {year,plan,E,school:School.summary(plan),getProjector:session.getProjector};
  const bandFor = grade=>Band.read({grade,year,plan});
  const options = {
    bandStates:lower=>[lower+1,lower].map(bandFor),
    gradeContext:(context,row)=>{
      const band = bandFor(row.grade);
      return {...context,cls:row,band,grade:row.grade,summary:context.school.byGradeId.get(row.id),
        subjects:AcademicCurriculum.get(row.grade,year).subjects,allocation:Band.annual(band,row.grade)};
    }
  };
  return {view,options,storage,session,key,cls};
}

test('같은 출력 창에서 학년 교과 배정 저장 후 학급 시수와 교사 배정을 다시 계산한다',()=>{
  const {session,view,options,cls} = fixture();
  const docs = [...AcademicExports.groups(view,options).values()].flat();
  const school = docs.find(doc=>doc.id==='classes').targets[0];
  const [before,...blank] = school.build();
  assert.deepEqual(blank,[]);
  const original = session.getProjector();
  const week = E.makeWeek(3);
  week[0][0]={subjectId:'math',teacherId:'math-teacher'};
  view.plan.grades[2].versions=[{from:'2027-03-01',week}];
  assert.equal(session.save(view.plan),true);
  assert.notEqual(session.getProjector(),original);
  const [after,resources] = school.build();
  const fresh = IntegratedSchedule.summarize({plan:view.plan,cls}).annual;
  assert.equal(after.rows[0].at(-1),fresh.unassigned);
  assert.equal(before.rows[0].at(-1)-fresh.unassigned,fresh.subjects.math);
  assert.ok(fresh.subjects.math>0);
  assert.equal(resources.rows[0].at(-1),fresh.subjects.math);
});

test('다른 창이 저장한 학사일정, 학교 정보, 이전 형식과 전체 삭제를 덮어쓰지 않는다',()=>{
  for (const external of ['sigan.academic.v2.2027','sigan.academic.v1.2027','sigan.school.v1.2027',null]) {
    const {storage,session,key} = fixture();
    if(external===null) {
      assert.equal(session.save(session.plan),true);
      storage.clear();
    } else storage.set(external,'다른 창의 자료');
    assert.equal(session.affected(external),true);
    assert.equal(session.save(session.plan),false);
    assert.equal(storage.get(key),external===key ? '다른 창의 자료' : undefined);
  }
});

test('연속 저장 및 다른 학년도 변경은 허용하고 전담시간표 변경은 갱신 대상으로 인식한다',()=>{
  const {storage,session} = fixture();
  assert.equal(session.save(session.plan),true);
  storage.set('sigan.academic.v2.2026','전년도');
  assert.equal(session.affected('sigan.academic.v2.2026'),false);
  assert.equal(session.affected('sigan.school.timetable.v1.2027.2'),true);
  const next={...session.plan,reductionReason:'예시'};
  assert.equal(session.save(next),true);
  assert.equal(session.plan,next);
  assert.equal(session.isCurrent(),true);
});

test('출력 창에서 직접 저장하면 계속 출력할 수 있고 다른 탭의 학교·학년군·시간표 변경은 즉시 감지한다',()=>{
  const extra = ['sigan.academic.band.v1.2027.3','sigan.academic.v2.2028'];
  const {storage,session,key} = fixture();
  const current = session.watchExports(extra);
  assert.equal(session.save(session.plan),true);
  assert.equal(current(),true);
  for (const name of [key,'sigan.school.v1.2027','sigan.school.timetable.v1.2027.1',
    'sigan.school.timetable.v1.2027.2',...extra]) {
    const before = storage.get(name);
    storage.set(name,'다른 창의 자료');
    assert.equal(current(),false,name);
    if (before===undefined) storage.delete(name);
    else storage.set(name,before);
    assert.equal(current(),true);
  }
});

test('1학기 자료 중 연간 총계가 있는 학년별 주간 시수표에만 겨울방학 누락을 표시한다',()=>{
  const {view,options} = fixture();
  view.reportTerm = 1;
  view.plan.events.push({id:'summer',type:'closed',category:'summerBreak',scope:'school',
    start:'2027-07-24',end:'2027-08-23'});
  view.school = School.summary(view.plan);
  const table = type=>AcademicExports.printReport(view,{...options,type,grade:3}).tables[0];
  const weekly = table('gradeWeeklyPlan');
  assert.equal(weekly.rows.at(-1)[0],'연간 총계');
  assert.match(weekly.subtitle,/잠정 자료.*겨울방학/);
  for (const type of ['termPlan','subjects']) assert.doesNotMatch(table(type).subtitle,/잠정 자료/);
  view.plan.events.push({id:'winter',type:'closed',category:'winterBreak',scope:'school',
    start:'2027-12-25',end:'2028-02-29'});
  view.school = School.summary(view.plan);
  const complete = table('gradeWeeklyPlan');
  assert.doesNotMatch(complete.subtitle,/잠정 자료/);
  assert.deepEqual(weekly.rows.at(-2),complete.rows.at(-2));
  assert.notEqual(weekly.rows.at(-1)[2],complete.rows.at(-1)[2]);
});

test('ZIP 생성 중 다른 탭에서 자료가 바뀌면 입력을 유지하고 단일·전체 파일과 인쇄를 차단한다',async t=>{
  const {view,options,session,storage} = fixture();
  const controls = new Map(), dialog = new EventTarget();
  dialog.open = true;
  function querySelector(name) {
    if (name.startsWith('input')) return null;
    if (!controls.has(name)) controls.set(name,{querySelector,replaceChildren(){this.innerHTML='';}});
    return controls.get(name);
  }
  const actions = ['[type=submit]','[data-single-file]','[data-bundle]','[data-print]'].map(querySelector);
  const form = querySelector('form');
  Object.assign(form,{isConnected:true,closest:()=>dialog,querySelectorAll:()=>actions,elements:{
    namedItem:()=>({value:'gradeWeeklyPlan'}),target:{value:'3'},period:{querySelector},
    format:{value:'xlsx'},sheet:{value:'0',replaceChildren(){}}}});
  const downloads = t.mock.method(Files,'download',()=>{});
  const zip = t.mock.method(Files,'zip',async()=>new Blob());
  globalThis.Option = class {};
  globalThis.window = Object.assign(new EventTarget(),{print:t.mock.fn()});
  t.after(()=>{
    dialog.dispatchEvent(new Event('close'));
    delete globalThis.window;
    delete globalThis.Option;
  });
  Object.assign(view,{modal:()=>({querySelector}),option:String,escape:String,reportTerm:1,
    canExport:session.watchExports(),notify:()=>{}});
  AcademicExports.open(view,{...options,type:'gradeWeeklyPlan',grade:3});
  const editor = querySelector('[data-plan-editor]');
  editor.hidden = false;
  editor.innerHTML = '저장 전 입력';
  const report = AcademicExports.printReport(view,options);
  assert.match(querySelector('[data-plan-status]').textContent,/겨울방학/);
  assert.ok(report.tables[0].subtitle.includes(querySelector('[data-plan-status]').textContent));
  const pending = actions[2].onclick();
  storage.set('sigan.school.timetable.v1.2027.2','다른 창의 시간표');
  await pending;
  assert.equal(zip.mock.callCount(),1);
  assert.equal(downloads.mock.callCount(),0);
  assert.ok(actions.every(button=>button.disabled));
  assert.match(querySelector('[data-error]').textContent,/다른 창/);
  AcademicExports.invalidate();
  querySelector('[data-table-list]').onchange();
  form.onsubmit({preventDefault(){}});
  actions[1].onclick();
  await actions[2].onclick();
  actions[3].onclick();
  assert.equal(AcademicExports.printReport(view,options),null);
  assert.equal(zip.mock.callCount(),1);
  assert.equal(downloads.mock.callCount(),0);
  assert.equal(window.print.mock.callCount(),0);
  assert.ok(actions.every(button=>button.disabled));
  assert.equal(editor.hidden,false);
  assert.equal(editor.innerHTML,'저장 전 입력');
  assert.equal(dialog.open,true);
});

test('교육과정 내보내기 21종은 하나의 그룹에 속하며 기본 대상의 미리보기와 한글·엑셀 표를 구성한다',()=>{
  const {view,options} = fixture();
  const groups = AcademicExports.groups(view,options);
  const documents = [...groups.values()].flat();
  assert.deepEqual([...groups.values()].map(docs=>docs.length),[3,5,3,10]);
  assert.equal(new Set(documents.map(doc=>doc.id)).size,21);
  assert.ok(!documents.some(doc=>doc.label.includes('기본시간표')));
  for (const {id} of documents) {
    const data = AcademicExports.printReport(view,{type:id,...options});
    assert.ok(data.tables.length,id);
    for(const table of data.tables) Layout.grid(table);
    for(const format of ['hwpx','xlsx']) assert.ok(Files.create(data,format).size>0,id+' '+format);
  }
});

test('주간 시수·조정기 바로 받기에서도 공통 파일 생성기와 한글 및 엑셀 확장자를 사용한다',t=>{
  const {view} = fixture();
  const downloaded = [];
  t.mock.method(Files,'download',(blob,name)=>downloaded.push([name,blob.type]));
  for(const kind of ['weekly','adjustments']) {
    const tables=AcademicExportTables[kind](view);
    for(const ext of ['hwpx','xlsx']) AcademicExports.downloadTables(kind+'/예시',tables,ext);
  }
  assert.deepEqual(downloaded.map(([name])=>name),
    ['weekly_예시.hwpx','weekly_예시.xlsx','adjustments_예시.hwpx','adjustments_예시.xlsx']);
  assert.match(downloaded[0][1],/hwp/);
  assert.match(downloaded[1][1],/spreadsheetml/);
});
