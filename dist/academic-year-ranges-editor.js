(() => {
  'use strict';

  const stages = [
    {kind:'term1', name:'1학기', start:'term1Start', end:'term1End'},
    {kind:'summerBreak', name:'여름방학', start:'summerStart', end:'summerEnd'},
    {kind:'term2', name:'2학기', start:'term2Start', end:'term2End'},
    {kind:'winterBreak', name:'겨울방학', start:'winterStart', end:'winterEnd'}
  ];
  const names = {reopening:'겨울방학 후 개학일', closing:'1~5학년 종업일', graduation:'6학년 졸업일'};
  const endpoints = stages.flatMap(stage => {
    names[stage.start] = stage.name+' 시작일';
    names[stage.end] = stage.name+' 종료일';
    return [stage.start,stage.end];
  });

  function mount(ctx, host, onFinish, options = {}) {
    const saved = AcademicYearRanges.read(ctx.plan);
    const draft = {...saved};
    const limits = ctx.E.bounds(ctx.year);
    let sameDay = !saved.graduation || saved.graduation === saved.closing;
    let candidate, previewReady = false;
    const stage = stages.find(item => item.kind === options.stage);
    let target = stage?.start || 'term1Start';
    if (options.stage === 'yearEnd' && draft.mode !== 'unset') target = draft.mode === 'return' ? 'reopening' : 'closing';

    function dateField(key, label) {
      return `<div class="range-field" data-range-cell="${key}">
        <button type="button" data-range-pick="${key}" aria-label="달력에서 ${names[key]} 선택">${label}</button>
        <input type="date" data-range-field="${key}" aria-label="${names[key]}" min="${limits.start}" max="${limits.end}">
      </div>`;
    }
    const rows = stages.map(({kind,name,start,end}) => {
      const count = AcademicPeriods.breaks(ctx.plan,kind).length;
      const split = count > 1 ? `<p class="range-split">등록된 ${count}개 방학 중 첫 구간의 시작일과 마지막 구간의 종료일입니다. 각 구간은 달력의 일정에서 수정하세요.</p>` : '';
      return `<section class="range-row" data-range-row="${kind}" aria-label="${name}"><h4>${name}</h4>
        ${dateField(start,'시작일')}${dateField(end,'종료일')}${split}</section>`;
    }).join('');
    host.innerHTML = `<form class="year-ranges" aria-label="연간 기간 설정" novalidate>
      <header><h3 tabindex="-1">연간 기간 설정</h3></header>
      <p class="range-hint">정해진 날짜부터 입력해 두세요. 방학의 시작일과 종료일을 정하면 해당 기간을 수업일수에서 제외합니다.</p>
      <div class="range-rows">${rows}</div>
      <div class="range-ending">
        <label class="range-modes">학년말 운영
          <select data-range-mode><option value="unset">아직 미정</option><option value="return">겨울방학 후 개학·종업</option>
          <option value="finish">겨울방학 전 종업·졸업</option></select>
        </label>
        <p class="range-hint" data-range-mode-help hidden></p>
        <div class="range-ceremonies" data-range-ceremonies>
          ${dateField('reopening',names.reopening)}${dateField('closing',names.closing)}${dateField('graduation',names.graduation)}
        </div>
        <label class="range-same"><input type="checkbox" data-range-same> 6학년 졸업일을 1~5학년 종업일과 같은 날로 지정</label>
        <p class="range-hint" data-range-clear-note hidden>적용하면 등록된 학년말 개학·종업·졸업 일정이 해제됩니다.</p>
      </div>
      <div class="range-picking"><p class="range-hint" aria-live="polite" data-range-hint></p>
        <button type="button" class="link-btn" data-range-suggestion hidden></button></div>
      <p class="range-feedback" role="status" data-range-error hidden></p>
      <details data-range-preview><summary>학년별 수업일수·시수 미리보기</summary>
        <div class="range-table-wrap"><table><thead><tr><th scope="col">학년</th><th scope="col">1학기</th>
        <th scope="col">2학기</th><th scope="col">연간 수업일수</th><th scope="col">연간 시수</th></tr></thead><tbody></tbody></table></div>
      </details>
      <footer><div class="range-actions"><button class="ac-secondary" type="button" data-range-cancel>취소</button>
        <button class="ac-primary" type="submit" data-range-save>적용</button></div></footer>
    </form>`;
    const form = host.querySelector('form');
    const find = selector => form.querySelector(selector);
    const controls = [...form.querySelectorAll('[data-range-field]')];
    const picks = [...form.querySelectorAll('[data-range-pick]')];
    const mode = find('[data-range-mode]'), suggestion = find('[data-range-suggestion]');
    const save = find('[data-range-save]'), feedback = find('[data-range-error]');
    const preview = find('[data-range-preview]');
    const same = find('[data-range-same]');
    const calendar = host.closest('.ac-calendar') || host;

    function activeKeys() {
      const keys = [...endpoints];
      if (draft.mode === 'return') keys.push('reopening');
      if (draft.mode !== 'unset') {
        keys.push('closing');
        if (!sameDay) keys.push('graduation');
      }
      return keys;
    }

    function values() {
      return {...draft, reopening:draft.mode === 'return' ? draft.reopening : '',
        closing:draft.mode === 'unset' ? '' : draft.closing,
        graduation:draft.mode === 'unset' ? '' : sameDay ? draft.closing : draft.graduation};
    }

    function adjacentDate() {
      const index = endpoints.indexOf(target);
      let from, offset;
      const lastCeremony = sameDay || draft.closing >= draft.graduation ? 'closing' : 'graduation';
      if (draft.mode === 'finish' && target === 'term2End' && ctx.E.isDate(draft[lastCeremony])) {
        from = lastCeremony; offset = 0;
      } else if (index > 0 && index % 2 === 0) {from = endpoints[index - 1]; offset = 1;}
      else if (index >= 0 && index % 2 === 1 && index < endpoints.length - 1) {from = endpoints[index + 1]; offset = -1;}
      else if (target === 'reopening') {from = 'winterEnd'; offset = 1;}
      else if (target === 'winterEnd' && draft.mode === 'return') {from = 'reopening'; offset = -1;}
      if (!from || !ctx.E.isDate(draft[from])) return null;
      const date = AcademicPeriods.offset(draft[from], offset);
      if (date === draft[target] || date < limits.start || date > limits.end) return null;
      const [,month,day] = date.split('-').map(Number);
      const relative = offset > 0 ? '다음 날' : offset < 0 ? '전날' : '당일';
      return {date, label:`${names[from]} ${relative}(${month}월 ${day}일) 사용`};
    }

    function showTarget() {
      for (const button of picks) button.setAttribute('aria-pressed',String(button.dataset.rangePick === target));
      find('[data-range-hint]').textContent = '달력에서 '+names[target]+'을 선택하거나 날짜를 직접 입력하세요.';
      const next = adjacentDate();
      suggestion.hidden = !next;
      suggestion.textContent = next?.label || '';
    }

    function showPreview() {
      if (!preview.open || !candidate || previewReady) return;
      function change(before, after, unit) {
        return before === after ? after+unit : '<span>'+before+unit+'</span> → <strong>'+after+unit+'</strong>';
      }
      const html = ctx.plan.grades.map(grade => {
        const before = ctx.school.byGradeId.get(grade.id);
        const after = candidate === ctx.plan ? before : ctx.E.summarize(candidate,grade.id);
        return `<tr><th scope="row">${grade.grade}학년</th><td>${change(before.terms[0].schoolDays,after.terms[0].schoolDays,'일')}</td>
          <td>${change(before.terms[1].schoolDays,after.terms[1].schoolDays,'일')}</td>
          <td>${change(before.annual.schoolDays,after.annual.schoolDays,'일')}</td>
          <td>${change(before.annual.periods,after.annual.periods,'차시')}</td></tr>`;
      }).join('');
      find('tbody').innerHTML = html;
      previewReady = true;
    }

    function refresh() {
      const active = activeKeys(), data = values();
      if (!active.includes(target)) target = active[0];
      mode.value = draft.mode;
      same.checked = sameDay;
      same.parentElement.hidden = draft.mode === 'unset';
      find('[data-range-ceremonies]').hidden = draft.mode === 'unset';
      find('[data-range-clear-note]').hidden = saved.mode === 'unset' || draft.mode !== 'unset';
      const help = find('[data-range-mode-help]');
      help.hidden = draft.mode === 'unset';
      help.textContent = draft.mode === 'return' ? '겨울방학 기간과 개학일, 종업·졸업일을 입력하세요. 개학일부터 각 학년의 마지막 수업일까지는 2학기 시수에 포함됩니다.' :
        '종업일과 졸업일을 입력하세요. 두 날짜가 다르면 늦은 날이 2학기 종료일입니다.';
      for (const input of controls) {
        const key = input.dataset.rangeField;
        input.parentElement.hidden = !active.includes(key);
        if (input.value !== (data[key] || '')) input.value = data[key] || '';
      }
      showTarget();
      const changed = !ctx.plan.yearRanges || [...Object.keys(names),'mode'].some(key => (data[key] || '') !== (saved[key] || ''));
      const result = changed ? AcademicYearRanges.propose(ctx.plan,data) : {plan:ctx.plan};
      candidate = result.plan;
      feedback.textContent = result.error || '';
      feedback.hidden = !result.error;
      save.disabled = !changed || !candidate;
      preview.hidden = !candidate;
      previewReady = false;
      showPreview();
      AcademicImpact.inDisclosure(ctx,preview,candidate);
      ctx.onPeriodDraftChange();
    }

    function setTarget(key) {
      target = key;
      showTarget();
      ctx.onPeriodDraftChange();
    }
    function pick(date) {
      if (!ctx.E.isDate(date) || date < limits.start || date > limits.end) return;
      draft[target] = date;
      const keys = activeKeys();
      target = keys[keys.indexOf(target) + 1] || target;
      refresh();
    }
    function decoration(date) {
      const stage = stages.find(item => item.start === target || item.end === target);
      if (!stage) return date === draft[target] ? 'single' : '';
      const start = draft[stage.start], end = draft[stage.end];
      if (date === start && date === end) return 'single';
      if (date === start) return 'start';
      if (date === end) return 'end';
      return start && end && start < date && date < end ? 'inside' : '';
    }

    function finish(apply) {
      if (apply) {
        if (!candidate || save.disabled) return;
        Object.assign(ctx.plan,{events:candidate.events, secondTerm:candidate.secondTerm, yearRanges:candidate.yearRanges});
      }
      if (onFinish(apply)!==false) destroy();
    }
    function onKey(event) {
      if (event.key === 'Escape' && !event.defaultPrevented) {event.preventDefault();finish(false);}
    }
    function destroy() {calendar.removeEventListener('keydown',onKey);}
    for (const input of controls) {
      const key = input.dataset.rangeField;
      input.onfocus = () => setTarget(key);
      input.oninput = () => {draft[key] = input.value;refresh();};
    }
    for (const button of picks) button.onclick = () => setTarget(button.dataset.rangePick);
    suggestion.onclick = () => {
      const next = adjacentDate();
      if (next) {draft[target] = next.date;refresh();}
    };
    mode.onchange = () => {
      draft.mode = mode.value;
      target = draft.mode === 'return' ? 'reopening' : draft.mode === 'finish' ? 'closing' : 'winterEnd';
      refresh();
    };
    same.onchange = () => {
      sameDay = same.checked;
      target = sameDay ? 'closing' : 'graduation';
      refresh();
    };
    preview.ontoggle = showPreview;
    find('[data-range-cancel]').onclick = () => finish(false);
    form.onsubmit = event => {event.preventDefault();finish(true);};
    calendar.addEventListener('keydown',onKey);
    refresh();
    const initialFocus = options.stage === 'yearEnd' && draft.mode === 'unset' ? mode :
      options.stage ? find('[data-range-field="'+target+'"]') : find('h3');
    initialFocus.focus({preventScroll:true});
    return {pick,decoration,destroy};
  }

  globalThis.AcademicYearRangesEditor = {mount};
})();
