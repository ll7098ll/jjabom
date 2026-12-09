(() => {
  'use strict';
  const dates=globalThis.TimetableVisits, days=['월','화','수','목','금'];
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const uid=()=>globalThis.crypto?.randomUUID?.() || 'rot-'+Date.now().toString(36)+Math.random().toString(36).slice(2);
  const options=items=>items.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+'</option>').join('');
  function open(model, lessons, onSave, {date,schoolPlan}={}) {
    const groups=model.rotations || [], dialog=document.createElement('dialog');
    const byClass=new Map(model.classes.map(c=>[c.id,c.name]));
    const grades=[...new Set(model.classes.map(c=>globalThis.TimetableEngine.gradeOf(c)))].filter(Boolean).sort((a,b)=>a-b);
    const baseDate=date || dates.today();
    const makeBlank=()=>({id:uid(),title:'',teacherId:'',role:'예술강사',roomId:'',start:baseDate,end:dates.shiftDate(baseDate,27)||baseDate,targets:[],slots:[],extraSlots:[],excludedDates:[]});
    let config, previous, newTeacher, preview, initialValues;
    const values = () => JSON.stringify({fields:[...dialog.querySelectorAll('input,select:not(#rot-group)')]
      .map(input => [input.id, input.value, input.checked]), extras:config?.extraSlots, omissions:config?.excludedDates});
    const hasChanges = () => values() !== initialValues;
    const requestClose = EditorGuard.attach(dialog, hasChanges);
    const el=id=>dialog.querySelector('#rot-'+id);
    const selected=kind=>[...dialog.querySelectorAll('[data-'+kind+']:checked')];
    dialog.className='visit-dialog rotation-dialog';
    dialog.setAttribute('aria-labelledby','rot-heading');
    dialog.innerHTML='<header class="ve-head"><div><h2 id="rot-heading">학급 순환 배정</h2><p>학급별 목표 차시를 정하고 강사가 올 수 있는 시간에 나누어 배정하세요.</p></div><button type="button" class="ve-close" data-close aria-label="닫기">×</button></header><div class="ve-scroll rot-body"></div><footer class="ve-footer"><div role="alert" id="rot-feedback"></div><div class="ve-actions"><button type="button" data-close>닫기</button><button type="button" id="rot-preview">배정 미리보기</button><button type="button" class="ve-primary" id="rot-save" disabled>순환 배정 저장</button></div></footer>';
    if (schoolPlan) dialog.querySelector('.ve-head p').prepend(schoolPlan.year+'학년도 '+model.integration.term+'학기 · ');
    function listDates() {
      el('extras').innerHTML=config.extraSlots.map((s,i)=>'<button type="button" data-extra="'+i+'" aria-label="'+esc(s.date)+' '+(s.slot%8+1)+'교시 삭제">'+esc(s.date)+' '+(s.slot%8+1)+'교시 ×</button>').join('');
      el('omits').innerHTML=config.excludedDates.map((d,i)=>'<button type="button" data-omit="'+i+'" aria-label="'+esc(d)+' 제외일 삭제">'+esc(d)+' ×</button>').join('');
    }
    function load(id) {
      previous=groups.find(g=>g.id===id);
      config=previous?structuredClone(previous):makeBlank();
      newTeacher=uid(); preview=null;
      const hours=new Map(config.targets.map(t=>[t.classId,t.hours]));
      const lessonCount=(model.visits||[]).filter(v=>v.rotationId===id).length;
      dialog.querySelector('.rot-body').innerHTML=`
        <label>순환 계획<select id="rot-group"><option value="">새 순환 계획</option>${options(groups.map(g=>({id:g.id,name:g.title+' · '+(model.teachers.find(t=>t.id===g.teacherId)?.name||'')})))}</select></label>
        ${previous?'<div class="rot-saved">저장된 수업 '+lessonCount+'건 · 다시 배정해 저장하면 이 계획의 개별 수정도 새 배정으로 바뀝니다. <button type="button" id="rot-delete">계획 삭제</button></div>':''}
        <div class="ve-fields"><label>수업명<input id="rot-title" value="${esc(config.title)}" placeholder="예: 연극 수업"></label>
        ${schoolPlan ? `<label>시수를 반영할 교과<select id="rot-subject"><option value="">미지정</option>${options([...new Map(grades.flatMap(grade=>AcademicCurriculum.get(grade,schoolPlan.year).subjects.map(subject=>[subject.id,subject]))).values()])}</select></label>` : ''}
        <label>담당 역할<select id="rot-role">${['예술강사','보건','영양','사서','상담','기타'].map(r=>'<option>'+r+'</option>').join('')}</select></label>
        <label>담당 교사·강사<select id="rot-teacher"><option value="">새 담당자 등록</option>${options(model.teachers)}</select></label>
        <label id="rot-name-wrap">새 담당자 이름<input id="rot-name"></label>
        <label>특별실<select id="rot-room"><option value="">미지정</option>${options(model.rooms||[])}</select></label></div>
        <fieldset><legend>학급과 목표 차시</legend>
        <div class="rot-bulk"><button type="button" data-grade="all">전체 선택</button>${grades.map(g=>'<button type="button" data-grade="'+g+'">'+g+'학년 선택</button>').join('')}<button type="button" data-grade="none">선택 해제</button></div>
        <div class="rot-bulk"><label>공통 차시<input type="number" min="1" max="999" value="1" id="rot-common"></label><button type="button" id="rot-apply">선택한 반에 적용</button></div>
        <div class="rot-classes">${model.classes.map(c=>'<div><label><input type="checkbox" data-cls value="'+esc(c.id)+'" '+(hours.has(c.id)?'checked':'')+'>'+esc(c.name)+'</label><input aria-label="'+esc(c.name)+' 목표 차시" type="number" min="1" max="999" data-hours value="'+(hours.get(c.id)||1)+'"></div>').join('')||'학급 관리에서 학급을 먼저 추가하세요.'}</div></fieldset>
        <fieldset><legend>강사가 올 수 있는 시간</legend><div class="ve-fields"><label>시작일<input type="date" id="rot-start" value="${esc(config.start)}"></label><label>종료일<input type="date" id="rot-end" value="${esc(config.end)}"></label></div>
        <p>매주 가능한 교시를 고르거나, 아래에 날짜별 교시만 추가하세요.</p>
        <div class="rot-grid"><span></span>${days.map(d=>'<b>'+d+'</b>').join('')}${Array.from({length:model.periods},(_,p)=>'<b>'+(p+1)+'교시</b>'+days.map((d,i)=>'<label><input type="checkbox" data-slot value="'+(i*8+p)+'" aria-label="매주 '+d+'요일 '+(p+1)+'교시" '+(config.slots.includes(i*8+p)?'checked':'')+'></label>').join('')).join('')}</div>
        <div class="rot-bulk"><label>추가 날짜<input type="date" id="rot-extra-date"></label><label>교시<select id="rot-period">${Array.from({length:model.periods},(_,p)=>'<option value="'+p+'">'+(p+1)+'교시</option>').join('')}</select></label><button type="button" id="rot-add-extra">날짜별 교시 추가</button></div><div class="rot-chips" id="rot-extras"></div>
        <div class="rot-bulk"><label>제외 날짜<input type="date" id="rot-omit-date"></label><button type="button" id="rot-add-omit">제외일 추가</button></div><div class="rot-chips" id="rot-omits"></div></fieldset><div id="rot-result" aria-live="polite"></div>`;
      el('group').value=previous?.id||''; el('role').value=config.role; el('room').value=config.roomId||''; el('teacher').value=config.teacherId; el('name-wrap').hidden=!!config.teacherId;
      if (schoolPlan) el('subject').value = config.academicSubjectId || '';
      listDates(); el('feedback').textContent=''; el('save').disabled=true;
      initialValues=values();
    }
    function invalidate() { preview=null; el('save').disabled=true; el('result').replaceChildren(); el('feedback').textContent=''; }
    function calculate() {
      invalidate();
      const name=el('name').value.trim(), title=el('title').value.trim(), teacherId=el('teacher').value || newTeacher;
      if (!title || (teacherId===newTeacher && !name)) {el('feedback').textContent=!title?'수업명을 입력하세요.':'담당자 이름을 입력하세요.';el(!title?'title':'name').focus();return;}
      if (teacherId===newTeacher && model.teachers.some(t=>t.name.trim()===name)) {el('feedback').textContent='이미 등록된 담당자입니다. 목록에서 선택하세요.';el('teacher').focus();return;}
      const teachers=teacherId===newTeacher?[...model.teachers,{id:newTeacher,name,blocked:[]}]:model.teachers;
      Object.assign(config,{title,teacherId,role:el('role').value,roomId:el('room').value,start:el('start').value,end:el('end').value,
        slots:selected('slot').map(n=>Number(n.value)), targets:selected('cls').map(n=>({classId:n.value,hours:n.parentElement.parentElement.querySelector('[data-hours]').valueAsNumber}))});
      if (schoolPlan) {
        config.academicSubjectId = el('subject').value;
        if (config.academicSubjectId && config.targets.some(t => {
          const grade = TimetableEngine.gradeOf(model.classes.find(c=>c.id === t.classId));
          return !AcademicCurriculum.get(grade,schoolPlan.year).subjects.some(s=>s.id===config.academicSubjectId);
        })) { el('feedback').textContent = '대상 학년에서 편성할 수 있는 교과를 고르거나 학년별로 순환 계획을 나누세요.'; return; }
      }
      const result=globalThis.TimetableRotation.plan({...model,teachers},lessons,config,schoolPlan);
      if (result.error) {el('feedback').textContent=result.error;return;}
      const counts=new Map();
      for(const s of result.sessions) counts.set(s.classId,(counts.get(s.classId)||0)+1);
      el('result').innerHTML='<h3>배정 미리보기 · '+result.sessions.length+'차시</h3><p>'+config.targets.map(t=>esc(byClass.get(t.classId))+' '+(counts.get(t.classId)||0)+'/'+t.hours+'차시').join(' · ')+'</p><ol>'+result.sessions.map(s=>'<li>'+esc(s.date)+' ('+days[Math.floor(s.slot/8)]+') '+(s.slot%8+1)+'교시 · '+esc(byClass.get(s.classId))+'</li>').join('')+'</ol>';
      if(result.missing.length) {
        el('result').insertAdjacentHTML('beforeend','<h3>부족한 차시</h3><p>'+result.missing.map(t=>esc(byClass.get(t.classId))+' '+t.hours+'차시').join(', ')+'</p>');
        if(result.conflicts.length>1) el('result').insertAdjacentHTML('beforeend','<h3>겹치는 일정</h3><ol>'+
          result.conflicts.map(reason=>'<li>'+esc(reason)+'</li>').join('')+'</ol>');
        el('feedback').textContent=[result.conflicts[0] || '목표 차시를 모두 배정할 수 없습니다.', '가능한 시간을 추가하세요.'].join(' ');
      } else {preview={sessions:result.sessions,teachers}; el('save').disabled=false;}
      el('result').scrollIntoView({block:'nearest'});
    }
    dialog.addEventListener('input',e=>{
      if (e.target.id==='rot-group') return;
      invalidate();
      if (e.target===el('teacher')) el('name-wrap').hidden=!!el('teacher').value;
      if (e.target.matches('[data-cls]') && e.target.checked) {
        const h=e.target.parentElement.parentElement.querySelector('[data-hours]');
        if(h.value==='1' && el('common').validity.valid && el('common').value) h.value=el('common').value;
      }
    });
    dialog.addEventListener('change',e=>{
      if(e.target===el('group')) {
        if(!hasChanges() || confirm('작성 중인 변경을 닫고 다른 계획을 열까요?')) load(e.target.value);
        else e.target.value=previous?.id||'';
      }
    });
    dialog.addEventListener('click',e=>{
      const b=e.target.closest('button'); if(!b)return;
      if(b.hasAttribute('data-close')) {requestClose();return;}
      if(b.id==='rot-preview') {calculate();return;}
      if(b.id==='rot-save' && preview) {
        const visits=preview.sessions.map(s=>({id:uid(),rotationId:config.id,title:config.title,role:config.role,teacherId:config.teacherId,classId:s.classId,...(config.roomId?{roomId:config.roomId}:{}),...(config.academicSubjectId?{academicSubjectId:config.academicSubjectId}:{}),start:s.date,end:s.date,slot:s.slot}));
        const draft={...model,teachers:preview.teachers,rotations:[...groups.filter(g=>g.id!==config.id),config],visits:[...(model.visits||[]).filter(v=>v.rotationId!==config.id),...visits]};
        const issue=dates.validate(draft,lessons,schoolPlan);
        if(issue){el('feedback').textContent=issue;return;}
        const error = onSave(draft,visits[0].start);
        if (typeof error === 'string') { el('feedback').textContent = error; return; }
        dialog.close();return;
      }
      if(b.id==='rot-delete' && previous && confirm('이 순환 계획과 연결된 수업을 모두 삭제할까요?')) {
        const error=onSave({...model,rotations:groups.filter(g=>g.id!==previous.id),visits:(model.visits||[]).filter(v=>v.rotationId!==previous.id)},null);
        if(typeof error==='string'){el('feedback').textContent=error;return;}
        dialog.close();return;
      }
      if(b.dataset.grade!==undefined) {
        const grade=b.dataset.grade;
        dialog.querySelectorAll('[data-cls]').forEach((n,i)=>{
          if(grade==='none') n.checked=false;
          else if(grade==='all'||String(globalThis.TimetableEngine.gradeOf(model.classes[i]))===grade) {
            if(!n.checked && el('common').value && el('common').validity.valid) n.parentElement.parentElement.querySelector('[data-hours]').value=el('common').value;
            n.checked=true;
          }
        });invalidate();
      } else if(b.id==='rot-apply') {
        if(!el('common').value || !el('common').reportValidity())return;
        selected('cls').forEach(n=>n.parentElement.parentElement.querySelector('[data-hours]').value=el('common').value);invalidate();
      } else if(b.id==='rot-add-extra'||b.id==='rot-add-omit') {
        const extra=b.id==='rot-add-extra', d=el(extra?'extra-date':'omit-date').value;
        if(!d || d<el('start').value || d>el('end').value){el('feedback').textContent='기간 안의 날짜를 선택하세요.';return;}
        const day=(new Date(d+'T00:00:00Z').getUTCDay()+6)%7;
        if(extra && day>4){el('feedback').textContent='수업 날짜는 월요일부터 금요일 중에서 선택하세요.';return;}
        const slot=day*8+Number(el('period').value);
        if(extra && !config.extraSlots.some(s=>s.date===d && s.slot===slot))config.extraSlots.push({date:d,slot});
        if(!extra && !config.excludedDates.includes(d))config.excludedDates.push(d);
        invalidate();listDates();
      } else if(b.dataset.extra!==undefined || b.dataset.omit!==undefined) {
        if(b.dataset.extra!==undefined)config.extraSlots.splice(Number(b.dataset.extra),1);
        else config.excludedDates.splice(Number(b.dataset.omit),1);
        invalidate();listDates();
      }
    });
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    load('');document.body.append(dialog);dialog.showModal();
    return dialog;
  }
  globalThis.RotationEditor={open};
})();
