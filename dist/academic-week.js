(function () {
  'use strict';
  const days=['월','화','수','목','금'];
  let selection={};
  let lastEdit;
  const copy=value=>JSON.parse(JSON.stringify(value));
  function versionFor(ctx) {
    const {cls}=ctx;
    const existing=cls.id===selection.id && ctx.year===selection.year && cls.versions.find(v=>v.from===selection.from);
    return existing || cls.versions[cls.versions.length-1];
  }
  function setVersion(ctx,from){selection={id:ctx.cls.id,year:ctx.year,from};}
  function putVersion(cls,version) {
    cls.versions=cls.versions.filter(v=>v.from!==version.from).concat(version).sort((a,b)=>a.from.localeCompare(b.from));
  }
  function edit(ctx, version) {
    const row = {...ctx.cls};
    putVersion(row, version);
    const proposed = {...ctx.plan, grades:ctx.plan.grades.map(grade => grade.id === row.id ? row : grade)};
    const updated = ctx.E.summarize(proposed, row.id);
    const conflict = updated.days.find(day => day.conflicts.length);
    if (conflict) {
      ctx.notify(row.name+' '+conflict.date+' · '+conflict.conflicts[0]);
      render(ctx);
      return;
    }
    const differences = updated.terms.map((term, i) => {
      const before = ctx.summary.terms[i].subjects;
      const subjects = new Set([...Object.keys(before), ...Object.keys(term.subjects)]);
      return Object.fromEntries([...subjects].map(id=>[id,(term.subjects[id] || 0)-(before[id] || 0)]).filter(([,delta])=>delta));
    });
    const previousVersions=ctx.cls.versions, previousSelection=selection, previousEdit=lastEdit;
    putVersion(ctx.cls, version);
    setVersion(ctx, version.from);
    lastEdit={year:ctx.year,grade:ctx.grade,from:version.from,differences};
    ctx.onChange({onSaveFailure(){ctx.cls.versions=previousVersions;selection=previousSelection;lastEdit=previousEdit;}});
  }
  function recentEdit(ctx){
    return lastEdit?.year===ctx.year && lastEdit.grade===ctx.grade ? lastEdit : null;
  }
  function addVersion(ctx) {
    const limits=ctx.E.bounds(ctx.year);
    const body=ctx.modal('기본시간표 적용일 추가',`<form><label>새 시간표 적용 시작일<input name="from" type="date" required min="${limits.start}" max="${limits.end}" value="${ctx.plan.secondTerm}"></label><p class="hint">해당 날짜에 사용하던 시간표를 복사해 편집합니다. 이전 날짜의 수업은 유지됩니다.</p><p class="error" role="alert"></p><div class="button-row"><button class="primary-btn">시간표 추가</button></div></form>`);
    body.querySelector('form').onsubmit=e=>{
      e.preventDefault();
      const from=e.target.elements.from.value;
      if(ctx.cls.versions.some(v=>v.from===from)){body.querySelector('.error').textContent='이미 같은 적용일의 시간표가 있습니다.';return;}
      const week=copy(ctx.E.effectiveVersion(ctx.cls,from)?.week || ctx.E.makeWeek(ctx.grade));
      ctx.close();edit(ctx,{from,week});
    };
  }
  function render(ctx) {
    const v=versionFor(ctx);
    setVersion(ctx,v.from);
    const {host,cls,option:o,escape:h}=ctx;
    const common=days.map((_,i)=>ctx.E.gradeDayLength(ctx.plan,ctx.grade,i));
    const lengths=common.map((count,i)=>count??v.week[i].length);
    const headers=days.map((label,i)=>{
      const control=common[i]===null
        ? `<select aria-label="${label}요일 운영 교시 수" data-length="${i}">${Array.from({length:ctx.E.MAX_PERIODS+1},(_,n)=>o(n,n+'교시',lengths[i]===n)).join('')}</select>`
        : `<span class="gh-week-count">${lengths[i]}교시 · 학년 공통</span>`;
      return `<th scope="col">${label}요일<br>${control}</th>`;
    }).join('');
    const rows=Array.from({length:Math.max(1,...lengths)},(_,p)=>{
      const columns=v.week.map((day,d)=>{
        if(p>=lengths[d])return '<td>—</td>';
        const cell=day[p];
        const teacher=ctx.plan.teachers?.find(t=>t.id===cell?.teacherId);
        return `<td><select aria-label="${days[d]}요일 ${p+1}교시 과목" data-day="${d}" data-period="${p}" class="${cell?.subjectId?'assigned':''}">${o('','미배정',!cell?.subjectId)}${ctx.subjects.map(s=>o(s.id,s.name,cell?.subjectId===s.id)).join('')}</select>${teacher?`<small>${h(teacher.name)} · 전담</small>`:''}</td>`;
      }).join('');
      return `<tr><th scope="row">${p+1}교시</th>${columns}</tr>`;
    }).join('');
    const recent=recentEdit(ctx);
    const term=v.from>=ctx.plan.secondTerm ? 2 : 1;
    const changes=recent?.from===v.from ? recent.differences.flatMap((difference,i)=>Object.entries(difference).map(([id,delta])=>`${i+1}학기 ${ctx.subjects.find(subject=>subject.id===id)?.name || id} ${delta>0?'+':''}${delta}차시`)) : [];
    host.innerHTML=`<section class="workspace-card week-panel"><div class="panel-heading"><div><h2>${ctx.year}학년도 ${h(cls.name)} 기본시간표</h2><p class="hint">적용 시작일을 고른 뒤 요일·교시별 과목을 편성하세요.</p></div><a class="soft-btn" href="#report" data-report-link>${h(cls.name)} 교과별 시수표 보기</a></div>
      <div class="version-bar"><label>적용 시작일<select id="week-version">${cls.versions.map(item=>o(item.from,item.from,item.from===v.from)).join('')}</select></label><button class="outline-btn" type="button" data-action="add">적용일 추가</button></div>
      ${changes.length ? '<p class="week-change"><strong>직전 수정에 따른 시수 변동</strong> '+changes.map(h).join(' · ')+'</p>' : ''}
      <div class="table-scroll"><table class="data-table week-grid"><thead><tr><th>교시</th>${headers}</tr></thead><tbody>${rows}</tbody></table></div></section>`;
    host.querySelector('[data-report-link]').onclick=()=>ctx.selectReport(term);
    host.querySelector('#week-version').onchange=e=>{setVersion(ctx,e.target.value);render(ctx);};
    host.querySelector('[data-action=add]').onclick=()=>addVersion(ctx);
    host.querySelectorAll('[data-day]').forEach(s=>{s.onchange=()=>{
      const week=copy(v.week),day=week[s.dataset.day],period=Number(s.dataset.period);
      while(day.length<=period)day.push(null);
      day[period]=s.value?{subjectId:s.value}:null;
      edit(ctx,{from:v.from,week});
      document.getElementById('grade-detail')?.querySelector(`[data-day="${s.dataset.day}"][data-period="${s.dataset.period}"]`)?.focus();
    };});
    host.querySelectorAll('[data-length]').forEach(s=>{s.onchange=()=>{
      const week=copy(v.week),day=week[Number(s.dataset.length)],count=Number(s.value);
      if(count<day.length && day.slice(count).some(cell=>cell?.subjectId)) {
        const body=ctx.modal('운영 교시 줄이기',`<p class="hint">${days[s.dataset.length]}요일의 ${count+1}교시 이후에 배정된 수업을 이 기본시간표에서 삭제합니다.</p><div class="button-row"><button class="outline-btn" data-cancel>취소</button><button class="primary-btn" data-apply>교시 줄이기</button></div>`);
        s.value=day.length;
        body.querySelector('[data-cancel]').onclick=ctx.close;
        body.querySelector('[data-apply]').onclick=()=>{day.length=count;ctx.close();edit(ctx,{from:v.from,week});};
      } else {
        while(day.length<count)day.push(null);day.length=count;edit(ctx,{from:v.from,week});
      }
    };});
  }
  globalThis.AcademicWeek={render,recentEdit};
})();
