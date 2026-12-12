const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../dist/academic-engine.js');
const G = require('../dist/academic-grades.js');
const Y = require('../dist/academic-year-end.js');
const R = require('../dist/academic-year-ranges.js');
const fresh = () => G.prepare(E.createYear(2027));
const day = (plan, date, grade = 1) => E.resolveDay(plan,'grade-'+grade,date);
const closed = (id, start, end, extra = {}) => ({
  id,title:'여름방학',category:'summerBreak',scope:'school',type:'closed',start,end,...extra
});
const ranges = plan => ({...R.read(plan),
  term1Start:'2027-03-04',term1End:'2027-07-19',summerStart:'2027-07-22',summerEnd:'2027-08-17',
  term2Start:'2027-08-24',term2End:'2027-12-22',winterStart:'2027-12-24',winterEnd:'2028-01-27'
});
function saved(source,draft) {
  const result = R.propose(source,draft);
  assert.equal(result.error,undefined);
  return result.plan;
}

test('1학기만 먼저 저장하면 시작 전과 여름 사이의 평일을 여섯 학년 시수에서 제외한다', () => {
  const source = fresh();
  const draft = {...R.read(source),term1Start:'2027-03-04',term1End:'2027-07-19'};
  const next = saved(source,draft);
  assert.deepEqual(R.read(next),draft);
  assert.equal(source.yearRanges,undefined);
  assert.equal(source.events.length,0);
  for (const grade of next.grades) {
    const summary = E.summarize(next,grade.id);
    assert.equal(day(next, '2027-03-03',grade.grade).lessons.length,0);
    assert.ok(day(next,'2027-03-04',grade.grade).lessons.length);
    assert.ok(day(next,'2027-07-19',grade.grade).lessons.length);
    assert.equal(day(next,'2027-07-20',grade.grade).open,false);
    assert.equal(summary.terms[0].schoolDays,98);
  }
});

test('네 개 기간과 방학 후 등교의 모든 경계 및 개별 학년 졸업 이후를 구분한다', () => {
  const source = fresh();
  const draft = {...ranges(source),mode:'return',reopening:'2028-02-01',closing:'2028-02-04',graduation:'2028-02-03'};
  const next = saved(source,draft);
  for (const date of ['2027-07-20','2027-07-22','2027-08-18','2027-12-23','2027-12-24','2028-01-28','2028-01-31','2028-02-07']) {
    assert.equal(day(next,date).open,false,date);
  }
  for (const date of ['2027-08-24','2027-12-22','2028-02-01','2028-02-03','2028-02-04']) assert.equal(day(next,date).open,true,date);
  assert.equal(day(next,'2028-02-04',6).open,false);
  assert.equal(E.summarize(next,'grade-6').months['2028-02'].schoolDays,3);
  assert.equal(E.summarize(next,'grade-1').months['2028-02'].schoolDays,4);
  assert.deepEqual(saved(next,R.read(next)),next);
  assert.equal(R.validate(next),null);
});

test('겨울 전에 학년을 마치거나 아직 학년말을 정하지 않은 두 경우를 별도 계산한다', () => {
  const source = fresh();
  const d = {...ranges(source),mode:'finish',closing:'2027-12-22',graduation:'2027-12-21'};
  const next = saved(source,d);
  assert.equal(day(next,'2027-12-22',6).open,false);
  assert.equal(day(next,'2027-12-22').open,true);
  for (const date of ['2027-12-23','2027-12-24','2028-02-01']) assert.equal(day(next,date).open,false);
  const noReturn = saved(source,ranges(source));
  assert.equal(day(noReturn,'2028-02-01').open,false);
  const winterOnly = saved(source,{...R.read(source),winterStart:d.winterStart,winterEnd:d.winterEnd});
  assert.equal(day(winterOnly,'2028-01-28').open,true);
});

