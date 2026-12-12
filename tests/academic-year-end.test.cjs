const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../dist/academic-engine.js');
const {prepare} = require('../dist/academic-grades.js');
const Y = require('../dist/academic-year-end.js');

const finish = {mode:'finish', closing:'2027-01-11', graduation:'2027-01-08'};
const returning = {mode:'return', winterStart:'2026-12-24', reopening:'2027-02-01', closing:'2027-02-05', graduation:'2027-02-04'};
const fresh = () => prepare(E.createYear(2026));
const day = (plan, grade, date) => E.resolveDay(plan, 'grade-'+grade, date);
const role = (plan, name) => plan.events.find(e => e.yearEndRole === name);
const event = (id, type, start, extra = {}) => ({id, type, title:id, start, end:start, scope:'school', ...extra});

test('종업일·졸업일 당일 수업을 포함하고 먼저 마친 학년만 다음 날부터 쉰다', () => {
  const source = fresh();
  const plan = Y.propose(source, finish).plan;
  assert.equal(source.events.length, 0);
  assert.equal(Y.configured(plan), true);
  assert.equal(role(plan,'graduation').target, 6);
  assert.deepEqual(role(plan,'closing').target, [1,2,3,4,5]);
  assert.equal(day(plan,6,finish.graduation).open,true);
  assert.equal(day(plan,1,finish.closing).open,true);
  assert.equal(day(plan,6,finish.closing).open,false);
  assert.equal(day(plan,1,'2027-01-12').lessons.length,0);
  const after = E.summarize(plan,'grade-1');
  assert.equal(after.months['2027-02'].schoolDays,0);
  assert.equal(after.months['2027-02'].periods,0);
  assert.deepEqual(Y.propose(plan,Y.read(plan)).plan,plan);
  const both = Y.propose(plan,{...finish,closing:finish.graduation}).plan;
  assert.equal(role(both,'earlyBreak'),undefined);
  assert.equal(day(both,4,finish.graduation).open,true);
  assert.equal(day(both,4,finish.closing).open,false);
  const laterGraduation = Y.propose(both,{mode:'finish',closing:finish.graduation,graduation:finish.closing}).plan;
  assert.equal(day(laterGraduation,2,finish.closing).open,false);
  assert.equal(day(laterGraduation,6,finish.closing).open,true);
});

test('겨울방학을 마치고 개학한 주에는 학년별 마지막 수업일까지 실제 요일 시수가 반영된다', () => {
  const source = fresh();
  source.events = [event('행사 감축', 'length', returning.graduation, {periods:2,scope:'grade',target:6}),
    event('재량휴업', 'closed', '2027-02-02')];
  const plan = Y.propose(source,returning).plan;
  assert.equal(day(plan,1,'2026-12-24').open,false);
  assert.equal(day(plan,5,'2027-01-29').open,false);
  assert.equal(day(plan,5,returning.reopening).open,true);
  assert.equal(day(plan,5,'2027-02-02').open,false);
  assert.equal(day(plan,6,returning.graduation).lessons.length,2);
  assert.equal(day(plan,6,returning.closing).open,false);
  assert.equal(day(plan,5,returning.closing).open,true);
  assert.equal(E.summarize(plan,'grade-6').months['2027-02'].schoolDays,3);
  assert.equal(E.summarize(plan,'grade-5').months['2027-02'].schoolDays,4);
  assert.equal(day(plan,5,'2027-02-08').open,false);
  assert.match(Y.propose(plan,finish).error,/행사 감축/);
  const clean = Y.propose(fresh(),returning).plan;
  assert.deepEqual(Y.propose(clean,finish).plan,Y.propose(fresh(),finish).plan);
});

test('연결한 기존 방학의 제목과 식별자를 보존하고 해제 시 원본만 복원한다', () => {
  const source = fresh();
  const saved = event('w','closed','2026-12-28',{end:'2027-01-20',title:'우리 학교 겨울방학',category:'winterBreak',memo:'기존 메모'});
  const special = event('grade-only','closed','2026-12-29',{title:'겨울방학',scope:'grade',target:3,category:'winterBreak'});
  source.events = [special,saved,event('trip','note','2027-01-03')];
  assert.match(Y.propose(source,returning).error,/선택해 연결/);
  const plan = Y.propose(source,{...returning,winterEventId:'w'}).plan;
  const winter = role(plan,'winter');
  assert.equal(winter.id,'w');
  assert.equal(winter.title,saved.title);
  assert.equal(winter.end,'2027-01-31');
  assert.equal(winter.memo,saved.memo);
  assert.deepEqual(winter.yearEndOriginal,saved);
  assert.deepEqual(Y.propose(plan,Y.read(plan)).plan,plan);
  const cleared = Y.propose(plan,{mode:'none'}).plan;
  assert.equal(Y.configured(cleared),false);
  assert.deepEqual(cleared.events.toSorted((a,b)=>a.id.localeCompare(b.id)),source.events.toSorted((a,b)=>a.id.localeCompare(b.id)));
  assert.equal(plan.events.find(e=>e.id==='w').end,'2027-01-31');
  assert.ok(Y.propose(source,{...returning,winterEventId:'grade-only'}).error);
});

