'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
require('../dist/engine.js');
const {generate, validate, validateSchedule, quality, defaultModel} = globalThis.TimetableEngine;

function school(hours = 1) {
  return {
    periods:6,spreadDays:false,
    classes:[{id:'a',name:'3-1'}, {id:'b',name:'3-2'}, {id:'c',name:'4-1'}],
    teachers:[{id:'kim',name:'김교사'},{id:'lee',name:'이교사'}],
    subjects:[{id:'english',name:'영어'}, {id:'science',name:'과학'}],
    rooms:[{id:'lab',name:'과학실'}],
    requirements:[{id:'one',classId:'a',teacherId:'kim',subjectId:'english',hours}]
  };
}
const lock = (slot, requirementId='one') => ({requirementId,slot});
const lesson = (model,slot,id='one') => {
  const {teacherId,classId,subjectId} = model.requirements.find(req => req.id === id);
  return {teacherId,classId,subjectId,...lock(slot,id)};
};
function solved(model) {
  const result = generate(model);
  assert.equal(result.ok,true,result.message);
  assert.equal(validateSchedule(model,result.lessons),null);
  return result.lessons;
}

test('고정 수업은 주당 시수와 시간대 최소 시수에 포함되고 수동 이동 시 누락을 검출한다', () => {
  const m = school(3);
  m.spreadDays = true;
  m.lockedLessons = [lock(1),lock(33)];
  m.timeRules = [{id:'minimum',grade:3,subjectId:'english',mode:'minimum',slots:[1,9],hours:2}];
  const before = structuredClone(m);
  const rows = solved(m);
  assert.deepEqual(rows.map(row=>row.slot),[1,9,33]);
  assert.deepEqual(m,before);
  const moved = rows.map(row=>row.slot===33 ? {...row,slot:25} : row);
  assert.match(validate(m,moved),/고정 수업.*금요일 2교시/);
  assert.match(validateSchedule(m,moved),/고정 수업/);
  assert.equal(validateSchedule({...m,lockedLessons:[]},moved),null);
});

test('존재하지 않는 배정, 중복, 불가 시간, 운영 교시, 학급·교사·특별실 충돌을 고정 단계에서 진단한다', () => {
  for (const change of [
    m=>{m.lockedLessons=[lock(1,'missing')];},
    m=>m.lockedLessons.push(lock(1)),
    m=>m.lockedLessons.push(lock(2)),
    m=>{m.lockedLessons=[lock(6)];},
    m=>{m.teachers[0].blocked=[1];},
    m=>{m.classBlocked={a:[1]};},
    m=>{m.integration={grades:{3:{hours:[1,1,1,1,1]}}};},
    m=>{m.timeRules=[{id:'only',grade:3,subjectId:'english',mode:'only',slots:[2]}];},
    m=>{
      m.requirements[0].roomId = 'lab';
      m.rooms[0].bookings = [{id:'book',slot:1,label:'회의'}];
    },
    m=>{
      m.requirements.push({...m.requirements[0],id:'other',classId:'b'});
      m.lockedLessons.push(lock(1,'other'));
    },
    m=>{m.visits=[{id:'v',classId:'b',teacherId:'kim',title:'강연',role:'강사',
      start:'2026-03-09',end:'2026-03-09',slot:1}];}
  ]) {
    const m = school();
    m.lockedLessons = [lock(1)];
    change(m);
    assert.match(validate(m),/고정 수업/);
    const failure = generate(m);
    assert.equal(failure.ok,false);
    assert.match(failure.message,/고정 수업/);
    assert.equal(failure.conflict.locked,true);
  }
});

