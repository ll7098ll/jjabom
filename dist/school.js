(() => {
  'use strict';
  const W = SchoolWorkspace;
  const $ = id => document.getElementById(id);
  const form = $('school-form');
  const week = ['월', '화', '수', '목', '금'];
  const year = W.yearFromLocation();
  document.querySelector('header .brand').href = 'index.html?year=' + year;
  const saved = W.read(year);
  if (saved) W.selectYear(year);
  let profile = saved || W.defaultProfile(year);
  let revision = saved?.revision || 0;
  let dirty = false;
  let leaving = false;
  let pending = null;
  let nextFieldId = 0;
  const unique = prefix => prefix + '-' + (globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2));
  for (let n = 2026; n <= Math.min(2100, Math.max(2030, year + 2, new Date().getFullYear() + 3)); n++)
    $('year').add(new Option(n + '학년도', n));
  $('year').value = String(year);
  for (const [id, message] of [['teachers', '등록된 교사·강사가 없습니다.'], ['rooms', '등록된 특별실이 없습니다.']]) {
    const hint = document.createElement('p');
    hint.className = 'resource-empty';
    hint.textContent = message;
    $(id).after(hint);
  }
  function error(message, target = 'error') {
    const output = $(target);
    output.textContent = message;
    output.focus();
  }
  function changed() {
    dirty = true;
    $('save-state').textContent = year + '학년도 · 저장할 변경 사항이 있습니다.';
    $('error').textContent = '';
  }
  function fieldProblem(input) {
    if (input.id === 'school-name' && !input.value.trim()) return '학교명을 입력하세요.';
    if (input.type !== 'number') {
      const cap = input.closest('.resource')?.querySelector('.weekly-cap input');
      return !input.value.trim() && cap?.value ? '주당 상한을 저장하려면 교사 이름을 입력하세요.' : '';
    }
    if (input.validity.badInput) return '숫자로 입력하세요.';
    if (input.required && input.value === '') return '숫자를 입력하세요.';
    if (!input.validity.valid) return input.min + '~' + input.max + ' 사이의 정수로 입력하세요.';
    return '';
  }
  function showFieldProblem(input, message) {
    if (!input.id) input.id = 'school-field-' + ++nextFieldId;
    const id = input.id + '-problem';
    let note = $(id);
    if (!message) {
      note?.remove();
      input.removeAttribute('aria-invalid');
      input.removeAttribute('aria-describedby');
      return;
    }
    if (!note) {
      note = document.createElement('span');
      note.id = id; note.className = 'field-error';
      input.after(note);
    }
    note.textContent = message;
    input.setAttribute('aria-invalid', 'true');
    input.setAttribute('aria-describedby', id);
  }
  function validForm() {
    let first;
    for (const input of form.querySelectorAll('input')) {
      const message = fieldProblem(input);
      if (message || input.hasAttribute('aria-invalid')) showFieldProblem(input, message);
      if (message && !first) first = input;
    }
    if (first) {
      $('error').textContent = '표시된 입력값을 확인한 뒤 다시 저장하세요.';
      first.focus();
    }
    return !first;
  }
  function numeric(value, max, label) {
    const input = document.createElement('input');
    input.type = 'number';
    input.min = 0; input.max = max; input.step = 1; input.required = true;
    input.inputMode = 'numeric'; input.value = value; input.setAttribute('aria-label', label);
    return input;
  }
  function showTotals() {
    let schoolTotal = 0, validCount = true;
    for (const tr of $('rows').rows) {
      const [count, ...hours] = tr.querySelectorAll('input');
      if (!count.validity.valid) validCount = false;
      else schoolTotal += count.valueAsNumber;
      tr.lastElementChild.textContent = hours.every(el => el.validity.valid)
        ? hours.reduce((total, el) => total + el.valueAsNumber, 0) + '차시' : '—';
    }
    $('class-total').textContent = validCount ? '전체 ' + schoolTotal + '학급' : '학급 수 입력 중';
  }
  function resource(type, item = null) {
    const label = type === 'teachers' ? '교사' : '특별실';
    const row = document.createElement('div');
    row.className = 'resource';
    row.dataset.id = item?.id || unique(type);
    const input = document.createElement('input');
    input.value = item?.name || ''; input.maxLength = 80; input.placeholder = label + ' 이름';
    input.setAttribute('aria-label', label + ' 이름');
    const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = '삭제';
    remove.setAttribute('aria-label', (item?.name || label) + ' 삭제');
    remove.onclick = () => {
      const target = row.nextElementSibling?.querySelector('input') || document.querySelector('[data-add="' + type + '"]');
      row.remove(); changed(); target.focus();
    };
    const nameField = document.createElement('div');
    nameField.className = 'resource-name'; nameField.append(input); row.append(nameField);
    if (type === 'teachers') {
      const cap = numeric(item?.maxWeeklyHours ?? '', 40, '주당 최대 전담 시수');
      cap.required = false; cap.placeholder = '선택';
      const field = document.createElement('label');
      field.className = 'weekly-cap'; field.append('주당 상한 ', cap); row.append(field);
    }
    row.append(remove); $(type).append(row);
    return input;
  }
  function render() {
    $('school-name').value = profile.schoolName;
    if ($('school-name').hasAttribute('aria-invalid')) showFieldProblem($('school-name'), '');
    $('rows').replaceChildren();
    for (const grade of W.grades) {
      const tr = $('rows').insertRow();
      tr.dataset.grade = grade;
      const heading = document.createElement('th'); heading.scope = 'row'; heading.textContent = grade + '학년'; tr.append(heading);
      const count = profile.classes.filter(row => row.grade === grade).length;
      tr.insertCell().append(numeric(count, 99, grade + '학년 학급 수'));
      profile.gradeHours[grade].forEach((hours, i) => tr.insertCell().append(numeric(hours, 10, grade + '학년 ' + week[i] + '요일 교시 수')));
      tr.insertCell();
    }
    for (const type of ['teachers', 'rooms']) {
      $(type).replaceChildren();
      for (const item of profile[type]) resource(type, item);
    }
    showTotals();
    $('backup').disabled = !revision;
    const previous = W.read(year - 1);
    $('previous').disabled = !previous;
    $('copy-hint').textContent = previous ? (year - 1) + '학년도 ' + previous.schoolName + '의 학급·교시·교사·특별실 정보를 올해 입력란으로 가져옵니다.'
      : '이 브라우저에 ' + (year - 1) + '학년도 학교 기본정보가 없습니다.';
    const legacy = W.legacyTimetable();
    const importIssue = W.legacyImportIssue(year, legacy);
    $('legacy').disabled = Boolean(importIssue);
    $('legacy-source').hidden = !legacy?.model;
    $('legacy-hint').textContent = importIssue || '독립 전담표를 ' + year + '학년도 ' +
      (legacy.secondTerm ? '1·2학기' : '1학기') + ' 편성안으로 가져옵니다.';
    $('save-state').textContent = revision ? year + '학년도 · 이 기기에 저장됨' : year + '학년도 · 학교 기본정보를 입력하세요.';
  }
  function collect() {
    const next = { ...profile, schoolName: $('school-name').value.trim(), classes: [], gradeHours: {} };
    if (!next.schoolName) throw new Error('학교명을 입력하세요.');
    for (const tr of $('rows').rows) {
      const grade = Number(tr.dataset.grade);
      const [count, ...hours] = [...tr.querySelectorAll('input')].map(input => input.valueAsNumber);
      const existing = profile.classes.filter(row => row.grade === grade);
      const rows = existing.slice(0, count);
      const names = new Set(rows.map(row => row.name.replace(/\s/g, '')));
      let number = 1;
      while (rows.length < count) {
        while (names.has(grade + '학년' + number + '반') || names.has(grade + '-' + number)) number++;
        rows.push({ id: unique('class'), grade, name: grade + '학년 ' + number++ + '반' });
      }
      next.classes.push(...rows);
      next.gradeHours[grade] = hours;
    }
    for (const type of ['teachers', 'rooms'])
      next[type] = [...$(type).children].map(row => {
        const item = { id: row.dataset.id, name: row.querySelector('input').value.trim() };
        if (type === 'rooms') {
          const savedRoom = profile.rooms.find(room => room.id === item.id);
          if (savedRoom?.kind != null) item.kind = savedRoom.kind;
          if (savedRoom?.capacity != null && TimetableVisits.isAuditorium(item)) item.capacity = savedRoom.capacity;
        }
        const cap = row.querySelector('.weekly-cap input');
        if (cap?.value) item.maxWeeklyHours = cap.valueAsNumber;
        if (type === 'teachers') {
          const teacher = profile.teachers.find(entry => entry.id === item.id);
          if (teacher?.assignmentMode) item.assignmentMode = teacher.assignmentMode;
        }
        return item;
      }).filter(item => item.name);
    return next;
  }
  function save() {
    if (!validForm()) return false;
    try {
      profile = W.saveProfile(collect(), revision);
      revision = profile.revision; dirty = false;
      render(); $('error').textContent = '';
      return true;
    } catch (e) { error(e.message); return false; }
  }
  function go(page, tab) {
    if ((dirty || !revision) && !save()) return;
    location.href = page + '.html?year=' + year + (tab ? '#' + tab : '');
  }
  function review(title, body, action, label, opener, discard) {
    $('review-title').textContent = title;
    $('review-body').replaceChildren(body);
    $('review-body').scrollTop = 0;
    $('review-apply').textContent = label;
    $('review-discard').hidden = !discard;
    pending = { action, discard, opener: opener || document.activeElement };
    $('review').returnValue = '';
    $('review').showModal();
  }
  $('review').onclose = () => {
    const reviewAction = pending;
    pending = null;
    if (!reviewAction) return;
    reviewAction.opener?.focus();
    if ($('review').returnValue === 'apply') {
      try { reviewAction.action(); } catch (e) { error(e.message, reviewAction.opener.closest('.tools') ? 'tools-error' : 'error'); }
    }
    if ($('review').returnValue === 'discard') reviewAction.discard?.();
  };
  form.oninput = event => {
    const input = event.target;
    if (input.tagName !== 'INPUT') return;
    changed(); showTotals();
    for (const field of (input.closest('.resource') || input.parentElement).querySelectorAll('input[aria-invalid]'))
      showFieldProblem(field, fieldProblem(field));
  };
  form.onsubmit = event => {
    event.preventDefault();
    if (save() && event.submitter?.value === 'academic') go('academic');
  };
  $('year').onchange = () => {
    const target = Number($('year').value);
    $('year').value = String(year);
    const openYear = () => { leaving = true; location.href = 'school.html?year=' + target; };
    if (dirty) review('학년도를 바꿀까요?', '저장하지 않은 입력을 닫고 ' + target + '학년도를 엽니다.', openYear, '학년도 변경', $('year'));
    else openYear();
  };
  for (const el of document.querySelectorAll('[data-go]')) {
    el.href = el.dataset.go + '.html?year=' + year + (el.dataset.tab ? '#' + el.dataset.tab : '');
    el.onclick = event => {
      if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
      event.preventDefault(); go(el.dataset.go, el.dataset.tab);
    };
  }
  for (const el of document.querySelectorAll('[data-add]'))
    el.onclick = () => { resource(el.dataset.add).focus(); changed(); };
  $('previous').onclick = () => {
    const previous = W.read(year - 1);
    if (!previous) return;
    review('전년도 기본정보 복사', (year - 1) + '학년도 ' + previous.schoolName + '의 학교명, 학급 수, 요일별 교시, 교사·특별실 정보를 ' +
      year + '학년도 입력란에 불러옵니다. 입력 중인 값은 바뀝니다. 복사한 내용을 확인하고 저장하세요.',
      () => {
        const current = profile;
        profile = { ...profile, schoolName: previous.schoolName, gradeHours: previous.gradeHours };
        for (const type of ['classes','teachers','rooms']) {
          const used = new Set();
          profile[type] = previous[type].map(item => {
            const prior = current[type].find(row => row.name === item.name && row.grade === item.grade && !used.has(row.id));
            const id = prior?.id || unique(type);
            used.add(id);
            const copied = { ...item, id };
            if (type === 'teachers' && prior) {
              if (prior.assignmentMode) copied.assignmentMode = prior.assignmentMode;
              else delete copied.assignmentMode;
            }
            return copied;
          });
        }
        render(); changed();
      }, '입력란에 복사', $('previous'));
  };
  $('legacy').onclick = () => {
    if (!validForm()) return;
    try {
      const draft = collect();
      const { next, legacy } = W.migration(year, draft);
      const lines = [['학급', next.classes], ['교사', next.teachers], ['특별실', next.rooms]].map(([label, rows]) =>
        label + ' ' + rows.length + '개 · ' + (rows.map(row => row.name).join(', ') || '없음'));
      const termLabel = legacy.secondTerm ? '1·2학기' : '1학기';
      const counts = [legacy, legacy.secondTerm].filter(Boolean).map((snapshot, i) =>
        (i + 1) + '학기 담당 수업 ' + (snapshot.model.requirements?.length || 0) + '건');
      const message = [year + '학년도 ' + termLabel + '에 이전 전담표를 연결합니다.', ...lines, ...counts,
        '연결 후 전담시간표에서 확인하고 학사일정에 적용하세요.'].join('\n');
      review('이전 전담표 연결', message, () => {
        profile = W.importLegacy(year, draft, revision); revision = profile.revision; dirty = false; render();
        $('save-state').textContent = '이전 전담표를 ' + year + '학년도 ' + termLabel + '에 연결했습니다.';
      }, '이 학년도에 연결', $('legacy'));
    } catch (e) { error(e.message, 'tools-error'); }
  };
  function downloadJson(data, filename) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  function downloadBackup(target, status, suffix = '') {
    const name = '짜봄-' + target + '학년도';
    try {
      const data = W.backup(target);
      downloadJson(data, name + suffix);
      status.textContent = data.profile.schoolName + ' · ' + target + '학년도 백업 파일 다운로드를 시작했습니다.';
    } catch (e) {
      status.textContent = e.message + ' 복구용 원본은 백업 불러오기에 사용할 수 없습니다. ';
      const raw = document.createElement('button');
      raw.type = 'button';
      raw.textContent = '복구용 원본 보관';
      raw.onclick = () => {
        try {
          downloadJson({year:target, records:W.yearRecords(target)}, name + '-복구용-원본');
        } catch (failure) { status.textContent = failure.message; }
      };
      status.append(raw);
    }
  }
  $('backup').onclick = () => {
    if (dirty && !save()) return;
    $('tools-error').textContent = '';
    downloadBackup(year, $('tools-state'));
  };
  function openRestoreFromHome() {
    if (location.hash !== '#restore') return;
    const restore = $('restore');
    restore.closest('details').open = true;
    restore.focus();
  }
  $('restore').onclick = () => {
    $('tools-error').textContent = ''; $('tools-state').textContent = '';
    $('backup-file').click();
  };
  $('backup-file').onchange = async () => {
    try {
      const file = $('backup-file').files[0];
      if (!file) return;
      const backup = JSON.parse(await file.text());
      const preview = W.prepareRestore(backup);
      const target = backup.year, name = backup.profile.schoolName;
      const existing = W.read(target);
      const scope = document.createDocumentFragment();
      const identity = document.createElement('div');
      identity.className = 'review-school';
      const source = document.createElement('strong');
      source.textContent = '복원할 학교 · ' + name + ' (' + target + '학년도)';
      const destination = document.createElement('p');
      destination.textContent = existing ? '이 기기에 저장된 학교 · ' + existing.schoolName + ' (' + target + '학년도)' :
        '이 기기에 ' + target + '학년도 ' + name + '의 기본정보를 저장합니다.';
      identity.append(source, destination);
      const coverage = document.createElement('p');
      coverage.textContent = '학교 기본정보, 학사일정·기본시간표, 1·2학기 전담 편성안과 적용본을 파일의 값으로 교체합니다. 인접 학년도와 공유하는 2개년 교과 시간 배당도 함께 복원합니다.';
      const terms = document.createElement('ul');
      backup.terms.forEach((term, i) => {
        const item = document.createElement('li');
        const empty = preview.clearedTerms.includes(i + 1) ? '기존 편성안과 적용본 삭제' : '저장된 편성안 없음';
        const draft = preview.clearedAppliedTerms.includes(i + 1) ? '편성안만 복원 · 기존 적용본 삭제' : '편성안만 있음';
        item.textContent = (i + 1) + '학기 전담표 · ' + (term ? (term.confirmed ? '편성안과 적용본' : draft) : empty);
        terms.append(item);
      });
      if (preview.clearedBands) {
        const item = document.createElement('li');
        item.textContent = '인접 학년도와 공유하는 기존 학년군 배당 ' + preview.clearedBands + '건 삭제';
        terms.append(item);
      }
      const after = document.createElement('p');
      after.textContent = (dirty ? '저장하지 않은 현재 입력을 닫고 ' : '복원 후 ') + target + '학년도를 엽니다.';
      scope.append(identity, coverage, terms, after);
      if (existing) {
        const preserve = document.createElement('button');
        preserve.type = 'button';
        preserve.textContent = '복원 전 ' + target + '학년도 저장본 받기';
        const status = document.createElement('p');
        status.setAttribute('role', 'status');
        preserve.onclick = () => downloadBackup(target, status, '-복원전');
        scope.append(preserve, status);
      }
      review('학년도 백업 복원', scope,
        () => { preview.apply(); leaving = true; location.href = 'school.html?year=' + target; }, target + '학년도 복원', $('restore'));
    } catch (e) {
      error(e instanceof SyntaxError ? 'JSON 형식을 읽을 수 없습니다. 학년도 백업 파일을 다시 선택하세요.' : e.message, 'tools-error');
    }
    finally { $('backup-file').value = ''; }
  };
  window.addEventListener('storage', event => {
    if (event.key !== 'sigan.school.v1.' + year) return;
    if (dirty) { error('다른 화면에서 학교 기본정보가 변경되었습니다. 새로고침 후 변경 내용을 확인하세요.'); return; }
    profile = W.read(year) || W.defaultProfile(year); revision = profile.revision || 0; render();
  });
  render();
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href]');
    if (!dirty || !link || link.hasAttribute('data-go') || link.target === '_blank' ||
        event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const destination = new URL(link.href, location.href);
    if (!['http:', 'https:'].includes(destination.protocol) ||
        (destination.pathname === location.pathname && destination.search === location.search)) return;
    event.preventDefault();
    const navigate = () => { leaving = true; location.href = destination.href; };
    review('저장하고 이동할까요?',
      '학교 기본정보에 저장하지 않은 변경 사항이 있습니다.', () => { if (save()) navigate(); },
      '저장하고 이동', link, navigate);
  });
  window.addEventListener('beforeunload', event => {
    if (!dirty || leaving) return;
    event.preventDefault(); event.returnValue = '';
  });
  openRestoreFromHome();
  window.addEventListener('hashchange', openRestoreFromHome);
})();
