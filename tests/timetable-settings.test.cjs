const test = require('node:test');
const assert = require('node:assert/strict');
require('../dist/engine.js');
require('../dist/settings.js');

// Exercise the same delegated dialog events and engine validation as the settings page.
function editor(model, section = 'conditions') {
  const listeners = {}, feedback = {}, teacher = {selectedOptions:[{}],focus() {}};
  const counts = Array.from({length:6},(_,i)=>({dataset:{gradeCount:i+1},validity:{valid:true},
    hasAttribute:()=>false,removeAttribute(){},get valueAsNumber(){return Number(this.value);}}));
  const body = {
    querySelector:selector => selector === '[data-pref-teacher]' ? teacher :
      selector === '.tts-class-editor' ? body : selector === '[data-count-summary]' ? {} : form.controls[selector] || null,
    querySelectorAll:selector => section === 'classes' && selector === '[data-grade-count]' ? counts : []
  };
  const dialog = {
    setAttribute() {}, remove() {},
    addEventListener(name,handler) { listeners[name] = handler; },
    querySelector:selector => selector === '.tts-body' ? body : feedback,
    showModal() { this.open = true; },
    close() { this.open = false; listeners.close(); }
  };
  const form = {
    body,feedback,controls:{},
    click(action,panel) {
      const target = {dataset:{do:action,panel},closest:selector => selector==='[data-do]' ? target : null};
      listeners.click({target});
    },
    input(dataset,value,checked = true,row) {
      const key = Object.keys(dataset)[0].replace(/[A-Z]/g,c => '-'+c.toLowerCase());
      listeners.input({target:{value:String(value),valueAsNumber:Number(value),checked,dataset,
        matches:selectors => selectors.split(', ').includes('[data-'+key+']'),
        closest:() => ({dataset:{row}})}});
    }
  };
  globalThis.document = {createElement:() => dialog,body:{append() {}}};
  globalThis.window = {confirm:message => {form.message = message; return form.agree;}};
  globalThis.EditorGuard = {attach:(_,dirty) => {form.dirty = dirty;}};
  TimetableSettings.open(section,model,next => {form.saved = next;});
  return form;
}

function fixture() {
  return {
    periods:6,spreadDays:true,teachers:[{id:'a',name:'김교사'},{id:'b',name:'박교사'}],
    subjects:[{id:'s',name:'과학'},{id:'m',name:'음악'}],
    classes:[{id:'c',name:'3학년 1반'},{id:'d',name:'3학년 2반'}],
    requirements:[
      {id:'r1',teacherId:'a',classId:'c',subjectId:'s',hours:2},
      {id:'r2',teacherId:'b',classId:'d',subjectId:'m',hours:1}
    ]
  };
}

test('학급 삭제 시 강당 예약은 처리 방법을 명시해야 하며 예약을 삭제하면 다른 반 편성이 가능하다',() => {
  const model = fixture();
  model.rooms = [{id:'gym',name:'강당',kind:'auditorium',capacity:2,bookings:[{id:'b',classId:'c',label:'체조',slot:0}]}];
  model.requirements = [{...model.requirements[1],roomId:'gym'}];
  model.timeRules = [{id:'only',grade:3,subjectId:'m',mode:'only',slots:[0]}];
  assert.ok(TimetableEngine.generate(model).ok);
  const form = editor(model,'classes');
  form.click('delete');
  assert.match(form.body.innerHTML,/고정 예약 1건/);
  assert.match(form.body.innerHTML,/강당 · 체조 · 월요일 1교시/);
  const choice = {value:'',focus(){}};
  form.controls['[data-booking-action="0"]'] = choice;
  form.click('confirm-delete');
  assert.match(form.feedback.textContent,/처리 방법/);
  assert.equal(form.dirty(),false);
  choice.value = 'remove';
  form.click('confirm-delete');
  form.click('save');
  assert.deepEqual(form.saved.classes.map(cls=>cls.id),['d']);
  assert.equal(form.saved.rooms[0].bookings?.length || 0,0);
  assert.ok(TimetableEngine.generate(form.saved).ok);
  assert.equal(model.rooms[0].bookings[0].classId,'c');
});

test('일반실과 강당 고정 예약별로 다른 반 변경 및 장소 전체 전환을 따로 선택한다',() => {
  const model = fixture();
  model.rooms = [
    {id:'lab',name:'과학실',bookings:[{id:'b1',classId:'c',label:'실험',slot:0}]},
    {id:'gym',name:'강당',kind:'auditorium',capacity:2,bookings:[
      {id:'b2',classId:'c',label:'체조',slot:1},{id:'b3',classId:'d',label:'농구',slot:2}]}
  ];
  const form = editor(model,'classes');
  form.click('delete');
  assert.match(form.body.innerHTML,/고정 예약 2건/);
  const choices = {'[data-booking-action="0"]':{value:'class:d'},'[data-booking-action="1"]':{value:'',focus(){}}};
  form.controls = choices;
  form.click('confirm-delete');
  assert.equal(form.dirty(),false);
  choices['[data-booking-action="1"]'].value='whole';
  form.click('confirm-delete');
  form.click('save');
  const [lab,gym] = form.saved.rooms;
  assert.equal(lab.bookings[0].classId,'d');
  assert.equal(gym.bookings[0].classId,undefined);
  assert.equal(TimetableVisits.bookingUnits(gym,gym.bookings[0]),2);
  assert.equal(gym.bookings[1].classId,'d');
});