test('연속 두 교시의 한쪽만 고정하면 가능한 방향으로 짝을 찾고 둘 다 고정하면 같은 날 함께 유지한다', () => {
  const m = school(4);
  m.spreadDays = true;
  m.requirements[0].consecutive = true;
  m.teachers[0].blocked = [0];
  m.lockedLessons = [lock(1),lock(11),lock(10)];
  const rows = solved(m);
  assert.deepEqual(rows.map(l=>l.slot),[1,2,10,11]);
  assert.match(validateSchedule(m,[1,3,10,11].map(slot=>lesson(m,slot))),/연속/);
  assert.match(validateSchedule(m,[1,2,9,10].map(slot=>lesson(m,slot))),/고정 수업/);
  m.teachers[0].blocked.push(2);
  assert.match(validate(m),/고정 수업.*연속/);
  m.teachers[0].blocked = [];
  m.requirements[0].hours = 2;
  m.lockedLessons = [lock(5),lock(8)];
  assert.match(generate(m).message,/고정 수업.*연속/);
});

test('최대 교시 검사는 비정렬 수동 배정과 연속 수업의 두 번째 교시까지 보며 불가 시간은 수업으로 세지 않는다', () => {
  const m = school(3);
  m.preferences = {teachers:{kim:{maxDaily:2}}};
  const rows = [0,2,1].map(slot => lesson(m,slot));
  assert.match(validate(m,rows),/김교사.*하루 최대 2차시/);
  assert.match(validateSchedule(m,rows),/하루 최대/);
  m.preferences.teachers.kim = {maxConsecutive:2};
  assert.match(validateSchedule(m,rows),/연속 최대 2차시/);
  m.teachers[0].blocked = [2];
  assert.equal(validateSchedule(m,[0,1,3].map(slot=>lesson(m,slot))),null);
  m.lockedLessons = [lock(0),lock(1),lock(3)];
  assert.equal(solved(m).length,3);
  m.preferences.teachers.kim.maxDaily = 2;
  assert.match(generate(m).message,/고정 수업.*하루 최대/);

  const pair = school(2);
  pair.requirements[0].consecutive = true;
  pair.preferences = {teachers:{kim:{maxConsecutive:1}}};
  assert.match(validate(pair),/연속 최대.*2차시/);
  assert.equal(generate(pair).ok,false);
});

test('하루 최대와 연속 최대를 함께 적용하고 교사의 실제 가능 시간 부족을 안내한다', () => {
  const m = school(10);
  m.preferences = {teachers:{kim:{maxDaily:2,maxConsecutive:1}}};
  const rows = solved(m);
  for (let day = 0; day < 5; day++) {
    const slots = rows.filter(l=>l.slot >> 3 === day).map(l=>l.slot);
    assert.equal(slots.length,2);
    assert.ok(slots[1]-slots[0] > 1);
  }
  m.teachers[0].blocked = [0,1,2,3,4];
  assert.match(generate(m).message,/김교사.*9차시/);
  m.requirements[0].hours = 11;
  assert.match(validate(m),/김교사.*10차시/);
});

test('선호 요일·교시와 과목별 오전·오후를 우선하되 고정 또는 필수 시간 조건을 바꾸지 않는다', () => {
  const m = school();
  m.preferences = {teachers:{kim:{days:[2],periods:[4]}},subjects:{english:'pm'}};
  const rows = solved(m);
  assert.equal(rows[0].slot,20);
  assert.deepEqual(quality(m,rows),{score:100,unmet:[]});
  m.lockedLessons = [lock(0)];
  const locked = solved(m);
  assert.equal(locked[0].slot,0);
  const check = quality(m,locked);
  assert.equal(check.score,0);
  assert.match(check.unmet.join(' '),/김교사.*선호 요일.*선호 교시.*영어.*오후/);
  delete m.lockedLessons;
  m.timeRules = [{id:'only',grade:3,subjectId:'english',mode:'only',slots:[3]}];
  m.preferences = {subjects:{english:'am'}};
  assert.deepEqual(quality(m,solved(m)),{score:100,unmet:[]});
});

