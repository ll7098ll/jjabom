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

  function resourceKey(kind, id, slot) {
    return JSON.stringify([kind, id, slot]);
  }

  function validate(model, baseLessons) {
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
    const requirements = new Map((model.requirements || []).map(req => [req.id, req]));
    const occupied = new Map();
    function reserve(kind, id, slot, reason) {
      if (hasText(id)) occupied.set(resourceKey(kind, id, slot), reason);
    }
    for (const teacher of teachers.values()) {
      if (!Array.isArray(teacher.blocked ?? [])) return teacher.name + ' 선생님의 수업 불가 시간을 확인해 주세요.';
      for (const slot of teacher.blocked || []) reserve('teacher', teacher.id, slot, '수업 불가 시간');
    }
    for (const [id, slots] of Object.entries(model.classBlocked || {})) {
      if (!Array.isArray(slots)) return '학급별 수업 불가 시간을 확인해 주세요.';
      for (const slot of slots) reserve('class', id, slot, '수업 불가 시간');
    }
    for (const room of rooms.values()) {
      if (!Array.isArray(room.blocked ?? []) || !Array.isArray(room.bookings ?? [])) return room.name + '의 사용 일정을 확인해 주세요.';
      for (const slot of room.blocked || []) reserve('room', room.id, slot, '사용 불가 시간');
      for (const booking of room.bookings || []) {
        if (!booking) return room.name + '의 고정 사용 일정을 확인해 주세요.';
        const label = room.name + ' 고정 사용 ‘' + booking.label + '’';
        reserve('room', room.id, booking.slot, label);
        reserve('class', booking.classId, booking.slot, label);
      }
    }
    for (const lesson of baseLessons || []) {
      if (!lesson || !Number.isInteger(lesson.slot) || lesson.slot < 0 || lesson.slot >= 5 * PERIODS ||
          lesson.slot % PERIODS >= model.periods) return '현재 전담 시간표의 수업 교시를 확인해 주세요.';
      const req = requirements.get(lesson.requirementId);
      reserve('teacher', lesson.teacherId ?? req?.teacherId, lesson.slot, '기존 전담 수업');
      reserve('class', lesson.classId ?? req?.classId, lesson.slot, '기존 전담 수업');
      reserve('room', req ? req.roomId : lesson.roomId, lesson.slot, '기존 전담 수업');
    }

    const seen = new Set();
    const intervals = [];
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
      const resources = [
        ['teacher', visit.teacherId, teachers.get(visit.teacherId).name + ' 선생님'],
        ['class', visit.classId, classes.get(visit.classId).name]
      ];
      if (hasText(visit.roomId)) resources.push(['room', visit.roomId, rooms.get(visit.roomId).name]);
      for (const [kind, id, resourceName] of resources) {
        const key = resourceKey(kind, id, visit.slot);
        const reason = occupied.get(key);
        const when = first + ' ' + (visit.slot % PERIODS + 1) + '교시';
        if (reason) return label + ' 일정이 ' + when + '에 ' + resourceName + '의 일정(' + reason + ')과 겹칩니다.';
        intervals.push({ key, first, visit, resourceName });
      }
    }
    // For one resource and weekday/period, all actual sessions are seven days apart.
    // The later interval's first actual session is the first possible overlap.
    intervals.sort((a, b) => a.first.localeCompare(b.first));
    const last = new Map();
    for (const { key, first, visit, resourceName } of intervals) {
      const prior = last.get(key);
      if (prior && first <= prior.end) {
        return first + ' ' + (visit.slot % PERIODS + 1) + '교시에 ' + resourceName + '의 기간 수업 ‘' +
          prior.title + '’ 일정과 ‘' + visit.title + '’ 일정이 겹칩니다.';
      }
      last.set(key, visit);
    }
    return null;
  }

  const api = Object.freeze({ mondayOf, shiftDate, today, firstDate, forWeek, validate });
  globalThis.TimetableVisits = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
