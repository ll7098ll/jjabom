const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../dist/academic-engine.js');
const { prepare } = require('../dist/academic-grades.js');
const { breaks, flow, propose } = require('../dist/academic-periods.js');
const YearEnd = require('../dist/academic-year-end.js');

const schoolYear = () => prepare(E.createYear(2027));
const closed = (id, title, start, end, extra = {}) => ({
  id, title, start, end, type: 'closed', scope: 'school', ...extra
});

test('연간 일괄 설정 후에는 학기와 방학 사이의 간격을 그대로 표시한다', () => {
  const plan = schoolYear();
  plan.yearRanges = {
    term1Start:'2027-03-03', term1End:'2027-07-16', summerStart:'2027-07-19', summerEnd:'2027-08-19',
    term2Start:'2027-08-23', term2End:'2027-12-23', winterStart:'2027-12-27', winterEnd:'2028-01-28',
    mode:'return', reopening:'2028-02-01', closing:'2028-02-04', graduation:'2028-02-03'
  };
  plan.events = [
    closed('summer','여름방학',plan.yearRanges.summerStart,plan.yearRanges.summerEnd),
    closed('winter','겨울방학',plan.yearRanges.winterStart,plan.yearRanges.winterEnd)
  ];
  assert.deepEqual(flow(plan), {
    term1:{start:'2027-03-03', end:'2027-07-16'}, summerBreak:{start:'2027-07-19', end:'2027-08-19', count:1},
    term2:{start:'2027-08-23', end:'2027-12-23'}, winterBreak:{start:'2027-12-27', end:'2028-01-28', count:1},
    yearEnd:{mode:'return', reopening:'2028-02-01', closing:'2028-02-04', graduation:'2028-02-03'}
  });
});

test('1학기 수업 종료를 정하면 여름방학을 생성하고 2학기 시작일을 유지한다', () => {
  const original = schoolYear();
  const first = propose(original, 'term1', { end: '2027-07-21' }).plan;
  assert.deepEqual(flow(first), {
    term1:{start:'2027-03-01', end:'2027-07-21'},
    summerBreak:{start:'2027-07-22', end:'2027-08-23', count:1},
    term2:{start:'2027-08-24', end:''}, winterBreak:{start:'', end:'', count:0},
    yearEnd:{mode:'unset', reopening:'', closing:'', graduation:''}
  });
  assert.deepEqual(original.events, []);
  assert.equal(flow(original).term1.end, '');
  assert.ok(propose(original, 'term1', {end:'2027-08-23'}).error);
  assert.ok(propose(first, 'term1', {end:'2028-02-29'}).error);
  for (const grade of first.grades) {
    assert.equal(E.resolveDay(first, grade.id, '2027-07-21').open, true);
    assert.equal(E.resolveDay(first, grade.id, '2027-07-22').open, false);
    assert.equal(E.resolveDay(first, grade.id, '2027-08-23').open, false);
    assert.equal(E.resolveDay(first, grade.id, '2027-08-24').open, true);
  }
  assert.ok(propose(first, 'term2', { start: '2027-03-01' }).error);
  assert.ok(propose(first, 'term2', { start: '2027-06-31' }).error);
  assert.ok(propose(first, 'term2', {}).error);
});

test('여름방학 마지막 날과 2학기 첫날은 양방향으로 연동되고 같은 수업일을 계산한다', () => {
  const original = schoolYear();
  const summer = propose(original, 'summerBreak', {start:'2027-07-22', end:'2027-08-19'}).plan;
  const viaTerm = propose(summer, 'term2', {start:'2027-08-23'}).plan;
  const viaBreak = propose(summer, 'summerBreak', {id:summer.events[0].id, start:'2027-07-22', end:'2027-08-22'}).plan;
  assert.equal(summer.secondTerm, '2027-08-20');
  assert.deepEqual(viaTerm, viaBreak);
  for (const grade of viaTerm.grades) {
    const before = E.summarize(summer, grade.id);
    const after = E.summarize(viaTerm, grade.id);
    assert.deepEqual(before.terms[0], after.terms[0]);
    assert.equal(after.terms[1].schoolDays, before.terms[1].schoolDays - 1);
    assert.equal(after.annual.schoolDays, before.annual.schoolDays - 1);
  }
  assert.ok(propose(summer, 'winterBreak', {start:'2027-08-19', end:'2027-08-31'}).error);
  const withWinter = propose(summer, 'winterBreak', {start:'2028-01-03', end:'2028-02-01'}).plan;
  assert.ok(propose(withWinter, 'term2', {start:'2028-01-03'}).error);
  assert.ok(propose(withWinter, 'summerBreak', {id:summer.events[0].id, start:'2028-02-02', end:'2028-02-03'}).error);
});

test('학년말 운영 방식에 따라 겨울 전 수업과 방학 뒤 개학·종업을 구분한다', () => {
  const year = schoolYear();
  const finish = YearEnd.propose(year, {mode:'finish',closing:'2027-12-29',graduation:'2027-12-30'}).plan;
  assert.deepEqual(flow(finish).term2, {start:year.secondTerm, end:'2027-12-30'});
  assert.deepEqual(flow(finish).winterBreak, {start:'2027-12-31', end:'2028-02-29', count:1});
  assert.deepEqual(flow(finish).yearEnd, {mode:'finish', reopening:'', closing:'2027-12-29', graduation:'2027-12-30'});
  const returns = YearEnd.propose(year, {mode:'return', winterStart:'2027-12-31', reopening:'2028-02-01',
    closing:'2028-02-03', graduation:'2028-02-04'}).plan;
  assert.equal(flow(returns).term2.end, '2027-12-30');
  assert.deepEqual(flow(returns).winterBreak, {start:'2027-12-31', end:'2028-01-31', count:1});
  assert.deepEqual(flow(returns).yearEnd, {mode:'return', reopening:'2028-02-01', closing:'2028-02-03', graduation:'2028-02-04'});
});

