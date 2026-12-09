(() => {
  'use strict';

  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  }[c]));
  const title = year => year.year+'학년도 '+year.grade+'학년';
  const terms = [1,2];
  const label = {subject:'과목',activity:'활동'};

  const groups=year=>year.profile.groups.filter(group=>group.subjects.some(subject=>subject.optional));

  function editItem(holder, {getYear, term, selectedId, feedback, save, close}) {
    const year=getYear(), previous=year.autonomy;
    const original=previous.items.find(item=>item.id===selectedId);
    if (selectedId && !original) return;
    const availableGroups=groups(year);
    const selectedTerm=term || original?.term || previous.enabledTerms[0] || 1;
    const chosenGroup=original?.groupId || availableGroups[0].id;
    let busy=false;
    feedback.textContent='';
    const heading=original ? original.term ? '과목·활동 수정' : '기존 시수 학기 배정' : '과목·활동 추가';
    holder.innerHTML=`<form class="aut-form"><div class="aut-term-head"><h4>${esc(title(year))} · ${heading}</h4></div>
      <div class="aut-fields"><label>운영 학기<select name="term">${terms.map(n=>`<option value="${n}"${n===selectedTerm?' selected':''}>${n}학기</option>`).join('')}</select></label>
      <label>구분<select name="kind"><option value="subject"${original?.kind==='subject'?' selected':''}>과목</option><option value="activity"${original?.kind==='activity'?' selected':''}>활동</option></select></label>
      <label class="aut-name">과목·활동명<input type="text" name="name" required autocomplete="off" value="${esc(original?.name)}"></label>
      <label>관련 교과(군)<select name="groupId">${availableGroups.map(group=>`<option value="${esc(group.id)}"${group.id===chosenGroup?' selected':''}>${esc(group.name)}</option>`).join('')}</select></label>
      <label>시수(차시)<input type="number" name="hours" step="1" min="${original?.hours===0?0:1}" required value="${esc(original?.hours)}" inputmode="numeric"></label></div>
      <p class="aut-enable-note"></p><div class="aut-form-actions">
      ${original?'<button type="button" class="aut-remove" data-aut-remove>삭제</button>':''}
      <button type="button" data-aut-cancel>취소</button><button type="submit" class="aut-submit">저장</button></div></form>`;
    const form=holder.querySelector('form'), controls=form.elements;
    const note=holder.querySelector('.aut-enable-note');
    const hint=()=>{const n=Number(controls.term.value);note.textContent=getYear().autonomy.enabledTerms.includes(n)?'':`저장하면 ${n}학기 운영을 선택하고, 보관된 편성도 함께 반영합니다.`;};
    controls.term.onchange=hint;
    hint();
    controls.name.focus();
    holder.querySelector('[data-aut-cancel]').onclick=()=>close('');
    async function apply(remove) {
      if (busy) return;
      const latest=getYear().autonomy;
      const current=latest.items.find(item=>item.id===original?.id);
      if (original && JSON.stringify(current)!==JSON.stringify(original)) {
        feedback.textContent='다른 창에서 이 항목이 변경되었습니다. 편집을 취소한 뒤 최신 항목을 다시 선택하세요.';
        return;
      }
      let items=[...latest.items], enabledTerms=[...latest.enabledTerms];
      if (remove) {
        items=items.filter(item=>item.id!==original.id);
      } else {
        const name=controls.name.value.trim(), hours=controls.hours.valueAsNumber;
        if (!name || !Number.isSafeInteger(hours) || hours < (original?.hours===0?0:1)) {
          feedback.textContent='과목·활동명과 시수를 확인하세요.';
          return;
        }
        const term=Number(controls.term.value);
        const item={id:original?.id || (globalThis.crypto?.randomUUID?.() ?? 'item-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)),
          name,kind:controls.kind.value,term,groupId:controls.groupId.value,hours};
        if (!enabledTerms.includes(term)) enabledTerms.push(term);
        if (original) items=items.map(row=>row.id===item.id?item:row);
        else items.push(item);
      }
      busy=true;
      feedback.textContent='';
      for (const control of controls) control.disabled=true;
      let saved;
      try {
        saved=await save(latest,{enabledTerms:enabledTerms.sort(),items});
      } catch {
        saved=false;
      } finally {
        busy=false;
        for (const control of controls) control.disabled=false;
      }
      if (saved) close(remove?'학교자율시간 항목을 삭제했습니다.':'학교자율시간을 저장했습니다.');
      else feedback.textContent='학교자율시간을 저장하지 못했습니다. 최근 편성을 확인하고 다시 저장하세요.';
    }
    form.onsubmit=event=>{event.preventDefault();apply(false);};
    if (original) holder.querySelector('[data-aut-remove]').onclick=()=>{if (window.confirm('‘'+original.name+'’ 학교자율시간을 삭제할까요?')) apply(true);};
    return {term:selectedTerm,updateHint:hint};
  }

  function mount(host, {getState, save}) {
    let edit, busy=false, signature='';
    const reference=getState().years[0].profile.minimumTotal / 68;
    host.innerHTML=`<div class="aut-heading"><h3>학교자율시간</h3></div>
      <p class="aut-guide">소속 교육청 지침에 따라 운영할 학년과 학기를 선택하세요. 한 학기 1주 분량은 기준 시수로 편성하면 ${reference}차시이며, 학교가 배당한 연간 시수에 따라 달라집니다.
      <a href="https://westudy.busanedu.net/kor/sub0201.do" target="_blank" rel="noopener">편성 안내</a></p>
      <div class="aut-years" data-aut-years></div><div data-aut-form></div><p class="aut-feedback" role="status" data-aut-feedback></p>`;
    const list=host.querySelector('[data-aut-years]'), holder=host.querySelector('[data-aut-form]');
    const feedback=host.querySelector('[data-aut-feedback]');

    function itemRow(item, index, year) {
      const group=groups(year).find(group=>group.id===item.groupId);
      const caption=item.term ? '수정' : '학기 배정';
      return `<li><div><strong>${esc(item.name)}</strong>
        <small>${esc(label[item.kind])} · ${esc(group?.name || item.groupId)} · ${esc(item.hours)}차시</small></div>
        ${year.profile.applicable?`<button type="button" class="aut-link" data-aut-edit="${esc(item.id)}" data-year-index="${index}" aria-label="${esc(title(year)+' '+item.name+' '+caption)}">${caption}</button>`:''}</li>`;
    }

    function yearCard(year, index, annualTotal) {
      const {enabledTerms,items}=year.autonomy;
      const switches=terms.map(term=>{
        const active=enabledTerms.includes(term), kept=items.filter(item=>item.term===term).length;
        return `<label class="aut-term"><input type="checkbox" data-aut-toggle="${term}" data-year-index="${index}" ${active?'checked':''}
          aria-label="${esc(title(year)+' '+term+'학기 학교자율시간 운영')}"><span>${term}학기</span>${!active && kept ? `<small>${kept}건 보관</small>` : ''}</label>`;
      }).join('');
      const sections=terms.filter(term=>enabledTerms.includes(term)).map(term=>{
        const rows=items.filter(item=>item.term===term), total=rows.reduce((n,item)=>n+(Number.isSafeInteger(item.hours)?item.hours:0),0);
        const difference=total-reference;
        const comparison=difference ? `예시 ${reference}차시 대비 ${difference>0?'+':'−'}${Math.abs(difference)}차시` : `예시 ${reference}차시와 같음`;
        return `<div class="aut-term-plan" data-aut-term="${term}"><div class="aut-term-head"><div><b>${term}학기 · ${total}차시</b> <small>${comparison}</small></div>
          ${year.profile.applicable?`<button type="button" class="aut-add" data-aut-add="${term}" data-year-index="${index}" aria-label="${esc(title(year)+' '+term+'학기 과목·활동 추가')}">과목·활동 추가</button>`:''}</div>
          ${rows.length?`<ul>${rows.map(item=>itemRow(item,index,year)).join('')}</ul>`:''}</div>`;
      }).join('');
      const pending=items.filter(item=>item.term===0);
      const unassigned=pending.length?`<div class="aut-term-plan"><b>기존 연간 배당 · 학기 미지정</b>
        <ul>${pending.map(item=>itemRow(item,index,year)).join('')}</ul></div>`:'';
      const actual=annualTotal!=null && year.profile.applicable ? `<p class="aut-guide aut-actual">학교 배당 기준 1주 분량 · 연간 ${annualTotal.toLocaleString('ko-KR')} ÷ 34 ${annualTotal%34?'≈':'='} ${(annualTotal/34).toLocaleString('ko-KR',{maximumFractionDigits:2})}차시</p>` : '';
      return `<section class="aut-year" data-aut-year="${year.grade}" aria-label="${esc(title(year)+' 학교자율시간')}">
        <h4>${esc(title(year))}</h4>${year.profile.applicable?`<div class="aut-term-list">${switches}</div>`: '<p class="aut-guide">2022 개정 교육과정 적용 전 학년도</p>'}${actual}${sections}${unassigned}</section>`;
    }

    function refresh(yearTotals=window.AcademicBandAllocation.evaluate(getState()).yearTotals) {
      const years=getState().years, next=JSON.stringify([years.map(year=>year.autonomy),yearTotals]);
      if (next===signature) return;
      signature=next;
      list.innerHTML=years.map((year,index)=>yearCard(year,index,yearTotals[index])).join('');
      edit?.updateHint?.();
      lock(busy);
    }

    function lock(value) {
      busy=value;
      for (const control of list.querySelectorAll('input,button')) control.disabled=value || Boolean(edit);
    }

    function focusControl(selector) {
      const control=list.querySelector(selector);
      if (control) control.focus({preventScroll:true});
    }

    function closeForm() {
      const old=edit;
      edit=null;
      holder.replaceChildren();
      lock(false);
      if (old) focusControl(`[data-year-index="${old.index}"][data-aut-toggle="${old.term || 1}"]`);
    }

    async function write(index, previous, value) {
      lock(true);
      feedback.textContent='';
      let updated;
      try {updated=await save([{scope:'autonomy',id:index===0?'first':'second',previous,value}]);}
      finally {lock(false);}
      if (!updated) {
        feedback.textContent='학교자율시간을 저장하지 못했습니다. 최근 편성을 확인하고 다시 저장하세요.';
        signature='';
        refresh();
      }
      return updated;
    }

    function openForm(index, term, selectedId) {
      if (busy || edit) return;
      const opened=editItem(holder,{
        getYear:()=>getState().years[index],term,selectedId,feedback,
        save:(previous,value)=>write(index,previous,value),
        close:message=>{closeForm();feedback.textContent=message;}
      });
      if (!opened) return;
      edit={index,...opened};
      lock(false);
    }

    list.addEventListener('change',async event=>{
      const input=event.target.closest('[data-aut-toggle]');
      if (!input || busy || edit) return;
      const index=Number(input.dataset.yearIndex),term=Number(input.dataset.autToggle);
      const previous=getState().years[index].autonomy;
      const enabledTerms=previous.enabledTerms.filter(n=>n!==term);
      if (input.checked) enabledTerms.push(term);
      const enabled=input.checked;
      if (await write(index,previous,{enabledTerms:enabledTerms.sort(),items:previous.items})) {
        feedback.textContent=enabled?'':previous.items.some(item=>item.term===term)?'해제한 학기의 편성은 보관되며 합계에서 제외됩니다.':'';
      }
      focusControl(`[data-year-index="${index}"][data-aut-toggle="${term}"]`);
    });
    list.addEventListener('click',event=>{
      const control=event.target.closest('button[data-year-index]');
      if (!control) return;
      openForm(Number(control.dataset.yearIndex),Number(control.dataset.autAdd)||0,control.dataset.autEdit);
    });
    refresh();
    return {refresh};
  }

  window.AcademicAutonomyEditor={mount,editItem};
})();
