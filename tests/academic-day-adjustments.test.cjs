const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../dist/academic-engine.js');
const {prepare} = require('../dist/academic-grades.js');
require('../dist/academic-report.js');

const date = '2027-04-05'; // Monday
const event = (id, type, details) => ({id, title:id, type, scope:'school', start:date, end:date, ...details});
const day = (plan, grade) => E.resolveDay(plan, 'grade-'+grade, date);

test('감축은 각 학년의 해당 주 교시 수를 따라가고 연간 시수만 바꾼다', () => {
  const plan = prepare(E.createYear(2027));
  plan.gradeHours = {base:{3:[5]}, weeks:{[date]:{1:[3]}}};
  const grades = [1, 3, 6];
  const before = grades.map(grade=>E.summarize(plan,'grade-'+grade).annual);
  const cut = event('단축', 'length', {delta:-1});
  assert.equal(E.validateEvent(plan,cut),null);
  plan.events.push(cut);
  assert.deepEqual(grades.map(grade=>day(plan,grade).lessons.length),[2,4,5]);
  for (const [i, grade] of grades.entries()) {
    const after=E.summarize(plan,'grade-'+grade).annual;
    assert.equal(after.schoolDays,before[i].schoolDays);
    assert.equal(after.periods,before[i].periods-1);
  }
  plan.gradeHours.weeks[date][1] = [4];
  assert.equal(day(plan,1).lessons.length,3);
  assert.equal(globalThis.AcademicReport.eventMode(cut),'1차시 감축');
});

test('선택 학년의 증배 교시는 미배정이고 행사 과목을 추가 배당할 수 있다', () => {
  const plan = prepare(E.createYear(2027));
  plan.gradeHours = {base:{2:[null,3]}, weeks:{}};
  plan.grades[1].versions[0].week[1] = ['korean','math','math','creative'].map(subjectId=>({subjectId}));
  plan.events.push(event('교환', 'weekday', {weekday:1}));
  const extra = event('증배', 'length', {scope:'grades',target:[2,4],delta:1});
  assert.equal(E.validateEvent(plan,extra),null);
  plan.events.push(extra);
  assert.deepEqual(day(plan,2).lessons.map(lesson=>lesson.subjectId),['korean','math','math',null]);
  assert.ok(day(plan,2).lessons[3].eventIds.includes('증배'));
  assert.equal(day(plan,6).lessons.length,E.makeWeek(6)[1].length);
  assert.equal(day(plan,4).lessons.length,E.makeWeek(4)[1].length+1);
  const assign = event('체험', 'replace', {scope:'grade',target:2,fromPeriod:4,toPeriod:4,subjectId:'creative'});
  assert.equal(E.validateEvent(plan,assign),null);
  plan.events.push(assign);
  assert.equal(day(plan,2).lessons[3].subjectId,'creative');
  assert.equal(globalThis.AcademicReport.eventMode(extra),'1차시 증배');
});

test('0교시·상한 초과·다른 조정과 충돌을 안내하고 기존 고정 교시는 유지한다', () => {
  const plan = prepare(E.createYear(2027));
  for (const delta of [-4,5,0,0.5,'1']) {
    assert.equal(typeof E.validateEvent(plan,event('검사','length',{delta})),'string');
  }
  assert.match(E.validateEvent(plan,event('검사','length',{delta:-4})),/1학년.*0교시/);
  const fixed = event('고정','length',{periods:3});
  plan.events.push(fixed);
  assert.equal(day(plan,6).lessons.length,3);
  assert.match(E.validateEvent(plan,event('추가','length',{delta:1})),/서로 다르게/);
  assert.equal(E.validateEvent(plan,{...fixed, title:'이름 변경'}),null);
  assert.equal(globalThis.AcademicReport.eventMode(fixed),'3교시 운영');
  plan.events = [event('공휴일','closed',{})];
  const closed = event('재량','closed',{scope:'grades',target:[1,6],category:'discretionary'});
  assert.equal(E.validateEvent(plan,closed),null);
  const before = E.summarize(plan,'grade-1').annual;
  plan.events.push(closed);
  assert.deepEqual(E.summarize(plan,'grade-1').annual,before);
  assert.match(E.validateEvent(plan,event('정규 수업 연장','length',{delta:1})),/휴업일/);
});

const periodPlan = (id, gradePeriods, extra = {}) => event(id, 'length', {
  category:'adjustmentPeriod', scope:'grades', target:Object.keys(gradePeriods).map(Number),
  gradePeriods, end:'2027-04-16', ...extra
});

