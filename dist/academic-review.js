(() => {
  'use strict';

  const types={unassigned:'미배정',short:'부족',over:'초과',missing:'목표 미입력',invalid:'목표 확인'};
  function inspect(ctx,term=0) {
    const totals=term ? ctx.summary.terms[term-1] : ctx.summary.annual;
    const issues=[];
    if (totals.unassigned) issues.push({kind:'unassigned',text:totals.unassigned+'차시'});
    for (const {subject,planned,goals,invalid} of AcademicReport.subjectHours(ctx)) {
      const goal=goals[term], count=planned[term];
      if (invalid) issues.push({kind:'invalid',text:subject.name+' 1학기 목표 '+goals[1]+' > 연간 '+goals[0]});
      if (invalid && term===2) continue;
      if (goal==null) {
        issues.push({kind:'missing',text:subject.name+' (편성 '+count+')'});
      } else if (count!==goal) {
        const delta=count-goal;
        issues.push({kind:delta<0?'short':'over',text:subject.name+' '+Math.abs(delta)+'차시 ('+count+'/'+goal+')'});
      }
    }
    return {id:ctx.cls.id,name:ctx.cls.name,grade:ctx.cls.grade,periods:totals.periods,issues};
  }

  function mount(host,view,gradeContext,selectGrade,openClasses=false) {
    const {escape,plan}=view;
    const classes=plan.schoolClasses || [];
    host.innerHTML='<details class="ar-review"><summary>전교 시수 점검 <span data-review-summary></span></summary>'+
      '<div class="ar-filters"><label>대상 <select data-review-scope><option value="grade">학년 공통</option>'+
      '<option value="class">학급별 통합</option></select></label>'+
      '<label>기간 <select data-review-term><option value="0">연간</option><option value="1">1학기</option><option value="2">2학기</option></select></label>'+
      '<label>점검 항목 <select data-review-kind><option value="">전체 항목</option>'+
      Object.entries(types).map(([id,label])=>'<option value="'+id+'">'+label+'</option>').join('')+
      '</select></label></div><p class="hint" data-review-hint></p><div data-review-results></div></details>';
    const find=selector=>host.querySelector(selector);
    const scope=find('[data-review-scope]'), term=find('[data-review-term]'), kind=find('[data-review-kind]');
    term.value=String(view.reportTerm || 0);
    if (openClasses) {
      scope.value='class';
      find('details').open=true;
    }
    const results=find('[data-review-results]');
    const gradeContexts=plan.grades.map(grade=>gradeContext(view,grade));
    let classContexts;
    function draw() {
      const byClass=scope.value==='class';
      const period=Number(term.value);
      if (byClass && !classContexts) {
        classContexts=classes.map(cls=>AcademicClassReport.classContext(view,gradeContext,cls));
      }
      const source=byClass ? classContexts : gradeContexts;
      const unit=byClass ? '학급' : '학년';
      const rows=source.map(ctx=>inspect(ctx,period));
      const visible=rows.filter(row=>row.issues.some(issue=>!kind.value || issue.kind===kind.value));
      find('[data-review-summary]').textContent=source.length ?
        (kind.value ? types[kind.value]+' · ' : '')+visible.length+' / '+source.length+'개 '+unit+' 확인 필요' : '등록된 학급 없음';
      const applied=byClass ? [1,2].filter(t=>(!period || period===t) && view.timetableForTerm(t)) : [];
      const note=byClass ? '학급별 행사와 '+(applied.length ? applied.join('·')+'학기에 적용한 전담 수업을' : '기본시간표를')+' 반영합니다. ' :
        '학년 공통 배정 기준입니다. 반별 행사와 전담 수업은 학급별 통합에서 확인하세요. ';
      find('[data-review-hint]').textContent=note+'부족·초과 옆 괄호는 편성/목표 차시입니다.'+
        (period ? ' 2학기 목표는 연간에서 1학기 목표를 빼서 계산합니다.' : '');
      if (!source.length) {
        results.innerHTML='<a class="soft-btn" href="school.html?year='+view.year+'">학교 기본정보에서 학급 등록</a>';
        return;
      }
      if (!visible.length) {
        results.textContent=kind.value ? '이 항목에 해당하는 '+unit+'이 없습니다.' : '선택한 기간에 확인할 항목이 없습니다.';
        return;
      }
      results.innerHTML='<div class="ar-list" tabindex="0" role="region" aria-label="시수 점검 결과">'+
        visible.map((row,index)=>{
          const lines=Object.entries(types).flatMap(([id,label])=>{
            if (kind.value && kind.value!==id) return [];
            const items=row.issues.filter(issue=>issue.kind===id);
            return items.length ? ['<div><b>'+label+'</b><span>'+items.map(item=>escape(item.text)).join(' · ')+'</span></div>'] : [];
          });
          return '<div class="ar-row"><button class="link-btn" type="button" data-review-open="'+index+'">'+escape(row.name)+
            '<small>시수표 보기</small></button><div>'+lines.join('')+'</div></div>';
        }).join('')+'</div>';
      results.onclick=event=>{
        const button=event.target.closest('[data-review-open]');
        if (!button) return;
        const row=visible[Number(button.dataset.reviewOpen)];
        view.selectReportTerm(period);
        if (byClass) view.openClass(row.id);
        else selectGrade(row.grade);
      };
    }
    for (const select of [scope,term,kind]) select.onchange=draw;
    draw();
  }
  const api={mount,inspect};
  globalThis.AcademicReview=api;
  if (typeof module!=='undefined' && module.exports) module.exports=api;
})();
