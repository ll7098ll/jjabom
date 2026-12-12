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
      const cls = req ? req.classId : lesson.classId;
      if (!cls || !Number.isInteger(lesson.slot) || lesson.slot < 0 || lesson.slot >= 40) continue;
      if (!byClass.has(cls)) byClass.set(cls, []);
      byClass.get(cls).push({...lesson, ...req, roomId: (req ? req.roomId : lesson.roomId) || null});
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
    const originId = subject?.assignmentSubjectId || source.subjectId;
    const canonical = profile.subjects.find(s => s.id === originId) ||
      profile.subjects.find(s => subject && s.name.replace(/\s/g, '') === subject.name.replace(/\s/g, ''));
    if (canonical) return {subjectId: canonical.id, subjectName: canonical.name};
    if (subject) return {subjectId: 'custom:' + originId, subjectName: subject.name};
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
    return {...day, classId: row.id, className: row.name, impacts: []};
  }

  function impact(day, lesson, code, reason, timetableConflict = false) {
    day.impacts.push({date: day.date, classId: day.classId, period: lesson.period, code, reason, lesson, timetableConflict});
  }

  function noteWeekdayChange(day, data, profile) {
    const original = (data.byClass.get(day.classId) || [])
      .filter(row => Math.floor(row.slot / 8) === day.weekday)
      .map(row => specialist(row, 'weekly', data, profile));
    const applied = day.lessons.filter(lesson => lesson.kind === 'weekly');
    const matches = a => b => a.period === b.period && a.weeklySubjectId === b.weeklySubjectId &&
      a.teacherId === b.teacherId && a.roomId === b.roomId;
    const reason = '월화수목금토일'[day.templateWeekday] + '요일 시간표 적용';
    // A blocked replacement already has an impact. Avoid reporting the same
    // lesson twice when both weekdays normally share the same assignment.
    const blocked = day.impacts.map(change => change.lesson).filter(lesson => lesson.kind === 'weekly');
    for (const lesson of original) {
      if (!applied.some(matches(lesson)) && !blocked.some(matches(lesson)))
        impact(day, lesson, 'weekday-removed', reason + ' · 기존 수업 제외');
    }
    for (const lesson of applied) {
      if (!original.some(matches(lesson))) impact(day, lesson, 'weekday-added', reason + ' · 수업 추가');
    }
  }

  // Reservations belong to the civil date. A Friday following the Monday
  // template must still honor Friday staff availability and room bookings.
  function dailyResources(data, days) {
    const weekday = days.values().next().value?.weekday;
    const uses = new Map();
    const key = (type, id, period) => JSON.stringify([type, id, period]);
    function record(type, id, period, entry) {
      if (!id) return;
      const k = key(type, id, period);
      if (!uses.has(k)) uses.set(k, []);
      uses.get(k).push(entry);
    }
    for (const room of data.rooms.values()) {
      for (const booking of room.bookings || []) {
        const period = booking.slot % 8 + 1;
        const owner = days.get(booking.classId);
        if (Math.floor(booking.slot / 8) !== weekday || (owner && owner.lessons.length < period)) continue;
        const entry = {label: room.name + ' 고정 사용 ‘' + booking.label + '’', units: V.bookingUnits(room, booking), timetable:true};
        record('room', room.id, period, entry);
        record('class', booking.classId, period, entry);
      }
    }
    function conflict(lesson) {
      const {period, classId, teacherId, roomId} = lesson;
      const slot = slotAt(weekday, period);
      const room = data.rooms.get(roomId);
      if (data.teachers.get(teacherId)?.blocked?.includes(slot)) return {reason:'담당 교사 수업 불가'};
      if (data.model.classBlocked?.[classId]?.includes(slot)) return {reason:'학급 전담 수업 불가'};
      if (room?.blocked?.includes(slot)) return {reason:room.name + ' 사용 불가'};
      const booking = uses.get(key('class', classId, period))?.[0];
      if (booking) return {reason:'학급 시간이 ' + booking.label + ' 일정과 겹칩니다.', timetable:true};
      // An event and its explicitly linked visit are the same class period.
      const otherUses = (type, id) => (uses.get(key(type, id, period)) || []).filter(entry => entry.classId !== classId);
      const teacherUse = otherUses('teacher', teacherId)[0];
      if (teacherUse) return {reason:(data.teachers.get(teacherId)?.name || '담당 교사') + ' 시간이 ' + teacherUse.label + ' 일정과 겹칩니다.',
        timetable:teacherUse.timetable};
      const roomUses = otherUses('room', roomId);
      if (roomUses.reduce((total, entry) => total + entry.units, 0) >= V.roomCapacity(room)) {
        return {reason:(room?.name || '특별실') + ' 사용 시간이 ' + roomUses.map(entry => entry.label).join(', ') + ' 일정과 겹칩니다.',
          timetable:roomUses.some(entry => entry.timetable)};
      }
      return null;
    }
    function reserve(lesson, previous) {
      const {classId, period} = lesson;
      const entry = {classId, units: 1, label: days.get(classId).className + ' ‘' + lesson.title + '’',
        timetable:Boolean(lesson.requirementId || lesson.visitId)};
      if (lesson.teacherId !== previous?.teacherId) record('teacher', lesson.teacherId, period, entry);
      if (lesson.roomId !== previous?.roomId) record('room', lesson.roomId, period, entry);
    }
    return {conflict, reserve};
  }

  function placeSpecialists(days, candidates, data) {
    const resources = dailyResources(data, days);
    function reserveAcademic(day, lesson) {
      const clash = resources.conflict(lesson);
      if (clash) {
        impact(day, {...lesson}, 'resource', clash.reason, clash.timetable);
        // An event still uses its assigned room when only its teacher is unavailable.
        if (lesson.teacherId && resources.conflict({...lesson, roomId:null})) lesson.teacherId = null;
        if (lesson.roomId && resources.conflict({...lesson, teacherId:null})) lesson.roomId = null;
      }
      resources.reserve(lesson);
    }
    for (const day of days.values()) {
      for (const lesson of day.lessons) {
        if (lesson.kind !== 'event' || (!lesson.teacherId && !lesson.roomId)) continue;
        reserveAcademic(day, lesson);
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
          const clash = resources.conflict(linked);
          if (!clash) {
            day.lessons[lesson.period - 1] = linked;
            resources.reserve(linked, cell);
          } else impact(day, lesson, 'resource', clash.reason);
          continue;
        }
        if (lesson.visitId) impact(day, lesson, 'overlap', '‘' + lesson.title + '’ 시간이 학급 행사 ‘' + cell.title + '’ 일정과 겹칩니다.');
        else impact(day, lesson, 'event', '행사 대체 · ' + cell.title);
        continue;
      }
      if (cell.kind !== 'academic') {
        impact(day, lesson, 'overlap', '학급 수업 시간이 ‘' + cell.title + '’ 일정과 겹칩니다.');
        continue;
      }
      if (lesson.kind !== 'weekly' && (cell.teacherId || cell.roomId)) {
        const existing = [cell.title, data.teachers.get(cell.teacherId)?.name, data.rooms.get(cell.roomId)?.name].filter(Boolean);
        impact(day, lesson, 'overlap', '‘' + lesson.title + '’ 시간이 학급 기본 수업 ‘' + existing.join(' · ') + '’ 일정과 겹칩니다.');
        continue;
      }
      if (data.model.integration && lesson.kind === 'weekly' && cell.subjectId &&
          (cell.subjectId !== lesson.subjectId || (cell.teacherId && cell.teacherId !== lesson.teacherId))) {
        impact(day, lesson, 'template-change', '학급 기본시간표 변경 · ' + cell.subjectName);
        continue;
      }
      const unavailable = resources.conflict(lesson);
      if (unavailable) {
        impact(day, lesson, 'resource', unavailable.reason);
        continue;
      }
      day.lessons[lesson.period - 1] = {...cell, ...lesson};
      resources.reserve(lesson);
      if (cell.subjectId && cell.subjectId !== lesson.subjectId) {
        impact(day, cell, 'subject-change', (cell.subjectName || '미배정') + ' → ' + (lesson.subjectId ? lesson.subjectName : '교과 미지정'));
      }
    }
    // Academic grade templates may also contain an explicitly assigned teacher.
    for (const day of days.values()) {
      for (const cell of day.lessons) {
        if (cell.kind !== 'academic' || (!cell.teacherId && !cell.roomId)) continue;
        reserveAcademic(day, cell);
      }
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
        for (const day of days.values()) {
          if (day.open && day.weekday !== day.templateWeekday && day.events.some(event => event.type === 'weekday'))
            noteWeekdayChange(day, data, profiles.get(rows.get(day.classId).grade));
          day.impacts.sort((a, b) => a.period - b.period);
        }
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
    function* scanConflicts(start, end, inspectDay) {
      for (const date of E.datesBetween(start, end)) {
        const cached = daysByDate.has(date);
        const days = forDate(date);
        if (!cached) daysByDate.delete(date);
        inspectDay?.(date,days);
        for (const day of days.values()) {
          for (const clash of day.impacts) {
            const {code, lesson, timetableConflict} = clash;
            if ((lesson.requirementId || lesson.visitId || timetableConflict) && (code === 'resource' || code === 'overlap'))
              yield {...clash, className:day.className};
          }
        }
      }
    }
    function firstSpecialistConflict(start, end) {
      return scanConflicts(start,end).next().value || null;
    }
    function specialistConflicts(start,end,inspectDay) {
      return [...scanConflicts(start,end,inspectDay)];
    }
    return {resolveDay, summarize, firstSpecialistConflict, specialistConflicts};
  }

  const api = {createProjector, resolveDay: options => createProjector(options).resolveDay(options.cls, options.date),
    summarize: options => createProjector(options).summarize(options.cls)};
  globalThis.IntegratedSchedule = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