test('조정기의 학년별 요일 시수는 기간 중 실제 수업일에만 학기·연간 합계에 반영된다', () => {
  const plan = prepare(E.createYear(2027));
  plan.secondTerm = '2027-04-12';
  plan.gradeHours = {base:{1:[4,4,4,4,4]}, weeks:{[date]:{1:[3,4,5,4,4]}}};
  plan.grades[0].versions[0].week[0] = Array.from({length:5},()=>({subjectId:'math'}));
  const holiday = event('재량휴업일','closed',{start:'2027-04-09',end:'2027-04-09',scope:'grades',target:[1]});
  const saturday = event('토요수업','open',{start:'2027-04-10',end:'2027-04-10'});
  plan.events.push(holiday,saturday);
  const before = E.summarize(plan,'grade-1');
  const schedule = periodPlan('적응기',{1:[5,null,3,null,3],5:[4,null,null,null,3]});
  assert.equal(E.validateEvent(plan,schedule),null);
  plan.events.push(schedule);
  const at = (grade,iso) => E.resolveDay(plan,'grade-'+grade,iso);
  const firstMonday = at(1,date);
  assert.deepEqual(firstMonday.lessons.map(p=>p.subjectId),['math','math','math',null,null]);
  assert.ok(firstMonday.lessons[4].eventIds.includes(schedule.id));
  assert.equal(at(5,date).lessons.length,4);
  assert.equal(at(6,date).lessons.length,6);
  assert.equal(at(1,'2027-04-07').lessons.length,3);
  assert.equal(at(1,'2027-04-13').hoursSource,'grade');
  assert.equal(at(1,'2027-04-09').open,false);
  assert.equal(at(5,'2027-04-09').lessons.length,3);
  for (const [g,iso] of [[1,'2027-04-06'],[1,'2027-04-09'],[1,'2027-04-10'],[1,'2027-04-18'],[6,date],[1,'2027-04-19']]) {
    assert.ok(!at(g,iso).events.some(e=>e.id===schedule.id));
  }
  const after = E.summarize(plan,'grade-1');
  // Week 1's Monday and Wednesday offset; week 2's three adjustments net −1.
  assert.deepEqual(after.terms.map((term,i)=>term.periods-before.terms[i].periods),[0,-1]);
  assert.equal(after.annual.periods,before.annual.periods-1);
  assert.equal(after.annual.schoolDays,before.annual.schoolDays);
  const extraHoliday = event('임시휴업','closed',{});
  assert.equal(E.validateEvent(plan,extraHoliday),null);
  plan.events.push(extraHoliday);
  assert.equal(at(1,date).lessons.length,0);
  assert.ok(!at(1,date).events.some(e=>e.id===schedule.id));
});

test('하루 시수 예외가 조정기보다 우선하며, 예외를 지울 때 드러나는 중복도 확인한다', () => {
  const plan = prepare(E.createYear(2027));
  const period = periodPlan('단축기',{1:[3,null,null,null,null]},{end:date});
  const overlap = periodPlan('다른 조정',{1:[4,null,null,null,null]},{end:date});
  const override = event('학년 행사 당일 5교시','length',{scope:'grade',target:1,periods:5});
  plan.events.push(period);
  assert.match(E.validateEvent(plan,overlap),/서로 다르게/);
  assert.equal(E.validateEvent(plan,override),null);
  plan.events.push(override);
  assert.equal(day(plan,1).lessons.length,5);
  assert.ok(!day(plan,1).events.includes(period));
  assert.equal(E.validateEvent(plan,overlap),null);
  plan.events.push(overlap);
  assert.match(E.validateRemoval(plan,override.id),/서로 다르게/);
  plan.events = [period, event('휴업','closed',{})];
  assert.equal(E.validateEvent(plan,overlap),null);
  plan.events.push(overlap);
  assert.match(E.validateEvent(plan,event('수업 재개','open',{})),/서로 다르게/);
  assert.match(E.validateRemoval(plan,'휴업'),/서로 다르게/);
});

test('기간 교시 입력은 대상 학년별 월~금 다섯 칸과 유효한 정수만 허용한다', () => {
  const plan = prepare(E.createYear(2027));
  const valid = periodPlan('기간',{1:[1,10,null,null,null]});
  for (const row of [[], [4,5], [null,null,null,null,null], [0,null,null,null,null], [11,null,null,null,null],
    ['4',null,null,null,null], [2.5,null,null,null,null], [4,,null,null,null]]) {
    assert.equal(typeof E.validateEvent(plan,{...valid,gradePeriods:{1:row}}),'string');
  }
  for (const changes of [{scope:'school'}, {target:[]}, {target:[2]}, {target:[1,2]}, {periods:4}, {delta:-1}]) {
    assert.equal(typeof E.validateEvent(plan,{...valid,...changes}),'string');
  }
  assert.equal(E.validateEvent(plan,valid),null);
});

test('당일 상대 증감은 기간 시수에서 계산하고 새 교시는 미배정으로 남긴다', () => {
  const plan = prepare(E.createYear(2027));
  plan.gradeHours = {weeks:{[date]:{5:[6]}}};
  plan.grades[4].versions[0].week[0] = Array.from({length:6},()=>({subjectId:'math'}));
  const cut = periodPlan('단축기',{5:[4,null,null,null,null]});
  const extra = event('당일 증배','length',{scope:'grade',target:5,delta:1});
  plan.events = [cut];
  const previous = E.summarize(plan,'grade-5');
  assert.equal(E.validateEvent(plan,extra),null);
  for (const order of [[cut,extra],[extra,cut]]) {
    plan.events = order;
    const resolved = day(plan,5);
    assert.deepEqual(resolved.lessons.map(lesson=>lesson.subjectId),['math','math','math','math',null]);
    assert.deepEqual(resolved.lessons[4].eventIds,[extra.id]);
    assert.deepEqual(new Set(resolved.events.map(e=>e.id)),new Set([cut.id,extra.id]));
    assert.equal(E.summarize(plan,'grade-5').terms[0].periods,previous.terms[0].periods+1);
  }
  const other = periodPlan('다른 기간',{5:[3,null,null,null,null]});
  assert.match(E.validateEvent(plan,other),/서로 다르게/);
  const equal = periodPlan('같은 기간 시수',{5:[4,null,null,null,null]});
  assert.equal(E.validateEvent(plan,equal),null);
  plan.events.push(equal);
  assert.equal(day(plan,5).lessons.length,5);
  plan.events = [cut];
  assert.match(E.validateEvent(plan,{...extra,delta:-4}),/4교시.*0교시/);
  plan.events.push({...extra,delta:-1});
  assert.equal(day(plan,5).lessons.length,3);
  plan.events = [periodPlan('기간 증배',{5:[7,null,null,null,null]}),extra];
  assert.deepEqual(day(plan,5).lessons.slice(6).map(lesson=>[lesson.subjectId,...lesson.eventIds]),
    [[null,'기간 증배'],[null,extra.id]]);
});
