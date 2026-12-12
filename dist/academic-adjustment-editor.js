(function () {
  'use strict';

  const days = ['월', '화', '수', '목', '금'];
  const category = 'adjustmentPeriod';

  function open(ctx, {date, event:original} = {}) {
    const {E, escape} = ctx;
    const bounds = E.bounds(ctx.year);
    const first = original?.start || (date >= bounds.start && date <= bounds.end ? date : bounds.start);
    const id = original?.id || (globalThis.crypto?.randomUUID?.() ?? 'period-'+Date.now()+'-'+Math.random().toString(36).slice(2));
    const originalValue = JSON.stringify(original);
    const storageValue = () => {
      try {return ctx.storageKey ? localStorage.getItem(ctx.storageKey) : null;} catch {return null;}
    };
    const initialStorage = storageValue();
    const savedPeriods = ctx.plan.events.filter(item => item.category === category)
      .sort((a,b) => a.start.localeCompare(b.start) || a.title.localeCompare(b.title));
    const list = savedPeriods.length ? `<label class="adj-saved">등록한 기간<select name="saved">
      <option value="">새 기간 만들기</option>${savedPeriods.map(item => `<option value="${escape(item.id)}"${item.id===original?.id?' selected':''}>${escape(item.start+' ~ '+item.end+' · '+item.title)}</option>`).join('')}</select></label>` : '';
    const numeric = (attrs, label, value) => `<input type="number" min="1" max="${E.MAX_PERIODS}" step="1" inputmode="numeric"
      aria-label="${escape(label)}" ${attrs} value="${Number.isInteger(value)?value:''}" placeholder="—">`;
    const rows = ctx.plan.grades.map(({grade}) => {
      const values=original?.gradePeriods?.[grade] || days.map(()=>null);
      const uniform=values.every(v=>v===values[0]) ? values[0] : null;
      return `<tr data-grade="${grade}"><th scope="row">${grade}학년</th>
        <td class="adj-all">${numeric('data-all',grade+'학년 월~금 일괄 교시',uniform)}</td>
        ${days.map((day,i)=>`<td>${numeric('data-day="'+i+'"',grade+'학년 '+day+'요일 교시',values[i])}</td>`).join('')}
        <td><button type="button" data-clear aria-label="${grade}학년 입력 지우기">비우기</button></td></tr>`;
    }).join('');
    const body=ctx.modal('조정기·단축기',`<form class="adj-form">${list}
      <div class="adj-dates"><label class="adj-title">기간 이름<input type="text" name="title" maxlength="100" required value="${escape(original?.title || '단축기')}"></label>
      <label>시작일<input type="date" name="start" required min="${bounds.start}" max="${bounds.end}" value="${first}"></label>
      <label>종료일<input type="date" name="end" required min="${first}" max="${bounds.end}" value="${original?.end || first}"></label></div>
      <section><h3>학년별 하루 교시</h3><p class="hint">월~금이 같으면 ‘일괄’에 한 번만 입력하세요. 다른 요일은 개별로 바꿀 수 있습니다. 빈칸은 기존 편성을 따르고, 토·일요일과 휴업일은 건너뜁니다.</p>
      <div class="adj-grid"><table><thead><tr><th scope="col">학년</th><th scope="col" class="adj-all">일괄</th>
      ${days.map(d=>'<th scope="col">'+d+'</th>').join('')}<th scope="col"><span class="adj-sr">행 지우기</span></th></tr></thead><tbody>${rows}</tbody></table></div></section>
      <section class="adj-preview"><h3>운영 시수 미리보기</h3><div data-preview aria-live="polite"></div><div data-impact></div></section>
      <p class="error adj-error" role="alert"></p><div class="button-row">
      ${original?'<button class="outline-btn adj-remove" type="button" data-remove>기간 삭제</button>':''}
      <button type="button" class="outline-btn" data-hwpx>한글 파일 받기</button>
      <button type="button" class="outline-btn" data-xlsx>엑셀 파일 받기</button>
      <button type="button" class="outline-btn" data-cancel>취소</button><button type="submit" class="primary-btn">기간 저장</button></div></form>`);
    const form=body.querySelector('.adj-form'), fields=form.elements, feedback=form.querySelector('.adj-error');
    const gradeRows=[...form.querySelectorAll('tr[data-grade]')];
    const dialog=form.closest('dialog');
    const listeners=new AbortController();
    let timer, deleting=false;
    function stop() {clearTimeout(timer); listeners.abort();}
    dialog.addEventListener('close',stop,{once:true,signal:listeners.signal});

    function draft() {
      const gradePeriods={}, target=[];
      for (const row of gradeRows) {
        const grade=Number(row.dataset.grade);
        const values=[...row.querySelectorAll('[data-day]')].map(input => input.value==='' ? null : input.valueAsNumber);
        if (values.some(v=>v!=null)) {target.push(grade); gradePeriods[grade]=values;}
      }
      return {id,title:fields.title.value.trim(),start:fields.start.value,end:fields.end.value,
        type:'length',category,scope:'grades',target,gradePeriods};
    }
    const initialDraft=JSON.stringify(draft());
    const hasChanges=()=>initialDraft!==JSON.stringify(draft()) || !form.checkValidity();
    const confirmDiscard=()=>!hasChanges() || window.confirm('저장하지 않은 입력이 있습니다. 입력을 버리고 이동할까요?');
    function proposed(events, value) {
      if (!original) return [...events,value];
      return value ? events.map(item=>item.id===id?value:item) : events.filter(item=>item.id!==id);
    }
    function preview() {
      const area=form.querySelector('[data-preview]'), value=draft();
      const impact=form.querySelector('[data-impact]');
      impact.replaceChildren();
      if (!form.checkValidity() || !value.target.length) {
        area.classList.remove('error');
        area.textContent='기간과 조정할 교시를 입력하면 학년별 변동을 확인할 수 있습니다.';
        return;
      }
      const error=E.validateEvent(ctx.plan,value);
      area.classList.toggle('error',Boolean(error));
      if(error) {
        area.textContent=error;
        return;
      }
      const next={...ctx.plan,events:proposed(ctx.plan.events,value)};
      const start=original?.start && original.start<value.start ? original.start : value.start;
      const end=original?.end && original.end>value.end ? original.end : value.end;
      const dates=E.datesBetween(start,end);
      const grades=new Set([...value.target,...(original?.target || [])]);
      const signed=n=>n>0?'+'+n:String(n);
      const items=ctx.plan.grades.filter(row=>grades.has(row.grade)).map(row=>{
        let before=0, after=0;
        const changes=[0,0];
        for(const iso of dates) {
          const old=ctx.school?.byDate.get(iso)?.get(row.id) || E.resolveDay(ctx.plan,row.id,iso);
          const updated=E.resolveDay(next,row.id,iso);
          before+=old.lessons.length;
          after+=updated.lessons.length;
          changes[updated.term-1]+=updated.lessons.length-old.lessons.length;
        }
        return `<tr><th scope="row">${row.grade}학년</th><td>${before}</td><td>${after}</td><td>${signed(changes[0])}</td><td>${signed(changes[1])}</td></tr>`;
      }).join('');
      area.innerHTML=`<p class="hint">${start} ~ ${end} · 단위 차시</p><table><thead><tr><th scope="col">학년</th><th scope="col">변경 전</th><th scope="col">적용 후</th><th scope="col">1학기 증감</th><th scope="col">2학기 증감</th></tr></thead><tbody>${items}</tbody></table>`;
      if (hasChanges()) AcademicImpact.render(ctx,impact,next);
    }
    function schedulePreview() {
      feedback.textContent='';
      clearTimeout(timer);
      timer=setTimeout(preview,100);
    }
    function updateRow(row, field) {
      const inputs=[...row.querySelectorAll('[data-day]')];
      const bulk=row.querySelector('[data-all]');
      if(field===bulk) {
        if(bulk.validity.valid) inputs.forEach(input=>{input.value=bulk.value;});
      } else {
        bulk.value=inputs.every(input=>input.validity.valid && input.value===inputs[0].value) ? inputs[0].value : '';
      }
      row.querySelector('[data-clear]').disabled=!bulk.value && inputs.every(input=>!input.value);
    }
    for (const row of gradeRows) updateRow(row,null);
    form.addEventListener('input', e=>{
      const field=e.target;
      if(field===fields.saved) return;
      if(field===fields.start && E.isDate(field.value)) {
        fields.end.min=field.value;
        if(fields.end.value<field.value) fields.end.value=field.value;
      }
      const row=field.closest('tr[data-grade]');
      if(row) updateRow(row,field);
      schedulePreview();
    });
    form.addEventListener('click',e=>{
      const clear=e.target.closest('[data-clear]');
      if(!clear) return;
      const row=clear.closest('tr');
      row.querySelectorAll('input').forEach(input=>{input.value='';});
      updateRow(row,null);
      row.querySelector('[data-all]').focus();
      schedulePreview();
    });
    if(fields.saved) fields.saved.onchange=()=>{
      const selected=savedPeriods.find(item=>item.id===fields.saved.value);
      if(!confirmDiscard()) {fields.saved.value=original?.id || '';return;}
      stop();
      open(ctx,{date:first,event:selected});
    };
    form.querySelector('[data-cancel]').onclick=()=>{if(confirmDiscard()) ctx.close();};
    body.querySelector('.dialog-heading button').onclick=()=>{if(confirmDiscard()) ctx.close();};
    dialog.addEventListener('cancel',e=>{if(!confirmDiscard()) e.preventDefault();},{signal:listeners.signal});
    function apply(remove) {
      const value=remove ? null : draft();
      if(value && !value.target.length) {feedback.textContent='조정할 학년의 교시를 한 칸 이상 입력하세요.';return;}
      if (storageValue()!==initialStorage || JSON.stringify(ctx.plan.events.find(item=>item.id===id))!==originalValue) {
        feedback.textContent='다른 창에서 학년도 자료가 변경되었습니다. 최근 자료를 확인한 뒤 다시 열어 주세요.';
        return;
      }
      const error=remove ? E.validateRemoval(ctx.plan,id) : E.validateEvent(ctx.plan,value);
      if(error) {feedback.textContent=error;return;}
      const previousEvents=ctx.plan.events;
      ctx.plan.events=proposed(previousEvents,value);
      const success=ctx.onChange({onSaveFailure:()=>{ctx.plan.events=previousEvents;}});
      if(success===false) {feedback.textContent='기간을 저장하지 못했습니다. 브라우저 저장 공간을 확인하세요.';return;}
      stop();
      ctx.close();
      ctx.notify(remove?'조정 기간을 삭제했습니다.':'학년별 조정 기간을 저장했습니다.');
    }
    form.onsubmit=e=>{e.preventDefault();apply(deleting);};
    function download(format) {
      if(!form.reportValidity()) return;
      const value=draft();
      if(!value.target.length) {feedback.textContent='파일에 담을 학년의 교시를 입력하세요.';return;}
      const error=E.validateEvent(ctx.plan,value);
      if(error) {feedback.textContent=error;return;}
      const plan={...ctx.plan,events:proposed(ctx.plan.events,value)};
      const label=format==='xlsx' ? '엑셀' : '한글';
      try {
        const tables=AcademicExportTables.adjustments({...ctx,plan},value.id);
        AcademicExports.downloadTables(ctx.year+'학년도 조정기·단축기 '+value.start+' '+value.title,
          AcademicExports.withPlanStatus(tables,plan),format);
        ctx.notify('현재 입력한 기간과 교시를 '+label+' 파일로 내보냈습니다.');
      } catch {feedback.textContent='조정기·단축기 '+label+' 파일을 만들지 못했습니다.';}
    }
    form.querySelector('[data-hwpx]').onclick=()=>download('hwpx');
    form.querySelector('[data-xlsx]').onclick=()=>download('xlsx');
    if(original) form.querySelector('[data-remove]').onclick=()=>{
      clearTimeout(timer);
      deleting=!deleting;
      feedback.textContent='';
      const submit=form.querySelector('[type=submit]');
      submit.textContent=deleting ? '삭제 확정' : '기간 저장';
      submit.formNoValidate=deleting;
      form.querySelector('[data-remove]').textContent=deleting ? '삭제 취소' : '기간 삭제';
      for(const section of form.querySelectorAll('.adj-saved,.adj-dates,section:not(.adj-preview),[data-hwpx],[data-xlsx]')) {
        section.hidden=deleting;
      }
      form.querySelector('.adj-preview h3').textContent=deleting ? '기간 삭제 미리보기' : '운영 시수 미리보기';
      if (!deleting) {preview();return;}
      const area=form.querySelector('[data-preview]');
      area.classList.remove('error');
      area.textContent='‘'+original.title+'’ 기간을 삭제하면 기존 편성으로 돌아갑니다.';
      AcademicImpact.render(ctx,form.querySelector('[data-impact]'),{...ctx.plan,events:proposed(ctx.plan.events,null)});
    };
    preview();
  }

  globalThis.AcademicAdjustmentEditor={open};
})();
