(() => {
  'use strict';

  const guides={
    calendar:['경기도교육청 학사일정 예시','https://www.goe.go.kr/resource/goe/na/bbs_1943/2026/03/10fdafbb-10dd-4937-a41c-44814ca6d72f.pdf#page=73'],
    hours:['충북교육청 수업일수·요일별 시수·행사 배당 예시','https://www.cbe.go.kr/upload/dept-19/na/bbs_1437/2025/12/B46A056C-593D-C2E0-E65C-9E1B8AB7698D.pdf#page=33'],
    curriculum:['경기도교육청 학년군 시수 배당 예시','https://www.goe.go.kr/resource/goe/na/bbs_2675/2025/12/f54a3f12-2fbe-4fba-9013-646df1a199a9.pdf#page=15']
  };

  const files = globalThis.DocumentFiles || require('./document-files.js');
  const cleanName = files.filename;

  function statusNote(plan, term) {
    const flow = AcademicPeriods.flow(plan);
    const breaks = [['여름방학', flow.summerBreak]];
    if (term !== 1) breaks.push(['겨울방학', flow.winterBreak]);
    const missing = breaks.filter(([, range]) => !range.start || !range.end).map(([name]) => name);
    return missing.length ? '잠정 자료 · '+missing.join('·')+' 기간 미입력: 수업일수와 운영 시수는 확정 전입니다.' : '';
  }
  function withPlanStatus(tables, plan, term) {
    const note = statusNote(plan,term);
    return note ? tables.map(table => ({...table, subtitle:[table.subtitle, note].filter(Boolean).join(' · ')})) : tables;
  }

  function catalog(view,gradeContext,bandStates) {
    const T=AcademicExportTables, R=AcademicReport;
    const grades=view.plan.grades;
    const detail=row=>gradeContext(view,row);
    const file=(value,label,title,build)=>({value:String(value),label,title:view.year+'학년도 '+title,build});
    const school=(title,build)=>[file('school','전교',title,build)];
    const byGrade=(title,build,rows=grades)=>rows.map(row=>file(row.grade,row.name,row.name+' '+title,term=>build(detail(row),term)));
    const item=(id,label,guide,targets)=>({id,label,guide:guides[guide],targets});
    const periods=view.plan.events.filter(e=>e.category==='adjustmentPeriod').sort((a,b)=>a.start.localeCompare(b.start));
    const adjustments=periods.map((e,i)=>file(e.id,e.start+' ~ '+(e.end || e.start)+' · '+e.title,
      '조정기·단축기 '+String(i+1)+' '+e.start+' '+e.title,()=>T.adjustments(view,e.id)));
    if(!adjustments.length) adjustments.push(file('','작성용 빈 서식','조정기·단축기 작성용 서식',()=>T.adjustments(view)));
    else if(adjustments.length>1) adjustments.unshift(file('','등록 기간 전체','조정기·단축기 전체',()=>T.adjustments(view)));
    const weekly=[file('','연간 전체','학년별 주간 시수',()=>T.weekly(view))];
    const bounds=view.E.bounds(view.year);
    for(let monday=view.E.mondayOf(bounds.start);monday<=bounds.end;monday=AcademicPeriods.offset(monday,7)) {
      const start=monday<bounds.start ? bounds.start : monday;
      const last=AcademicPeriods.offset(monday,6);
      const end=last>bounds.end ? bounds.end : last;
      const week=monday;
      weekly.push(file(week,start+' ~ '+end,'학년별 주간 시수 '+start,()=>T.weekly(view,week)));
    }
    const allocations=[1,3,5].map(lower=>{
      const label=lower+'~'+(lower+1)+'학년군';
      return file(lower,label,label+' 교육과정 시간 배당표',()=>{
        const states=bandStates(lower);
        return [R.threeYearTable(view.year,states),...states.map(s=>R.bandGoalTable(s))];
      });
    });
    const events=ctx=>[R.gradeDocumentTable(ctx,'events'),R.eventPeriodTable(ctx)].filter(Boolean);
    const officeDoc = (number, name, targets) => {
      const caption = '[자료 '+number+'] '+name;
      return {id:'office'+number, label:caption, targets:targets.map(target => ({...target,
        build:() => target.build().map(table => {
          const subtitle = number === 7 && view.schoolName ? view.schoolName+' · '+table.subtitle : table.subtitle;
          return {...table, subtitle, office:{orientation:'portrait', ...table.office, caption}};
        })
      }))};
    };
    const officeBands = [1,3,5].map(lower => {
      const label = lower+'~'+(lower+1)+'학년군';
      return file(lower,label,'[자료 7] '+label+' 시간 배당',() => [
        AcademicOfficeAllocation.standards(view.year), ...bandStates(lower).map(state => AcademicOfficeAllocation.cohort(state,view.year))]);
    });
    const forSchoolPlan = (grid,showSchool=true) => ({...grid,
      subtitle:[showSchool ? view.schoolName : '',grid.subtitle || view.year+'학년도'].filter(Boolean).join(' · '),
      office:{orientation:'portrait',...grid.office,standalone:true}});
    const planTitle = '학교 교육과정 편성·운영 본문';
    const schoolPlan = (extras = []) => {
      const {structure,cohort} = AcademicOfficeAllocation;
      const [first,...rest] = [structure(view.year),
        ...[1,3,5].flatMap(lower=>bandStates(lower).map(state=>cohort(state,view.year))
          .sort((a,b)=>a.title.localeCompare(b.title,'ko'))),
        ...AcademicOfficeCalendar.schoolPlan({...view,schoolName:''})];
      const prefix = view.schoolName ? view.schoolName+' · ' : '';
      return [forSchoolPlan(first),...rest.map(grid=>forSchoolPlan(grid,false)),
        ...extras.map(grid=>prefix && grid.subtitle.startsWith(prefix) ?
          {...grid,subtitle:grid.subtitle.slice(prefix.length)} : grid)].map(grid=>({
        ...grid,office:{flow:true,...grid.office}
      }));
    };
    const supplementary = [
      ['bell','일일 교육활동 시정표',()=>AcademicPlanForms.bell(view)],
      ['creative','창의적 체험활동 영역별 운영 계획',()=>AcademicPlanForms.creative(view)],
      ['events','학교 행사·체험학습 계획',()=>AcademicPlanForms.events(view)],
      ['cross','범교과 학습 주제별 시수 확보 계획',()=>AcademicPlanForms.cross(view)],
      ['autonomy','학교자율시간 운영 계획',()=>AcademicPlanForms.autonomy(view,grades.filter(row=>row.grade>=3).map(detail))]
    ].map(([id,label,build]) => ({...item('plan-'+id,label,'curriculum',school(label,()=>[build()])),editor:id}));
    function filledSupplementary() {
      return supplementary.flatMap(doc=>{
        const [grid] = doc.targets[0].build();
        if (doc.editor==='events') grid.rows = grid.rows.filter(row=>row[3] || row[4]);
        const hasContent = doc.editor==='creative' ? grid.rows.some(row=>row[2]) :
          grid.rows.some(row=>row.some(cell=>cell!=='' && cell!=null));
        return hasContent ? [grid] : [];
      });
    }
    return [
      item('schoolPlan',planTitle+' 묶음','curriculum',[
        file('all','작성한 선택 서식 포함',planTitle,()=>schoolPlan(filledSupplementary())),
        file('school','공통 본문',planTitle,()=>schoolPlan()),
      ]),
      item('termPlan','학기별 주별 운영표 (학교 교육계획서용)','hours',
        [1,2].map(term=>({...file(term,term+'학기',term+'학기 주별 교육과정 운영표',
          ()=>[AcademicOfficeCalendar.termPlan(view,term)]),term}))),
      {...item('gradeWeeklyPlan','학년별 주간 시수 확보 계획 (교과·창체)','hours',
        grades.map(row=>file(row.grade,row.name,row.name+' 주간 시수 확보 계획',term=>AcademicPlanForms.weekly(view,row.grade,term)))),editor:'weekly'},
      ...supplementary,
      officeDoc(7,'학년별 시간 배당',officeBands),
      officeDoc(8,'주요 학사일정 및 수업 일수, 수업 시간 배당 계획',
        school('[자료 8] 주요 학사일정 및 수업 일수, 수업 시간 배당 계획',()=>AcademicOfficeCalendar.overview(view))),
      officeDoc(9,'연간 교육과정 운영 계획',school('[자료 9] 연간 교육과정 운영 계획',()=>AcademicOfficeCalendar.annual(view))),
      item('classes','학급별 통합 시수','hours',[
        file('school','전교 학급 비교','학급별 통합 시수',()=>{
          if (!view.plan.schoolClasses?.length) throw new Error('학교 기본정보에서 학급을 먼저 등록하세요.');
          const resources = AcademicClassReport.resourceTable(view);
          return [AcademicClassReport.overview(view),...(resources.rows.length ? [resources] : [])];
        }),
        ...(view.plan.schoolClasses || []).map(cls=>file(cls.id,cls.name,cls.name+' 통합 시수',term=>
          term == null ? AcademicClassReport.tables(view,gradeContext,cls) : [AcademicClassReport.periodSubjects(view,gradeContext,cls,term)]))
      ]),
      item('calendar','연간 학사일정표','calendar',school('연간 학사일정표',()=>T.calendar(view))),
      item('ranges','학기·방학·학년말 일정','calendar',school('학기·방학·학년말 일정',()=>T.ranges(view))),
      item('days','수업일수·운영 시수표','hours',[
        file('school','전교','전교 수업일수·운영 시수표',()=>[T.monthlyTotals(view),T.monthlyTotals(view,'periods'),
          AcademicSchoolReport.tables(view).weeklyDays]),
        ...byGrade('월별 수업일수·시수표',ctx=>[R.gradeDocumentTable(ctx,'days')])]),
      item('weekly','학년별 주간 시수 (요일별 운영 교시)','hours',weekly),
      item('adjustments','조정기·단축기 운영표','hours',adjustments),
      item('events','학교 행사·일정표 (교시 배당)','hours',[
        file('school','전교','전교 행사·일정표',()=>[
          AcademicSchoolReport.tables(view).events,
          ...grades.map(row=>R.eventPeriodTable(detail(row))).filter(Boolean)]),
        ...byGrade('행사별 시수표',events)]),
      item('allocation','교육과정 시간 배당표','curriculum',allocations),
      item('subjects','교과별 시수표','curriculum',byGrade('교과별 시수표',(ctx,term)=>[
        term == null ? R.gradeDocumentTable(ctx,'subjects') : R.periodSubjectTable(ctx,term)
      ])),
      item('autonomy','학교자율시간 편성표','curriculum',byGrade('학교자율시간 편성표',ctx=>[R.gradeDocumentTable(ctx,'autonomy')],grades.filter(row=>row.grade>=3)))
    ];
  }

  function officeStyle(table) {
    return table.office ? table : {...table, office:{orientation:table.headers.length > 7 ? 'landscape' : 'portrait'}};
  }

  function report(target,term) {
    const tables=target.build(term).map(officeStyle);
    if(!tables.length) throw new Error('출력할 표가 없습니다.');
    const period=term == null ? '' : ' · '+['연간','1학기','2학기'][term];
    return {title:cleanName(target.title+period),tables};
  }
  function downloadTables(title,tables,format='hwpx') {
    const data = {title:cleanName(title),tables:tables.map(officeStyle)};
    files.download(files.create(data,format),data.title+'.'+format);
  }

  let preview = null;

  // Each grade's weekly plan includes an annual total even for a single term.
  function statusTerm(doc, target, term) {
    return doc.id === 'gradeWeeklyPlan' ? undefined : target.term ?? term;
  }

  function listDocuments(view, {gradeContext,bandStates}) {
    const items = catalog(view,gradeContext,bandStates);
    const subjects = items.find(item => item.id === 'subjects');
    const gradeTargets = [...subjects.targets];
    subjects.targets.unshift({value:'school',label:'전체 학년',title:view.year+'학년도 전체 학년 '+subjects.label,
      build:term=>gradeTargets.flatMap(target=>target.build(term))});
    return items.map(doc => ({...doc, targets:doc.targets.map(target => ({...target,
      build:term => withPlanStatus(target.build(term), view.plan, statusTerm(doc,target,term))}))}));
  }

  function groups(view, options) {
    const result = new Map();
    for (const doc of listDocuments(view, options)) {
      const group = ['schoolPlan','termPlan','gradeWeeklyPlan'].includes(doc.id) ? '학교 교육계획서' :
        doc.id.startsWith('plan-') ? '학교별 선택 서식' :
        doc.id.startsWith('office') ? '교육청 참고 서식' : '편성·운영 확인 자료';
      if (!result.has(group)) result.set(group,[]);
      result.get(group).push(doc);
    }
    return result;
  }

  function defaultTarget(doc, {grade,classId,term,target}) {
    if (target) return doc.targets.find(item=>item.value===String(target)) || doc.targets[0];
    if (doc.id==='termPlan') return doc.targets[term===2 ? 1 : 0];
    let value = grade;
    if (doc.id === 'classes') value = classId;
    if ((doc.id === 'allocation' || doc.id === 'office7') && grade) value = grade % 2 ? grade : grade-1;
    return doc.targets.find(target=>target.value === String(value)) || doc.targets[0];
  }

  function hasPeriod(doc,target) {
    return ['subjects','gradeWeeklyPlan'].includes(doc.id) || (doc.id === 'classes' && target.value !== 'school');
  }

  function printReport(view, options) {
    if (preview?.form.isConnected && preview.dialog.open) return preview.report();
    const doc = listDocuments(view,options).find(item=>item.id === options.type);
    const target = defaultTarget(doc,{term:view.reportTerm,...options});
    return report(target,hasPeriod(doc,target) ? view.reportTerm : undefined);
  }

  function open(view, options) {
    const sections = groups(view,options);
    const documents = [...sections.values()].flat();
    const body = view.modal('출력·내보내기',`<form class="ae-export-form">
      <p class="note-line" data-plan-status hidden></p>
      <div class="ae-filters"><label>자료<select name="document">${[...sections].map(([label,items])=>'<optgroup label="'+label+'">'+
        items.map(item=>view.option(item.id,item.label,item.id===options.type)).join('')+'</optgroup>').join('')}</select></label>
      <label>대상<select name="target"></select></label><label data-period hidden>기간<select name="period">
      <option value="all">연간·두 학기 전체</option><option value="0">연간 합계</option><option value="1">1학기</option><option value="2">2학기</option></select></label></div>
      <button class="outline-btn" type="button" data-edit-plan-form hidden>학교 자료 입력</button>
      <div class="ae-plan-editor" data-plan-editor hidden></div>
      <div class="ae-preview"><div class="ae-preview-head"><h3>미리보기</h3><label data-sheet-label hidden>표 선택 <select name="sheet"></select></label></div>
      <p data-file-name aria-live="polite"></p><div class="ae-proof" tabindex="0" role="region" aria-label="선택한 자료 미리보기"></div></div>
      <details class="ae-additional" data-table-selection hidden><summary>묶음에 넣을 표 선택</summary>
        <div class="ae-table-choices" role="group" aria-label="내보낼 표">
          <div class="ae-selection-actions">
            <button class="outline-btn" type="button" data-check-all>전체 선택</button>
            <button class="outline-btn" type="button" data-uncheck-all>전체 해제</button>
          </div>
          <div data-table-list></div>
          <div class="ae-order-controls" hidden>
            <button class="outline-btn" type="button" data-table-up>미리보기 표를 위로</button>
            <button class="outline-btn" type="button" data-table-down>미리보기 표를 아래로</button>
          </div>
        </div></details>
      <div class="ae-download"><label>파일 형식 <select name="format"><option value="hwpx">한글 (.hwpx)</option><option value="xlsx">엑셀 (.xlsx)</option></select></label>
      <button class="primary-btn" type="submit">선택한 표 받기</button>
      <button class="outline-btn" type="button" data-single-file hidden>이 표만 받기</button>
      <button class="outline-btn" type="button" data-bundle>표별 파일 ZIP</button>
      <button class="outline-btn" type="button" data-print>선택한 자료 인쇄</button></div>
      <p class="error" role="alert" data-error></p>
      <details class="ae-additional" data-reference><summary>참고 서식</summary>
      <a data-guide target="_blank" rel="noopener"></a></details></form>`);
    const form = body.querySelector('form');
    const picker = form.elements.namedItem('document'), targets = form.elements.target;
    const period = form.elements.period, sheet = form.elements.sheet;
    const proof = form.querySelector('.ae-proof'), error = form.querySelector('[data-error]');
    const tableSelection = form.querySelector('[data-table-selection]');
    const choices = tableSelection.querySelector('[data-table-list]');
    const ordering = tableSelection.querySelector('.ae-order-controls');
    const editor = form.querySelector('[data-plan-editor]');
    const edit = form.querySelector('[data-edit-plan-form]');
    const single = form.querySelector('[data-single-file]');
    const format = form.elements.format;
    const bundleButton = form.querySelector('[data-bundle]');
    let bundling = false, stale = false;
    function invalidate() {
      stale = true;
      for (const button of form.querySelectorAll('.ae-download button')) button.disabled = true;
      error.textContent = '다른 창에서 자료가 바뀌어 출력을 중단했습니다. 입력 내용을 확인하고 창을 닫은 뒤 다시 출력하세요.';
    }
    function canExport() {
      if (!stale && view.canExport?.() === false) invalidate();
      return !stale;
    }
    const item = () => documents.find(doc=>doc.id===picker.value);
    let selectedReport, activeEditor, activeFilters;
    const filters=[picker,targets,period];
    period.value = String(view.reportTerm ?? 0);
    function showSheet() {
      const table = selectedReport?.tables[Number(sheet.value)];
      const first = choices.querySelector('input:checked');
      if (table) AcademicReport.printData({tables:[schoolNameOn(table,!first || first.value===sheet.value)]},proof,view.escape);
      else proof.replaceChildren();
      proof.scrollTop = 0;
      proof.scrollLeft = 0;
      const current = choices.querySelector('input[value="'+sheet.value+'"]')?.closest('label');
      ordering.querySelector('[data-table-up]').disabled = !current?.previousElementSibling;
      ordering.querySelector('[data-table-down]').disabled = !current?.nextElementSibling;
    }
    function refreshPreview() {
      const target = item().targets.find(t=>t.value===targets.value);
      const withPeriod = hasPeriod(item(),target);
      period.querySelector('option[value="0"]').hidden = item().id === 'gradeWeeklyPlan';
      if (item().id === 'gradeWeeklyPlan' && period.value === '0') period.value = 'all';
      const selectedTerm = withPeriod && period.value!=='all' ? Number(period.value) : undefined;
      const status = form.querySelector('[data-plan-status]');
      status.textContent = statusNote(view.plan,statusTerm(item(),target,selectedTerm));
      status.hidden = !status.textContent;
      form.querySelector('[data-period]').hidden = !withPeriod;
      activeFilters=filters.map(field=>field.value);
      error.textContent = '';
      try {
        selectedReport = report(target,selectedTerm);
      } catch (failure) {
        selectedReport = null;
        error.textContent = failure.message || '선택한 자료를 만들지 못했습니다.';
      }
      const tables = selectedReport?.tables || [];
      sheet.replaceChildren(...tables.map((table,i)=>new Option(table.title,i)));
      form.querySelector('[data-sheet-label]').hidden = tables.length<2;
      tableSelection.hidden = single.hidden = tables.length<2;
      ordering.hidden = item().id!=='schoolPlan';
      choices.innerHTML = tables.length<2 ? '' : tables.map((table,i) =>
        '<label><input type="checkbox" value="'+i+'" checked> '+view.escape(table.title)+'</label>').join('');
      updateSelection();
    }
    function selectedTables() {
      if (!selectedReport) return null;
      const tables = tableSelection.hidden ? selectedReport.tables :
        [...choices.querySelectorAll('input:checked')].map(input=>selectedReport.tables[Number(input.value)]);
      if (!tables.length) return null;
      return {...selectedReport,tables:tables.map((table,index)=>schoolNameOn(table,index===0))};
    }
    function updateSelection() {
      if (stale) return invalidate();
      const selection = selectedTables();
      form.querySelector('[data-file-name]').textContent = selectedReport ?
        selectedReport.title+' · 선택한 표 '+(selection?.tables.length || 0)+'개' : '';
      for (const button of form.querySelectorAll('.ae-download button')) button.disabled = !selection;
      single.disabled = !selectedReport;
      bundleButton.disabled = !selection || bundling;
      showSheet();
    }
    function changeDocument() {
      const doc = item();
      editor.hidden = true;
      editor.replaceChildren();
      edit.hidden = !doc.editor;
      edit.textContent = doc.editor==='weekly' ? '학년 교과 배정 입력' : '학교 자료 입력';
      const initial = defaultTarget(doc,{term:view.reportTerm,...options});
      targets.innerHTML = doc.targets.map(t=>view.option(t.value,t.label,t===initial)).join('');
      const guide = form.querySelector('[data-guide]');
      form.querySelector('[data-reference]').hidden = !doc.guide;
      if (doc.guide) { guide.textContent=doc.guide[0]; guide.href=doc.guide[1]; }
      refreshPreview();
    }
    for (const field of filters) field.onchange = () => {
      if (activeEditor && !activeEditor.discard()) {
        filters.forEach((input,index)=>{input.value=activeFilters[index];});
        return;
      }
      activeEditor=null;
      if (field===picker) return changeDocument();
      editor.hidden = true;
      editor.replaceChildren();
      refreshPreview();
    };
    sheet.onchange = showSheet;
    choices.onchange = updateSelection;
    function checkTables(checked) {
      for (const input of choices.querySelectorAll('input')) input.checked=checked;
      updateSelection();
    }
    tableSelection.querySelector('[data-check-all]').onclick=()=>checkTables(true);
    tableSelection.querySelector('[data-uncheck-all]').onclick=()=>checkTables(false);
    function moveTable(direction) {
      const row = choices.querySelector('input[value="'+sheet.value+'"]')?.closest('label');
      if (!row) return;
      const sibling = direction < 0 ? row.previousElementSibling : row.nextElementSibling;
      if (!sibling) return;
      if (direction < 0) sibling.before(row);
      else sibling.after(row);
      const option = sheet.selectedOptions[0];
      const nearby = direction < 0 ? option.previousElementSibling : option.nextElementSibling;
      if (direction < 0) nearby.before(option);
      else nearby.after(option);
      sheet.value = row.querySelector('input').value;
      updateSelection();
    }
    ordering.querySelector('[data-table-up]').onclick = () => moveTable(-1);
    ordering.querySelector('[data-table-down]').onclick = () => moveTable(1);
    edit.onclick = () => {
      if (!editor.hidden) {
        editor.querySelector('input,select')?.focus();
        return;
      }
      activeEditor = AcademicPlanFormEditor.open(editor,view,item().editor,options.gradeContext,refreshPreview,
        Number(targets.value),Number(period.value));
    };
    function download(format,data = selectedTables()) {
      if (!data || !canExport()) return;
      try { downloadTables(data.title,data.tables,format); view.notify('선택한 자료를 내보냈습니다.'); }
      catch { error.textContent='파일을 만들지 못했습니다. 자료와 대상을 확인해 주세요.'; }
    }
    form.onsubmit = event=>{event.preventDefault();download(format.value);};
    editor.onkeydown = event => {
      if (event.key === 'Enter' && event.target.matches('input')) {
        event.preventDefault();
        editor.querySelector('[data-add-detail]')?.click();
      }
    };
    function schoolNameOn(table,include) {
      if (item().id!=='schoolPlan' || !view.schoolName) return table;
      const prefix = view.schoolName+' · ';
      const subtitle = table.subtitle?.startsWith(prefix) ? table.subtitle.slice(prefix.length) : table.subtitle;
      return {...table,subtitle:include ? [view.schoolName,subtitle].filter(Boolean).join(' · ') : subtitle};
    }
    single.onclick = () => {
      const table = selectedReport?.tables[Number(sheet.value)];
      if (table) download(format.value,{title:cleanName(view.year+'학년도 '+table.title),tables:[schoolNameOn(table,true)]});
    };
    form.querySelector('[data-print]').onclick = ()=>{ if (canExport()) window.print(); };
    bundleButton.onclick = async()=>{
      const data = selectedTables();
      if (!data || bundling || !canExport()) return;
      const ext = format.value;
      bundling = true;
      updateSelection();
      bundleButton.textContent='파일 모으는 중…';
      error.textContent='';
      try {
        const zip = await files.zip({...data,tables:data.tables.map(table=>schoolNameOn(table,true))},ext);
        if (preview !== session || !dialog.open || !form.isConnected || !canExport()) return;
        files.download(zip,data.title+' ('+ext+').zip');
        view.notify('선택한 표를 ZIP 파일로 받았습니다.');
      } catch {error.textContent='파일 모음을 만들지 못했습니다. 다시 시도해 주세요.';}
      finally {bundling=false;bundleButton.textContent='표별 파일 ZIP';updateSelection();}
    };
    const dialog = form.closest('dialog');
    const listeners=new AbortController();
    body.querySelector('.dialog-heading button').onclick=()=>{
      if (!activeEditor || activeEditor.discard()) dialog.close();
    };
    dialog.addEventListener('cancel',event=>{
      if (activeEditor && !activeEditor.discard()) event.preventDefault();
    },{signal:listeners.signal});
    window.addEventListener('beforeunload',event=>{
      if (dialog.open && activeEditor?.dirty()) {
        event.preventDefault();
        event.returnValue='';
      }
    },{signal:listeners.signal});
    const session = {form,dialog,invalidate,report:()=>canExport() ? selectedTables() : null};
    preview = session;
    dialog.addEventListener('close',()=>{
      listeners.abort();
      if (preview === session) preview = null;
    },{once:true});
    changeDocument();
    canExport();
  }
  globalThis.AcademicExports={open,groups,downloadTables,printReport,statusNote,withPlanStatus,
    invalidate:()=>preview?.invalidate()};
})();
