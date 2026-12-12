(() => {
  'use strict';

  const labels = {
    winterStart: '겨울방학 첫날', reopening: '개학일',
    closing: '1~5학년 종업식', graduation: '6학년 졸업식'
  };
  const shortDate = date => date.slice(5).replace('-', '/');

  function showPreview(ctx, candidate, details) {
    const totals = ctx.plan.grades.map(grade => {
      const before = ctx.school.byGradeId.get(grade.id);
      const after = candidate === ctx.plan ? before : ctx.E.summarize(candidate, grade.id);
      return {grade:grade.grade, before, after};
    });
    const days = totals.map(row => row.after.terms[1].schoolDays);
    const low = Math.min(...days), high = Math.max(...days);
    details.querySelector('[data-ye-days]').textContent =
      '2학기 수업일수 '+(low === high ? low : low+'~'+high)+'일';
    const cell = (before, after, unit) => '<td>'+(before === after ? after+unit :
      '<span>'+before+'</span> → <strong>'+after+'</strong>'+unit)+'</td>';
    details.querySelector('tbody').innerHTML = totals.map(({grade,before,after}) =>
      '<tr><th scope="row">'+grade+'학년</th>'+
      cell(before.terms[1].schoolDays, after.terms[1].schoolDays, '일')+
      cell(before.terms[1].periods, after.terms[1].periods, '차시')+
      cell(before.annual.schoolDays, after.annual.schoolDays, '일')+
      cell(before.annual.periods, after.annual.periods, '차시')+'</tr>'
    ).join('');
  }

  function mount(ctx, host, onFinish, options = {}) {
    const {plan,E} = ctx;
    const saved = AcademicYearEnd.read(plan);
    const configured = AcademicYearEnd.configured(plan);
    const draft = {...saved};
    if (!configured && ['return','finish'].includes(options.initialMode)) draft.mode = options.initialMode;
    let same = draft.closing === draft.graduation;
    let target = draft.mode === 'finish' ? 'closing' : options.target === 'reopening' ? 'reopening' : 'winterStart';
    let clearing = false, candidate;
    const limits = E.bounds(plan.year);
    const records = AcademicPeriods.breaks(plan,'winterBreak').filter(event => !event.yearEndRole);
    const source = plan.events.find(event => event.yearEndOriginal)?.yearEndOriginal;
    if (source && !records.some(event => event.id === source.id)) {
      records.push(source);
      records.sort((a,b) => a.start.localeCompare(b.start));
    }
    // Generated breaks have no independent school event to adopt.
    if (!records.some(event => event.id === saved.winterEventId)) {
      saved.winterEventId = '';
      draft.winterEventId = '';
    }

    function useWinter(event) {
      const calendar = {...plan, events:plan.events.filter(item => !item.yearEndRole)};
      const after = AcademicPeriods.offset(event.end || event.start, 1);
      const grades = E.gradeRows(plan);
      draft.winterEventId = event.id;
      draft.winterStart = event.start;
      draft.reopening = E.datesBetween(after, limits.end).find(date =>
        grades.every(grade => E.resolveDay(calendar, grade.id, date).open)) || '';
    }
    if (!configured && records.length === 1) useWinter(records[0]);
    const recordOptions = records.map(event => ctx.option(event.id,
      event.title+' · '+shortDate(event.start)+'~'+shortDate(event.end || event.start), event.id === draft.winterEventId));
    const dateField = id => '<div class="aye-field" data-ye-row="'+id+'">'+
      '<button type="button" data-ye-pick="'+id+'" aria-label="달력에서 '+labels[id]+' 선택">'+labels[id]+'</button>'+
      '<input type="date" aria-label="'+labels[id]+'" data-ye-field="'+id+'" min="'+plan.secondTerm+'" max="'+limits.end+'"></div>';
    host.innerHTML = '<form class="aye-editor" aria-label="학년말 운영 설정" novalidate>'+
      '<div class="aye-head"><h3 tabindex="-1">겨울방학과 학년말 일정</h3>'+
      (configured ? '<button type="button" class="aye-clear" data-ye-clear>학년말 설정 해제</button>' : '')+'</div>'+
      '<div data-ye-settings><fieldset class="aye-modes"><legend>겨울방학 뒤 등교</legend>'+
      '<label><input type="radio" name="yearEndMode" value="return">개학 후 종업·졸업</label>'+
      '<label><input type="radio" name="yearEndMode" value="finish">방학 전 종업·졸업</label></fieldset>'+
      '<p class="aye-mode-help"></p>'+
      (records.length ? '<label class="aye-record">연결할 기존 겨울방학<select data-ye-adopt>'+
        ctx.option('', '연결하지 않음', !draft.winterEventId)+recordOptions.join('')+'</select></label>' : '')+
      '<div class="aye-controls">'+dateField('winterStart')+dateField('reopening')+dateField('closing')+dateField('graduation')+'</div>'+
      '<label class="aye-same"><input type="checkbox" data-ye-same> 6학년 졸업식도 종업식과 같은 날</label>'+
      '<p class="aye-hint" aria-live="polite"></p></div>'+
      '<p class="aye-removal" data-ye-removal hidden>학년말 운영으로 등록한 일정을 해제합니다. 연결했던 겨울방학은 원래 기간으로 복원됩니다.</p>'+
      '<p class="aye-error" role="alert" hidden></p>'+
      '<details class="aye-preview" data-ye-preview hidden><summary><strong>학년별 수업일수·시수 미리보기</strong> '+
      '<span data-ye-days></span></summary><div class="aye-table-wrap"><table><thead><tr><th scope="col">학년</th>'+
      '<th scope="col">2학기 수업일수</th><th scope="col">2학기 운영 시수</th><th scope="col">연간 수업일수</th>'+
      '<th scope="col">연간 운영 시수</th></tr></thead><tbody></tbody></table></div></details>'+
      '<div class="aye-actions"><button type="button" class="ac-secondary" data-ye-cancel>취소</button>'+
      '<button type="submit" class="ac-primary" data-ye-save>적용</button></div></form>';
    const form = host.querySelector('form'), calendar = host.closest('.ac-calendar') || host;
    const find = selector => form.querySelector(selector);
    const dateInputs = [...form.querySelectorAll('[data-ye-field]')];
    const modeInputs = [...form.querySelectorAll('[name="yearEndMode"]')];
    const fieldButtons = [...form.querySelectorAll('[data-ye-pick]')];
    const sameBox = find('[data-ye-same]'), adoption = find('[data-ye-adopt]');
    const save = find('[data-ye-save]'), feedback = find('.aye-error'), preview = find('[data-ye-preview]');
    function fields() {
      return (draft.mode === 'return' ? ['winterStart','reopening','closing'] : ['closing'])
        .concat(same ? [] : ['graduation']);
    }
    function showTarget() {
      if (!fields().includes(target)) target = fields()[0];
      fieldButtons.forEach(button => button.setAttribute('aria-pressed',String(button.dataset.yePick === target)));
      find('.aye-hint').textContent = '달력에서 '+labels[target]+' 날짜를 선택하거나 직접 입력하세요.';
    }
    function effectiveDraft() {
      const values = {...draft, graduation:same ? draft.closing : draft.graduation};
      if (draft.mode === 'finish') {
        values.winterStart = '';
        values.reopening = '';
      }
      return values;
    }
    function refresh() {
      const active = fields(), values = effectiveDraft();
      modeInputs.forEach(input => {input.checked = input.value === draft.mode;});
      sameBox.checked = same;
      dateInputs.forEach(input => {
        const id = input.dataset.yeField;
        input.closest('.aye-field').hidden = !active.includes(id);
        if (input.value !== values[id]) input.value = values[id] || '';
      });
      if (adoption) adoption.value = draft.winterEventId || '';
      const guidance = draft.mode === 'return' ?
        '겨울방학 첫날부터 개학 전날까지 쉽니다. 개학일부터 각 학년의 종업식·졸업식까지는 다시 수업합니다.' :
        '종업식·졸업식이 각 학년의 마지막 수업일입니다. 다음 날부터 2월 말까지 겨울방학으로 계산합니다.';
      find('.aye-mode-help').textContent = guidance+(draft.winterEventId ? ' 적용하면 연결한 겨울방학 기간도 함께 바뀝니다.' : '');
      find('[data-ye-settings]').hidden = clearing;
      find('[data-ye-removal]').hidden = !clearing;
      if (configured) find('[data-ye-clear]').textContent = clearing ? '설정 편집으로 돌아가기' : '학년말 설정 해제';
      save.textContent = clearing ? '설정 해제 적용' : '적용';
      showTarget();
      const changed = !configured || Object.keys(values).some(key => (values[key] || '') !== (saved[key] || ''));
      const complete = active.every(id => E.isDate(values[id]));
      let result = {};
      if (clearing) result = AcademicYearEnd.propose(plan,{mode:'none'});
      else if (complete) result = changed ? AcademicYearEnd.propose(plan,values) : {plan};
      candidate = result.plan;
      feedback.textContent = result.error || '';
      feedback.hidden = !result.error;
      save.disabled = !candidate || (!changed && !clearing);
      preview.hidden = !candidate;
      if (candidate) showPreview(ctx,candidate,preview);
      AcademicImpact.inDisclosure(ctx,preview,candidate);
      ctx.onPeriodDraftChange();
    }
    function pick(date) {
      if (clearing || !E.isDate(date) || date < limits.start || date > limits.end) return;
      draft[target] = date;
      const next = fields().find(id => !draft[id]);
      if (next) target = next;
      refresh();
      if (!next && form.getBoundingClientRect().bottom <= 0) {
        form.scrollIntoView({block:'start'});
        (save.disabled ? find('h3') : save).focus({preventScroll:true});
      }
    }
    function decoration(date) {
      if (clearing) return '';
      if (date === draft.closing || (!same && date === draft.graduation)) return 'single';
      if (draft.mode !== 'return') return '';
      if (date === draft.winterStart) return 'start';
      if (date === draft.reopening) return 'single';
      return draft.winterStart && draft.reopening && date > draft.winterStart && date < draft.reopening ? 'inside' : '';
    }
    function finish(apply) {
      if (apply) {
        if (!candidate || save.disabled) return;
        plan.events = candidate.events;
      }
      if (onFinish(apply)!==false) destroy();
    }
    function onKey(event) {
      if (event.key === 'Escape' && !event.defaultPrevented) {event.preventDefault();finish(false);}
    }
    function destroy() {calendar.removeEventListener('keydown',onKey);}

    for (const radio of modeInputs) radio.onchange = () => {
      draft.mode = radio.value;
      const linked = records.find(event => event.id === draft.winterEventId);
      if (draft.mode === 'return' && !draft.winterStart && linked) useWinter(linked);
      target = fields().find(id => !draft[id]) || fields()[0];
      refresh();
    };
    for (const input of dateInputs) {
      const id = input.dataset.yeField;
      input.onfocus = () => {target = id;showTarget();};
      input.oninput = () => {draft[id] = input.value;refresh();};
    }
    for (const button of fieldButtons) button.onclick = () => {target = button.dataset.yePick;showTarget();};
    sameBox.onchange = () => {
      same = sameBox.checked;
      if (!same) target = 'graduation';
      refresh();
    };
    if (adoption) adoption.onchange = () => {
      draft.winterEventId = adoption.value;
      const event = records.find(item => item.id === adoption.value);
      if (event) {
        useWinter(event);
      } else {
        draft.winterStart = '';
        draft.reopening = '';
      }
      target = fields().find(id => !draft[id]) || 'winterStart';
      refresh();
    };
    if (configured) find('[data-ye-clear]').onclick = () => {clearing = !clearing;refresh();};
    find('[data-ye-cancel]').onclick = () => finish(false);
    form.onsubmit = event => {event.preventDefault();finish(true);};
    calendar.addEventListener('keydown',onKey);
    refresh();
    find('h3').focus({preventScroll:true});
    return {pick,decoration,destroy};
  }
  globalThis.AcademicYearEndEditor = {mount};
})();
