(() => {
  'use strict';

  const sections = {
    subjects: { title: '과목·수업 배정', singular: '과목', description: '과목마다 수업을 맡을 교사와 학급별 주당 시수를 정하세요.' },
    teachers: { title: '교사·담당 수업', singular: '교사', description: '교사별 담당 학급과 과목, 주당 시수, 수업 불가 시간을 관리하세요.' },
    classes: { title: '학급 관리', singular: '학급', description: '학년별로 학급을 등록하고, 개별 학급의 이름과 수업 불가 시간을 정하세요.' },
    rooms: { title: '특별실 관리', singular: '특별실', description: '특별실별 수업 장소, 매주 고정 사용 일정과 사용 불가 시간을 정하세요.' },
    conditions: { title: '배정 조건', description: '정규 주간표를 생성할 때 필수 조건을 지키고 희망 조건은 가능한 만큼 반영합니다.' }
  };
  const colors = [
    ['mint', '민트'], ['blue', '파랑'], ['purple', '보라'],
    ['amber', '노랑'], ['rose', '분홍'], ['teal', '청록']
  ];
  const days = ['월', '화', '수', '목', '금'];
  const panels = {basic:'기본·시간 조건',teachers:'교사별 조건',school:'과목·전교 희망'};
  const schoolPreferences = [
    ['sameGrade','같은 학년 연속 배정','교사 한 명이 같은 학년의 여러 반을 이어서 가르치도록 배정합니다.'],
    ['reduceMoves','교사 이동 최소화','특별실이나 학급 교실을 옮기는 횟수를 줄입니다.'],
    ['balanceEdges','첫 교시·마지막 교시 균형','첫 교시와 마지막 교시 수업이 특정 교사에게 몰리지 않도록 합니다.']
  ];
  const grades = [1, 2, 3, 4, 5, 6];
  const gradeOptions = grade => grades.map(n => `<option value="${n}" ${n === grade ? 'selected' : ''}>${n}학년</option>`).join('');
  const autoGradeLabel = item => {
    const grade = globalThis.TimetableEngine?.gradeOf?.({ name: item.name });
    return grade ? `이름에서 자동 인식 · ${grade}학년` : '이름에서 자동 인식 · 학년 미지정';
  };
  const icons = {
    plus: '<path d="M12 5v14m-7-7h14"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    trash: '<path d="M3 6h18M9 6V4h6v2M5 6l1 14h12l1-14M10 10v6m4-6v6"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    book: '<path d="M12 6c-2-2-6-2-9-1v14c3-1 7-1 9 1 2-2 6-2 9-1V5c-3-1-7-1-9 1Zm0 0v14"/>',
    users: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m0-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 4 4v2"/>',
    school: '<path d="M3 20h18M5 20V9l7-5 7 5v11m-9 0v-5h4v5m-6-9h1m6 0h1"/>',
    room: '<path d="M3 21h18M6 21V4h12v17m-4-8h1"/>',
    sliders: '<path d="M4 7h5m4 0h7M4 17h9m4 0h3"/><circle cx="11" cy="7" r="2"/><circle cx="15" cy="17" r="2"/>'
  };
  const sectionIcons = { subjects: 'book', teachers: 'users', classes: 'school', rooms: 'room', conditions: 'sliders' };
  const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const icon = name => `<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
  const options = (items, value) => items.map(item => `<option value="${escape(item.id)}" ${item.id === value ? 'selected' : ''}>${escape(item.name)}</option>`).join('');
  const colorOf = subject => colors.some(([value]) => value === subject.color) ? subject.color : 'mint';
  const newId = () => globalThis.crypto?.randomUUID?.() ?? ('item-' + Date.now().toString(36) + Math.random().toString(36).slice(2));
  let activeDialog;

  // Omit cleared fields, including their empty containers, from older timetable records.
  function putPreference(target, keys, value) {
    const [key,...rest] = keys;
    if (rest.length) {
      const child = {...(Object.hasOwn(target,key) ? target[key] : {})};
      putPreference(child,rest,value);
      value = Object.keys(child).length ? child : null;
    }
    if (!value || (Array.isArray(value) && !value.length)) delete target[key];
    else Object.defineProperty(target,key,{value,writable:true,configurable:true,enumerable:true});
  }

  function applyLockChanges(before, result) {
    if (!before.lockedLessons?.length) return true;
    const original = new Map(before.requirements.map(row => [row.id,row]));
    const current = new Map(result.requirements.map(row => [row.id,row]));
    const removed = [], kept = [];
    for (const lock of before.lockedLessons) {
      const from = original.get(lock.requirementId), to = current.get(lock.requirementId);
      if (!from || !to || to.hours < from.hours || Boolean(to.consecutive) !== Boolean(from.consecutive) ||
          ['classId','subjectId','teacherId'].some(key => from[key] !== to[key]) || lock.slot%8 >= result.periods) {
        removed.push(lock);
      } else kept.push(lock);
    }
    if (!removed.length) return true;
    const labels = removed.slice(0,5).map(({requirementId,slot}) => {
      const row = original.get(requirementId);
      return [days[Math.floor(slot/8)]+'요일 '+(slot%8+1)+'교시',before.classes.find(c => c.id === row?.classId)?.name,
        before.subjects.find(s => s.id === row?.subjectId)?.name,before.teachers.find(t => t.id === row?.teacherId)?.name]
        .filter(Boolean).join(' · ');
    });
    if (removed.length > labels.length) labels.push('외 '+(removed.length-labels.length)+'차시');
    if (!window.confirm('수업 배정이나 교시 수가 바뀌어 다음 '+removed.length+'차시의 고정이 해제됩니다.\n\n'+
        labels.join('\n')+'\n\n고정을 해제하고 설정을 저장할까요?')) return false;
    if (kept.length) result.lockedLessons = kept;
    else delete result.lockedLessons;
    return true;
  }

  function open(section, model, onSave, focusId, context = {}) {
    if (!Object.hasOwn(sections, section)) throw new Error('알 수 없는 설정 화면입니다.');
    if (activeDialog?.open) activeDialog.close();
    const draft = JSON.parse(JSON.stringify(model));
    draft.timeRules ??= [];
    draft.rooms ??= [];
    const initialDraft = JSON.stringify(draft);
    const meta = sections[section];
    const term = context.term ?? draft.integration?.term;
    const items = draft[section] ?? [];
    let selectedId = items.some(item => item.id === focusId) ? focusId : items[0]?.id;
    let openRuleId = focusId ?? null;
    let panel = 'basic';
    let teacherId = draft.teachers[0]?.id;
    let confirmDelete = false;
    let allocationTarget = '';
    let allocationSlot = '';
    let editingAllocation = null;
    const dialog = document.createElement('dialog');
    dialog.className = 'tts-dialog';
    dialog.setAttribute('aria-labelledby', 'tts-title');
    dialog.setAttribute('aria-describedby', 'tts-description');
    dialog.innerHTML = `
      <header class="tts-heading">
        <span class="tts-heading-icon">${icon(sectionIcons[section])}</span>
        <div><h2 id="tts-title">${meta.title}</h2><p id="tts-description">${meta.description}</p></div>
        <button type="button" data-do="close" class="tts-icon-btn tts-close" aria-label="설정 닫기">${icon('close')}</button>
      </header>
      <div class="tts-body"></div>
      <footer class="tts-footer"><div class="tts-feedback" role="alert"></div>
        <button type="button" class="tts-btn" data-do="close">취소</button>
        <button type="button" class="tts-btn tts-primary" data-do="save">설정 저장</button>
      </footer>`;
    const body = dialog.querySelector('.tts-body');
    const feedback = dialog.querySelector('.tts-feedback');
    const requestClose = EditorGuard.attach(dialog, () => JSON.stringify(draft) !== initialDraft ||
      [...body.querySelectorAll('[data-grade-count]')].some(input => input.hasAttribute('data-edited')) ||
      allocationSlot !== '');
    const selected = () => items.find(item => item.id === selectedId);
    const related = item => {
      const field = { subjects: 'subjectId', classes: 'classId', teachers: 'teacherId', rooms: 'roomId' }[section];
      return draft.requirements.filter(req => req[field] === item.id);
    };
    const relatedVisits = item => {
      const field = { classes: 'classId', teachers: 'teacherId', rooms: 'roomId' }[section];
      return field ? (draft.visits || []).filter(visit => visit[field] === item.id) : [];
    };

    function entityList() {
      return `<div class="tts-list"><div class="tts-list-title"><span>${meta.singular} 목록</span><span>${items.length}</span></div>
        <div class="tts-list-items">${items.map(item => `<button type="button" data-do="select" data-id="${escape(item.id)}" class="tts-list-item" aria-pressed="${selectedId === item.id}">
          ${section === 'subjects' ? `<span class="tts-dot" data-color="${colorOf(item)}"></span>` : icon(sectionIcons[section])}
          <span class="tts-item-name">${escape(item.name) || '이름 없음'}</span></button>`).join('')}</div>
        <button type="button" class="tts-list-add" data-do="add">${icon('plus')}${section === 'classes' ? '이름으로 추가' : meta.singular + ' 추가'}</button></div>`;
    }

    function roomOptions(value) {
      return `<option value="" ${value ? '' : 'selected'}>미지정</option>${options(draft.rooms, value)}`;
    }
    function assignRoom(req, id) {
      if (id) req.roomId = id;
      else delete req.roomId;
    }

    function assignmentScope(teacher) {
      return teacher?.assignmentMode === 'separate' ? term + '학기' : '1·2학기 공통';
    }

    function teacherTermControl(teacher) {
      const separate = teacher.assignmentMode === 'separate';
      const otherTerm = 3 - term;
      const merging = !separate && model.teachers.find(row => row.id === teacher.id)?.assignmentMode === 'separate';
      const help = separate
        ? `${term}학기 담당 수업을 입력하세요. 이 학기에 맡은 수업이 없으면 배정을 비워 두세요.`
        : merging ? `저장하면 이 교사의 ${otherTerm}학기 담당 수업도 아래 ${term}학기 배정으로 바뀝니다.`
          : '담당 반·과목, 주당 시수와 특별실을 두 학기에 함께 사용합니다.';
      return `<div class="tts-term-control">
        <label class="tts-field"><span>담당 수업 적용 학기</span><select data-assignment-mode aria-describedby="tts-term-help">
          <option value="shared" ${separate ? '' : 'selected'}>1·2학기 공통</option>
          <option value="separate" ${separate ? 'selected' : ''}>학기별로 다르게</option></select></label>
        <p class="tts-help" id="tts-term-help">${help}</p>
        ${separate && context.editOtherTerm ? `<button class="tts-btn" type="button" data-do="edit-other-term">저장하고 ${otherTerm}학기 담당 수업 편집</button>` : ''}
      </div>`;
    }

    function assignments(item) {
      const rows = related(item);
      const forTeacher = section === 'teachers';
      const field = forTeacher ? 'subjectId' : 'teacherId';
      const label = forTeacher ? '담당 과목' : '담당 교사';
      const choices = forTeacher ? draft.subjects : draft.teachers;
      const ready = draft.classes.length > 0 && choices.length > 0;
      const message = ready ? '아직 배정된 수업이 없습니다.' : `수업을 배정하려면 학급과 ${forTeacher ? '과목을' : '교사를'} 먼저 등록하세요.`;
      const title = forTeacher ? '담당 수업' : '수업 배정';
      const scope = term && forTeacher ? assignmentScope(item) + ' ' : '';
      return `<section class="tts-section"><div class="tts-section-head"><h3>${scope}${title}</h3><span class="tts-metadata" data-total>주 ${rows.reduce((sum, req) => sum + Number(req.hours || 0), 0)}차시</span></div>
        ${term && forTeacher ? teacherTermControl(item) : ''}
        ${rows.length ? `<div class="tts-assign-head" aria-hidden="true"><span>학급</span><span>${label}</span><span>주당 시수</span><span>특별실</span></div>
          ${rows.map(req => `<div class="tts-assign-row" data-row="${escape(req.id)}">
            <label class="tts-assign-field"><span>학급</span><select data-field="classId" aria-label="배정 학급">${options(draft.classes, req.classId)}</select></label>
            <label class="tts-assign-field"><span>${label}</span><select data-field="${field}" aria-label="${label}">${options(choices, req[field])}</select></label>
            <label class="tts-assign-field"><span>주당 시수</span><input type="number" data-field="hours" min="1" max="40" step="1" value="${escape(req.hours)}" aria-label="주당 시수"></label>
            <label class="tts-assign-field"><span>특별실</span><select data-field="roomId" aria-label="수업 장소">${roomOptions(req.roomId)}</select></label>
            <button type="button" class="tts-icon-btn tts-remove-row" data-do="remove-row" aria-label="수업 배정 삭제">${icon('trash')}</button>
            <div class="tts-row-options"><label class="tts-pair"><input type="checkbox" data-field="consecutive" ${req.consecutive ? 'checked' : ''}>2차시씩 연속 편성</label>
              ${term && !forTeacher ? `<span class="tts-row-term">${assignmentScope(draft.teachers.find(t => t.id === req.teacherId))}</span>` : ''}</div>
          </div>`).join('')}` : `<p class="tts-empty">${message}</p>`}
        <button type="button" class="tts-inline-add" data-do="add-row" ${ready ? '' : 'disabled'}>${icon('plus')}수업 배정 추가</button>
        ${draft.integration && ready ? `<fieldset class="tts-bulk"><legend>학년 전체 반에 배정</legend>
          <label>학년<select data-bulk-grade>${gradeOptions(globalThis.TimetableEngine.gradeOf(draft.classes[0]))}</select></label>
          <label>${label}<select data-bulk-choice>${options(choices, choices[0].id)}</select></label>
          <label>반마다 주당 시수<input data-bulk-hours type="number" value="1" min="1" max="40"></label>
          <label>특별실<select data-bulk-room>${roomOptions('')}</select></label>
          <label class="tts-pair"><input type="checkbox" data-bulk-pair>2차시씩 연속</label>
          <button type="button" class="tts-btn" data-do="bulk-add">미배정 반에 추가</button></fieldset>` : ''}</section>`;
    }

    function subjectMapping(item) {
      if (!draft.integration) return '';
      const courses = new Map();
      for (const grade of grades) for (const subject of AcademicCurriculum.get(grade,draft.integration.year).subjects) courses.set(subject.id,subject);
      const originId = item.assignmentSubjectId || item.id;
      const selected = item.academicSubjectId ?? (courses.has(originId) ? originId : '');
      return `<label class="tts-field"><span>시수를 반영할 교육과정 과목</span><select data-academic-subject>
        <option value="">미지정</option>${options([...courses.values()], selected)}</select></label>`;
    }

    function roomAssignments(item) {
      const names = list => new Map(list.map(entry => [entry.id, entry.name]));
      const classes = names(draft.classes), subjects = names(draft.subjects), teachers = names(draft.teachers), rooms = names(draft.rooms);
      const label = req => [classes.get(req.classId), subjects.get(req.subjectId), teachers.get(req.teacherId), `주 ${req.hours}차시`].join(' · ');
      const assigned = related(item);
      const candidates = draft.requirements.filter(req => req.roomId !== item.id);
      return `<section class="tts-section"><div class="tts-section-head"><h3>특별실 사용 수업</h3><span class="tts-metadata">주 ${assigned.reduce((sum, req) => sum + req.hours, 0)}차시</span></div>
        ${assigned.length ? `<ul class="tts-room-lessons">${assigned.map(req => `<li><label>
            <span>${escape(label(req))}</span>
            <select data-room-for="${escape(req.id)}" aria-label="${escape(label(req))} 수업 장소">${roomOptions(item.id)}</select>
          </label></li>`).join('')}</ul>` : '<p class="tts-empty">이 특별실을 사용하는 수업이 없습니다.</p>'}
        ${candidates.length ? `<div class="tts-room-add"><label class="tts-field"><span>이 특별실에서 진행할 수업</span>
            <select data-room-candidate><option value="">수업 선택</option>${candidates.map(req => `<option value="${escape(req.id)}">${escape(label(req))} (${escape(rooms.get(req.roomId) || '미지정')})</option>`).join('')}</select>
          </label><button class="tts-btn" type="button" data-do="assign-room" disabled>장소 지정</button></div>`
          : !draft.requirements.length ? '<p class="tts-help">전담 교사나 과목에 수업을 먼저 배정하면 사용할 특별실을 지정할 수 있습니다.</p>' : ''}</section>`;
    }

    function roomBookings(item) {
      const bookings = item.bookings ?? [];
      return `<section class="tts-section"><h3>고정 사용</h3>
        <p class="tts-help">행사처럼 전담 편성 전에 확보할 시간을 예약합니다. 학급을 지정하면 그 반과 장소 한 자리를, 비워 두면 장소 전체를 예약합니다.</p>
        ${bookings.map(booking => {
          const day = Math.floor(booking.slot / 8), period = booking.slot % 8;
          return `<div class="tts-booking" data-booking="${escape(booking.id)}">
            <label class="tts-field"><span>사용명</span><input data-booking-field="label" value="${escape(booking.label)}" placeholder="예: 담임 과학" required></label>
            <label class="tts-field"><span>사용 학급</span><select data-booking-field="classId"><option value="">미지정</option>${options(draft.classes, booking.classId)}</select></label>
            <label class="tts-field"><span>요일</span><select data-booking-field="day">${days.map((name, d) => `<option value="${d}" ${d === day ? 'selected' : ''}>${name}요일</option>`).join('')}</select></label>
            <label class="tts-field"><span>교시</span><select data-booking-field="period">${Array.from({length: draft.periods}, (_, p) => `<option value="${p}" ${p === period ? 'selected' : ''}>${p + 1}교시</option>`).join('')}${period >= draft.periods ? `<option value="${period}" selected>${period + 1}교시 (현재 범위 밖)</option>` : ''}</select></label>
            <button type="button" class="tts-icon-btn tts-remove-row" data-do="remove-booking" aria-label="고정 사용 삭제">${icon('trash')}</button>
          </div>`;
        }).join('')}
        <button type="button" class="tts-inline-add" data-do="add-booking">${icon('plus')}고정 사용 추가</button></section>`;
    }

    function roomSettings(room) {
      const auditorium = TimetableVisits.isAuditorium(room);
      return `<div class="tts-room-settings">
        <label class="tts-field"><span>장소 유형</span><select data-room-kind>
          <option value="standard" ${auditorium ? '' : 'selected'}>일반 특별실</option>
          <option value="auditorium" ${auditorium ? 'selected' : ''}>강당</option></select></label>
        <label class="tts-field"><span>한 교시 최대 학급 수</span>
          <input data-room-capacity type="number" min="1" step="1" required value="${auditorium ? escape(room.capacity ?? 1) : 1}" ${auditorium ? '' : 'disabled'}>
        </label></div>`;
    }

    const allocationTime = slot => days[Math.floor(slot / 8)] + '요일 ' + (slot % 8 + 1) + '교시';
    const allocationKey = row => row.classId ? 'class:' + row.classId : 'grade:' + row.grade;
    function allocationChoices(room) {
      const registered = new Set(draft.classes.map(cls => TimetableEngine.gradeOf(cls)));
      const targets = [
        ...grades.filter(n => registered.has(n)).map(grade => ({grade, name: grade + '학년 공동 사용'})),
        ...draft.classes.map(cls => ({classId: cls.id, name: cls.name}))
      ];
      const target = targets.find(row => allocationKey(row) === allocationTarget) || targets[0];
      const lessons = context.lessons || [];
      const issue = draft.requirements.length && !lessons.length ? '전담시간표를 먼저 생성해 주세요.' : TimetableEngine.validate(draft, lessons);
      const slots = target && !issue ? TimetableRoomAllocations.availableSlots(draft, lessons, room.id, target, editingAllocation) : [];
      return {target, targets, issue, slots};
    }

    function roomAllocations(room) {
      const {target, targets, issue, slots} = allocationChoices(room);
      if (editingAllocation && target && allocationTarget !== allocationKey(target)) allocationSlot = '';
      if (target) allocationTarget = allocationKey(target);
      if (!slots.includes(Number(allocationSlot))) allocationSlot = '';
      const rows = room.allocations || [];
      const conflicts = !issue && rows.length ? TimetableRoomAllocations.resolve(draft, context.lessons || []).conflicts : [];
      const option = row => `<option value="${escape(allocationKey(row))}" ${allocationKey(row) === allocationTarget ? 'selected' : ''}>${escape(row.name)}</option>`;
      const help = issue || (!target ? '배정할 학급을 먼저 등록해 주세요.' : '전담·기간·순환 수업과 고정 사용을 반영한 빈 시간만 선택할 수 있습니다. 학년 공동 사용은 한 학급 자리를 사용합니다.');
      return `<section class="tts-section" data-room-allocations><h3>빈 시간 배정</h3><p class="tts-help">${escape(help)}</p>
        ${rows.length ? `<ul class="tts-allocation-list">${rows.map(row => {
          const name = targets.find(t => allocationKey(t) === allocationKey(row))?.name || (row.grade ? row.grade + '학년 공동 사용' : '미등록 학급');
          const label = name + ' · ' + allocationTime(row.slot);
          const conflict = conflicts.find(c => c.roomId === room.id && c.id === row.id);
          return `<li><div><span>${escape(label)}</span>${conflict ? `<p class="tts-allocation-conflict">미배정 · ${escape(conflict.message)}</p>` : ''}</div>
            <button type="button" class="tts-btn" data-do="edit-allocation" data-id="${escape(row.id)}" aria-label="${escape(label)} 수정" ${target && !issue ? '' : 'disabled'}>수정</button>
            <button type="button" class="tts-icon-btn" data-do="remove-allocation" data-id="${escape(row.id)}" aria-label="${escape(label)} 삭제">${icon('trash')}</button></li>`;
        }).join('')}</ul>` : ''}
        ${target && !issue ? `<div class="tts-allocation-entry">
          <label class="tts-field"><span>배정 대상</span><select data-allocation-target>
            <optgroup label="학년 공동 사용">${targets.filter(row => row.grade).map(option).join('')}</optgroup>
            <optgroup label="개별 학급">${targets.filter(row => row.classId).map(option).join('')}</optgroup></select></label>
          <label class="tts-field"><span>배정 가능한 시간</span><select data-allocation-slot ${slots.length ? '' : 'disabled'}>
            <option value="">${slots.length ? '요일·교시 선택' : '배정 가능한 시간 없음'}</option>
            ${slots.map(slot => `<option value="${slot}" ${String(slot) === allocationSlot ? 'selected' : ''}>${allocationTime(slot)}</option>`).join('')}</select></label>
          <button class="tts-btn" type="button" data-do="apply-allocation" ${allocationSlot === '' ? 'disabled' : ''}>${editingAllocation ? '수정 반영' : '배정 추가'}</button>
          ${editingAllocation ? '<button class="tts-btn" type="button" data-do="cancel-allocation">수정 취소</button>' : ''}</div>` : ''}
        </section>`;
    }

    function refreshAllocations(room) {
      body.querySelector('[data-room-allocations]').outerHTML = roomAllocations(room);
    }
    function applyAllocation(room) {
      const {target, slots} = allocationChoices(room);
      if (!target || allocationSlot === '' || !slots.includes(Number(allocationSlot))) {
        feedback.textContent = '배정할 수 있는 요일·교시를 선택해 주세요.';
        return false;
      }
      const updated = {id: editingAllocation || newId(), slot: Number(allocationSlot),
        ...(target.classId ? {classId: target.classId} : {grade: target.grade})};
      const rows = room.allocations ??= [];
      const index = rows.findIndex(row => row.id === editingAllocation);
      if (index >= 0) rows[index] = updated;
      else rows.push(updated);
      editingAllocation = null;
      allocationSlot = '';
      refreshAllocations(room);
      return true;
    }

    function blockedSlots(item) {
      const blocked = (section === 'classes' ? draft.classBlocked?.[item.id] : item.blocked) ?? [];
      const title = section === 'rooms' ? '특별실 사용 불가 시간' : '수업 불가 시간';
      const stateLabel = section === 'rooms' ? '특별실 사용 불가' : '수업 불가';
      const heading = days.map(day => `<th scope="col">${day}</th>`).join('');
      const rows = Array.from({ length: draft.periods }, (_, period) => `<tr><th scope="row">${period + 1}교시</th>${days.map((day, dayIdx) => {
        const slot = dayIdx * 8 + period;
        const pressed = blocked.includes(slot);
        return `<td><button type="button" data-do="slot" data-slot="${slot}" aria-label="${day}요일 ${period + 1}교시 ${stateLabel}" aria-pressed="${pressed}"><span aria-hidden="true">${pressed ? '×' : '·'}</span></button></td>`;
      }).join('')}</tr>`).join('');
      return `<section class="tts-section"><h3>${title}</h3><p class="tts-help">${section === 'rooms' ? '이 특별실을 사용할 수 없는 교시를 선택하세요.' : '수업을 비워 둘 교시를 선택하세요.'}</p>
        <table class="tts-slots" aria-label="${title} 선택"><thead><tr><th scope="col">교시</th>${heading}</tr></thead><tbody>${rows}</tbody></table></section>`;
    }

    function bookingsForClass(item) {
      return draft.rooms.flatMap(room => (room.bookings || []).filter(row => row.classId === item.id)
        .map(booking => ({room, booking})));
    }

    function bookingChoices(item) {
      const bookings = bookingsForClass(item);
      if (!bookings.length) return '';
      const others = draft.classes.filter(cls => cls !== item).map(cls => ({id:'class:' + cls.id, name:'학급 변경 · ' + cls.name}));
      return `<p>이 학급의 고정 예약 ${bookings.length}건을 어떻게 처리할까요?</p>` +
        bookings.map(({room, booking}, i) => `<label class="tts-field">
          <span>${escape(room.name)} · ${escape(booking.label)} · ${days[Math.floor(booking.slot / 8)]}요일 ${booking.slot % 8 + 1}교시</span>
          <select data-booking-action="${i}" required><option value="">처리 방법 선택</option>
            <option value="remove">예약 삭제</option>${options(others)}<option value="whole">장소 전체 사용으로 전환</option>
          </select></label>`).join('');
    }

    function settleBookings(item) {
      const bookings = bookingsForClass(item);
      for (const [i, row] of bookings.entries()) {
        const select = body.querySelector(`[data-booking-action="${i}"]`);
        row.action = select?.value;
        row.target = draft.classes.find(cls => cls !== item && 'class:' + cls.id === row.action);
        if (!row.target && row.action !== 'remove' && row.action !== 'whole') {
          feedback.textContent = '학급을 삭제하기 전에 고정 예약의 처리 방법을 선택해 주세요.';
          select?.focus();
          return false;
        }
      }
      for (const {room, booking, action, target} of bookings) {
        if (action === 'remove') room.bookings = room.bookings.filter(row => row !== booking);
        else if (action === 'whole') delete booking.classId;
        else booking.classId = target.id;
      }
      return true;
    }

    function itemDetail(item) {
      if (!item) return `<div class="tts-detail tts-detail-empty"><span class="tts-empty-icon">${icon(sectionIcons[section])}</span><p>등록된 ${meta.singular}${section === 'subjects' ? '이' : section === 'teachers' ? '가' : '이'} 없습니다.</p><button class="tts-btn" data-do="add" type="button">${meta.singular} 추가</button></div>`;
      return `<div class="tts-detail"><div class="tts-detail-head"><h3>${meta.singular} 정보</h3><button type="button" class="tts-delete" data-do="delete">${icon('trash')}삭제</button></div>
        ${confirmDelete ? `<div class="tts-confirm"><p><strong>${escape(item.name)}</strong> ${section === 'rooms'
          ? `특별실을 삭제할까요? 연결된 수업 ${related(item).length + relatedVisits(item).length}건은 장소 미지정으로 바뀝니다.${item.bookings?.length ? ` 이 특별실의 고정 사용 ${item.bookings.length}건도 삭제됩니다.` : ''}${item.allocations?.length ? ` 빈 시간 배정 ${item.allocations.length}건도 삭제됩니다.` : ''}`
          : `항목과 연결된 수업 배정 ${related(item).length}건${relatedVisits(item).length ? ` 및 기간 수업 ${relatedVisits(item).length}건` : ''}${section === 'subjects' ? ` 및 시간 조건 ${draft.timeRules.filter(rule => rule.subjectId === item.id).length}건` : ''}${section === 'classes' ? ` 및 특별실 빈 시간 배정 ${draft.rooms.reduce((sum, room) => sum + (room.allocations || []).filter(row => row.classId === item.id).length, 0)}건` : ''}을 삭제할까요?`}</p>
          ${section === 'classes' ? bookingChoices(item) : ''}
          <button type="button" class="tts-btn" data-do="keep">취소</button><button type="button" class="tts-btn tts-danger" data-do="confirm-delete">삭제하기</button></div>` : ''}
        <label class="tts-field"><span>${meta.singular} 이름</span><input data-name type="text" value="${escape(item.name)}" required></label>
        ${section === 'subjects' ? subjectMapping(item) : ''}
        ${section === 'classes' ? `<label class="tts-field tts-grade-field"><span>학년</span><select data-class-grade><option value="" ${item.grade == null ? 'selected' : ''}>${autoGradeLabel(item)}</option>${gradeOptions(item.grade)}</select></label>` : ''}
        ${section === 'subjects' ? `<fieldset class="tts-colors"><legend>과목 색상</legend>${colors.map(([value, label]) => `<button type="button" data-do="color" data-color="${value}" aria-pressed="${item.color === value}" title="${label}" aria-label="${label}">${item.color === value ? icon('check') : ''}</button>`).join('')}</fieldset>` : ''}
        ${section === 'rooms' ? roomSettings(item) + roomAllocations(item) + roomAssignments(item) + roomBookings(item) : ''}
        ${section === 'subjects' || section === 'teachers' ? assignments(item) : ''}
        ${section !== 'subjects' ? blockedSlots(item) : ''}</div>`;
    }

    function ruleTitle(rule) {
      const subject = draft.subjects.find(item => item.id === rule.subjectId);
      return `${rule.grade}학년 · ${subject?.name ?? '과목 미지정'}`;
    }
    function ruleSummary(rule) {
      return rule.mode === 'minimum' ? `선택 시간에 주 ${Number.isInteger(rule.hours) ? rule.hours : '…'}차시 이상` : '선택 시간에만 배정';
    }
    function timeSummary(slots) {
      if (!slots.length) return '시간을 선택해 주세요.';
      const groups = new Map();
      days.forEach((day, index) => {
        const periods = [...new Set(slots.filter(slot => Math.floor(slot / 8) === index).map(slot => slot % 8 + 1))].sort((a, b) => a - b);
        if (!periods.length) return;
        const ranges = [];
        for (const period of periods) {
          const last = ranges.at(-1);
          if (last && last.end + 1 === period) last.end = period;
          else ranges.push({ start: period, end: period });
        }
        const label = ranges.map(({ start, end }) => start === end ? start : `${start}~${end}`).join('·') + '교시';
        if (!groups.has(label)) groups.set(label, { days: [], count: 0 });
        const group = groups.get(label);
        group.days.push(day);
        group.count += periods.length;
      });
      const entries = [...groups];
      const brief = entries.slice(0, 2).map(([label, group]) => `${group.days.join('·')} ${label}`).join(', ');
      const remainder = entries.slice(2).reduce((sum, [, group]) => sum + group.count, 0);
      return remainder ? `${brief} 외 ${remainder}칸` : brief;
    }
    function targetSummary(rule) {
      const assigned = new Set(draft.requirements.filter(req => req.subjectId === rule.subjectId).map(req => req.classId));
      const count = draft.classes.filter(cls => assigned.has(cls.id) && globalThis.TimetableEngine?.gradeOf?.(cls) === rule.grade).length;
      return count ? `담당 수업이 등록된 ${count}개 학급에 적용됩니다.` : '이 학년·과목의 담당 수업을 등록하면 적용됩니다.';
    }
    function ruleSlots(rule) {
      const visibleCount = rule.slots.filter(slot => slot % 8 < draft.periods).length;
      const hiddenCount = rule.slots.length - visibleCount;
      const chosen = new Set(rule.slots);
      const axisButton = (axis, index, label, slots) => {
        const count = slots.filter(slot => chosen.has(slot)).length;
        const pressed = count === slots.length ? 'true' : count > 0 ? 'mixed' : 'false';
        return `<button type="button" data-do="rule-axis" data-axis="${axis}" data-index="${index}" aria-pressed="${pressed}" aria-label="${label} 전체 선택">${axis === 'day' ? days[index] : label}</button>`;
      };
      const header = days.map((day, i) => `<th scope="col">${axisButton('day', i, day + '요일', Array.from({ length: draft.periods }, (_, p) => i * 8 + p))}</th>`).join('');
      const rows = Array.from({ length: draft.periods }, (_, p) => {
        const period = axisButton('period', p, (p + 1) + '교시', days.map((_, d) => d * 8 + p));
        return `<tr><th scope="row">${period}</th>${days.map((day, d) => {
          const slot = d * 8 + p;
          return `<td><button type="button" data-do="rule-cell" data-slot="${slot}" aria-pressed="${chosen.has(slot)}" aria-label="${day}요일 ${p + 1}교시"><span aria-hidden="true">${chosen.has(slot) ? '✓' : '·'}</span></button></td>`;
        }).join('')}</tr>`;
      }).join('');
      return `<div class="tts-slot-label"><span>배정 시간 선택</span><span class="tts-metadata">${visibleCount}칸 선택</span></div>
        <p class="tts-help">요일이나 교시를 누르면 해당 줄 전체를 선택할 수 있습니다.</p>
        <table class="tts-slots tts-rule-slots" aria-label="요일과 교시별 배정 시간"><thead><tr><th scope="col">교시</th>${header}</tr></thead><tbody>${rows}</tbody></table>
        ${hiddenCount ? `<p class="tts-help">현재 하루 교시 수를 벗어난 선택 ${hiddenCount}칸도 보관됩니다.</p>` : ''}`;
    }
    function ruleCard(rule) {
      const expanded = rule.id === openRuleId;
      return `<article class="tts-rule" data-rule="${escape(rule.id)}">
        <div class="tts-rule-head"><button class="tts-rule-toggle" type="button" data-do="rule-toggle" aria-expanded="${expanded}"><span class="tts-rule-caption"><strong data-rule-title>${escape(ruleTitle(rule))}</strong><span data-rule-summary>${escape(ruleSummary(rule))}</span><span data-rule-times>${timeSummary(rule.slots)}</span></span><span class="tts-rule-chevron" aria-hidden="true"></span></button>
          <button class="tts-icon-btn tts-remove-row" type="button" data-do="rule-remove" aria-label="${escape(ruleTitle(rule))} 조건 삭제">${icon('trash')}</button></div>
        ${expanded ? `<div class="tts-rule-form"><div class="tts-rule-targets">
          <label class="tts-field"><span>적용 학년</span><select data-rule-field="grade">${gradeOptions(rule.grade)}</select></label>
          <label class="tts-field"><span>적용 과목</span><select data-rule-field="subjectId">${options(draft.subjects, rule.subjectId)}</select></label>
          <p class="tts-help tts-target-summary" data-target-summary>${targetSummary(rule)}</p></div>
          <div class="tts-rule-mode"><label class="tts-field"><span>배정 방식</span><select data-rule-field="mode"><option value="only" ${rule.mode === 'only' ? 'selected' : ''}>선택 시간에만 배정</option><option value="minimum" ${rule.mode === 'minimum' ? 'selected' : ''}>선택 시간에 최소 시수 배정</option></select></label>
          ${rule.mode === 'minimum' ? `<label class="tts-field"><span>학급당 주 최소 시수</span><input type="number" data-rule-field="hours" min="1" step="1" value="${Number.isSafeInteger(rule.hours) ? rule.hours : ''}"></label>` : ''}</div>
          <div class="tts-rule-grid">${ruleSlots(rule)}</div></div>` : ''}</article>`;
    }
    function ruleSection() {
      return `<section class="tts-rule-section"><h3>학년·과목별 시간 조건</h3>
        <p class="tts-help">선택한 학년의 각 학급에 적용합니다. 같은 학년·과목에 ‘선택 시간에만 배정’ 조건이 여러 개면 공통으로 선택한 시간에 배정합니다.</p>
        <div class="tts-rules">${draft.timeRules.map(ruleCard).join('')}</div>
        ${draft.subjects.length ? '' : '<p class="tts-help">시간 조건에 사용할 과목을 먼저 등록해 주세요.</p>'}
        <button type="button" class="tts-inline-add" data-do="rule-add" ${draft.subjects.length ? '' : 'disabled'}>${icon('plus')}시간 조건 추가</button></section>`;
    }
    function teacherConditions() {
      if (!draft.teachers.length) return '<p class="tts-empty">교사·담당 수업에서 교사를 먼저 등록하세요.</p>';
      const configured = draft.preferences?.teachers || {};
      const pref = Object.hasOwn(configured,teacherId) ? configured[teacherId] : {};
      const list = draft.teachers.map(t => ({id:t.id,name:t.name+(Object.hasOwn(configured,t.id) ? ' · 설정됨' : '')}));
      const hours = draft.requirements.filter(r => r.teacherId === teacherId).reduce((n,r) => n+r.hours,0);
      function limit(key,label,blank = '제한 없음') {
        const count = Math.min(8,Math.max(draft.periods,pref[key] || 0));
        return `<label class="tts-field"><span>${label}</span><select data-pref-limit="${key}">
          <option value="">${blank}</option>${Array.from({length:count},(_,i) =>
            `<option value="${i+1}" ${pref[key] === i+1 ? 'selected' : ''} ${i>=draft.periods ? 'disabled' : ''}>${i+1}${key==='freePeriods' ? '교시' : '차시'}${i>=draft.periods ? ' (현재 범위 밖)' : ''}</option>`
          ).join('')}</select></label>`;
      }
      function choices(key,title,labels) {
        return `<fieldset class="tts-pref-options"><legend>${title}</legend><div>${labels.map((label,index) =>
          `<label><input type="checkbox" data-pref-pick="${key}" value="${index}" ${pref[key]?.includes(index) ? 'checked' : ''}>${label}</label>`
        ).join('')}</div></fieldset>`;
      }
      const outside = pref.periods?.filter(n => n>=draft.periods).map(n => (n+1)+'교시') || [];
      return `<div class="tts-pref-person">
          <label class="tts-field"><span>담당 교사 · 주 ${hours}차시</span><select data-pref-teacher>${options(list,teacherId)}</select></label>
          <button type="button" class="tts-btn" data-do="reset-teacher">이 교사 초기화</button>
        </div>
        <section class="tts-pref-section">
          <h3><span>필수</span> 하루 수업 한도</h3>
          <p class="tts-help">제한을 설정하면 해당 교시 수를 넘길 수 없습니다. 연속 수업도 교시마다 한 차시로 셉니다.</p>
          <div class="tts-pref-fields">${limit('maxDaily','하루 최대 수업 시수')}${limit('maxConsecutive','최대 연속 수업 시수')}</div>
        </section>
        <section class="tts-pref-section">
          <h3><span>희망</span> 수업 시간과 공강</h3>
          <p class="tts-help">여러 개를 고를 수 있습니다. 선택하지 않으면 모든 요일과 교시를 똑같이 고려합니다.</p>
          ${choices('days','선호 요일',days.map(day=>day+'요일'))}
          ${choices('periods','선호 교시',Array.from({length:draft.periods},(_,i)=>(i+1)+'교시'))}
          ${outside.length ? `<p class="tts-help">현재 범위 밖인 ${outside.join('·')}의 선택도 보관됩니다.</p>` : ''}
          <div class="tts-pref-fields">${limit('freePeriods','하루 희망 공강','지정 안 함')}</div>
          <p class="tts-help">하루 ${draft.periods}교시 중 수업을 맡지 않는 교시를 공강으로 셉니다.</p>
        </section>`;
    }

    function schoolConditions() {
      const pref = draft.preferences || {};
      return `<section class="tts-pref-section">
          <div class="tts-pref-head"><h3><span>희망</span> 전교 공통</h3>
            <button type="button" class="tts-btn" data-do="reset-school">전교 희망 초기화</button>
          </div>
          ${schoolPreferences.map(([key,label,help]) =>
            `<label class="tts-pref-check"><input type="checkbox" data-pref-school="${key}" ${pref[key] ? 'checked' : ''}>
              <span>${label}<small>${help}</small></span></label>`).join('')}
        </section>
        <section class="tts-pref-section">
          <div class="tts-pref-head"><h3><span>희망</span> 과목별 시간대</h3>
            ${draft.subjects.length ? '<button type="button" class="tts-btn" data-do="reset-subjects">과목 희망 초기화</button>' : ''}
          </div>
          ${draft.subjects.length ? `<div class="tts-pref-fields">${draft.subjects.map(subject => {
            const value = pref.subjects?.[subject.id];
            return `<label class="tts-field"><span>${escape(subject.name)}</span><select data-pref-subject="${escape(subject.id)}">
              <option value="">선호 없음</option>
              <option value="am" ${value === 'am' ? 'selected' : ''}>오전 (1~4교시)</option>
              <option value="pm" ${value === 'pm' ? 'selected' : ''} ${draft.periods<5 ? 'disabled' : ''}>오후 (5교시부터)</option>
            </select></label>`;
          }).join('')}</div>` : '<p class="tts-help">과목·수업 배정에서 과목을 먼저 등록하세요.</p>'}
        </section>`;
    }

    function basicConditions() {
      return `<section class="tts-condition">${draft.integration ?
        `<div><h3>학년별 배정 가능 교시</h3><p>학교 기본정보의 월~금 교시 수를 적용합니다. 다른 교과가 이미 배정된 교시는 제외합니다. 정규 전담 편성은 1~8교시를 지원합니다.</p>
          ${Object.entries(draft.integration.grades).map(([g,data])=>`<p>${escape(g)}학년 · ${data.hours.map((n,i)=>days[i]+' '+escape(n)).join(' / ')}</p>`).join('')}</div>` :
        `<div><h3><label for="tts-periods">하루 교시 수</label></h3><p>월요일부터 금요일까지 같은 교시 수를 적용합니다.</p></div>
        <select id="tts-periods" data-periods>${Array.from({ length: 8 }, (_, i) => `<option value="${i + 1}" ${i + 1 === draft.periods ? 'selected' : ''}>${i + 1}교시</option>`).join('')}</select>`}</section>
        <section class="tts-condition"><div><h3><label for="tts-spread">같은 과목 수업 분산</label></h3><p id="tts-spread-desc">한 학급의 같은 과목을 하루에 최대 한 번 배정합니다. 2차시 연속 수업은 한 번으로 봅니다.</p></div>
        <label class="tts-switch"><input id="tts-spread" data-spread type="checkbox" role="switch" aria-describedby="tts-spread-desc" ${draft.spreadDays ? 'checked' : ''}><span aria-hidden="true"></span></label></section>${ruleSection()}`;
    }
    function conditionSettings() {
      return `<div class="tts-condition-body">
        <div class="tts-condition-nav" role="group" aria-label="배정 조건 종류">
          ${Object.entries(panels).map(([key,label]) => `<button type="button" data-do="panel" data-panel="${key}" aria-pressed="${panel===key}">${label}</button>`).join('')}
        </div>
        ${panel==='teachers' ? teacherConditions() : panel==='school' ? schoolConditions() : basicConditions()}
      </div>`;
    }
    function showConditions(next, selector) {
      panel = next;
      render();
      if (!selector) body.scrollTop = 0;
      body.querySelector(selector || `[data-panel="${panel}"]`)?.focus({preventScroll:true});
    }

    function gradeCountPanel() {
      return `<section class="tts-grade-counts" aria-labelledby="tts-count-title">
        <div class="tts-section-head"><h3 id="tts-count-title">학년별 학급 수</h3><span class="tts-metadata" data-count-summary role="status"></span></div>
        <p id="tts-count-help" class="tts-help">학년마다 필요한 전체 학급 수를 0~99개로 입력하세요. 부족한 반만 추가합니다. 학급 수를 줄이려면 아래 학급 목록에서 해당 반을 선택해 삭제하세요. 빈칸은 현재 학급 수를 유지합니다.</p>
        <div class="tts-count-inputs">${grades.map(grade => `<label class="tts-field"><span>${grade}학년</span><input type="number" min="0" max="99" step="1" inputmode="numeric" data-grade-count="${grade}" aria-label="${grade}학년 학급 수" aria-describedby="tts-count-help"></label>`).join('')}</div>
      </section><div class="tts-class-editor"></div>`;
    }

    function syncGradeCounts() {
      const actual = grades.map(() => 0);
      for (const cls of draft.classes) {
        const grade = globalThis.TimetableEngine.gradeOf(cls);
        if (grade) actual[grade - 1]++;
      }
      let additions = 0;
      for (const input of body.querySelectorAll('[data-grade-count]')) {
        const current = actual[Number(input.dataset.gradeCount) - 1];
        input.dataset.current = String(current);
        input.readOnly = current > 99 && !input.hasAttribute('data-edited');
        if (input.readOnly) input.title = '99개를 넘는 학년은 학급 목록에서 개별 편집할 수 있습니다.';
        else input.removeAttribute('title');
        if (!input.hasAttribute('data-edited')) input.value = String(current);
        if (input.validity.valid && input.value) additions += Math.max(0, input.valueAsNumber - current);
      }
      body.querySelector('[data-count-summary]').textContent = additions ? `저장 시 ${additions}개 학급 추가` : `등록된 학급 ${draft.classes.length}개`;
    }

    function render() {
      feedback.textContent = '';
      if (section === 'classes') {
        if (!body.querySelector('.tts-class-editor')) body.innerHTML = gradeCountPanel();
        // Keep the numeric inputs mounted while another class is selected, renamed or deleted.
        body.querySelector('.tts-class-editor').innerHTML = items.length
          ? `<div class="tts-split">${entityList()}${itemDetail(selected())}</div>`
          : `<div class="tts-empty-class-list"><button class="tts-btn" type="button" data-do="add">${icon('plus')}이름으로 추가</button></div>`;
        syncGradeCounts();
        return;
      }
      body.innerHTML = section === 'conditions' ? conditionSettings() : `<div class="tts-split">${entityList()}${itemDetail(selected())}</div>`;
    }
    function ruleElement(id) {
      return Array.from(body.querySelectorAll('[data-rule]')).find(el => el.dataset.rule === id);
    }
    function focusRule(id, selector) {
      ruleElement(id)?.querySelector(selector)?.focus();
    }
    function revealRule(id) {
      const card = ruleElement(id);
      if (card) body.scrollTop += card.getBoundingClientRect().top - body.getBoundingClientRect().top - 8;
    }
    function select(id) {
      editingAllocation = null;
      allocationSlot = '';
      selectedId = id;
      confirmDelete = false;
      render();
    }
    function focusName() {
      const field = body.querySelector('[data-name]');
      field?.focus();
      field?.select();
    }
    function focusListItem() {
      body.querySelector('.tts-list-item[aria-pressed="true"]')?.focus();
    }

    function save(openOtherTerm = false) {
      if (section === 'conditions') {
        for (const rule of draft.timeRules) {
          const missingTime = !rule.slots.length;
          const invalidHours = rule.mode === 'minimum' && (!Number.isSafeInteger(rule.hours) || rule.hours < 1);
          if (missingTime || invalidHours) {
            panel = 'basic';
            openRuleId = rule.id;
            render();
            feedback.textContent = `${ruleTitle(rule)} 조건에 ${missingTime ? '배정할 시간을 한 칸 이상 선택해 주세요.' : '학급당 주 최소 시수를 1 이상의 정수로 입력해 주세요.'}`;
            focusRule(rule.id, missingTime ? '[data-do="rule-cell"]' : '[data-rule-field="hours"]');
            return;
          }
        }
      }
      if (section !== 'conditions') {
        for (const item of items) {
          item.name = item.name.trim();
          if (!item.name) {
            select(item.id);
            feedback.textContent = `${meta.singular} 이름을 입력해 주세요.`;
            focusName();
            return;
          }
        }
      }
      if (section === 'rooms') {
        for (const room of items) {
          if (TimetableVisits.isAuditorium(room) && room.capacity !== undefined &&
              (!Number.isSafeInteger(room.capacity) || room.capacity < 1)) {
            select(room.id);
            feedback.textContent = '강당의 한 교시 최대 학급 수에 1 이상의 정수를 입력해 주세요.';
            body.querySelector('[data-room-capacity]').focus();
            return;
          }
          for (const booking of room.bookings ?? []) {
            booking.label = booking.label.trim();
            if (!booking.label) {
              select(room.id);
              feedback.textContent = '고정 사용의 사용명을 입력해 주세요.';
              const row = Array.from(body.querySelectorAll('[data-booking]')).find(el => el.dataset.booking === booking.id);
              row?.querySelector('[data-booking-field="label"]')?.focus();
              return;
            }
          }
        }
        if ((editingAllocation || allocationSlot !== '') && !applyAllocation(selected())) return;
      }
      if (section === 'subjects' || section === 'teachers') {
        const invalid = draft.requirements.find(req => !Number.isInteger(req.hours) || req.hours < 1 || req.hours > 40);
        if (invalid) {
          select(section === 'subjects' ? invalid.subjectId : invalid.teacherId);
          feedback.textContent = '주당 시수에 1부터 40 사이의 정수를 입력해 주세요.';
          Array.from(body.querySelectorAll('[data-row]')).find(row => row.dataset.row === invalid.id)?.querySelector('[data-field="hours"]')?.focus();
          return;
        }
      }
      const result = { ...draft };
      if (section === 'classes') {
        const counts = [];
        for (const input of body.querySelectorAll('[data-grade-count]')) {
          if (input.hasAttribute('data-edited') && !input.validity.valid) {
            feedback.textContent = `${input.dataset.gradeCount}학년 학급 수에 0부터 99까지의 정수를 입력해 주세요.`;
            input.setAttribute('aria-invalid', 'true');
            input.focus();
            return;
          }
          counts.push(input.readOnly || input.value === '' ? 0 : input.valueAsNumber);
          if (!input.readOnly && input.value !== '' && input.valueAsNumber < Number(input.dataset.current)) {
            feedback.textContent = `${input.dataset.gradeCount}학년은 현재 ${input.dataset.current}개 반입니다. 학급 수를 줄이려면 학급 목록에서 해당 반을 선택해 삭제하세요.`;
            input.setAttribute('aria-invalid', 'true');
            input.focus();
            return;
          }
        }
        const toAdd = globalThis.TimetableEngine.classesToAdd(draft.classes, counts);
        if (toAdd.length) result.classes = draft.classes.concat(toAdd.map(cls => ({ ...cls, id: newId() })));
      }
      if (!applyLockChanges(model,result)) return;
      const error = globalThis.TimetableEngine?.validate?.(result);
      if (error) {
        if (section === 'conditions') {
          const teacher = draft.teachers.find(t => error.startsWith(t.name+' 선생님의 하루 최대'));
          if (teacher) {
            teacherId = teacher.id;
            showConditions('teachers');
          }
        }
        feedback.textContent = error;
        return;
      }
      if (!Object.hasOwn(model, 'timeRules') && !result.timeRules.length) delete result.timeRules;
      if (!Object.hasOwn(model, 'rooms') && !result.rooms.length) delete result.rooms;
      const errorSaving = onSave(result);
      if (typeof errorSaving === 'string') { feedback.textContent = errorSaving; return; }
      dialog.close();
      if (openOtherTerm) context.editOtherTerm(selectedId);
    }

    dialog.addEventListener('focusin', event => {
      if (event.target.matches('[data-grade-count]:not([readonly])')) event.target.select();
    });

    dialog.addEventListener('input', event => {
      const input = event.target;
      const item = selected();
      feedback.textContent = '';
      if (input.matches('[data-grade-count]')) {
        input.toggleAttribute('data-edited', input.value === '' || input.valueAsNumber !== Number(input.dataset.current));
        input.removeAttribute('aria-invalid');
        syncGradeCounts();
      } else if (input.matches('[data-name]') && item) {
        const wasAuditorium = section === 'rooms' && TimetableVisits.isAuditorium(item);
        item.name = input.value;
        body.querySelector('.tts-list-item[aria-pressed="true"] .tts-item-name').textContent = item.name || '이름 없음';
        if (section === 'rooms' && wasAuditorium !== TimetableVisits.isAuditorium(item)) {
          delete item.capacity;
          body.querySelector('.tts-room-settings').outerHTML = roomSettings(item);
        }
        if (section === 'classes') {
          body.querySelector('[data-class-grade] option').textContent = autoGradeLabel(item);
          syncGradeCounts();
        }
      } else if (input.matches('[data-academic-subject]')) {
        item.academicSubjectId = input.value;
      } else if (input.matches('[data-assignment-mode]')) {
        item.assignmentMode = input.value;
        render();
        body.querySelector('[data-assignment-mode]').focus();
      } else if (input.matches('[data-class-grade]')) {
        if (input.value) item.grade = Number(input.value);
        else delete item.grade;
        syncGradeCounts();
      } else if (input.matches('[data-room-kind]')) {
        item.kind = input.value;
        delete item.capacity;
        const cap = body.querySelector('[data-room-capacity]');
        cap.disabled = item.kind !== 'auditorium';
        cap.value = 1;
      } else if (input.matches('[data-room-capacity]')) {
        item.kind = 'auditorium';
        item.capacity = input.valueAsNumber;
      } else if (input.matches('[data-allocation-target]')) {
        allocationTarget = input.value;
        allocationSlot = '';
        refreshAllocations(item);
        body.querySelector('[data-allocation-target]').focus();
      } else if (input.matches('[data-allocation-slot]')) {
        allocationSlot = input.value;
        body.querySelector('[data-do="apply-allocation"]').disabled = allocationSlot === '';
      } else if (input.matches('[data-room-candidate]')) {
        body.querySelector('[data-do="assign-room"]').disabled = !input.value;
      } else if (input.matches('[data-room-for]')) {
        const req = draft.requirements.find(entry => entry.id === input.dataset.roomFor);
        assignRoom(req, input.value);
        render();
        body.querySelector('[data-room-candidate]')?.focus();
      } else if (input.matches('[data-booking-field]')) {
        const booking = item.bookings.find(entry => entry.id === input.closest('[data-booking]').dataset.booking);
        switch (input.dataset.bookingField) {
          case 'label': booking.label = input.value; break;
          case 'day': booking.slot = Number(input.value) * 8 + booking.slot % 8; break;
          case 'period': booking.slot = Math.floor(booking.slot / 8) * 8 + Number(input.value); break;
          case 'classId':
            if (input.value) booking.classId = input.value;
            else delete booking.classId;
            break;
        }
      } else if (input.matches('[data-rule-field]')) {
        const card = input.closest('[data-rule]');
        const rule = draft.timeRules.find(entry => entry.id === card.dataset.rule);
        const field = input.dataset.ruleField;
        if (field === 'mode') {
          rule.mode = input.value;
          if (rule.mode === 'minimum') rule.hours = 1;
          else delete rule.hours;
          render();
          focusRule(rule.id, '[data-rule-field="mode"]');
          return;
        }
        if (field === 'grade') rule.grade = Number(input.value);
        else if (field === 'hours') rule.hours = input.valueAsNumber;
        else rule.subjectId = input.value;
        card.querySelector('[data-rule-title]').textContent = ruleTitle(rule);
        card.querySelector('[data-rule-summary]').textContent = ruleSummary(rule);
        card.querySelector('[data-target-summary]').textContent = targetSummary(rule);
        card.querySelector('[data-do="rule-remove"]').setAttribute('aria-label', ruleTitle(rule) + ' 조건 삭제');
      } else if (input.matches('[data-field]')) {
        const req = draft.requirements.find(entry => entry.id === input.closest('[data-row]').dataset.row);
        const key = input.dataset.field;
        if (key === 'roomId') assignRoom(req, input.value);
        else if (key === 'consecutive') {
          if (input.checked) req.consecutive = true;
          else delete req.consecutive;
        } else req[key] = key === 'hours' ? input.valueAsNumber : input.value;
        if (term && key === 'teacherId') {
          input.closest('[data-row]').querySelector('.tts-row-term').textContent =
            assignmentScope(draft.teachers.find(t => t.id === req.teacherId));
        }
        const total = related(item).reduce((sum, row) => sum + (Number(row.hours) || 0), 0);
        body.querySelector('[data-total]').textContent = `주 ${total}차시`;
      } else if (input.matches('[data-periods]')) {
        draft.periods = Number(input.value);
        const openRule = draft.timeRules.find(entry => entry.id === openRuleId);
        if (openRule) ruleElement(openRuleId).querySelector('.tts-rule-grid').innerHTML = ruleSlots(openRule);
      } else if (input.matches('[data-spread]')) {
        draft.spreadDays = input.checked;
      } else if (input.matches('[data-pref-teacher]')) {
        teacherId = input.value;
        showConditions('teachers','[data-pref-teacher]');
      } else if (input.matches('[data-pref-limit], [data-pref-pick]')) {
        const key = input.dataset.prefLimit || input.dataset.prefPick;
        let value = Number(input.value);
        if (input.dataset.prefPick) {
          const set = new Set(draft.preferences?.teachers?.[teacherId]?.[key] || []);
          if (input.checked) set.add(value);
          else set.delete(value);
          value = [...set].sort((a,b)=>a-b);
        }
        putPreference(draft,['preferences','teachers',teacherId,key],value);
        const teacher = draft.teachers.find(t => t.id === teacherId);
        body.querySelector('[data-pref-teacher]').selectedOptions[0].textContent = teacher.name+
          (Object.hasOwn(draft.preferences?.teachers || {},teacherId) ? ' · 설정됨' : '');
      } else if (input.matches('[data-pref-school]')) {
        putPreference(draft,['preferences',input.dataset.prefSchool],input.checked);
      } else if (input.matches('[data-pref-subject]')) {
        putPreference(draft,['preferences','subjects',input.dataset.prefSubject],input.value);
      }
      if (section === 'rooms' && input.matches('[data-name], [data-room-kind], [data-room-capacity], [data-booking-field]')) {
        refreshAllocations(item);
      }
    });

    dialog.addEventListener('click', event => {
      if (event.target === dialog) {
        const rect = dialog.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) requestClose();
        return;
      }
      const button = event.target.closest('[data-do]');
      if (!button) return;
      const item = selected();
      const card = button.closest('[data-rule]');
      const rule = card && draft.timeRules.find(entry => entry.id === card.dataset.rule);
      switch (button.dataset.do) {
        case 'close': requestClose(); break;
        case 'save': save(); break;
        case 'edit-other-term': save(true); break;
        case 'panel': showConditions(button.dataset.panel); break;
        case 'reset-teacher':
          putPreference(draft,['preferences','teachers',teacherId],null);
          showConditions('teachers','[data-pref-teacher]');
          break;
        case 'reset-subjects':
          putPreference(draft,['preferences','subjects'],null);
          showConditions('school','[data-do="reset-subjects"]');
          break;
        case 'reset-school':
          for (const [key] of schoolPreferences) putPreference(draft,['preferences',key],null);
          showConditions('school','[data-do="reset-school"]');
          break;
        case 'select': select(button.dataset.id); focusListItem(); break;
        case 'add': {
          const base = '새 ' + meta.singular;
          let name = base;
          for (let n = 2; items.some(entry => entry.name === name); n++) name = `${base} ${n}`;
          const added = { id: newId(), name };
          if (section === 'subjects') added.color = colors[items.length % colors.length][0];
          if (section === 'teachers' || section === 'rooms') added.blocked = [];
          items.push(added);
          select(added.id); focusName();
          break;
        }
        case 'delete':
        case 'keep':
          confirmDelete = button.dataset.do === 'delete';
          render();
          body.querySelector(confirmDelete ? '[data-do="keep"]' : '[data-do="delete"]')?.focus();
          break;
        case 'confirm-delete': {
          if (section === 'classes' && !settleBookings(item)) break;
          if (section === 'rooms') {
            for (const lesson of [...related(item), ...relatedVisits(item)]) assignRoom(lesson, '');
          } else {
            const removed = new Set(related(item).map(req => req.id));
            draft.requirements = draft.requirements.filter(req => !removed.has(req.id));
            if (draft.visits && (section === 'classes' || section === 'teachers')) {
              const removedVisits = new Set(relatedVisits(item));
              draft.visits = draft.visits.filter(visit => !removedVisits.has(visit));
            }
          }
          if (draft.rotations && section !== 'subjects') {
            for (const group of draft.rotations) {
              if (section === 'rooms' && group.roomId === item.id) delete group.roomId;
              if (section === 'classes') group.targets = group.targets.filter(t => t.classId !== item.id);
            }
            draft.rotations = draft.rotations.filter(g => g.targets.length && !(section === 'teachers' && g.teacherId === item.id));
            const groups = new Set(draft.rotations.map(g => g.id));
            for (const v of draft.visits || []) if (v.rotationId && !groups.has(v.rotationId)) delete v.rotationId;
          }
          if (section === 'subjects') draft.timeRules = draft.timeRules.filter(rule => rule.subjectId !== item.id);
          if (section === 'subjects' || section === 'teachers') putPreference(draft,['preferences',section,item.id],null);
          if (section === 'classes') {
            if (draft.classBlocked) delete draft.classBlocked[item.id];
            for (const room of draft.rooms) {
              if (room.allocations) room.allocations = room.allocations.filter(row => row.classId !== item.id);
            }
          }
          const index = items.indexOf(item);
          items.splice(index, 1);
          select((items[index] ?? items[index - 1])?.id);
          (body.querySelector('.tts-list-item[aria-pressed="true"]') ?? body.querySelector('[data-do="add"]'))?.focus();
          break;
        }
        case 'color':
          item.color = button.dataset.color;
          render();
          body.querySelector('[data-do="color"][aria-pressed="true"]')?.focus();
          break;
        case 'bulk-add': {
          const grade = Number(body.querySelector('[data-bulk-grade]').value);
          const choice = body.querySelector('[data-bulk-choice]').value;
          const hours = body.querySelector('[data-bulk-hours]').valueAsNumber;
          if (!Number.isInteger(hours) || hours < 1 || hours > 40) { feedback.textContent = '반마다 주당 시수를 1~40 사이로 입력하세요.'; break; }
          const teacherId = section === 'teachers' ? item.id : choice;
          const subjectId = section === 'subjects' ? item.id : choice;
          const roomId = body.querySelector('[data-bulk-room]').value;
          const paired = body.querySelector('[data-bulk-pair]').checked;
          if (paired && hours % 2) { feedback.textContent = '2차시씩 연속 편성하려면 반마다 주당 시수를 짝수로 입력하세요.'; break; }
          const added = draft.classes.filter(cls => globalThis.TimetableEngine.gradeOf(cls) === grade &&
            !draft.requirements.some(req => req.classId === cls.id && req.teacherId === teacherId && req.subjectId === subjectId));
          for (const cls of added) draft.requirements.push({ id:newId(),classId:cls.id,subjectId,teacherId,hours,...(roomId ? {roomId} : {}),...(paired ? {consecutive:true} : {}) });
          render();
          feedback.textContent = added.length ? grade + '학년 ' + added.length + '개 반의 배정을 추가했습니다.' : '선택한 학년에 추가할 반이 없습니다.';
          break;
        }
        case 'add-row': {
          const currentRows = related(item);
          const last = currentRows.at(-1);
          const subjectId = section === 'subjects' ? item.id : (last?.subjectId ?? draft.subjects[0].id);
          const teacherId = section === 'teachers' ? item.id : (last?.teacherId ?? draft.teachers[0].id);
          const assigned = new Set(currentRows.filter(req => req.subjectId === subjectId).map(req => req.classId));
          const classroom = draft.classes.find(entry => !assigned.has(entry.id)) ?? draft.classes[0];
          draft.requirements.push({ id: newId(), subjectId, classId: classroom.id, teacherId, hours: 1 });
          render();
          body.querySelector('.tts-assign-row:last-of-type select')?.focus();
          break;
        }
        case 'remove-row': {
          const rowId = button.closest('[data-row]').dataset.row;
          draft.requirements = draft.requirements.filter(req => req.id !== rowId);
          render();
          body.querySelector('[data-do="add-row"]')?.focus();
          break;
        }
        case 'assign-room': {
          const choice = body.querySelector('[data-room-candidate]');
          const req = draft.requirements.find(entry => entry.id === choice.value);
          if (!req) break;
          assignRoom(req, item.id);
          render();
          Array.from(body.querySelectorAll('[data-room-for]')).find(el => el.dataset.roomFor === req.id)?.focus();
          break;
        }
        case 'apply-allocation':
          if (applyAllocation(item)) {
            feedback.textContent = '';
            body.querySelector('[data-allocation-slot]')?.focus();
          }
          break;
        case 'edit-allocation': {
          const row = item.allocations.find(entry => entry.id === button.dataset.id);
          editingAllocation = row.id;
          allocationTarget = allocationKey(row);
          allocationSlot = String(row.slot);
          refreshAllocations(item);
          body.querySelector('[data-allocation-target]')?.focus();
          break;
        }
        case 'remove-allocation': {
          item.allocations = item.allocations.filter(row => row.id !== button.dataset.id);
          if (!item.allocations.length) delete item.allocations;
          if (editingAllocation === button.dataset.id) {
            editingAllocation = null;
            allocationSlot = '';
          }
          refreshAllocations(item);
          (body.querySelector('[data-allocation-target]') || body.querySelector('[data-room-kind]')).focus();
          break;
        }
        case 'cancel-allocation':
          editingAllocation = null;
          allocationSlot = '';
          refreshAllocations(item);
          body.querySelector('[data-allocation-target]')?.focus();
          break;
        case 'add-booking': {
          const bookings = item.bookings ??= [];
          const taken = new Set([...(item.blocked ?? []), ...bookings.map(booking => booking.slot)]);
          const slots = days.flatMap((_, d) => Array.from({ length: draft.periods }, (_, p) => d * 8 + p));
          bookings.push({ id: newId(), label: '', slot: slots.find(slot => !taken.has(slot)) ?? 0 });
          render();
          Array.from(body.querySelectorAll('[data-booking-field="label"]')).at(-1)?.focus();
          break;
        }
        case 'remove-booking':
          item.bookings = item.bookings.filter(entry => entry.id !== button.closest('[data-booking]').dataset.booking);
          render();
          body.querySelector('[data-do="add-booking"]').focus();
          break;
        case 'slot': {
          const slot = Number(button.dataset.slot);
          const blocked = section === 'classes' ? ((draft.classBlocked ??= {})[item.id] ??= []) : (item.blocked ??= []);
          const idx = blocked.indexOf(slot);
          if (idx >= 0) blocked.splice(idx, 1);
          else blocked.push(slot);
          if (!blocked.length && section === 'classes') delete draft.classBlocked[item.id];
          button.setAttribute('aria-pressed', String(idx < 0));
          button.firstElementChild.textContent = idx < 0 ? '×' : '·';
          if (section === 'rooms') refreshAllocations(item);
          break;
        }
        case 'rule-add': {
          const firstClassGrade = draft.classes.map(cls => globalThis.TimetableEngine?.gradeOf?.(cls)).find(Boolean);
          const added = { id: newId(), grade: firstClassGrade ?? 1, subjectId: draft.subjects[0].id, mode: 'only', slots: [] };
          draft.timeRules.push(added);
          openRuleId = added.id;
          render();
          focusRule(added.id, '[data-rule-field="grade"]');
          revealRule(added.id);
          break;
        }
        case 'rule-toggle':
          openRuleId = openRuleId === rule.id ? null : rule.id;
          render();
          focusRule(rule.id, '[data-do="rule-toggle"]');
          if (openRuleId) revealRule(openRuleId);
          break;
        case 'rule-remove':
          draft.timeRules = draft.timeRules.filter(entry => entry.id !== rule.id);
          if (openRuleId === rule.id) openRuleId = null;
          render();
          body.querySelector('[data-do="rule-add"]').focus();
          break;
        case 'rule-cell':
        case 'rule-axis': {
          const single = button.dataset.do === 'rule-cell';
          const axis = button.dataset.axis;
          const index = Number(button.dataset.index);
          const affected = single ? [Number(button.dataset.slot)] : axis === 'day'
            ? Array.from({ length: draft.periods }, (_, p) => index * 8 + p)
            : days.map((_, d) => d * 8 + index);
          const chosen = new Set(rule.slots);
          const remove = affected.every(slot => chosen.has(slot));
          for (const slot of affected) {
            if (remove) chosen.delete(slot);
            else chosen.add(slot);
          }
          rule.slots = [...chosen].sort((a, b) => a - b);
          card.querySelector('[data-rule-times]').textContent = timeSummary(rule.slots);
          card.querySelector('.tts-rule-grid').innerHTML = ruleSlots(rule);
          const selector = single ? `[data-do="rule-cell"][data-slot="${Number(button.dataset.slot)}"]` : `[data-axis="${axis}"][data-index="${index}"]`;
          card.querySelector(selector).focus({ preventScroll: true });
          feedback.textContent = '';
          break;
        }
      }
    });
    dialog.addEventListener('close', () => {
      if (activeDialog === dialog) activeDialog = null;
      dialog.remove();
    }, { once: true });
    render();
    document.body.append(dialog);
    activeDialog = dialog;
    dialog.showModal();
    if (section === 'classes' && !focusId) body.querySelector('[data-grade-count]:not([readonly])')?.focus({ preventScroll: true });
    return dialog;
  }
  globalThis.TimetableSettings = { open };
})();
