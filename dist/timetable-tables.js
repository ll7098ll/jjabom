(() => {
  'use strict';

  const engine = globalThis.TimetableEngine;
  const visits = globalThis.TimetableVisits;
  const roomAllocations = globalThis.TimetableRoomAllocations;
  const colors = new Set(['mint','blue','purple','amber','rose','teal']);
  const color = subject => 'color-' + (colors.has(subject.color) ? subject.color : 'purple');
  const index = items => new Map(items.map(item => [item.id,item]));
  const teacherViewLabel = model => model.visits?.length ? '교사·강사별 시간표' : '전담교사별 시간표';

  function available({model,result,weekStart}) {
    return result.ok || Boolean(weekStart && model.visits?.length && !result.conflict?.saved && !engine.validate(model));
  }

  function projectWeek({model,result,plan,other,year,term,weekStart}) {
    if (!plan || !weekStart) return null;
    let peer = other;
    if (other) {
      const currentRooms = index(model.rooms || []);
      const rooms = (other.model.rooms || []).map(room => {
        const current = currentRooms.get(room.id);
        return current ? {...room,name:current.name,kind:current.kind,capacity:current.capacity} : room;
      });
      peer = {...other, model:{...other.model,rooms}};
    }
    const current = {model, result};
    const sourceForTerm = value => value === term ? current : peer || null;
    const projector = IntegratedSchedule.createProjector({ plan, model, result, classes: model.classes,
      timetableForTerm: sourceForTerm });
    const bounds = AcademicEngine.bounds(year);
    const sources = [];
    const days = Array.from({length:7}, (_, offset) => {
      const date = visits.shiftDate(weekStart, offset);
      sources.push(sourceForTerm(date < plan.secondTerm ? 1 : 2));
      if (date < bounds.start || date > bounds.end) return [];
      return model.classes.map(cls => ({ cls, date, day: projector.resolveDay(cls,date) }));
    });
    return {days, sources};
  }

  function build(context, scope, subjectId = '') {
    const {model,result,year,term,plan,weekStart,schoolName,status,showLocations=true} = context;
    const ready = available(context);
    scope ||= {all:true,teachers:model.teachers.map(t=>t.id),classes:model.classes.map(c=>c.id),
      rooms:(model.rooms || []).map(r=>r.id),grades:true};
    const classes = index(model.classes);
    const teachers = index(model.teachers);
    const subjects = index(model.subjects);
    const rooms = index(model.rooms || []);
    const requirements = index(model.requirements);
    const selectedSubject = subjects.get(subjectId);
    const week = projectWeek(context);
    const projection = week?.days;
    const dayCount = projection?.[6].some(item => item.day.open) ? 7 : projection?.[5].some(item => item.day.open) ? 6 : 5;
    const days = [...engine.DAYS, '토','일'].slice(0, dayCount).map((day, i) => weekStart
      ? day + '요일 ' + visits.shiftDate(weekStart, i).slice(5).replace('-', '/')
      : day + '요일');
    const periodCount = projection ? Math.max(model.periods,...projection.flat().map(item => item.day.lessons.length)) : model.periods;
    function emptyTable(title, sheetName, group, id = group) {
      const rows = Array.from({ length: periodCount }, (_, p) => ({
        period: (p + 1) + '교시', cells: days.map(() => [])
      }));
      return { id: group + '/' + id, title, sheetName, group, days, rows, count: 0, bookingCount: 0, allocationCount: 0, visitCount: 0, impacts: [], conflicts: [] };
    }
    const all = scope.all ? emptyTable('전체 시간표', '전체 시간표', 'all') : null;
    const teacherTables = new Map(scope.teachers.map(id => {
      const name = teachers.get(id).name;
      return [id, emptyTable(teacherViewLabel(model) + ' · ' + name, '교사 · ' + name, 'teachers', id)];
    }));
    const classTables = new Map(scope.classes.map(id => {
      const name = classes.get(id).name;
      return [id, emptyTable('반별 시간표 · ' + name, '반 · ' + name, 'classes', id)];
    }));
    const roomTables = new Map(scope.rooms.map(id => {
      const name = rooms.get(id).name;
      return [id, emptyTable('특별실별 시간표 · ' + name, '특별실 · ' + name, 'rooms', id)];
    }));
    const classGrades = new Map(model.classes.map(cls=>[cls.id,engine.gradeOf(cls)]));
    const grades = scope.grades ? [...new Set(classGrades.values())].filter(Boolean).sort() : [];
    const gradeTables = new Map(grades.map(grade => [grade,
      emptyTable(grade+'학년 전담시간표',grade+'학년','grades',grade)]));
    const gradeFor = id => gradeTables.get(classGrades.get(id));
    const tables = [...(all ? [all] : []), ...gradeTables.values(), ...teacherTables.values(), ...classTables.values(), ...roomTables.values()];
    function addEntry(table, slot, entry, day = Math.floor(slot / 8), period = slot % 8) {
      table.rows[period].cells[day].push(entry);
      if (entry.kind === 'booking') table.bookingCount++;
      else if (entry.kind === 'allocation') table.allocationCount++;
      else if (entry.kind !== 'blocked') table.count++;
      if (entry.kind === 'visit') table.visitCount++;
    }
    function addAllocations(schedule, date, dayItems) {
      if (!schedule || (!schedule.result?.ok && schedule.model.requirements.length) ||
          !schedule.model.rooms?.some(room => room.allocations?.length)) return;
      const base = schedule.result?.lessons || [];
      const resolved = date ? roomAllocations.resolveDate(schedule.model, base, date, dayItems) :
        roomAllocations.resolve(schedule.model, base);
      const targets = row => [all, row.classId ? gradeFor(row.classId) : gradeTables.get(row.grade), classTables.get(row.classId), roomTables.get(row.roomId)].filter(Boolean);
      for (const row of resolved.assigned) {
        const target = row.classId ? classes.get(row.classId)?.name || row.classId : row.grade + '학년 공동 사용';
        const room = rooms.get(row.roomId) || schedule.model.rooms.find(item => item.id === row.roomId);
        const entry = {kind:'allocation', roomId:row.roomId, subject:'특별실 배정', className:target, teacher:'',
          location:showLocations ? room.name : '', color:'color-teal'};
        for (const table of targets(row)) addEntry(table, row.slot, entry);
      }
      for (const row of resolved.conflicts) {
        const message = '특별실 빈 시간 배정 보류 · ' + (date && !row.message.startsWith(date) ? date+' ' : '')+row.message;
        for (const table of targets(row)) {
          table.conflicts.push(message);
          table.impacts.push(message);
        }
      }
    }
    if (ready) {
      if (projection) projection.forEach((items, dayIndex) => {
        const dateSubjects = index(week.sources[dayIndex]?.model.subjects || []);
        function matchesSubject(lesson, grade) {
          if (!selectedSubject) return true;
          const origin = selectedSubject.assignmentSubjectId || selectedSubject.id;
          if (lesson.weeklySubjectId) {
            if (week.sources[dayIndex]?.model === model) return lesson.weeklySubjectId === selectedSubject.id;
            const course = dateSubjects.get(lesson.weeklySubjectId);
            return (course?.assignmentSubjectId || lesson.weeklySubjectId) === origin && course?.name === selectedSubject.name;
          }
          const credit = selectedSubject.academicByGrade?.[grade] ?? selectedSubject.academicSubjectId ?? origin;
          return lesson.subjectId === credit || lesson.subjectId === 'custom:' + origin;
        }
        for (const {cls, day,date} of items) {
          for (const lesson of day.lessons) {
            if (!['weekly','visit','rotation'].includes(lesson.kind) && !lesson.teacherId && !lesson.roomId) continue;
            if (!matchesSubject(lesson, cls.grade)) continue;
            const visit = !!lesson.visitId || lesson.kind === 'visit' || lesson.kind === 'rotation';
            const item = { kind: 'projected', subject: lesson.title || lesson.subjectName || '수업', teacher: teachers.get(lesson.teacherId)?.name || '',
              className: cls.name, location: showLocations ? rooms.get(lesson.roomId)?.name || '' : '',
              color: visit ? 'color-rose' : color(dateSubjects.get(lesson.weeklySubjectId) || {}), datedVisit: visit, rotation: !!lesson.rotationId };
            for (const table of [all, gradeFor(cls.id), classTables.get(cls.id), teacherTables.get(lesson.teacherId), roomTables.get(lesson.roomId)]) {
              if (table) { addEntry(table, 0, item, dayIndex, lesson.period - 1); if (visit) table.visitCount++; }
            }
          }
          for (const impact of day.impacts || []) {
            const lesson = impact.lesson || {};
            if (!matchesSubject(lesson, cls.grade)) continue;
            const message = [date+' '+cls.name+' '+impact.period+'교시', lesson.title || lesson.subjectName,
              teachers.get(lesson.teacherId)?.name, impact.reason].filter(Boolean).join(' · ');
            for (const table of [all, gradeFor(cls.id), classTables.get(cls.id),teacherTables.get(lesson.teacherId),roomTables.get(lesson.roomId)]) {
              if (!table) continue;
              table.impacts.push(message);
              if (impact.code === 'overlap' || impact.code === 'resource') table.conflicts.push(message);
            }
          }
        }
      });
      else (result.lessons || []).forEach((lesson, i) => {
        if (subjectId && lesson.subjectId !== subjectId) return;
        const { classId, teacherId, slot } = lesson;
        const byTeacher = teacherTables.get(teacherId);
        const byClass = classTables.get(classId);
        const room = rooms.get(requirements.get(lesson.requirementId)?.roomId);
        const byRoom = roomTables.get(room?.id);
        if (!all && !byTeacher && !byClass && !byRoom && !gradeFor(classId)) return;
        const subject = subjects.get(lesson.subjectId);
        const entry = {
          subject: subject.name, className: classes.get(classId).name, teacher: teachers.get(teacherId).name,
          location: showLocations && room ? room.name : '', color: color(subject), index: i
        };
        for (const table of [all, gradeFor(classId), byTeacher, byClass, byRoom]) {
          if (table) addEntry(table, slot, entry);
        }
      });
      if (weekStart && !projection) {
        for (const {visit} of visits.forWeek(model.visits || [], weekStart)) {
          if (subjectId && selectedSubject?.name !== visit.title) continue;
          const room = rooms.get(visit.roomId);
          const entry = {
            kind: 'visit', visitId: visit.id, title: visit.title, subject: (visit.rotationId ? '순환 수업 · ' : '기간 수업 · ') + visit.title, rotation: !!visit.rotationId,
            className: classes.get(visit.classId).name, teacher: teachers.get(visit.teacherId).name + ' (' + visit.role + ')',
            location: showLocations && room ? room.name : '', color: 'color-rose'
          };
          for (const table of [all, gradeFor(visit.classId), teacherTables.get(visit.teacherId), classTables.get(visit.classId), roomTables.get(visit.roomId)]) {
            if (table) addEntry(table, visit.slot, entry);
          }
        }
      }
      const current = {model, result};
      for (let d = 0; d < 5; d++) {
        const items = projection?.[d];
        const source = week ? week.sources[d] : current;
        if (!source || (items && !items.length)) continue;
        function operates(slot, classId) {
          if (Math.floor(slot / 8) !== d) return false;
          const p = slot % 8;
          return items ? items.some(({cls, day}) => (!classId || cls.id === classId) && day.open && day.lessons.length > p) :
            p < source.model.periods;
        }
        for (const room of source.model.rooms || []) {
          const roomTable = roomTables.get(room.id);
          if (roomTable) for (const slot of room.blocked || []) {
            if (operates(slot)) addEntry(roomTable, slot, {kind:'blocked', subject:'사용 불가'});
          }
          if (subjectId) continue;
          for (const booking of room.bookings || []) {
            if (!operates(booking.slot, booking.classId)) continue;
            const entry = {kind:'booking', roomId:room.id, subject:'고정 사용 · ' + booking.label,
              className:classes.get(booking.classId)?.name || '', teacher:'', location:showLocations ? room.name : '', color:'color-teal'};
            for (const table of [all, gradeFor(booking.classId), classTables.get(booking.classId), roomTable]) if (table) addEntry(table, booking.slot, entry);
          }
        }
        if (!subjectId && weekStart) addAllocations(source, visits.shiftDate(weekStart, d), items);
      }
      if (!subjectId && !weekStart) addAllocations(current);
    }
    for (const table of tables) {
      table.title = (year ? year + '학년도 ' : '') + term + '학기 · ' + table.title;
      table.context = [schoolName || '학교 미연결', year && year+'학년도', term+'학기', status,
        weekStart ? weekStart + ' ~ ' + visits.shiftDate(weekStart, dayCount - 1) : '기본 주간표', selectedSubject?.name]
        .filter(Boolean).join(' · ');
      table.subtitle = [schoolName || '학교 미연결',status,
        weekStart ? weekStart + ' ~ ' + visits.shiftDate(weekStart, dayCount - 1) : '기본 주간표',selectedSubject?.name,
        ready ? `주 ${table.count}차시` : '', result.ok ? '' : '기본 주간표 미편성',
        table.visitCount ? `기간 수업 ${table.visitCount}차시 포함` : '',
        table.bookingCount ? `고정 사용 ${table.bookingCount}건` : '',
        table.allocationCount ? `빈 시간 배정 ${table.allocationCount}건` : ''].filter(Boolean).join(' · ');
    }
    return tables;
  }

  const api = {build, available, color, teacherViewLabel};
  globalThis.TimetableTables = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
