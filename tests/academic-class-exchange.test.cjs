const test=require('node:test');
const assert=require('node:assert/strict');
const E=require('../dist/academic-engine.js');
const {prepare}=require('../dist/academic-grades.js');
const {propose}=require('../dist/academic-class-exchange.js');

const a={id:'a',grade:4,name:'4학년 1반'},b={id:'b',grade:4,name:'4학년 2반'};
const swap={first:{day:0,period:1},second:{day:2,period:2}};
const yearStart='2027-03-01',second='2027-08-23';
const english={subjectId:'english',teacherId:'t',roomId:'en-room'},math={subjectId:'math'};
const version=(from,other=math)=>({from,week:[[english],[],[null,other],[],[]]});
function setup() {
  const plan=prepare({...E.createYear(2027),secondTerm:second,schoolClasses:[a,b]});
  plan.grades[3].versions=[version(yearStart),version('2027-09-01',{subjectId:'social'})];
  return plan;
}
function week(plan,cls,date) {return E.effectiveVersion({versions:E.classVersions(plan,cls)},date).week;}

test('선택 학급·학기에만 모든 적용일의 교시·담당자·특별실을 함께 교환하며 학년 변경을 상속한다',()=>{
  const plan=setup();
  const {plan:next,changes}=propose(plan,a,2,swap);
  assert.deepEqual(changes.map(row=>row.from),[second,second,'2027-09-01','2027-09-01']);
  assert.deepEqual(week(next,a,'2027-07-01'),week(plan,a,'2027-07-01'));
  assert.deepEqual(week(next,b,second),week(plan,b,second));
  assert.deepEqual(week(next,a,second)[2][1],english);
  assert.deepEqual(week(next,a,second)[0][0],math);
  assert.deepEqual(week(next,a,'2027-09-02')[0][0],{subjectId:'social'});
  assert.equal(E.resolveDay(next,'a','2027-08-23').lessons[0].subjectId,'math');
  const revised=JSON.parse(JSON.stringify(next));
  revised.grades[3].versions[0].week[2][1]={subjectId:'science'};
  assert.equal(week(revised,a,second)[0][0].subjectId,'science');
  const counts=week=>week.flat().filter(Boolean).map(cell=>cell.subjectId).sort();
  assert.deepEqual(counts(week(next,a,second)),counts(week(plan,a,second)));
  assert.equal(plan.classPlans,undefined);
  const reset=propose(next,a,2,null).plan;
  assert.deepEqual(week(reset,a,second),week(plan,a,second));
  assert.equal(reset.classPlans.a,undefined);
});

test('기존 학급 개별 시간표와 다른 학기 교환은 원복해도 유지한다',()=>{
  const plan=setup();
  plan.classPlans={a:{...a,versions:[version(yearStart,{subjectId:'art'})],term1Targets:{english:20}}};
  const first=propose(plan,a,1,swap).plan;
  const both=propose(first,a,2,swap).plan;
  const keepFirst=propose(both,a,2,null).plan;
  assert.equal(week(keepFirst,a,yearStart)[0][0].subjectId,'art');
  assert.equal(week(keepFirst,a,second)[0][0].subjectId,'english');
  assert.deepEqual(keepFirst.classPlans.a,first.classPlans.a);
  assert.deepEqual(propose(keepFirst,a,1,null).plan.classPlans.a,plan.classPlans.a);
  assert.ok(propose(plan,a,2,{first:swap.first,second:swap.first}).error);
  assert.ok(propose(plan,a,2,{...swap,first:{day:0,period:10}}).error);
});