test('기존 시간표에서 조건 화면 전환이나 입력 취소만으로 설정이 생성되지 않는다',() => {
  const model = fixture(), form = editor(model);
  form.click('panel','teachers');
  assert.match(form.body.innerHTML,/하루 최대 수업/);
  assert.match(form.body.innerHTML,/선호 교시/);
  form.input({prefLimit:'maxDaily'},3);
  assert.equal(form.dirty(),true);
  form.input({prefLimit:'maxDaily'},'');
  form.input({prefPick:'days'},0);
  form.input({prefPick:'days'},0,false);
  form.click('panel','school');
  form.input({prefSubject:'s'},'am');
  form.input({prefSubject:'s'},'');
  assert.equal(form.dirty(),false);
  form.click('save');
  assert.deepEqual(form.saved,model);
});

test('교사별 필수·희망 조건과 과목·학교 희망을 각각 저장한다',() => {
  const model = fixture(), form = editor(model);
  form.click('panel','teachers');
  form.input({prefLimit:'maxDaily'},4);
  form.input({prefLimit:'maxConsecutive'},2);
  form.input({prefPick:'days'},3);
  form.input({prefPick:'days'},0);
  form.input({prefPick:'periods'},1);
  form.input({prefTeacher:''},'b');
  form.input({prefLimit:'freePeriods'},2);
  form.click('panel','school');
  form.input({prefSubject:'s'},'am');
  form.input({prefSubject:'m'},'pm');
  for (const name of ['sameGrade','reduceMoves','balanceEdges']) form.input({prefSchool:name},'on');
  form.click('save');
  assert.deepEqual(form.saved.preferences,{
    teachers:{a:{maxDaily:4,maxConsecutive:2,days:[0,3],periods:[1]},b:{freePeriods:2}},
    subjects:{s:'am',m:'pm'},sameGrade:true,reduceMoves:true,balanceEdges:true
  });
  assert.equal(model.preferences,undefined);
  assert.equal(TimetableEngine.validate(form.saved),null);
  const revise = editor(form.saved);
  revise.click('panel','teachers');
  revise.click('reset-teacher');
  revise.click('panel','school');
  revise.click('reset-subjects');
  revise.click('reset-school');
  revise.click('save');
  assert.deepEqual(revise.saved.preferences,{teachers:{b:{freePeriods:2}}});
});

test('다른 교사나 탭으로 전환한 뒤에도 필수 조건 오류가 있는 교사를 표시한다',() => {
  const model = fixture();
  model.requirements[0].consecutive = true;
  const form = editor(model);
  form.click('panel','teachers');
  form.input({prefLimit:'maxConsecutive'},1);
  form.input({prefTeacher:''},'b');
  form.click('panel','school');
  form.click('save');
  assert.equal(form.saved,undefined);
  assert.match(form.feedback.textContent,/김교사.*연속/);
  assert.match(form.body.innerHTML,/value="a" selected>김교사/);
  form.input({prefLimit:'maxConsecutive'},2);
  form.click('save');
  assert.equal(form.saved.preferences.teachers.a.maxConsecutive,2);
});

test('교사·과목 삭제 시 연결된 조건과 고정만 정리하고 동의 전에는 원본을 보존한다',() => {
  for (const type of ['teachers','subjects']) {
    const model = fixture();
    model.lockedLessons = [{requirementId:'r1',slot:0},{requirementId:'r2',slot:8}];
    model.preferences = {teachers:{a:{days:[1]},b:{maxDaily:4}},subjects:{s:'am',m:'pm'}};
    const before = structuredClone(model);
    const form = editor(model,type);
    form.click('confirm-delete');
    form.click('save');
    assert.match(form.message,/월요일 1교시.*과학.*김교사/);
    assert.equal(form.saved,undefined);
    assert.deepEqual(model,before);
    form.agree = true;
    form.click('save');
    assert.deepEqual(form.saved.lockedLessons,[model.lockedLessons[1]]);
    assert.deepEqual(form.saved.preferences[type],type==='teachers' ? {b:{maxDaily:4}} : {m:'pm'});
    assert.deepEqual(model,before);
  }
});

test('담당 또는 연속 방식 변경과 시수 축소는 고정 해제를 묻고 시수 증가는 고정을 유지한다',() => {
  for (const [key,value,release] of [['hours',1,true],['hours',3,false],['teacherId','b',true],
    ['classId','d',true],['subjectId','m',true],['consecutive','on',true]]) {
    const model = fixture();
    model.lockedLessons = [{requirementId:'r1',slot:0}];
    const form = editor(model,key==='teacherId' ? 'subjects' : 'teachers');
    form.agree = true;
    const query = form.body.querySelector;
    form.body.querySelector = selector => selector==='[data-total]' ? {} : query(selector);
    form.input({field:key},value,true,'r1');
    form.click('save');
    assert.equal(Boolean(form.message),release,key);
    assert.deepEqual(form.saved.lockedLessons,release ? undefined : model.lockedLessons,key);
  }
});
