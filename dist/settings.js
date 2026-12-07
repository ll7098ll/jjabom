(() => {
  'use strict';

  const sections = {
    subjects: { title: '과목 및 수업 배정', singular: '과목', description: '과목마다 수업을 맡을 교사와 학급별 주당 시수를 정하세요.' },
    teachers: { title: '교사 관리', singular: '교사', description: '교사별 담당 학급과 과목, 주당 시수, 수업 불가 시간을 관리하세요.' },
    classes: { title: '학급 관리', singular: '학급', description: '시간표에 포함할 학급과 학급별 수업 불가 시간을 관리하세요.' },
    conditions: { title: '배정 조건', description: '하루 교시 수와 수업 분산, 학년·과목별 배정 시간을 정하세요.' }
  };
  const colors = [
    ['mint', '민트'], ['blue', '파랑'], ['purple', '보라'],
    ['amber', '노랑'], ['rose', '분홍'], ['teal', '청록']
  ];
  const days = ['월', '화', '수', '목', '금'];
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
    draft.timeRules ??= [];
    const meta = sections[section];
    const items = draft[section] ?? [];
    let selectedId = items.some(item => item.id === focusId) ? focusId : items[0]?.id;
    let openRuleId = focusId ?? null;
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
      const blocked = (section === 'teachers' ? item.blocked : draft.classBlocked?.[item.id]) ?? [];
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
        ${confirmDelete ? `<div class="tts-confirm"><p><strong>${escape(item.name)}</strong> 항목과 연결된 수업 배정 ${related(item).length}건${section === 'subjects' ? ` 및 시간 조건 ${draft.timeRules.filter(rule => rule.subjectId === item.id).length}건` : ''}을 삭제할까요?</p>
          <button type="button" class="tts-btn" data-do="keep">취소</button><button type="button" class="tts-btn tts-danger" data-do="confirm-delete">삭제하기</button></div>` : ''}
        <label class="tts-field"><span>${meta.singular} 이름</span><input data-name type="text" value="${escape(item.name)}" required></label>
        ${section === 'classes' ? `<label class="tts-field tts-grade-field"><span>학년</span><select data-class-grade><option value="" ${item.grade == null ? 'selected' : ''}>${autoGradeLabel(item)}</option>${gradeOptions(item.grade)}</select></label>` : ''}
        ${section === 'subjects' ? `<fieldset class="tts-colors"><legend>과목 색상</legend>${colors.map(([value, label]) => `<button type="button" data-do="color" data-color="${value}" aria-pressed="${item.color === value}" title="${label}" aria-label="${label}">${item.color === value ? icon('check') : ''}</button>`).join('')}</fieldset>` : ''}
        ${section !== 'classes' ? assignments(item) : ''}
        ${section !== 'subjects' ? blockedSlots(item) : ''}</div>`;
    }

    function ruleTitle(rule) {
      const subject = draft.subjects.find(item => item.id === rule.subjectId);
      return `${rule.grade}학년 · ${subject?.name ?? '과목 미지정'}`;
    }
    function ruleSummary(rule) {
      return rule.mode === 'minimum' ? `선택 시간에 주 ${Number.isInteger(rule.hours) ? rule.hours : '…'}시간 이상` : '선택 시간에만 배정';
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
    function conditionSettings() {
      return `<div class="tts-condition-body"><section class="tts-condition"><div><h3><label for="tts-periods">하루 교시 수</label></h3><p>월요일부터 금요일까지 같은 교시 수를 적용합니다.</p></div>
        <select id="tts-periods" data-periods>${Array.from({ length: 8 }, (_, i) => `<option value="${i + 1}" ${i + 1 === draft.periods ? 'selected' : ''}>${i + 1}교시</option>`).join('')}</select></section>
        <section class="tts-condition"><div><h3><label for="tts-spread">같은 과목 수업 분산</label></h3><p id="tts-spread-desc">한 학급의 같은 과목을 하루에 최대 한 번 배정합니다.</p></div>
        <label class="tts-switch"><input id="tts-spread" data-spread type="checkbox" role="switch" aria-describedby="tts-spread-desc" ${draft.spreadDays ? 'checked' : ''}><span aria-hidden="true"></span></label></section>${ruleSection()}</div>`;
    }

    function render() {
      feedback.textContent = '';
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
      if (section === 'conditions') {
        for (const rule of draft.timeRules) {
          const missingTime = !rule.slots.length;
          const invalidHours = rule.mode === 'minimum' && (!Number.isSafeInteger(rule.hours) || rule.hours < 1);
          if (missingTime || invalidHours) {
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
      const result = { ...draft };
      if (!Object.hasOwn(model, 'timeRules') && !result.timeRules.length) delete result.timeRules;
      onSave(result);
      dialog.close();
    }

    dialog.addEventListener('input', event => {
      const input = event.target;
      const item = selected();
      feedback.textContent = '';
      if (input.matches('[data-name]') && item) {
        item.name = input.value;
        body.querySelector('.tts-list-item[aria-pressed="true"] .tts-item-name').textContent = item.name || '이름 없음';
        if (section === 'classes') body.querySelector('[data-class-grade] option').textContent = autoGradeLabel(item);
      } else if (input.matches('[data-class-grade]')) {
        if (input.value) item.grade = Number(input.value);
        else delete item.grade;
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
        req[key] = key === 'hours' ? input.valueAsNumber : input.value;
        const total = related(item).reduce((sum, row) => sum + (Number(row.hours) || 0), 0);
        body.querySelector('[data-total]').textContent = `주 ${total}시간`;
      } else if (input.matches('[data-periods]')) {
        draft.periods = Number(input.value);
        const openRule = draft.timeRules.find(entry => entry.id === openRuleId);
        if (openRule) ruleElement(openRuleId).querySelector('.tts-rule-grid').innerHTML = ruleSlots(openRule);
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
      const card = button.closest('[data-rule]');
      const rule = card && draft.timeRules.find(entry => entry.id === card.dataset.rule);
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
          if (section === 'subjects') draft.timeRules = draft.timeRules.filter(rule => rule.subjectId !== item.id);
          if (section === 'classes' && draft.classBlocked) delete draft.classBlocked[item.id];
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
          const blocked = section === 'teachers' ? (item.blocked ??= []) : ((draft.classBlocked ??= {})[item.id] ??= []);
          const idx = blocked.indexOf(slot);
          if (idx >= 0) blocked.splice(idx, 1);
          else blocked.push(slot);
          if (!blocked.length && section === 'classes') delete draft.classBlocked[item.id];
          button.setAttribute('aria-pressed', String(idx < 0));
          button.firstElementChild.textContent = idx < 0 ? '×' : '·';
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
  }
  globalThis.TimetableSettings = { open };
})();
