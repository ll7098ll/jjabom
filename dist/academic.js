(function () {
  'use strict';
  const E = AcademicEngine;
  const C = AcademicCurriculum;
  const $ = id => document.getElementById(id);
  const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const option = (value,label,selected) => `<option value="${escape(value)}"${selected ? ' selected' : ''}>${escape(label)}</option>`;
  const key = year => 'sigan.academic.v2.' + year;
  function bandKey(grade, year) {
    const offset=grade % 2 === 0 ? 1 : 0;
    return 'sigan.academic.band.v1.'+(year-offset)+'.'+(grade-offset);
  }
  function bandSources(grade) {
    const paired=year+(grade%2 ? 1 : -1);
    return [bandKey(grade,year),key(paired),'sigan.academic.v1.'+paired];
  }
  // The older pupils finish their band this year. The younger pupils finish it next year.
  function currentCohortGrades(grade) {
    const lower=grade%2 ? grade : grade-1;
    return [lower+1,lower];
  }
  const tabs = ['calendar','allocation','report','classes'];
  const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date());
  const civilYear = Number(today.slice(0,4));
  const defaultYear = Math.max(2026, civilYear + (today.slice(5,7) >= '11' ? 1 : today.slice(5,7) < '03' ? -1 : 0));
  const years = Array.from({length:Math.max(2029,defaultYear+2)-2025},(_,i)=>2026+i);
  const requested=new URLSearchParams(location.search);
  function read(keyName) {
    try { return JSON.parse(localStorage.getItem(keyName)); } catch { return null; }
  }
  const prefs = read('sigan.academic.view') || {};
  const requestedYear=Number(requested.get('year') || read('sigan.school.activeYear') || prefs.year || SchoolWorkspace.yearFromLocation());
  if (Number.isInteger(requestedYear) && requestedYear >= 2026 && requestedYear <= 2100 && !years.includes(requestedYear)) {
    years.push(requestedYear);
    years.sort((a,b)=>a-b);
  }
  let year = years.includes(requestedYear) ? requestedYear : years.includes(prefs.year) ? prefs.year : defaultYear;
  SchoolWorkspace.selectYear(year);
  let month = prefs.year === year && /^\d{4}-\d\d$/.test(prefs.month || '') ? prefs.month : year+'-03';
  let session, pendingRefresh = false;
  let plan = loadPlan();
  let toastTimer;
  const requestedGrade=Number(requested.get('grade'));
  let allocationGrade=Number.isInteger(requestedGrade) && requestedGrade>=1 && requestedGrade<=6 ? requestedGrade : 1;
  let detailGrade=requestedGrade===allocationGrade ? allocationGrade : null;
  let reportTerm=[1,2].includes(Number(requested.get('term'))) ? Number(requested.get('term')) : 0;
  let focusAfterNavigation='';
  let allocationEditor;
  let allocationRevision=0;
  let cachedSchool=null;
  let selectedClass=requested.get('class') || '';
  let openingReportDate=false;
  const paths = {
    calendar:'M3 6h18v15H3zM7 3v6m10-6v6M3 11h18m-13 4h2m4 0h2',
    week:'M3 4h18v16H3zM3 9h18M9 9v11m6-11v11',book:'M12 6c-2-2-5-3-9-2v14c4-1 7 0 9 2 2-2 5-3 9-2V4c-4-1-7 0-9 2zM12 6v14',
    chart:'M3 3v17h18M7 16v-4m5 4V9m5 7V5',external:'M11 5H4v15h15v-7m-5-9h6v6m0-6-9 9',
    save:'m5 12 4 4L19 6',menu:'M3 6h18M3 12h18M3 18h18',download:'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
    print:'M7 8V3h10v5M7 17H4V9h16v8h-3M7 14h10v7H7z',settings:'M3 7h5m4 0h9M3 17h10m4 0h4M8 4v6m7 4v6',
    clock:'M12 3a9 9 0 1 1-.1 0M12 7v5l4 2'
  };
  function icons(root) {
    root.querySelectorAll('i[data-i]').forEach(el => {
      el.innerHTML=`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[el.dataset.i]}"/></svg>`;
    });
  }
  function storedYear(value) {
    return read(key(value)) || read('sigan.academic.v1.'+value);
  }
  function loadPlan() {
    pendingRefresh=false;
    session=AcademicSession.open(year,SchoolWorkspace);
    return session.plan;
  }
  function editingSurface() {
    return document.querySelector('dialog[open]') || document.querySelector('#period-editor:not([hidden])');
  }
  function warnExternalChange(editor) {
    pendingRefresh=true;
    AcademicExports.invalidate();
    const conflict=!session.isCurrent();
    const message=conflict ?
      '다른 창에서 학교 자료를 변경했습니다. 덮어쓰기를 막기 위해 저장을 중단했습니다. 입력을 따로 복사한 뒤 편집을 닫으면 최신 자료를 불러옵니다.' :
      '다른 창에서 자료가 변경되었습니다. 편집을 마치고 창을 닫으면 최신 자료를 불러옵니다.';
    if (!editor) {notify(message);return;}
    const host=editor.querySelector('.ac-form-body, #dialog-body') || editor;
    let alert=host.querySelector('[data-external-change]');
    if (!alert) {
      alert=document.createElement('p');
      alert.dataset.externalChange='';
      alert.setAttribute('role','alert');
      host.prepend(alert);
    }
    alert.textContent=message;
  }
  function canSave() {
    if (session.isCurrent()) return true;
    warnExternalChange(editingSurface());
    return false;
  }
  function refreshWhenIdle() {
    if (!pendingRefresh || editingSurface()) return;
    plan=loadPlan();
    cachedSchool=null;
    if(currentTab()==='allocation' && allocationEditor) {
      currentCohortGrades(allocationGrade).forEach((g,i)=>allocationEditor.refreshState(i,bandState(g)));
    } else render();
    notify('다른 창에서 변경한 자료를 반영했습니다.');
  }
  function notify(message) {
    $('live-status').textContent=message;
    clearTimeout(toastTimer);
    toastTimer=setTimeout(()=>{$('live-status').textContent='';},3800);
  }
  function save() {
    try {
      if (!session.save(plan)) {
        warnExternalChange(editingSurface());
        return false;
      }
      allocationRevision++;
      $('save-state').textContent='이 기기에 저장됨';
      return true;
    } catch {
      $('save-state').textContent='브라우저 저장 실패';
      notify('브라우저 저장 공간을 확인하세요. 현재 편성 결과는 파일로 내보낼 수 있습니다.');
      return false;
    }
  }
  function remember() {
    try {localStorage.setItem('sigan.academic.view',JSON.stringify({year,month}));} catch {}
  }
  function changed(options){
    const saved=save();
    if(!saved && options?.onSaveFailure) {
      options.onSaveFailure();
      return false;
    }
    if(saved && options?.month) month=options.month;
    cachedSchool=null;
    render();
    return saved;
  }
  const dialog=$('plan-dialog');
  dialog.setAttribute('aria-labelledby','dialog-title');
  function updatePageTitle() {
    const activeDialog=document.querySelector('dialog[open]');
    const dialogHeading=document.getElementById(activeDialog?.getAttribute('aria-labelledby') || '');
    const tab=currentTab();
    const periodHeading=tab==='calendar' && document.querySelector('#period-editor:not([hidden]) h3');
    const heading=dialogHeading?.textContent || periodHeading?.textContent || titles[tab];
    document.title='짜봄 · '+heading.trim();
  }
  document.addEventListener('close',updatePageTitle,true);
  document.addEventListener('close',refreshWhenIdle,true);
  function modal(title,body) {
    if(!dialog.open) {
      const trigger=document.activeElement;
      const attribute=trigger?.getAttributeNames().find(name=>name.startsWith('data-'));
      const selector=trigger?.id ? '#'+CSS.escape(trigger.id) : attribute ? '['+attribute+'="'+CSS.escape(trigger.getAttribute(attribute))+'"]' : null;
      dialog.addEventListener('close',()=>{
        if(!dialog.open && !trigger?.isConnected && selector)document.querySelector(selector)?.focus({preventScroll:true});
      },{once:true});
    }
    $('dialog-body').innerHTML=`<div class="dialog-heading"><h2 id="dialog-title">${escape(title)}</h2><button type="button" aria-label="닫기">×</button></div>${body}`;
    $('dialog-body').querySelector('.dialog-heading button').onclick=()=>dialog.close();
    if (!dialog.open) dialog.showModal();
    updatePageTitle();
    return $('dialog-body');
  }
  function currentTab(){
    if (location.hash==='#week') history.replaceState(history.state,'','#report');
    const tab=location.hash.slice(1);
    return tabs.includes(tab)?tab:'calendar';
  }
  function schoolSummary() {
    if (!cachedSchool) cachedSchool=AcademicSchoolReport.summary(plan);
    return cachedSchool;
  }
  function context() {
    const gradeSubjects=new Map();
    const {timetableForTerm,getProjector}=session;
    let subjectsRevision=allocationRevision;
    function subjectsForGrade(grade) {
      if(subjectsRevision!==allocationRevision) {
        gradeSubjects.clear();
        subjectsRevision=allocationRevision;
      }
      if(gradeSubjects.has(grade)) return gradeSubjects.get(grade);
      const row=plan.grades.find(entry=>entry.grade===grade);
      const planned=AcademicBandAllocation.annual(bandState(grade),grade).targets;
      const used=new Set([...Object.keys(planned),...Object.keys(row?.term1Targets || {})]);
      for(const version of row?.versions || []) {
        for(const day of version.week) for(const lesson of day) if(lesson) used.add(lesson.subjectId);
      }
      for(const event of plan.events) {
        if(event.type!=='replace' || !E.appliesTo(event,row)) continue;
        used.add(event.subjectId);
        for(const lesson of Object.values(event.assignments || {})) if(lesson) used.add(lesson.subjectId);
      }
      const subjects=C.get(grade,year).subjects.filter(subject=>!subject.optional || used.has(subject.id));
      gradeSubjects.set(grade,subjects);
      return subjects;
    }
    const profile = SchoolWorkspace.read(year);
    return {plan,year,month,E,storageKey:key(year),get school(){return schoolSummary();},subjectsForGrade,timetableForTerm,getProjector,
      schoolName:profile?.schoolName || '', rooms:profile?.rooms || [],
      host:$('panel'),escape,option,modal,close:()=>dialog.close(),notify,onChange:changed,save,canSave,refreshWhenIdle,updatePageTitle,
      get reportTerm(){return reportTerm;},selectReportTerm(value){reportTerm=value;},
      openClass(classId){selectedClass=classId;focusAfterNavigation='[data-class-picker]';location.hash='classes';},
      setMonth(value){month=value;render();},
      openWeek(date){AcademicSchoolHours.open(context(),date);},
      openDate(date){
        month=date.slice(0,7);
        AcademicCalendar.selectDate(date);
        if (currentTab()==='calendar') render();
        else {openingReportDate=true;location.hash='calendar';}
      }};
  }
  function gradeContext(view,row) {
    const band=bandState(row.grade);
    return {...view,cls:row,grade:row.grade,summary:view.school.byGradeId.get(row.id),
      subjects:view.subjectsForGrade(row.grade),allocation:AcademicBandAllocation.annual(band,row.grade),band,
      addAutonomy(term){openAutonomyItem(view,row.grade,term);},
      selectBand(){allocationGrade=row.grade;}};
  }

  function bandState(grade, sourcePlan=plan, record=read(bandKey(grade,sourcePlan.year))) {
    const sourceYear=sourcePlan.year, pairedYear=sourceYear+(grade%2 ? 1 : -1);
    return AcademicBandAllocation.read({grade,year:sourceYear,plan:sourcePlan,pairedPlan:storedYear(pairedYear),record});
  }

  // Each column always identifies a grade, even before any subject has been entered.
  function renderGradeTable() {
    const host=$('grade-table');
    if (!host) return;
    const school=schoolSummary(), grades=plan.grades;
    const columns=grades.map(row=>`<th scope="col"><button type="button" class="grade-tab" data-grade="${row.grade}" aria-label="${row.name} 시수 상세 보기" aria-pressed="${row.grade===detailGrade}">${row.name}</button></th>`).join('');
    const rows=[];
    const profiles=grades.map(row=>C.get(row.grade,year));
    const allSubjects=new Map();
    const goals=profiles.map(profile=>AcademicBandAllocation.annual(bandState(profile.grade),profile.grade).targets);
    for(const [i,profile] of profiles.entries()) for(const subject of profile.subjects) {
      if(!subject.optional || goals[i][subject.id]!=null ||
         school.byGradeId.get('grade-'+profile.grade).annual.subjects[subject.id]) allSubjects.set(subject.id,subject.name);
    }
    if (allSubjects.has('creative')) {
      const name=allSubjects.get('creative');
      allSubjects.delete('creative');
      allSubjects.set('creative',name);
    }
    for(const [id,label] of allSubjects) {
      const values=grades.map((row,i)=>{
        const subject=profiles[i].subjects.find(subject=>subject.id===id);
        const assigned=school.byGradeId.get(row.id).annual.subjects[id] || 0;
        if(!subject || (subject.optional && goals[i][id]==null && !assigned)) return '—';
        return assigned;
      });
      rows.push([label,...values]);
    }
    rows.push(['미배정 교시',...grades.map(row=>school.byGradeId.get(row.id).annual.unassigned)]);
    host.innerHTML='<table class="data-table grades-matrix"><thead><tr><th scope="col">교과·과목</th>'+columns+'</tr></thead><tbody>'+
      rows.map(([label,...values])=>'<tr><th scope="row">'+escape(label)+'</th>'+values.map(v=>'<td>'+escape(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
    host.querySelectorAll('[data-grade]').forEach(button=>{
      button.onclick=()=>{
        detailGrade=Number(button.dataset.grade);
        render();
        const detail=$('grade-detail');
        detail.focus({preventScroll:true});
        detail.scrollIntoView({block:'start'});
      };
    });
  }
  const titles={calendar:'전교 학사일정',allocation:'교육과정 시간 배당',report:'학년 공통 교과별 시수표',classes:'학급별 통합 시수'};
  function renderGradeWorkspace(view) {
    view.host.innerHTML='<section class="workspace-card grade-workspace"><div id="school-review"></div><label class="grade-picker">작업할 학년 <select id="detail-grade">'+
      option('','학년 선택',!detailGrade)+plan.grades.map(row=>option(row.grade,row.name,row.grade===detailGrade)).join('')+'</select></label>'+
      (!detailGrade && plan.grades.some(row=>view.school.byGradeId.get(row.id).annual.unassigned) ?
        '<aside class="unassigned-help"><strong>미배정 교시는 수업 반영이 필요합니다</strong><p>요일별 교시 수만 입력하면 교과가 정해지지 않은 칸으로 집계됩니다. 교과 목표 입력만으로는 수업이 자동 배정되지 않습니다. 학년을 선택해 상세 시수를 확인하거나 전담 수업을 배정·적용하세요.</p><a class="soft-btn" href="generator.html?year='+year+'">전담 수업 배정·적용</a></aside>' : '')+
      '<details'+(detailGrade?'':' open')+'><summary>학년 공통 연간 교과 시수</summary><p class="hint">학년을 선택하면 학기별 교과 시수를 확인할 수 있습니다. 3~6학년은 학교자율시간도 추가할 수 있습니다. 전담 수업과 학급 행사를 반영한 결과는 학급별 통합 시수에서 확인하세요.</p><div class="table-scroll" id="grade-table" tabindex="0" role="region" aria-label="학년 공통 연간 교과 시수표"></div></details></section><div id="grade-detail" tabindex="-1"></div>';
    function selectGrade(grade) {
      detailGrade=grade;
      render();
      (detailGrade ? $('grade-detail') : $('detail-grade')).focus();
    }
    $('detail-grade').onchange=event=>selectGrade(Number(event.target.value) || null);
    AcademicReview.mount($('school-review'),view,gradeContext,selectGrade,requested.get('review')==='classes');
    requested.delete('review');
    renderGradeTable();
    if(!detailGrade) return;
    const detail=gradeContext(view,plan.grades.find(row=>row.grade===detailGrade));
    detail.host=$('grade-detail');
    AcademicReport.render(detail);
  }
  function render() {
    if (month<year+'-03' || month>(year+1)+'-02') month=year+'-03';
    remember();
    const view=context(), tab=currentTab(), calendar=tab==='calendar';
    const profile=SchoolWorkspace.read(year);
    $('school-link').href='school.html?year='+year;
    $('generator-link').href='generator.html?year='+year;
    document.body.classList.toggle('school-calendar-workspace',calendar);
    $('workspace-title').textContent=titles[tab];
    updatePageTitle();
    $('workspace-description').textContent=(profile?.schoolName ? profile.schoolName+' · ' : '')+(calendar?`${year}년 3월 – ${year+1}년 2월 · 학년별 연간 수업일`:
      tab==='allocation'?`전해 ${year-1} · 당해 ${year} · 내년 ${year+1}학년도`:`${year}학년도`);
    $('calendar-totals').hidden=!calendar;
    $('calendar-totals').innerHTML=calendar?plan.grades.map(row=>`<div><small>${row.name}</small><strong>${view.school.byGradeId.get(row.id).annual.schoolDays}<span>일</span></strong></div>`).join(''):'';
    $('stamp-year').textContent=year;
    $('plan-year').innerHTML=years.map(y=>option(y,y+'학년도',y===year)).join('');
    document.querySelectorAll('[data-tab]').forEach(a=>{
      a.classList.toggle('selected',a.dataset.tab===tab);
      if(a.dataset.tab===tab) a.setAttribute('aria-current','page'); else a.removeAttribute('aria-current');
    });
    const messages=[];
    if (!plan.events.some(e=>e.type==='closed' && !String(e.id).startsWith('holiday-'))) messages.push('학교 휴업일 입력 전의 잠정 수업일수입니다. 방학 기간과 재량휴업일을 등록하세요.');
    const short=plan.grades.filter(row=>view.school.byGradeId.get(row.id).annual.schoolDays<190);
    if (!AcademicHolidays.forYear(year).length) messages.push(year+'학년도 공휴일은 달력에 직접 등록해야 시수에 반영됩니다.');
    if(short.length) messages.push('연간 수업일수 190일 미만 · '+short.map(row=>row.name).join(', '));
    $('calendar-check').hidden=!calendar || !messages.length;
    $('calendar-check').textContent=messages.join(' ');
    if(tab==='allocation') {renderAllocation(view);return;}
    if(tab==='classes') {
      AcademicClassReport.render(view,gradeContext,selectedClass,id=>{selectedClass=id;});
      return;
    }
    if(tab==='report') {renderGradeWorkspace(view);return;}
    view.host.innerHTML='<div id="calendar-surface"></div><div id="grade-overview"></div><div id="school-week-report"></div>';
    AcademicCalendar.render({...view,host:$('calendar-surface')});
    AcademicSchoolReport.renderOverview(view,$('grade-overview'));
    AcademicSchoolReport.render(view,$('school-week-report'));
  }
  function openPriorTimetable(entry) {
    const heading=entry.year+'학년도 '+entry.grade+'학년 시간표 확인';
    const saved=storedYear(entry.year);
    if(saved?.year!==entry.year || !Array.isArray(saved.events)) {
      modal(heading,'<p>이 기기에 해당 학년도의 시간표가 없습니다. 전해 칸에 학교에서 확인한 과목별 이수 시수를 입력하세요.</p>');
      return;
    }
    const previous=AcademicGrades.prepare(saved);
    const annual=E.summarize(previous,'grade-'+entry.grade).annual;
    const subjects=entry.profile.subjects.filter(s=>!s.optional || entry.targets[s.id]!=null || annual.subjects[s.id]);
    const totals=subjects.map(s=>'<tr><th scope="row">'+escape(s.name)+'</th><td>'+escape(entry.targets[s.id] ?? '미입력')+
      '</td><td>'+escape(annual.subjects[s.id] || 0)+'</td></tr>').join('');
    const pending=annual.unassigned ? '<p class="note-line">전해 시간표에 미배정 교시가 '+annual.unassigned+'차시 있습니다.</p>' : '';
    modal(heading,'<p class="hint">전해에 저장한 시간표와 학사일정으로 집계한 시수입니다. 학교의 이수 기록과 대조한 뒤 배당표의 전해 칸을 조정하세요.</p>'+
      pending+'<div class="table-scroll"><table class="data-table"><thead><tr><th scope="col">교과·과목</th><th scope="col">전해 배당</th>'+
      '<th scope="col">전해 시간표 편성</th></tr></thead><tbody>'+totals+'</tbody></table></div>');
  }
  function saveBand(view,grade,changes) {
    const storageKey=bandKey(grade,view.year);
    const source=()=>year===view.year ? plan : storedYear(view.year) || view.plan;
    function persist() {
      let record;
      try {
        record=AcademicBandAllocation.patch(read(storageKey),changes,{
          grade,year:view.year,plan:source(),pairedPlan:storedYear(view.year+(grade%2 ? 1 : -1))
        });
      } catch(error) {
        $('save-state').textContent='변경 사항 미저장';
        notify(error.message);
        return null;
      }
      try {
        localStorage.setItem(storageKey,JSON.stringify(record));
        allocationRevision++;
        $('save-state').textContent='이 기기에 저장됨';
      } catch {
        $('save-state').textContent='브라우저 저장 실패';
        notify('학년군 배당을 저장하지 못했습니다. 브라우저 저장 공간을 확인하세요.');
        return null;
      }
      return bandState(grade,source(),record);
    }
    if(navigator.locks) {
      $('save-state').textContent='저장 중';
      return navigator.locks.request(storageKey,persist);
    }
    return persist();
  }
  function openAutonomyItem(view,grade,term) {
    const index=grade%2 ? 0 : 1;
    const body=modal('학교자율시간 추가','<div data-aut-form></div><p class="aut-feedback" role="status" data-aut-feedback></p>');
    const holder=body.querySelector('[data-aut-form]');
    AcademicAutonomyEditor.editItem(holder,{
      term,feedback:body.querySelector('[data-aut-feedback]'),
      getYear:()=>bandState(grade,view.plan).years[index],
      save:(previous,value)=>saveBand(view,grade,[{scope:'autonomy',id:index===0?'first':'second',previous,value}]),
      close(message) {
        if(holder.isConnected) dialog.close();
        if(message && year===view.year) {render();notify(message);}
      }
    });
  }
  function renderAllocation(view) {
    const grades=currentCohortGrades(allocationGrade);
    const source=()=>year===view.year ? plan : storedYear(view.year) || view.plan;
    view.host.innerHTML='<div class="allocation-wrapper" id="allocation-body"></div>';
    const container=$('allocation-body');
    allocationEditor=AcademicAllocation.render(container,{
      year:view.year,grade:allocationGrade,states:grades.map(g=>bandState(g,source())),
      onPriorTimetable(){openPriorTimetable(bandState(grades[0],source()).years[0]);},
      onSelect(nextGrade) {
        allocationGrade=nextGrade;
        if(requested.has('grade')) {
          const url=new URL(location.href);
          url.searchParams.set('grade',String(nextGrade));
          history.replaceState(history.state,'',url);
        }
        renderAllocation(view);
      },
      onReload(index){return bandState(grades[index],source());},
      async onChange(index,changes) {
        const grade=grades[index],updated=await saveBand(view,grade,changes);
        if(updated && !container.isConnected && currentTab()==='allocation') {
          const active=currentCohortGrades(allocationGrade);
          const visible=active.findIndex(g=>bandKey(g,year)===bandKey(grade,view.year));
          if(visible!==-1) allocationEditor?.refreshState(visible,bandState(active[visible]));
        }
        return updated;
      }
    });
  }
  function settings() {
    const supported=year===2026 || year===2027;
    const ranges=Boolean(plan.yearRanges);
    const termControl=ranges
      ? `<label>2학기 시작일<input type="date" readonly value="${escape(plan.yearRanges.term2Start)}"></label>
        <div><button type="button" class="soft-btn" id="settings-ranges">연간 기간 설정</button></div>`
      : `<label>2학기 시작일<input id="second-term" type="date" required min="${year}-03-02" max="${E.bounds(year).end}" value="${escape(plan.secondTerm)}"></label>
        <p class="hint">여름방학이 등록되어 있으면 2학기 시작일 바로 전날까지 방학으로 반영합니다.</p>
        <div data-term-impact aria-live="polite"></div>`;
    const body=modal('학년도 설정',`<form id="term-form">${termControl}
      <p class="hint">${supported?'공휴일이 기본 등록되어 있습니다.':'이 학년도의 공휴일은 달력에서 직접 등록하세요.'} 학교의 방학과 재량휴업일은 달력에서 기간으로 등록하세요.</p>
      ${supported?'<p class="hint"><a href="https://www.kasa.go.kr/prog/plcyBrf/brief/kor/sub01_01_04/view.do?plcyBrfNo='+(year===2027?'431':'202')+'" target="_blank" rel="noopener">우주항공청 월력요항</a>'+(year===2027?' · <a href="https://astro.kasi.re.kr/life/post/calendardata" target="_blank" rel="noopener">2028년 1~2월 예비 달력자료</a>':'')+'</p>':''}
      <details><summary>수업일수 기준 및 감축 사유</summary><p class="hint">일반 초등학교의 연간 수업일수 기준은 매 학년 190일 이상입니다. 예외 적용은 학교의 결정과 보고 요건을 확인하세요. <a href="https://www.law.go.kr/lsLinkCommonInfo.do?chrClsCd=010202&amp;lsJoLnkSeq=1032860217" target="_blank" rel="noopener">초·중등교육법 시행령 제45조</a></p><label>학교의 감축 사유 (해당 시)<input id="reduction-reason" maxlength="400" value="${escape(plan.reductionReason)}"></label></details>
      <p class="error" role="alert" id="term-error"></p><div class="button-row"><button class="primary-btn">학기 설정 저장</button></div></form>`);
    function proposedTerm() {
      const next=AcademicPeriods.propose(plan,'term2',{start:$('second-term').value});
      const error=next.error || AcademicYearEnd.validate(next.plan);
      $('term-error').textContent=error || '';
      return error ? null : next.plan;
    }
    if(!ranges) $('second-term').onchange=()=>{
      const output=body.querySelector('[data-term-impact]');
      AcademicImpact.render(context(),output,proposedTerm());
    };
    body.querySelector('#term-form').onsubmit=e=>{
      e.preventDefault();
      const previous=plan;
      if (!ranges) {
        const next=proposedTerm();
        if(!next) return;
        plan=next;
      }
      plan={...plan,reductionReason:$('reduction-reason').value.trim()};
      if (changed({onSaveFailure(){plan=previous;}})) dialog.close();
    };
    if (ranges) {
      const button=$('settings-ranges'), reason=$('reduction-reason');
      const reasonChanged=()=>reason.value.trim()!==(plan.reductionReason || '');
      reason.oninput=()=>{button.textContent=reasonChanged()?'사유 저장 후 연간 기간 설정':'연간 기간 설정';};
      button.onclick=()=>{
        if (reasonChanged()) {
          const previous=plan;
          plan={...plan,reductionReason:reason.value.trim()};
          if (!save()) {plan=previous;return;}
        }
        dialog.close();openRanges('term2');
      };
    }
  }
  function focusPeriodEditor() {
    const editor=$('period-editor');
    if (!editor || editor.hidden) return false;
    const target=editor.querySelector('h3[tabindex], input:not([disabled]), button:not([disabled])');
    target?.focus();
    editor.scrollIntoView({block:'nearest'});
    return true;
  }
  function openRanges(stage) {
    if (focusPeriodEditor()) return;
    const open=()=>AcademicCalendar.editRanges({...context(),host:$('calendar-surface')},stage);
    if (currentTab()==='calendar') open();
    else {
      window.addEventListener('hashchange', open, {once:true});
      location.hash='calendar';
    }
  }
  const compactNav = matchMedia('(max-width:800px)');
  function showNav(open, focusTarget) {
    const side=$('side');
    side.classList.toggle('open',open);
    side.inert=compactNav.matches && !open;
    $('nav-scrim').hidden=!open;
    $('nav-toggle').setAttribute('aria-expanded',String(open));
    document.querySelector('.main-shell').inert=open;
    document.querySelector('.jb-mast').inert=open;
    document.querySelector('.skip').inert=open;
    if (open) (side.querySelector('[aria-current="page"]') || side.querySelector('a')).focus();
    else focusTarget?.focus({preventScroll:true});
  }
  compactNav.addEventListener('change',()=>showNav(false));
  showNav(false);
  $('nav-toggle').onclick=()=>showNav(true);
  $('nav-scrim').onclick=()=>showNav(false,$('nav-toggle'));
  $('side').addEventListener('click',e=>{
    if (compactNav.matches && e.target.closest('a')) showNav(false,$('workspace'));
  });
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape' && $('side').classList.contains('open')) showNav(false,$('nav-toggle'));
  });
  function resetCalendar(){AcademicCalendar.showYear();}
  $('side').querySelector('[data-tab="calendar"]').addEventListener('click',()=>{if(currentTab()==='calendar'){resetCalendar();render();}});
  $('plan-year').onchange=e=>{
    if (focusPeriodEditor()) {e.target.value=String(year);return;}
    year=Number(e.target.value);
    SchoolWorkspace.selectYear(year);
    {
      const url=new URL(location.href);
      url.searchParams.set('year',String(year));
      url.searchParams.delete('class');
      url.searchParams.delete('term');
      if (currentTab()==='allocation') url.searchParams.set('grade',String(allocationGrade));
      else url.searchParams.delete('grade');
      history.replaceState(history.state,'',url);
    }
    plan=loadPlan();month=year+'-03';detailGrade=null;reportTerm=0;selectedClass='';cachedSchool=null;resetCalendar();render();
  };
  $('school-hours').onclick=()=>{if (!focusPeriodEditor()) AcademicSchoolHours.open(context());};
  $('adjustment-period').onclick=()=>{
    if(focusPeriodEditor()) return;
    const selected=currentTab()==='calendar' && AcademicCalendar.selectedDate();
    const date=selected && selected.startsWith(month) ? selected : month+'-01';
    AcademicAdjustmentEditor.open(context(),{date});
  };
  $('plan-settings').onclick=()=>{if (!focusPeriodEditor()) settings();};
  $('annual-ranges').onclick=()=>openRanges('term1');
  function exportOptions(view) {
    const tab=currentTab();
    return {gradeContext,
      bandStates:lower=>currentCohortGrades(lower).map(g=>bandState(g,view.plan)),
      classId:tab==='classes' ? document.querySelector('[data-class-picker]')?.value : null,
      grade:tab==='allocation' ? allocationGrade : detailGrade,
      type:{calendar:'schoolPlan',report:'subjects',allocation:'office7',classes:'classes'}[tab]
    };
  }
  function openExports() {
    const view=context();
    const current=session.watchExports(plan.grades.flatMap(({grade})=>bandSources(grade)));
    view.canExport=()=>{
      if (pendingRefresh) return false;
      if (current()) return true;
      warnExternalChange(editingSurface());
      return false;
    };
    AcademicExports.open(view,exportOptions(view));
  }
  $('export').onclick=openExports;
  function openLinkedExports() {
    if(location.hash!=='#export') return;
    const page=new URL(location.href);
    page.hash='calendar';
    history.replaceState(history.state,'',page);
    openExports();
  }
  window.addEventListener('beforeprint',()=>{
    const view=context(), host=$('print-content');
    try {
      const report=AcademicExports.printReport(view,exportOptions(view));
      if (!report) {host.textContent='출력할 자료가 없습니다.';return;}
      AcademicReport.printData(report,host,escape);
      if (report.tables[0].office?.caption || report.tables[0].office?.standalone) return;
      const logo=document.createElement('img');
      logo.className='print-brand';logo.src='jjabom-logo.svg';logo.alt='짜봄';logo.width=72;logo.height=24;
      const heading=document.createElement('h1');
      heading.textContent=report.title;
      (host.querySelector('.print-section') || host).prepend(logo,heading);
    } catch (failure) {host.textContent=failure.message || '출력할 자료를 확인하세요.';}
  });
  $('print-plan').onclick=()=>{
    openExports();
    const form=$('dialog-body').querySelector('form');
    (form.querySelector('[data-print]:enabled') || form.elements.namedItem('document')).focus();
  };
  window.addEventListener('hashchange',()=>{
    if(currentTab()==='calendar' && !openingReportDate)resetCalendar();
    const focus=openingReportDate ? '.ac-calendar .is-selected' : focusAfterNavigation;
    openingReportDate=false;focusAfterNavigation='';
    render();refreshWhenIdle();openLinkedExports();
    if(focus)document.querySelector(focus)?.focus();
    else window.scrollTo(0,0);
  });
  window.addEventListener('storage',e=>{
    if(e.key?.startsWith('sigan.academic.band.v1.')) allocationRevision++;
    const affected=grade=>bandSources(grade).includes(e.key);
    const editor=editingSurface();
    if(editor && (session.affected(e.key) || plan.grades.some(row=>affected(row.grade)))) {
      warnExternalChange(editor);
      return;
    }
    if(session.affected(e.key)){
      pendingRefresh=true;
      refreshWhenIdle();
    } else if(['allocation','report','classes'].includes(currentTab())) {
      const grades=currentTab()==='allocation' ? currentCohortGrades(allocationGrade) : plan.grades.map(row=>row.grade);
      if(currentTab()==='allocation') {
        grades.forEach((grade,index)=>{if(affected(grade)) allocationEditor?.refreshState(index,bandState(grade));});
      } else if(grades.some(affected)) render();
    }
  });
  icons(document);
  render();openLinkedExports();
})();
