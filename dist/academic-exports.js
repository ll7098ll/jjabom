(() => {
  'use strict';

  const guides={
    calendar:['경기도교육청 학사일정 예시','https://www.goe.go.kr/resource/goe/na/bbs_1943/2026/03/10fdafbb-10dd-4937-a41c-44814ca6d72f.pdf#page=73'],
    hours:['충북교육청 수업일수·요일별 시수·행사 배당 예시','https://www.cbe.go.kr/upload/dept-19/na/bbs_1437/2025/12/B46A056C-593D-C2E0-E65C-9E1B8AB7698D.pdf#page=33'],
    curriculum:['경기도교육청 학년군 시수 배당 예시','https://www.goe.go.kr/resource/goe/na/bbs_2675/2025/12/f54a3f12-2fbe-4fba-9013-646df1a199a9.pdf#page=15']
  };

  const cleanName=name=>name.replace(/[<>:"/\\|?*\u0000-\u001F]/g,'_').trim().slice(0,140);

  function statusNote(plan) {
    const flow = AcademicPeriods.flow(plan);
    const missing = [['여름방학', flow.summerBreak], ['겨울방학', flow.winterBreak]]
      .filter(([, range]) => !range.start || !range.end).map(([name]) => name);
    return missing.length ? '잠정 자료 · '+missing.join('·')+' 기간 미입력: 수업일수와 운영 시수는 확정 전입니다.' : '';
  }
  function withPlanStatus(tables, plan) {
    const note = statusNote(plan);
    return note ? tables.map(table => ({...table, subtitle:[table.subtitle, note].filter(Boolean).join(' · ')})) : tables;
  }

  function catalog(view,gradeContext,bandStates) {
    const T=AcademicExportTables, R=AcademicReport;
    const grades=view.plan.grades;
    const detail=row=>gradeContext(view,row);
    const file=(value,label,title,build,inBundle=true)=>({value:String(value),label,title:view.year+'학년도 '+title,build,inBundle});
    const school=(title,build)=>[file('school','전교',title,build)];
    const byGrade=(title,build,rows=grades)=>rows.map(row=>file(row.grade,row.name,row.name+' '+title,term=>build(detail(row),term)));
    const item=(id,label,guide,targets)=>({id,label,guide:guides[guide],targets});
    let overview;
    const schoolTables=()=>overview ||= AcademicSchoolReport.build(view).tables;
    const periods=view.plan.events.filter(e=>e.category==='adjustmentPeriod').sort((a,b)=>a.start.localeCompare(b.start));
    const adjustments=periods.map((e,i)=>file(e.id,e.start+' ~ '+(e.end || e.start)+' · '+e.title,
      '조정기·단축기 '+String(i+1)+' '+e.start+' '+e.title,()=>T.adjustments(view,e.id)));
    if(!adjustments.length) adjustments.push(file('','작성용 빈 서식','조정기·단축기 작성용 서식',()=>T.adjustments(view)));
    else if(adjustments.length>1) adjustments.unshift(file('','등록 기간 전체','조정기·단축기 전체',()=>T.adjustments(view),false));
    const weekly=[file('','연간 전체','학년별 주간 시수',()=>T.weekly(view))];
    const bounds=view.E.bounds(view.year);
    for(let monday=view.E.mondayOf(bounds.start);monday<=bounds.end;monday=AcademicPeriods.offset(monday,7)) {
      const start=monday<bounds.start ? bounds.start : monday;
      const last=AcademicPeriods.offset(monday,6);
      const end=last>bounds.end ? bounds.end : last;
      const week=monday;
      weekly.push(file(week,start+' ~ '+end,'학년별 주간 시수 '+start,()=>T.weekly(view,week),false));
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
    return [
      officeDoc(7,'학년별 시간 배당',officeBands),
      officeDoc(8,'주요 학사일정 및 수업 일수, 수업 시간 배당 계획',
        school('[자료 8] 주요 학사일정 및 수업 일수, 수업 시간 배당 계획',()=>AcademicOfficeCalendar.overview(view))),
      officeDoc(9,'연간 교육과정 운영 계획',school('[자료 9] 연간 교육과정 운영 계획',()=>AcademicOfficeCalendar.annual(view))),
      item('classes','학급별 통합 시수','hours',[
        file('school','전교 학급 비교','학급별 통합 시수',()=>{
          if (!view.plan.schoolClasses?.length) throw new Error('학교 기본정보에서 학급을 먼저 등록하세요.');
          return [AcademicClassReport.overview(view),AcademicClassReport.resourceTable(view)];
        },Boolean(view.plan.schoolClasses?.length)),
        ...(view.plan.schoolClasses || []).map(cls=>file(cls.id,cls.name,cls.name+' 통합 시수',term=>
          term == null ? AcademicClassReport.tables(view,gradeContext,cls) : [AcademicClassReport.periodSubjects(view,gradeContext,cls,term)]))
      ]),
      item('calendar','연간 학사일정표','calendar',school('연간 학사일정표',()=>T.calendar(view))),
      item('ranges','학기·방학·학년말 일정','calendar',school('학기·방학·학년말 일정',()=>T.ranges(view))),
      item('days','수업일수·운영 시수표','hours',[
        file('school','전교','전교 수업일수·운영 시수표',()=>[T.monthlyTotals(view),T.monthlyTotals(view,'periods'),
          ...schoolTables().filter(t=>t.title==='주별 수업일수')]),
        ...byGrade('월별 수업일수·시수표',ctx=>[R.gradeDocumentTable(ctx,'days')])]),
      item('weekly','학년별 주간 시수','hours',weekly),
      item('adjustments','조정기·단축기 운영표','hours',adjustments),
      item('events','학교 행사·일정표','hours',[
        file('school','전교','전교 행사·일정표',()=>[
          ...schoolTables().filter(t=>t.title==='일정 목록'),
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
  function downloadTables(title,tables) {
    AcademicReport.downloadData({title:cleanName(title),tables:tables.map(officeStyle)},'hwpx');
  }

  async function bundle(items,year) {
    const files=[];
    for(const item of items) {
      for(const target of item.targets.filter(t=>t.inBundle)) {
        const data=report(target);
        const blob=TimetableHwpx.create(data);
        files.push([item.label+'/'+data.title+'.hwpx',new Uint8Array(await blob.arrayBuffer())]);
      }
    }
    const zip=TimetableZip.create(files,'application/zip');
    AcademicReport.downloadBlob(zip,year+'학년도 자료별 한글 파일.zip');
  }

  let preview = null;

  function listDocuments(view, {gradeContext,bandStates,schoolReport}) {
    const items = catalog(view,gradeContext,bandStates);
    const subjects = items.find(item => item.id === 'subjects');
    const gradeTargets = [...subjects.targets];
    subjects.targets.unshift({value:'school',label:'전체 학년',title:view.year+'학년도 전체 학년 '+subjects.label,
      build:term=>gradeTargets.flatMap(target=>target.build(term)),inBundle:false});
    const combined = {id:'combined',label:'전교 통합본',targets:[{value:'school',label:'전교',title:view.year+'학년도 전교 통합본',
      build:()=>schoolReport().tables,inBundle:false}]};
    return [...items,combined].map(doc => ({...doc, targets:doc.targets.map(target => ({...target,
      build:term => withPlanStatus(target.build(term), view.plan)}))}));
  }

  function defaultTarget(doc, {grade,classId}) {
    let value = grade;
    if (doc.id === 'classes') value = classId;
    if ((doc.id === 'allocation' || doc.id === 'office7') && grade) value = grade % 2 ? grade : grade-1;
    return doc.targets.find(target=>target.value === String(value)) || doc.targets[0];
  }

  function hasPeriod(doc,target) {
    return doc.id === 'subjects' || (doc.id === 'classes' && target.value !== 'school');
  }

  function printReport(view, options) {
    if (preview?.form.isConnected && preview.dialog.open) return preview.report();
    const doc = listDocuments(view,options).find(item=>item.id === options.type);
    const target = defaultTarget(doc,options);
    return report(target,hasPeriod(doc,target) ? view.reportTerm : undefined);
  }

  function open(view, options) {
    const documents = listDocuments(view,options);
    const body = view.modal('출력·내보내기',`<form class="ae-export-form">
      <p class="note-line" data-plan-status${statusNote(view.plan) ? '' : ' hidden'}>${view.escape(statusNote(view.plan))}</p>
      <div class="ae-filters"><label>자료<select name="document">${documents.map(item=>view.option(item.id,item.label,item.id===options.type)).join('')}</select></label>
      <label>대상<select name="target"></select></label><label data-period hidden>기간<select name="period">
      <option value="all">연간·두 학기 전체</option><option value="0">연간 합계</option><option value="1">1학기</option><option value="2">2학기</option></select></label></div>
      <div class="ae-preview"><div class="ae-preview-head"><h3>미리보기</h3><label data-sheet-label hidden>표 선택 <select name="sheet"></select></label></div>
      <p data-file-name aria-live="polite"></p><div class="ae-proof" tabindex="0" role="region" aria-label="선택한 자료 미리보기"></div></div>
      <div class="ae-download"><button class="primary-btn" type="submit">한글 (.hwpx)</button>
      <button class="outline-btn" type="button" data-selected-xlsx>엑셀 (.xlsx)</button>
      <button class="outline-btn" type="button" data-print>선택한 자료 인쇄</button></div>
      <p class="error" role="alert" data-error></p>
      <details class="ae-additional"><summary>일괄 다운로드 및 참고 서식</summary>
      <button class="outline-btn" type="button" data-bundle>자료별 한글 파일 모음 (.zip)</button>
      <a data-guide target="_blank" rel="noopener"></a></details></form>`);
    const form = body.querySelector('form');
    const picker = form.elements.namedItem('document'), targets = form.elements.target;
    const period = form.elements.period, sheet = form.elements.sheet;
    const proof = form.querySelector('.ae-proof'), error = form.querySelector('[data-error]');
    const item = () => documents.find(doc=>doc.id===picker.value);
    let selectedReport;
    period.value = String(view.reportTerm ?? 0);
    function showSheet() {
      const table = selectedReport?.tables[Number(sheet.value)];
      if (table) AcademicReport.printData({tables:[table]},proof,view.escape);
      else proof.replaceChildren();
      proof.scrollTop = 0;
      proof.scrollLeft = 0;
    }
    function refreshPreview() {
      const target = item().targets.find(t=>t.value===targets.value);
      const withPeriod = hasPeriod(item(),target);
      form.querySelector('[data-period]').hidden = !withPeriod;
      error.textContent = '';
      try {
        selectedReport = report(target,withPeriod && period.value!=='all' ? Number(period.value) : undefined);
      } catch (failure) {
        selectedReport = null;
        error.textContent = failure.message || '선택한 자료를 만들지 못했습니다.';
      }
      const tables = selectedReport?.tables || [];
      sheet.replaceChildren(...tables.map((table,i)=>new Option(table.title,i)));
      form.querySelector('[data-sheet-label]').hidden = tables.length<2;
      form.querySelector('[data-file-name]').textContent = selectedReport ? selectedReport.title+' · 표 '+tables.length+'개' : '';
      for (const button of form.querySelectorAll('.ae-download button')) button.disabled = !selectedReport;
      showSheet();
    }
    function changeDocument() {
      const doc = item();
      const initial = defaultTarget(doc,options);
      targets.innerHTML = doc.targets.map(t=>view.option(t.value,t.label,t===initial)).join('');
      const guide = form.querySelector('[data-guide]');
      guide.hidden = !doc.guide;
      if (doc.guide) { guide.textContent=doc.guide[0]; guide.href=doc.guide[1]; }
      refreshPreview();
    }
    picker.onchange = changeDocument;
    targets.onchange = period.onchange = refreshPreview;
    sheet.onchange = showSheet;
    function download(format) {
      if (!selectedReport) return;
      try { AcademicReport.downloadData(selectedReport,format); view.notify('선택한 자료를 내보냈습니다.'); }
      catch { error.textContent='파일을 만들지 못했습니다. 자료와 대상을 확인해 주세요.'; }
    }
    form.onsubmit = event=>{event.preventDefault();download('hwpx');};
    form.querySelector('[data-selected-xlsx]').onclick = ()=>download('xlsx');
    form.querySelector('[data-print]').onclick = ()=>window.print();
    const bundleButton = form.querySelector('[data-bundle]');
    bundleButton.onclick = async()=>{
      bundleButton.disabled=true;bundleButton.textContent='파일 모으는 중…';error.textContent='';
      try {await bundle(documents,view.year);view.notify('개별 한글 파일을 ZIP으로 모았습니다.');}
      catch {error.textContent='한글 파일 모음을 만들지 못했습니다. 다시 시도해 주세요.';}
      finally {bundleButton.disabled=false;bundleButton.textContent='자료별 한글 파일 모음 (.zip)';}
    };
    const dialog = form.closest('dialog');
    const session = {form,dialog,report:()=>selectedReport};
    preview = session;
    dialog.addEventListener('close',()=>{
      if (preview === session) preview = null;
    },{once:true});
    changeDocument();
  }
  globalThis.AcademicExports={open,downloadTables,printReport,statusNote,withPlanStatus};
})();