test('같은 학년 연속 배치와 공강, 장소 이동, 첫·마지막 교시 편중을 점수와 사유로 확인한다', () => {
  const m = school();
  m.requirements.push({...m.requirements[0],id:'two',classId:'b'});
  m.preferences = {sameGrade:true};
  const adjacent = solved(m);
  assert.equal(adjacent[0].slot >> 3,adjacent[1].slot >> 3);
  assert.equal(adjacent[1].slot-adjacent[0].slot,1);
  assert.equal(quality(m,adjacent).score,100);
  m.preferences = {sameGrade:true,reduceMoves:true,teachers:{kim:{freePeriods:5}}};
  const gaps = [lesson(m,0),lesson(m,2,'two')];
  const check = quality(m,gaps);
  assert.ok(check.score>=0 && check.score<100);
  assert.match(check.unmet.join(' '),/공강.*같은 학년.*장소 이동/);
  m.requirements.forEach(req=>{req.roomId='lab';});
  m.preferences = {reduceMoves:true};
  assert.equal(quality(m,gaps).score,100);
  m.preferences = {balanceEdges:true};
  m.requirements.push({...m.requirements[0],id:'three',classId:'c',teacherId:'lee',roomId:''});
  for (const p of [0,5]) {
    const bad = quality(m,[lesson(m,p),lesson(m,8+p,'two'),lesson(m,2,'three')]);
    assert.match(bad.unmet[0],/교시.*균형/);
    assert.ok(bad.score<100);
  }
});

test('같은 학년 연속 배정은 한 반의 반복 수업과 연속 두 교시 자체에 가점이나 감점을 주지 않는다', () => {
  const m = school(2);
  m.preferences = {sameGrade:true};
  m.lockedLessons = [lock(1)];
  const rows = solved(m);
  assert.ok(rows.some(row=>row.slot>>3 !== 0));
  m.spreadDays = true;
  m.requirements[0].hours = 5;
  assert.deepEqual(quality(m,solved(m)),{score:100,unmet:[]});
  m.requirements[0].hours = 2;
  m.requirements[0].consecutive = true;
  m.requirements.push({...m.requirements[0],id:'two',classId:'b'});
  const separated = [lesson(m,0),lesson(m,1),lesson(m,3,'two'),lesson(m,4,'two')];
  assert.equal(validateSchedule(m,separated),null);
  assert.equal(quality(m,separated).score,0);
  m.preferences.teachers = {kim:{maxConsecutive:2}};
  assert.deepEqual(quality(m,separated),{score:100,unmet:[]});
});

test('요일 분산을 지키며 두 반을 매일 이어서 가르치면 5회 모두 충족한다', () => {
  const m = school(5);
  m.spreadDays = true;
  m.preferences = {sameGrade:true};
  m.requirements.push({...m.requirements[0],id:'two',classId:'b'});
  const paired = [0,8,16,24,32].flatMap(slot=>[lesson(m,slot),lesson(m,slot+1,'two')]);
  assert.equal(validateSchedule(m,paired),null);
  assert.deepEqual(quality(m,paired),{score:100,unmet:[]});
  paired.at(-1).slot++;
  assert.equal(quality(m,paired).score,80);
  assert.match(quality(m,paired).unmet[0],/1\/5회/);
});

test('이전 모델은 추가 조건 없이도 유효하고 잘못된 희망 설정은 저장 검증·생성에서 같은 오류를 낸다', () => {
  const old = defaultModel();
  const rows = solved(old);
  assert.deepEqual(quality(old,rows),{score:100,unmet:[]});
  for (const preferences of [
    {teachers:{kim:{maxDaily:-1}}},{teachers:{kim:{days:[5]}}},{teachers:{kim:{periods:[8]}}},
    {teachers:{kim:{freePeriods:9}}},{subjects:{english:'unknown'}},{sameGrade:1}
  ]) {
    const m = {...school(),preferences};
    assert.ok(validate(m));
    assert.equal(generate(m).message,validate(m));
  }
});
