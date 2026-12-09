(function() {
  'use strict';

  const rulesURL = 'https://www.law.go.kr/LSW/admRulInfoP.do?admRulSeq=2100000273516';
  const exampleURL = 'https://www.goe.go.kr/resource/goe/na/bbs_2675/2025/12/f54a3f12-2fbe-4fba-9013-646df1a199a9.pdf#page=12';
  const autonomyURL = 'https://westudy.busanedu.net/kor/sub0201.do';
  const physicalURL = 'https://home.pen.go.kr/upload/dongnae/na/bbs_3821/ntt_902370/doc_1cf1v2365-57vc3-42v4b-a6vb8-efd3v19e0v1542_v3884.pdf#page=2';
  const format = value => value == null ? '—' : value.toLocaleString('ko-KR');
  const scopes = ['first','second'];
  const yearLabel = ({grade,year}) => `${year}학년도 ${grade}학년`;
  const escape = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

  function numberInput(cohort, scope, id, label, value) {
    return `<input type="number" min="0" step="1" inputmode="numeric" aria-label="${escape(label)}" data-cohort-index="${cohort}" data-scope="${scope}"
      data-id="${escape(id)}" value="${Number.isSafeInteger(value) && value>=0 ? value : ''}" placeholder="—">`;
  }

  function statusText(status, hours, low, high) {
    if (status === 'transition') return '전환기 확인';
    if (status === 'missing') return '미입력';
    if (status === 'under') return `최소보다 ${format(low-hours)} 부족`;
    if (status === 'over') return `상한보다 ${format(hours-high)} 초과`;
    return high == null ? '최소 충족' : '범위 내';
  }

  function tone(status) {
    if (status === 'under' || status === 'over') return 'warn';
    if (status === 'within') return 'ok';
    return status === 'transition' ? 'caution' : '';
  }

  function render(container,{grade,year,states,onSelect,onChange,onReload,onPriorTimetable}) {
    const B=window.AcademicBandAllocation;
    const first=states[0].firstGrade;
    const bandName=`${first}~${first+1}학년군`;
    const cohorts=[0,1], years=[0,1];
    const stages=[['전해','당해'],['당해','내년']];
    const currentGrades=[first+1,first];
    const cohortLabels=[`당해 ${first+1}학년`,`당해 ${first}학년`];
    const periods=['전해 + 당해','당해 + 내년'];
    const labelYear=(c,i)=>`${stages[c][i]} ${yearLabel(states[c].years[i])}`;
    let selected=currentGrades.indexOf(grade);
    const results=states.map(state=>B.evaluate(state));
    const groups=new Map();
    // Later curriculum order places any newly introduced subject beside its peers.
    for(const result of [...results].reverse()) for(const row of result.rows) groups.set(row.id,row.group.name);
    const ready=(row)=>row.years.some(part=>!['empty','notOffered'].includes(part.source));
    const known=(total,partial,hasData)=>total!=null?format(total):hasData?`입력분 ${format(partial)}`:'—';
    const annualLabel=(c,i)=>`${stages[c][i]} ${states[c].years[i].year} · ${states[c].years[i].grade}학년`;
    const actionOptions=cohorts.map(c=>`<option value="${currentGrades[c]}"${selected===c?' selected':''}>${cohortLabels[c]} (${periods[c]})</option>`).join('');
    const buttons=[1,3,5].map(start=>{
      const minimum=format(window.AcademicCurriculum.get(start,year).minimumTotal);
      return `<button type="button" data-band="${start}" aria-pressed="${start===first}" aria-label="${start}~${start+1}학년군, 2년 최소 ${minimum}차시">${start}~${start+1}학년군<small>최소 ${minimum}차시</small></button>`;
    }).join('');

    function yearCell(c,i,row) {
      const part=row?.years[i];
      const fields=part?.offered ? `<div class="al-fields">${part.subjects.filter(s=>!s.optional).map(s=>{
        const input=numberInput(c,scopes[i],s.id,`${labelYear(c,i)} ${s.name} 배당 시수`,states[c].years[i].targets[s.id]);
        const name=s.name===row.group.name?'':`<span>${escape(s.name)}</span>`;
        return `<label class="al-field">${name}${input}</label>`;
      }).join('')}<small data-annual="${c}-${i}"></small></div>`:'<small>미개설</small>';
      return `<td class="al-year ${stages[c][i]==='당해'?'al-current':''}" data-label="${annualLabel(c,i)}">${fields}</td>`;
    }
    function goalCell(c,row) {
      const open=`<td class="al-school" data-plan="${c}" data-label="${cohortLabels[c]} · ${periods[c]}">`;
      if (!row) return open+'<small>미개설</small></td>';
      const standard=row.standard==null?'전환기 확인':`${format(row.standard)}차시`;
      const range=row.standard==null?'':` (${format(row.group.min)}~${format(row.group.max)})`;
      return `${open}<small class="al-standard">기준 <strong>${standard}</strong>${range}</small>
        <label class="al-field">학교 목표 ${numberInput(c,'goal',row.id,`${cohortLabels[c]} ${row.group.name} 학교 2년 배당`,row.goal)}</label>
        <small data-goal-status></small><strong class="al-value">합계 <span data-sum></span></strong>
        <small data-balance></small><small data-check></small></td>`;
    }
    const maps=results.map(result=>new Map(result.rows.map(row=>[row.id,row])));
    const subjectRows=[...groups].map(([id,name])=>`<tr data-group="${escape(id)}"><th scope="row">${escape(name)}</th>
      ${cohorts.map(c=>years.map(i=>yearCell(c,i,maps[c].get(id))).join('')).join('')}
      ${cohorts.map(c=>goalCell(c,maps[c].get(id))).join('')}</tr>`).join('');
    function integratedNote() {
      if(first!==1) return '';
      const revised=window.AcademicCurriculum.get(1,2028).groups.filter(g=>['healthy','joyful'].includes(g.id));
      const standards=revised.map(g=>`${g.name} ${g.hours}차시`).join(', ');
      const mixed=states.some(state=>state.years.some(part=>part.profile.changingIntegrated));
      return `<p class="${mixed?'al-warning':'hint'}">2028학년도부터 1·2학년 모두 건강한 생활을 편성합니다. 개정 후 학년군의 2년 기준은 ${standards}입니다.${mixed?' 2027학년도 1학년에서 2028학년도 2학년으로 진급하는 학생은 2학년부터 건강한 생활을 입력합니다.':''}</p>`;
    }
    const priorReform=states.some(state=>state.years.some(part=>!part.profile.applicable));
    const oldIntegrated=first===1 && states.some(state=>state.years.every(entry=>entry.year<2028));
    const autonomySections=first<3?'':`<section class="al-autonomy"><h3>학교자율시간 편성</h3>${cohorts.map(c=>`<details data-aut-cohort="${c}">
      <summary>${cohortLabels[c]} <small>${yearLabel(states[c].years[0])} → ${yearLabel(states[c].years[1])}</small></summary>
      <div class="aut-planner" data-autonomy-panel="${c}"></div></details>`).join('')}</section>`;
    container.innerHTML=`<section class="workspace-card al-panel" aria-label="학년군별 시간 배당">
      <div class="al-bands" role="group" aria-label="편성할 학년군">${buttons}</div>
      <div class="al-table-head"><div><h2>${bandName} 시간 배당</h2><p>당해 ${first+1}학년은 전해 ${first}학년 시수와, 당해 ${first}학년은 내년 ${first+1}학년 시수와 합산합니다. 전해 시수는 이수 기록을 확인해 입력하세요.</p></div></div>
      <div class="allocation-next" aria-label="배당한 학년의 편성 결과">${[first,first+1].map(g=>`<a class="soft-btn" href="?year=${year}&amp;grade=${g}#report">${g}학년 교과별 시수표</a>`).join('')}</div>
      ${integratedNote()}
      ${priorReform?'<p class="al-warning">교육과정이 바뀌는 학년은 이전 학년의 이수 기록과 적용 지침을 확인하세요.</p>':''}
      <div class="al-tools"><label class="al-cohort">자동 배분 대상 <select data-cohort>${actionOptions}</select></label>
        <button type="button" data-action="standards">빈 학교 배당에 기준 시수 채우기</button><button type="button" data-action="remainder">남은 시수 배분</button>
        <button type="button" data-action="prior">전해 시간표 확인</button></div>
      <p class="al-legacy" data-legacy-hint hidden>기존 교과군 합계는 이전 계획의 기록입니다. 그 학년의 과목별 배당을 수정하면 입력한 시수로 합계를 다시 계산합니다.</p>
      <p class="al-feedback" role="status"></p>
      <div class="al-scroll"><table class="al-table" aria-label="${bandName} 전해·당해·내년 시수 배당"><thead>
        <tr><th scope="col" rowspan="2">교과(군)</th><th scope="col">전해 <small>${year-1}학년도 · 이수</small></th>
        <th scope="colgroup" colspan="2" class="al-current">당해 <small>${year}학년도</small></th><th scope="col">내년 <small>${year+1}학년도</small></th>
        <th scope="colgroup" colspan="2" class="al-school">당해 학년별 2년 배당</th></tr>
        <tr>${cohorts.map(c=>years.map(i=>`<th scope="col" class="${stages[c][i]==='당해'?'al-current':''}">${states[c].years[i].grade}학년</th>`).join('')).join('')}
          ${cohorts.map(c=>`<th scope="col" class="al-school">${cohortLabels[c]}<small>${periods[c]}</small></th>`).join('')}</tr>
        </thead><tbody>${subjectRows}</tbody><tfoot><tr><th scope="row">총시수</th>
        ${cohorts.map(c=>years.map(i=>`<td class="al-year" data-label="${annualLabel(c,i)}"><strong data-year-total="${c}-${i}"></strong></td>`).join('')).join('')}
        ${cohorts.map(c=>`<td class="al-school" data-plan-total="${c}" data-label="${cohortLabels[c]} · ${periods[c]}">
          <small>최소 ${format(results[c].minimumTotal)}차시</small><small>학교 목표 <span data-total="goal"></span></small><small data-total="goalStatus"></small>
          <strong>합계 <span data-total="total"></span></strong><small data-total="balance"></small><small data-total="status"></small></td>`).join('')}
        </tr></tfoot></table></div>${autonomySections}
      <details class="al-details al-sources"><summary>교육과정 기준과 입력 방법</summary>
        <p>학년군 시간 배당은 연간 34주를 기준으로 한 2년간의 시수입니다. 교과(군)와 창의적 체험활동은 기준의 20% 범위에서 조정할 수 있고, 학년군 총시수는 최소 시수 이상이어야 합니다.${first>=3?' 체육과 예술(음악/미술)은 기준 시수 이상을 편성합니다.':''}</p>
        <p>배당할 시수가 없으면 0을 입력하세요. 빈칸은 미입력으로 표시됩니다. 남은 시수 배분은 선택한 학생의 학교 2년 목표가 정해졌고 일반 과목 한 칸만 비어 있는 교과군에 적용됩니다.</p>
        ${oldIntegrated?'<p>1·2학년 모두 2027학년도까지 종전 교육과정을 이수하는 학생은 즐거운 생활 신체활동을 2년간 144차시 확보합니다.</p>':''}
        ${first>=3?'<p>학교자율시간의 운영 학년·학기와 편성 방식은 소속 교육청 지침을 확인하세요.'+(first===5?' 정보교육은 실과의 정보 영역과 학교자율시간 등을 활용해 34차시 이상 편성합니다.':'')+'</p>':''}
        <div class="al-links"><a href="${rulesURL}" target="_blank" rel="noopener">국가교육위원회 초·중등학교 교육과정 고시</a>
        <a href="${exampleURL}" target="_blank" rel="noopener">경기도교육청 시간 배당표</a>
        ${oldIntegrated?`<a href="${physicalURL}" target="_blank" rel="noopener">학교체육 신체활동 안내</a>`:''}
        ${first>=3?`<a href="${autonomyURL}" target="_blank" rel="noopener">학교자율시간 편성 안내</a>`:''}</div></details></section>`;
    const find=selector=>container.querySelector(selector);
    const feedback=find('.al-feedback');
    const editors=[];
    const pending=cohorts.map(()=>new Map());
    const revisions=[0,0];
    const fieldKey=({scope,id})=>scope+'-'+id;
    function balance(remaining,complete) {
      if (remaining==null) return '학교 목표 미입력';
      if (remaining<0) return `${format(-remaining)}차시 초과`;
      if (remaining>0) return `${format(remaining)}차시 남음`;
      return complete?'배분 완료':'미입력 과목 있음';
    }
    function savedValue(c,input) {
      const {scope,id}=input.dataset;
      return scope==='goal'?states[c].goals[id]:states[c].years[scopes.indexOf(scope)].targets[id];
    }
    function annotation(el,text,status) {
      el.textContent=text;
      el.dataset.tone=tone(status);
    }
    function refresh(c) {
      const result=results[c];
      for(const row of result.rows) {
        const tr=find(`tr[data-group="${row.id}"]`),goal=tr.querySelector(`[data-plan="${c}"]`);
        for(const [i,part] of row.years.entries()) {
          const field=tr.querySelector(`[data-annual="${c}-${i}"]`);
          if (!field) continue;
          let note=part.source==='legacy'?`기존 교과군 합계 ${format(part.hours)}차시`:
            part.source==='partial'?`입력분 ${format(part.known)}차시`:
            part.hours!=null && part.subjects.filter(s=>!s.optional).length>1?`합계 ${format(part.hours)}차시`:'';
          const autonomy=states[c].years[i].targets['autonomy-'+row.id];
          if(autonomy>0 && part.source!=='legacy') note+=(note?' · ':'')+`학교자율시간 ${format(autonomy)}차시 포함`;
          field.textContent=note;
        }
        annotation(goal.querySelector('[data-goal-status]'),row.goalStatus==='missing'?'':statusText(row.goalStatus,row.goal,row.group.min,row.group.max),row.goalStatus);
        goal.querySelector('[data-sum]').textContent=known(row.total,row.knownTotal,ready(row));
        annotation(goal.querySelector('[data-balance]'),balance(row.remaining,row.total!=null),row.remaining<0?'over':row.remaining===0&&row.total!=null?'within':'');
        annotation(goal.querySelector('[data-check]'),['under','over'].includes(row.status)?'기준 '+statusText(row.status,row.total,row.group.min,row.group.max):'',row.status);
      }
      result.yearTotals.forEach((n,i)=>{find(`[data-year-total="${c}-${i}"]`).textContent=format(n);});
      const footer=find(`[data-plan-total="${c}"]`);
      const total=key=>footer.querySelector(`[data-total="${key}"]`);
      total('goal').textContent=known(result.goalTotal,result.knownGoalTotal,result.rows.some(r=>r.goal!=null));
      annotation(total('goalStatus'),statusText(result.goalStatus,result.goalTotal,result.minimumTotal,null),result.goalStatus);
      total('total').textContent=known(result.total,result.knownTotal,result.rows.some(ready));
      annotation(total('status'),statusText(result.totalStatus,result.total,result.minimumTotal,null),result.totalStatus);
      total('balance').textContent=result.remaining==null?'':balance(result.remaining,result.total!=null);
      find('[data-legacy-hint]').hidden=!results.some(r=>r.rows.some(row=>row.years.some(part=>part.source==='legacy')));
      for(const input of container.querySelectorAll(`input[data-cohort-index="${c}"]`)) {
        if(pending[c].has(fieldKey(input.dataset)) || input.getAttribute('aria-invalid')==='true') continue;
        const value=String(savedValue(c,input)??'');
        if(input.value!==value) input.value=value;
      }
      editors[c]?.refresh(result.yearTotals);
    }
    function refreshState(c,next) {
      if(!states[c] || !next || next.firstGrade!==first || next.firstYear!==states[c].firstYear) return;
      states[c]=next;
      results[c]=B.evaluate(next);
      refresh(c);
    }
    const updateTools=()=>container.querySelectorAll('.al-tools button').forEach(button=>{button.disabled=pending[selected].size>0;});
    async function commit(c,changes) {
      const ticket=++revisions[c];
      for(const change of changes) pending[c].set(fieldKey(change),ticket);
      updateTools();
      let updated;
      try {updated=await onChange(c,changes);}
      catch {updated=null;}
      finally {
        for(const change of changes) if(pending[c].get(fieldKey(change))===ticket) pending[c].delete(fieldKey(change));
        updateTools();
      }
      if(!container.isConnected || ticket!==revisions[c]) return false;
      if(!updated) feedback.textContent='시수를 저장하지 못했습니다. 저장된 값을 확인하고 다시 입력하세요.';
      refreshState(c,updated || onReload(c));
      return Boolean(updated);
    }
    const panel=find('.al-panel');
    find('[data-action="prior"]').onclick=onPriorTimetable;
    panel.addEventListener('input',event=>{
      const input=event.target.closest('input[data-scope]');
      if(!input) return;
      const value=input.value===''?null:input.valueAsNumber;
      if(input.validity.badInput || (value!=null&&(!Number.isSafeInteger(value)||value<0))) {
        input.setAttribute('aria-invalid','true');
        feedback.textContent='시수는 0 이상의 정수로 입력하세요.';
        return;
      }
      input.removeAttribute('aria-invalid');
      feedback.textContent='';
      commit(Number(input.dataset.cohortIndex),[{scope:input.dataset.scope,id:input.dataset.id,value}]);
    });
    panel.addEventListener('change',event=>{
      const input=event.target;
      if(!input.matches('input[data-scope][aria-invalid=true]')) return;
      input.value=savedValue(Number(input.dataset.cohortIndex),input)??'';
      input.removeAttribute('aria-invalid');
      feedback.textContent='정수로 저장된 마지막 값을 표시합니다.';
    });
    for(const button of container.querySelectorAll('[data-band]')) button.onclick=()=>{
      const g=Number(button.dataset.band);
      if(g!==first) onSelect(g+(currentGrades[selected]-first));
    };
    find('[data-cohort]').onchange=event=>{selected=currentGrades.indexOf(Number(event.target.value));updateTools();};
    find('[data-action="standards"]').onclick=async()=>{
      const c=selected;
      const changes=results[c].rows.filter(row=>row.goal==null && row.standard!=null).map(row=>({scope:'goal',id:row.id,value:row.standard}));
      if(!changes.length) {feedback.textContent=`${cohortLabels[c]}의 빈 학교 목표 중 적용할 기준 시수가 없습니다.`;return;}
      if(await commit(c,changes)) feedback.textContent=`${cohortLabels[c]}의 ${changes.length}개 교과(군)에 기준 시수를 채웠습니다.`;
    };
    find('[data-action="remainder"]').onclick=async()=>{
      const c=selected, changes=[];
      for(const row of results[c].rows) {
        if(row.goal==null || row.remaining<0) continue;
        const empty=[];
        row.years.forEach((part,i)=>{
          if(!part.offered || part.source==='legacy') return;
          for(const s of part.subjects) if(!s.optional && states[c].years[i].targets[s.id]==null) empty.push({scope:scopes[i],id:s.id});
        });
        if(empty.length===1) changes.push({...empty[0],value:row.remaining});
      }
      if(!changes.length) {feedback.textContent=`${cohortLabels[c]}의 학교 2년 목표를 입력하고 교과(군)마다 일반 과목 한 칸만 비워 두세요.`;return;}
      if(await commit(c,changes)) feedback.textContent=`${cohortLabels[c]}의 ${changes.length}개 과목에 남은 시수를 배분했습니다.`;
    };
    for(const c of cohorts) {
      const host=find(`[data-autonomy-panel="${c}"]`);
      if(host) editors[c]=window.AcademicAutonomyEditor.mount(host,{
        getState:()=>states[c],
        save:async changes=>{
          let updated;
          try {updated=await onChange(c,changes);} catch {updated=null;}
          if(container.isConnected) refreshState(c,updated || onReload(c));
          return Boolean(updated);
        }
      });
      refresh(c);
    }
    return {refreshState};
  }

  window.AcademicAllocation={render};
})();