test('학기 경계·주말·기존 휴업일·학년말 수업 지정의 충돌 날짜와 학년을 알린다', () => {
  const source = fresh();
  assert.ok(Y.propose(source,{...returning,closing:'2027-01-29'}).error);
  assert.match(Y.propose(source,{...returning,winterStart:source.secondTerm}).error,/2학기 수업/);
  assert.ok(Y.propose(source,{...returning,reopening:returning.winterStart}).error);
  assert.ok(Y.propose(source,{...returning,graduation:'2027-03-01'}).error);
  assert.match(Y.propose(source,{...finish,graduation:'2027-01-09'}).error,/6학년.*주말/);
  source.events = [event('공휴일','closed',returning.reopening)];
  assert.match(Y.propose(source,returning).error,/개학일.*공휴일/);
  source.events.push(event('보강','open',returning.reopening));
  const plan = Y.propose(source,returning).plan;
  assert.equal(Y.validate(plan),null);
  const shiftedBreak = plan.events.map(e => e.yearEndRole === 'winter' ? {...e, end:'2027-01-25'} : e);
  assert.match(Y.validate({...plan,events:shiftedBreak}),/학년말 설정/);
  assert.ok(Y.validate({...plan,secondTerm:'2027-02-03'}));
  const opening = event('토요 보강','open','2027-02-06',{scope:'grade',target:6});
  assert.match(Y.validate({...plan,events:[...plan.events,opening]}),/2027-02-06.*6학년.*토요 보강/);
  const closing = event('학교장재량휴업','closed',returning.closing,{scope:'grade',target:3});
  assert.match(Y.validate({...plan,events:[...plan.events,closing]}),/3학년.*종업일.*학교장재량휴업/);
  assert.equal(Y.validate(fresh()),null);
});

test('기존 겨울방학은 두 학년말 방식 사이를 옮겨도 한 번만 집계되고 해제하면 복원된다', () => {
  const source = fresh();
  const saved = event('vacation', 'closed', '2026-12-28', {
    title:'겨울방학', category:'winterBreak', end:'2027-01-20', memo:'원래 일정'
  });
  source.events.push(saved);
  assert.match(Y.propose(source, finish).error, /이 방학을 연결/);
  const completed = Y.propose(source, {...finish,winterEventId:saved.id}).plan;
  assert.equal(Y.read(completed).winterEventId, saved.id);
  assert.equal(role(completed, 'finalBreak').start, '2027-01-12');
  assert.deepEqual(role(completed, 'finalBreak').yearEndOriginal, saved);
  assert.equal(day(completed, 1, '2027-01-07').open, true);
  const reopened = Y.propose(completed, {...returning,winterEventId:saved.id}).plan;
  assert.equal(role(reopened, 'winter').id, saved.id);
  assert.equal(day(reopened, 1, returning.reopening).open, true);
  assert.deepEqual(Y.propose(reopened, {...finish,winterEventId:saved.id}).plan, completed);
  assert.deepEqual(Y.propose(completed, {mode:'none'}).plan.events, [saved]);
  assert.deepEqual(Y.propose(reopened, {mode:'none'}).plan.events, [saved]);
});

test('학년말 휴업은 종업·졸업 순서에 따라 해당 학급의 대체 행사만 차단하고 단축기는 건너뛴다', () => {
  const source=fresh();
  source.schoolClasses=[{id:'c4',name:'4학년 1반',grade:4},{id:'c6',name:'6학년 1반',grade:6}];
  const trip=event('체험학습','replace',finish.closing,
    {scope:'class',target:'c4',fromPeriod:1,toPeriod:1,subjectId:'creative'});
  const short=event('단축기','length',finish.closing,
    {scope:'grades',target:[4],end:'2027-01-15',category:'adjustmentPeriod',gradePeriods:{4:[4,4,4,4,4]}});
  const plan=Y.propose({...source,events:[short,trip]},finish).plan;
  assert.equal(Y.validate(plan),null);
  assert.equal(E.resolveDay(plan,'c4',finish.closing).lessons.length,4);
  assert.equal(E.resolveDay(plan,'c4','2027-01-12').lessons.length,0);
  assert.match(Y.propose({...source,events:[{...trip,target:'c6'}]},finish).error,/2027-01-11.*6학년 1반.*체험학습/);
  assert.match(Y.propose({...source,events:[{...trip,start:'2027-01-12',end:'2027-01-12'}]},finish).error,
    /2027-01-12.*4학년 1반.*체험학습/);
});
