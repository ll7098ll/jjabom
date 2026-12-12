(() => {
  'use strict';

  const roles = ['예술강사', '보건', '영양', '사서', '상담', '기타'];
  const days = ['월', '화', '수', '목', '금'];
  const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const newId = () => globalThis.crypto?.randomUUID?.() ?? ('visit-' + Date.now().toString(36) + Math.random().toString(36).slice(2));
  const option = (value, label, current) => `<option value="${escape(value)}"${String(value) === String(current) ? ' selected' : ''}>${escape(label)}</option>`;
  const entityOptions = (items, current) => items.map(item => option(item.id, item.name, current)).join('');
  function weekday(iso) { return (new Date(iso + 'T00:00:00Z').getUTCDay() + 6) % 7; }
  let activeDialog;

  function open(model, baseLessons, onSave, { focusId, date, openRotation, schoolPlan } = {}) {
    if (activeDialog?.open) activeDialog.close();
    const api = globalThis.TimetableVisits;
    const draft = structuredClone(model);
    const initialDate = api.shiftDate(date, 0) || api.today();
    const originals = new Map((draft.visits || []).map(visit => [visit.id, visit]));
    const inheritedSubject = visit => visit?.rotationId &&
      draft.rotations?.find(group => group.id === visit.rotationId)?.academicSubjectId || '';

    function fromVisit(v) {
      return { id: v.id, teacherId: v.teacherId, newName: '', role: v.role, title: v.title, classId: v.classId,
        roomId: v.roomId || '', academicSubjectId: v.academicSubjectId ?? inheritedSubject(v), mode: v.start === v.end ? 'once' : 'weekly', start: v.start, end: v.end,
        day: Math.floor(v.slot / 8), period: v.slot % 8 };
    }
    function blank() {
      return { id: newId(), teacherId: draft.teachers[0]?.id || '', newName: '', role: roles[0], title: '',
        classId: draft.classes[0]?.id || '', roomId: '', academicSubjectId: '', mode: 'once', start: initialDate, end: initialDate,
        day: weekday(initialDate) < 5 ? weekday(initialDate) : 0, period: 0 };
    }

    const forms = [...originals.values()].map(fromVisit);
    let unusedForm = !forms.length && draft.classes.length ? blank() : null;
    if (unusedForm) forms.push(unusedForm);
    const initialState = JSON.stringify(forms);
    let selected = forms.find(form => form.id === focusId) || forms[0];
    const dialog = document.createElement('dialog');
    dialog.className = 'visit-dialog';
    dialog.setAttribute('aria-labelledby', 'visit-heading');
    dialog.innerHTML = `
      <header class="ve-head"><div><h2 id="visit-heading">기간 수업</h2><p>${schoolPlan ? escape(schoolPlan.year)+'학년도 '+escape(model.integration.term)+'학기 · ' : ''}하루 수업이나 매주 반복되는 수업을 등록하세요.</p></div>
        <button type="button" class="ve-close" data-visit-action="cancel" aria-label="기간 수업 창 닫기">×</button></header>
      <div class="ve-scroll">${openRotation ? '<div class="rot-entry"><span>여러 반에 정해진 차시만큼 수업하나요?</span><button type="button" data-visit-action="rotate">학급 순환 배정</button></div>' : ''}<div class="ve-layout"><aside class="ve-list" aria-label="기간 수업 목록"></aside><div class="ve-editor"></div></div></div>
      <footer class="ve-footer"><div class="ve-feedback" role="alert"></div><div class="ve-actions">
        <button type="button" data-visit-action="cancel">취소</button><button class="ve-primary" type="button" data-visit-action="save">저장</button></div></footer>`;
    const list = dialog.querySelector('.ve-list');
    const editor = dialog.querySelector('.ve-editor');
    const feedback = dialog.querySelector('.ve-feedback');
    const requestClose = EditorGuard.attach(dialog, () => JSON.stringify(forms) !== initialState);
    const field = key => editor.querySelector('[data-visit-field="' + key + '"]');
    const saveButton = dialog.querySelector('[data-visit-action="save"]');
    const classNames = new Map(draft.classes.map(cls => [cls.id, cls.name]));

    function renderList() {
      list.innerHTML = `<div class="ve-list-title">수업 목록</div><div class="ve-items">${forms.map(form => {
        const when = form.mode === 'once' ? form.start : (days[form.day] ? '매주 ' + days[form.day] + '요일' : '');
        const duration = form.mode === 'weekly' ? `${form.start} ~ ${form.end}` : form.start;
        return `<button type="button" data-visit-action="select" data-id="${escape(form.id)}" aria-pressed="${selected === form}" title="${escape(duration)}">
          <strong>${escape(form.title || '새 기간 수업')}</strong><small>${escape(classNames.get(form.classId))}</small><small>${escape(when)} · ${form.period + 1}교시</small></button>`;
      }).join('')}</div><button type="button" class="ve-add" data-visit-action="add" ${draft.classes.length ? '' : 'disabled'}>기간 수업 추가</button>`;
    }

    function updateWeekButton() {
      const button = editor.querySelector('[data-visit-action="week"]');
      if (button) {
        button.disabled = initialState !== JSON.stringify(forms);
        button.title = button.disabled ? '편집한 수업을 저장하면 해당 주로 이동합니다.' : '첫 수업이 있는 주를 시간표에서 보기';
      }
    }
    function render() {
      feedback.replaceChildren();
      renderList();
      saveButton.disabled = !forms.length && !originals.size;
      if (!selected) {
        editor.innerHTML = `<p class="ve-empty">${draft.classes.length ? '목록에서 기간 수업을 추가하세요.' : '학급 관리에서 수업을 받을 학급을 먼저 등록하세요. 담당 교사나 강사는 이 창에서 추가할 수 있습니다.'}</p>`;
        return;
      }
      const f = selected;
      const once = f.mode === 'once';
      const availableRoles = roles.includes(f.role) ? roles : [...roles, f.role];
      editor.innerHTML = `<div class="ve-editor-head"><h3>${originals.has(f.id) ? '수업 편집' : '새 기간 수업'}</h3>
          <button type="button" class="ve-delete" data-visit-action="delete" aria-label="선택한 기간 수업 삭제">삭제</button></div>
        <div class="ve-fields">
          <label class="ve-wide">수업명<input type="text" data-visit-field="title" value="${escape(f.title)}" placeholder="예: 연극 체험" required></label>
          <label>담당 역할<select data-visit-field="role">${availableRoles.map(role => option(role, role, f.role)).join('')}</select></label>
          <label>담당 교사·강사<select data-visit-field="teacherId">${entityOptions(draft.teachers, f.teacherId)}${option('', '새 담당자 등록', f.teacherId)}</select></label>
          ${f.teacherId ? '' : `<label class="ve-wide">새 담당자 이름<input type="text" data-visit-field="newName" value="${escape(f.newName)}" placeholder="교사 또는 강사 이름" required></label>`}
          <label>수업 학급<select data-visit-field="classId" required>${entityOptions(draft.classes, f.classId)}</select></label>
          ${model.integration ? `<label>시수를 반영할 교과<select data-visit-field="academicSubjectId">${option('', '미지정', f.academicSubjectId)}${entityOptions(
            AcademicCurriculum.get(TimetableEngine.gradeOf(draft.classes.find(cls => cls.id === f.classId)) || 1, model.integration.year).subjects, f.academicSubjectId)}</select></label>` : ''}
          <label>특별실<select data-visit-field="roomId">${option('', '미지정', f.roomId)}${entityOptions(draft.rooms || [], f.roomId)}</select></label>
        </div>
        <section class="ve-schedule" aria-label="수업 일정"><div class="ve-fields">
          <label class="ve-wide">수업 방식<select data-visit-field="mode" ${originals.get(f.id)?.rotationId ? 'disabled' : ''}>${option('once', originals.get(f.id)?.rotationId ? '학급 순환 · 개별 차시' : '하루만', f.mode)}${option('weekly','기간 내 매주', f.mode)}</select></label>
          <label>${once ? '수업 날짜' : '시작일'}<input type="date" data-visit-field="start" value="${escape(f.start)}" required></label>
          ${once ? '' : `<label>종료일<input type="date" data-visit-field="end" value="${escape(f.end)}" required></label>
            <label>수업 요일<select data-visit-field="day">${days.map((d, i) => option(i,d + '요일',f.day)).join('')}</select></label>`}
          <label>수업 교시<select data-visit-field="period">${Array.from({ length: draft.periods }, (_, p) => option(p, (p + 1) + '교시', f.period)).join('')}</select></label>
        </div></section>
        ${originals.has(f.id) ? '<button type="button" class="ve-week" data-visit-action="week">해당 주 보기</button>' : ''}`;
      updateWeekButton();
    }

    function issue(form, key, message) {
      selected = form;
      render();
      feedback.textContent = message;
      const control = field(key);
      control?.setAttribute('aria-invalid', 'true');
      control?.focus();
    }

    function save() {
      const teachers = [...draft.teachers];
      const added = new Map();
      const visits = [];
      for (const f of forms) {
        if (f === unusedForm && f !== selected) continue;
        if (!f.title.trim()) { issue(f, 'title', '수업명을 입력해 주세요.'); return; }
        if (!draft.classes.some(cls => cls.id === f.classId)) { issue(f, 'classId', '수업을 받을 학급을 선택해 주세요.'); return; }
        let teacherId = f.teacherId;
        if (!teacherId) {
          const name = f.newName.trim();
          if (!name) { issue(f, 'newName', '새 담당자의 이름을 입력해 주세요.'); return; }
          if (draft.teachers.some(t => t.name.trim() === name)) {
            issue(f, 'teacherId', `이미 등록된 이름입니다. 담당 교사·강사 목록에서 ‘${name}’을 선택해 주세요.`); return;
          }
          if (!added.has(name)) {
            const teacher = { id: newId(), name, blocked: [] };
            added.set(name, teacher.id);
            teachers.push(teacher);
          }
          teacherId = added.get(name);
        }
        const once = f.mode === 'once';
        const end = once ? f.start : f.end;
        if (!api.shiftDate(f.start, 0)) { issue(f, 'start', '수업 날짜를 입력해 주세요.'); return; }
        if (!api.shiftDate(end, 0) || end < f.start) { issue(f, 'end', '종료일은 시작일과 같거나 늦어야 합니다.'); return; }
        const day = once ? weekday(f.start) : f.day;
        if (schoolPlan) {
          const bounds = AcademicEngine.bounds(schoolPlan.year);
          const termStart = model.integration.term === 1 ? bounds.start : schoolPlan.secondTerm;
          const termEnd = model.integration.term === 1 ? api.shiftDate(schoolPlan.secondTerm,-1) : bounds.end;
          if (f.start < termStart || end > termEnd) { issue(f,'start','선택한 학기의 날짜 안에서 등록해 주세요. 학기를 걸치는 수업은 학기별로 나누어 등록하세요.'); return; }
        }
        if (day > 4) { issue(f, 'start', '수업 날짜를 월요일부터 금요일 중에서 선택해 주세요.'); return; }
        const visit = { id: f.id, teacherId, role: f.role, title: f.title.trim(), classId: f.classId,
          start: f.start, end, slot: day * 8 + f.period };
        if (f.roomId) visit.roomId = f.roomId;
        const original = originals.get(f.id);
        if (original?.rotationId) visit.rotationId = original.rotationId;
        // An omitted subject inherits the rotation. An explicit empty value clears just this session.
        if ((original && Object.hasOwn(original, 'academicSubjectId')) || f.academicSubjectId !== inheritedSubject(original)) {
          visit.academicSubjectId = f.academicSubjectId;
        }
        if (!api.firstDate(visit)) { issue(f, 'day', '선택한 기간에 수업 요일이 없습니다. 날짜 범위나 요일을 바꿔 주세요.'); return; }
        visits.push(visit);
      }
      const result = { ...draft, teachers, visits };
      let involved = [];
      const message = api.validate(result, baseLessons, schoolPlan, ids => { involved = ids; });
      if (message) {
        const id = involved.includes(selected?.id) ? selected.id : involved[0];
        const visit = visits.find(v => v.id === id);
        if (!visit) { feedback.textContent = message; return; }
        const form = forms.find(f => f.id === id);
        issue(form, 'period', [classNames.get(visit.classId), teachers.find(t => t.id === visit.teacherId)?.name, message].filter(Boolean).join(' · '));
        const alternatives = [];
        for (let p = 0; p < draft.periods; p++) {
          if (p === form.period) continue;
          const trial = { ...visit, slot: Math.floor(visit.slot / 8) * 8 + p };
          if (!api.validate({ ...result, visits: visits.map(v => v === visit ? trial : v) }, baseLessons, schoolPlan)) alternatives.push(p);
        }
        if (alternatives.length) {
          feedback.insertAdjacentHTML('beforeend', `<div class="ve-alternatives"><span>가능한 교시</span>${alternatives.map(p => `<button type="button" data-visit-action="period" data-period="${p}">${p + 1}교시</button>`).join('')}</div>`);
        }
        return;
      }
      const focusVisit = visits.find(v => v.id === selected?.id);
      const errorSaving = onSave(result, focusVisit ? api.firstDate(focusVisit) : initialDate);
      if (typeof errorSaving === 'string') { feedback.textContent = errorSaving; return; }
      dialog.close();
    }

    dialog.addEventListener('input', event => {
      const input = event.target;
      const key = input.dataset.visitField;
      if (!selected || !key) return;
      if (selected === unusedForm) unusedForm = null;
      feedback.replaceChildren();
      input.removeAttribute('aria-invalid');
      selected[key] = key === 'day' || key === 'period' ? Number(input.value) : input.value;
      if (model.integration && key === 'classId') {
        const grade = TimetableEngine.gradeOf(draft.classes.find(cls => cls.id === selected.classId));
        if (!AcademicCurriculum.get(grade,model.integration.year).subjects.some(s => s.id === selected.academicSubjectId)) selected.academicSubjectId = '';
        render(); field('classId')?.focus(); return;
      }
      if (key === 'mode') {
        if (selected.mode === 'weekly' && (!selected.end || selected.end <= selected.start)) {
          selected.end = api.shiftDate(selected.start, 7) || selected.start;
          const day = weekday(selected.start);
          if (day < 5) selected.day = day;
        }
        render(); field('mode')?.focus(); return;
      }
      if (key === 'teacherId') {
        selected.newName = '';
        render(); field(selected.teacherId ? 'teacherId' : 'newName')?.focus(); return;
      }
      if (['title', 'classId', 'start', 'end', 'day', 'period'].includes(key)) renderList();
      updateWeekButton();
    });
    dialog.addEventListener('click', event => {
      const button = event.target.closest('[data-visit-action]');
      if (!button) return;
      switch (button.dataset.visitAction) {
        case 'cancel': requestClose(); break;
        case 'rotate':
          if (JSON.stringify(forms) === initialState || confirm('작성 중인 내용을 닫고 학급 순환 배정을 열까요?')) {
            dialog.close();
            openRotation();
          }
          break;
        case 'save': save(); break;
        case 'select':
          selected = forms.find(f => f.id === button.dataset.id);
          render(); list.querySelector('[aria-pressed="true"]')?.focus(); break;
        case 'add': {
          if (!unusedForm) {
            unusedForm = blank();
            forms.push(unusedForm);
          }
          selected = unusedForm;
          render(); field('title')?.focus(); break;
        }
        case 'delete': {
          if (selected === unusedForm) unusedForm = null;
          const index = forms.indexOf(selected);
          forms.splice(index, 1);
          selected = forms[index] || forms[index - 1];
          render(); (list.querySelector('[aria-pressed="true"]') || list.querySelector('[data-visit-action="add"]'))?.focus();
          break;
        }
        case 'period':
          selected.period = Number(button.dataset.period);
          render(); field('period')?.focus(); break;
        case 'week': {
          if (JSON.stringify(forms) !== initialState) break;
          const target = api.firstDate(originals.get(selected.id));
          if (target) { onSave(model, target); dialog.close(); }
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
    if (selected) field('title')?.focus({ preventScroll: true });
    return dialog;
  }
  globalThis.VisitEditor = Object.freeze({ open });
})();
