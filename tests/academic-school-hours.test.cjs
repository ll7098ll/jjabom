const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../dist/academic-engine.js');

function fixture() {
  const plan = E.createYear(2027);
  function cls(id,grade) {
    const week = E.makeWeek(grade);
    week[0] = ['math','english','korean','creative'].map(subjectId => ({subjectId}));
    return {id,name:id,grade,versions:[{from:'2027-03-01',week}]};
  }
  plan.classes.push(cls('4-1',4),cls('4-2',4),cls('5-1',5));
  return plan;
}
const count = (plan,id,date) => E.resolveDay(plan,id,date).lessons.length;

test('기본·주별 교시 변경은 기존 충돌과 구별해 새로 발생하는 교시 초과만 차단한다', () => {
  const plan=fixture();
  plan.events.push({id:'old',title:'기존 초과',type:'replace',scope:'class',target:'5-1',
    start:'2027-03-08',fromPeriod:5,toPeriod:5,subjectId:'art'});
  plan.events.push({id:'length',title:'추가 수업',type:'length',scope:'grade',target:4,
    start:'2027-03-08',delta:1});
  const base={4:[10,null,null,null,null]};
  assert.match(E.validateHoursChange(plan,{base}),/2027-03-08.*4-1.*추가 수업.*11교시/);
  assert.equal(E.validateHoursChange(plan,{base,weeks:{'2027-03-08':{4:[4,null,null,null,null]}}}),null);
  plan.events.push({id:'concert',title:'음악회',type:'replace',scope:'grade',target:4,
    start:'2027-03-08',fromPeriod:5,toPeriod:5,subjectId:'music'});
  assert.match(E.validateHoursChange(plan,{weeks:{'2027-03-08':{4:[3,null,null,null,null]}}}),
    /2027-03-08.*4-1.*음악회.*마지막 교시/);
  assert.equal(count(plan,'4-1','2027-03-08'),5);
});

test('학년 기본과 월요일 기준 주 예외가 같은 학년 학급에만 적용되고 원본 교과는 복원된다',() => {
  const plan = fixture(), original = JSON.stringify(plan.classes);
  const annual = E.summarize(plan,'4-1').annual;
  assert.equal(E.mondayOf('2027-03-14'),'2027-03-08');
  plan.gradeHours = {base:{4:[3,null,null,null,null]},weeks:{'2027-03-08':{4:[1,7,null,null,null]}}};
  assert.equal(count(plan,'4-1','2027-03-08'),1);
  assert.equal(count(plan,'4-2','2027-03-08'),1);
  assert.equal(count(plan,'5-1','2027-03-08'),4);
  assert.equal(count(plan,'4-1','2027-03-09'),7);
  assert.equal(count(plan,'4-1','2027-03-15'),3);
  delete plan.gradeHours.weeks['2027-03-08'];
  assert.equal(count(plan,'4-1','2027-03-08'),3);
  assert.equal(JSON.stringify(plan.classes),original);
  delete plan.gradeHours;
  assert.deepEqual(E.summarize(plan,'4-1').annual,annual);
});

test('기간 한정 주간 시수, 수업일·휴업일, 요일 교체와 날짜별 교시 변동을 최종 일정에 반영한다',() => {
  const plan=fixture();
  plan.gradeHours={base:{4:[2,5,null,null,null]},weeks:{'2027-03-08':{4:[0,7,null,null,null]}}};
  const evt=(id,type,start,extra={})=>({id,title:id,type,start,scope:'school',...extra});
  let day=E.resolveDay(plan,'4-1','2027-03-08');
  assert.equal(day.open,true);
  assert.equal(day.hoursSource,'week');
  assert.equal(day.lessons.length,0);
  plan.events.push(evt('휴업','closed','2027-03-09'));
  assert.equal(count(plan,'4-1','2027-03-09'),0);
  plan.events.push(evt('월요일 운영','weekday','2027-03-11',{weekday:0}));
  day=E.resolveDay(plan,'4-1','2027-03-11');
  assert.equal(day.lessons.length,2);
  assert.equal(day.lessons[0].subjectId,'math');
  plan.events.push(evt('단축','length','2027-03-11',{periods:1}));
  assert.equal(count(plan,'4-1','2027-03-11'),1);
  assert.match(E.validateEvent(plan,evt('미술','replace','2027-03-11',{fromPeriod:2,toPeriod:2,subjectId:'art'})),/운영 교시/);
  plan.events.push(evt('토요수업','open','2027-03-13'));
  assert.equal(count(plan,'4-1','2027-03-13'),2);
  assert.equal(E.gradeDayLength(plan,5,0),null);
});

test('연도 경계에 걸친 주도 개별 날짜의 수업으로 집계한다',() => {
  const plan=fixture();
  assert.equal(E.mondayOf('2028-01-01'),'2027-12-27');
  plan.gradeHours={weeks:{'2028-02-28':{4:[2,3,10,10,10]}}};
  const summary=E.summarize(plan,'4-1');
  assert.equal(summary.days.at(-1).date,'2028-02-29');
  assert.equal(summary.days.at(-2).lessons.length,2);
  assert.equal(summary.days.at(-1).lessons.length,3);
});

test('새 학급과 학기 중 변경된 과목표는 같은 학년 운영 교시 수를 공유한다',() => {
  const plan=fixture();
  plan.gradeHours={base:{4:[6,null,null,null,null]}};
  const fresh={id:'4-3',grade:4,name:'4학년 3반',versions:[{from:'2027-03-01',week:E.makeWeek(4)}]};
  plan.classes.push(fresh);
  assert.equal(count(plan,'4-3','2027-03-08'),6);
  const revised=E.makeWeek(4);
  revised[0][0]={subjectId:'art'};
  fresh.versions.push({from:'2027-08-23',week:revised});
  const newDay=E.resolveDay(plan,'4-3','2027-08-23');
  assert.equal(newDay.lessons.length,6);
  assert.equal(newDay.lessons[0].subjectId,'art');
  assert.equal(newDay.lessons[5].subjectId,null);
  assert.equal(E.resolveDay(plan,'4-3','2027-08-16').lessons[0].subjectId,null);
});
