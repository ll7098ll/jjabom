(() => {
  'use strict';
  const D = TimetableDrafts, engine = TimetableEngine;
  const $ = id => document.getElementById(id);
  const names = rows => new Map((rows || []).map(row=>[row.id,row.name]));
  const when = slot => engine.DAYS[Math.floor(slot/8)]+'요일 '+(slot%8+1)+'교시';
  const code = i => 'ABC'[i]+'안';

  function bind({state,change,saveOptions,apply,goTo,showLesson,escape}) {
    const dialog = $('draft-dialog'), body = $('draft-body'), error = $('draft-error');
    const lessonDialog = $('lesson-dialog');
    const partner = $('move-partner'), day = $('move-day'), period = $('move-period');
    let dragIndex = null;
    const valid = () => {
      if (!state().stale) return true;
      invalidate();
      return false;
    };
    function invalidate() {
      const message = '다른 창에서 편성을 변경했습니다. 새로고침 후 다시 확인하세요.';
      if (dialog.open) error.textContent = message;
      if (lessonDialog.open) $('lesson-error').textContent = message;
    }

    function lesson(at,drop) {
      const {model,result} = state(), rows = result.lessons;
      const group = D.block(model,rows,at);
      const origin = rows[group[0]].slot;
      const pinned = group.some(i=>D.locked(model,rows[i]));
      const teachers = names(model.teachers), classes = names(model.classes), subjects = names(model.subjects);
      const pair = group.length===2;
      $('lesson-time').textContent = when(origin)+(pair ? ' ~ '+(origin%8+2)+'교시' : '');
      $('lock-lesson').textContent = pinned ? '고정 해제' : '수업 고정';
      $('move-lesson').disabled = pinned;
      $('move-editor').hidden = true;
      $('lesson-rule').textContent = (pair ? '연속 두 차시는 함께 조정합니다. ' : '')+
        (pinned ? '다시 생성해도 이 시간이 유지됩니다.' : '기본 주간표를 바꾸면 매주 반영됩니다.');
      $('lesson-error').textContent = '';
      $('lock-lesson').onclick = () => {
        if (!valid()) return;
        const next = D.lock(model,rows,at);
        const issue = change(next,result,pinned ? '수업 고정을 해제했습니다.' : '수업을 고정했습니다.');
        if (issue) $('lesson-error').textContent = issue;
        else lessonDialog.close();
      };
      const destination = () => Number(day.value)*8+Number(period.value);
      function preview() {
        const other = Number(partner.value);
        const next = D.move(model,rows,at,destination(),other);
        const info = $('move-info');
        info.classList.toggle('draft-error',!!next.error);
        const start = other<0 ? destination() : rows[D.block(model,rows,other)[0]].slot;
        info.textContent = next.error || when(origin)+(other<0 ? ' → ' : ' ↔ ')+when(start);
        $('move-save').disabled = !!next.error;
        $('move-save').textContent = other<0 ? '이동하기' : '교환하기';
        $('move-save').onclick = () => {
          if (next.error || !valid()) return;
          const issue = change(model,{ok:true,lessons:next.lessons},other<0 ? '수업을 이동했습니다.' : '두 수업을 교환했습니다.');
          if (issue) $('lesson-error').textContent = issue;
          else lessonDialog.close();
        };
      }
      function partners(preferred) {
        const slot = destination();
        const options = [new Option('이 수업만 이동',-1)];
        const seen = new Set();
        let suggested = -1;
        rows.forEach((row,i)=>{
          if (row.slot!==slot || group.includes(i)) return;
          const swap = D.block(model,rows,i);
          if (swap.length!==group.length || seen.has(swap[0])) return;
          seen.add(swap[0]);
          const title = [classes.get(row.classId),subjects.get(row.subjectId),teachers.get(row.teacherId)].join(' · ');
          options.push(new Option('교환 · '+title,i));
          if (row.teacherId===rows[at].teacherId || row.classId===rows[at].classId) suggested=i;
        });
        partner.replaceChildren(...options);
        if (options.some(o=>o.value===String(preferred))) partner.value=String(preferred);
        else if (suggested>=0) partner.value=String(suggested);
        preview();
      }
      function edit() {
        $('move-editor').hidden=false;
        day.replaceChildren(...engine.DAYS.map((label,i)=>new Option(label+'요일',i)));
        period.replaceChildren(...Array.from({length:model.periods},(_,i)=>new Option((i+1)+'교시',i)));
        const slot = drop?.slot ?? origin;
        day.value=String(Math.floor(slot/8));
        period.value=String(slot%8);
        day.onchange=period.onchange=()=>partners();
        partner.onchange=preview;
        partners(drop?.partner);
        day.focus();
      }
      $('move-lesson').onclick=edit;
      if (drop && !pinned) edit();
    }

    const wrap = $('table-wrap');
    function clearDrag() {
      wrap.querySelector('.drop-target')?.classList.remove('drop-target');
    }
    wrap.addEventListener('dragstart',event=>{
      const item = event.target.closest('[draggable="true"][data-lesson]');
      if (!item) return;
      dragIndex=Number(item.dataset.lesson);
      event.dataTransfer.effectAllowed='move';
      event.dataTransfer.setData('text/plain',item.textContent.trim());
    });
    wrap.addEventListener('dragover',event=>{
      const cell=event.target.closest('[data-slot]');
      if (!cell || dragIndex===null) return;
      event.preventDefault();
      if (!cell.classList.contains('drop-target')) { clearDrag(); cell.classList.add('drop-target'); }
    });
    wrap.addEventListener('dragend',()=>{clearDrag();dragIndex=null;});
    wrap.addEventListener('drop',event=>{
      const cell=event.target.closest('[data-slot]');
      if (!cell || dragIndex===null) return;
      event.preventDefault();
      const at=dragIndex;
      clearDrag();
      dragIndex=null;
      showLesson(at,{slot:Number(cell.dataset.slot),partner:event.target.closest('[data-lesson]')?.dataset.lesson});
    });

    function open(title) {
      $('draft-title').textContent = title;
      error.textContent = '';
      body.replaceChildren();
      dialog.showModal();
      dialog.scrollTop = 0;
    }
    function feedback(quality) {
      if (!quality) return '';
      const {score,unmet} = quality;
      return '<strong class="draft-score">'+score+'점</strong>'+
        (unmet.length ? '<details><summary>희망 미반영 '+unmet.length+'건</summary><ul>'+
          unmet.map(line=>'<li>'+escape(line)+'</li>').join('')+'</ul></details>' : '<span>희망 조건 충족</span>');
    }

    function compare() {
      if (!valid()) return;
      const {model,result,history,term} = state();
      const current = result.ok ? result.lessons : [];
      const teachers = names(model.teachers), classes = names(model.classes), subjects = names(model.subjects);
      const locations = names(model.rooms), requirements = new Map(model.requirements.map(r=>[r.id,r]));
      let options = history.options;
      let activeSearch;
      open(term+'학기 편성안 비교');
      body.innerHTML = '<p>현재 초안은 그대로 두고 최대 세 가지 주간 배치를 비교합니다. 같은 배치는 한 번만 표시합니다.</p>'+
        '<div class="draft-row"><button type="button" id="make-options"></button><span id="option-status" role="status"></span></div>'+
        '<div class="draft-row" id="save-current" hidden><label>저장 위치 <select id="save-target"></select></label>'+
        '<button type="button" id="save-option">현재 초안을 비교안에 저장</button></div>'+
        '<div id="option-cards"></div>'+
        '<div id="option-plan"><label>비교 대상 <select id="option-target"></select></label><div id="option-grid" tabindex="0"></div></div>';
      const target=$('option-target'), button=$('make-options'), status=$('option-status');
      const targets = [{label:'전교'}];
      for (const [field,title,map] of [['teacherId','교사',teachers],['classId','학급',classes],['roomId','특별실',locations]])
        for (const [id,name] of map) targets.push({field,id,label:title+' · '+name});
      target.replaceChildren(...targets.map((t,i)=>new Option(t.label,i)));
      const outside = () => current.length && !options.some(rows=>D.signature(rows)===D.signature(current));
      const position = $('save-target');
      $('save-option').onclick=()=>{
        if (!valid() || button.disabled || !outside()) return;
        const i=Number(position.value);
        if (options[i] && !window.confirm(code(i)+'을 현재 초안으로 교체할까요? 나머지 비교안은 유지합니다.')) return;
        const updated=options.slice();
        updated[i]=current;
        const issue=saveOptions(updated);
        if (issue) { error.textContent=issue; return; }
        options=updated;
        error.textContent='';
        status.textContent='현재 초안을 '+code(i)+'으로 저장했습니다.';
        render();
      };
      function grid() {
        const {field,id} = targets[Number(target.value)];
        const baseline = outside();
        const columns = baseline ? [current,...options] : options;
        const cells = columns.map(rows=>{
          const slots = new Map();
          for (const row of rows) {
            const req=requirements.get(row.requirementId);
            if (field && req[field]!==id) continue;
            if (!slots.has(row.slot)) slots.set(row.slot,[]);
            slots.get(row.slot).push([classes.get(row.classId),subjects.get(row.subjectId),teachers.get(row.teacherId),
              locations.get(req.roomId)].filter(Boolean).map(escape).join(' · '));
          }
          return slots;
        });
        const times = [...new Set(cells.flatMap(map=>[...map.keys()]))].sort((a,b)=>a-b);
        $('option-grid').innerHTML = '<table><thead><tr><th>요일·교시</th>'+(baseline ? '<th>현재 초안</th>' : '')+
          options.map((_,i)=>'<th>'+code(i)+'</th>').join('')+'</tr></thead><tbody>'+
          times.map(slot=>{
            const values = cells.map(map=>map.get(slot)?.sort().join('<br>') || '—');
            return '<tr'+(new Set(values).size>1 ? ' class="diff-row"' : '')+'><th>'+when(slot)+'</th>'+
              values.map(value=>'<td>'+value+'</td>').join('')+'</tr>';
          }).join('')+'</tbody></table>'+(times.length ? '' : '<p>이 대상의 정규 수업이 없습니다.</p>');
      }
      target.onchange = grid;
      function render() {
        button.textContent = history.options.length || options.length ? '후보 다시 만들기' : '비교안 만들기';
        $('save-current').hidden=!outside();
        $('save-current').inert=false;
        position.replaceChildren(...options.map((_,i)=>new Option(code(i)+' 교체',i)));
        if (options.length<3) {
          position.add(new Option(code(options.length)+' 추가',options.length));
          position.value=String(options.length);
        }
        $('option-plan').hidden=!options.length;
        $('option-cards').innerHTML = options.map((rows,i)=>{
          const diff = D.changes(current,rows).length;
          return '<section><h3>'+code(i)+'</h3>'+feedback(engine.quality(model,rows))+
            '<p>'+(current.length ? diff ? '현재 초안과 '+diff+'차시 다름' : '현재 초안과 동일' : '주 '+rows.length+'차시')+'</p>'+
            '<button type="button" data-use="'+i+'" '+(!diff ? 'disabled' : '')+'>'+code(i)+'을 초안으로</button></section>';
        }).join('');
        for (const el of body.querySelectorAll('[data-use]')) el.onclick = ()=>{
          if (!valid()) return;
          const i=Number(el.dataset.use);
          const issue = change(model,{ok:true,lessons:options[i]},code(i)+'을 초안으로 선택했습니다.');
          if (issue) error.textContent=issue;
          else dialog.close();
        };
        if (options.length) grid();
      }
      async function search() {
        if (!valid() || button.disabled) return;
        if (options.length && !window.confirm('저장된 비교안을 새 후보로 교체할까요? 현재 초안은 유지합니다.')) return;
        button.disabled=true;
        error.textContent='';
        $('option-cards').inert=true;
        $('save-current').inert=true;
        const candidates = current.length ? [current] : [];
        const known = new Set(candidates.map(D.signature));
        let message;
        const job = D.createSearch(model, state().ctx.plan);
        activeSearch = job;
        try {
          for (let attempt = 1; attempt <= 6 && candidates.length < 3; attempt++) {
            status.textContent = '후보를 찾는 중… '+attempt+'/6';
            const next = await job.run();
            if (!next || !valid()) return;
            if (!next.ok) { message=next.message; break; }
            const id = D.signature(next.lessons);
            if (!known.has(id)) { candidates.push(next.lessons); known.add(id); }
          }
        } finally {
          job.close();
          activeSearch = null;
          button.disabled=false;
          $('option-cards').inert=false;
          $('save-current').inert=false;
        }
        if (candidates.length>1 || (!options.length && candidates.length)) {
          const issue=saveOptions(candidates);
          if (issue) {
            error.textContent=issue;
            status.textContent='새 후보를 저장하지 못했습니다.';
          } else {
            options=candidates;
            status.textContent = (options.length===3 ? '서로 다른 세 안을 저장했습니다.' :
              '조건에 맞는 배치 '+options.length+'개를 저장했습니다.')+(message ? ' '+message : '');
          }
        } else status.textContent = (message || '다른 주간 배치를 찾지 못했습니다.')+
          (options.length ? ' 기존 비교안을 유지합니다.' : '');
        render();
      }
      dialog.addEventListener('close',()=>activeSearch?.close(),{once:true});
      button.onclick=search;
      render();
      if (!options.length) search();
    }

    function review() {
      if (!valid()) return;
      const {model,result,ctx,confirmed,bounds,term,canApply} = state();
      const check = D.inspect(ctx,confirmed,bounds);
      const teachers = names(model.teachers), classes = names(model.classes), subjects = names(model.subjects);
      const plan = ctx.plan;
      open(term+'학기 편성 점검');
      const times = [];
      const issueList = (title,items,expanded=false) => !items.length ? '' :
        '<details class="issue-list"'+(expanded ? ' open' : '')+'><summary>'+title+' '+items.length+'건</summary><ul>'+
        items.map(row=>{
          const index = times.push(row)-1;
          const time = row.date ? '<button type="button" data-when="'+index+'">'+escape(row.date)+' '+row.period+'교시</button>' : '';
          const title = [row.className || classes.get(row.classId),row.lesson?.title || row.lesson?.subjectName || subjects.get(row.lesson?.subjectId),
            teachers.get(row.lesson?.teacherId),row.reason || row.message].filter(Boolean).join(' · ');
          return '<li>'+time+' '+escape(title)+'</li>';
        }).join('')+'</ul></details>';
      const fail = check.issue || check.conflicts.length;
      const hasEmpty = check.unrealized.length > 0;
      const hasWork = model.requirements.length || model.visits?.length ||
        model.rooms?.some(r=>r.bookings?.length || r.allocations?.length);
      const mismatch = check.mismatch.map(row=>[classes.get(row.classId),subjects.get(row.subjectId),
        teachers.get(row.teacherId),'배정 '+row.actual+' / 목표 '+row.hours+'차시'].join(' · '));
      const intro = plan ? bounds.start+' ~ '+bounds.end+' · 학사일정과 기간·순환 수업 반영' :
        '학교 미연결 · 기본 주간표와 등록된 기간 수업을 점검합니다.';
      const summary = !hasWork ? '등록된 담당 수업이 없습니다.' : fail ? '적용 전에 배정을 확인하세요.' :
        hasEmpty ? '이번 학기에 한 번도 진행되지 않는 수업이 있습니다. 배정 시간과 학사일정을 확인하세요.' :
        check.held.length ? '수업 충돌은 없지만 보류된 특별실 배정이 있습니다.' : '배정된 수업에 충돌이 없습니다.';
      body.innerHTML = '<p>'+intro+'</p><strong class="'+(fail || hasEmpty ? 'draft-error' : 'review-status')+'">'+summary+'</strong>'+
        issueList('학기 실제 수업 0차시',check.unrealized,true)+
        '<dl class="draft-counts">'+[['주당 배정 / 목표',check.actual+' / '+check.requested+'차시'],
          ['수업 충돌',check.issue ? '확인 필요' : check.conflicts.length+'건'],['특별실 보류',check.held.length+'건'],
          ['휴업·대체 등 제외',plan ? check.removed.length+'차시' : '—']]
          .map(([label,n])=>'<div><dt>'+label+'</dt><dd>'+n+'</dd></div>').join('')+'</dl>'+
        (check.issue ? '<p class="draft-error">'+escape(check.issue)+'</p>' : '')+
        (mismatch.length ? '<details open><summary>주당 시수 불일치 '+mismatch.length+'건</summary><ul>'+
          mismatch.map(value=>'<li>'+escape(value)+'</li>').join('')+'</ul></details>' : '')+
        issueList('해결할 수업 충돌',check.conflicts,true)+issueList('특별실 배정 보류',check.held)+
        issueList('휴업·단축·행사 등 제외된 수업',check.removed)+
        (plan && !check.issue ? '<h3>'+(confirmed ? '적용본과 초안의 학급별 차이' : '학급별 적용 예정 시수')+'</h3>'+
          (check.deltas.length ? '<p>수업 시간이 바뀌면 기존 교시에서 한 번 빠지고 새 교시에 한 번 추가됩니다.</p>'+
          '<div class="draft-scroll"><table><thead><tr><th>학급</th><th>적용본</th><th>초안</th><th>추가</th><th>제외</th><th>증감</th></tr></thead><tbody>'+
          check.deltas.map(row=>'<tr><th>'+escape(row.name)+'</th><td>'+row.before+'</td><td>'+row.after+'</td><td>'+row.added+'</td><td>'+row.removed+'</td><td>'+
            (row.after>row.before ? '+' : '')+(row.after-row.before)+'</td></tr>').join('')+'</tbody></table></div>' :
            '<p>달라지는 전담 수업이 없습니다.</p>') : '')+
        (check.quality ? '<h3>기본 주간표 희망 조건</h3>'+feedback(check.quality) : '')+
        (plan ? '<p>학급별 미배정과 교과별 부족·초과 시수는 학사일정 적용본 기준입니다.<br>'+
          '<a href="academic.html?year='+ctx.year+'&amp;term='+term+'&amp;review=classes#report">'+term+'학기 전교 시수 점검 열기 →</a></p>' : '')+
        (canApply && !fail && result.ok ? '<div class="draft-row apply-review">'+
          (hasEmpty ? '<label><input type="checkbox" id="acknowledge-empty"> 실제 수업이 0차시인 배정 '+check.unrealized.length+'건을 확인했습니다.</label>' : '')+
          '<button type="button" id="confirm-review"'+(hasEmpty ? ' disabled' : '')+'>검토한 초안 적용</button></div>' : '');
      for (const button of body.querySelectorAll('[data-when]')) button.onclick = ()=>{
        if (!valid()) return;
        dialog.close();
        goTo(times[Number(button.dataset.when)]);
      };
      const confirm = $('confirm-review');
      const acknowledgement = hasEmpty && $('acknowledge-empty');
      if (acknowledgement) acknowledgement.onchange = ()=>{confirm.disabled = !acknowledgement.checked;};
      if (confirm) confirm.onclick = ()=>{
        if (!valid() || (hasEmpty && !acknowledgement?.checked)) return;
        const problem = apply();
        if (problem) error.textContent=problem;
        else dialog.close();
      };
    }
    $('check-draft').onclick=review;
    $('compare-drafts').onclick=compare;
    $('unlock-lessons').onclick=()=>{
      if (!valid()) return;
      const {model,result} = state();
      if (!window.confirm('이 학기의 고정 수업을 모두 해제할까요?')) return;
      const next = {...model};
      delete next.lockedLessons;
      const issue=change(next,result.ok ? result : engine.generate(D.generationModel(next,state().ctx.plan)),'이 학기의 수업 고정을 해제했습니다.');
      if (issue) window.alert(issue);
    };
    $('restore-draft').onclick=()=>{
      const {model,history} = state();
      if (!history.previous || !valid()) return;
      const issue=change(model,{ok:true,lessons:history.previous},'이전 초안으로 복구했습니다. 다시 누르면 방금 초안으로 돌아갑니다.');
      if (issue) window.alert(issue);
    };
    return {lesson,review,invalidate};
  }
  globalThis.TimetableTools={bind};
})();
