const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const STORE = 'sigan.timetable.v1';

function storage() {
  const items = new Map();
  return {
    getItem(key) { return items.get(key) ?? null; },
    setItem(key, value) { items.set(key, String(value)); },
    removeItem(key) { items.delete(key); }
  };
}

// Run the browser scripts together, keeping localStorage and event handlers isolated per page.
function page(search) {
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) {
      const handlers = new Map();
      elements.set(id, {
        id, lastElementChild: {}, classList: {toggle() {}, contains: () => false, remove() {}},
        setAttribute() {}, replaceChildren() {}, querySelectorAll: () => [],
        addEventListener(type, callback) { handlers.set(type, callback); },
        fire(type) { return handlers.get(type)({target: this}); }
      });
    }
    return elements.get(id);
  }
  let controls;
  const context = vm.createContext({
    URL, URLSearchParams, structuredClone, location: new URL('https://example.org/generator.html' + search),
    localStorage: storage(), sessionStorage: storage(),
    document: {body: element('body'), getElementById: element, querySelector: element,
      querySelectorAll: () => [], addEventListener() {}},
    Option: class {}, matchMedia: () => ({matches:false, addEventListener() {}}),
    addEventListener() {}, setTimeout: queueMicrotask, clearTimeout() {},
    TimetableTools: {bind(api) { controls = api; return {review() {}}; }}
  });
  context.window = context;
  function run(name) {
    const filename = require.resolve('../dist/' + name + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), context, {filename});
  }
  for (const name of ['visits', 'academic-engine', 'academic-holidays', 'academic-grades',
    'curriculum', 'engine', 'room-allocations', 'school-workspace', 'standalone-terms', 'integrated-schedule',
    'timetable-tables', 'timetable-drafts']) run(name);
  return {
    context, element,
    start() { run('app'); return controls; },
    hideLocations() {
      element('show-locations').checked = false;
      element('show-locations').fire('change');
    }
  };
}

test('a shared paired lesson conflicting with the second term limit stays editable after restore and view changes', () => {
  const app = page('?legacy=1&term=2');
  const {StandaloneTerms, TimetableEngine, localStorage} = app.context;
  const model = {
    classes: [{id:'c', name:'4-1'}], teachers: [{id:'t', name:'김교사', assignmentMode:'shared'}],
    subjects: [{id:'s', name:'음악'}], periods:6, spreadDays:true,
    requirements: [{id:'r', teacherId:'t', classId:'c', subjectId:'s', hours:2}]
  };
  const secondTerm = {model:{...model, preferences:{teachers:{t:{maxConsecutive:1}}}}};
  const first = {model:{...model, requirements:[{...model.requirements[0], consecutive:true}]}};
  assert.equal(TimetableEngine.validate(secondTerm.model), null);
  assert.equal(TimetableEngine.validate(first.model), null);
  const record = StandaloneTerms.update({model, secondTerm}, 1, first, model);
  localStorage.setItem(STORE, JSON.stringify(record));
  const {state, change} = app.start();
  assert.equal(state().model.teachers[0].id, 't');
  assert.equal(state().result.ok, false);
  assert.match(app.element('table-wrap').innerHTML, /김교사.*연속/);
  app.hideLocations();
  const saved = JSON.parse(localStorage.getItem(STORE));
  assert.equal(saved.secondTerm.showLocations, false);
  assert.equal(saved.secondTerm.model.preferences.teachers.t.maxConsecutive, 1);
  for (const term of [saved, saved.secondTerm]) {
    assert.equal(term.model.teachers[0].name, '김교사');
    assert.equal(term.model.requirements.length, 1);
    assert.equal(term.model.requirements[0].consecutive, true);
  }

  const edited = structuredClone(state().model);
  edited.preferences.teachers.t.maxConsecutive = 2;
  const result = TimetableEngine.generate(edited);
  assert.equal(result.ok, true);
  assert.equal(change(edited, result, '조건 수정'), undefined);
  const recovered = JSON.parse(localStorage.getItem(STORE));
  assert.equal(recovered.secondTerm.result.lessons.length, 2);
  assert.equal(recovered.secondTerm.model.preferences.teachers.t.maxConsecutive, 2);
  assert.deepEqual(recovered.model, saved.model);
});

test('a new standalone page stores its initial schedule and view preference', () => {
  const app = page('?legacy=1');
  const {localStorage} = app.context;
  app.start();
  assert.equal(JSON.parse(localStorage.getItem(STORE)).result.ok, true);
  app.hideLocations();
  assert.equal(JSON.parse(localStorage.getItem(STORE)).showLocations, false);
});