test('옛 분할 방학 사이의 등교일과 개별 방학·행사의 식별자·추가 속성을 유지한다', () => {
  const source = fresh();
  source.events = [closed('first','2027-07-22','2027-07-26',{memo:'임시'}),closed('second','2027-08-02','2027-08-17'),
    {id:'note',title:'교육행사',type:'note',scope:'school',start:'2027-07-28'}];
  const d = R.read(source);
  const next = saved(source,{...d,summerStart:'2027-07-21',term1End:'2027-07-20',summerEnd:'2027-08-18'});
  assert.equal(next.events.find(e => e.id === 'first').memo,'임시');
  assert.equal(next.events.find(e => e.id === 'second').end,'2027-08-18');
  assert.equal(day(next,'2027-07-28').open,true);
  assert.equal(day(next,'2027-07-28').events[0].id,'note');
  assert.match(R.propose(source,{...d,summerStart:'2027-08-05'}).error,/분할/);
});

test('기존 학년말을 읽기만 할 때 원본을 보존하고 명시 기간으로 전환할 때 행사를 한 번만 등록한다', () => {
  const source = Y.propose(fresh(),{mode:'finish',closing:'2027-12-22',graduation:'2027-12-21'}).plan;
  const reference = structuredClone(source);
  const d = R.read(source);
  assert.deepEqual(source,reference);
  assert.equal(d.winterStart,'2027-12-23');
  const next = saved(source,d);
  assert.equal(next.events.filter(e => e.category === 'graduation').length,1);
  assert.equal(next.events.find(e => e.yearRangeRole === 'winterBreak').id,source.events.find(e => e.yearEndRole === 'finalBreak').id);
  assert.equal(next.events.some(e => e.yearEndRole),false);
  assert.equal(day(next,'2028-01-03').open,false);
});

test('날짜 역전·휴업일 종업·수업 일정 충돌은 저장 전 검사하고 원본을 보존한다', () => {
  const source = fresh(), d = ranges(source);
  assert.match(R.propose(source,{...d,term1End:'2027-09-03'}).error,/여름방학/);
  assert.match(R.propose(source,{...d,mode:'return',reopening:d.winterEnd,closing:'2028-02-03',graduation:'2028-02-03'}).error,/개학일/);
  const next = saved(source,{...d,mode:'return',reopening:'2028-02-01',closing:'2028-02-03',graduation:'2028-02-03'});
  const alter = {id:'trip',title:'행사',type:'open',scope:'school',start:'2028-01-31'};
  assert.match(R.validate({...next,events:[...next.events,alter]}),/행사.*개학 전/);
  const holiday = closed('h','2028-02-03','2028-02-03',{category:'general',title:'재량휴업'});
  assert.match(R.validate({...next,events:[...next.events,holiday]}),/종업식.*수업일/);
  assert.equal(source.events.length,0);
});

test('2학기 시작일을 나중에 정해도 확정된 1학기 수업일은 1학기 시수에만 집계한다', () => {
  const source = fresh();
  const draft = {...R.read(source),term1End:'2027-09-10',term2Start:''};
  const next = saved(source,draft);
  assert.equal(R.read(next).term2Start,'');
  assert.equal(day(next,'2027-09-10').term,1);
  assert.equal(day(next,'2027-09-10').open,true);
  assert.equal(next.secondTerm,'2027-09-11');
  assert.match(R.propose(source,{...draft,term1End:'2028-02-29'}).error,/2학기 시작일/);
});

test('방학 한쪽 경계만 정한 날과 학기 사이 휴업 기간을 구분한다', () => {
  const source = fresh();
  const draft = {...R.read(source),term1End:'2027-07-19',summerStart:'2027-07-22',winterStart:'2027-12-24'};
  const next = saved(source,draft);
  const summer = next.events.find(e => e.yearRangeRole === 'summerBreak');
  assert.equal(summer.start,summer.end);
  assert.equal(R.read(next).summerEnd,'');
  assert.equal(day(next,'2027-07-23').events[0].yearRangeRole,'beforeTerm2');
  assert.equal(day(next,'2027-08-24').open,true);
  assert.equal(day(next,'2027-12-27').open,true);
});

test('여름방학과 특정 반의 대체 행사는 입력 순서와 관계없이 충돌하고 원본을 보존한다', () => {
  const source=fresh();
  source.schoolClasses=[{id:'c',grade:4,name:'4학년 1반'}];
  const trip={id:'trip',title:'체험학습',type:'replace',scope:'class',target:'c',start:'2027-07-23',
    fromPeriod:1,toPeriod:1,subjectId:'creative'};
  const summer=ranges(source);
  const vacation=saved(source,summer);
  assert.match(E.validateEvent(vacation,trip),/2027-07-23.*4학년 1반.*휴업일/);
  assert.equal(E.validateEvent(source,trip),null);
  source.events.push(trip);
  const before=structuredClone(source);
  assert.match(R.propose(source,summer).error,/2027-07-23.*4학년 1반.*체험학습.*여름방학/);
  assert.deepEqual(source,before);
  assert.equal(E.resolveDay(source,'c',trip.start).lessons[0].subjectId,'creative');
});

