(() => {
  'use strict';

  const visits = globalThis.TimetableVisits || require('./visits.js');
  const days = ['월', '화', '수', '목', '금'];
  const index = items => new Map((items || []).map(item => [item.id, item]));
  const periodOf = slot => slot % 8 + 1;
  const weekdayOf = slot => Math.floor(slot / 8);
  const validGrade = grade => Number.isInteger(grade) && grade >= 1 && grade <= 6;

  function requests(model) {
    const classes = index(model.classes);
    const rows = [], errors = [];
    for (const room of model.rooms || []) {
      if (room.allocations === undefined) continue;
      if (!Array.isArray(room.allocations)) {
        errors.push({roomId: room.id, message: room.name + '의 학급·학년 배정 목록을 확인하세요.'});
        continue;
      }
      const ids = new Set();
      for (const entry of room.allocations) {
        const row = {...entry, roomId: room.id};
        let reason;
        if (typeof row.id !== 'string' || !row.id.trim() || ids.has(row.id)) reason = '누락되거나 중복된 배정 식별자가 있습니다.';
        else if (!Number.isInteger(row.slot) || row.slot < 0 || row.slot >= 40) reason = '요일과 교시를 확인하세요.';
        else if ((row.classId != null) === (row.grade != null) ||
            (row.classId != null ? !classes.has(row.classId) : !validGrade(row.grade))) {
          reason = '등록된 학급이나 1~6학년 중 한 대상을 선택하세요.';
        }
        ids.add(row.id);
        if (reason) errors.push({...row, message: room.name + ' 학급·학년 배정에 ' + reason});
        else rows.push(row);
      }
    }
    return {rows, errors};
  }

  function validate(model) {
    return requests(model).errors[0]?.message || null;
  }

  function resolver(model, lessons, date, projectedDays) {
    if (!globalThis.TimetableEngine && typeof require === 'function') require('./engine.js');
    const classes = index(model.classes), rooms = index(model.rooms), requirements = index(model.requirements);
    const grades = new Map([...classes].map(([id, cls]) => [id, globalThis.TimetableEngine.gradeOf(cls)]));
    const projected = projectedDays && new Map(projectedDays.filter(item => !item.date || item.date === date)
      .map(({cls, day}) => [cls.id, day]));
    const slots = new Map();

    function occupyRoom(state, id, units, label) {
      if (id) state.roomUse.set(id, (state.roomUse.get(id) || []).concat({units, label}));
    }
    function occupyLesson(state, lesson, label) {
      state.busy.set(lesson.classId, label);
      occupyRoom(state, lesson.roomId, 1, label);
    }
    function regularUse(slot) {
      const state = {busy: new Map(), roomUse: new Map(), when: date || days[weekdayOf(slot)] + '요일'};
      const weekday = weekdayOf(slot), period = periodOf(slot);
      if (projected) {
        for (const cls of classes.values()) {
          const cell = projected.get(cls.id)?.lessons?.[period - 1];
          if (!cell) state.busy.set(cls.id, '학급 수업이 없는 교시');
          else if (cell.kind !== 'academic' || cell.teacherId || cell.roomId) {
            occupyLesson(state, {...cell, classId: cls.id}, cls.name + ' ' + (cell.title || '수업'));
          }
        }
      } else {
        for (const lesson of lessons || []) {
          if (lesson.slot !== slot) continue;
          const req = requirements.get(lesson.requirementId) || lesson;
          occupyLesson(state, req, (classes.get(req.classId)?.name || '') + ' 전담 수업');
        }
        if (model.integration) for (const cls of classes.values()) {
          if (state.busy.has(cls.id)) continue;
          const template = model.integration.grades?.[grades.get(cls.id)];
          if (!(period <= template?.hours?.[weekday])) {
            state.busy.set(cls.id, '학년 운영 교시 밖');
            continue;
          }
          const week = model.integration.classes?.[cls.id]?.week || template.week;
          const cell = week?.[weekday]?.[period - 1];
          if (cell?.teacherId || cell?.roomId) occupyLesson(state, {...cell, classId: cls.id}, cls.name + ' 기본시간표 수업');
        }
      }
      for (const [id, blocked] of Object.entries(model.classBlocked || {})) {
        if (blocked.includes(slot)) state.busy.set(id, '학급 수업 불가 시간');
      }
      for (const room of rooms.values()) {
        if (room.blocked?.includes(slot)) occupyRoom(state, room.id, visits.roomCapacity(room), '특별실 사용 불가 시간');
        for (const b of room.bookings || []) {
          if (b.slot !== slot || (projected && b.classId && !projected.get(b.classId)?.lessons?.[period - 1])) continue;
          const label = room.name + ' 고정 사용 ‘' + b.label + '’';
          if (b.classId) state.busy.set(b.classId, label);
          occupyRoom(state, room.id, visits.bookingUnits(room, b), label);
        }
      }
      return state;
    }
    function withVisits(base, active, when) {
      const state = {busy: new Map(base.busy), roomUse: new Map(base.roomUse), when};
      for (const v of active) occupyLesson(state, v, (classes.get(v.classId)?.name || '') + ' ‘' + v.title + '’ 수업');
      return state;
    }
    function slotState(slot) {
      if (slots.has(slot)) return slots.get(slot);
      const base = regularUse(slot);
      let scenarios = [base];
      if (!projected) {
        const entries = (model.visits || []).filter(v => v.slot === slot);
        if (date) scenarios = [withVisits(base, entries.filter(v => v.start <= date && date <= v.end), date)];
        else {
          // A new overlap can only begin on the first actual session of a visit.
          const starts = [...new Set(entries.map(visits.firstDate).filter(Boolean))].sort();
          for (const start of starts) scenarios.push(withVisits(base, entries.filter(v => v.start <= start && start <= v.end), start));
        }
      }
      const state = {scenarios, accepted: []};
      slots.set(slot, state);
      return state;
    }
    function targetName(row) {
      return row.classId ? classes.get(row.classId)?.name || row.classId : row.grade + '학년 공동 사용';
    }
    function conflict(row) {
      const room = rooms.get(row.roomId);
      const period = periodOf(row.slot);
      if (period > (model.periods ?? 8)) return room.name + ' ' + period + '교시는 운영 교시 밖입니다.';
      const {scenarios, accepted} = slotState(row.slot);
      const roomRows = accepted.filter(r => r.roomId === room.id);
      const grade = row.grade ?? grades.get(row.classId);
      const dedicated = new Set(accepted.map(r => r.classId).filter(Boolean));
      const gradeRows = accepted.filter(r => r.grade != null && r.grade === grade);
      const gradeDemand = gradeRows.length + (row.grade != null ? 1 : 0);
      for (const scenario of scenarios) {
        const heading = scenario.when + ' ' + period + '교시 · ' + room.name + ' · ' + targetName(row);
        if (row.classId && scenario.busy.has(row.classId)) return heading + ' 배정이 ' + scenario.busy.get(row.classId) + ' 일정과 겹칩니다.';
        if (row.classId && dedicated.has(row.classId)) {
          const priorRoom = rooms.get(accepted.find(r => r.classId === row.classId).roomId);
          return heading + ' 배정이 ' + priorRoom.name + '의 같은 학급 배정과 겹칩니다.';
        }
        const roomUse = scenario.roomUse.get(room.id) || [];
        const capacity = visits.roomCapacity(room);
        if (roomUse.reduce((n, use) => n + use.units, roomRows.length) >= capacity) {
          const names = roomUse.map(use => use.label).concat(roomRows.map(targetName));
          return heading + ' 배정이 ' + names.join(', ') + ' 일정과 겹칩니다. 한 교시 최대 ' + capacity + '학급입니다.';
        }
        if (gradeDemand) {
          // Each grade window takes one seat and can choose any free class of that grade.
          // Naming a specific class consumes that class first; the other windows can use the rest.
          let free = 0;
          for (const [id, classGrade] of grades) {
            if (classGrade === grade && id !== row.classId && !dedicated.has(id) && !scenario.busy.has(id)) free++;
          }
          if (free < gradeDemand) {
            const members = [...grades].filter(([, classGrade]) => classGrade === grade);
            if (!members.length) return heading + ' 배정에 사용할 등록 학급이 없습니다.';
            const busy = members.filter(([id]) => scenario.busy.has(id)).map(([id]) => scenario.busy.get(id));
            const named = accepted.filter(r => grades.get(r.classId) === grade).map(r => targetName(r) + ' 특별실 배정');
            const labels = [...new Set([...busy, ...named, ...gradeRows.map(r => rooms.get(r.roomId).name + ' 학년 공동 사용')])];
            return heading + ' 배정에 필요한 ' + grade + '학년 공동 사용 자리는 ' + gradeDemand + '개이며 이 교시에 이용 가능한 학급은 ' +
              free + '개입니다.' + (labels.length ? ' 겹치는 일정은 ' + labels.join(', ') + '입니다.' : '');
          }
        }
      }
      return null;
    }
    function add(row) {
      const issue = conflict(row);
      if (!issue) slotState(row.slot).accepted.push(row);
      return issue;
    }
    function inactive(row) {
      if (!projected) return false;
      const targets = row.classId ? [row.classId] : [...grades].filter(([, grade]) => grade === row.grade).map(([id]) => id);
      return targets.length > 0 && targets.every(id => !projected.get(id)?.lessons?.[periodOf(row.slot) - 1]);
    }
    return {add, conflict, inactive};
  }

  function evaluate(model, lessons, date, projectedDays) {
    const {rows, errors} = requests(model);
    const weekday = date ? (new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7 : null;
    const assigned = [], conflicts = errors.filter(row => weekday == null || weekdayOf(row.slot) === weekday);
    const schedule = resolver(model, lessons, date, projectedDays);
    for (const row of rows) {
      if ((weekday != null && weekdayOf(row.slot) !== weekday) || schedule.inactive(row)) continue;
      const message = schedule.add(row);
      if (message) conflicts.push({...row, message});
      else assigned.push(row);
    }
    return {assigned, conflicts};
  }
  function resolve(model, lessons = []) { return evaluate(model, lessons); }
  function resolveDate(model, lessons, date, days) {
    if (!visits.shiftDate(date, 0)) return {assigned: [], conflicts: []};
    return evaluate(model, lessons, date, days);
  }
  function availableSlots(model, lessons, roomId, target, excludeId) {
    if (!model.rooms?.some(room => room.id === roomId)) return [];
    if (target?.classId ? !model.classes?.some(cls => cls.id === target.classId) : !validGrade(target?.grade)) return [];
    const schedule = resolver(model, lessons);
    // Preserve the other assigned rows. A previously rejected request must not
    // take an editor's current slot merely because the editor opened that row.
    const otherRows = excludeId == null ? requests(model).rows : resolve(model, lessons).assigned;
    for (const row of otherRows) {
      if (row.roomId !== roomId || row.id !== excludeId) schedule.add(row);
    }
    const result = [];
    for (let slot = 0; slot < 40; slot++) {
      if (!schedule.conflict({...target, roomId, slot})) result.push(slot);
    }
    return result;
  }

  const api = {validate, resolve, resolveDate, availableSlots};
  globalThis.TimetableRoomAllocations = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