for (const term of [1, 2]) {
  test('복원된 빈 ' + term + '학기에 새 시간표를 저장해도 다른 학기 적용본은 유지된다', () => {
    const app = page('?year=2027&term=' + term);
    const {SchoolWorkspace: W, TimetableEngine: T} = app.context;
    W.saveProfile({...W.defaultProfile(2027), schoolName:'연습초',
      classes:[{id:'c', name:'4-1', grade:4}], teachers:[{id:'t', name:'전담'}]});
    const peer = W.syncModel(2027, null, 3 - term);
    peer.requirements = [{id:'r', classId:'c', teacherId:'t', subjectId:'english', hours:1}];
    const other = {model:peer, result:T.generate(peer)};
    W.saveTimetable(2027, {...other, confirmed:other}, 3 - term);
    const data = JSON.parse(JSON.stringify(W.backup(2027)));
    assert.equal(data.terms[term - 1], null);
    W.restore(data);
    const {state, change} = app.start();
    const model = structuredClone(state().model);
    model.requirements = structuredClone(peer.requirements);
    const result = T.generate(model);
    assert.equal(result.ok, true);
    assert.equal(change(model, result, '첫 저장'), undefined);
    assert.equal(W.loadTimetable(2027, term).result.lessons.length, 1);
    assert.deepEqual(structuredClone(W.loadTimetable(2027, 3 - term).confirmed), data.terms[2 - term].confirmed);
  });
}

test('새 학년도 홈에서 전담 링크를 열면 이전 연도 자료 대신 해당 학년도의 등록 화면을 연다', () => {
  const app = page('?year=2028');
  const {SchoolWorkspace: W, location, document} = app.context;
  W.saveProfile({...W.defaultProfile(2027), schoolName:'이전학교', classes:[{id:'c', name:'4-1', grade:4}]});
  const links = ['generator.html', 'academic.html#calendar', 'school.html#restore'].map(href => ({
    href, getAttribute(key) { return this[key]; }, setAttribute(key, value) { this[key] = value; }
  }));
  location.pathname = '/index.html';
  document.getElementById = id => ['plan-year', 'timetable-term'].includes(id) ? null : app.element(id);
  document.querySelectorAll = selector => selector === 'a[data-year]' ? links : [];
  app.element('entry-primary').firstElementChild = {};
  app.element('slides').querySelector = app.element;
  app.element('[data-guide-nav]').removeAttribute = () => {};
  for (const script of ['home-workspace', 'home']) {
    const filename = require.resolve('../dist/' + script + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), app.context, {filename});
  }
  assert.deepEqual(links.map(link => link.href),
    ['generator.html?year=2028', 'academic.html?year=2028#calendar', 'school.html?year=2028#restore']);
  document.getElementById = app.element;
  location.href = new URL(links[0].href, location).href;
  let destination;
  location.replace = path => { destination = path; };
  app.start();
  assert.equal(destination, 'school.html?year=2028');
});

test('selecting and restoring a comparison keeps the applied school timetable separate', () => {
  const app = page('?year=2026&term=1');
  const {SchoolWorkspace: W, TimetableEngine: engine, TimetableDrafts: D} = app.context;
  W.saveProfile({...W.defaultProfile(2026), schoolName:'검증초등학교',
    classes:[{id:'c', name:'4학년 1반', grade:4}], teachers:[{id:'t', name:'김교사'}]});
  const model = W.syncModel(2026, null, 1);
  model.requirements = [{id:'r', teacherId:'t', classId:'c', subjectId:'science', hours:1}];
  const original = engine.generate(model);
  W.saveTimetable(2026, {model, result:original}, 1);
  const {state, change, apply, saveOptions} = app.start();
  assert.equal(state().canApply, true);
  assert.equal(apply(), undefined);
  const rows = state().result.lessons;
  const other = D.move(state().model, rows, 0, rows[0].slot === 0 ? 8 : 0).lessons;
  assert.ok(other);
  assert.equal(saveOptions([rows, other]), undefined);
  assert.equal(change(state().model, {ok:true, lessons:other}, '대안 선택'), undefined);
  const saved = W.loadTimetable(2026, 1);
  assert.equal(saved.drafts.options.length, 2);
  assert.equal(D.signature(saved.drafts.previous), D.signature(rows));
  assert.equal(D.signature(saved.confirmed.result.lessons), D.signature(rows));
  assert.equal(D.signature(saved.result.lessons), D.signature(other));
  assert.equal(state().canApply, true);
  assert.equal(change(state().model, {ok:true, lessons:state().history.previous}, '복원'), undefined);
  assert.equal(state().canApply, false);
  assert.equal(change(D.lock(state().model,rows,0),state().result,'고정'), undefined);
  assert.equal(state().canApply, false);
  assert.equal(state().history.options.length, 1);
  assert.equal(state().history.previous, null);
});

test('failed writes roll back the draft and candidate list', () => {
  const app = page('?legacy=1');
  const {TimetableDrafts: D, localStorage} = app.context;
  const {state, change, saveOptions} = app.start();
  const {model,result,history} = state();
  localStorage.setItem = () => { throw new Error('저장 공간 부족'); };
  assert.match(saveOptions([result.lessons]), /저장 공간/);
  assert.equal(state().history,history);
  assert.match(change(D.lock(model,result.lessons,0),result,'고정'), /저장 공간/);
  assert.equal(state().model,model);
  assert.equal(state().result,result);
  assert.equal(state().history,history);
});

