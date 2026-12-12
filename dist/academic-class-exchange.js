(() => {
  'use strict';
  const E = globalThis.AcademicEngine || require('./academic-engine.js');
  const weekdays = ['월','화','수','목','금'];
  const slotName = ({day,period}) => weekdays[day]+' '+period+'교시';

  function startOf(plan,term) {return term===1 ? E.bounds(plan.year).start : plan.secondTerm;}
  function available(plan,cls,week,slot) {
    return slot.period <= (E.gradeDayLength(plan,cls.grade,slot.day) ?? week[slot.day].length);
  }
  function propose(plan,cls,term,swap) {
    if (![1,2].includes(term) || !plan.schoolClasses?.some(row=>row.id===cls.id)) return {error:'학급과 적용 학기를 확인하세요.'};
    const saved=plan.classPlans?.[cls.id];
    const termSwaps={...saved?.termSwaps};
    if (swap) {
      if (!E.validClassSwaps({[term]:[swap]})) return {error:'서로 다른 두 교시를 선택하세요.'};
      termSwaps[term]=[...(termSwaps[term] || []),swap];
    } else {
      if (!termSwaps[term]?.length) return {error:'이 학기에 적용한 교환이 없습니다.'};
      delete termSwaps[term];
    }
    const classPlans={...plan.classPlans};
    const record={id:cls.id,name:cls.name,grade:cls.grade,...saved,termSwaps};
    if (!Object.keys(termSwaps).length) delete record.termSwaps;
    if (Object.keys(record).some(key=>!['id','name','grade'].includes(key))) classPlans[cls.id]=record;
    else delete classPlans[cls.id];
    const next={...plan,classPlans};
    const before=E.classVersions(plan,cls), after=E.classVersions(next,cls);
    const start=startOf(plan,term), limit=term===1 ? plan.secondTerm : null;
    const dates=[...new Set([start,...before.map(v=>v.from),...after.map(v=>v.from)])]
      .filter(date=>date>=start && (!limit || date<limit)).sort();
    const changes=[];
    for (const from of dates) {
      const a=E.effectiveVersion({versions:before},from)?.week;
      const b=E.effectiveVersion({versions:after},from)?.week;
      if (!a || !b) return {error:'해당 학기에 적용할 수업 편성 정보가 없습니다.'};
      if (swap && (!available(plan,cls,a,swap.first) || !available(plan,cls,a,swap.second))) {
        return {error:from+' 적용 시간표에 운영하지 않는 교시가 있습니다.'};
      }
      for (let day=0;day<5;day++) {
        const hours=E.gradeDayLength(plan,cls.grade,day) ?? a[day].length;
        for (let p=0;p<hours;p++) {
          const previous=a[day][p] || null, revised=b[day][p] || null;
          if (JSON.stringify(previous)!==JSON.stringify(revised)) changes.push({from,day,period:p+1,previous,revised});
        }
      }
    }
    if (!changes.length && swap) return {error:'두 교시의 현재 수업이 같습니다. 다른 교시를 선택하세요.'};
    return {plan:next,changes};
  }

  function open(view,cls) {
    const {plan,escape:h,option}=view;
    const names = new Map(view.subjectsForGrade(cls.grade).map(item=>[item.id,item.name]));
    const teachers = new Map((plan.teachers || []).map(item=>[item.id,item.name]));
    const rooms = new Map(view.rooms.map(item=>[item.id,item.name]));
    const lessonName = cell => cell ? [names.get(cell.subjectId) || cell.subjectId || '미배정',
      cell.teacherId && (teachers.get(cell.teacherId) || cell.teacherId),cell.roomId && (rooms.get(cell.roomId) || cell.roomId)].filter(Boolean).join(' · ') : '미배정';
    const body=view.modal(cls.name+' 기본시간표 교시 교환',
      '<form class="exchange-form"><div class="context-fields"><label>적용 학기<select name="term"><option value="1">1학기</option><option value="2">2학기</option></select></label>'+
      '<label>변경 방법<select name="mode"><option value="swap">두 교시 교환</option><option value="reset">이 학기 교환 모두 되돌리기</option></select></label></div>'+
      '<p class="hint" data-range></p><div class="context-fields" data-slots><label>첫 번째 교시<select name="first"></select></label>'+
      '<label>두 번째 교시<select name="second"></select></label></div><div data-preview aria-live="polite"></div><div data-exchange-impact></div>'+
      '<div class="button-row"><button class="outline-btn" type="button" data-close>닫기</button><button class="primary-btn" type="submit">이 학급에 적용</button></div></form>');
    const form=body.querySelector('form'), term=()=>Number(form.elements.term.value);
    const first=form.elements.first,second=form.elements.second;
    let slots=[];
    function refreshSlots() {
      const from=startOf(plan,term());
      const version=E.effectiveVersion({versions:E.classVersions(plan,cls)},from);
      slots=[];
      for (const [day,cells] of (version?.week || []).entries()) {
        const count=E.gradeDayLength(plan,cls.grade,day) ?? cells.length;
        for (let p=0;p<count;p++) slots.push({day,period:p+1,cell:cells[p] || null});
      }
      const firstIndex=Math.max(0,slots.findIndex(s=>s.cell));
      const secondIndex=slots.findIndex((s,i)=>i!==firstIndex && s.cell?.subjectId!==slots[firstIndex]?.cell?.subjectId);
      function options(pick) {
        return slots.map((s,i)=>option(i,slotName(s)+' · '+lessonName(s.cell),i===pick)).join('');
      }
      first.innerHTML=options(firstIndex);
      second.innerHTML=options(secondIndex<0 ? (firstIndex===0 ? 1 : 0) : secondIndex);
      const end=term()===1 ? AcademicPeriods.offset(plan.secondTerm,-1) : E.bounds(plan.year).end;
      const confirmed=view.timetableForTerm(term());
      body.querySelector('[data-range]').textContent=from+' ~ '+end+' · '+cls.name+'의 주간 기본시간표에 매주 적용합니다.'+
        (confirmed ? ' 현재 적용된 전담 배정도 바꾸려면 교환 후 전담시간표에서 다시 편성하고 적용하세요.' : '');
    }
    function draft() {
      if (form.elements.mode.value==='reset') return propose(plan,cls,term(),null);
      const coords=value=>value && {day:value.day,period:value.period};
      return propose(plan,cls,term(),{first:coords(slots[first.value]),second:coords(slots[second.value])});
    }
    function preview() {
      body.querySelector('[data-slots]').hidden=form.elements.mode.value==='reset';
      const next=draft();
      form.querySelector('[type="submit"]').disabled=Boolean(next.error);
      body.querySelector('[data-preview]').innerHTML=next.error ? '<p class="hint">'+h(next.error)+'</p>' :
        '<h3>적용 미리보기</h3>'+(next.changes.length ? '<div class="table-scroll"><table class="data-table"><thead><tr><th>적용 시작일</th><th>요일·교시</th><th>현재 수업</th><th>변경 후 수업</th></tr></thead><tbody>'+
          next.changes.map(row=>'<tr><td>'+row.from+'</td><td>'+h(slotName(row))+'</td><td>'+h(lessonName(row.previous))+'</td><td>'+h(lessonName(row.revised))+'</td></tr>').join('')+'</tbody></table></div>' :
          '<p>이 학기에 저장된 교환을 해제합니다. 현재 교시별 과목은 같습니다.</p>');
      AcademicImpact.render(view,body.querySelector('[data-exchange-impact]'),next.plan);
    }
    form.onchange=e=>{if (e.target===form.elements.term) refreshSlots();preview();};
    form.onsubmit=e=>{
      e.preventDefault();
      const next=draft();
      if(next.error) {preview();return;}
      const old=plan.classPlans;
      plan.classPlans=next.plan.classPlans;
      const saved=view.onChange({onSaveFailure(){if(old) plan.classPlans=old; else delete plan.classPlans;}});
      if(saved){view.close();view.notify(cls.name+' '+term()+'학기 기본시간표에 적용했습니다.');}
    };
    body.querySelector('[data-close]').onclick=view.close;
    refreshSlots();preview();
  }

  const api={propose,open};
  globalThis.AcademicClassExchange=api;
  if(typeof module!=='undefined' && module.exports) module.exports=api;
})();