test('옛 분할 여름방학을 읽으면 원래 학기 경계를 보존하고 양 끝 방학을 개별 편집한다', () => {
  const original = schoolYear();
  original.events = [closed('first', '여름방학', '2027-07-02', '2027-07-06'),
    closed('last', '여름방학', '2027-07-20', '2027-08-20')];
  assert.deepEqual(flow(original).summerBreak, {start:'2027-07-02', end:'2027-08-20', count:2});
  assert.equal(flow(original).term2.start, '2027-08-24');
  const first = propose(original, 'term1', {end:'2027-07-02'}).plan;
  assert.equal(first.secondTerm, original.secondTerm);
  assert.equal(first.events[0].start, '2027-07-03');
  assert.deepEqual(first.events[1], original.events[1]);
  const second = propose(original, 'term2', {start:'2027-08-19'}).plan;
  assert.equal(second.events[1].end, '2027-08-18');
  assert.deepEqual(second.events[0], original.events[0]);
  assert.strictEqual(propose(original, 'term2', {start:original.secondTerm}).plan, original);
});

test('전교 휴업 방학만 골라서 기존 제목·식별자·추가 속성을 보존한다', () => {
  const original = schoolYear();
  const saved = closed('summer', '우리학교 여름방학', '2027-07-23', '2027-08-01',
    { category: 'summerBreak', memo: '결재됨' });
  const legacy = closed('legacy', '여름방학', '2027-07-03', '2027-07-11');
  original.events = [saved, legacy,
    { ...legacy, id: 'grade', scope: 'grades', target: [3, 4] },
    { ...legacy, id: 'ceremony', type: 'note' },
    { ...legacy, id: 'similar', title: '여름방학식' },
    { ...legacy, id: 'tagged', category: 'discretionary' }];
  assert.deepEqual(breaks(original, 'summerBreak').map(e => e.id), ['legacy', 'summer']);
  const edited = propose(original, 'summerBreak', { id: saved.id, start: '2027-07-24', end: '2027-08-04' }).plan;
  assert.deepEqual(edited.events[0], { ...saved, start: '2027-07-24', end: '2027-08-04' });
  assert.deepEqual(edited.events.slice(1), original.events.slice(1));
  assert.equal(saved.start, '2027-07-23');
  assert.ok(propose(original, 'summerBreak', { id: 'grade', start: saved.start, end: saved.end }).error);
  assert.ok(propose(original, 'winterBreak', { id: saved.id, start: saved.start, end: saved.end }).error);
});

test('일반 일정 편집도 같은 방학 경계를 사용하면서 입력한 제목과 식별자를 유지한다', () => {
  const year = schoolYear();
  const fields = {createId:'school-summer', start:'2027-07-19', end:'2027-08-22', title:'우리 학교 여름방학'};
  const created = propose(year, 'summerBreak', fields).plan;
  assert.equal(created.events[0].id, fields.createId);
  assert.equal(created.events[0].title, fields.title);
  assert.equal(created.secondTerm, '2027-08-23');
  assert.ok(propose(created, 'summerBreak', {...fields, start:'2027-07-10', end:'2027-07-11'}).error);
  const renamed = propose(created, 'summerBreak', {...fields, id:fields.createId, title:'전교 여름방학'}).plan;
  assert.equal(renamed.events[0].title, '전교 여름방학');
  assert.equal(renamed.secondTerm, created.secondTerm);
});

test('다른 방학과 새로 겹치는 날짜를 막고 이미 겹친 옛 기간을 줄일 수 있다', () => {
  const original = schoolYear();
  const first = closed('a', '첫 여름방학', '2027-07-12', '2027-07-23', { category: 'summerBreak' });
  const second = closed('b', '둘째 여름방학', '2027-07-20', '2027-07-28', { category: 'summerBreak' });
  original.events = [first, second];
  assert.ok(propose(original, 'summerBreak', { id: 'a', start: first.start, end: '2027-07-21' }).plan);
  assert.ok(propose(original, 'summerBreak', { id: 'a', start: first.start, end: '2027-07-25' }).error);
  assert.ok(propose(original, 'winterBreak', { start: '2027-07-23', end: '2027-07-23' }).error);
  assert.equal(propose(original, 'summerBreak', { start: '2027-07-29', end: '2027-07-30' }).plan.events.length, 3);
  assert.ok(propose(original, 'summerBreak', { start: '2027-08-01' }).error);
});

test('방학 주말과 공휴일은 한 번만 공제하고 수업 변경 충돌을 검증한다', () => {
  const original = schoolYear();
  original.events = [closed('holiday-0816', '대체공휴일', '2027-08-16', '2027-08-16')];
  const fields = { start: '2027-08-13', end: '2027-08-17' };
  const edited = propose(original, 'summerBreak', fields).plan;
  assert.deepEqual(edited, propose(original, 'summerBreak', fields).plan);
  assert.equal(original.events.length, 1);
  for (const grade of edited.grades) {
    const before = E.summarize(original, grade.id);
    const after = E.summarize(edited, grade.id);
    const days = [fields.start, fields.end].map(date => E.resolveDay(original, grade.id, date));
    assert.equal(before.annual.schoolDays - after.annual.schoolDays, 2);
    assert.equal(before.annual.periods - after.annual.periods, days.reduce((sum, day) => sum + day.lessons.length, 0));
  }
  original.events.push({ id:'trip', title:'수학여행', scope:'grade', target:6, type:'length', periods:5,
    start:fields.end, end:fields.end });
  assert.match(propose(original, 'summerBreak', fields).error, /6학년/);
});
