(() => {
  'use strict';

  const E = globalThis.AcademicEngine || require('./academic-engine.js');
  const C = globalThis.AcademicCurriculum || require('./curriculum.js');
  const V = globalThis.TimetableVisits || require('./visits.js');
  const index = items => new Map((items || []).map(item => [item.id, item]));
  const emptyModel = {};
  const emptyResults = [];

  // A saved weekly slot uses eight positions per weekday. Academic dates can
  // still contain Saturday classes and periods nine and ten.
  function slotAt(weekday, period) {
    return weekday >= 0 && weekday < 5 && period >= 1 && period <= 8 ? weekday * 8 + period - 1 : null;
  }

  function classRow(plan, cls) {
    const old = plan.classes?.find(row => row.id === cls.id);
    const grade = Number(cls.grade ?? old?.grade ?? (/^\s*([1-6])\s*(?:학년|[-–])/.exec(cls.name) || [])[1]);
    if (!Number.isInteger(grade) || grade < 1 || grade > 6) return null;
    const common = E.gradeRows(plan).find(row => row.id === 'grade-' + grade) ||
      plan.grades?.find(row => Number(row.grade) === grade);
    const versions = plan.classPlans?.[cls.id] ? E.classVersions(plan, {...cls, grade}) :
      old?.versions || cls.versions || common?.versions;
    return {...cls, grade, versions: versions?.length ? versions : [{from: E.bounds(plan.year).start, week: E.makeWeek(grade)}]};
  }

  function timetable(model, result) {
    const weekly = Array.isArray(result) ? result : result?.ok === false ? [] : result?.lessons || [];
    const requirements = index(model.requirements);
    const byClass = new Map();
    for (const lesson of weekly) {
      const req = requirements.get(lesson.requirementId);
      const cls = lesson.classId || req?.classId;
      if (!cls || !Number.isInteger(lesson.slot) || lesson.slot < 0 || lesson.slot >= 40) continue;
      if (!byClass.has(cls)) byClass.set(cls, []);
      byClass.get(cls).push({...req, ...lesson, roomId: lesson.roomId ?? req?.roomId ?? null});
    }
    return {model, byClass, subjects: index(model.subjects), teachers: index(model.teachers),
      rooms: index(model.rooms), rotations: index(model.rotations), visitWeeks: new Map()};
  }

  function visitDates(data, date) {
    const monday = V.mondayOf(date);
    if (!data.visitWeeks.has(monday)) data.visitWeeks.set(monday, V.forWeek(data.model.visits, monday));
    return data.visitWeeks.get(monday).filter(item => item.date === date);
  }

  function subjectFor(source, data, profile) {
    const subject = data.subjects.get(source.subjectId);
    const name = subject?.name || source.title;
    for (const item of [source, subject]) {
      if (!item) continue;
      const gradeSpecific = Object.hasOwn(item.academicByGrade || {}, profile.grade);
      if (gradeSpecific || Object.hasOwn(item, 'academicSubjectId')) {
        const key = gradeSpecific ? item.academicByGrade[profile.grade] : item.academicSubjectId;
        const linked = profile.subjects.find(s => s.id === key);
        return {subjectId: linked?.id || null, subjectName: linked?.name || name || ''};
      }
    }
    // An arbitrary visit/rotation title is a display label. Only a selected
    // course or an explicit curriculum reference supplies its subject credit.
    const canonical = profile.subjects.find(s => s.id === source.subjectId) ||
      profile.subjects.find(s => subject && s.name.replace(/\s/g, '') === subject.name.replace(/\s/g, ''));
    if (canonical) return {subjectId: canonical.id, subjectName: canonical.name};
    if (subject) return {subjectId: 'custom:' + subject.id, subjectName: subject.name};
    return {subjectId: null, subjectName: ''};
  }

  function specialist(source, kind, data, profile) {
    const attribution = source.rotationId ? {...data.rotations.get(source.rotationId), ...source} : source;
    const subject = subjectFor(attribution, data, profile);
    return {kind, period: source.slot % 8 + 1, classId: source.classId, ...subject,
      weeklySubjectId: attribution.subjectId || null, teacherId: source.teacherId || null, roomId: source.roomId || null,
      requirementId: kind === 'weekly' ? source.requirementId : null, visitId: kind === 'weekly' ? null : source.id,
      rotationId: source.rotationId || null, role: source.role || '', title: source.title || data.subjects.get(source.subjectId)?.name || subject.subjectName};
  }

  function resolveBase(plan, row, date, profile) {
    const day = E.resolveDay({...plan, grades: [row]}, row.id, date);
    const events = new Map(day.events.filter(e => e.type === 'replace').map(e => [e.id, e]));
    const template = E.effectiveVersion(row, date)?.week?.[day.templateWeekday] || [];
    day.lessons = day.lessons.map(cell => {
      const event = cell.eventIds.map(id => events.get(id)).find(Boolean);
      const assignment = event ? event.assignments?.[cell.period] || event : template[cell.period - 1];
      const subjectName = profile.subjects.find(s => s.id === cell.subjectId)?.name || cell.subjectId || '';
      return {...cell, classId: row.id, kind: event ? 'event' : 'academic', subjectName, weeklySubjectId: null,
        title: event?.title || subjectName, teacherId: cell.teacherId || null,
        roomId: assignment?.roomId && (event || cell.subjectId) ? assignment.roomId : null,
        requirementId: null, visitId: null, linkedVisitId: event ? assignment?.visitId || event.visitId || null : null};
    });
    return {...day, classId: row.id, impacts: []};
  }

  function impact(day, lesson, code, reason) {
    day.impacts.push({date: day.date, classId: day.classId, period: lesson.period, code, reason, lesson});
  }

  // Reservations belong to the civil date. A Friday following the Monday
  // template must still honor Friday staff availability and room bookings.
  function blocked(data, lesson, day, days) {
    const slot = slotAt(day.weekday, lesson.period);
    if (slot === null) return '';
    if (data.teachers.get(lesson.teacherId)?.blocked?.includes(slot)) return '담당 교사 수업 불가';
    if (data.model.classBlocked?.[day.classId]?.includes(slot)) return '학급 전담 수업 불가';
    for (const room of data.rooms.values()) {
      if (room.id === lesson.roomId && room.blocked?.includes(slot)) return '특별실 사용 불가';
      const reserved = room.bookings?.find(b => {
        const ownerDay = days.get(b.classId);
        return b.slot === slot && (room.id === lesson.roomId || b.classId === day.classId) &&
          (!ownerDay || ownerDay.lessons.length >= lesson.period);
      });
      if (reserved) return room.name + ' 고정 사용 · ' + reserved.label;
    }
    return '';
  }

  function resourceKeys(lesson) {
    const keys = [];
    if (lesson.teacherId) keys.push(JSON.stringify(['teacher', lesson.teacherId, lesson.period]));
    if (lesson.roomId) keys.push(JSON.stringify(['room', lesson.roomId, lesson.period]));
    return keys;
  }

  function placeSpecialists(days, candidates, data) {
    const occupied = new Map();
    function reserve(lesson) {
      for (const key of resourceKeys(lesson)) occupied.set(key, lesson.classId);
    }
    // Keep the academic event's stated attribution even if its teacher or
    // room is also requested by another class. Surface the clash for review.
    for (const day of days.values()) {
      for (const lesson of day.lessons) {
        if (lesson.kind !== 'event') continue;
        if (resourceKeys(lesson).some(key => occupied.has(key))) impact(day, lesson, 'resource', '다른 학급 행사와 담당 교사·특별실 중복');
        reserve(lesson);
      }
    }
    // Specific dated commitments precede the repeating template. Equal
    // priority collisions are settled reproducibly and retained as impacts.
    for (const lesson of candidates) {
      const day = days.get(lesson.classId);
      const cell = day.lessons[lesson.period - 1];
      if (!cell) {
        impact(day, lesson, day.open ? 'shortened' : 'closed', day.open ? '운영 교시 밖' : '휴업일');
        continue;
      }
      if (cell.kind === 'event') {
        if (lesson.visitId && cell.linkedVisitId === lesson.visitId) {
          const linked = {...cell, teacherId: cell.teacherId || lesson.teacherId, roomId: cell.roomId || lesson.roomId,
            weeklySubjectId: lesson.weeklySubjectId, rotationId: lesson.rotationId, role: lesson.role, visitId: lesson.visitId};
          const overlaps = resourceKeys(linked).some(key => occupied.has(key) && occupied.get(key) !== day.classId);
          if (!overlaps && !blocked(data, linked, day, days)) {
            day.lessons[lesson.period - 1] = linked;
            reserve(linked);
            continue;
          }
        }
        impact(day, lesson, 'event', '행사 대체 · ' + cell.title);
        continue;
      }
      if (cell.kind !== 'academic') {
        impact(day, lesson, 'overlap', '학급 수업 중복 · ' + cell.title);
        continue;
      }
      if (data.model.integration && lesson.kind === 'weekly' && cell.subjectId &&
          (cell.subjectId !== lesson.subjectId || (cell.teacherId && cell.teacherId !== lesson.teacherId))) {
        impact(day, lesson, 'template-change', '학급 기본시간표 변경 · ' + cell.subjectName);
        continue;
      }
      const unavailable = blocked(data, lesson, day, days);
      if (unavailable || resourceKeys(lesson).some(key => occupied.has(key))) {
        impact(day, lesson, 'resource', unavailable || '다른 학급 수업과 담당 교사·특별실 중복');
        continue;
      }
      day.lessons[lesson.period - 1] = {...cell, ...lesson};
      reserve(lesson);
      if (cell.subjectId && cell.subjectId !== lesson.subjectId) {
        impact(day, cell, 'subject-change', (cell.subjectName || '미배정') + ' → ' + (lesson.subjectId ? lesson.subjectName : '교과 미지정'));
      }
    }
    // Academic grade templates may also contain an explicitly assigned teacher.
    for (const day of days.values()) {
      for (const cell of day.lessons) {
        if (cell.kind !== 'academic' || (!cell.teacherId && !cell.roomId)) continue;
        const unavailable = blocked(data, cell, day, days);
        if (unavailable || resourceKeys(cell).some(key => occupied.has(key))) {
          impact(day, {...cell}, 'resource', unavailable || '담당 교사·특별실 중복으로 배정 확인 필요');
          cell.teacherId = null;
          cell.roomId = null;
        } else reserve(cell);
      }
      day.impacts.sort((a, b) => a.period - b.period);
    }
  }

  function totals() {
    return {schoolDays: 0, periods: 0, unassigned: 0, specialistPeriods: 0, subjects: Object.create(null),
      teachers: Object.create(null), rooms: Object.create(null)};
  }
  function addDay(total, day) {
    if (!day.open) return;
    total.schoolDays++;
    total.periods += day.lessons.length;
    for (const lesson of day.lessons) {
      if (lesson.subjectId) total.subjects[lesson.subjectId] = (total.subjects[lesson.subjectId] || 0) + 1;
      else total.unassigned++;
      if (lesson.teacherId) total.teachers[lesson.teacherId] = (total.teachers[lesson.teacherId] || 0) + 1;
      if (lesson.roomId) total.rooms[lesson.roomId] = (total.rooms[lesson.roomId] || 0) + 1;
      if (['weekly','visit','rotation'].includes(lesson.kind) || lesson.visitId) total.specialistPeriods++;
    }
  }

  function createProjector(options) {
    const {plan} = options;
    const limits = E.bounds(plan.year);
    const rows = new Map(), profiles = new Map(), daysByDate = new Map(), models = new Map();
    function addClass(cls) {
      if (!cls || rows.has(cls.id)) return;
      const row = classRow(plan, cls);
      if (!row) return;
      rows.set(cls.id, row);
      if (!profiles.has(row.grade)) profiles.set(row.grade, C.get(row.grade, plan.year));
      daysByDate.clear();
    }
    for (const cls of [...(plan.schoolClasses || []), ...(options.classes || []), ...(options.model?.classes || [])]) addClass(cls);
    if (options.cls) addClass(options.cls);

    function forDate(date) {
      if (daysByDate.has(date)) return daysByDate.get(date);
      const term = date < plan.secondTerm ? 1 : 2;
      const selected = options.timetableForTerm ? options.timetableForTerm(term, date) : options;
      const model = selected?.model || emptyModel, result = selected?.result || emptyResults;
      let data = models.get(model);
      if (!data || data.result !== result) {
        data = timetable(model, result);
        data.result = result;
        models.set(model, data);
      }
      for (const cls of model.classes || []) addClass(cls);
      const days = new Map(), candidates = [];
      const outsideYear = date < limits.start || date > limits.end;
      for (const row of rows.values()) {
        const profile = profiles.get(row.grade);
        const day = resolveBase(plan, row, date, profile);
        days.set(row.id, day);
        if (outsideYear) {
          Object.assign(day, {open: false, lessons: [], events: [], outsideYear: true});
          continue;
        }
        if (!day.open && day.weekday >= 5) continue;
        for (const regular of data.byClass.get(row.id) || []) {
          if (Math.floor(regular.slot / 8) === day.templateWeekday) candidates.push(specialist(regular, 'weekly', data, profile));
        }
      }
      if (!outsideYear) {
        for (const {visit} of visitDates(data, date)) {
          const row = rows.get(visit.classId);
          if (row) candidates.push(specialist(visit, visit.rotationId ? 'rotation' : 'visit', data, profiles.get(row.grade)));
        }
        candidates.sort((a,b) => Number(a.kind === 'weekly') - Number(b.kind === 'weekly') ||
          a.period - b.period || a.classId.localeCompare(b.classId) ||
          String(a.visitId || a.requirementId).localeCompare(String(b.visitId || b.requirementId)));
        placeSpecialists(days, candidates, data);
      }
      daysByDate.set(date, days);
      return days;
    }

    function resolveDay(cls, date) {
      if (!E.isDate(date)) throw new RangeError('날짜를 확인해 주세요.');
      addClass(cls);
      const day = forDate(date).get(cls.id);
      if (!day) throw new RangeError('학급의 학년을 확인해 주세요.');
      return day;
    }
    function summarize(cls) {
      const annual = totals(), terms = [totals(), totals()], months = {}, days = [];
      for (const date of E.datesBetween(limits.start, limits.end)) {
        const day = resolveDay(cls, date);
        const month = date.slice(0, 7);
        months[month] ||= totals();
        addDay(annual, day);
        addDay(terms[day.term - 1], day);
        addDay(months[month], day);
        days.push(day);
      }
      return {days, annual, terms, months};
    }
    return {resolveDay, summarize};
  }

  const api = {createProjector, resolveDay: options => createProjector(options).resolveDay(options.cls, options.date),
    summarize: options => createProjector(options).summarize(options.cls)};
  globalThis.IntegratedSchedule = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
