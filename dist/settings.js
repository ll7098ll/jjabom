(() => {
  'use strict';

  const sections = {
    subjects: { title: '과목 및 수업 배정', singular: '과목', description: '과목마다 수업을 맡을 교사와 학급별 주당 시수를 정하세요.' },
    teachers: { title: '교사 관리', singular: '교사', description: '교사별 담당 학급과 과목, 주당 시수, 수업 불가 시간을 관리하세요.' },
    classes: { title: '학급 관리', singular: '학급', description: '시간표에 포함할 학급과 학급별 수업 불가 시간을 관리하세요.' },
    conditions: { title: '편성 조건', description: '주간 시간표에 적용할 교시 수와 수업 분산 조건을 설정하세요.' }
  };
  const colors = [
    ['mint', '민트'], ['blue', '파랑'], ['purple', '보라'],
    ['amber', '노랑'], ['rose', '분홍'], ['teal', '청록']
  ];
  const days = ['월', '화', '수', '목', '금'];
  const icons = {
    plus: '<path d="M12 5v14m-7-7h14"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    trash: '<path d="M3 6h18M9 6V4h6v2M5 6l1 14h12l1-14M10 10v6m4-6v6"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    book: '<path d="M12 6c-2-2-6-2-9-1v14c3-1 7-1 9 1 2-2 6-2 9-1V5c-3-1-7-1-9 1Zm0 0v14"/>',
    users: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m0-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 4 4v2"/>',
    school: '<path d="M3 20h18M5 20V9l7-5 7 5v11m-9 0v-5h4v5m-6-9h1m6 0h1"/>',
    sliders: '<path d="M4 7h5m4 0h7M4 17h9m4 0h3"/><circle cx="11" cy="7" r="2"/><circle cx="15" cy="17" r="2"/>'
  };
  const sectionIcons = { subjects: 'book', teachers: 'users', classes: 'school', conditions: 'sliders' };
  const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const icon = name => `<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
  const options = (items, value) => items.map(item => `<option value="${escape(item.id)}" ${item.id === value ? 'selected' : ''}>${escape(item.name)}</option>`).join('');
  const colorOf = subject => colors.some(([value]) => value === subject.color) ? subject.color : 'mint';
  const newId = () => globalThis.crypto?.randomUUID?.() ?? ('item-' + Date.now().toString(36) + Math.random().toString(36).slice(2));
  let activeDialog;

  function open(section, model, onSave, focusId) {
    if (!Object.hasOwn(sections, section)) throw new Error('알 수 없는 설정 화면입니다.');
    if (activeDialog?.open) activeDialog.close();
    const draft = JSON.parse(JSON.stringify(model));
    draft.classBlocked ??= {};
    const meta = sections[section];
    const items = draft[section] ?? [];
    let selectedId = items.some(item => item.id === focusId) ? focusId : items[0]?.id;
    let confirmDelete = false;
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
    const selected = () => items.find(item => item.id === selectedId);
    const related = item => {
      const field = { subjects: 'subjectId', classes: 'classId', teachers: 'teacherId' }[section];
      return draft.requirements.filter(req => req[field] === item.id);
    };

    function entityList() {
      return `<div class="tts-list"><div class="tts-list-title"><span>${meta.singular} 목록</span><span>${items.length}</span></div>
        <div class="tts-list-items">${items.map(item => `<button type="button" data-do="select" data-id="${escape(item.id)}" class="tts-list-item" aria-pressed="${selectedId === item.id}">
          ${section === 'subjects' ? `<span class="tts-dot" data-color="${colorOf(item)}"></span>` : icon(sectionIcons[section])}
          <span class="tts-item-name">${escape(item.name) || '이름 없음'}</span></button>`).join('')}</div>
        <button type="button" class="tts-list-add" data-do="add">${icon('plus')}${meta.singular} 추가</button></div>`;
    }

    function assignments(item) {
      const rows = related(item);
      const forTeacher = section === 'teachers';
      const field = forTeacher ? 'subjectId' : 'teacherId';
      const label = forTeacher ? '담당 과목' : '담당 교사';
      const choices = forTeacher ? draft.subjects : draft.teachers;
      const ready = draft.classes.length > 0 && choices.length > 0;
      const message = ready ? '아직 배정된 수업이 없습니다.' : `수업을 배정하려면 학급과 ${forTeacher ? '과목을' : '교사를'} 먼저 등록하세요.`;
      return `<section class="tts-section"><div class="tts-section-head"><h3>${forTeacher ? '담당 수업' : '수업 배정'}</h3><span class="tts-metadata" data-total>주 ${rows.reduce((sum, req) => sum + Number(req.hours || 0), 0)}시간</span></div>
        ${rows.length ? `<div class="tts-assign-head"><span>학급</span><span>${label}</span><span>주당 시수</span></div>
          ${rows.map(req => `<div class="tts-assign-row" data-row="${escape(req.id)}">
            <select data-field="classId" aria-label="배정 학급">${options(draft.classes, req.classId)}</select>
            <select data-field="${field}" aria-label="${label}">${options(choices, req[field])}</select>
            <input type="number" data-field="hours" min="1" max="40" step="1" value="${escape(req.hours)}" aria-label="주당 시수">
            <button type="button" class="tts-icon-btn tts-remove-row" data-do="remove-row" aria-label="수업 배정 삭제">${icon('trash')}</button>
          </div>`).join('')}` : `<p class="tts-empty">${message}</p>`}
        <button type="button" class="tts-inline-add" data-do="add-row" ${ready ? '' : 'disabled'}>${icon('plus')}수업 배정 추가</button></section>`;
    }

    function blockedSlots(item) {
      const blocked = section === 'teachers' ? (item.blocked ??= []) : (draft.classBlocked[item.id] ??= []);
      const heading = days.map(day => `<th scope="col">${day}</th>`).join('');
      const rows = Array.from({ length: draft.periods }, (_, period) => `<tr><th scope="row">${period + 1}교시</th>${days.map((day, dayIdx) => {
        const slot = dayIdx * 8 + period;
        const pressed = blocked.includes(slot);
        return `<td><button type="button" data-do="slot" data-slot="${slot}" aria-label="${day}요일 ${period + 1}교시 수업 불가" aria-pressed="${pressed}"><span aria-hidden="true">${pressed ? '×' : '·'}</span></button></td>`;
      }).join('')}</tr>`).join('');
      return `<section class="tts-section"><h3>수업 불가 시간</h3><p class="tts-help">수업을 비워 둘 교시를 선택하세요.</p>
        <table class="tts-slots" aria-label="수업 불가 시간 선택"><thead><tr><th scope="col">교시</th>${heading}</tr></thead><tbody>${rows}</tbody></table></section>`;
    }

    function itemDetail(item) {
      if (!item) return `<div class="tts-detail tts-detail-empty"><span class="tts-empty-icon">${icon(sectionIcons[section])}</span><p>등록된 ${meta.singular}${section === 'subjects' ? '이' : section === 'teachers' ? '가' : '이'} 없습니다.</p><button class="tts-btn" data-do="add" type="button">${meta.singular} 추가</button></div>`;
      return `<div class="tts-detail"><div class="tts-detail-head"><h3>${meta.singular} 정보</h3><button type="button" class="tts-delete" data-do="delete">${icon('trash')}삭제</button></div>
        ${confirmDelete ? `<div class="tts-confirm"><p><strong>${escape(item.name)}</strong> 항목과 연결된 수업 배정 ${related(item).length}건을 삭제할까요?</p>
          <button type="button" class="tts-btn" data-do="keep">취소</button><button type="button" class="tts-btn tts-danger" data-do="confirm-delete">삭제하기</button></div>` : ''}
        <label class="tts-field"><span>${meta.singular} 이름</span><input data-name type="text" value="${escape(item.name)}" required></label>
        ${section === 'subjects' ? `<fieldset class="tts-colors"><legend>과목 색상</legend>${colors.map(([value, label]) => `<button type="button" data-do="color" data-color="${value}" aria-pressed="${item.color === value}" title="${label}" aria-label="${label}">${item.color === value ? icon('check') : ''}</button>`).join('')}</fieldset>` : ''}
        ${section !== 'classes' ? assignments(item) : ''}
        ${section !== 'subjects' ? blockedSlots(item) : ''}</div>`;
    }

    function conditionSettings() {
      return `<div class="tts-condition-body"><section class="tts-condition"><div><h3><label for="tts-periods">하루 교시 수</label></h3><p>월요일부터 금요일까지 같은 교시 수를 적용합니다.</p></div>
        <select id="tts-periods" data-periods>${Array.from({ length: 8 }, (_, i) => `<option value="${i + 1}" ${i + 1 === draft.periods ? 'selected' : ''}>${i + 1}교시</option>`).join('')}</select></section>
        <section class="tts-condition"><div><h3><label for="tts-spread">같은 과목 수업 분산</label></h3><p id="tts-spread-desc">한 학급의 같은 과목을 하루에 최대 한 번 배정합니다.</p></div>
        <label class="tts-switch"><input id="tts-spread" data-spread type="checkbox" role="switch" aria-describedby="tts-spread-desc" ${draft.spreadDays ? 'checked' : ''}><span aria-hidden="true"></span></label></section></div>`;
    }

    function render() {
      feedback.textContent = '';
      body.innerHTML = section === 'conditions' ? conditionSettings() : `<div class="tts-split">${entityList()}${itemDetail(selected())}</div>`;
    }
    function select(id) {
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

    function save() {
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
      if (section === 'subjects' || section === 'teachers') {
        const invalid = draft.requirements.find(req => !Number.isInteger(req.hours) || req.hours < 1 || req.hours > 40);
        if (invalid) {
          select(section === 'subjects' ? invalid.subjectId : invalid.teacherId);
          feedback.textContent = '주당 시수에 1부터 40 사이의 정수를 입력해 주세요.';
          Array.from(body.querySelectorAll('[data-row]')).find(row => row.dataset.row === invalid.id)?.querySelector('[data-field="hours"]')?.focus();
          return;
        }
      }
      const error = globalThis.TimetableEngine?.validate?.(draft);
      if (error) {
        feedback.textContent = error;
        return;
      }
      onSave(draft);
      dialog.close();
    }

    dialog.addEventListener('input', event => {
      const input = event.target;
      const item = selected();
      feedback.textContent = '';
      if (input.matches('[data-name]') && item) {
        item.name = input.value;
        body.querySelector('.tts-list-item[aria-pressed="true"] .tts-item-name').textContent = item.name || '이름 없음';
      } else if (input.matches('[data-field]')) {
        const req = draft.requirements.find(entry => entry.id === input.closest('[data-row]').dataset.row);
        const key = input.dataset.field;
        req[key] = key === 'hours' ? input.valueAsNumber : input.value;
        const total = related(item).reduce((sum, row) => sum + (Number(row.hours) || 0), 0);
        body.querySelector('[data-total]').textContent = `주 ${total}시간`;
      } else if (input.matches('[data-periods]')) {
        draft.periods = Number(input.value);
      } else if (input.matches('[data-spread]')) {
        draft.spreadDays = input.checked;
      }
    });

    dialog.addEventListener('click', event => {
      if (event.target === dialog) {
        const rect = dialog.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
        return;
      }
      const button = event.target.closest('[data-do]');
      if (!button) return;
      const item = selected();
      switch (button.dataset.do) {
        case 'close': dialog.close(); break;
        case 'save': save(); break;
        case 'select': select(button.dataset.id); focusListItem(); break;
        case 'add': {
          const base = section === 'subjects' ? '새 과목' : section === 'teachers' ? '새 교사' : '새 학급';
          let name = base;
          for (let n = 2; items.some(entry => entry.name === name); n++) name = `${base} ${n}`;
          const added = { id: newId(), name };
          if (section === 'subjects') added.color = colors[items.length % colors.length][0];
          if (section === 'teachers') added.blocked = [];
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
          const removed = new Set(related(item).map(req => req.id));
          draft.requirements = draft.requirements.filter(req => !removed.has(req.id));
          if (section === 'classes') delete draft.classBlocked[item.id];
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
        case 'slot': {
          const slot = Number(button.dataset.slot);
          const blocked = section === 'teachers' ? item.blocked : draft.classBlocked[item.id];
          const idx = blocked.indexOf(slot);
          if (idx >= 0) blocked.splice(idx, 1);
          else blocked.push(slot);
          button.setAttribute('aria-pressed', String(idx < 0));
          button.firstElementChild.textContent = idx < 0 ? '×' : '·';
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
  }
  globalThis.TimetableSettings = { open };
})();
