(() => {
  'use strict';
  const F = AcademicPlanForms;

  function guard(host,changed,button) {
    const dirty = () => !host.hidden && changed();
    const discard = () => !dirty() || window.confirm('입력한 학교 자료를 저장하지 않았습니다. 입력을 버리고 이동할까요?');
    button.onclick = () => {
      if (!discard()) return;
      host.hidden=true;
      host.replaceChildren();
    };
    return {dirty,discard};
  }

  function weekly(host,view,grade,term,onSaved) {
    const row = view.plan.grades.find(entry=>entry.grade===grade);
    const {start,end} = view.E.bounds(view.year);
    const subjectMap = new Map(view.subjectsForGrade(grade).map(subject=>[subject.id,subject.name]));
    for (const subject of AcademicCurriculum.get(grade,view.year).subjects) subjectMap.set(subject.id,subject.name);
    const dayNames = ['월','화','수','목','금'];
    const esc = view.escape;
    host.hidden = false;
    host.innerHTML = '<p class="note-line">학년 공통 교과를 바꾸면 학사일정에 적용한 전담 수업이 달라질 수 있습니다. 저장 전 아래에서 해당 학급과 날짜를 확인하세요.</p>'+
      '<div class="ae-filters"><label>적용 시작일<input type="date" data-template-start min="'+start+'" max="'+end+'"></label></div>'+
      '<div class="table-scroll" data-template-grid></div><p class="error" role="alert" data-detail-error></p>'+
      '<p class="hint" data-effective-dates></p><div data-template-impact aria-live="polite"></div>'+
      '<button type="button" class="primary-btn" data-save-weekly>학교 자료에 저장</button> '+
      '<button type="button" class="outline-btn" data-close-weekly>입력 닫기</button>';
    const date = host.querySelector('[data-template-start]');
    const grid = host.querySelector('[data-template-grid]');
    const effect = host.querySelector('[data-template-impact]');
    const effective = host.querySelector('[data-effective-dates]');
    const error = host.querySelector('[data-detail-error]');
    date.value = term===2 ? view.plan.secondTerm : start;
    const validDate = () => view.E.isDate(date.value) && date.value>=start && date.value<=end;
    function render() {
      if (!validDate()) {
        grid.replaceChildren();
        return;
      }
      const source = view.E.effectiveVersion(row,date.value)?.week || view.E.makeWeek(grade);
      const lengths = source.map((day,i)=>Math.max(day.length,view.E.gradeDayLength(view.plan,grade,i) || 0));
      const choices = new Map(subjectMap);
      for (const lesson of source.flat()) if (lesson?.subjectId && !choices.has(lesson.subjectId)) choices.set(lesson.subjectId,lesson.subjectId);
      const options = [['','미배정'],...choices];
      const rows = Array.from({length:Math.max(...lengths)},(_,period) => '<tr><th>'+(period+1)+'</th>'+
        dayNames.map((day,i) => '<td>'+(period>=lengths[i] ? '—' :
          '<select data-slot-day="'+i+'" data-slot-period="'+period+'" aria-label="'+day+'요일 '+(period+1)+'교시">'+
          options.map(([id,label])=>view.option(id,label,id===(source[i][period]?.subjectId || ''))).join('')+'</select>')+'</td>').join('')+'</tr>');
      grid.innerHTML = '<table class="data-table"><thead><tr><th>교시</th>'+
        dayNames.map(day=>'<th>'+esc(day)+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table>';
    }
    const slots = () => [...grid.querySelectorAll('select')].map(input=>input.value);
    let savedSlots, startDate;
    function loadWeek() {
      render();
      savedSlots = JSON.stringify(slots());
      startDate = date.value;
      effect.replaceChildren();
      error.textContent='';
      const later = row.versions.map(v=>v.from).filter(from=>from>startDate).sort()[0];
      effective.textContent=validDate() ? '적용 기간 '+startDate+' ~ '+(later ? AcademicPeriods.offset(later,-1) : end)+
        (later ? ' · 이후에 등록된 배정은 유지됩니다.' : '') : '';
    }
    const watch = guard(host,()=>JSON.stringify(slots())!==savedSlots,host.querySelector('[data-close-weekly]'));
    date.onchange = () => {
      if (watch.discard()) loadWeek();
      else date.value=startDate;
    };
    function proposedVersions() {
      const current = view.E.effectiveVersion(row,date.value)?.week || view.E.makeWeek(grade);
      const week = current.map(day=>[...day]);
      for (const slot of grid.querySelectorAll('select')) {
        const day=Number(slot.dataset.slotDay), period=Number(slot.dataset.slotPeriod);
        const lesson=week[day][period];
        if (slot.value) week[day][period] = lesson?.subjectId===slot.value ? lesson : {subjectId:slot.value};
        else if (period<week[day].length) week[day][period]=null;
      }
      for (const day of week) for (let i=0;i<day.length;i++) day[i] ??= null;
      return [...row.versions.filter(version=>version.from!==date.value),{from:date.value,week}]
        .sort((a,b)=>a.from.localeCompare(b.from));
    }
    grid.onchange = () => {
      if (!watch.dirty()) {effect.replaceChildren();return;}
      const versions=proposedVersions();
      const grades=view.plan.grades.map(gradeRow=>gradeRow===row ? {...row,versions} : gradeRow);
      AcademicImpact.render(view,effect,{...view.plan,grades});
    };
    host.querySelector('[data-save-weekly]').onclick = () => {
      if (!validDate() || date.value!==startDate) {
        error.textContent = '학년도에 속하는 적용 시작일을 선택하세요.';
        return;
      }
      const before = row.versions;
      row.versions = proposedVersions();
      if (!view.onChange({onSaveFailure:()=>{row.versions=before;}})) {
        error.textContent='학교 자료를 저장하지 못했습니다. 다시 저장해 주세요.';
        return;
      }
      host.hidden=true;
      host.replaceChildren();
      onSaved();
      view.notify('학년 공통 교과 배정을 저장했습니다.');
    };
    loadWeek();
    date.focus();
    return watch;
  }

  function open(host,view,type,gradeContext,onSaved,grade,term) {
    if (type==='weekly') return weekly(host,view,grade,term,onSaved);
    const esc = view.escape;
    const option = (value,text) => '<option value="'+esc(value)+'">'+esc(text)+'</option>';
    const choose = (label,name,options) => '<label>'+label+'<select name="'+name+'">'+options.map(([value,text])=>option(value,text)).join('')+'</select></label>';
    const field = (label,name,kind='text',attrs='') => '<label>'+label+'<input name="'+name+'" type="'+kind+'" '+attrs+'></label>';
    const text = (label,name) => field(label,name,'text','maxlength="180"');
    const date = (label,name) => {
      const {start,end} = view.E.bounds(view.year);
      return field(label,name,'date','min="'+start+'" max="'+end+'"');
    };
    const period = (label,name,min=1) => field(label,name,'number','min="'+min+'" max="'+view.E.MAX_PERIODS+'" step="1"');
    const range = choose('학년','grade',F.grades.map(grade=>[grade,grade+'학년']))+
      date('시작일','date')+date('종료일 (선택)','endDate')+
      period('시작 교시','period')+period('끝 교시 (선택)','lastPeriod');
    const events = [...view.plan.events].sort((a,b)=>a.start.localeCompare(b.start));
    const eventNames = new Map(events.map(event=>[event.id,event.start+' '+event.title]));
    const activities = type==='autonomy' ? view.plan.grades.filter(row=>row.grade>=3).flatMap(row => {
      const program = gradeContext(view,row).allocation.autonomy;
      return (program?.items || []).filter(item=>!item.term || program.enabledTerms.includes(item.term))
        .map(item=>[row.grade+'/'+item.id,row.name+' · '+item.name+' · '+(item.term ? item.term+'학기' : '학기 미지정')]);
    }) : [];
    const activityNames = new Map(activities);
    const fields = {
      bell:text('일과 이름 (예: 1교시, 급식)','label')+choose('대상 학년','scope',F.gradeScopes.map((label,i)=>[i,label]))+
        field('시작 시각','start','time')+field('종료 시각','end','time'),
      creative:choose('창체 영역','area',F.areas.map(label=>[label,label]))+text('활동명','activity')+range,
      events:choose('학사일정','event',[['','일정 선택'],...eventNames])+text('장소·주관','place')+text('내용','content'),
      cross:text('범교과 주제','topic')+range,
      autonomy:choose('학교자율시간 과목·활동','item',[['','과목·활동 선택'],...activities])+text('목적','purpose')+text('주요 내용','content')
    };
    const help = {
      bell:'전교 시각을 먼저 기록하고, 같은 일과 이름으로 학년별 시각을 덧붙일 수 있습니다. 목록 순서로 출력합니다.',
      creative:'날짜와 교시 범위를 입력하면 그중 창체가 배정된 교시에 영역과 활동을 기록합니다.',
      events:'학사일정에서 행사를 만들면 기간과 대상이 자동으로 들어갑니다.',
      cross:'날짜와 교시 범위의 배정 과목에 주제를 연결합니다. 교과와 창체 시수를 각각 계산합니다.',
      autonomy:'교과별 시수표에 편성한 학교자율시간 과목·활동을 선택하세요.'
    };
    const names = {
      bell: row => row.label+' · '+F.gradeScopes[row.scope]+' · '+row.start+'~'+row.end,
      creative: row => row.activity+' · '+row.area+' · '+row.grade+'학년 '+row.date+' '+row.period+'교시',
      events: row => (eventNames.get(row.event) || '삭제된 일정')+' · '+[row.place,row.content].filter(Boolean).join(' · '),
      cross: row => row.topic+' · '+row.grade+'학년 '+row.date+' '+row.period+'교시',
      autonomy: row => (activityNames.get(row.item) || '미편성 과목·활동')+' · '+[row.purpose,row.content].filter(Boolean).join(' · ')
    };
    const key = {
      bell: row => JSON.stringify([row.label,row.scope]),
      creative: row => JSON.stringify([row.grade,row.date,row.period]),
      events: row => row.event,
      cross: row => JSON.stringify([row.topic,row.grade,row.date,row.period]),
      autonomy: row => row.item
    }[type];
    let rows = [...F.entries(view,type)];
    host.hidden = false;
    host.innerHTML = '<p class="note-line">'+help[type]+'</p><div class="ae-filters">'+fields[type]+'</div>'+
      '<button class="outline-btn" type="button" data-add-detail>목록에 적용</button>'+
      '<ul class="ae-detail-rows" aria-label="반영할 자료"></ul><p class="error" role="alert" data-detail-error></p>'+
      '<button class="primary-btn" type="button" data-save-detail>학교 자료에 저장</button> '+
      '<button class="outline-btn" type="button" data-close-detail>입력 닫기</button>';
    const list = host.querySelector('ul');
    const error = host.querySelector('[data-detail-error]');
    const inputs = [...host.querySelectorAll('input,select')];
    const value = name => inputs.find(el=>el.name===name).value.trim();
    const initialRows = JSON.stringify(rows);
    const fieldsValue = () => JSON.stringify(inputs.map(el=>el.value));
    let lastApplied = fieldsValue();
    const watch = guard(host,()=>fieldsValue()!==lastApplied || JSON.stringify(rows)!==initialRows,
      host.querySelector('[data-close-detail]'));
    function render() {
      list.innerHTML = rows.map((row,i) => '<li>'+esc(names[type](row))+
        ' <button type="button" class="outline-btn" data-remove-detail="'+i+'" aria-label="'+esc(names[type](row))+' 삭제">삭제</button></li>').join('');
    }

    function lessonRows() {
      const label = type==='creative' ? value('activity') : value('topic');
      const grade = Number(value('grade'));
      const start = value('date'), end = value('endDate') || start;
      const first = Number(value('period')), last = Number(value('lastPeriod') || first);
      const bounds = view.E.bounds(view.year);
      if (!label || !view.E.isDate(start) || !view.E.isDate(end) || start<bounds.start || end>bounds.end || end<start ||
        !Number.isInteger(first) || !Number.isInteger(last) || first<1 || last<first || last>view.E.MAX_PERIODS)
        throw Error('활동명 또는 주제, 날짜, 교시 범위를 확인하세요.');
      const result = [];
      for (const date of view.E.datesBetween(start,end)) for (let period=first;period<=last;period++) {
        const slot = {grade,date,period};
        const subject = F.currentLesson(view,slot)?.subjectId;
        if (type==='creative' && subject==='creative') result.push({...slot,area:value('area'),activity:label});
        if (type==='cross' && subject) result.push({...slot,topic:label});
      }
      if (!result.length) throw Error('선택한 범위에 연결할 과목이 없습니다. 달력의 교시 배정을 확인하세요.');
      return result;
    }

    function readRows() {
      if (type==='bell') {
        const [label,start,end] = ['label','start','end'].map(value);
        if (!label || !start || !end || start>=end) throw Error('일과 이름과 시작·종료 시각을 확인하세요.');
        return [{label,start,end,scope:Number(value('scope'))}];
      }
      if (type==='events') {
        if (!eventNames.has(value('event'))) throw Error('학사일정을 선택하세요.');
        return [{event:value('event'),place:value('place'),content:value('content')}];
      }
      if (type==='autonomy') {
        if (!activityNames.has(value('item'))) throw Error('편성한 과목·활동을 선택하세요.');
        return [{item:value('item'),purpose:value('purpose'),content:value('content')}];
      }
      return lessonRows();
    }

    host.querySelector('[data-add-detail]').onclick = () => {
      error.textContent = '';
      try {
        const next = new Map(rows.map(row=>[key(row),row]));
        for (const row of readRows()) next.set(key(row),row);
        rows = [...next.values()];
        lastApplied=fieldsValue();
        render();
      } catch (failure) { error.textContent = failure.message; }
    };
    list.onclick = event => {
      const button = event.target.closest('[data-remove-detail]');
      if (!button) return;
      rows.splice(Number(button.dataset.removeDetail),1);
      render();
    };
    host.querySelector('[data-save-detail]').onclick = () => {
      if (fieldsValue()!==lastApplied) {
        error.textContent='입력한 내용을 먼저 ‘목록에 적용’해 주세요.';
        return;
      }
      const previous = view.plan.documentDetails;
      view.plan.documentDetails = {...previous,[type]:rows};
      if (!view.save()) {
        view.plan.documentDetails = previous;
        error.textContent = '학교 자료를 저장하지 못했습니다. 다시 저장해 주세요.';
        return;
      }
      host.hidden = true;
      host.replaceChildren();
      onSaved();
      view.notify('학교 교육계획서 자료를 저장했습니다.');
    };
    render();
    inputs[0]?.focus();
    return watch;
  }

  globalThis.AcademicPlanFormEditor = {open};
})();
