(() => {
  'use strict';

  const guides={
    calendar:['경기도교육청 학사일정 예시','https://www.goe.go.kr/resource/goe/na/bbs_1943/2026/03/10fdafbb-10dd-4937-a41c-44814ca6d72f.pdf#page=73'],
    hours:['충북교육청 수업일수·요일별 시수·행사 배당 예시','https://www.cbe.go.kr/upload/dept-19/na/bbs_1437/2025/12/B46A056C-593D-C2E0-E65C-9E1B8AB7698D.pdf#page=33'],
    curriculum:['경기도교육청 학년군 시수 배당 예시','https://www.goe.go.kr/resource/goe/na/bbs_2675/2025/12/f54a3f12-2fbe-4fba-9013-646df1a199a9.pdf#page=15']
  };

  const cleanName=name=>name.replace(/[<>:"/\\|?*\u0000-\u001F]/g,'_').trim().slice(0,140);

  function catalog(view,gradeContext,bandStates) {
    const T=AcademicExportTables, R=AcademicReport;
    const grades=view.plan.grades;
    const detail=row=>gradeContext(view,row);
    const file=(value,label,title,build,inBundle=true)=>({value:String(value),label,title:view.year+'학년도 '+title,build,inBundle});
    const school=(title,build)=>[file('school','전교',title,build)];
    const byGrade=(title,build,rows=grades)=>rows.map(row=>file(row.grade,row.name,row.name+' '+title,()=>build(detail(row))));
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
    return [
      ...(view.plan.schoolClasses?.length ? [item('classes','학급별 통합 시수','hours',[
        file('school','전교 학급 비교','학급별 통합 시수',()=>[AcademicClassReport.overview(view),AcademicClassReport.resourceTable(view)]),
        ...view.plan.schoolClasses.map(cls=>file(cls.id,cls.name,cls.name+' 통합 시수',()=>AcademicClassReport.tables(view,gradeContext,cls)))
      ])] : []),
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
      item('timetable','학년별 기본시간표','hours',byGrade('기본시간표',ctx=>T.timetable(ctx))),
      item('subjects','교과별 시수표','curriculum',byGrade('교과별 시수표',ctx=>[R.gradeDocumentTable(ctx,'subjects')])),
      item('autonomy','학교자율시간 편성표','curriculum',byGrade('학교자율시간 편성표',ctx=>[R.gradeDocumentTable(ctx,'autonomy')],grades.filter(row=>row.grade>=3)))
    ];
  }

  function report(target) {
    const tables=target.build();
    if(!tables.length) throw new Error('출력할 표가 없습니다.');
    return {title:cleanName(target.title),tables};
  }
  function downloadTables(title,tables) {
    AcademicReport.downloadData({title:cleanName(title),tables},'hwpx');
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

  function open(view,{gradeContext,bandStates,schoolReport,type,grade,classId}) {
    const items=catalog(view,gradeContext,bandStates);
    const body=view.modal('학사일정·시수 내보내기',`<form class="ae-export-form">
      <div class="ae-filters"><label>자료<select name="document">${items.map(item=>view.option(item.id,item.label,item.id===type)).join('')}</select></label>
      <label>대상<select name="target"></select></label></div>
      <p class="hint" data-file-name></p><div class="ae-download"><button class="primary-btn" type="submit">한글 파일 받기</button>
      <button class="outline-btn" type="button" data-selected-xlsx hidden>엑셀 파일 받기</button>
      <button class="outline-btn" type="button" data-bundle>개별 한글 파일 모음 (.zip)</button></div>
      <p class="hint"><a data-guide target="_blank" rel="noopener"></a></p>
      <p class="error" role="alert" data-error></p></form>
      <div class="ae-combined"><strong>전교 통합본</strong><button class="outline-btn" type="button" data-format="hwpx">한글 (.hwpx)</button><button class="outline-btn" type="button" data-format="xlsx">엑셀 (.xlsx)</button></div>`);
    const form=body.querySelector('form'), picker=form.elements.namedItem('document'), targets=form.elements.target;
    const getItem=()=>items.find(item=>item.id===picker.value);
    const selected=()=>getItem().targets.find(t=>t.value===targets.value);
    const error=body.querySelector('[data-error]'), bundleButton=body.querySelector('[data-bundle]');
    function fileName(){
      body.querySelector('[data-file-name]').textContent=cleanName(selected().title)+'.hwpx';
      error.textContent='';
    }
    function refresh() {
      const item=getItem();
      const defaultTarget=item.id==='classes' ? classId : item.id==='allocation' ? grade-(grade%2===0 ? 1 : 0) : grade;
      body.querySelector('[data-selected-xlsx]').hidden=item.id!=='classes';
      targets.innerHTML=item.targets.map(t=>view.option(t.value,t.label,t.value===String(defaultTarget))).join('');
      const guide=body.querySelector('[data-guide]');
      guide.textContent=item.guide[0]; guide.href=item.guide[1];
      fileName();
    }
    picker.onchange=refresh;
    targets.onchange=fileName;
    body.querySelector('[data-selected-xlsx]').onclick=()=>{
      try {AcademicReport.downloadData(report(selected()),'xlsx');view.notify('선택한 자료를 엑셀 파일로 내보냈습니다.');}
      catch {error.textContent='엑셀 파일을 만들지 못했습니다. 자료와 대상을 확인해 주세요.';}
    };
    form.onsubmit=event=>{
      event.preventDefault();
      try {AcademicReport.downloadData(report(selected()),'hwpx');view.notify('선택한 자료를 한글 파일로 내보냈습니다.');}
      catch {error.textContent='파일을 만들지 못했습니다. 자료와 대상을 확인해 주세요.';}
    };
    bundleButton.onclick=async()=>{
      bundleButton.disabled=true;bundleButton.textContent='파일 모으는 중…';error.textContent='';
      try {await bundle(items,view.year);view.notify('개별 한글 파일을 ZIP으로 내보냈습니다.');}
      catch {error.textContent='한글 파일 모음을 만들지 못했습니다. 다시 시도해 주세요.';}
      finally {bundleButton.disabled=false;bundleButton.textContent='개별 한글 파일 모음 (.zip)';}
    };
    for(const button of body.querySelectorAll('[data-format]')) button.onclick=()=>{
      try {AcademicReport.downloadData(schoolReport(),button.dataset.format);view.close();}
      catch {error.textContent='전교 통합 파일을 만들지 못했습니다. 다시 시도해 주세요.';}
    };
    refresh();
  }
  globalThis.AcademicExports={open,downloadTables};
})();
