const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../dist/academic-engine.js');
require('../dist/academic-report.js');
const R = require('../dist/academic-school-report.js');
require('../dist/hwpx.js');
require('../dist/xlsx.js');

function fixture(year = 2027) {
  const plan = E.createYear(year);
  plan.secondTerm = year + '-03-04';
  plan.grades = Array.from({length: 6}, (_, i) => {
    const grade = i + 1;
    const length = grade <= 2 ? 4 : grade <= 4 ? 5 : 6;
    const week = Array.from({length: 5}, () => Array(length).fill(null));
    return {id: 'grade-' + grade, grade, name: grade + '학년', versions: [{from: year + '-03-01', week}]};
  });
  plan.gradeHours = {base: {}, weeks: {[E.mondayOf(year + '-03-03')]: {2: [null, null, 0], 5: [null, null, 7]}}};
  const closure = {id: 'school', type: 'closed', title: '재량휴업', scope: 'school',
    start: year + '-03-02', end: year + '-03-02'};
  plan.events.push(closure, {...closure, id: 'coincident', title: '공휴일'},
    {...closure, id: 'group', scope: 'grades', target: [6, 1, 4], title: '학년 휴업', start: year + '-03-04', end: year + '-03-04'},
    {...closure, id: 'upper', type: 'note', scope: 'grade', target: 4, title: '학년 행사'});
  return {plan, school: R.summary(plan), escape: String};
}

function named(data, title) {
  const table = data.tables.find(grid => grid.title === title);
  assert.ok(table, title);
  return table;
}

test('전교 휴업과 여러 학년의 휴업을 중복 공제하지 않고 여섯 학년의 수업일수와 시수를 각각 계산한다', () => {
  const ctx = fixture();
  const data = R.build(ctx);
  const weekly = named(data, '주별 운영 시수');
  assert.deepEqual(weekly.headers.slice(2, 8), ['1학년', '2학년', '3학년', '4학년', '5학년', '6학년']);
  assert.deepEqual(weekly.rows[0].slice(0, -1), [1, '3/1~3/7', 12, 12, 20, 15, 25, 18]);
  assert.deepEqual(named(data, '주별 수업일수').rows[0], [1, '3/1~3/7', 3, 4, 4, 3, 4, 3]);
  assert.equal(weekly.rows[0].at(-1).match(/재량휴업/g).length, 1);
  assert.match(weekly.rows[0].at(-1), /학년 휴업 \(1·4·6학년\)/);
  assert.match(weekly.rows[0].at(-1), /학년 행사 \(4학년\)/);
  const listed = named(data, '일정 목록').rows;
  assert.equal(listed.length, 4);
  assert.deepEqual(listed.find(row => row[2] === '학년 휴업').slice(3), ['1·4·6학년', '휴업일']);
  assert.equal(listed.find(row => row[2] === '학년 행사')[4], '일정 안내');
  assert.match(named(data, '연간 학사일정').rows[0][3], /2·3·5학년 수업/);
});

test('수업일 지정·요일표 변경·교시수 변경·교과 대체를 일정 목록에 함께 표시한다', () => {
  const ctx = fixture();
  const event = {scope: 'school', start: '2027-03-10'};
  ctx.plan.events.push(
    {...event, type: 'open', id: 'open', title: '수업일 변경'},
    {...event, type: 'weekday', id: 'weekday', title: '월요일표 적용', weekday: 0},
    {...event, type: 'length', id: 'length', title: '단축 수업', periods: 3},
    {...event, type: 'replace', id: 'replace', title: '창체 행사', fromPeriod: 1, toPeriod: 2}
  );
  ctx.school = R.summary(ctx.plan);
  const events = named(R.build(ctx), '일정 목록');
  assert.equal(events.headers.at(-1), '운영 방식');
  const labels = new Map(events.rows.map(row => [row[2], row[4]]));
  assert.equal(labels.get('수업일 변경'), '수업일 지정');
  assert.equal(labels.get('월요일표 적용'), '월요일 시간표');
  assert.equal(labels.get('단축 수업'), '3교시 운영');
  assert.equal(labels.get('창체 행사'), '1–2교시 대체');
});

test('주중 학기 경계와 윤일을 반영하며 주차 합계·학기 합계·연간 합계가 학년별로 일치한다', () => {
  const ctx = fixture();
  const report = R.aggregate(ctx);
  assert.equal(report.weeks.at(-1).end, '2028-02-29');
  const totals = named(R.build(ctx), '학년별 학기·연간 합계');
  assert.deepEqual(totals.rows.map(row => row[0]), ['1학년','2학년','3학년','4학년','5학년','6학년']);
  for (const grade of ctx.plan.grades) {
    const [first, second, annual] = report.terms.map(term => term.stats.get(grade.id));
    for (const key of ['schoolDays', 'periods']) {
      assert.equal(first[key] + second[key], annual[key]);
      assert.equal(report.weeks.reduce((sum, w) => sum + w.stats.get(grade.id)[key], 0), annual[key]);
    }
    assert.deepEqual(totals.rows[grade.grade - 1],
      [grade.name, first.schoolDays, first.periods, second.schoolDays, second.periods, annual.schoolDays, annual.periods]);
  }
});

test('첫 화면 요약과 출력은 이전 학급 필터가 남아 있어도 전체 학년을 표시한다', () => {
  const ctx = fixture();
  ctx.calendarScope = {type: 'class', classId: 'obsolete'};
  ctx.plan.grades.reverse();
  const overview = {};
  R.renderOverview(ctx, overview);
  assert.match(overview.innerHTML, /1학기/);
  assert.match(overview.innerHTML, /2학기/);
  assert.match(overview.innerHTML, /연간/);
  assert.match(overview.innerHTML, /2일 · 8차시/);
  assert.deepEqual([...overview.innerHTML.matchAll(/>([1-6])학년</g)].map(m => m[1]), ['1','2','3','4','5','6']);
  const printed = {};
  R.print(ctx, printed);
  assert.match(printed.innerHTML, /학년별 학기·연간 합계/);
  assert.doesNotMatch(printed.innerHTML, /학급|반별/);
});

test('학년도 첫 부분 주차를 보존하고 엑셀·한글 파일을 생성한다', async () => {
  const data = R.build(fixture(2026));
  assert.equal(named(data, '주별 운영 시수').rows[0][1], '3/1~3/1');
  assert.ok(named(data, '연간 학사일정').rows[0].slice(0, 6).every(cell => cell === ''));
  for (const writer of [globalThis.TimetableXlsx, globalThis.TimetableHwpx]) {
    const bytes = new Uint8Array(await writer.create(data).arrayBuffer());
    assert.deepEqual([...bytes.slice(0, 4)], [80,75,3,4]);
  }
});
