(() => {
  'use strict';

  const titles = {term1:'1학기', term2:'2학기', summerBreak:'여름방학', winterBreak:'겨울방학'};
  const shortDate = date => date.slice(5).replace('-', '/');
  const offset = AcademicPeriods.offset;

  function preview(ctx, candidate, host) {
    const gradeDays = ctx.plan.grades.map(grade => {
      const before = ctx.school.byGradeId.get(grade.id);
      const after = candidate === ctx.plan ? before : ctx.E.summarize(candidate, grade.id);
      const totals = summary => [...summary.terms.map(term => term.schoolDays), summary.annual.schoolDays];
      return {grade:grade.grade, before:totals(before), after:totals(after)};
    });
    const periods = ['1학기', '2학기', '연간'];
    const summary = periods.map((label, i) => {
      const counts = gradeDays.map(g => g.after[i]);
      const min = Math.min(...counts), max = Math.max(...counts);
      return label+' '+(min === max ? min : min+'~'+max)+'일';
    });
    host.querySelector('[data-period-totals]').textContent = summary.join(' · ');
    const cell = (before, after) => {
      const delta = after - before;
      if (!delta) return after+'일';
      return after+'일 <small>'+(delta > 0 ? '+' : '−')+Math.abs(delta)+'</small>';
    };
    host.querySelector('thead').innerHTML = '<tr><th scope="col">수업일수</th>'+
      gradeDays.map(row => '<th scope="col">'+row.grade+'학년</th>').join('')+'</tr>';
    host.querySelector('tbody').innerHTML = periods.map((label, i) =>
      '<tr><th scope="row">'+label+'</th>'+gradeDays.map(row =>
        '<td>'+cell(row.before[i], row.after[i])+'</td>').join('')+'</tr>').join('');
    host.hidden = false;
  }

  function mount(ctx, host, kind, onFinish) {
    const title = titles[kind], firstTerm = kind === 'term1';
    const isBreak = kind === 'summerBreak' || kind === 'winterBreak';
    const boundary = firstTerm ? 'end' : 'start';
    const labels = isBreak ? {start:'첫날', end:'마지막 날'} : {start:'시작일', end:'마지막 날'};
    const limits = ctx.E.bounds(ctx.year);
    const savedFlow = AcademicPeriods.flow(ctx.plan);
    const records = isBreak ? AcademicPeriods.breaks(ctx.plan, kind).filter(event=>!event.yearEndRole) : [];
    let selectedId = records[0]?.id;
    let start = '', end = '', target, originalStart, originalEnd, candidate;
    function reset() {
      const event = records.find(row => row.id === selectedId);
      start = isBreak ? event?.start || '' : savedFlow[kind].start;
      end = isBreak ? event?.end || event?.start || '' : savedFlow[kind].end;
      originalStart = start;
      originalEnd = end;
      target = isBreak ? 'start' : boundary;
    }
    reset();

    function dateField(field) {
      const min = !isBreak && !firstTerm ? offset(limits.start, 1) : limits.start;
      const firstBreak = firstTerm && AcademicPeriods.breaks(ctx.plan, 'summerBreak')[0];
      const max = firstTerm ? offset(firstBreak ? firstBreak.end || firstBreak.start : ctx.plan.secondTerm, firstBreak ? -1 : -2) : limits.end;
      const button = isBreak ? '<button type="button" data-period-pick="'+field+
        '" aria-label="달력에서 '+labels[field]+' 선택">'+labels[field]+'</button>' : '<span>'+labels[field]+'</span>';
      return '<div class="ape-field">'+button+'<input type="date" data-period-field="'+field+'" aria-label="'+title+' '+
        labels[field]+'" min="'+min+'" max="'+max+'"></div>';
    }
    const recordPicker = records.length ? '<label class="ape-record">편집할 기간<select data-period-record>'+
      records.map(event => ctx.option(event.id, event.title+' · '+shortDate(event.start)+'~'+shortDate(event.end || event.start),
        event.id === selectedId)).join('')+ctx.option('', '새 기간 추가', false)+'</select></label>' : '';
    host.innerHTML = '<form class="ape-editor" aria-label="'+title+' 조정" novalidate>'+
      '<div class="ape-head"><h3 tabindex="-1">'+title+' 조정</h3>'+recordPicker+
      (kind==='term2' || kind==='winterBreak' ? '<button type="button" class="link-btn" data-open-year-end>방학 전 종업 또는 방학 뒤 개학 설정</button>' : '')+'</div>'+
      '<div class="ape-controls"><div class="ape-dates">'+(isBreak ? dateField('start')+'<span aria-hidden="true">~</span>'+dateField('end') :
      dateField(boundary))+'<button type="button" class="link-btn" data-align-summer hidden></button></div>'+
      '<div class="ape-actions"><button class="ac-secondary" type="button" data-period-cancel>취소</button>'+
      '<button class="ac-primary" type="submit" data-period-save>적용</button></div></div>'+
      '<p class="ape-related"></p><p class="ape-hint" aria-live="polite"></p><p class="ape-error" role="alert" hidden></p>'+
      '<details class="ape-preview" data-period-preview hidden><summary><strong>수업일수 미리보기</strong>'+
      '<span data-period-totals></span></summary><div class="ape-table-scroll"><table><thead></thead><tbody></tbody></table></div></details></form>';
    const form = host.querySelector('form');
    const inputs = [...form.querySelectorAll('[data-period-field]')];
    const pickButtons = [...form.querySelectorAll('[data-period-pick]')];
    const save = form.querySelector('[data-period-save]');
    const feedback = form.querySelector('.ape-error');
    const previewPanel = form.querySelector('[data-period-preview]');
    const calendar = host.closest('.ac-calendar') || host;
    const align = form.querySelector('[data-align-summer]');
    const nextTerm = savedFlow.summerBreak.end && offset(savedFlow.summerBreak.end, 1);
    const summerEnd = offset(ctx.plan.secondTerm, -1);
    const yearEndLink = form.querySelector('[data-open-year-end]');
    if (yearEndLink) yearEndLink.onclick=() => ctx.openYearEnd({initialMode:'return',target:'winter'});

    function directions(reason = '') {
      for (const button of pickButtons) {
        button.setAttribute('aria-pressed', String(button.dataset.periodPick === target));
      }
      form.querySelector('.ape-hint').textContent = reason+'달력에서 '+title+' '+labels[target]+'을 선택하거나 날짜를 입력하세요.';
    }
    function relatedDates(flow) {
      const summer = flow.summerBreak;
      const parts = [];
      if (kind === 'term1' || kind === 'summerBreak') {
        if (kind === 'summerBreak' && flow.term1.end) parts.push('1학기 마지막 날 '+shortDate(flow.term1.end));
        if (kind === 'term1') parts.push(summer.start ? '여름방학 시작 '+shortDate(summer.start) : '선택한 다음 날부터 여름방학');
        parts.push('2학기 시작 '+shortDate(flow.term2.start));
      } else if (kind === 'term2') {
        if (summer.end) parts.push('여름방학 마지막 날 '+shortDate(summer.end));
        parts.push(flow.term2.end ? '2학기 '+shortDate(flow.term2.start)+'~'+shortDate(flow.term2.end) :
          '2학기 시작 '+shortDate(flow.term2.start));
        if (flow.winterBreak.start) parts.push('겨울방학 시작 '+shortDate(flow.winterBreak.start));
      } else if (flow.term2.end) {
        parts.push('겨울방학 전 2학기 마지막 날 '+shortDate(flow.term2.end));
      }
      return parts.join(' → ');
    }
    function update(reason) {
      directions(reason);
      inputs.forEach(input => {
        const value = input.dataset.periodField === 'start' ? start : end;
        if (input.value !== value) input.value = value;
      });
      const changed = start !== originalStart || end !== originalEnd;
      const isLastSummer = kind === 'summerBreak' && selectedId && originalEnd === savedFlow.summerBreak.end;
      align.hidden = changed || !nextTerm || nextTerm === ctx.plan.secondTerm ||
        !(kind === 'term2' || (isLastSummer && summerEnd >= originalStart));
      if (!align.hidden) align.textContent = kind === 'term2' ? '여름방학 다음 날('+shortDate(nextTerm)+')로 맞추기' :
        '2학기 전날('+shortDate(summerEnd)+')까지 방학으로 맞추기';
      if (selector) selector.disabled = changed;
      const complete = isBreak ? start && end : firstTerm ? end : start;
      let result = {};
      if (complete) result = changed ? AcademicPeriods.propose(ctx.plan, kind, {start, end, id:selectedId}) : {plan:ctx.plan};
      const error = result.error || (result.plan && changed && AcademicYearEnd.validate(result.plan));
      candidate = error ? null : result.plan;
      const related = form.querySelector('.ape-related');
      related.textContent = !error ? relatedDates(candidate && changed ? AcademicPeriods.flow(candidate) : savedFlow) : '';
      related.hidden = !related.textContent;
      feedback.textContent = error || '';
      feedback.hidden = !error;
      if (yearEndLink) yearEndLink.disabled=changed;
      save.disabled = !candidate || !changed;
      if (candidate) preview(ctx, changed ? candidate : ctx.plan, previewPanel);
      else previewPanel.hidden = true;
      AcademicImpact.inDisclosure(ctx,previewPanel,changed ? candidate : null);
    }
    function refresh(reason) {
      update(reason);
      ctx.onPeriodDraftChange();
    }
    align.onclick = () => {
      if (kind === 'term2') start = nextTerm;
      else end = summerEnd;
      refresh();
      (save.disabled ? inputs[0] : save).focus({preventScroll:true});
    };
    function pick(date) {
      if (!date || date < limits.start || date > limits.end) return;
      const pickingEnd = target === 'end';
      let reason = '';
      if (target === 'start') {
        start = date;
        if (isBreak) {
          if (end && end < start) {
            end = '';
            reason = '선택한 시작일이 기존 종료일보다 늦습니다. ';
          }
          target = 'end';
        }
      } else {
        end = date;
        if (isBreak && (!start || start > end)) {
          if (start) reason = '선택한 종료일이 기존 시작일보다 이릅니다. ';
          start = '';
          target = 'start';
        }
      }
      refresh(reason);
      if ((!isBreak || (pickingEnd && start && end)) && form.getBoundingClientRect().bottom <= 0) {
        form.scrollIntoView({block:'start'});
        (save.disabled ? form.querySelector('h3') : save).focus({preventScroll:true});
      }
    }
    function decoration(date) {
      if (!isBreak) return date === (firstTerm ? end : start) ? 'single' : '';
      if (date === start && date === end) return 'single';
      if (date === start) return 'start';
      if (date === end) return 'end';
      return start && end && date > start && date < end ? 'inside' : '';
    }
    function onKey(event) {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      finish(false);
    }
    function destroy() {
      calendar.removeEventListener('keydown', onKey);
    }
    function finish(apply) {
      if (apply) {
        if (!candidate || save.disabled) return;
        ctx.plan.secondTerm = candidate.secondTerm;
        ctx.plan.events = candidate.events;
      }
      if (onFinish(apply)!==false) destroy();
    }
    for (const input of inputs) {
      const field = input.dataset.periodField;
      input.addEventListener('focus', () => {
        target = field;
        directions();
      });
      input.addEventListener('input', () => {
        if (field === 'start') start = input.value;
        else end = input.value;
        if (isBreak && field === 'start' && start && !end) target = 'end';
        if (isBreak && field === 'end' && end && !start) target = 'start';
        refresh();
      });
    }
    for (const button of pickButtons) button.onclick = () => {
      target = button.dataset.periodPick;
      directions();
    };
    const selector = form.querySelector('[data-period-record]');
    if (selector) selector.onchange = () => { selectedId = selector.value || undefined; reset(); refresh(); };
    form.onsubmit = event => { event.preventDefault(); finish(true); };
    form.querySelector('[data-period-cancel]').onclick = () => finish(false);
    calendar.addEventListener('keydown', onKey);
    update();
    form.querySelector('h3').focus({preventScroll:true});
    return {pick, decoration, destroy};
  }

  globalThis.AcademicPeriodEditor = {mount};
})();