for (const [reason, raw] of [['malformed JSON', '{"model":'], ['missing model', '{"unexpected":true}']]) {
  test('손상된 학교 전담표를 빈 학기로 간주하지 않는다 (' + reason + ')', () => {
    const app = page('?year=2027&term=2');
    const {SchoolWorkspace: W, localStorage} = app.context;
    W.saveProfile({...W.defaultProfile(2027), schoolName:'연습초', classes:[{id:'c', name:'4-1', grade:4}]});
    const key = 'sigan.school.timetable.v1.2027.2';
    localStorage.setItem(key, raw);
    app.start();
    app.hideLocations();
    assert.match(app.element('storage-status').lastElementChild.textContent, /보호/);
    assert.equal(localStorage.getItem(key), raw);
  });

  test('unreadable standalone data survives initialization and changing views (' + reason + ')', () => {
    const app = page('?legacy=1');
    const {localStorage} = app.context;
    localStorage.setItem(STORE, raw);
    app.start();
    assert.equal(localStorage.getItem(STORE), raw);
    assert.equal(app.element('generate').disabled, true);
    assert.match(app.element('storage-status').lastElementChild.textContent, /보호/);
    app.hideLocations();
    app.element('week-date').value = '2026-04-08';
    app.element('week-date').fire('change');
    assert.equal(localStorage.getItem(STORE), raw);
  });
}

test('일반 생성과 비교안은 같은 워커를 사용하고 닫은 요청의 결과를 무시한다', async () => {
  const app = page('?legacy=1');
  const {TimetableEngine: engine, TimetableDrafts: D} = app.context;
  const workers = [];
  app.context.Worker = class {
    constructor(url) {
      assert.equal(url, 'timetable-worker.js');
      workers.push(this);
    }
    postMessage(input) { this.input = structuredClone(input); }
    terminate() { this.terminated = true; }
    respond() { this.onmessage({data:engine.generate(this.input)}); }
  };
  const {state} = app.start();
  const button = app.element('generate');
  const pending = button.fire('click');
  assert.equal(button.disabled, true);
  assert.equal(workers.length, 1);
  workers[0].respond();
  await pending;
  assert.equal(workers[0].terminated, true);
  assert.equal(button.disabled, false);
  assert.equal(state().result.ok, true);

  const job = D.createSearch(state().model, null);
  const first = job.run();
  workers[1].respond();
  assert.equal((await first).ok, true);
  const second = job.run();
  job.close();
  workers[1].respond();
  assert.equal(await second, null);
  assert.equal(workers[1].terminated, true);
  assert.equal(workers.length, 2);
});

test('워커 시작 실패 시 같은 조건으로 다시 생성하고 중복 실행하지 않는다', async () => {
  const app = page('?legacy=1');
  const {state} = app.start();
  let failed = 0;
  app.context.Worker = class {
    postMessage() { this.onerror({preventDefault() { failed++; }}); }
    terminate() {}
  };
  const job = app.context.TimetableDrafts.createSearch(state().model, null);
  assert.equal((await job.run()).ok, true);
  assert.equal((await job.run()).ok, true);
  assert.equal(failed, 1);
  job.close();
});

test('a school draft saved in another tab during generation wins even before a storage event arrives', async () => {
  const app = page('?year=2026&term=1');
  const {SchoolWorkspace: W, TimetableEngine, localStorage} = app.context;
  W.saveProfile({...W.defaultProfile(2026), schoolName:'통합초등학교',
    classes:[{id:'c', name:'4학년 1반', grade:4}], teachers:[{id:'t', name:'김교사'}]});
  const model = W.syncModel(2026, null, 1);
  model.requirements = [{id:'r', teacherId:'t', classId:'c', subjectId:'science', hours:1}];
  const result = TimetableEngine.generate(model);
  assert.equal(result.ok, true);
  W.saveTimetable(2026, {model, result}, 1);
  const {state} = app.start();
  const before = state().result;
  const pending = app.element('generate').fire('click');
  assert.equal(app.element('generate').disabled, true);
  const other = W.loadTimetable(2026, 1);
  other.model.requirements[0].hours = 2;
  other.result = TimetableEngine.generate(other.model);
  assert.equal(other.result.ok, true);
  W.saveTimetable(2026, other, 1);
  const key = 'sigan.school.timetable.v1.2026.1';
  const latest = localStorage.getItem(key);
  await pending;
  assert.equal(app.element('generate').disabled, false);
  assert.equal(localStorage.getItem(key), latest);
  assert.equal(W.loadTimetable(2026, 1).model.requirements[0].hours, 2);
  assert.equal(state().result, before);
  assert.match(app.element('storage-status').lastElementChild.textContent, /새로고침/);
});
