(() => {
  'use strict';

  const engine = globalThis.TimetableEngine;
  const rooms = globalThis.TimetableRoomAllocations;
  const key = lesson => JSON.stringify([lesson.requirementId,lesson.slot]);
  const signature = lessons => JSON.stringify(lessons.map(key).sort());
  const locked = (model,lesson) => (model.lockedLessons || []).some(row=>key(row)===key(lesson));

  // Sort each requirement independently, just as the solver validates pairs.
  function block(model,lessons,at) {
    const lesson = lessons[at];
    if (!lesson) return [];
    if (!model.requirements.find(row=>row.id===lesson.requirementId)?.consecutive) return [at];
    const indices = lessons.map((_,i)=>i).filter(i=>lessons[i].requirementId===lesson.requirementId)
      .sort((a,b)=>lessons[a].slot-lessons[b].slot);
    const start = indices.indexOf(at) & ~1;
    return indices.slice(start,start+2);
  }

  function lock(model,lessons,at) {
    const rows = block(model,lessons,at).map(i=>lessons[i]);
    const keys = new Set(rows.map(key));
    const previous = model.lockedLessons || [];
    const next = previous.filter(row=>!keys.has(key(row)));
    if (next.length===previous.length)
      for (const {requirementId,slot} of rows) next.push({requirementId,slot});
    return {...model,lockedLessons:next};
  }

  function move(model,lessons,at,destination,swap=-1) {
    const from = block(model,lessons,at);
    const other = swap<0 ? [] : block(model,lessons,swap);
    if (!from.length || !Number.isInteger(destination) || destination<0 || destination>=40)
      return {error:'이동할 수 있는 교시를 선택하세요.'};
    if (swap>=0 && (other.length!==from.length || !other.some(i=>lessons[i].slot===destination)))
      return {error:'같은 길이의 수업끼리 교환할 수 있습니다.'};
    const target = other.length ? lessons[other[0]].slot : destination;
    if (target%8 + from.length > model.periods) return {error:'이동할 수 있는 교시를 선택하세요.'};
    const origin = lessons[from[0]].slot;
    if (target===origin || from.some(i=>other.includes(i))) return {error:'현재 수업과 다른 교시를 선택하세요.'};
    if ([...from,...other].some(i=>locked(model,lessons[i]))) return {error:'고정된 수업입니다. 고정을 먼저 해제하세요.'};
    const next = lessons.slice();
    const place = (indices,start) => indices.forEach((i,j)=>{next[i]={...lessons[i],slot:start+j};});
    place(from,target);
    place(other,origin);
    next.sort((a,b)=>a.slot-b.slot);
    if (signature(lessons)===signature(next)) return {error:'배정이 바뀌지 않습니다.'};
    const error = engine.validateSchedule(model,next);
    if (error) return {error};
    if (model.rooms?.some(room=>room.allocations?.length)) {
      const id = row => JSON.stringify([row.roomId,row.id]);
      const prior = new Set(rooms.resolve(model,lessons).conflicts.map(id));
      const held = rooms.resolve(model,next).conflicts.find(row=>!prior.has(id(row)));
      if (held) return {error:held.message};
    }
    return {lessons:next};
  }

  function changes(before,after) {
    const keys = new Set((before || []).map(key));
    return after.filter(row=>!keys.has(key(row)));
  }

  // Only store placements. A recovered draft must satisfy today's assignments,
  // locks and restrictions. Never restore an older school catalog with it.
  function history(model,stored) {
    const valid = rows => Array.isArray(rows) && rows.length && rows.every(row=>row && typeof row==='object') &&
      !engine.validateSchedule(model,rows);
    const previous = valid(stored?.previous) ? stored.previous : null;
    const options = [], seen = new Set();
    if (Array.isArray(stored?.options)) for (const rows of stored.options.slice(0,3)) {
      if (!valid(rows)) continue;
      const id = signature(rows);
      if (!seen.has(id)) { seen.add(id); options.push(rows); }
    }
    return {previous,options};
  }

  function remember(model,stored,before,after) {
    const previous = before?.ok && after?.ok && signature(before.lessons)!==signature(after.lessons)
      ? before.lessons : stored.previous;
    return history(model,{previous,options:stored.options});
  }

  // Restrict only the input to generation. Saved drafts and manual moves still
  // go through the full date-by-date review, including any intentional omissions.
  function generationModel(model,plan) {
    if (!plan || !model.integration || !model.requirements?.length) return model;
    const academic = globalThis.AcademicEngine;
    const {start,end} = academic.bounds(plan.year);
    const dates = model.integration.term === 2 ? academic.datesBetween(plan.secondTerm,end) :
      academic.datesBetween(start,plan.secondTerm).slice(0,-1);
    const replaced = new Set((plan.events || []).filter(event=>event.type==='replace').map(event=>event.id));
    const unavailable = new Map();
    for (const cls of model.classes) {
      const requests = model.requirements.filter(req=>req.classId===cls.id);
      if (!requests.length) continue;
      const row = {...cls,grade:engine.gradeOf(cls)};
      row.versions = academic.classVersions(plan,row);
      const calendar = {...plan,grades:[row]};
      const pending = new Map();
      for (let slot=0; slot<40; slot++) {
        if (slot%8 >= model.periods) continue;
        const candidates = requests.filter(req=>engine.fitsAcademic(model,req,slot));
        if (candidates.length) pending.set(slot,new Set(candidates));
      }
      // Most classes have seen every eligible weekly slot after just one week.
      for (const date of dates) {
        if (!pending.size) break;
        const day = academic.resolveDay(calendar,cls.id,date);
        for (const cell of day.lessons) {
          if (cell.period>8 || cell.eventIds.some(id=>replaced.has(id))) continue;
          const slot = day.templateWeekday*8+cell.period-1;
          const candidates = pending.get(slot);
          if (!candidates) continue;
          for (const req of candidates) if (engine.fitsAcademic(model,req,slot,cell)) candidates.delete(req);
          if (!candidates.size) pending.delete(slot);
        }
      }
      for (const [slot,requests] of pending) for (const req of requests) {
        if (!unavailable.has(req.id)) unavailable.set(req.id,new Set());
        unavailable.get(req.id).add(slot);
      }
    }
    return unavailable.size ? {...model,integration:{...model.integration,unavailable}} : model;
  }

  function inspect(ctx,confirmed,bounds) {
    const {model,result,plan} = ctx;
    const lessons = result.ok ? result.lessons : [];
    const issue = result.ok ? engine.validateSchedule(model,lessons) : result.message || '먼저 시간표를 생성하세요.';
    const requested = model.requirements.reduce((sum,r)=>sum+r.hours,0);
    const counts = new Map();
    for (const row of lessons) counts.set(row.requirementId,(counts.get(row.requirementId) || 0)+1);
    const mismatch = model.requirements.flatMap(row=>{
      const actual = counts.get(row.id) || 0;
      if (actual===row.hours) return [];
      return [{...row,actual}];
    });
    const check = {issue,requested,actual:lessons.length,mismatch,conflicts:[],held:[],removed:[],unrealized:[],deltas:[],
      quality:!issue && lessons.length ? engine.quality(model,lessons) : null};
    if (issue && !model.visits?.length) return check;
    if (!plan) {
      check.held = rooms.resolve(model,lessons).conflicts;
      return check;
    }
    const hasRequests = model.rooms?.some(r=>r.allocations?.length);
    const totals = new Map(model.classes.map(cls=>[cls.id,{name:cls.name,before:0,after:0,added:0,removed:0}]));
    const specialist = lesson => lesson.requirementId || lesson.visitId;
    const stamp = lesson => JSON.stringify([lesson.period,lesson.subjectId,lesson.title,lesson.teacherId,lesson.roomId]);
    const prior = new Map();
    if (confirmed?.result?.ok) {
      const old = IntegratedSchedule.createProjector({plan,model:confirmed.model,result:confirmed.result});
      old.specialistConflicts(bounds.start,bounds.end,(date,days)=>{
        for (const day of days.values()) {
          const records = day.lessons.filter(specialist);
          if (records.length) prior.set(date+'/'+day.classId,new Set(records.map(stamp)));
        }
      });
    }
    const projector = IntegratedSchedule.createProjector({plan,model,result});
    const weekly = new Set(), visits = new Set();
    check.conflicts = projector.specialistConflicts(bounds.start,bounds.end,(date,days)=>{
      if (hasRequests) {
        const projected = model.classes.map(cls=>({cls,day:days.get(cls.id)})).filter(row=>row.day);
        for (const row of rooms.resolveDate(model,lessons,date,projected).conflicts)
          check.held.push({...row,date,period:row.slot%8+1});
      }
      for (const day of days.values()) {
        const total = totals.get(day.classId);
        if (!total) continue;
        const old = prior.get(date+'/'+day.classId);
        const now = day.lessons.filter(specialist);
        for (const lesson of now) {
          if (lesson.requirementId) weekly.add(lesson.requirementId);
          if (lesson.visitId) visits.add(lesson.visitId);
        }
        const equal = now.filter(lesson=>old?.has(stamp(lesson))).length;
        total.before += old?.size || 0;
        total.after += now.length;
        total.added += now.length-equal;
        total.removed += (old?.size || 0)-equal;
        for (const impact of day.impacts) if (specialist(impact.lesson) &&
          !['resource','overlap','weekday-added'].includes(impact.code)) check.removed.push({...impact,className:day.className});
      }
    });
    // A visit and a weekly assignment can share an ID. Prefer the first
    // exclusion on a teaching day so the link takes the user to its cause.
    const excluded = new Map(), excludedVisits = new Map();
    for (const impact of check.removed) {
      const {requirementId,visitId} = impact.lesson;
      if (visitId ? visits.has(visitId) : weekly.has(requirementId)) continue;
      const examples = visitId ? excludedVisits : excluded;
      const id = visitId || requirementId;
      const prior = examples.get(id);
      if (!prior || (prior.code==='closed' && impact.code!=='closed')) examples.set(id,impact);
    }
    if (!issue) for (const row of model.requirements) {
      if (weekly.has(row.id)) continue;
      const example = excluded.get(row.id);
      check.unrealized.push({classId:row.classId,lesson:{...row,requirementId:row.id},
        date:example?.date,period:example?.period,reason:'주 '+row.hours+'차시 배정'+(example ? ' · '+example.reason : '')});
    }
    for (const row of model.visits || []) {
      if (visits.has(row.id)) continue;
      const example = excludedVisits.get(row.id);
      const label = row.start===row.end ? '하루 수업' : row.start+' ~ '+row.end;
      check.unrealized.push({classId:row.classId,lesson:{...row,visitId:row.id},
        date:example?.date || (row.start===row.end ? row.start : null),period:row.slot%8+1,
        reason:label+(example ? ' · '+example.reason : '')});
    }
    const emptyClasses = new Set(check.unrealized.map(row=>row.classId));
    check.deltas = [...totals].filter(([id,row])=>row.added || row.removed ||
      (!confirmed && !issue && emptyClasses.has(id))).map(([,row])=>row);
    return check;
  }

  // Both the Generate button and the comparison dialog run one search at a
  // time. Reuse the same worker for successive candidates until the UI closes.
  function createSearch(model, plan) {
    const input = generationModel(model, plan);
    let worker, pending, closed = false;
    try {
      worker = new Worker('timetable-worker.js');
    } catch { /* Workers may be unavailable when opening local files. */ }
    async function run() {
      if (closed) return null;
      if (worker) {
        const result = await new Promise(resolve => {
          pending = resolve;
          worker.onmessage = event => resolve(event.data);
          worker.onerror = worker.onmessageerror = event => {
            event.preventDefault();
            resolve(null);
          };
          try { worker.postMessage(input); } catch { resolve(null); }
        });
        pending = null;
        if (closed) return null;
        if (result) return result;
        worker.terminate();
        worker = null;
      }
      await new Promise(resolve => setTimeout(resolve, 30));
      return closed ? null : engine.generate(input);
    }
    function close() {
      closed = true;
      worker?.terminate();
      worker = null;
      pending?.(null);
    }
    return {run, close};
  }

  const api = {block,locked,lock,move,signature,changes,history,remember,inspect,generationModel,createSearch};
  globalThis.TimetableDrafts = api;
  if (typeof module!=='undefined' && module.exports) module.exports=api;
})();
