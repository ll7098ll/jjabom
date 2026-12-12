(() => {
  'use strict';

  function classContext(view, gradeContext, cls) {
    const grade = view.plan.grades.find(row => Number(row.grade) === Number(cls.grade));
    const base = gradeContext(view, grade);
    const summary = view.getProjector().summarize(cls);
    const subjects = new Map(base.subjects.map(subject => [subject.id, subject]));
    const addSubject = lesson => {
      if (lesson?.subjectId && !subjects.has(lesson.subjectId)) {
        subjects.set(lesson.subjectId,{id:lesson.subjectId,name:lesson.subjectName || lesson.subjectId});
      }
    };
    for (const day of summary.days) {
      day.lessons.forEach(addSubject);
      for (const impact of day.impacts || []) addSubject(impact.lesson);
    }
    return {...base, cls:{...grade,...view.plan.classPlans?.[cls.id],...cls}, summary,
      subjects:[...subjects.values()], classProjection:true};
  }

  function overview(view) {
    const projection = view.getProjector();
    const rows = (view.plan.schoolClasses || []).map(cls => {
      const {terms,annual} = projection.summarize(cls);
      return [cls.name,...[...terms,annual].flatMap(t => [t.schoolDays,t.periods,t.specialistPeriods]),annual.unassigned];
    });
    return {title:'학급별 통합 시수',sheetName:'학급별 통합 시수',subtitle:view.year+'학년도 · 전담은 운영 시수에 포함',
      headers:['학급',...['1학기','2학기','연간'].flatMap(t=>[t+' 수업일',t+' 운영',t+' 전담']),'연간 미배정'],
      widths:[20,11,11,11,11,11,11,11,11,11,14],rows};
  }

  function impactTable(ctx) {
    const names = new Map(ctx.subjects.map(s => [s.id,s.name]));
    const teachers = new Map((ctx.plan.teachers || []).map(t => [t.id,t.name]));
    const rows = [];
    for (const day of ctx.summary.days) {
      for (const change of day.impacts || []) {
        const lesson = change.lesson || {};
        rows.push([day.date,change.period,lesson.subjectName || names.get(lesson.subjectId) || lesson.title || '미배정',
          teachers.get(lesson.teacherId) || lesson.teacherId || '—',change.reason]);
      }
    }
    const title = ctx.cls.name+' 전담 변동 내역';
    return {title,sheetName:title,subtitle:ctx.year+'학년도 · 날짜별 전담 배정 변동',
      headers:['날짜','교시','예정 수업','교사','사유'],widths:[18,9,26,17,43],rows};
  }

  function withoutClassEvents(view, classId) {
    return view.getProjector({...view.plan,events:view.plan.events.filter(event=>event.scope!=='class' || event.target!==classId)});
  }

  function dayDifference(before, after) {
    const balance=new Map();
    for(const [day,direction] of [[before,-1],[after,1]]) for(const cell of day.lessons) {
      const label=cell.subjectName || cell.subjectId || '미배정';
      balance.set(label,(balance.get(label) || 0)+direction);
    }
    const changes=[...balance].filter(([,delta])=>delta).map(([label,delta])=>label+' '+(delta>0?'+':'')+delta+'차시');
    return '운영 '+before.lessons.length+' → '+after.lessons.length+'차시 · '+(changes.join(', ') || '교과별 시수 변화 없음');
  }

  function tables(view,gradeContext,cls) {
    const ctx = classContext(view,gradeContext,cls);
    const changes = impactTable(ctx);
    return [AcademicReport.gradeDocumentTable(ctx,'subjects'),AcademicReport.gradeDocumentTable(ctx,'days'),
      ...(changes.rows.length ? [changes] : [])];
  }

  function periodSubjects(view,gradeContext,cls,term) {
    return AcademicReport.periodSubjectTable(classContext(view,gradeContext,cls),term);
  }

  function resourceTable(view) {
    const projection = view.getProjector();
    const resources = new Map();
    const names = {teacherId:new Map((view.plan.teachers || []).map(item=>[item.id,item.name])),
      roomId:new Map((view.rooms || []).map(item=>[item.id,item.name]))};
    for (const cls of view.plan.schoolClasses || []) {
      for (const day of projection.summarize(cls).days) for (const cell of day.lessons) {
        for (const [field,role] of [['teacherId','교사'],['roomId','특별실']]) {
          if (!cell[field]) continue;
          const key = role+'/'+cell[field];
          if (!resources.has(key)) resources.set(key,{role,name:names[field].get(cell[field]) || cell[field],terms:[new Set(),new Set()]});
          resources.get(key).terms[day.term-1].add(day.date+'/'+cell.period);
        }
      }
    }
    return {title:'교사·특별실 편성 시수',sheetName:'교사·특별실 편성 시수',subtitle:view.year+'학년도 · 날짜·교시별 집계',
      headers:['구분','이름','1학기','2학기','연간'],widths:[16,32,16,16,16],
      rows:[...resources.values()].map(({role,name,terms})=>[role,name,terms[0].size,terms[1].size,terms[0].size+terms[1].size])};
  }

  function render(view,gradeContext,selected,onSelect) {
    const {host,escape,year} = view;
    const classes = view.plan.schoolClasses || [];
    if (!classes.length) {
      host.innerHTML='<section class="workspace-card"><h2>학급별 시수</h2><p>학교 기본정보에 학급을 입력하면 반별 수업일과 교과·전담 시수를 확인할 수 있습니다.</p><a class="soft-btn" href="school.html?year='+year+'">학교 기본정보 열기</a></section>';
      return;
    }
    const cls = classes.find(row=>row.id===selected) || classes[0];
    const ctx = classContext(view,gradeContext,cls);
    const terms = [1,2].filter(term=>view.timetableForTerm(term));
    const state = terms.length ? terms.map(term=>term+'학기').join('·')+' 전담시간표 적용' : '학사일정과 기본시간표로 계산 중 · 전담시간표 적용 전';
    host.innerHTML='<section class="workspace-card"><div class="panel-heading"><div><h2>'+year+'학년도 '+escape(cls.name)+' 통합 시수</h2><p class="hint">'+state+'</p></div>'+
      '<div class="button-row"><label>학급 <select data-class-picker>'+classes.map(item=>view.option(item.id,item.name,item.id===cls.id)).join('')+'</select></label>'+
      '<button class="soft-btn" type="button" data-exchange>이 학급 교시 교환</button></div></div>'+
      '<dl class="class-totals">'+[...ctx.summary.terms,ctx.summary.annual].map((total,i)=>'<div><dt>'+['1학기','2학기','연간'][i]+'</dt><dd><strong>'+total.periods+'차시</strong><span>수업 '+total.schoolDays+'일 · 전담 '+total.specialistPeriods+'차시</span></dd></div>').join('')+'</dl></section>'+
      '<div data-class-dates></div><div data-impact-list></div><div data-class-subjects></div><details class="workspace-card" data-resources><summary>전교 교사·특별실별 편성 시수</summary><div></div></details>';
    host.querySelector('[data-class-picker]').onchange=event=>{
      onSelect(event.target.value);
      render(view,gradeContext,event.target.value,onSelect);
      host.querySelector('[data-class-picker]').focus({preventScroll:true});
    };
    host.querySelector('[data-exchange]').onclick=()=>AcademicClassExchange.open(view,cls);
    const resourcePanel=host.querySelector('[data-resources]');
    resourcePanel.ontoggle=()=>{
      const grid=resourcePanel.querySelector('div');
      if(!resourcePanel.open || grid.childNodes.length) return;
      const table=resourceTable(view);
      grid.innerHTML=table.rows.length ? '<div class="table-scroll"><table class="data-table"><thead><tr>'+
        table.headers.map(value=>'<th scope="col">'+escape(value)+'</th>').join('')+'</tr></thead><tbody>'+
        table.rows.map(row=>'<tr>'+row.map(value=>'<td>'+escape(value)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>' :
        '<p>학급 수업에 배정된 담당 교사와 특별실이 없습니다.</p>';
    };
    const days=ctx.summary.days.filter(day=>day.events.some(event=>event.scope==='class' && event.target===cls.id));
    if(days.length) {
      const baseline=withoutClassEvents(view,cls.id);
      const target=host.querySelector('[data-class-dates]');
      target.innerHTML='<section class="workspace-card"><h3>날짜별 학급 일정과 시수 변동</h3><div class="table-scroll"><table class="data-table"><thead><tr><th scope="col">날짜</th><th scope="col">학급 일정</th><th scope="col">학급 일정 반영 전 → 후</th></tr></thead><tbody>'+
        days.map(day=>'<tr><th scope="row"><button type="button" class="link-btn" data-class-date="'+day.date+'">'+day.date+'</button></th><td>'+
          day.events.filter(event=>event.scope==='class' && event.target===cls.id).map(event=>escape(event.title)).join(' · ')+'</td><td>'+
          escape(dayDifference(baseline.resolveDay(cls,day.date),day))+'</td></tr>').join('')+'</tbody></table></div></section>';
      target.onclick=event=>{const button=event.target.closest('[data-class-date]');if(button)view.openDate(button.dataset.classDate);};
    }
    const changes = impactTable(ctx);
    if (changes.rows.length) {
      const target = host.querySelector('[data-impact-list]');
      target.innerHTML='<details class="workspace-card"><summary>전담 수업 변동 내역 ('+changes.rows.length+'건)</summary><div class="table-scroll"><table class="data-table"><thead><tr>'+
        changes.headers.map(name=>'<th scope="col">'+escape(name)+'</th>').join('')+'</tr></thead><tbody>'+
        changes.rows.map(([date,...cells])=>'<tr><th scope="row"><button type="button" class="link-btn" data-impact-date="'+date+'">'+date+'</button></th>'+
          cells.map(cell=>'<td>'+escape(cell)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div></details>';
      target.onclick=event=>{
        const button=event.target.closest('[data-impact-date]');
        if(button) view.openDate(button.dataset.impactDate);
      };
    }
    AcademicReport.render({...ctx,host:host.querySelector('[data-class-subjects]')});
  }

  const api={render,overview,tables,periodSubjects,resourceTable,impactTable,withoutClassEvents,dayDifference,classContext};
  globalThis.AcademicClassReport=api;
  if(typeof module!=='undefined' && module.exports) module.exports=api;
})();
