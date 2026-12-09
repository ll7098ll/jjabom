(function () {
  'use strict';
  const dates = globalThis.TimetableVisits || (typeof require === 'function' && require('./visits.js'));
  function plan(model, lessons, config, schoolPlan) {
    const {start, end, targets, slots, extraSlots, excludedDates, teacherId, roomId} = config;
    const fail = error => ({sessions: [], missing: [], error});
    const teacher = model.teachers.find(t => t.id === teacherId);
    const room = (model.rooms || []).find(r => r.id === roomId);
    if (!teacher || (roomId && !room)) return fail('담당자와 특별실을 확인하세요.');
    if (!dates.shiftDate(start, 0) || !dates.shiftDate(end, 0) || end < start) return fail('시작일과 종료일을 확인하세요.');
    if (schoolPlan && model.integration) {
      const bounds = AcademicEngine.bounds(schoolPlan.year);
      if (start < (model.integration.term === 1 ? bounds.start : schoolPlan.secondTerm) ||
        end > (model.integration.term === 1 ? dates.shiftDate(schoolPlan.secondTerm,-1) : bounds.end)) return fail('선택한 학기 안에서 순환 배정 기간을 지정하세요.');
    }
    if ((Date.parse(end) - Date.parse(start)) / 86400000 > 730) return fail('기간은 731일 이내로 설정하세요.');
    const classIds = new Set(model.classes.map(c => c.id));
    if (!targets.length || targets.some(t => !classIds.has(t.classId) || !Number.isInteger(t.hours) || t.hours < 1 || t.hours > 999) ||
        new Set(targets.map(t => t.classId)).size !== targets.length) return fail('학급을 선택하고 반별 목표를 1~999차시로 입력하세요.');
    const validSlot = n => Number.isInteger(n) && n >= 0 && n < 40 && n % 8 < model.periods;
    const inRange = d => dates.shiftDate(d, 0) && d >= start && d <= end;
    const dayOf = d => (new Date(d+'T00:00:00Z').getUTCDay()+6)%7;
    if (!slots.length && !extraSlots.length) return fail('매주 가능한 교시 또는 날짜별 교시를 추가하세요.');
    if (!slots.every(validSlot) || extraSlots.some(s => !inRange(s.date) || !validSlot(s.slot) || dayOf(s.date) !== Math.floor(s.slot/8)) ||
        excludedDates.some(d => !inRange(d))) return fail('가능 시간과 제외일이 수업 기간 및 현재 교시에 맞는지 확인하세요.');
    const at = dates.createAvailability(model, lessons, schoolPlan);
    const conflicts = new Map();
    const booked = Array.from({length:40}, () => []);
    for (const v of model.visits || []) if (!config.id || v.rotationId !== config.id) booked[v.slot].push(v);
    const extra = new Map();
    for (const s of extraSlots) {
      if (!extra.has(s.date)) extra.set(s.date, []);
      extra.get(s.date).push(s.slot);
    }
    const omitted = new Set(excludedDates);
    const times = [];
    for (let date=start; date && date<=end; date=dates.shiftDate(date,1)) {
      if (omitted.has(date)) continue;
      const day = dayOf(date);
      const available = new Set([...slots.filter(s => Math.floor(s/8) === day), ...(extra.get(date) || [])]);
      for (const slot of [...available].sort((a,b)=>a-b)) {
        const availability = at(date, slot);
        for (const visit of booked[slot]) {
          if (visit.start <= date && date <= visit.end) availability.reserveVisit(visit);
        }
        const blocked = new Set(availability.closedClasses);
        for (const {classId} of targets) {
          const issue = availability.conflict({classId, teacherId, roomId, title: config.title || '순환'});
          if (!issue) continue;
          if (!conflicts.has(classId)) conflicts.set(classId, issue);
          blocked.add(classId);
        }
        if (targets.some(t => !blocked.has(t.classId))) times.push({date, slot, blocked});
      }
    }
    // An alternating path moves earlier classes only when a free compatible time cannot be used directly.
    const owner = Array(times.length).fill(-1);
    const available = targets.map(t => times.flatMap((v,i)=>v.blocked.has(t.classId) ? [] : [i]));
    const counts = targets.map(()=>0);
    function place(first) {
      const queue=[first], via=new Map([[first,null]]);
      for (let q=0; q<queue.length; q++) {
        const cls=queue[q];
        for (const i of available[cls]) {
          const other=owner[i];
          if (other===-1) {
            let next=i, assign=cls;
            while (true) {
              owner[next]=assign;
              const prior=via.get(assign);
              if (!prior) break;
              next=prior.slotIndex;
              assign=prior.classIndex;
            }
            return true;
          }
          if (!via.has(other)) { via.set(other,{slotIndex:i,classIndex:cls}); queue.push(other); }
        }
      }
      return false;
    }
    const exhausted=new Set();
    let total=0;
    for (let round=0; total<times.length; round++) {
      let progressed=false;
      for (let i=0; i<targets.length && total<times.length; i++) {
        if (counts[i]>=targets[i].hours || exhausted.has(i)) continue;
        if (!place(i)) { exhausted.add(i); continue; }
        counts[i]++; total++; progressed=true;
      }
      if (!progressed) break;
    }
    const sessions = times.flatMap(({date,slot},i)=>owner[i]<0?[]:[{date,slot,classId:targets[owner[i]].classId}]);
    const missing = targets.flatMap((t,i)=>counts[i]<t.hours?[{classId:t.classId,hours:t.hours-counts[i]}]:[]);
    for (const {classId} of missing) {
      if (conflicts.has(classId)) continue;
      const i = times.findIndex((time,i) => !time.blocked.has(classId) && owner[i] >= 0 && targets[owner[i]].classId !== classId);
      if (i < 0) continue;
      const {date,slot} = times[i], other = model.classes.find(cls => cls.id === targets[owner[i]].classId);
      conflicts.set(classId, date + ' ' + (slot % 8 + 1) + '교시는 ' + (teacher.name || teacher.id) +
        ' 선생님의 ' + (other.name || other.id) + ' 순환 수업과 겹칩니다.');
    }
    return {error:null, sessions, missing, conflicts:[...new Set(missing.map(t => conflicts.get(t.classId)).filter(Boolean))]};
  }
  globalThis.TimetableRotation={plan};
  if (typeof module!=='undefined' && module.exports) module.exports={plan};
})();