test('학년별 조정 기간은 방학 중 적용되지 않으며 무관한 날짜의 안내 일정도 저장할 수 있다', () => {
  const source=fresh(), summer={...ranges(source),term1End:'2027-07-21'};
  const adjustment={id:'short',title:'단축기',type:'length',category:'adjustmentPeriod',
    scope:'grades',target:[4],gradePeriods:{4:[4,4,4,4,4]},start:'2027-07-19',end:'2027-07-23'};
  const vacation=saved(source,summer);
  assert.equal(E.validateEvent(vacation,adjustment),null);
  const adjusted={...vacation,events:[...vacation.events,adjustment]};
  assert.equal(day(adjusted,'2027-07-20',4).lessons.length,4);
  assert.equal(day(adjusted,'2027-07-22',4).lessons.length,0);
  assert.equal(Y.validate(adjusted),null);
  const note={id:'note',title:'안내',scope:'school',type:'note',start:'2027-04-15'};
  assert.equal(Y.validate({...adjusted,events:[...adjusted.events,note]},adjusted),null);
  assert.equal(R.propose({...source,events:[adjustment]},summer).error,undefined);
  const explicit={id:'day',title:'행사 감축',scope:'grade',target:4,type:'length',start:'2027-07-23',periods:4};
  assert.match(R.propose({...source,events:[explicit]},summer).error,/행사 감축.*여름방학/);
});

test('저장돼 있던 방학 충돌은 별도로 진단하되 무관한 달력 편집을 막지 않고 새 충돌은 거부한다', () => {
  const source=fresh();
  const plan=saved(source,{...ranges(source),term2Start:'2027-08-18'});
  const old={id:'old',title:'기존 등교',scope:'grade',target:4,type:'open',start:'2027-07-23'};
  plan.events.push(old);
  assert.match(Y.validate(plan),/기존 등교/);
  const note={id:'info',title:'안내',scope:'school',type:'note',start:'2027-04-15'};
  assert.equal(Y.validate({...plan,events:[...plan.events,note]},plan),null);
  assert.equal(R.propose(plan,{...R.read(plan),winterStart:'2027-12-27'}).error,undefined);
  const added={...old,id:'new',title:'추가 등교',start:'2027-07-26'};
  assert.match(Y.validate({...plan,events:[...plan.events,added]},plan),/추가 등교/);
  const trip={...old,id:'trip',title:'체험학습',type:'replace',start:'2027-08-17',end:'2027-08-18',
    fromPeriod:1,toPeriod:1,subjectId:'creative'};
  plan.events.push(trip);
  const extended=R.propose(plan,{...R.read(plan),summerEnd:'2027-08-18',term2Start:'2027-08-19'});
  assert.match(extended.error,/2027-08-18.*체험학습/);
});

test('방학 단축으로 서로 다른 조정 교시가 동시에 적용되면 첫 수업일과 학년을 표시한다', () => {
  const source=fresh();
  const plan=saved(source,{...ranges(source),term1End:'2027-07-21'});
  const short={id:'four',title:'4교시 운영',type:'length',category:'adjustmentPeriod',
    scope:'grades',target:[4],gradePeriods:{4:[4,4,4,4,4]},start:'2027-07-19',end:'2027-07-23'};
  const other={...short,id:'three',title:'3교시 운영',gradePeriods:{4:[3,3,3,3,3]},start:'2027-07-22'};
  plan.events.push(short);
  assert.equal(E.validateEvent(plan,other),null);
  plan.events.push(other);
  assert.equal(R.validate(plan),null);
  const draft={...R.read(plan),term1End:'2027-07-22',summerStart:'2027-07-23'};
  assert.match(R.propose(plan,draft).error,/2027-07-22.*4학년.*4교시 운영.*3교시 운영/);
  assert.equal(day(plan,'2027-07-22',4).open,false);
});
