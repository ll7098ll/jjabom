(() => {
  'use strict';

  const DAY_MS = 86400000;
  const PERIODS = 8;

  // UTC midnight is used only as an integer civil-day coordinate; the timetable has no time zone.
  function civilDay(iso) {
    if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return NaN;
    const date = new Date(iso + 'T00:00:00Z');
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== iso) return NaN;
    return date.getTime() / DAY_MS;
  }

  function isoDay(day) {
    const date = new Date(day * DAY_MS);
    if (!Number.isFinite(date.getTime()) || date.getUTCFullYear() < 0 || date.getUTCFullYear() > 9999) return null;
    return date.toISOString().slice(0, 10);
  }

  function weekday(day) {
    // The Unix epoch was a Thursday. Return Monday=0 through Sunday=6.
    return ((day + 3) % 7 + 7) % 7;
  }

  function mondayOf(iso) {
    const day = civilDay(iso);
    return isoDay(day - weekday(day));
  }

  function shiftDate(iso, days) {
    return Number.isSafeInteger(days) ? isoDay(civilDay(iso) + days) : null;
  }

  function today() {
    const now = new Date();
    return [String(now.getFullYear()).padStart(4, '0'), String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0')].join('-');
  }

  function firstDate(visit) {
    if (!visit || !Number.isInteger(visit.slot) || visit.slot < 0 || visit.slot >= 5 * PERIODS) return null;
    const start = civilDay(visit.start);
    const end = civilDay(visit.end);
    const day = start + (Math.floor(visit.slot / PERIODS) - weekday(start) + 7) % 7;
    return day <= end ? isoDay(day) : null;
  }

  function forWeek(visits, mondayIso) {
    const monday = civilDay(mondayOf(mondayIso));
    if (!Array.isArray(visits) || !Number.isFinite(monday)) return [];
    const found = [];
    for (const visit of visits) {
      if (!firstDate(visit)) continue;
      const date = isoDay(monday + Math.floor(visit.slot / PERIODS));
      if (date && visit.start <= date && date <= visit.end) found.push({ visit, date });
    }
    return found.sort((a, b) => a.visit.slot - b.visit.slot);
  }

  function hasText(value) {
    return typeof value === 'string' && !!value.trim();
  }

  function isAuditorium(room) {
    return room?.kind === 'auditorium' || (room?.kind == null && String(room?.name || '').includes('강당'));
  }

  function roomCapacity(room) {
    return isAuditorium(room) && Number.isSafeInteger(room.capacity) && room.capacity >= 1 ? room.capacity : 1;
  }

  function bookingUnits(room, booking) {
    return hasText(booking.classId) ? 1 : roomCapacity(room);
  }

  // All sessions for one room and slot fall on the same weekday. Only starts and ends
  // can change the peak, including for long-running or nonoverlapping annual schedules.
  function peakVisitRoomUse(visits) {
    const rooms = new Map();
    for (const visit of visits || []) {
      if (!hasText(visit?.roomId)) continue;
      const first = firstDate(visit);
      if (!first) continue;
      if (!rooms.has(visit.roomId)) rooms.set(visit.roomId, new Map());
      const slots = rooms.get(visit.roomId);
      if (!slots.has(visit.slot)) slots.set(visit.slot, []);
      slots.get(visit.slot).push([civilDay(first), 1], [civilDay(visit.end) + 1, -1]);
    }
    const peaks = new Map();
    for (const [roomId, slots] of rooms) {
      const bySlot = new Map();
      for (const [slot, changes] of slots) {
        changes.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        let count = 0, peak = 0;
        for (const [, delta] of changes) {
          count += delta;
          peak = Math.max(peak, count);
        }
        bySlot.set(slot, peak);
      }
      peaks.set(roomId, bySlot);
    }
    return peaks;
  }

  // Each lookup starts with the commitments that precede visits. A caller adds
  // existing visits exactly once, even when a school calendar projects the same date.
  function createAvailability(model, baseLessons, schoolPlan) {
    const index = items => new Map((items || []).map(item => [item.id, item]));
    const teachers = index(model.teachers), classes = index(model.classes), rooms = index(model.rooms);
    const requirements = index(model.requirements);
    const fixed = Array.from({length: 5 * PERIODS}, () => []);
    const projector = schoolPlan && model.integration &&
      (globalThis.IntegratedSchedule || require('./integrated-schedule.js')).createProjector({
        plan: schoolPlan, model: {...model, visits: []}, result: {lessons: baseLessons || []}
      });
    const weeklyAvailability = projector && createAvailability(model, baseLessons);
    for (const teacher of teachers.values()) {
      for (const slot of teacher.blocked || []) fixed[slot]?.push({teacherId: teacher.id, label: '수업 불가 시간'});
    }
    for (const [classId, slots] of Object.entries(model.classBlocked || {})) {
      for (const slot of slots) fixed[slot]?.push({classId, label: '수업 불가 시간'});
    }
    for (const room of rooms.values()) {
      for (const slot of room.blocked || []) fixed[slot]?.push({roomId: room.id, units: roomCapacity(room), label: '사용 불가 시간'});
      for (const booking of room.bookings || []) {
        fixed[booking.slot]?.push({classId: booking.classId, roomId: room.id, booking: true, units: bookingUnits(room, booking),
          label: (room.name || room.id) + ' 고정 사용 ‘' + booking.label + '’'});
      }
    }
    if (!projector) for (const lesson of baseLessons || []) {
      const req = requirements.get(lesson.requirementId);
      const cls = classes.get(req?.classId ?? lesson.classId);
      fixed[lesson.slot].push({teacherId: req?.teacherId ?? lesson.teacherId, classId: req?.classId ?? lesson.classId,
        roomId: req ? req.roomId : lesson.roomId, label: '기존 전담 수업' + (cls?.name ? ' · ' + cls.name : '')});
    }
    return function at(date, slot) {
      const teacherUse = new Map(), classUse = new Map(), roomUse = new Map();
      const closedClasses = new Set();
      const period = slot % PERIODS + 1;
      function reserve(entry) {
        for (const [map, id] of [[teacherUse, entry.teacherId], [classUse, entry.classId], [roomUse, entry.roomId]]) {
          if (!hasText(id)) continue;
          if (!map.has(id)) map.set(id, []);
          const entries = map.get(id);
          // A visit explicitly linked to this class's school event is one session.
          if (entry.id && entries.some(e => e.linkedVisitId === entry.id && e.classId === entry.classId)) continue;
          entries.push(entry);
        }
      }
      function reserveVisit(visit) {
        reserve({...visit, label: '기간 수업 ‘' + visit.title + '’'});
      }
      if (projector) for (const cls of classes.values()) {
        const cell = projector.resolveDay(cls, date).lessons[period - 1];
        if (!cell) { closedClasses.add(cls.id); continue; }
        if (cell.kind === 'academic' && !cell.teacherId && !cell.roomId) continue;
        reserve({classId: cls.id, teacherId: cell.teacherId, roomId: cell.roomId, linkedVisitId: cell.linkedVisitId,
          label: [cell.kind === 'weekly' ? '기존 전담 수업' : cell.kind === 'event' ? '학사 행사' : '학급 기본 수업',
            cls.name, cell.title].filter(Boolean).join(' · ')});
      }
      for (const entry of fixed[slot]) {
        if (!(entry.booking && closedClasses.has(entry.classId))) reserve(entry);
      }
      function conflict(visit, onConflict) {
        function others(map, id) {
          return (map.get(id) || []).filter(entry => !visit.id || entry.linkedVisitId !== visit.id || entry.classId !== visit.classId);
        }
        const teacher = others(teacherUse, visit.teacherId), cls = others(classUse, visit.classId);
        const room = rooms.get(visit.roomId), roomUsers = others(roomUse, visit.roomId);
        const capacity = roomCapacity(room);
        let name, busy;
        if (teacher.length) { name = (teachers.get(visit.teacherId)?.name || visit.teacherId) + ' 선생님'; busy = teacher; }
        else if (cls.length) { name = classes.get(visit.classId)?.name || visit.classId; busy = cls; }
        else if (room && roomUsers.reduce((n, entry) => n + (entry.units || 1), 0) >= capacity) {
          name = room.name || room.id;
          if (capacity > 1) name += ' (동시 사용 ' + capacity + '학급)';
          busy = roomUsers;
        } else return null;
        onConflict?.([visit.id, ...busy.map(entry => entry.id)].filter(Boolean));
        return date + ' ' + period + '교시에 ' + name + '의 ' + [...new Set(busy.map(entry => entry.label))].join(', ') +
          ' 일정과 ‘' + visit.title + '’ 수업이 겹칩니다.';
      }
      if (!weeklyAvailability) return {closedClasses, reserveVisit, conflict};
      const weekly = weeklyAvailability(date, slot);
      return {closedClasses, reserveVisit(visit) { reserveVisit(visit); weekly.reserveVisit(visit); },
        conflict(visit, onConflict) { return weekly.conflict(visit, onConflict) || conflict(visit, onConflict); }};
    };
  }

  function validate(model, baseLessons, schoolPlan, onConflict) {
    if (!model || (model.visits !== undefined && !Array.isArray(model.visits))) return '기간 수업 목록을 확인해 주세요.';
    if (baseLessons !== undefined && !Array.isArray(baseLessons)) return '현재 전담 시간표를 확인해 주세요.';
    if (!model.visits?.length) return null;
    const sources = [model.teachers, model.classes, model.rooms ?? [], model.requirements ?? []];
    if (!sources.every(items => Array.isArray(items) && items.every(item => item && hasText(item.id)))) {
      return '기간 수업에 사용할 교사·학급·특별실과 수업 목록을 확인해 주세요.';
    }
    if (!Number.isInteger(model.periods) || model.periods < 1 || model.periods > PERIODS) return '하루 교시 수를 확인해 주세요.';
    const teachers = new Map((model.teachers || []).map(item => [item.id, item]));
    const classes = new Map((model.classes || []).map(item => [item.id, item]));
    const rooms = new Map((model.rooms || []).map(item => [item.id, item]));
    for (const teacher of teachers.values()) {
      if (!Array.isArray(teacher.blocked ?? [])) return teacher.name + ' 선생님의 수업 불가 시간을 확인해 주세요.';
    }
    for (const slots of Object.values(model.classBlocked || {})) {
      if (!Array.isArray(slots)) return '학급별 수업 불가 시간을 확인해 주세요.';
    }
    for (const room of rooms.values()) {
      if (!Array.isArray(room.blocked ?? []) || !Array.isArray(room.bookings ?? [])) return room.name + '의 사용 일정을 확인해 주세요.';
      for (const booking of room.bookings || []) {
        if (!booking) return room.name + '의 고정 사용 일정을 확인해 주세요.';
      }
    }
    for (const lesson of baseLessons || []) {
      if (!lesson || !Number.isInteger(lesson.slot) || lesson.slot < 0 || lesson.slot >= 5 * PERIODS ||
          lesson.slot % PERIODS >= model.periods) return '현재 전담 시간표의 수업 교시를 확인해 주세요.';
    }

    const seen = new Set();
    const bySlot = new Map();
    for (const visit of model.visits) {
      if (!visit || !hasText(visit.id) || seen.has(visit.id)) return '기간 수업에 누락되거나 중복된 식별자가 있습니다.';
      seen.add(visit.id);
      if (!hasText(visit.role) || !hasText(visit.title)) return '기간 수업의 역할과 수업명을 입력해 주세요.';
      const label = '기간 수업 ‘' + visit.title + '’';
      if (!teachers.has(visit.teacherId) || !classes.has(visit.classId)) return label + '에 등록된 교사와 학급을 선택해 주세요.';
      if (visit.roomId != null && (typeof visit.roomId !== 'string' || (visit.roomId.trim() && !rooms.has(visit.roomId)))) {
        return label + '에 등록된 특별실을 선택해 주세요.';
      }
      if (!Number.isInteger(visit.slot) || visit.slot < 0 || visit.slot >= 5 * PERIODS || visit.slot % PERIODS >= model.periods) {
        return label + '의 요일과 교시를 현재 설정에 맞게 선택해 주세요.';
      }
      if (!Number.isFinite(civilDay(visit.start)) || !Number.isFinite(civilDay(visit.end)) || visit.start > visit.end) {
        return label + '의 시작일과 종료일을 확인해 주세요.';
      }
      const first = firstDate(visit);
      if (!first) return label + '의 기간에 선택한 수업 요일이 없습니다.';
      if (!bySlot.has(visit.slot)) bySlot.set(visit.slot, []);
      bySlot.get(visit.slot).push({first, visit});
    }
    const at = createAvailability(model, baseLessons, schoolPlan);
    const bounds = schoolPlan && model.integration &&
      (globalThis.AcademicEngine || require('./academic-engine.js')).bounds(schoolPlan.year);
    for (const [slot, intervals] of bySlot) {
      const checkDates = new Set();
      const available = new Set();
      for (const {first, visit} of intervals) {
        // Weekly commitments are constant until another visit starts. The academic
        // calendar can move or cancel a weekly lesson on any actual session date.
        checkDates.add(first);
        if (bounds) {
          const from = firstDate({...visit, start: visit.start > bounds.start ? visit.start : bounds.start});
          const end = visit.end < bounds.end ? visit.end : bounds.end;
          for (let date = from; date && date <= end; date = shiftDate(date, 7)) checkDates.add(date);
        }
      }
      intervals.sort((a, b) => a.first.localeCompare(b.first));
      let next = 0, active = [];
      for (const date of [...checkDates].sort()) {
        active = active.filter(visit => visit.end >= date);
        while (next < intervals.length && intervals[next].first <= date) active.push(intervals[next++].visit);
        const availability = at(date, slot);
        for (const visit of active) {
          const issue = availability.conflict(visit, onConflict);
          if (issue) return issue;
          if (bounds && !availability.closedClasses.has(visit.classId)) available.add(visit.id);
          availability.reserveVisit(visit);
        }
      }
      if (bounds) for (const {visit} of intervals) {
        if (available.has(visit.id)) continue;
        onConflict?.([visit.id]);
        return '기간 수업 ‘' + visit.title + '’의 실제 수업이 0차시입니다. 휴업일과 학급별 운영 교시를 확인해 주세요.';
      }
    }
    return null;
  }

  const api = Object.freeze({ mondayOf, shiftDate, today, firstDate, forWeek, validate,
    isAuditorium, roomCapacity, bookingUnits, peakVisitRoomUse, createAvailability });
  globalThis.TimetableVisits = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
