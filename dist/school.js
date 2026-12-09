(() => {
  'use strict';
  const W = SchoolWorkspace;
  const $ = id => document.getElementById(id);
  const form = $('school-form');
  const week = ['월', '화', '수', '목', '금'];
  const year = W.yearFromLocation();
  const saved = W.read(year);
  if (saved) W.selectYear(year);
  let profile = saved || W.defaultProfile(year);
  let revision = saved?.revision || 0;
  let dirty = false;
  let pending = null;
  let restoreFile = null;
  const unique = prefix => prefix + '-' + (globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2));
  for (let n = 2026; n <= Math.min(2100, Math.max(2030, year + 2, new Date().getFullYear() + 3)); n++)
    $('year').add(new Option(n + '학년도', n));
  $('year').value = String(year);
  function error(message) {
    $('error').textContent = message;
    $('error').scrollIntoView({ block: 'nearest' });
  }
  function changed() {
    dirty = true;
    $('save-state').textContent = '저장할 변경 사항이 있습니다.';
    $('error').textContent = '';
  }
  function numeric(value, max, label) {
    const input = document.createElement('input');
    input.type = 'number';
    input.min = 0; input.max = max; input.step = 1; input.required = true;
    input.inputMode = 'numeric'; input.value = value; input.setAttribute('aria-label', label);
    return input;
  }
  function showTotals() {
    let schoolTotal = 0;
    for (const tr of $('rows').rows) {
      const [count, ...hours] = tr.querySelectorAll('input');
      schoolTotal += Number(count.value);
      tr.lastElementChild.textContent = hours.reduce((total, el) => total + Number(el.value), 0) + '차시';
    }
    $('class-total').textContent = '전체 ' + schoolTotal + '학급';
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
    remove.onclick = () => { row.remove(); changed(); };
    row.append(input);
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
    $('previous').disabled = !W.read(year - 1);
    $('legacy').disabled = !W.legacyTimetable()?.model || Boolean(profile.legacyImported || W.loadTimetable(year, 1));
    $('legacy-source').hidden = !W.legacyTimetable()?.model;
    $('save-state').textContent = revision ? year + '학년도 · 이 기기에 저장됨' : '새 학년도';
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
        const cap = row.querySelector('.weekly-cap input');
        if (cap?.value) item.maxWeeklyHours = cap.valueAsNumber;
        return item;
      }).filter(item => item.name);
    return next;
  }
  function save() {
    if (!form.reportValidity()) return false;
    try {
      profile = W.saveProfile(collect(), revision);
      revision = profile.revision; dirty = false;
      render();
      return true;
    } catch (e) { error(e.message); return false; }
  }
  function go(page) {
    if ((dirty || !revision) && !save()) return;
    location.href = page + '.html?year=' + year;
  }
  function review(title, body, action, label) {
    $('review-title').textContent = title;
    $('review-body').textContent = body;
    $('review-apply').textContent = label;
    pending = action;
    $('review').returnValue = '';
    $('review').showModal();
  }
  $('review').onclose = () => {
    const action = pending;
    pending = null;
    if ($('review').returnValue === 'apply' && action) {
      try { action(); } catch (e) { error(e.message); }
    }
  };
  form.oninput = () => { changed(); showTotals(); };
  form.onsubmit = event => {
    event.preventDefault();
    if (save() && event.submitter?.value === 'academic') go('academic');
  };
  $('year').onchange = () => {
    const target = Number($('year').value);
    $('year').value = String(year);
    const openYear = () => { location.href = 'school.html?year=' + target; };
    if (dirty) review('학년도를 바꿀까요?', '저장하지 않은 입력을 닫고 ' + target + '학년도를 엽니다.', openYear, '학년도 변경');
    else openYear();
  };
  for (const el of document.querySelectorAll('[data-go]')) {
    el.href = el.dataset.go + '.html?year=' + year;
    el.onclick = event => { event.preventDefault(); go(el.dataset.go); };
  }
  for (const el of document.querySelectorAll('[data-add]'))
    el.onclick = () => { resource(el.dataset.add).focus(); changed(); };
  $('previous').onclick = () => {
    const previous = W.read(year - 1);
    if (!previous) return;
    review('전년도 기본정보 복사', (year - 1) + '학년도의 학교명, 학급 수, 요일별 교시, 교사·특별실 이름을 입력란에 불러옵니다.',
      () => {
        const current = profile;
        profile = { ...profile, schoolName: previous.schoolName, gradeHours: previous.gradeHours };
        for (const type of ['classes','teachers','rooms']) profile[type] = previous[type].map(item => {
          const prior = current[type].find(row => row.name === item.name && row.grade === item.grade);
          return prior || { ...item, id: unique(type) };
        });
        render(); changed();
      }, '입력란에 복사');
  };
  $('legacy').onclick = () => {
    if (!form.reportValidity()) return;
    try {
      const draft = collect();
      const { next, legacy } = W.migration(year, draft);
      const lines = [['학급', next.classes], ['교사', next.teachers], ['특별실', next.rooms]].map(([label, rows]) =>
        label + ' ' + rows.length + '개 · ' + (rows.map(row => row.name).join(', ') || '없음'));
      const message = [year + '학년도 1학기에 이전 전담표를 연결합니다.', ...lines,
        '담당 수업 ' + (legacy.model.requirements || []).length + '건. 연결 후 전담시간표에서 확인하고 학사일정에 적용하세요.'].join('\n');
      review('이전 전담표 연결', message, () => {
        profile = W.importLegacy(year, draft, revision); revision = profile.revision; dirty = false; render();
        $('save-state').textContent = '이전 전담표를 ' + year + '학년도 1학기에 연결했습니다.';
      }, '이 학년도에 연결');
    } catch (e) { error(e.message); }
  };
  $('backup').onclick = () => {
    if (dirty && !save()) return;
    try {
      const url = URL.createObjectURL(new Blob([JSON.stringify(W.backup(year), null, 2)], { type: 'application/json' }));
      const link = document.createElement('a'); link.href = url; link.download = '시간표공방-' + year + '학년도.json';
      link.click(); setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (e) { error(e.message); }
  };
  $('restore').onclick = () => $('backup-file').click();
  $('backup-file').onchange = async () => {
    try {
      const file = $('backup-file').files[0];
      if (!file) return;
      restoreFile = JSON.parse(await file.text());
      if (restoreFile.format !== 'sigan.school.backup.v1') throw new Error('시간표 공방의 학년도 백업 파일을 선택하세요.');
      const target = restoreFile.year;
      review('학년도 백업 복원', String(restoreFile.profile?.schoolName || '') + ' · ' + target +
        '학년도의 기본정보, 학사일정, 전담표와 연결된 2개년 배당을 백업 시점으로 복원합니다.',
        () => { W.restore(restoreFile); location.href = 'school.html?year=' + target; }, '복원');
    } catch (e) { error(e.message); }
    finally { $('backup-file').value = ''; }
  };
  window.addEventListener('storage', event => {
    if (event.key !== 'sigan.school.v1.' + year) return;
    if (dirty) { error('다른 화면에서 학교 기본정보가 변경되었습니다. 새로고침 후 변경 내용을 확인하세요.'); return; }
    profile = W.read(year) || W.defaultProfile(year); revision = profile.revision || 0; render();
  });
  render();
})();
