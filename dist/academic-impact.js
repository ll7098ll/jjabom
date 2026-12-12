(() => {
  'use strict';

  const equal = (a,b) => a===b || JSON.stringify(a)===JSON.stringify(b);
  const signed = n => n>0 ? '+'+n : String(n);
  const specialist = cell => Boolean(cell?.visitId || ['weekly','visit','rotation'].includes(cell?.kind));
  const lessonFields = ['subjectId','teacherId','roomId','requirementId','visitId','rotationId','weeklySubjectId'];

  // A change may both remove the old interval and introduce a new one. A moved
  // semester boundary can also change which confirmed timetable applies.
  function changedDates(view,next) {
    const {plan,E} = view;
    const {start,end} = E.bounds(plan.year);
    const dates = new Set();
    const include = (from,until) => {
      if (!from || !until) return;
      for (const date of E.datesBetween(from<start?start:from,until>end?end:until)) dates.add(date);
    };
    if (plan.secondTerm!==next.secondTerm) {
      const [from,until] = [plan.secondTerm,next.secondTerm].sort();
      include(from,AcademicPeriods.offset(until,-1));
    }
    if (plan.events!==next.events) {
      // Notes are display-only. On a type change compare the dates of the
      // teaching event, even if its former or new counterpart is a note.
      const includeEvent = event => {
        if (event && event.type !== 'note') include(event.start,event.end || event.start);
      };
      const previous = new Map(plan.events.map(e=>[e.id,e]));
      for (const event of next.events) {
        const old=previous.get(event.id);
        if (!equal(old,event)) {
          includeEvent(old);
          includeEvent(event);
        }
        previous.delete(event.id);
      }
      for (const old of previous.values()) includeEvent(old);
    }
    if (plan.classPlans!==next.classPlans) {
      for (const cls of plan.schoolClasses || []) {
        if (equal(plan.classPlans?.[cls.id],next.classPlans?.[cls.id])) continue;
        const previous={versions:E.classVersions(plan,cls)}, revised={versions:E.classVersions(next,cls)};
        for (const date of E.datesBetween(start,end)) {
          const day=E.resolveDay(plan,cls.id,date);
          if (!day.open) continue;
          const week=row=>E.effectiveVersion(row,date)?.week[day.templateWeekday];
          if (!equal(week(previous),week(revised))) dates.add(date);
        }
      }
    }
    if (plan.grades!==next.grades || plan.gradeHours!==next.gradeHours) {
      const base=plan.gradeHours?.base || {}, updated=next.gradeHours?.base || {};
      const weeks=plan.gradeHours?.weeks || {}, revised=next.gradeHours?.weeks || {};
      for (const monday of new Set([...Object.keys(weeks),...Object.keys(revised)])) {
        if (!equal(weeks[monday],revised[monday])) include(monday,AcademicPeriods.offset(monday,6));
      }
      const classChanges = plan.events.filter(event=>event.scope==='class' && ['open','weekday'].includes(event.type));
      for (const grade of plan.grades) {
        const after = next.grades.find(item=>item.id===grade.id);
        if (after===grade && equal(base[grade.grade],updated[grade.grade])) continue;
        const swaps = (plan.schoolClasses || []).some(cls=>cls.grade===grade.grade && plan.classPlans?.[cls.id]?.termSwaps);
        // A swapped class can be affected on a different weekday from its grade.
        for (const date of E.datesBetween(start,end)) {
          const old=E.effectiveVersion(grade,date), current=E.effectiveVersion(after,date);
          const day=view.school.byDate.get(date).get(grade.id);
          const index=day.templateWeekday;
          if (swaps || classChanges.some(e=>e.start<=date && date<=(e.end || e.start)) ||
            (day.open && (base[grade.grade]?.[index]!==updated[grade.grade]?.[index] ||
              !equal(old?.week[index],current?.week[index])))) dates.add(date);
        }
      }
    }
    return [...dates].sort();
  }

  function compare(view,next) {
    const dates=changedDates(view,next);
    const {plan,E}=view;
    const classes=plan.schoolClasses || [];
    const rows=[], changes=[];
    const totals={removed:0,added:0,changed:0};
    if (!dates.length) return {rows,changes,totals};
    const teachers=new Map((plan.teachers || []).map(t=>[t.id,t.name]));
    const rooms=new Map((view.rooms || []).map(r=>[r.id,r.name]));
    for (const term of [1,2]) {
      const model=view.timetableForTerm?.(term)?.model;
      for (const teacher of model?.teachers || []) if (!teachers.has(teacher.id)) teachers.set(teacher.id,teacher.name);
      for (const room of model?.rooms || []) if (!rooms.has(room.id)) rooms.set(room.id,room.name);
    }
    const forecasts=classes.length ? [view.getProjector(plan),view.getProjector(next)] : null;
    const profiles=new Map(plan.grades.map(({grade})=>[grade,new Map(
      AcademicCurriculum.get(grade,plan.year).subjects.map(s=>[s.id,s.name]))]));
    function inspect(cls,isClass) {
      const subjects=profiles.get(cls.grade) || new Map();
      const subjectDelta=new Map(), teacherDelta=new Map();
      const termChanges=plan.secondTerm===next.secondTerm ? null : [new Map(),new Map()];
      const examples=[];
      let days=0, beforeHours=0, afterHours=0, periods=0;
      const subjectName=id=>id ? subjects.get(id) || id : '미배정';
      const teacherName=id=>teachers.get(id) || id;
      function describe(cell) {
        if (!cell) return '수업 없음';
        const title=cell.subjectName || cell.title || subjectName(cell.subjectId);
        return [title,cell.teacherId && teacherName(cell.teacherId),cell.roomId && (rooms.get(cell.roomId) || cell.roomId)]
          .filter(Boolean).join(' · ');
      }
      function count(cell,direction) {
        if (!cell) return;
        const key=cell.subjectId || '';
        if (key && cell.subjectName) subjects.set(key,cell.subjectName);
        subjectDelta.set(key,(subjectDelta.get(key) || 0)+direction);
        if (cell.teacherId) teacherDelta.set(cell.teacherId,(teacherDelta.get(cell.teacherId) || 0)+direction);
      }
      for (const date of dates) {
        const before=isClass ? forecasts[0].resolveDay(cls,date) : view.school.byDate.get(date).get(cls.id);
        const after=isClass ? forecasts[1].resolveDay(cls,date) : E.resolveDay(next,cls.id,date);
        days+=Number(after.open)-Number(before.open);
        beforeHours+=before.lessons.length;
        afterHours+=after.lessons.length;
        if (termChanges) {
          for (const [day,delta] of [[before,-1],[after,1]]) {
            const term=termChanges[day.term-1];
            for (const cell of day.lessons) {
              const key=cell.subjectId || '';
              if (key && cell.subjectName) subjects.set(key,cell.subjectName);
              term.set(key,(term.get(key) || 0)+delta);
            }
          }
        }
        for (let i=0;i<Math.max(before.lessons.length,after.lessons.length);i++) {
          const old=before.lessons[i], current=after.lessons[i];
          const was=specialist(old), now=specialist(current);
          if (old && current && was===now && lessonFields.every(key=>old[key]===current[key]) &&
            (!was || old.title===current.title)) continue;
          count(old,-1);
          count(current,1);
          periods++;
          if (isClass && (was || now)) {
            const type=was && now ? 'changed' : was ? 'removed' : 'added';
            totals[type]++;
            const impact=after.impacts?.find(item=>item.period===i+1 && specialist(item.lesson));
            changes.push({type,date,period:i+1,classId:cls.id,className:cls.name,
              before:describe(old),after:describe(current),reason:impact?.reason || ''});
          } else if (examples.length<8) {
            examples.push(date+' '+(i+1)+'교시 · '+describe(old)+' → '+describe(current));
          }
        }
      }
      const deltas=[];
      if (days) deltas.push('수업일 '+signed(days)+'일');
      if (beforeHours!==afterHours) deltas.push('대상일 운영 시수 '+beforeHours+' → '+afterHours+'차시');
      for (const [id,value] of subjectDelta) if (value) deltas.push(subjectName(id)+' '+signed(value)+'차시');
      for (const [id,value] of teacherDelta) if (value) deltas.push(teacherName(id)+' 담당 '+signed(value)+'차시');
      if (termChanges) termChanges.forEach((values,i)=>{
        for (const [id,value] of values) if (value) deltas.push((i+1)+'학기 '+subjectName(id)+' '+signed(value)+'차시');
      });
      if (!periods && !deltas.length) return;
      rows.push({id:cls.id,name:cls.name,isClass,days,beforeHours,afterHours,periods,deltas,examples});
    }
    for (const grade of plan.grades) inspect(grade,false);
    // Include indirect effects, e.g. an event occupying another class's teacher.
    for (const cls of classes) inspect(cls,true);
    changes.sort((a,b)=>a.date.localeCompare(b.date) || a.period-b.period || a.className.localeCompare(b.className,'ko'));
    return {rows,changes,totals};
  }

  function render(view,host,next) {
    host.replaceChildren();
    if (!next || next===view.plan) return;
    const {rows,changes,totals}=compare(view,next);
    const esc=view.escape;
    const labels={removed:'제외',added:'추가',changed:'변경'};
    const summary=Object.entries(totals).filter(([,n])=>n).map(([key,n])=>labels[key]+' '+n+'차시').join(' · ');
    const changesHtml=changes.length ? '<details class="ai-special" open><summary>전담 수업 · '+summary+'</summary>'+
      '<div class="ai-dates" tabindex="0" aria-label="전담 수업 날짜별 변동"></div></details>' : '';
    const rowHtml=rows.map(row=>{
      const text='<b>'+esc(row.name)+(row.isClass ? '' : ' 공통')+'</b> '+(row.deltas.length ? row.deltas.map(esc).join(' · ') : '총시수 변화 없음');
      if (!row.examples.length) return '<div>'+text+'</div>';
      return '<details><summary>'+text+' · 변경 교시 '+row.periods+'개</summary>'+
        row.examples.map(line=>'<small>'+esc(line)+'</small>').join('')+'</details>';
    }).join('');
    host.innerHTML='<div class="ai-impact">'+changesHtml+
      (rows.length ? '<div class="ai-deltas">'+rowHtml+'</div>' : '<p>수업일수와 과목별 시수, 전담 수업에 변동이 없습니다.</p>')+'</div>';
    if (!changes.length) return;
    const list=host.querySelector('.ai-dates');
    let offset=0;
    function more() {
      const chunk=changes.slice(offset,offset+40);
      offset+=chunk.length;
      list.insertAdjacentHTML('beforeend',chunk.map(change=>'<div><strong>'+labels[change.type]+'</strong> '+
        esc(change.date+' '+change.period+'교시 · '+change.className)+'<br>'+esc(change.before)+' → '+esc(change.after)+
        (change.reason ? '<small>'+esc(change.reason)+'</small>' : '')+'</div>').join(''));
      const button=host.querySelector('[data-impact-more]');
      if (offset>=changes.length) {button?.remove();return;}
      const nextButton=button || document.createElement('button');
      nextButton.type='button';
      nextButton.className='link-btn';
      nextButton.dataset.impactMore='';
      nextButton.textContent='변동 더 보기 ('+offset+' / '+changes.length+')';
      nextButton.onclick=more;
      list.after(nextButton);
    }
    more();
  }

  // Period editors already have a disclosure. Compute class projections only
  // when its contents are visible, without slowing down each date keystroke.
  const disclosures = new WeakMap();
  function inDisclosure(view,panel,next) {
    let body=panel.querySelector('[data-impact]');
    if (!body) {
      body=document.createElement('div');
      body.dataset.impact='';
      panel.append(body);
      panel.addEventListener('toggle',()=>{
        if (panel.open && !body.childNodes.length) disclosures.get(panel)();
      });
    }
    body.replaceChildren();
    disclosures.set(panel,()=>render(view,body,next));
    if (panel.open) disclosures.get(panel)();
  }

  const api={compare,render,inDisclosure,changedDates};
  globalThis.AcademicImpact=api;
  if (typeof module!=='undefined' && module.exports) module.exports=api;
})();
