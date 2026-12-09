(function timetableApp() {
  'use strict';

  const engine = globalThis.TimetableEngine;
  const visits = globalThis.TimetableVisits;
  const roomAllocations = globalThis.TimetableRoomAllocations;
  const $ = id => document.getElementById(id);
  const STORE = 'sigan.timetable.v1';
  const workspace = globalThis.SchoolWorkspace;
  const query = new URLSearchParams(location.search);
  const year = workspace?.yearFromLocation();
  let profile = null;
  if (!query.has('legacy') && workspace) {
    try { profile = workspace.read(year); } catch { /* The standalone generator can run without browser storage. */ }
  }
  const term = query.get('term') === '2' ? 2 : 1;
  if (!profile && query.has('year') && workspace && !query.has('legacy')) {
    location.replace('school.html?year=' + year);
    return;
  }
  const exportFormats = ['hwpx','xlsx'];
  const colors = new Set(['mint', 'blue', 'purple', 'amber', 'rose', 'teal']);
  const icons = {
    calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-13 4h2m3 0h2m-7 3h2"/>',
    week: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18m-12 0v11m6-11v11"/>',
    books: '<path d="M12 6c-2-2-5-3-9-2v14c4-1 7 0 9 2 2-2 5-3 9-2V4c-4-1-7 0-9 2Zm0 0v14"/>',
    people: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m0-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 4 4v2"/>',
    person: '<circle cx="12" cy="8" r="3.4"/><path d="M5 20v-1a7 7 0 0 1 14 0v1"/>',
    school: '<path d="M3 21h18M5 21V9l7-6 7 6v12m-9 0v-6h4v6M8 11h1m6 0h1"/>',
    room: '<path d="M3 21h18M6 21V4h12v17M9 7h6v5H9zm5 9h1"/>',
    sliders: '<path d="M3 6h7m4 0h7M3 12h2m4 0h12M3 18h11m4 0h3"/><circle cx="12" cy="6" r="2"/><circle cx="7" cy="12" r="2"/><circle cx="16" cy="18" r="2"/>',
    home: '<path d="m3 11 9-8 9 8m-16-1v10h5v-6h4v6h5V10"/>',
    printer: '<path d="M7 8V3h10v5M7 17H4V9h16v8h-3M7 14h10v7H7zM17 11h.1"/>',
    download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
    chevron: '<path d="m9 5 7 7-7 7"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    wand: '<path d="m4 20 12-12 3 3L7 23Zm9-9 3 3M5 3v5M2.5 5.5h5M19 2v4m-2-2h4m-1 12v4m-2-2h4"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    edit: '<path d="m4 16-1 5 5-1L20 8l-4-4Zm10-10 4 4"/>',
    menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
    x: '<path d="m6 6 12 12M18 6 6 18"/>',
    'check-circle': '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>'
  };

  function icon(name) {
    return `<svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
  }
  function hydrateIcons(root) {
    for (const el of root.querySelectorAll('i[data-icon]')) el.innerHTML = icon(el.dataset.icon);
  }
  function escape(value) {
    return String(value).replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[ch]);
  }
  function color(subject) { return 'color-' + (colors.has(subject.color) ? subject.color : 'purple'); }
  function index(items) { return new Map(items.map(item => [item.id, item])); }

  let model = profile ? workspace.syncModel(year, null, term) : engine.defaultModel();
  let standaloneRecord = null;
  let standaloneRaw = null;
  let standaloneBefore = model;
  let result;
  let savedResult;
  let confirmed = null;
  let saveError = '';
  let newerChanges = false;
  let view = 'all';
  let exporting = false;
  let subjectFilter = '';
  let teacherFilter = '';
  let classFilter = '';
  let roomFilter = '';
  let showLocations = true;
  let weekStart = '';
  let detailLesson;
  let busy = false;
  let visibleTable;
  let stored = true;
  let noteTimer;
  let generation = 0;
  const mobile = matchMedia('(max-width: 920px)');

  function restore() {
    let hasSaved = false;
    try {
      if (!profile) {
        standaloneRaw = localStorage.getItem(STORE);
        standaloneRecord = JSON.parse(standaloneRaw);
      }
      const saved = profile ? workspace.loadTimetable(year, term) : StandaloneTerms.load(standaloneRecord, term);
      hasSaved = !!saved;
      if (saved?.model) {
        const candidate = profile ? workspace.syncModel(year, saved.model, term) : saved.model;
        let conflict;
        const modelIssue = engine.validate(candidate, undefined, details => { conflict = details; });
        if (!profile && modelIssue && !conflict) {
          result = engine.generate(model);
          return hasSaved;
        }
        model = candidate;
        if (!profile) standaloneBefore = model;
        confirmed = saved.confirmed || null;
        savedResult = saved.result;
        showLocations = saved.showLocations !== false;
        if (typeof saved.weekStart === 'string' && saved.weekStart) weekStart = visits.mondayOf(saved.weekStart) || '';
        if (modelIssue && conflict) {
          result = {ok: false, message: modelIssue, conflict: {...conflict, saved:true}};
        } else if (!modelIssue && saved.result?.ok && Array.isArray(saved.result.lessons)) {
          const issue = engine.validate(model, saved.result.lessons);
          if (issue) result = {ok: false, message: issue, conflict: {saved: true}};
          else if (validSavedLessons(saved.result.lessons)) result = saved.result;
        }
      }
    } catch { /* A new session also works when local storage is unavailable. */ }
    if (!result) result = engine.generate(model);
    if (profile && query.has('date')) weekStart = visits.mondayOf(query.get('date')) || '';
    return hasSaved;
  }

  function validSavedLessons(lessons, candidate = model) {
    if (!Array.isArray(lessons) || (!lessons.length && !candidate.rooms?.length && !candidate.visits?.length)) return false;
    const requirements = index(candidate.requirements);
    const counts = new Map();
    for (const lesson of lessons) {
      const req = requirements.get(lesson?.requirementId);
      if (!req || req.teacherId !== lesson.teacherId || req.subjectId !== lesson.subjectId || req.classId !== lesson.classId) return false;
      counts.set(req.id, (counts.get(req.id) || 0) + 1);
    }
    return candidate.requirements.every(req => req.hours === counts.get(req.id)) &&
      engine.fitsDistribution(candidate, lessons) && engine.fitsTimeRules(candidate, lessons) && engine.fitsRoomRules(candidate, lessons);
  }

  function persist() {
    try {
      if (newerChanges || (!profile && localStorage.getItem(STORE) !== standaloneRaw))
        throw new Error('다른 창에서 자료를 변경했습니다. 새로고침 후 편집해 주세요.');
      const payload = { model, result: result.conflict?.saved ? savedResult : result, showLocations, weekStart };
      if (profile) workspace.saveTimetable(year, { ...payload, confirmed }, term);
      else {
        const record = StandaloneTerms.update(standaloneRecord, term, payload, standaloneBefore);
        const raw = JSON.stringify(record);
        localStorage.setItem(STORE, raw);
        standaloneRecord = record;
        standaloneRaw = raw;
        standaloneBefore = model;
      }
      stored = true;
      saveError = '';
    } catch (error) { stored = false; saveError = error.message || '이 기기에 저장할 수 없습니다.'; }
    $('storage-status').lastElementChild.textContent = stored ? '이 기기에 저장됨' : saveError;
    return stored;
  }

  function termBounds() {
    const plan = workspace.readPlan(year);
    return {start:term === 1 ? year + '-03-01' : plan.secondTerm,
      end:term === 1 ? visits.shiftDate(plan.secondTerm,-1) : AcademicEngine.bounds(year).end};
  }

  function termDate(preferred = visits.today()) {
    if (!profile) return preferred;
    const {start,end} = termBounds();
    return preferred >= start && preferred <= end ? preferred : start;
  }

  function note(message) {
    $('toast').textContent = message;
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => { $('toast').textContent = ''; }, 4200);
  }

  function setFilters() {
    if (!model.subjects.some(s => s.id === subjectFilter)) subjectFilter = '';
    function options(element, items, value) {
      element.replaceChildren(...items.map(item => new Option(item.name, item.id)));
      element.value = items.some(item => item.id === value) ? value : items[0]?.id ?? '';
      return element.value;
    }
    teacherFilter = options($('teacher-filter'), model.teachers, teacherFilter);
    classFilter = options($('class-filter'), model.classes, classFilter);
    roomFilter = options($('room-filter'), model.rooms || [], roomFilter);
    const available = { all: true, teacher: !!teacherFilter, class: !!classFilter, room: !!roomFilter };
    if (!available[view]) view = 'all';
    $('teacher-picker').hidden = view !== 'teacher';
    $('class-picker').hidden = view !== 'class';
    $('room-picker').hidden = view !== 'room';
    $('show-locations').checked = showLocations;
    document.querySelector('[data-view="teacher"]').textContent = teacherViewLabel();
    $('teacher-filter').setAttribute('aria-label', model.visits?.length ? '담당 교사 또는 강사 선택' : '전담 교사 선택');
    for (const button of document.querySelectorAll('[data-view]')) {
      const mode = button.dataset.view;
      button.setAttribute('aria-pressed', String(mode === view));
      button.disabled = !available[mode];
    }
  }

  function teacherViewLabel() {
    return model.visits?.length ? '교사·강사별 시간표' : '전담교사별 시간표';
  }

  function syncWeekControls() {
    $('week-navigation').hidden = !weekStart;
    $('base-week').setAttribute('aria-pressed', String(!weekStart));
    $('dated-week').setAttribute('aria-pressed', String(!!weekStart));
    if (profile) {
      const {start,end} = termBounds();
      if (weekStart && (weekStart > end || visits.shiftDate(weekStart,6) < start)) weekStart = visits.mondayOf(start);
      $('week-date').min = start; $('week-date').max = end;
      $('prev-week').disabled = weekStart <= visits.mondayOf(start);
      $('next-week').disabled = weekStart >= visits.mondayOf(end);
      $('this-week').disabled = visits.today() < start || visits.today() > end;
    }
    if (weekStart) $('week-date').value = termDate(weekStart);
  }

  function changeWeek(date) {
    const monday = date ? visits.mondayOf(date) : '';
    if (date && !monday) return;
    weekStart = monday;
    syncWeekControls();
    renderTable();
    persist();
  }

  function renderMetrics() {
    const hours = model.requirements.reduce((n, req) => n + req.hours, 0);
    const specs = [
      ['등록 과목', model.subjects.length, '개', 'books', 'subjects'],
      [model.visits?.length ? '교사·강사' : '전담 교사', model.teachers.length, '명', 'people', 'teachers'],
      ['대상 학급', model.classes.length, '학급', 'school', 'classes'],
      [model.visits?.length ? '기본 주당 수업' : '주당 수업', hours, '차시', 'clock', 'subjects']
    ];
    $('metrics').innerHTML = specs.map(([label, count, unit, glyph, section]) => `
      <button class="metric" data-settings="${section}">
        <span class="metric-icon"><i data-icon="${glyph}"></i></span>
        <span><span class="metric-name">${label}</span><span class="metric-value">${count}<small>${unit}</small></span></span>
      </button>`).join('');
    hydrateIcons($('metrics'));
  }

  function renderSubjects() {
    $('course-nav').innerHTML = model.subjects.map(s =>
      `<button class="course-nav-btn ${color(s)}" data-subject="${escape(s.id)}" aria-pressed="${subjectFilter === s.id}"><span class="dot"></span>${escape(s.name)}</button>`
    ).join('');
    $('legend').innerHTML = model.subjects.filter(s => !subjectFilter || s.id === subjectFilter).map(s =>
      `<span class="legend-item ${color(s)}"><span class="dot"></span>${escape(s.name)}</span>`
    ).join('');
  }

  function projectWeek() {
    if (!profile || !weekStart) return null;
    const plan = workspace.readPlan(year);
    const other = workspace.loadTimetable(year, term === 1 ? 2 : 1)?.confirmed;
    if (other) {
      const currentRooms = index(model.rooms || []);
      other.model.rooms = (other.model.rooms || []).map(room => {
        const current = currentRooms.get(room.id);
        return current ? {...room, name:current.name, kind:current.kind, capacity:current.capacity} : room;
      });
    }
    const current = {model, result};
    const sourceForTerm = value => value === term ? current : other || null;
    const projector = IntegratedSchedule.createProjector({ plan, model, result, classes: model.classes,
      timetableForTerm: sourceForTerm });
    const bounds = AcademicEngine.bounds(year);
    const sources = [];
    const days = Array.from({length:7}, (_, offset) => {
      const date = visits.shiftDate(weekStart, offset);
      sources.push(sourceForTerm(date < plan.secondTerm ? 1 : 2));
      if (date < bounds.start || date > bounds.end) return [];
      return model.classes.map(cls => ({ cls, date, day: projector.resolveDay(cls,date) }));
    });
    return {days, sources};
  }

  function previewHours(applied = false) {
    const source = applied ? confirmed : { model, result };
    if (!profile || !source || (!source.result.ok && !source.model.visits?.length)) return;
    const plan = workspace.readPlan(year);
    const projector = IntegratedSchedule.createProjector({plan,model:source.model,result:source.result});
    const bounds = AcademicEngine.bounds(year);
    const start = term === 1 ? bounds.start : plan.secondTerm;
    const end = term === 1 ? visits.shiftDate(plan.secondTerm,-1) : bounds.end;
    const counts = new Map(source.model.classes.map(cls => [cls.id,{periods:0,specialist:0,removed:0}]));
    const subjectCounts = new Map(source.model.classes.map(cls => [cls.id,new Map()]));
    const workload = new Map(source.model.teachers.map(t => [t.id,0]));
    for (const date of AcademicEngine.datesBetween(start,end)) for (const cls of source.model.classes) {
      const day = projector.resolveDay(cls,date), count = counts.get(cls.id);
      count.periods += day.lessons.length;
      for (const lesson of day.lessons) if (lesson.requirementId || lesson.visitId) {
        count.specialist++;
        const subjects = subjectCounts.get(cls.id), label = lesson.subjectName || '교과 미지정';
        subjects.set(label,(subjects.get(label) || 0)+1);
        if (lesson.teacherId) workload.set(lesson.teacherId,(workload.get(lesson.teacherId) || 0)+1);
      }
      count.removed += day.impacts.filter(i => i.lesson.requirementId || i.lesson.visitId).length;
    }
    $('hours-heading').textContent = year + '학년도 ' + term + '학기 · ' + (applied ? '학사일정 적용본' : '편성 초안') + ' 시수';
    $('projected-hours').innerHTML = `<p>${escape(start)} ~ ${escape(end)} · ${applied ? '학사일정에 적용된 시간표' : '현재 편성 초안'}의 예정 시수입니다.${source.result.ok ? '' : ' 기본 주간표가 미편성된 상태입니다.'}</p>
      <table><thead><tr><th>학급</th><th>총 운영</th><th>전담·기간 수업</th><th>휴업·대체 등 제외</th></tr></thead>
      <tbody>${source.model.classes.map(cls => {const count=counts.get(cls.id);return `<tr><th>${escape(cls.name)}</th><td>${count.periods}</td><td>${count.specialist}</td><td>${count.removed}</td></tr>`;}).join('')}</tbody></table>
      <details><summary>반별 전담 교과 시수</summary>
      <table><thead><tr><th>학급</th><th>반영 교과</th><th>차시</th></tr></thead><tbody>
      ${source.model.classes.flatMap(cls=>[...subjectCounts.get(cls.id)].map(([name,count])=>`<tr><th>${escape(cls.name)}</th><td>${escape(name)}</td><td>${count}</td></tr>`)).join('')}</tbody></table></details>
      <table><thead><tr><th>담당 교사·강사</th><th>학기 담당 차시</th></tr></thead>
      <tbody>${source.model.teachers.map(t => `<tr><th>${escape(t.name)}</th><td>${workload.get(t.id) || 0}</td></tr>`).join('')}</tbody></table>`;
    $('hours-preview').showModal();
  }

  function buildTables(scope, subjectId = '') {
    const classes = index(model.classes);
    const teachers = index(model.teachers);
    const subjects = index(model.subjects);
    const rooms = index(model.rooms || []);
    const requirements = index(model.requirements);
    const selectedSubject = subjects.get(subjectId);
    const week = projectWeek();
    const projection = week?.days;
    const dayCount = projection?.[6].some(item => item.day.open) ? 7 : projection?.[5].some(item => item.day.open) ? 6 : 5;
    const days = [...engine.DAYS, '토','일'].slice(0, dayCount).map((day, i) => weekStart
      ? day + '요일 ' + visits.shiftDate(weekStart, i).slice(5).replace('-', '/')
      : day + '요일');
    function emptyTable(title, sheetName, group) {
      const periodCount = projection ? Math.max(model.periods,...projection.flat().map(item => item.day.lessons.length)) : model.periods;
      const rows = Array.from({ length: periodCount }, (_, p) => ({
        period: (p + 1) + '교시', cells: days.map(() => [])
      }));
      return { title, sheetName, group, days, rows, count: 0, bookingCount: 0, allocationCount: 0, visitCount: 0, impacts: [], conflicts: [] };
    }
    const all = scope.all ? emptyTable('전체 시간표', '전체 시간표', 'all') : null;
    const teacherTables = new Map(scope.teachers.map(id => {
      const name = teachers.get(id).name;
      return [id, emptyTable(teacherViewLabel() + ' · ' + name, '교사 · ' + name, 'teachers')];
    }));
    const classTables = new Map(scope.classes.map(id => {
      const name = classes.get(id).name;
      return [id, emptyTable('반별 시간표 · ' + name, '반 · ' + name, 'classes')];
    }));
    const roomTables = new Map(scope.rooms.map(id => {
      const name = rooms.get(id).name;
      return [id, emptyTable('특별실별 시간표 · ' + name, '특별실 · ' + name, 'rooms')];
    }));
    const tables = [...(all ? [all] : []), ...teacherTables.values(), ...classTables.values(), ...roomTables.values()];
    function addEntry(table, slot, entry, day = Math.floor(slot / 8), period = slot % 8) {
      table.rows[period].cells[day].push(entry);
      if (entry.kind === 'booking') table.bookingCount++;
      else if (entry.kind === 'allocation') table.allocationCount++;
      else if (entry.kind !== 'blocked') table.count++;
      if (entry.kind === 'visit') table.visitCount++;
    }
    function addAllocations(schedule, date, dayItems) {
      if (!schedule || (!schedule.result?.ok && schedule.model.requirements.length) ||
          !schedule.model.rooms?.some(room => room.allocations?.length)) return;
      const base = schedule.result?.lessons || [];
      const resolved = date ? roomAllocations.resolveDate(schedule.model, base, date, dayItems) :
        roomAllocations.resolve(schedule.model, base);
      const targets = row => [all, classTables.get(row.classId), roomTables.get(row.roomId)].filter(Boolean);
      for (const row of resolved.assigned) {
        const target = row.classId ? classes.get(row.classId)?.name || row.classId : row.grade + '학년 공동 사용';
        const room = rooms.get(row.roomId) || schedule.model.rooms.find(item => item.id === row.roomId);
        const entry = {kind:'allocation', roomId:row.roomId, subject:'특별실 배정', className:target, teacher:'',
          location:showLocations ? room.name : '', color:'color-teal'};
        for (const table of targets(row)) addEntry(table, row.slot, entry);
      }
      for (const row of resolved.conflicts) {
        const message = '특별실 빈 시간 배정 보류 · ' + row.message;
        for (const table of targets(row)) {
          table.conflicts.push(message);
          table.impacts.push(message);
        }
      }
    }
    if (canViewSchedule()) {
      if (projection) projection.forEach((items, dayIndex) => {
        const dateSubjects = index(week.sources[dayIndex]?.model.subjects || []);
        function matchesSubject(lesson, grade) {
          if (!selectedSubject) return true;
          const course = dateSubjects.get(lesson.weeklySubjectId);
          const origin = selectedSubject.assignmentSubjectId || selectedSubject.id;
          if (course && (course.assignmentSubjectId || course.id) === origin && course.name === selectedSubject.name) return true;
          const credit = selectedSubject.academicByGrade?.[grade] ?? selectedSubject.academicSubjectId ?? origin;
          return lesson.subjectId === credit || lesson.subjectId === 'custom:' + origin;
        }
        for (const {cls, day,date} of items) {
          for (const lesson of day.lessons) {
            if (!['weekly','visit','rotation'].includes(lesson.kind) && !lesson.teacherId && !lesson.roomId) continue;
            if (!matchesSubject(lesson, cls.grade)) continue;
            const visit = lesson.kind === 'visit' || lesson.kind === 'rotation';
            const item = { kind: 'projected', subject: lesson.title || lesson.subjectName || '수업', teacher: teachers.get(lesson.teacherId)?.name || '',
              className: cls.name, location: showLocations ? rooms.get(lesson.roomId)?.name || '' : '',
              color: visit ? 'color-rose' : color(dateSubjects.get(lesson.weeklySubjectId) || {}), datedVisit: visit };
            for (const table of [all, classTables.get(cls.id), teacherTables.get(lesson.teacherId), roomTables.get(lesson.roomId)]) {
              if (table) { addEntry(table, 0, item, dayIndex, lesson.period - 1); if (visit) table.visitCount++; }
            }
          }
          for (const impact of day.impacts || []) {
            const lesson = impact.lesson || {};
            if (!matchesSubject(lesson, cls.grade)) continue;
            const message = date + ' ' + cls.name + ' ' + impact.period + '교시 · ' + impact.reason;
            for (const table of [all, classTables.get(cls.id),teacherTables.get(lesson.teacherId),roomTables.get(lesson.roomId)]) {
              if (!table) continue;
              table.impacts.push(message);
              if (impact.code === 'overlap' || impact.code === 'resource') table.conflicts.push(message);
            }
          }
        }
      });
      else (result.lessons || []).forEach((lesson, i) => {
        if (subjectId && lesson.subjectId !== subjectId) return;
        const { classId, teacherId, slot } = lesson;
        const byTeacher = teacherTables.get(teacherId);
        const byClass = classTables.get(classId);
        const room = rooms.get(requirements.get(lesson.requirementId)?.roomId);
        const byRoom = roomTables.get(room?.id);
        if (!all && !byTeacher && !byClass && !byRoom) return;
        const subject = subjects.get(lesson.subjectId);
        const entry = {
          subject: subject.name, className: classes.get(classId).name, teacher: teachers.get(teacherId).name,
          location: showLocations && room ? room.name : '', color: color(subject), index: i
        };
        for (const table of [all, byTeacher, byClass, byRoom]) {
          if (table) addEntry(table, slot, entry);
        }
      });
      if (weekStart && !projection) {
        for (const {visit} of visits.forWeek(model.visits || [], weekStart)) {
          if (subjectId && selectedSubject?.name !== visit.title) continue;
          const room = rooms.get(visit.roomId);
          const entry = {
            kind: 'visit', visitId: visit.id, title: visit.title, subject: '기간 수업 · ' + visit.title,
            className: classes.get(visit.classId).name, teacher: teachers.get(visit.teacherId).name + ' (' + visit.role + ')',
            location: showLocations && room ? room.name : '', color: 'color-rose'
          };
          for (const table of [all, teacherTables.get(visit.teacherId), classTables.get(visit.classId), roomTables.get(visit.roomId)]) {
            if (table) addEntry(table, visit.slot, entry);
          }
        }
      }
      const current = {model, result};
      for (let d = 0; d < 5; d++) {
        const items = projection?.[d];
        const source = week ? week.sources[d] : current;
        if (!source || (items && !items.length)) continue;
        function operates(slot, classId) {
          if (Math.floor(slot / 8) !== d) return false;
          const p = slot % 8;
          return items ? items.some(({cls, day}) => (!classId || cls.id === classId) && day.open && day.lessons.length > p) :
            p < source.model.periods;
        }
        for (const room of source.model.rooms || []) {
          const roomTable = roomTables.get(room.id);
          if (roomTable) for (const slot of room.blocked || []) {
            if (operates(slot)) addEntry(roomTable, slot, {kind:'blocked', subject:'사용 불가'});
          }
          if (subjectId) continue;
          for (const booking of room.bookings || []) {
            if (!operates(booking.slot, booking.classId)) continue;
            const entry = {kind:'booking', roomId:room.id, subject:'고정 사용 · ' + booking.label,
              className:classes.get(booking.classId)?.name || '', teacher:'', location:showLocations ? room.name : '', color:'color-teal'};
            for (const table of [all, classTables.get(booking.classId), roomTable]) if (table) addEntry(table, booking.slot, entry);
          }
        }
        if (!subjectId && weekStart) addAllocations(source, visits.shiftDate(weekStart, d), items);
      }
      if (!subjectId && !weekStart) addAllocations(current);
    }
    for (const table of tables) {
      table.title = (profile ? year + '학년도 ' : '') + term + '학기 · ' + table.title;
      table.subtitle = [profile ? profile.schoolName : '학교 미연결', weekStart ? weekStart + ' ~ ' + visits.shiftDate(weekStart, dayCount - 1) : '기본 주간표', selectedSubject?.name,
        canViewSchedule() ? `주 ${table.count}차시` : '', result.ok ? '' : '기본 주간표 미편성',
        table.visitCount ? `기간 수업 ${table.visitCount}차시 포함` : '',
        table.bookingCount ? `고정 사용 ${table.bookingCount}건` : '',
        table.allocationCount ? `빈 시간 배정 ${table.allocationCount}건` : ''].filter(Boolean).join(' · ');
    }
    return tables;
  }

  function canViewSchedule() {
    return result.ok || Boolean(weekStart && model.visits?.length && !result.conflict?.saved && !engine.validate(model));
  }

  function updateOutputButtons() {
    const printDisabled = busy || !canViewSchedule();
    $('current-print').disabled = $('print').disabled = printDisabled;
    $('download-timetables').disabled = printDisabled || exporting;
    for (const ext of exportFormats) $('current-' + ext).disabled = printDisabled || exporting;
  }

  function conflictHelp() {
    const conflict = result.conflict || {};
    const buttons = [];
    const restrictions = [];
    function slotSummary(slots) {
      return engine.DAYS.flatMap((day,i) => {
        const periods = slots.filter(slot => Math.floor(slot/8) === i).map(slot => slot%8+1).sort((a,b)=>a-b);
        return periods.length ? [day + ' ' + periods.join('·') + '교시'] : [];
      }).join(' / ');
    }
    for (const [field,section] of [['teacherId','teachers'],['classId','classes'],['roomId','rooms']]) {
      const item = model[section]?.find(x => x.id === conflict[field]);
      if (!item) continue;
      buttons.push(`<button class="empty-action" data-settings="${section}" data-focus-id="${escape(item.id)}">${escape(item.name)} 설정</button>`);
      const blocked = section === 'classes' ? model.classBlocked?.[item.id] : item.blocked;
      if (blocked?.length) restrictions.push(item.name + ' 사용 불가 · ' + slotSummary(blocked));
      if (section === 'rooms' && item.bookings?.length) restrictions.push(item.name + ' 고정 사용 · ' + slotSummary([...new Set(item.bookings.map(b => b.slot))]));
    }
    if (conflict.visits) buttons.push('<button class="empty-action" data-visit-editor>기간 수업 수정</button>');
    if (conflict.saved && !conflict.visits && !conflict.roomId) buttons.push('<button class="empty-action" data-regenerate>주간 시간표 다시 생성</button>');
    if (!buttons.length) buttons.push('<button class="empty-action" data-settings="teachers">담당 수업 수정</button>');
    buttons.push(`<button class="empty-action" data-settings="conditions"${conflict.ruleId ? ' data-focus-id="'+escape(conflict.ruleId)+'"' : ''}>배정 조건 수정</button>`);
    const slots = conflict.availableSlots;
    if (Array.isArray(slots)) restrictions.push('배정 가능한 교시 · ' + (slotSummary(slots) || '없음'));
    return `<div class="empty-state conflict-state"><strong>배정 조건을 확인하세요</strong><p>${escape(result.message)}</p>${restrictions.length ? '<details><summary>교시별 조건 확인</summary><ul>'+restrictions.map(line => '<li>'+escape(line)+'</li>').join('')+'</ul></details>' : ''}<div class="conflict-actions">${buttons.join('')}</div></div>`;
  }

  function renderTable() {
    if (busy) return;
    const [table] = buildTables({
      all: view === 'all',
      teachers: view === 'teacher' ? [teacherFilter] : [],
      classes: view === 'class' ? [classFilter] : [],
      rooms: view === 'room' ? [roomFilter] : []
    }, subjectFilter);
    const { title, subtitle, days, rows, count } = table;
    visibleTable = table;
    $('board-title').textContent = title;
    const empty = !weekStart && model.visits?.length ? ' · 기간 수업은 날짜별 시간표에서 확인하세요.' :
      result.ok && !count && !table.bookingCount && !table.allocationCount && !table.conflicts.length ? ' · 배정된 수업이 없습니다.' : '';
    $('filter-info').innerHTML = `<span>${escape(subtitle + empty)}</span>${subjectFilter ? '<button id="clear-filters" type="button">과목 필터 해제</button>' : ''}`;
    $('print-heading').textContent = subtitle;
    updateOutputButtons();
    if (!canViewSchedule()) {
      if (!model.requirements.length && !model.visits?.length && !model.rooms?.some(room => room.bookings?.length)) {
        const [section, action] = !model.classes.length ? ['classes', '학급 추가'] :
          !model.subjects.length ? ['subjects', '과목 추가'] : ['teachers', model.teachers.length ? '담당 수업 배정' : '전담 교사 추가'];
        const addVisit = model.classes.length ? ' <button class="empty-action" data-visit-editor>기간 수업 등록</button>' : '';
        $('table-wrap').innerHTML = `<div class="empty-state"><strong>첫 수업을 등록해 주세요</strong><p>학급을 추가한 뒤 전담 교사의 주당 수업을 배정하거나 예술강사·비교과교사의 기간 수업을 등록하세요.</p><button class="empty-action" data-settings="${section}">${action}</button>${addVisit}</div>`;
        return;
      }
      $('table-wrap').innerHTML = conflictHelp();
      return;
    }
    const tableRows = rows.map(row => {
      const cells = row.cells.map((cell, day) => {
        const lessons = cell.map(entry => {
          if (entry.kind === 'blocked') return '<span class="room-block">사용 불가</span>';
          const meta = [entry.className, entry.teacher].filter(Boolean).join(' · ');
          const label = [days[day], row.period, entry.subject, meta, entry.location].filter(Boolean).join(', ');
          if (entry.kind === 'projected') return `<div class="lesson ${entry.color}">${entry.datedVisit ? '<span class="visit-marker">기간 수업</span>' : ''}<span class="lesson-title">${escape(entry.subject)}</span><span class="lesson-meta">${escape(meta)}</span>${entry.location ? '<span class="lesson-location">'+escape(entry.location)+'</span>' : ''}</div>`;
          let action = `data-lesson="${entry.index}"`;
          if (entry.kind === 'booking' || entry.kind === 'allocation') action = `data-settings="rooms" data-focus-id="${escape(entry.roomId)}"`;
          if (entry.kind === 'visit') action = `data-visit-editor data-focus-id="${escape(entry.visitId)}"`;
          return `<button type="button" class="lesson ${entry.color}" ${action} aria-label="${escape(label)}">
            ${entry.kind === 'visit' ? '<span class="visit-marker">기간 수업</span>' : ''}<span class="lesson-title">${escape(entry.title || entry.subject)}</span>${meta ? '<span class="lesson-meta">' + escape(meta) + '</span>' : ''}${entry.location ? '<span class="lesson-location">장소 · ' + escape(entry.location) + '</span>' : ''}</button>`;
        }).join('');
        return `<td><div class="slot-list">${lessons}</div></td>`;
      }).join('');
      return `<tr><th scope="row">${row.period}</th>${cells}</tr>`;
    }).join('');
    const notice = result.ok ? '' : conflictHelp();
    const conflicts = new Set(table.conflicts);
    const changes = table.impacts.filter(message => !conflicts.has(message));
    const clashes = conflicts.size ? `<details class="dated-impact dated-conflict" open><summary>배정 충돌 ${conflicts.size}건</summary><ul>${[...conflicts].map(m=>'<li>'+escape(m)+'</li>').join('')}</ul></details>` : '';
    const impacts = changes.length ? `<details class="dated-impact"><summary>학사일정으로 달라진 수업 ${changes.length}건</summary><ul>${changes.map(m=>'<li>'+escape(m)+'</li>').join('')}</ul></details>` : '';
    $('table-wrap').innerHTML = notice + clashes + impacts + `<table class="timetable" aria-labelledby="board-title"><thead><tr><th scope="col">교시</th>${days.map(d => `<th scope="col">${d}</th>`).join('')}</tr></thead><tbody>${tableRows}</tbody></table>`;
  }

  function appliedContent(snapshotModel) {
    const teachers = snapshotModel.teachers.map(({assignmentMode, ...teacher}) => teacher);
    const {revision, ...integration} = snapshotModel.integration || {};
    return JSON.stringify({...snapshotModel, teachers, integration});
  }

  function render() {
    $('example-footer').hidden = !!profile || !StandaloneTerms.isExample(model);
    const actualLessons = Boolean(model.requirements.length || model.visits?.length || model.rooms?.some(room => room.bookings?.length || room.allocations?.length));
    $('draft-status').textContent = !actualLessons ? '담당 수업을 등록하세요.' : result.ok ? '초안 생성됨 · 주간표에서 검토하세요.' : '초안 미완성 · 배정 조건을 확인하세요.';
    $('standalone-label').hidden = !!profile;
    $('standalone-label').textContent = $('example-footer').hidden ? '학교 미연결 · 독립 편성' : '학교 미연결 · 예시 시간표';
    $('apply-actions').hidden = $('preview-hours').hidden = !profile;
    $('setup-school').hidden = !!profile;
    $('school-term').hidden = false;
    $('timetable-term').value = String(term);
    $('school-year-label').hidden = !profile;
    if (profile) {
      $('school-year-label').textContent = profile.schoolName + ' · ' + year + '학년도';
      $('school-link').href = 'school.html?year=' + year;
      $('academic-link').href = 'academic.html?year=' + year + '#calendar';
      const applied = confirmed && appliedContent(confirmed.model) === appliedContent(model) && JSON.stringify(confirmed.result) === JSON.stringify(result);
      $('apply-timetable').disabled = !result.ok || busy || applied || newerChanges || (!actualLessons && !confirmed);
      $('generate').classList.toggle('secondary-generate', !$('apply-timetable').disabled);
      $('release-timetable').hidden = !confirmed;
      $('view-confirmed').hidden = !confirmed;
      $('preview-hours').disabled = busy || !model.classes.length || (!result.ok && !model.visits?.length);
      $('apply-status').textContent = applied ? '현재 초안이 적용되어 있어요.' : confirmed ? '이전 적용본 유지 · 새 초안 적용 대기' : '적용본 없음 · 미리보기 후 적용하세요.';
    } else $('apply-status').textContent = '학교를 연결하면 학기 시수를 검토하고 적용할 수 있어요.';
    const ruleCount = model.timeRules?.length || 0;
    $('time-rule-count').hidden = !ruleCount;
    $('time-rule-count').textContent = ruleCount;
    $('time-rule-count').setAttribute('aria-label', `학년·과목별 시간 조건 ${ruleCount}개`);
    setFilters();
    syncWeekControls();
    renderMetrics();
    renderSubjects();
    renderTable();
  }

  function preparePrint() {
    if (!visibleTable || !canViewSchedule()) return;
    const {title,subtitle,days,rows,impacts} = visibleTable;
    const body = rows.map(row => {
      const lines = Math.max(1,...row.cells.map(cell => cell.length));
      return Array.from({length:lines}, (_,i) => {
        const cells = row.cells.map(cell => {
          const entry = cell[i];
          if (!entry) return '<td></td>';
          return '<td><b>'+escape(entry.subject)+'</b><br>'+escape([entry.className,entry.teacher,entry.location].filter(Boolean).join(' · '))+'</td>';
        });
        return '<tr><th scope="row">'+escape(row.period)+'</th>'+cells.join('')+'</tr>';
      }).join('');
    }).join('');
    $('print-table').innerHTML = '<table><thead><tr><th class="print-caption" colspan="'+(days.length+1)+'"><img class="print-brand" src="jjabom-logo.svg" alt="짜봄" width="72" height="24">'+escape(title)+'<small>'+escape(subtitle)+'</small></th></tr><tr><th scope="col">교시</th>'+
      days.map(day=>'<th scope="col">'+escape(day)+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table>'+
      (impacts.length ? '<h3>학사일정 변경 내역</h3><ul>'+impacts.map(message=>'<li>'+escape(message)+'</li>').join('')+'</ul>' : '');
    $('board').classList.add('print-ready');
  }

  function closeMenu() {
    const wasOpen = document.body.classList.contains('menu-open');
    document.body.classList.remove('menu-open');
    for (const background of document.querySelectorAll('.main-shell, .jb-mast, .skip')) background.inert = false;
    if (wasOpen) $(mobile.matches ? 'open-menu' : 'nav-week').focus({preventScroll:true});
    $('sidebar').inert = mobile.matches;
    $('open-menu').setAttribute('aria-expanded', 'false');
    $('scrim').hidden = true;
  }

  function selectView(mode) {
    view = mode;
    if (mode === 'all') subjectFilter = '';
    setFilters();
    renderSubjects();
    renderTable();
  }

  function timetableFilename(title) {
    return DocumentFiles.filename(title + (weekStart ? ' ('+weekStart+' 주간)' : ''));
  }

  async function downloadTimetables(ext, title, tables, separate = false, feedback = note) {
    if (busy || exporting || !canViewSchedule() || !tables.length) return;
    exporting = true;
    updateOutputButtons();
    try {
      const data = TimetableOutput.report(title,tables);
      const blob = separate ? await DocumentFiles.zip(data,ext) : DocumentFiles.create(data,ext);
      DocumentFiles.download(blob,title+(separate ? ' ('+ext+').zip' : '.'+ext));
    } catch {
      feedback('시간표 파일을 만들지 못했습니다. 다시 다운로드해 주세요.');
    } finally {
      exporting = false;
      updateOutputButtons();
    }
  }

  function openTimetableExport() {
    const dialog = $('timetable-export');
    const scopes = [...dialog.querySelectorAll('[data-scope]')];
    const includeEmpty = $('include-empty-timetables');
    const sheet = $('timetable-export-sheet');
    const format = $('timetable-export-format');
    const error = $('timetable-export-error');
    const single = $('save-timetable-single');
    const selected = $('save-timetable-selection');
    const zip = $('save-timetable-zip');
    const all = buildTables({
      all:true,teachers:model.teachers.map(teacher=>teacher.id),classes:model.classes.map(cls=>cls.id),
      rooms:(model.rooms || []).map(room=>room.id)
    });
    const title = timetableFilename((profile ? year+'학년도 ' : '')+term+'학기 전담시간표 모음');
    $('timetable-export-period').textContent = title+' · '+(profile?.schoolName || '학교 미연결')+
      (weekStart ? '' : ' · 기본 주간표');
    let tables = [];
    error.textContent = '';

    function showSheet() {
      const table = tables[Number(sheet.value)];
      AcademicReport.printData({tables:table ? [TimetableOutput.grid(table)] : []},$('timetable-export-preview'),escape);
    }
    function setButtons() {
      const disabled = !tables.length || exporting;
      single.disabled = selected.disabled = zip.disabled = disabled;
      sheet.disabled = !tables.length;
    }
    function refresh() {
      const groups = new Set(scopes.filter(input=>input.checked && !input.disabled).map(input=>input.value));
      const previous = tables[Number(sheet.value)];
      tables = all.filter(table=>groups.has(table.group) &&
        (table.group==='all' || includeEmpty.checked || TimetableOutput.hasContent(table)));
      sheet.replaceChildren(...tables.map((table,index)=>new Option(table.sheetName,index)));
      if (tables.includes(previous)) sheet.value = String(tables.indexOf(previous));
      $('timetable-export-count').textContent = tables.length ? '선택한 시간표 '+tables.length+'개' : '내보낼 시간표를 선택하세요.';
      setButtons();
      showSheet();
    }
    async function save(tables,title,separate=false) {
      if (exporting) return;
      error.textContent = '';
      const writing = downloadTimetables(format.value,title,tables,separate,message=>{error.textContent=message;});
      setButtons();
      await writing;
      setButtons();
    }
    for (const input of scopes) {
      input.disabled = !all.some(table=>table.group===input.value);
      input.onchange = refresh;
    }
    includeEmpty.onchange = refresh;
    sheet.onchange = showSheet;
    selected.onclick = () => save(tables,title);
    single.onclick = () => {
      const table = tables[Number(sheet.value)];
      if (table) save([table],timetableFilename(table.title));
    };
    zip.onclick = () => save(tables,title,true);
    refresh();
    dialog.showModal();
  }

  function returnEditorFocus(dialog, opener) {
    dialog.addEventListener('close', () => {
      if (document.querySelector('dialog[open]')) return;
      if (opener?.closest('.sidebar') && mobile.matches) $('open-menu').focus();
      else if (opener?.isConnected && !opener.disabled) opener.focus({preventScroll:true});
      else $('generate').focus({preventScroll:true});
    }, {once:true});
  }

  function settings(section, focusId, source = model) {
    const opener = document.activeElement;
    closeMenu();
    const dialog = globalThis.TimetableSettings.open(section, source, draft => {
      if (JSON.stringify(draft) === JSON.stringify(source)) return;
      let previousClash;
      if (result.ok && source === model && ['rooms','teachers','subjects'].includes(section)) {
        const requirements = index(draft.requirements);
        const retained = result.lessons.filter(lesson => requirements.has(lesson.requirementId));
        previousClash = engine.validate(draft, retained);
        if (previousClash && section === 'rooms') {
          const before = index(source.rooms || []);
          const fixedUseChanged = (draft.rooms || []).some(room => {
            const old = before.get(room.id);
            return visits.roomCapacity(room) < visits.roomCapacity(old) ||
              JSON.stringify(room.bookings || []) !== JSON.stringify(old?.bookings || []);
          });
          if (fixedUseChanged) return previousClash;
        }
      }
      return saveModel(draft, previousClash);
    }, focusId, {lessons:result.ok ? result.lessons : null, term,
      editOtherTerm: teacherId => openTerm(3 - term, teacherId)});
    returnEditorFocus(dialog, opener);
  }

  function saveModel(draft, previousClash) {
    let next = result.ok && validSavedLessons(result.lessons, draft) ? result : null;
    const originalRooms = index(model.rooms || []);
    const edited = new Set();
    const allocationKey = (roomId, id) => JSON.stringify([roomId, id]);
    const priorUses = (draft.rooms || []).map(room => {
      if (!room.allocations?.length) return room;
      const previous = index(originalRooms.get(room.id)?.allocations || []);
      const prior = [];
      for (const row of room.allocations) {
        const old = previous.get(row.id);
        if (old) prior.push(old);
        if (!old || old.slot !== row.slot || old.classId !== row.classId || old.grade !== row.grade) {
          edited.add(allocationKey(room.id, row.id));
        }
      }
      return {...room, allocations:prior};
    });
    if (edited.size) {
      next ??= engine.generate(draft);
      if (!next.ok) return '전담 시간표를 먼저 편성해 주세요. ' + next.message;
      const conflicts = roomAllocations.resolve(draft, next.lessons).conflicts;
      if (conflicts.length) {
        const key = row => allocationKey(row.roomId, row.id);
        const prior = new Set(roomAllocations.resolve({...draft, rooms:priorUses}, next.lessons).conflicts.map(key));
        const added = conflicts.find(row => edited.has(key(row)) || !prior.has(key(row)));
        if (added) return added.message;
      }
    }
    const previous = {model, result};
    model = draft;
    result = next || engine.generate(model);
    if (!persist()) {
      model = previous.model;
      result = previous.result;
      note(saveError);
      return saveError;
    }
    render();
    note(!result.ok ? result.message : previousClash ? previousClash + ' 겹치지 않는 교시로 다시 배정했습니다.' :
      profile ? '편성안을 저장했습니다. 검토 후 학사일정에 적용하세요.' : '설정을 저장했습니다.');
  }

  function editVisits(focusId, editor = globalThis.VisitEditor) {
    if (busy) return;
    const opener = document.activeElement;
    closeMenu();
    const lessons = result.ok ? result.lessons : result.conflict?.saved && savedResult?.ok ? savedResult.lessons : [];
    const dialog = editor.open(model, lessons, (draft, date) => {
      if (date) {
        weekStart = visits.mondayOf(date);
        view = 'all';
        subjectFilter = '';
      }
      if (JSON.stringify(draft) !== JSON.stringify(model)) return saveModel(draft);
      else { render(); persist(); }
    }, { focusId, date: termDate(weekStart || visits.today()), schoolPlan: profile ? workspace.readPlan(year) : null,
      openRotation: () => editVisits(undefined, globalThis.RotationEditor) });
    returnEditorFocus(dialog, opener);
  }

  async function generate() {
    const id = ++generation;
    busy = true;
    updateOutputButtons();
    $('generate').disabled = true;
    $('generate').lastElementChild.textContent = '생성 중…';
    await new Promise(resolve => setTimeout(resolve, 35));
    if (id !== generation) return;
    try {
      const next = engine.generate(model);
      // A retry on an unchanged model may time out even when the previous schedule is valid.
      if (next.ok || !result.ok) result = next;
      persist();
      note(stored ? (next.ok ? '새 주간 시간표를 생성했습니다.' : next.message) : saveError);
    } finally {
      busy = false;
      $('generate').disabled = false;
      $('generate').lastElementChild.textContent = '시간표 생성';
      render();
    }
  }

  function showLesson(i) {
    const lesson = result.lessons[i];
    if (!lesson) return;
    detailLesson = lesson;
    const cls = model.classes.find(c => c.id === lesson.classId);
    const teacher = model.teachers.find(t => t.id === lesson.teacherId);
    const subject = model.subjects.find(s => s.id === lesson.subjectId);
    const req = model.requirements.find(r => r.id === lesson.requirementId);
    $('lesson-time').textContent = `${engine.DAYS[Math.floor(lesson.slot / 8)]}요일 ${lesson.slot % 8 + 1}교시`;
    $('lesson-title').textContent = subject.name;
    const room = model.rooms?.find(item => item.id === req.roomId);
    $('lesson-details').innerHTML = [['학급', cls.name], ['담당 교사', teacher.name], ['수업 장소', room?.name || '미지정'], ['주당 시수', req.hours + '차시']].map(([l,v]) => `<div><dt>${l}</dt><dd>${escape(v)}</dd></div>`).join('');
    $('lesson-dialog').showModal();
  }

  hydrateIcons(document);
  const hasSaved = restore();
  render();
  if (!profile && !hasSaved) persist();
  function openTerm(nextTerm, teacherId) {
    const url = new URL('generator.html', location.href);
    if (profile) url.searchParams.set('year', year);
    else if (query.has('legacy')) url.searchParams.set('legacy', '1');
    url.searchParams.set('term', nextTerm);
    if (teacherId) url.searchParams.set('teacher', teacherId);
    location.href = url.href;
  }
  $('timetable-term').addEventListener('change', e => openTerm(e.target.value));
  $('apply-timetable').addEventListener('click', () => {
    if (!profile || !result.ok || busy) return;
    const plan = workspace.readPlan(year), bounds = termBounds();
    const projector = IntegratedSchedule.createProjector({plan, model, result});
    const clash = projector.firstSpecialistConflict(bounds.start, bounds.end);
    if (clash) {
      view = 'all';
      subjectFilter = '';
      weekStart = visits.mondayOf(clash.date);
      render();
      note(clash.date + ' ' + clash.className + ' ' + clash.period + '교시 배정 충돌로 적용할 수 없습니다. ' + clash.reason);
      return;
    }
    const previous = confirmed;
    confirmed = structuredClone({ model, result });
    if (!persist()) confirmed = previous;
    render();
    note(stored ? term + '학기 시간표를 학사일정과 반별 시수에 적용했습니다.' : saveError);
  });
  $('preview-hours').addEventListener('click', () => previewHours(false));
  $('view-confirmed').addEventListener('click', () => previewHours(true));
  $('release-timetable').addEventListener('click', () => {
    if (!confirmed || !profile || busy || !window.confirm(year + '학년도 ' + term + '학기 전담 편성의 학사일정 적용을 해제할까요? 편성안은 저장됩니다.')) return;
    const previous = confirmed;
    confirmed = null;
    if (!persist()) confirmed = previous;
    render();
    note(stored ? term + '학기 전담 배정을 학사일정과 시수표에서 해제했습니다.' : saveError);
  });
  window.addEventListener('storage', event => {
    const keys = profile ? ['sigan.school.v1.' + year, 'sigan.academic.v2.' + year,
      'sigan.school.timetable.v1.' + year + '.' + term] : [STORE];
    if (event.key !== null && !keys.includes(event.key)) return;
    if (document.querySelector('dialog[open]')) {
      newerChanges = true;
      note('다른 창에서 학교 자료가 바뀌었습니다. 새로고침해 변경 사항을 불러오세요.');
    } else location.reload();
  });

  document.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.view) selectView(button.dataset.view);
    if (button.hasAttribute('data-regenerate') && !busy) generate();
    if (button.dataset.settings) settings(button.dataset.settings, button.dataset.focusId);
    if (button.hasAttribute('data-visit-editor')) editVisits(button.dataset.focusId);
    if (button.hasAttribute('data-rotation-editor')) editVisits(undefined, globalThis.RotationEditor);
    if (button.hasAttribute('data-subject')) {
      subjectFilter = subjectFilter === button.dataset.subject ? '' : button.dataset.subject;
      renderSubjects();
      renderTable();
      closeMenu();
    }
    if (button.hasAttribute('data-lesson') && !busy) showLesson(Number(button.dataset.lesson));
    if (button.id === 'clear-filters') {
      subjectFilter = '';
      renderSubjects();
      renderTable();
    }
  });
  $('teacher-filter').addEventListener('change', e => { teacherFilter = e.target.value; renderTable(); });
  $('class-filter').addEventListener('change', e => { classFilter = e.target.value; renderTable(); });
  $('room-filter').addEventListener('change', e => { roomFilter = e.target.value; renderTable(); });
  $('base-week').addEventListener('click', () => changeWeek(''));
  $('dated-week').addEventListener('click', () => changeWeek($('week-date').value || termDate()));
  $('week-date').addEventListener('change', e => {
    if (e.target.value) changeWeek(e.target.value);
    else syncWeekControls();
  });
  $('this-week').addEventListener('click', () => changeWeek(visits.today()));
  for (const [id, offset] of [['prev-week', -7], ['next-week', 7]]) {
    $(id).addEventListener('click', () => {
      const date = visits.shiftDate(weekStart, offset);
      if (date) changeWeek(date);
    });
  }
  $('show-locations').addEventListener('change', e => {
    showLocations = e.target.checked;
    persist();
    renderTable();
  });
  $('generate').addEventListener('click', () => generate());
  $('nav-week').addEventListener('click', () => { selectView('all'); closeMenu(); window.scrollTo(0, 0); });
  $('start-blank').addEventListener('click', () => {
    const blank = { classes: [], teachers: [], subjects: [], requirements: [], periods: 6, classBlocked: {}, spreadDays: true };
    settings('classes', undefined, blank);
  });
  $('print').addEventListener('click', () => window.print());
  $('current-print').addEventListener('click', () => window.print());
  window.addEventListener('beforeprint', preparePrint);
  window.addEventListener('afterprint', () => {
    $('board').classList.remove('print-ready');
    $('print-table').replaceChildren();
  });
  $('download-timetables').addEventListener('click',openTimetableExport);
  for (const ext of exportFormats) {
    $('current-' + ext).addEventListener('click', () => downloadTimetables(ext,timetableFilename(visibleTable.title),[visibleTable]));
  }
  $('open-menu').addEventListener('click', () => {
    document.body.classList.add('menu-open');
    $('sidebar').inert = false;
    $('open-menu').setAttribute('aria-expanded', 'true');
    $('scrim').hidden = false;
    $('nav-week').focus();
    for (const background of document.querySelectorAll('.main-shell, .jb-mast, .skip')) background.inert = true;
  });
  $('scrim').addEventListener('click', closeMenu);
  mobile.addEventListener('change', closeMenu);
  closeMenu();
  document.addEventListener('keydown', e => {
    if (!document.body.classList.contains('menu-open')) return;
    if (e.key === 'Escape') closeMenu();
    if (e.key !== 'Tab') return;
    if (!e.shiftKey && document.activeElement === $('scrim')) {
      e.preventDefault(); $('nav-week').focus();
    } else if (e.shiftKey && document.activeElement === $('nav-week')) {
      e.preventDefault(); $('scrim').focus();
    }
  });
  $('close-lesson').addEventListener('click', () => $('lesson-dialog').close());
  $('lesson-dialog').addEventListener('click', e => { if (e.target === $('lesson-dialog')) $('lesson-dialog').close(); });
  $('edit-lesson').addEventListener('click', () => { $('lesson-dialog').close(); settings('teachers', detailLesson.teacherId); });
  const teacherToEdit = query.get('teacher');
  if (teacherToEdit && model.teachers.some(teacher => teacher.id === teacherToEdit)) {
    const url = new URL(location.href);
    url.searchParams.delete('teacher');
    history.replaceState(null, '', url);
    settings('teachers', teacherToEdit);
  }
})();
