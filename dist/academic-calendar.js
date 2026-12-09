/* Academic calendar and event editor. All counts come from AcademicEngine. */
(() => {
  'use strict';

  const weekdays = ['일', '월', '화', '수', '목', '금', '토'];
  const kinds = {
    note: '안내 일정', closed: '휴업·방학', open: '수업일 지정',
    length: '단축·연장 수업', replace: '행사·수업 대체', weekday: '요일 시간표 교체'
  };
  const icons = {
    edit: '<path d="m15 5 4 4M4 20l4.5-1 12-12a2.8 2.8 0 0 0-4-4l-12 12z"/>',
    left: '<path d="m14 6-6 6 6 6"/>', right: '<path d="m10 6 6 6-6 6"/>',
    add: '<path d="M12 5v14M5 12h14"/>', close: '<path d="m6 6 12 12M18 6 6 18"/>',
    day: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18"/>',
    year: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>'
  };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[ch]);
  const icon = name => `<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
  const pad = number => String(number).padStart(2, '0');
  const dateParts = date => date.split('-').map(Number);
  const dateLabel = date => { const [, m, d] = dateParts(date); return `${m}월 ${d}일`; };
  const dayIndex = date => { const [y, m, d] = dateParts(date); return new Date(y, m - 1, d).getDay(); };
  const localIso = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const monthLabel = month => `${month.slice(0, 4)}년 ${Number(month.slice(5))}월`;
  const signed = value => value > 0 ? `+${value}` : String(value);
  const option = (value, title, selection) => `<option value="${esc(value)}"${String(value) === String(selection) ? ' selected' : ''}>${esc(title)}</option>`;
  const categories = {
    general: { name: '일반 일정', type: 'note' },
    discretionary: { name: '학교장 재량휴업일', type: 'closed' },
    temporaryClosure: { name: '임시휴업일', type: 'closed' },
    dailyHours: { name: '시수 감축·증배', type: 'length' },
    summerBreak: { name: '여름방학', type: 'closed' },
    winterBreak: { name: '겨울방학', type: 'closed' },
    yearEndBreak: { name: '학년말방학', type: 'closed' },
    reopening: { name: '개학일', type: 'note' },
    openingCeremony: { name: '시업식', type: 'note' },
    entrance: { name: '입학식', type: 'note' },
    vacationCeremony: { name: '방학식', type: 'note' },
    closingCeremony: { name: '종업식', type: 'note' },
    graduation: { name: '졸업식', type: 'note' }
  };
  const periodNames = {term1:'1학기', summerBreak:'여름방학', term2:'2학기', winterBreak:'겨울방학', yearEnd:'개학 → 종업식'};
  let selected = '', mode = 'year', eventScope = 'all';

  function monthDates(month) {
    const [y, m] = dateParts(month);
    const length = new Date(y, m, 0).getDate();
    return Array.from({ length }, (_, i) => `${month}-${pad(i + 1)}`);
  }

  function schoolMonths(year) {
    return Array.from({ length: 12 }, (_, i) => localIso(new Date(year, i + 2, 1)).slice(0, 7));
  }

  function targetGrades(event) {
    if (event.scope === 'grade') return [Number(event.target)];
    if (event.scope === 'grades') return event.target.map(Number);
    return [];
  }

  function scopeLabel(event) {
    if (event.scope === 'class') return event.className || event.target;
    return event.scope === 'school' ? '전체 학년' : targetGrades(event).join('·') + '학년';
  }

  function teacherName(ctx, id) {
    return (ctx.plan.teachers || []).find(t => t.id === id)?.name || id;
  }

  function kindLabel(kind) { return kinds[kind] || '일정'; }

  function rangeLabel(numbers) {
    if (!numbers.length) return '0';
    const min=Math.min(...numbers), max=Math.max(...numbers);
    return min===max ? String(min) : `${min}~${max}`;
  }

  function calendarDays(ctx, flow) {
    const grades = [...ctx.plan.grades].sort((a, b) => a.grade - b.grade);
    const summaries = grades.map(row => ctx.school.byGradeId.get(row.id));
    const breaksByKind = {
      summerBreak: AcademicPeriods.breaks(ctx.plan,'summerBreak'),
      winterBreak: AcademicPeriods.breaks(ctx.plan,'winterBreak')
    };
    const seasons = new Map(Object.entries(breaksByKind).flatMap(([kind,items])=>items.map(event=>[event.id,kind])));
    if (flow.yearEnd.mode === 'finish') {
      for (const event of ctx.plan.events.filter(e => ['earlyBreak','finalBreak'].includes(e.yearEndRole))) {
        seasons.set(event.id, 'winterBreak');
      }
    }
    const firstDay = flow.term1.start;
    const days=new Map();
    for (const [i, ref] of (summaries[0]?.days||[]).entries()) {
      const entries=grades.map((row, index)=>({grade:row.grade, day:summaries[index].days[i]}));
      const events=new Map();
      for(const {day} of entries) for(const event of day.events) events.set(event.id,event);
      for(const event of ctx.school.classEventsByDate?.get(ref.date) || []) events.set(event.id,event);
      const open = entries.some(entry => entry.day.open);
      const season = !open && [...events.keys()].map(id=>seasons.get(id)).find(Boolean);
      const reopened = open && flow.yearEnd.mode === 'return' && ref.date >= flow.yearEnd.reopening;
      const termStart = ref.date===firstDay || ref.date===flow.term2.start;
      days.set(ref.date,{date:ref.date, term:ref.term, termStart, season, reopened, entries, open,
        partial:open && entries.some(entry => !entry.day.open), events:[...events.values()]});
    }
    return {days, summaries};
  }

  function periodShortcuts(flow, editing) {
    const {yearEnd} = flow;
    const finish = yearEnd.mode === 'finish';
    const order = ['term1', 'summerBreak', 'term2', ...(finish ? ['yearEnd', 'winterBreak'] : ['winterBreak', 'yearEnd'])];
    const stages = order.map(kind => {
      const interval = flow[kind];
      let name = periodNames[kind], label, detail;
      if (kind === 'yearEnd') {
        name = finish ? '종업·졸업식' : periodNames.yearEnd;
        if (yearEnd.mode === 'unset') {
          label = '선택 · 방학 뒤 등교';
          detail = '겨울방학 뒤 개학일과 종업·졸업일 설정';
        } else {
          const ceremonies = `1~5학년 종업 ${dateLabel(yearEnd.closing)} · 6학년 졸업 ${dateLabel(yearEnd.graduation)}`;
          const [first, last] = [yearEnd.closing, yearEnd.graduation].sort();
          label = finish ? shortRange({start:first,end:last}) :
            shortRange({start:yearEnd.reopening})+' → '+shortRange({start:yearEnd.closing});
          detail = (finish ? '겨울방학 전 ' : dateLabel(yearEnd.reopening)+' 개학 · ')+ceremonies;
        }
      } else {
        label = interval.count > 1 ? interval.count+'개 기간' :
          interval.end && interval.start ? shortRange(interval) : interval.start ? shortRange(interval)+' 시작' :
          interval.end ? shortRange({start:interval.end})+' 종료' : '기간 지정';
        detail = kind === 'term1' || kind === 'term2' ? '학기 시작일·종료일 설정' :
          kind === 'winterBreak' && finish ? '종업·졸업 후 학년도 말까지 방학' : '방학 기간 조정';
      }
      return `<li><button type="button" class="ac-period-link" data-period-kind="${kind}" aria-label="${esc(name+' · '+label+' · '+detail)}" aria-expanded="${editing===kind}" aria-controls="period-editor" title="${esc(detail)}"${editing?' disabled':''}><strong>${esc(name)}</strong><span>${esc(label)}</span></button></li>`;
    });
    return '<ol class="ac-period-links" aria-label="연간 학사일정 순서">'+stages.join('')+'</ol>';
  }

  function periodClass(day) {
    return (day?.season ? ' ac-season-'+day.season : '')+(day?.reopened ? ' ac-reopened' : '')+(day?.termStart ? ' ac-term-start' : '');
  }

  function eventLabel(event) {
    return event.scope==='school' ? event.title : `${event.title} · ${scopeLabel(event)}`;
  }

  function eventsThisMonth(month, indexed) {
    const events=new Map();
    for(const date of monthDates(month)) for(const event of indexed.get(date)?.events || []) events.set(event.id,event);
    return [...events.values()].sort((a,b)=>a.start.localeCompare(b.start) || a.title.localeCompare(b.title,'ko'));
  }

  function shortRange(event) {
    const format=d=>dateParts(d).slice(1).join('/');
    return !event.end || event.start===event.end ? format(event.start) : `${format(event.start)}–${format(event.end)}`;
  }

  function dayState(day) {
    return day?.partial ? '일부 학년 수업' : day?.open ? '수업일' : '휴업일';
  }

  function dayTile(date,day,today) {
    const events=day?.events || [], dow=dayIndex(date);
    const selectedClass=date===selected ? ' is-selected' : '';
    const offClass=day?.partial ? ' is-partial' : !day?.open ? ' is-off' : '';
    const weekendClass=dow===0 ? ' is-sunday' : dow===6 ? ' is-saturday' : '';
    const labels=events.map(event=>eventLabel(event));
    const tags=events.slice(0,2).map((event,i)=>`<span class="ac-event-chip ac-kind-${esc(event.type)}" title="${esc(labels[i])}">${esc(labels[i])}</span>`).join('');
    const accessible=[date,weekdays[dow]+'요일',dayState(day),day?.termStart?day.term+'학기 시작':'',...labels].filter(Boolean).join(' ');
    return `<button type="button" class="ac-day${selectedClass}${offClass}${weekendClass}${periodClass(day)}" data-date="${date}" aria-pressed="${date===selected}" aria-label="${esc(accessible)}">
      <span class="ac-day-top"><span class="ac-day-number${date===today?' is-today':''}">${Number(date.slice(8))}</span>${events.length>2?`<small>+${events.length-2}</small>`:''}</span>
      <span class="ac-chips">${tags}</span></button>`;
  }

  function monthGrid(month,indexed) {
    const dates=monthDates(month), offset=dayIndex(dates[0]);
    const pads=n=>'<span class="ac-padding" aria-hidden="true"></span>'.repeat(n);
    const today=localIso(new Date());
    return `<div class="ac-week-head" aria-hidden="true">${weekdays.map(w=>`<span>${w}</span>`).join('')}</div>
      <div class="ac-month-grid" aria-label="${monthLabel(month)} 달력">${pads(offset)}${dates.map(d=>dayTile(d,indexed.get(d),today)).join('')}${pads((7-(offset+dates.length)%7)%7)}</div>`;
  }

  function yearGrid(months,indexed,summaries) {
    const today=localIso(new Date());
    return `<div class="ac-year-grid">${months.map(month=>{
      const dates=monthDates(month),offset=dayIndex(dates[0]);
      const total=rangeLabel(summaries.map(s=>s.months[month].schoolDays));
      const events=eventsThisMonth(month,indexed);
      // A multi-day vacation and a substitute holiday each appear once in the month's list.
      const priority=e=>e.id.startsWith('holiday-') ? 2 : e.scope==='school' ? 0 : 1;
      const ordered=[...events].sort((a,b)=>priority(a)-priority(b)||a.start.localeCompare(b.start));
      const names=ordered.slice(0,2).map(event=>`<button type="button" class="ac-mini-event" data-edit="${esc(event.id)}" title="${esc(shortRange(event)+' '+eventLabel(event))}"><span class="ac-agenda-dot ac-kind-${esc(event.type)}"></span><span>${esc(shortRange(event))} ${esc(eventLabel(event))}</span></button>`).join('');
      const more=events.length>2 ? `<button type="button" class="ac-month-more" data-agenda="${month}">외 ${events.length-2}건</button>` : '';
      return `<article class="ac-mini"><h3><button class="ac-mini-head" type="button" data-month="${month}" aria-label="${monthLabel(month)}, 월간 보기"><strong>${Number(month.slice(5))}월</strong><span>수업 ${total}일</span></button></h3>
        <div class="ac-mini-grid" aria-label="${monthLabel(month)} 날짜">${weekdays.map(w=>`<b aria-hidden="true">${w}</b>`).join('')}${'<i aria-hidden="true"></i>'.repeat(offset)}${dates.map(d=>{
          const day=indexed.get(d),events=day?.events||[];
          const style=day?.partial?'partial':day?.open?'open':'off';
          const type=events.find(e=>!e.id.startsWith('holiday-'))?.type||events[0]?.type;
          const label=[dateLabel(d),dayState(day),day?.termStart?day.term+'학기 시작':'',...events.map(e=>eventLabel(e))].filter(Boolean).join(' ');
          return `<button type="button" class="${style}${periodClass(day)}${type?' has-event ac-kind-'+esc(type):''}${d===today?' ac-mini-today':''}" tabindex="${d===dates[0]?0:-1}" data-date="${d}" aria-label="${esc(label)}" title="${esc(label)}">${Number(d.slice(8))}</button>`;
        }).join('')}</div><div class="ac-mini-events">${names}${more}</div></article>`;
    }).join('')}</div>`;
  }

  function gradeDayList(day) {
    return `<section><h4>학년별 수업</h4><ul class="ac-grade-lessons">${day.entries.map(({grade, day: resolved}) =>
      `<li><strong>${grade}학년</strong><span>${resolved.open ? resolved.lessons.length + '교시' : '휴업'}</span></li>`
    ).join('')}</ul></section>`;
  }

  function classDayDetails(ctx,day) {
    const classes = ctx.plan.schoolClasses || [];
    if (!classes.length) return '';
    const projection = ctx.getProjector();
    const rows = [];
    for (const cls of classes) {
      const current = projection.resolveDay(cls,day.date);
      const changes = current.impacts.map(change => change.period+'교시 · '+
        (change.lesson.subjectName || change.lesson.title || '전담 수업')+' · '+change.reason);
      const events = day.events.filter(event=>event.scope==='class' && event.target===cls.id);
      if (!events.length && !changes.length) continue;
      const status = current.open ? current.lessons.length+'교시 운영' : '휴업';
      const difference=events.length ? AcademicClassReport.dayDifference(AcademicClassReport.withoutClassEvents(ctx,cls.id).resolveDay(cls,day.date),current) : '';
      rows.push('<li><button type="button" class="link-btn" data-class-result="'+esc(cls.id)+'" aria-label="'+esc(cls.name)+' 통합 시수 보기">'+esc(cls.name)+'</button> · '+status+
        [...events.map(e=>e.title),difference,...changes].filter(Boolean).map(label=>'<br>'+esc(label)).join('')+'</li>');
    }
    return rows.length ? '<section><h4>학급별 변경</h4><ul>'+rows.join('')+'</ul></section>' : '';
  }

  function inspector(ctx,day) {
    if(!day)return '';
    const title=`${dateLabel(day.date)} ${weekdays[dayIndex(day.date)]}요일`;
    const list=day.events.map(event=>`<button type="button" class="ac-agenda-item" data-edit="${esc(event.id)}"><span class="ac-agenda-dot ac-kind-${esc(event.type)}"></span><span><strong>${esc(event.title)}</strong><small>${esc(scopeLabel(event))} · ${kindLabel(event.type)}</small></span>${icon('right')}</button>`).join('');
    const conflicts=[...new Set(day.entries.flatMap(({day})=>day.conflicts||[]))];
    return `<aside class="ac-inspect" aria-label="선택한 날짜 상세"><header><span class="ac-inspect-month">${ctx.year}학년도 · ${day.term}학기</span><h3>${title}</h3><span class="ac-state ${day.open?'open':'off'}">${dayState(day)}</span></header>
      ${conflicts.length?`<p class="ac-warning">${conflicts.map(esc).join('<br>')}</p>`:''}<section><h4>학사일정 <span>${day.events.length}</span></h4>${list||'<p class="ac-empty">등록한 일정이 없습니다.</p>'}
      <div class="ac-day-actions"><button class="ac-add-link" type="button" data-preset="discretionary">${icon('add')} 학교장 재량휴업일</button>
      <button class="ac-add-link" type="button" data-preset="dailyHours">${icon('add')} 시수 감축·증배</button>
      <button class="ac-add-link" type="button" data-adjustment-period>${icon('add')} 조정기·단축기</button>
      <button class="ac-add-link" type="button" data-add>${icon('add')} 이 날짜에 일정 추가</button></div></section>${gradeDayList(day)}${classDayDetails(ctx,day)}</aside>`;
  }

  function monthEvents(month,indexed) {
    const events=eventsThisMonth(month,indexed);
    return `<details class="ac-month-list" open><summary>이달의 일정 <span>${events.length}건</span></summary><div>${events.map(e=>`<button class="ac-list-item" type="button" data-edit="${esc(e.id)}"><span>${esc(shortRange(e))}</span><i class="ac-agenda-dot ac-kind-${esc(e.type)}"></i><strong>${esc(e.title)}</strong><small>${esc(scopeLabel(e))}</small></button>`).join('')||'<p class="ac-empty">등록한 일정이 없습니다.</p>'}</div></details>`;
  }

  function render(ctx,editKind,previousMode=mode,options={}) {
    if(editKind) mode='year';
    const months=schoolMonths(Number(ctx.year)), month=months.includes(ctx.month)?ctx.month:months[0];
    const today=localIso(new Date());
    if(!selected.startsWith(month+'-'))selected=today.startsWith(month+'-')?today:month+'-01';
    const flow=AcademicPeriods.flow(ctx.plan);
    const editingRanges=editKind==='ranges';
    const {days:indexed,summaries}=calendarDays(ctx,flow);
    const displayScope=editKind ? 'all' : eventScope;
    const calendarDates=displayScope==='all' ? indexed : new Map([...indexed].map(([date,day])=>[date,{...day,
      events:day.events.filter(event=>(event.scope==='grades'?'grade':event.scope)===displayScope)}]));
    const linkedWinter=editKind==='winterBreak' && flow.yearEnd.mode!=='unset';
    const yearEndEditor=editKind==='yearEnd' || linkedWinter;
    const ix=months.indexOf(month),monthTotal=rangeLabel(summaries.map(s=>s.months[month].schoolDays));
    ctx.host.innerHTML=`<section class="ac-calendar" aria-label="전체 학년 학사일정">
      <div class="ac-cal-top"><div class="ac-toolbar-title"><span class="ac-cal-icon">${icon('day')}</span><h2>${mode==='year'?'연간 달력':'월간 달력'}</h2></div>
      ${periodShortcuts(flow,editingRanges ? (options.stage || 'ranges') : editKind)}
      <div class="ac-actions"><div class="ac-mode" aria-label="보기 방식"><button type="button" data-mode="year" aria-pressed="${mode==='year'}">${icon('year')}연간</button><button type="button" data-mode="month" aria-pressed="${mode==='month'}">${icon('day')}월간</button></div><button type="button" class="ac-primary" data-add>${icon('add')} 일정 추가</button></div></div>
      <div id="period-editor"${editKind?'':' hidden'}></div>
      ${editKind?'':'<label class="ac-scope-filter">달력에 표시할 일정 <select data-event-scope>'+[['all','모든 범위'],['school','학교 전체 일정'],['grade','학년 지정 일정'],['class','학급 지정 일정']].map(([key,label])=>option(key,label,eventScope)).join('')+'</select></label>'}
      ${mode==='year'?yearGrid(months,calendarDates,summaries):
        `<div class="ac-calendar-layout"><div class="ac-month"><div class="ac-month-title"><div class="ac-month-navigation"><button type="button" class="ac-icon-btn" data-step="-1" aria-label="이전 달"${ix===0?' disabled':''}>${icon('left')}</button><h3>${monthLabel(month)}</h3><button type="button" class="ac-icon-btn" data-step="1" aria-label="다음 달"${ix===11?' disabled':''}>${icon('right')}</button></div><span>수업일 <strong>${monthTotal}일</strong></span></div>${monthGrid(month,calendarDates)}${monthEvents(month,calendarDates)}</div>${inspector(ctx,indexed.get(selected))}</div>`}</section>`;
    const calendar=ctx.host.querySelector('.ac-calendar');
    const filter=calendar.querySelector('[data-event-scope]');
    if(filter)filter.onchange=()=>{eventScope=filter.value;render(ctx);ctx.host.querySelector('[data-event-scope]').focus({preventScroll:true});};
    let editor;
    if(editKind) {
      calendar.classList.add('ac-editing-period');
      calendar.querySelectorAll('.ac-actions button,.ac-mini-head,.ac-mini-event,.ac-month-more').forEach(button=>{button.disabled=true;});
      const dateButtons=calendar.querySelectorAll('.ac-mini-grid [data-date]');
      function paintDraft() {
        if(!editor) return;
        for(const button of dateButtons) {
          const mark=editor.decoration(button.dataset.date);
          if(mark) button.dataset.periodDraft=mark;
          else delete button.dataset.periodDraft;
          button.setAttribute('aria-pressed',String(Boolean(mark)));
        }
      }
      const host=calendar.querySelector('#period-editor');
      const editorCtx={...ctx,onPeriodDraftChange:paintDraft,openYearEnd(settings){
        editor.destroy();
        render(ctx,'yearEnd',previousMode,settings);
      }};
      function finish(applied) {
        mode=previousMode;
        if(applied) {ctx.onChange(); ctx.notify(editingRanges?'연간 시작일과 종료일을 반영했습니다.':yearEndEditor?'학년말 일정을 반영했습니다.':periodNames[editKind]+' 날짜를 반영했습니다.');}
        else render(ctx);
        const focusSelector=editingRanges && !options.fromCard ? '#annual-ranges' :
          `.ac-period-link[data-period-kind="${editingRanges ? options.stage : editKind}"]`;
        document.querySelector(focusSelector)?.focus({preventScroll:true});
      }
      if (editingRanges) editor=AcademicYearRangesEditor.mount(editorCtx,host,finish,options);
      else if (yearEndEditor) editor=AcademicYearEndEditor.mount(editorCtx,host,finish,{
        initialMode:'return',target:linkedWinter?'winter':'reopening',...options
      });
      else editor=AcademicPeriodEditor.mount(editorCtx,host,editKind,finish);
      paintDraft();
    }
    ctx.updatePageTitle();
    calendar.addEventListener('click',e=>{
      const button=e.target.closest('button');
      if(!button)return;
      if(editor) {if(button.dataset.date) editor.pick(button.dataset.date); return;}
      if(button.dataset.periodKind) {
        const stage=button.dataset.periodKind;
        if(ctx.plan.yearRanges || stage==='term1' || stage==='term2') render(ctx,'ranges',mode,{stage,fromCard:true});
        else render(ctx,stage);
      }
      else if(button.dataset.classResult)ctx.openClass(button.dataset.classResult);
      else if(button.dataset.mode) {mode=button.dataset.mode;render(ctx);ctx.host.querySelector('[data-mode="'+mode+'"]')?.focus({preventScroll:true});}
      else if(button.dataset.step)ctx.setMonth(months[ix+Number(button.dataset.step)]);
      else if(button.dataset.month||button.dataset.agenda) {
        mode='month';ctx.setMonth(button.dataset.month||button.dataset.agenda);
        if(button.dataset.agenda)document.querySelector('.ac-calendar .ac-month-list summary')?.focus();
      } else if(button.dataset.date) {
        selected=button.dataset.date;
        const wasYear=mode==='year';
        mode='month';
        if(wasYear)ctx.setMonth(selected.slice(0,7));else render(ctx);
        document.querySelector(`.ac-calendar [data-date="${selected}"]`)?.focus({preventScroll:true});
      } else if(button.hasAttribute('data-adjustment-period'))AcademicAdjustmentEditor.open(ctx,{date:selected});
      else if(button.hasAttribute('data-add'))openEditor(ctx,indexed);
      else if(button.dataset.preset)openEditor(ctx,indexed,null,button.dataset.preset);
      else if(button.dataset.edit) {
        const event=ctx.plan.events.find(ev=>ev.id===button.dataset.edit);
        const season=event && AcademicPeriods.breakKind(event);
        const splitSeason=season && AcademicPeriods.breaks(ctx.plan,season).length>1;
        if(event?.category==='adjustmentPeriod') AcademicAdjustmentEditor.open(ctx,{event});
        else if(event && ctx.plan.yearRanges && !splitSeason && (event.yearRangeRole || event.yearEndRole || season)) {
          const stage=rangeStage(event);
          render(ctx,'ranges',mode,{stage,fromCard:true});
        } else if(event?.yearEndRole) render(ctx,'yearEnd',mode,{target:event.yearEndRole==='winter'?'winter':'reopening'});
        else if(event) openEditor(ctx,indexed,event);
      }
    });
    calendar.addEventListener('keydown',e=>{
      const date=e.target.dataset.date, delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[e.key];
      if(!date || !delta)return;
      const [year,monthNumber,d]=dateParts(date);
      const target=calendar.querySelector(`[data-date="${localIso(new Date(year,monthNumber-1,d+delta))}"]`);
      if(target){e.preventDefault();target.focus();}
    });
  }

  function applicableSubjects(ctx, event) {
    const cls = (ctx.plan.schoolClasses || []).find(row => row.id === event.target);
    const grades = event.scope === 'class' ? (cls ? [cls.grade] : []) :
      event.scope === 'school' ? ctx.plan.grades.map(row => row.grade) : targetGrades(event);
    const lists = grades.map(g => ctx.subjectsForGrade(g));
    return (lists[0] || []).filter(item => lists.every(list => list.some(s => s.id === item.id)));
  }

  function proposeEvent(plan, original, draft) {
    const oldKind = original && AcademicPeriods.breakKind(original);
    const kind = draft && AcademicPeriods.breakKind(draft);
    if (plan.yearRanges && (oldKind || kind)) {
      const overlap=kind && AcademicPeriods.breakOverlap(plan,original,draft.start,draft.end);
      if(overlap) return {error:overlap};
      const events=plan.events.filter(event=>event!==original);
      if(draft) events.push(kind && oldKind===kind ? {...original,...draft} : draft);
      const next={...plan,events}, ranges={...plan.yearRanges};
      for(const season of new Set([oldKind,kind].filter(Boolean))) {
        const intervals=AcademicPeriods.breaks(next,season);
        const field=season==='summerBreak'?'summer':'winter';
        ranges[field+'Start']=intervals[0]?.start || '';
        ranges[field+'End']=intervals.map(event=>event.end || event.start).sort().at(-1) || '';
      }
      return AcademicYearRanges.propose(next,ranges);
    }
    if (kind && kind === oldKind) {
      return AcademicPeriods.propose(plan, kind, {...draft, id:original.id});
    }
    let next = original ? {...plan, events:plan.events.filter(event => event.id !== original.id)} : plan;
    if (oldKind === 'summerBreak') {
      const before = AcademicPeriods.flow(plan).summerBreak.end;
      const after = AcademicPeriods.flow(next).summerBreak.end;
      if (after && before !== after) {
        const shifted = AcademicPeriods.propose(next, 'term2', {start:AcademicPeriods.offset(after, 1)});
        if (shifted.error) return shifted;
        next = shifted.plan;
      }
    }
    if (kind) {
      return AcademicPeriods.propose(next, kind, {start:draft.start, end:draft.end, title:draft.title, createId:draft.id});
    }
    return {plan:draft ? {...next, events:[...next.events, draft]} : next};
  }

  function impactRows(ctx, indexed, original, draft, next) {
    const plan = ctx.plan;
    const affected = [original, draft].filter(Boolean);
    const adjustsRange = plan.yearRanges && affected.some(event => AcademicPeriods.breakKind(event));
    const dates = [...indexed.keys()].filter(date => adjustsRange || affected.some(e => e.start <= date && date <= (e.end || e.start)));
    const classSpecific = affected.some(event => event.scope === 'class');
    const projected = (ctx.timetableForTerm(1) || ctx.timetableForTerm(2)) && (plan.schoolClasses || []).length;
    const rows = projected || classSpecific ? ctx.E.validationRows(plan) : plan.grades;
    const forecasts = projected || classSpecific ? [ctx.getProjector(plan), ctx.getProjector(next)] : null;
    const classIds = new Set((plan.schoolClasses || []).map(cls => cls.id));
    return rows.filter(cls => affected.some(event => ctx.E.appliesTo(event, cls))).map(cls => {
      const diffs = new Map(), teachers = new Map();
      const names = new Map(ctx.subjectsForGrade(cls.grade).map(s => [s.id, s.name]));
      const examples = [];
      let schoolDays = 0, revisedPeriods = 0, beforeHours = 0, afterHours = 0;
      function describe(lesson) {
        if (!lesson) return '수업 없음';
        const subject = names.get(lesson.subjectId) || lesson.subjectId || '미배정';
        return lesson.teacherId ? subject + ' (' + teacherName(ctx, lesson.teacherId) + ')' : subject;
      }
      function add(day, direction) {
        if (day.open) schoolDays += direction;
        for (const lesson of day.lessons) {
          const key = lesson.subjectId || '';
          diffs.set(key, (diffs.get(key) || 0) + direction);
          if (lesson.teacherId) teachers.set(lesson.teacherId, (teachers.get(lesson.teacherId) || 0) + direction);
        }
      }
      for (const date of dates) {
        const linked = forecasts && classIds.has(cls.id);
        const before = linked ? forecasts[0].resolveDay(cls, date) : ctx.E.resolveDay(plan, cls.id, date);
        const after = linked ? forecasts[1].resolveDay(cls, date) : ctx.E.resolveDay(next, cls.id, date);
        beforeHours += before.lessons.length;
        afterHours += after.lessons.length;
        add(before, -1); add(after, 1);
        for (let i = 0; i < Math.max(before.lessons.length, after.lessons.length); i++) {
          const old = before.lessons[i], current = after.lessons[i];
          if (old && current && old.subjectId === current.subjectId && old.teacherId === current.teacherId) continue;
          revisedPeriods++;
          if (examples.length < 8) examples.push(`${dateLabel(date)} ${i + 1}교시 · ${describe(old)} → ${describe(current)}`);
        }
      }
      const changed = [];
      if (schoolDays) changed.push(`수업일 ${signed(schoolDays)}일`);
      for (const [id, count] of diffs) {
        if (count) changed.push(`${id ? (names.get(id) || id) : '미배정'} ${signed(count)}차시`);
      }
      for (const [id, count] of teachers) {
        if (count) changed.push(`${teacherName(ctx, id)} 담당 ${signed(count)}차시`);
      }
      return { cls, changed, revisedPeriods, examples, beforeHours, afterHours };
    }).filter(row => classSpecific || !classIds.has(row.cls.id) || row.changed.length || row.revisedPeriods);
  }

  function openEditor(ctx, indexed, original, preset = 'general') {
    const { start: min, end: max } = ctx.E.bounds(ctx.year);
    const draftId = original?.id || (globalThis.crypto?.randomUUID?.() ?? ('event-' + Date.now() + '-' + Math.random().toString(36).slice(2, 9)));
    const startDate = original?.start || selected;
    const titleId = 'ac-event-dialog-title';
    const dialog = document.createElement('dialog');
    dialog.className = 'ac-dialog';
    dialog.setAttribute('aria-labelledby', titleId);
    const trigger = document.activeElement;
    let perPeriod = !!original?.assignments;
    let assignments = { ...(original?.assignments || {}) };
    const initialScope = original?.scope === 'class' ? 'class' : original && original.scope !== 'school' ? 'grades' : 'school';
    const selectedGrades = original ? targetGrades(original) : [];
    const priorCategory = original?.category && Object.hasOwn(categories, original.category) ? original.category : preset;
    const initialType = original?.type || categories[priorCategory].type;
    const lengthMode = original?.delta < 0 ? 'reduce' : original?.delta > 0 ? 'increase' : !original && priorCategory === 'dailyHours' ? 'reduce' : 'fixed';
    let suggestedTitle = categories[priorCategory].name;
    let deleting = false, candidate;
    let timer;
    const fields = {
      period: Array.from({ length: ctx.E.MAX_PERIODS }, (_, i) => i + 1),
      scope: [['school', '전체 학년'], ['grades', '학년 선택']]
    };
    if (ctx.plan.schoolClasses?.length) fields.scope.push(['class','학급 선택']);
    const until = original?.end || startDate;
    dialog.innerHTML = `<form class="ac-form">
      <header class="ac-dialog-head"><div><span class="ac-cal-icon">${icon('day')}</span><h2 id="${titleId}">${original ? '학사일정 수정' : preset === 'general' ? '학사일정 추가' : categories[preset].name}</h2></div><button type="button" class="ac-icon-btn" data-close aria-label="닫기">${icon('close')}</button></header>
      <div class="ac-form-body">
      <label class="ac-field">일정 구분<select name="category">${Object.entries(categories).map(([id, category]) => option(id, category.name, priorCategory)).join('')}</select></label>
      <label class="ac-field">일정 이름<input type="text" name="title" required maxlength="100" placeholder="예: 현장체험학습" value="${esc(original?.title || (preset !== 'general' ? suggestedTitle : ''))}"></label>
      <div class="ac-two"><label class="ac-field">시작일<input type="date" name="start" required min="${min}" max="${max}" value="${startDate}"></label>
      <label class="ac-field">종료일<input type="date" name="end" required min="${startDate}" max="${max}" value="${until}"></label></div>
      <label class="ac-field">적용 범위<select name="scope">${fields.scope.map(([k,v]) => option(k,v,initialScope)).join('')}</select></label>
      <fieldset class="ac-grade-targets" data-target-field hidden><legend>대상 학년</legend><div>${ctx.plan.grades.map(({grade}) =>
        `<label><input type="checkbox" name="target" value="${grade}"${selectedGrades.includes(Number(grade)) ? ' checked' : ''}> ${grade}학년</label>`
      ).join('')}</div></fieldset>
      <label class="ac-field" data-class-field hidden>대상 학급<select name="classTarget">${(ctx.plan.schoolClasses || []).map(cls => option(cls.id,cls.name,original?.target)).join('')}</select></label>
      <label class="ac-field">수업 반영 방식<select name="type">${Object.entries(kinds).map(([k,v]) => option(k,v,initialType)).join('')}</select></label>
      <p class="ac-type-hint"></p>
      <div data-length hidden><div class="ac-two"><label class="ac-field">시수 조정 방법<select name="lengthMode">${[['reduce','해당일 운영 시수에서 감축'],['increase','해당일 운영 시수에서 증배'],['fixed','최종 교시 수 지정']].map(([k,v])=>option(k,v,lengthMode)).join('')}</select></label>
      <label class="ac-field" data-change-amount>조정할 시수<select name="amount">${fields.period.map(p=>option(p,p+'차시',Math.abs(original?.delta || 1))).join('')}</select></label>
      <label class="ac-field" data-final-count>이날 운영할 교시 수<select name="periods">${fields.period.map(p=>option(p,p+'교시까지',original?.periods ?? 4)).join('')}</select></label></div></div>
      <div data-weekday hidden><label class="ac-field">적용할 요일<select name="weekday">${weekdays.slice(1, 6).map((w, i) => option(i, w + '요일', original?.weekday ?? 0)).join('')}</select></label></div>
      <div data-replace hidden>
        <div class="ac-two"><label class="ac-field">시작 교시<select name="fromPeriod">${fields.period.map(p => option(p,p + '교시',original?.fromPeriod || 1)).join('')}</select></label>
        <label class="ac-field">끝 교시<select name="toPeriod">${fields.period.map(p => option(p,p + '교시',original?.toPeriod || 1)).join('')}</select></label></div>
        <label class="ac-check"><input type="checkbox" name="perPeriod" ${perPeriod ? 'checked' : ''}> 교시마다 과목과 담당 다르게 지정</label>
        <div class="ac-two" data-common><label class="ac-field">대체 과목<select name="subjectId"></select></label><label class="ac-field">담당 교사<select name="teacherId"></select></label></div>
        <div data-assignment-list class="ac-assignment-list"></div>
        <p class="ac-scope-hint"></p>
      </div>
      <section class="ac-preview" aria-live="polite" aria-atomic="true"><h3>적용 미리보기</h3><div data-preview></div></section>
      </div><footer class="ac-dialog-footer">${original ? '<button type="button" class="ac-delete" data-delete>일정 삭제</button>' : ''}<span></span><button class="ac-secondary" type="button" data-cancel>취소</button><button class="ac-primary" type="submit">저장</button></footer></form>`;
    document.body.append(dialog);
    const form = dialog.querySelector('form'), input = n => form.elements.namedItem(n);
    const get = n => input(n).value;
    const area = sel => dialog.querySelector(sel);
    const hints = {
      note: '달력에 일정 이름을 표시합니다. 수업일수와 과목별 시수에 변화가 없습니다.',
      closed: '선택한 기간을 수업일수에서 제외하고 해당 교시를 편성 시수에서 뺍니다.',
      open: '휴업일이나 주말을 수업일에 포함합니다. 주말 수업은 월요일 시간표를 기본으로 사용합니다.',
      length: '하루 감축·증배는 그날의 학년별 교시 수에서 계산합니다. 단축기에 4교시로 편성한 날에 1차시를 더하면 5교시가 됩니다. 추가 교시는 과목을 배정할 때까지 미배정으로 집계합니다.',
      replace: '선택한 교시를 행사에 배당할 과목이나 창의적 체험활동으로 바꿉니다.',
      weekday: '해당 날짜에 선택한 요일의 수업을 적용합니다.'
    };
    function selectedScope() {
      if (get('scope') === 'school') return { scope: 'school' };
      if (get('scope') === 'class') return { scope: 'class', target: get('classTarget') };
      const grades = Array.from(form.querySelectorAll('[name="target"]:checked'), box => Number(box.value));
      return grades.length === 1 ? { scope: 'grade', target: grades[0] } : { scope: 'grades', target: grades };
    }
    function readAssignments() {
      if (!perPeriod || get('type') !== 'replace') return;
      for (const node of dialog.querySelectorAll('[data-period-row]')) {
        assignments[node.dataset.periodRow] = {
          subjectId: node.querySelector('[data-period-subject]').value,
          teacherId: node.querySelector('[data-period-teacher]').value
        };
      }
    }
    function selectSubjects(id) {
      return option('', '과목 선택', id) + applicableSubjects(ctx, selectedScope()).map(s => option(s.id, s.name, id)).join('');
    }
    function selectTeachers(id) {
      return option('', '미지정', id) + (ctx.plan.teachers || []).map(t => option(t.id, t.name, id)).join('');
    }
    function showFields() {
      const type = get('type');
      area('[data-target-field]').hidden = get('scope') !== 'grades';
      area('[data-class-field]').hidden = get('scope') !== 'class';
      area('[data-length]').hidden = type !== 'length';
      const fixed = get('lengthMode') === 'fixed';
      area('[data-change-amount]').hidden = fixed;
      area('[data-final-count]').hidden = !fixed;
      area('[data-weekday]').hidden = type !== 'weekday';
      area('[data-replace]').hidden = type !== 'replace';
      const category = get('category');
      input('type').disabled = categories[category].type === 'closed' || category === 'dailyHours';
      area('.ac-type-hint').textContent = category !== 'general' && type === 'note'
        ? '행사 날짜를 표시하고 원래 수업일과 교시를 유지합니다. 쉬는 날에 수업을 운영하면 수업일 지정을 선택하세요.'
        : hints[type];
      if (type !== 'replace') return;
      const subj = get('subjectId') || '';
      const teacher = get('teacherId') || '';
      input('subjectId').innerHTML = selectSubjects(subj);
      input('teacherId').innerHTML = selectTeachers(teacher);
      area('[data-common]').hidden = perPeriod;
      area('[data-assignment-list]').hidden = !perPeriod;
      area('.ac-scope-hint').textContent = '대상 학년에 공통으로 편성할 수 있는 과목을 표시합니다.';
      const start = Number(get('fromPeriod')), end = Number(get('toPeriod'));
      if (perPeriod) {
        const rows = [];
        for (let p = start; p <= end; p++) {
          const assignment = assignments[p] || { subjectId: subj, teacherId: teacher };
          rows.push(`<div data-period-row="${p}"><strong>${p}교시</strong><select aria-label="${p}교시 대체 과목" data-period-subject>${selectSubjects(assignment.subjectId)}</select><select aria-label="${p}교시 담당 교사" data-period-teacher>${selectTeachers(assignment.teacherId)}</select></div>`);
        }
        area('[data-assignment-list]').innerHTML = rows.join('');
      }
    }
    function read() {
      const type = get('type');
      const event = { id: draftId, title: get('title').trim(), start: get('start'), end: get('end'), type, ...selectedScope() };
      if (get('category') !== 'general') event.category = get('category');
      if (type === 'length') {
        if (get('lengthMode') === 'fixed') event.periods = Number(get('periods'));
        else event.delta = Number(get('amount')) * (get('lengthMode') === 'reduce' ? -1 : 1);
      }
      if (type === 'weekday') event.weekday = Number(get('weekday'));
      if (type === 'replace') {
        event.fromPeriod = Number(get('fromPeriod'));
        event.toPeriod = Number(get('toPeriod'));
        if (perPeriod) {
          readAssignments(); event.assignments = {};
          for (let p = event.fromPeriod; p <= event.toPeriod; p++) {
            const assignment = assignments[p] || {};
            event.assignments[p] = { subjectId: assignment.subjectId || '' };
            if (assignment.teacherId) event.assignments[p].teacherId = assignment.teacherId;
          }
        } else {
          event.subjectId = get('subjectId');
          if (get('teacherId')) event.teacherId = get('teacherId');
        }
      }
      return event;
    }
    function validation(event) {
      if (event.scope === 'grades' && !event.target.length) return '대상 학년을 선택해 주세요.';
      if (!event.start || !event.end || event.start < min || event.end > max || event.start > event.end) return '학년도 안에서 시작일과 종료일을 확인해 주세요.';
      if (event.type === 'replace') {
        const choices = new Set(applicableSubjects(ctx, event).map(s => s.id));
        if (event.toPeriod < event.fromPeriod) return '끝 교시는 시작 교시 이후로 선택해 주세요.';
        for (let p = event.fromPeriod; p <= event.toPeriod; p++) {
          if (!choices.has(event.assignments?.[p]?.subjectId || event.subjectId)) return `${p}교시에 적용할 과목을 선택해 주세요.`;
        }
      }
      return ctx.E.validateEvent(ctx.plan, { ...event, title: event.title || '일정' });
    }
    function preview() {
      const draft = deleting ? null : read();
      const inputIssue = deleting ? ctx.E.validateRemoval(ctx.plan, original.id) : validation(draft);
      const result = inputIssue ? {error:inputIssue} : proposeEvent(ctx.plan, original, draft);
      candidate = result.plan;
      const issue = result.error || AcademicYearEnd.validate(candidate);
      const previewHost = area('[data-preview]');
      const submit = form.querySelector('[type=submit]');
      submit.disabled = Boolean(issue);
      if (issue) {
        previewHost.innerHTML = `<p class="ac-warning">${esc(issue)}</p>`;
        return issue;
      }
      const rows = impactRows(ctx, indexed, original, draft, candidate);
      const hours = [original?.type, draft?.type].some(type=>['closed','open','length'].includes(type));
      previewHost.innerHTML = `<ul>${rows.map(({cls,changed,revisedPeriods,examples,beforeHours,afterHours}) => `<li><strong>${esc(cls.name)}</strong><div>${hours ? `<b>운영 시수 ${beforeHours} → ${afterHours}차시</b><br>` : ''}${changed.length ? changed.map(esc).join(' · ') : '수업일수와 과목별 총시수 변화 없음'}${revisedPeriods ? `<details class="ac-revisions"><summary>변경 교시 ${revisedPeriods}개</summary>${examples.map(line => `<small>${esc(line)}</small>`).join('')}${revisedPeriods > examples.length ? `<small>외 ${revisedPeriods - examples.length}개 교시</small>` : ''}</details>` : ''}</div></li>`).join('')}</ul>`;
      if (candidate.secondTerm !== ctx.plan.secondTerm) {
        const boundary = document.createElement('p');
        boundary.textContent = '2학기 시작일 '+dateLabel(ctx.plan.secondTerm)+' → '+dateLabel(candidate.secondTerm);
        previewHost.prepend(boundary);
      }
      return null;
    }
    function dismiss() { clearTimeout(timer); dialog.close(); }
    const storageKey = ctx.storageKey;
    function closeOnExternalUpdate(e) { if (e.key === storageKey) dismiss(); }
    window.addEventListener('storage', closeOnExternalUpdate);
    dialog.addEventListener('close', () => {
      clearTimeout(timer);
      window.removeEventListener('storage', closeOnExternalUpdate);
      dialog.remove();
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
      else document.querySelector('.ac-calendar [data-date="'+selected+'"]')?.focus({preventScroll:true});
    }, { once: true });
    input('subjectId').innerHTML = selectSubjects(original?.subjectId || '');
    input('teacherId').innerHTML = selectTeachers(original?.teacherId || '');
    function suggestHoursTitle() {
      if (get('category') !== 'dailyHours') return;
      const title = get('lengthMode') === 'fixed' ? get('periods')+'교시 수업' :
        get('amount')+'차시 '+(get('lengthMode') === 'reduce' ? '감축' : '증배');
      if (!get('title').trim() || get('title') === suggestedTitle) input('title').value = title;
      suggestedTitle = title;
    }
    suggestHoursTitle();
    showFields();
    form.addEventListener('input', e => {
      if (e.target.name === 'start' && get('start')) {
        input('end').min = get('start');
        if (get('end') < get('start') || (get('end') === input('start').dataset.previous)) input('end').value = get('start');
        input('start').dataset.previous = get('start');
      }
      clearTimeout(timer);
      timer = setTimeout(preview, 100);
    });
    input('start').dataset.previous = startDate;
    form.addEventListener('change', e => {
      const name = e.target.name;
      if (name === 'category') {
        const category = categories[get('category')];
        if (!get('title').trim() || get('title') === suggestedTitle) {
          input('title').value = get('category') === 'general' ? '' : category.name;
        }
        suggestedTitle = category.name;
        input('type').value = category.type;
        if (get('category') === 'dailyHours') input('lengthMode').value = 'reduce';
        showFields();
      }
      if (['category','lengthMode','amount','periods'].includes(name)) suggestHoursTitle();
      if (['scope','target','classTarget','type','lengthMode','fromPeriod','toPeriod','perPeriod'].includes(name)) {
        readAssignments();
        if (name === 'fromPeriod' && Number(get('fromPeriod')) > Number(get('toPeriod'))) input('toPeriod').value = get('fromPeriod');
        perPeriod = input('perPeriod').checked;
        showFields();
      }
      clearTimeout(timer); preview();
    });
    dialog.addEventListener('click', e => {
      const button = e.target.closest('button');
      if (!button) return;
      if (button.hasAttribute('data-close') || button.hasAttribute('data-cancel')) dismiss();
      if (button.hasAttribute('data-delete')) {
        deleting = !deleting;
        area('.ac-preview h3').textContent = deleting ? '일정 삭제 미리보기' : '적용 미리보기';
        area('.ac-form-body').classList.toggle('ac-delete-mode', deleting);
        form.querySelector('[type=submit]').textContent = deleting ? '삭제 확정' : '저장';
        form.querySelector('[type=submit]').formNoValidate = deleting;
        button.textContent = deleting ? '삭제 취소' : '일정 삭제';
        clearTimeout(timer); preview();
      }
    });
    form.addEventListener('submit', e => {
      e.preventDefault(); clearTimeout(timer);
      if (preview()) return;
      const draft = deleting ? null : read();
      if (draft && !draft.title) {
        input('title').setCustomValidity('일정 이름을 입력해 주세요.');
        input('title').reportValidity();
        input('title').setCustomValidity('');
        return;
      }
      const previous={...ctx.plan};
      Object.assign(ctx.plan, candidate);
      if (draft && (selected<draft.start || selected>(draft.end || draft.start))) selected=draft.start;
      mode='month';
      const saved=ctx.onChange({month:selected.slice(0,7),onSaveFailure(){Object.assign(ctx.plan,previous);}});
      if(saved===false) {
        area('[data-preview]').innerHTML='<p class="ac-warning" role="alert">브라우저에 일정을 저장하지 못했습니다. 저장 공간을 확인하고 다시 저장하세요.</p>';
        return;
      }
      dismiss();
      ctx.notify((draft?.title || original.title)+(deleting?' 삭제됨':' 저장됨')+' · '+dateLabel(selected));
    });
    dialog.showModal(); ctx.updatePageTitle(); preview();
  }

  function focusDate(date) { selected = date; mode = 'month'; }

  function rangeStage(event) {
    const season=AcademicPeriods.breakKind(event);
    if (season) return season;
    const role=event.yearRangeRole;
    if(role==='beforeTerm1') return 'term1';
    if(role==='beforeSummer') return 'summerBreak';
    if(role==='beforeTerm2') return 'term2';
    if(role==='beforeWinter') return 'winterBreak';
    return 'yearEnd';
  }

  function editRanges(ctx,stage='term1') {
    render(ctx,'ranges',mode,{stage});
  }

  window.AcademicCalendar = { render, editRanges, selectDate: focusDate, selectedDate:()=>selected, showYear() { mode = 'year'; } };
})();
