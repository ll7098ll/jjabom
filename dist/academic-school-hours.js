(function(){
  'use strict';

  const days = ['월', '화', '수', '목', '금'];
  const grades = [1, 2, 3, 4, 5, 6];
  const dateAt = (monday, offset) => new Date(Date.parse(monday + 'T00:00:00Z') + offset * 86400000).toISOString().slice(0, 10);

  function range(values) {
    if (!values.length) return '—';
    const low = Math.min(...values), high = Math.max(...values);
    return low === high ? String(low) : low + '–' + high;
  }

  function setDay(settings, week, grade, weekday, hours) {
    const rows = week ? (settings.weeks[week] ||= {}) : settings.base;
    const row = (rows[grade] || Array(5).fill(null)).slice();
    row[weekday] = hours;
    if (row.some(n => n != null)) rows[grade] = row;
    else delete rows[grade];
    if (week && !Object.keys(rows).length) delete settings.weeks[week];
  }

  // An annual input may inherit different values when a timetable changes during the year.
  function inheritedValues(ctx, settings, gradePlan, weekday, week) {
    const baseline = settings.base[gradePlan.grade]?.[weekday];
    if (week && baseline != null) return [baseline];
    const versions = week ? [ctx.E.effectiveVersion(gradePlan, dateAt(week, weekday))] : gradePlan.versions;
    return versions.map(v => v?.week[weekday]?.length ?? 0);
  }

  function selectedHours(settings, week, grade, day) {
    return (week ? settings.weeks[week] : settings.base)?.[grade]?.[day] ?? null;
  }

  function gradeWeekTotals(ctx, settings, gradePlan, week) {
    const {start, end} = ctx.E.bounds(ctx.year);
    const grade = gradePlan.grade;
    function length(v, i) {
      return selectedHours(settings,week,grade,i) ?? (week ? settings.base[grade]?.[i] : null) ?? v?.week[i]?.length ?? 0;
    }
    if (week) {
      return days.reduce((sum, _, i) => {
        const date = dateAt(week, i);
        return date < start || date > end ? sum : sum + length(ctx.E.effectiveVersion(gradePlan, date), i);
      }, 0);
    }
    return range(gradePlan.versions.map(v => days.reduce((sum, _, i) => sum + length(v, i), 0)));
  }

  function open(ctx, date) {
    const gradePlans = new Map(ctx.plan.grades.map(row => [row.grade, row]));
    const bounds = ctx.E.bounds(ctx.year);
    const first = ctx.E.mondayOf(bounds.start);
    const last = ctx.E.mondayOf(bounds.end);
    const weeks = [];
    for (let monday = first; monday <= last; monday = dateAt(monday, 7)) weeks.push(monday);
    function weekLabel(week) {
      const from = week < bounds.start ? bounds.start : week;
      const end = dateAt(week,6);
      const to = end > bounds.end ? bounds.end : end;
      return from.replaceAll('-', '.') + ' ~ ' + to.slice(5).replace('-', '.');
    }
    let mode = date ? 'week' : 'base';
    const initialDate = date || (ctx.month ? ctx.month + '-01' : bounds.start);
    let monday = ctx.E.mondayOf(initialDate);
    if (!weeks.includes(monday)) monday = first;
    const original = ctx.plan.gradeHours || {};
    const draft = JSON.parse(JSON.stringify({base:original.base || {}, weeks:original.weeks || {}}));
    const body = ctx.modal('학년별 주간 수업시간', `<form class="gh-wrap">
      <div class="gh-mode" role="group" aria-label="입력 범위"><button type="button" data-mode="base">학년도 기본</button><button type="button" data-mode="week">특정 주 변경</button></div>
      <label class="gh-picker" hidden><span>적용 주</span><select name="week"></select></label>
      <p class="hint gh-intro"></p><div class="table-scroll"><table class="gh-table"><thead></thead><tbody></tbody></table></div>
      <div class="gh-tools"><p class="hint">주간 기본 합계는 휴업·행사 반영 전의 월~금 교시 합입니다. 실제 운영 시수는 아래 미리보기에서 확인하세요. 빈칸은 기존 편성을 따릅니다. 0교시인 수업일도 수업일수 1일로 계산합니다.</p><button type="button" class="outline-btn" data-reset></button></div>
      <section class="gh-preview"><h3>운영 시수 미리보기</h3><p class="hint gh-period"></p><div class="gh-impact" aria-live="polite"></div>
        <div data-hours-impact aria-live="polite"></div></section>
      <p class="error gh-error" role="alert"></p><div class="button-row">
      <button type="button" class="outline-btn" data-hwpx>한글 파일 받기</button>
      <button type="button" class="outline-btn" data-xlsx>엑셀 파일 받기</button>
      <button type="button" class="outline-btn" data-cancel>취소</button><button type="submit" class="primary-btn">변경사항 저장</button></div>
    </form>`);
    const form = body.querySelector('form'), picker = form.elements.week;
    const find = selector => form.querySelector(selector);
    const currentWeek = () => mode === 'week' ? monday : '';
    const proposed = () => ({...ctx.plan, gradeHours:draft});

    function updateOptions() {
      picker.innerHTML = weeks.map(w => ctx.option(w, weekLabel(w) + (draft.weeks[w] ? ' · 변경 설정' : ''), w === monday)).join('');
    }

    function preview() {
      const selected = currentWeek();
      const dates = selected ? ctx.E.datesBetween(selected < bounds.start ? bounds.start : selected,
        dateAt(selected,6) > bounds.end ? bounds.end : dateAt(selected,6)) : ctx.E.datesBetween(bounds.start,bounds.end);
      const nextPlan = proposed();
      find('.gh-period').textContent = `${selected ? weekLabel(selected) : ctx.year + '학년도 전체'} · 휴업일과 행사를 반영한 학년별 시수`;
      find('.gh-impact').innerHTML = grades.map(g => {
        const {id} = gradePlans.get(g);
        let prev = 0, next = 0;
        for (const iso of dates) {
          const original = ctx.school?.byDate.get(iso)?.get(id) || ctx.E.resolveDay(ctx.plan,id,iso);
          prev += original.lessons.length;
          next += ctx.E.resolveDay(nextPlan,id,iso).lessons.length;
        }
        return `<div><span>${g}학년</span><strong>${prev === next ? '' : prev + ' → '}${next}</strong><small>차시</small></div>`;
      }).join('');
      const impact=find('[data-hours-impact]');
      if (JSON.stringify(draft)===initialHours) impact.replaceChildren();
      else {
        impact.innerHTML='<h4>저장할 전체 변경의 영향</h4><div></div>';
        AcademicImpact.render(ctx,impact.querySelector('div'),nextPlan);
      }
    }

    function render() {
      const week = currentWeek();
      form.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed',String(b.dataset.mode === mode)));
      find('.gh-picker').hidden = !week;
      updateOptions();
      find('.gh-intro').textContent = week
        ? '이 주에 바꿀 요일만 입력하세요. 주는 월요일에 시작하고 다음 주에는 기본 시간으로 돌아갑니다.'
        : '학년마다 월~금을 한 번에 채우고, 교시 수가 다른 요일만 수정할 수 있습니다.';
      find('[data-reset]').textContent = week ? '이 주 변경 해제' : '학년도 기본값 초기화';
      find('thead').innerHTML = '<tr><th scope="col">학년</th><th scope="col" class="gh-fill">월~금 일괄</th>' + days.map((d,i) =>
        `<th scope="col">${d}${week ? `<small>${dateAt(week,i).slice(5).replace('-','/')}</small>` : ''}</th>`).join('') + '<th scope="col">주간 기본 합계<small>휴업 반영 전</small><small>차시</small></th></tr>';
      find('tbody').innerHTML = grades.map(g => {
        const gradePlan = gradePlans.get(g);
        const fields = days.map((name,i) => {
          const iso = week && dateAt(week,i);
          if (week && (iso < bounds.start || iso > bounds.end)) return '<td>—</td>';
          const value = selectedHours(draft,week,g,i);
          const inherited = range(inheritedValues(ctx,draft,gradePlan,i,week));
          return `<td><input type="number" min="0" max="${ctx.E.MAX_PERIODS}" step="1" inputmode="numeric" aria-label="${g}학년 ${name}요일 교시 수" data-grade="${g}" data-day="${i}" value="${value ?? ''}" placeholder="${inherited}"></td>`;
        });
        const options=Array.from({length:ctx.E.MAX_PERIODS+1},(_,n)=>`<option value="${n}">${n}교시</option>`).join('');
        return `<tr><th scope="row">${g}학년</th><td class="gh-fill"><select data-fill-row="${g}" aria-label="${g}학년 월~금 일괄 변경">
          <option value="" selected>선택</option>${options}<option value="inherit">입력 해제</option></select></td>
          ${fields.join('')}<td class="gh-total" data-total="${g}">${gradeWeekTotals(ctx,draft,gradePlan,week)}</td></tr>`;
      }).join('');
      find('.gh-error').textContent = '';
      preview();
    }

    const initialHours=JSON.stringify(draft);
    let timer;
    function redraw() {
      clearTimeout(timer);
      render();
    }
    form.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => {
      if(!form.reportValidity()) return;
      mode = b.dataset.mode;
      redraw();
    });
    picker.onchange = () => {
      if (!form.reportValidity()) {picker.value = monday; return;}
      monday = picker.value;
      redraw();
    };
    find('[data-cancel]').onclick = ctx.close;
    find('[data-reset]').onclick = () => {
      if (currentWeek()) delete draft.weeks[monday];
      else draft.base = {};
      redraw();
    };
    form.addEventListener('change', event => {
      const select=event.target.closest('[data-fill-row]');
      if (!select || select.value==='') return;
      const grade=Number(select.dataset.fillRow), week=currentWeek();
      const value=select.value==='inherit' ? null : Number(select.value);
      for (const field of select.closest('tr').querySelectorAll('input[data-day]')) {
        setDay(draft,week,grade,Number(field.dataset.day),value);
        field.value=value ?? '';
      }
      select.value='';
      find(`[data-total="${grade}"]`).textContent=gradeWeekTotals(ctx,draft,gradePlans.get(grade),week);
      find('.gh-error').textContent='';
      clearTimeout(timer);
      preview();
    });
    form.addEventListener('input', event => {
      const input = event.target;
      if (!input.matches('[data-grade]') || !input.validity.valid) return;
      const grade = Number(input.dataset.grade);
      setDay(draft,currentWeek(),grade,Number(input.dataset.day),input.value === '' ? null : input.valueAsNumber);
      find(`[data-total="${grade}"]`).textContent = gradeWeekTotals(ctx,draft,gradePlans.get(grade),currentWeek());
      find('.gh-error').textContent = '';
      clearTimeout(timer);
      timer = setTimeout(preview,120);
    });
    function checkedPlan() {
      if(!form.reportValidity()) return;
      clearTimeout(timer);
      const conflict = ctx.E.validateHoursChange(ctx.plan,draft);
      if (conflict) {
        find('.gh-error').textContent = conflict;
        preview();
        return;
      }
      return proposed();
    }
    function download(format) {
      const plan=checkedPlan();
      if(!plan) return;
      const week=currentWeek();
      const label=format==='xlsx' ? '엑셀' : '한글';
      try {
        const tables=AcademicExportTables.weekly({...ctx,plan,school:AcademicSchoolReport.summary(plan)},week);
        AcademicExports.downloadTables(ctx.year+'학년도 학년별 주간 시수'+(week?' '+week:''),
          AcademicExports.withPlanStatus(tables,plan),format);
        ctx.notify('현재 입력한 주간 시수를 '+label+' 파일로 내보냈습니다.');
      } catch {find('.gh-error').textContent='주간 시수 '+label+' 파일을 만들지 못했습니다.';}
    }
    find('[data-hwpx]').onclick=()=>download('hwpx');
    find('[data-xlsx]').onclick=()=>download('xlsx');
    form.onsubmit = event => {
      event.preventDefault();
      if(!checkedPlan()) return;
      const previous = ctx.plan.gradeHours;
      ctx.plan.gradeHours = draft;
      if (!ctx.onChange({onSaveFailure(){ctx.plan.gradeHours=previous;}})) {
        find('.gh-error').textContent='주간 수업시간을 저장하지 못했습니다. 입력한 값은 이 창에 남아 있습니다.';
        return;
      }
      ctx.close();
      ctx.notify('학년별 주간 수업시간을 저장했습니다.');
    };
    form.closest('dialog')?.addEventListener('close',() => clearTimeout(timer),{once:true});
    render();
  }
  globalThis.AcademicSchoolHours = {open};
})();
