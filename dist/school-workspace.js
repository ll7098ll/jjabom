/* Shared school-year records for the academic planner and specialist timetable. */
(function () {
  'use strict';
  const grades = [1, 2, 3, 4, 5, 6];
  const catalog = ['classes', 'teachers', 'rooms'];
  const profileKey = year => 'sigan.school.v1.' + year;
  const planKey = year => 'sigan.academic.v2.' + year;
  const oldPlanKey = year => 'sigan.academic.v1.' + year;
  const tableKey = (year, term) => 'sigan.school.timetable.v1.' + year + '.' + term;
  const activeKey = 'sigan.school.activeYear';
  const copy = value => JSON.parse(JSON.stringify(value));
  function get(key) {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? null : JSON.parse(raw);
    } catch { return null; }
  }
  function validYear(year) { return Number.isInteger(year) && year >= 2026 && year <= 2100; }
  function yearFromLocation() {
    const requested = Number(new URLSearchParams(globalThis.location?.search || '').get('year'));
    if (validYear(requested)) return requested;
    try {
      const active = get(activeKey);
      if (validYear(active)) return active;
      const academicYear = get('sigan.academic.view')?.year;
      if (validYear(academicYear)) return academicYear;
    } catch { /* A date is also available without browser storage. */ }
    const now = new Date(), month = now.getMonth() + 1;
    return Math.max(2026, now.getFullYear() + (month >= 11 ? 1 : month <= 2 ? -1 : 0));
  }
  function read(year) { return get(profileKey(year)); }
  function selectYear(year) {
    if (read(year)) try { commit([[activeKey, year]]); } catch { /* Reading an existing school year can continue. */ }
  }
  function loadTimetable(year, term = 1) { return get(tableKey(year, term)); }
  function rawPlan(year) { return get(planKey(year)) || get(oldPlanKey(year)); }
  function newPlan(year) {
    return { ...AcademicEngine.createYear(year), events: AcademicHolidays.forYear(year) };
  }
  function academicPlan(year, profile, raw = rawPlan(year) || newPlan(year)) {
    if (!profile) return AcademicGrades.prepare(raw);
    const plan = AcademicGrades.prepare({ ...raw, schoolClasses: profile.classes });
    plan.gradeHours = { ...plan.gradeHours, base: plan.gradeHours?.base || copy(profile.gradeHours) };
    plan.teachers = [...profile.teachers, ...(plan.teachers || []).filter(t =>
      !profile.teachers.some(row => row.id === t.id) && planUsesTeacher(plan, t.id))];
    return plan;
  }
  function readPlan(year) { return academicPlan(year, read(year)); }
  // All keys are serialized before the first write. Restore only successfully written keys on a quota failure.
  function commit(entries) {
    const writes = entries.map(([key, value]) => ({ key, old: localStorage.getItem(key), next: JSON.stringify(value) }))
      .filter(item => item.old !== item.next);
    const applied = [];
    try {
      for (const item of writes) {
        localStorage.setItem(item.key, item.next);
        applied.push(item);
      }
    } catch (error) {
      for (const item of applied.reverse()) {
        if (item.old === null) localStorage.removeItem(item.key);
        else localStorage.setItem(item.key, item.old);
      }
      throw error;
    }
  }
  function validHours(hours) {
    return grades.every(grade => Array.isArray(hours?.[grade]) && hours[grade].length === 5 &&
      hours[grade].every(n => Number.isInteger(n) && n >= 0 && n <= 10));
  }
  function validateProfile(profile) {
    if (!validYear(profile?.year) || typeof profile.schoolName !== 'string' || !profile.schoolName.trim() || !validHours(profile.gradeHours))
      throw new Error('학교명, 학년도와 월~금의 교시 수를 확인하세요.');
    for (const type of catalog) {
      const rows = profile[type];
      if (!Array.isArray(rows) || rows.some(row => !row || typeof row.id !== 'string' || !row.id ||
        typeof row.name !== 'string' || !row.name.trim() || (type === 'classes' && !grades.includes(row.grade))) ||
        new Set(rows.map(row => row.id)).size !== rows.length)
        throw new Error('학급·교사·특별실의 이름과 학년을 확인하세요.');
    }
    if (profile.teachers.some(t => t.maxWeeklyHours != null &&
        (!Number.isInteger(t.maxWeeklyHours) || t.maxWeeklyHours < 0 || t.maxWeeklyHours > 40)))
      throw new Error('전담교사의 주당 상한은 0~40차시로 입력하거나 비워 두세요.');
    if (profile.teachers.some(t => t.assignmentMode != null && !['shared', 'separate'].includes(t.assignmentMode)))
      throw new Error('전담교사의 담당 수업을 두 학기 공통 또는 학기별로 선택하세요.');
    if (profile.rooms.some(room => room.capacity != null && TimetableVisits.isAuditorium(room) &&
        (!Number.isSafeInteger(room.capacity) || room.capacity < 1)))
      throw new Error('강당의 한 교시 최대 학급 수는 1 이상의 정수로 입력하세요.');
  }
  function defaultProfile(year) {
    const raw = rawPlan(year) || {};
    const gradeHours = Object.fromEntries(grades.map(grade => {
      const row = (raw.grades || raw.classes || []).find(c => Number(c.grade) === grade);
      const week = (row && AcademicEngine.effectiveVersion(row, year + '-03-01')?.week) || AcademicEngine.makeWeek(grade);
      return [grade, week.map((day, i) => raw.gradeHours?.base?.[grade]?.[i] ?? day.length)];
    }));
    const old = get(oldPlanKey(year)) || raw;
    const classes = (old.classes || []).filter(c => grades.includes(Number(c.grade))).map(c => ({ id: c.id, name: c.name, grade: Number(c.grade) }));
    return { year, schoolName: '', classes, teachers: (raw.teachers || []).map(t => identity('teachers', t)), rooms: [], gradeHours };
  }
  function storedPlan(plan) {
    const result = { ...plan };
    delete result.schoolClasses;
    return result;
  }
  function savePlan(year, plan) {
    if (plan.year !== year || !Array.isArray(plan.events)) throw new Error('저장할 학년도를 확인하세요.');
    const profile = read(year);
    const entries = [[planKey(year), storedPlan(plan)]];
    if (profile) {
      const hours = Object.fromEntries(plan.grades.map(row => {
        const week = AcademicEngine.effectiveVersion(row, year + '-03-01')?.week || AcademicEngine.makeWeek(row.grade);
        return [row.grade, week.map((day, i) => plan.gradeHours?.base?.[row.grade]?.[i] ?? day.length)];
      }));
      if (JSON.stringify(profile.gradeHours) !== JSON.stringify(hours))
        entries.push([profileKey(year), { ...profile, gradeHours: hours, revision: (profile.revision || 0) + 1 }]);
    }
    commit(entries);
    return true;
  }
  function identity(type, item) {
    const row = { id: item.id, name: item.name };
    if (type === 'classes') row.grade = item.grade || TimetableEngine.gradeOf(item);
    if (type === 'teachers' && item.maxWeeklyHours != null) row.maxWeeklyHours = item.maxWeeklyHours;
    if (type === 'teachers' && item.assignmentMode != null) row.assignmentMode = item.assignmentMode;
    if (type === 'rooms') {
      if (item.kind != null) row.kind = item.kind;
      if (item.capacity != null && TimetableVisits.isAuditorium(item)) row.capacity = item.capacity;
    }
    return row;
  }
  function linkedClass(plan, id) {
    return Boolean(plan.classPlans?.[id] || plan.events?.some(event => event.scope === 'class' && event.target === id));
  }
  function planUsesTeacher(plan, id) {
    const matches = cell => cell?.teacherId === id;
    return plan.events?.some(event => matches(event) || Object.values(event.assignments || {}).some(matches)) ||
      [...(plan.grades || []), ...Object.values(plan.classPlans || {})].some(row =>
        row.versions?.some(version => version.week.some(day => day.some(matches))));
  }
  function usesResource(model, type, id) {
    if (!model) return false;
    const resource = model[type]?.find(row => row.id === id);
    if (resource?.blocked?.length || resource?.bookings?.length || resource?.allocations?.length) return true;
    const field = { classes: 'classId', teachers: 'teacherId', rooms: 'roomId' }[type];
    if ([...(model.requirements || []), ...(model.visits || [])].some(row => row[field] === id)) return true;
    if (type === 'classes' && (model.classBlocked?.[id]?.length ||
      model.rooms?.some(room => room.bookings?.some(b => b.classId === id) ||
        room.allocations?.some(request => request.classId === id)))) return true;
    return (model.rotations || []).some(row => row[field] === id || (type === 'classes' && row.targets?.some(t => t.classId === id)));
  }
  function allocationError(model) {
    if (!model?.rooms?.some(room => room?.allocations !== undefined)) return null;
    const allocations = globalThis.TimetableRoomAllocations || require('./room-allocations.js');
    return allocations.validate(model);
  }
  function checkRoomCapacity(room, snapshot, label) {
    const model = snapshot?.model;
    const stored = model?.rooms?.find(r => r.id === room.id);
    if (!stored) return;
    const counts = new Map(TimetableVisits.peakVisitRoomUse(model.visits || []).get(room.id));
    const add = (slot, units) => counts.set(slot, (counts.get(slot) || 0) + units);
    for (const booking of stored.bookings || []) add(booking.slot, TimetableVisits.bookingUnits(room, booking));
    const requirements = new Map(model.requirements.map(req => [req.id, req]));
    for (const lesson of (snapshot.result?.ok ? snapshot.result.lessons : [])) {
      const req = requirements.get(lesson.requirementId);
      if ((req ? req.roomId : lesson.roomId) === room.id) add(lesson.slot, 1);
    }
    const capacity = TimetableVisits.roomCapacity(room);
    for (const [slot, count] of counts) {
      if (count <= capacity) continue;
      const day = ['월', '화', '수', '목', '금'][Math.floor(slot / 8)];
      throw new Error(label + '의 ' + day + '요일 ' + (slot % 8 + 1) + '교시에 ' + room.name +
        ' 사용 일정이 겹칩니다. 최대 ' + capacity + '개 학급에 맞게 해당 일정을 먼저 변경하세요.');
    }
  }
  function checkResourceChanges(year, old, next, terms) {
    if (!old) return;
    const plan = rawPlan(year) || {};
    for (const type of catalog) {
      for (const row of old[type]) {
        if (next[type].some(other => other.id === row.id)) continue;
        if ((type === 'classes' && linkedClass(plan, row.id)) || (type === 'teachers' && planUsesTeacher(plan, row.id)) ||
          terms.some(term => usesResource(term?.model, type, row.id) || usesResource(term?.confirmed?.model, type, row.id)))
          throw new Error(row.name + '에 연결된 수업이나 일정이 있습니다. 해당 배정을 먼저 변경하세요.');
      }
    }
    for (const room of next.rooms) {
      const prior = old.rooms.find(row => row.id === room.id);
      if (!prior || TimetableVisits.roomCapacity(room) >= TimetableVisits.roomCapacity(prior)) continue;
      terms.forEach((term, i) => {
        checkRoomCapacity(room, term, (i + 1) + '학기 편성안');
        checkRoomCapacity(room, term?.confirmed, (i + 1) + '학기 적용본');
      });
    }
  }
  function saveProfile(profile, expectedRevision = null) {
    validateProfile(profile);
    const old = readStored(profileKey(profile.year), '학교 기본정보');
    if (expectedRevision !== null && (old?.revision || 0) !== expectedRevision)
      throw new Error('다른 화면에서 학교 정보가 변경되었습니다. 새로고침한 뒤 다시 저장하세요.');
    if (!old) profile = {...profile, teachers:profile.teachers.map(t => ({...t, assignmentMode:t.assignmentMode || 'shared'}))};
    if (old && old.schoolName === profile.schoolName && [...catalog,'gradeHours'].every(key => JSON.stringify(old[key]) === JSON.stringify(profile[key]))) {
      commit([[activeKey, profile.year]]);
      return old;
    }
    const terms = [1,2].map(term => readStored(tableKey(profile.year,term), term + '학기 전담표'));
    checkResourceChanges(profile.year, old, profile, terms);
    const next = { ...profile, revision: (old?.revision || 0) + 1 };
    // Saving a dirty form is also the first step of downloading a backup.
    // Never replace a plan that failed to parse with an empty school calendar.
    const source = readStored(planKey(profile.year), '학사일정', oldPlanKey(profile.year));
    const plan = academicPlan(profile.year, { ...next, gradeHours: old?.gradeHours || {} }, source ?? newPlan(profile.year));
    if (!old) {
      const earlier = get(oldPlanKey(next.year));
      const ids = new Set(next.classes.map(row => row.id));
      const previousEvents = new Set(plan.events.map(e => e.id));
      for (const row of earlier?.classes || []) if (ids.has(row.id) && row.versions?.length)
        (plan.classPlans ||= {})[row.id] ??= copy(row);
      for (const event of earlier?.events || []) if (event.scope === 'class' && ids.has(event.target) && !previousEvents.has(event.id))
        plan.events.push(copy(event));
    }
    if (!old || JSON.stringify(old.gradeHours) !== JSON.stringify(next.gradeHours)) {
      const hours = { ...plan.gradeHours, base: copy(next.gradeHours) };
      const issue = AcademicEngine.validateHoursChange(plan, hours);
      if (issue) throw new Error(issue);
      plan.gradeHours = hours;
    }
    commit([[profileKey(next.year), next], [planKey(next.year), storedPlan(plan)], [activeKey, next.year]]);
    return next;
  }
  function teacherRows(model, teacherId) {
    return (model?.requirements || []).filter(row => row.teacherId === teacherId);
  }
  const subjectOrigin = subject => subject.assignmentSubjectId || subject.id;
  const subjectDefinition = subject => subject && JSON.stringify([
    subject.name, Object.hasOwn(subject, 'academicSubjectId'), subject.academicSubjectId, subject.academicByGrade
  ]);
  function availableId(id, used) {
    let candidate = id;
    for (let i = 2; used.has(candidate); i++) candidate = id + '-' + i;
    return candidate;
  }
  function sameLegacyAssignments(first, second, teacherId) {
    const signature = model => teacherRows(model, teacherId).map(row => {
      const subject = model.subjects.find(s => s.id === row.subjectId);
      return JSON.stringify([row.classId, row.subjectId, subjectDefinition(subject),
        row.hours, row.roomId || '', Boolean(row.consecutive)]);
    }).sort();
    return JSON.stringify(signature(first)) === JSON.stringify(signature(second));
  }
  function pruneTermSettings(model, before = model) {
    if (!model.preferences && !model.lockedLessons?.length) return model;
    const next = {...model};
    if (model.lockedLessons?.length) {
      const previous = new Map(before.requirements.map(row => [row.id,row]));
      const current = new Map(model.requirements.map(row => [row.id,row]));
      // Shared assignments may be removed, split or reuse the ID of a
      // different class in the peer term. A lock belongs to its original row.
      const locks = model.lockedLessons.filter(({requirementId}) => {
        const from = previous.get(requirementId), to = current.get(requirementId);
        return from && to && from.teacherId === to.teacherId && from.classId === to.classId &&
          from.subjectId === to.subjectId && Boolean(from.consecutive) === Boolean(to.consecutive) && to.hours >= from.hours;
      });
      if (locks.length) next.lockedLessons = locks;
      else delete next.lockedLessons;
    }
    if (model.preferences) {
      const preferences = {...model.preferences};
      for (const type of ['teachers','subjects']) {
        if (!preferences[type]) continue;
        const ids = new Set(model[type].map(item => item.id));
        const rows = Object.entries(preferences[type]).filter(([id]) => ids.has(id));
        if (rows.length) preferences[type] = Object.fromEntries(rows);
        else delete preferences[type];
      }
      if (Object.keys(preferences).length) next.preferences = preferences;
      else delete next.preferences;
    }
    return next;
  }
  function replaceTeacherRows(target, source, teacherIds, inheritSubjects = false) {
    if (!teacherIds.size) return target;
    const requirements = target.requirements.filter(row => !teacherIds.has(row.teacherId));
    const ids = new Set(requirements.map(row => row.id));
    const subjects = new Map(target.subjects.map(subject => [subject.id, subject]));
    const sourceSubjects = new Map(source.subjects.map(subject => [subject.id, subject]));
    const usedSubjects = new Set([...requirements, ...(target.timeRules || []), ...(target.visits || []),
      ...(target.rotations || [])].map(row => row.subjectId));
    const replacedSubjects = new Set(target.requirements.filter(row => teacherIds.has(row.teacherId)).map(row => row.subjectId));
    const linked = new Map();
    function linkSubject(id) {
      const subject = sourceSubjects.get(id);
      if (!subject) return id;
      if (linked.has(id)) return linked.get(id);
      const origin = subjectOrigin(subject), definition = subjectDefinition(subject);
      const candidates = [...subjects.values()];
      const related = candidates.filter(item => subjectOrigin(item) === origin);
      const exact = related.find(item => subjectDefinition(item) === definition);
      // Independently created courses can be reused when both already credit the same explicit curriculum course.
      const equivalent = !exact && subject.academicSubjectId && candidates.find(item =>
        !usedSubjects.has(item.id) && subjectDefinition(item) === definition);
      const editable = related.find(item => !usedSubjects.has(item.id) && (inheritSubjects || replacedSubjects.has(item.id)));
      const localId = exact?.id || equivalent?.id || editable?.id || availableId(origin, subjects);
      if (!exact) {
        const local = {...copy(subject), id:localId};
        if (localId === origin) delete local.assignmentSubjectId;
        else local.assignmentSubjectId = origin;
        subjects.set(localId, local);
      }
      usedSubjects.add(localId);
      linked.set(id, localId);
      return localId;
    }
    for (const row of source.requirements) {
      if (!teacherIds.has(row.teacherId)) continue;
      // A formerly shared row can now belong to a different teacher in the other term.
      const id = availableId(row.id, ids);
      requirements.push({ ...row, id, subjectId:linkSubject(row.subjectId) });
      ids.add(id);
    }
    return pruneTermSettings({ ...target, subjects:[...subjects.values()], requirements },target);
  }
  function prepareTermAssignments(activeModel, savedModel, peerModel) {
    const peers = new Map((peerModel?.teachers || []).map(t => [t.id, t]));
    const teachers = activeModel.teachers.map(teacher => {
      const mode = teacher.assignmentMode || peers.get(teacher.id)?.assignmentMode ||
        (savedModel && peerModel && !sameLegacyAssignments(savedModel, peerModel, teacher.id) ? 'separate' : 'shared');
      return {...teacher, assignmentMode:mode};
    });
    const active = {...activeModel, teachers};
    if (savedModel || !peerModel) return active;
    return replaceTeacherRows(active, peerModel, new Set(teachers.filter(t => t.assignmentMode === 'shared').map(t => t.id)), true);
  }
  function reconcileTermAssignments(before, after, peerModel) {
    const modes = new Map(after.teachers.map(t => [t.id, t.assignmentMode || 'shared']));
    const previous = new Map((before?.teachers || []).map(t => [t.id, t.assignmentMode || 'shared']));
    const beforeSubjects = new Map((before?.subjects || []).map(subject => [subject.id, subject]));
    const editedSubjects = new Set(after.subjects.filter(subject =>
      subjectDefinition(beforeSubjects.get(subject.id)) !== subjectDefinition(subject)).map(subject => subject.id));
    const changed = new Set();
    for (const [id, mode] of modes) {
      const rows = teacherRows(after, id);
      if (mode === 'shared' && (previous.get(id) !== 'shared' ||
          rows.some(row => editedSubjects.has(row.subjectId)) ||
          JSON.stringify(teacherRows(before, id)) !== JSON.stringify(rows))) changed.add(id);
    }
    for (const [id, mode] of previous) if (mode === 'shared' && !modes.has(id)) changed.add(id);
    const teachers = peerModel.teachers.map(t => modes.has(t.id) ? {...t, assignmentMode:modes.get(t.id)} : t);
    return replaceTeacherRows({...peerModel, teachers}, after, changed);
  }
  function schoolModel(year, model, term, profile) {
    const plan = academicPlan(year, profile);
    const current = model ? copy(model) : {
      subjects: [{ id: 'english', name: '영어', color: 'mint' }, { id: 'science', name: '과학', color: 'blue' },
        { id: 'music', name: '음악', color: 'purple' }, { id: 'pe', name: '체육', color: 'amber' }],
      requirements: [], spreadDays: true, classBlocked: {}, visits: []
    };
    for (const type of catalog) {
      const existing = new Map((current[type] || []).map(item => [item.id, item]));
      current[type] = profile[type].map(item => {
        const merged = { ...existing.get(item.id), ...item };
        if (type === 'teachers' && item.maxWeeklyHours == null) delete merged.maxWeeklyHours;
        if (type === 'rooms') {
          if (item.kind == null) delete merged.kind;
          if (item.capacity == null) delete merged.capacity;
        }
        return merged;
      });
    }
    const from = term === 2 ? plan.secondTerm : year + '-03-01';
    current.integration = { year, term, revision: profile.revision, grades: {} };
    for (const row of plan.grades) {
      const week = AcademicEngine.effectiveVersion(row, from)?.week || AcademicEngine.makeWeek(row.grade);
      current.integration.grades[row.grade] = { hours: week.map((day,i) => plan.gradeHours.base?.[row.grade]?.[i] ?? day.length), week };
    }
    current.integration.classes = {};
    for (const cls of profile.classes) if (plan.classPlans?.[cls.id]) {
      const versions = AcademicEngine.classVersions(plan, cls);
      const week = AcademicEngine.effectiveVersion({ versions }, from)?.week;
      if (week) current.integration.classes[cls.id] = { week };
    }
    current.periods = Math.max(1, Math.min(8, Math.max(...Object.values(current.integration.grades).flatMap(g => g.hours))));
    return pruneTermSettings(current);
  }
  function syncModel(year, model, term = 1) {
    const profile = read(year);
    if (!profile) return model;
    const peer = loadTimetable(year, 3 - term)?.model;
    return prepareTermAssignments(schoolModel(year, model, term, profile), model, peer);
  }
  function saveTimetable(year, payload, term = 1) {
    const old = read(year);
    if (!old || ![1, 2].includes(term) || !payload?.model) throw new Error('학교 기본정보와 학기를 확인하세요.');
    const model = payload.model, next = { ...old };
    const issue = allocationError(model) || allocationError(payload.confirmed?.model);
    if (issue) throw new Error(issue);
    for (const type of catalog) next[type] = (model[type] || []).map(item => identity(type, item));
    validateProfile(next);
    const changed = catalog.some(type => JSON.stringify(old[type]) !== JSON.stringify(next[type]));
    if (model.integration?.revision != null && model.integration.revision !== old.revision)
      throw new Error('학교 기본정보 또는 두 학기 공통 수업이 변경되었습니다. 새로고침한 뒤 다시 편성하세요.');
    const peerTerm = 3 - term, peer = loadTimetable(year, peerTerm);
    const stored = loadTimetable(year, term);
    const before = prepareTermAssignments(schoolModel(year, stored?.model, term, old), stored?.model, peer?.model);
    const previousPeer = prepareTermAssignments(schoolModel(year, peer?.model, peerTerm, old), peer?.model, before);
    const peerModel = reconcileTermAssignments(before, model, previousPeer);
    const peerAssignmentsChanged = ['requirements','subjects'].some(key =>
      JSON.stringify(peerModel[key]) !== JSON.stringify(previousPeer[key]));
    // Until first opened, a term inherits common rows. Materialize it when a split must retain the old rows.
    const needsPeer = peer || peerModel.requirements.some(row =>
      model.teachers.some(t => t.id === row.teacherId && t.assignmentMode === 'separate'));
    const nextPeer = needsPeer ? {...peer, model:peerModel, result:peerAssignmentsChanged ? null : peer?.result || null} : null;
    if (nextPeer && peerAssignmentsChanged) delete nextPeer.drafts;
    checkResourceChanges(year, old, next, term === 1 ? [payload, nextPeer] : [nextPeer, payload]);
    const entries = [];
    // Common rows affect both editors, even when the other draft hasn't been materialized yet.
    if (changed || peerAssignmentsChanged) {
      next.revision = (old.revision || 0) + 1;
      entries.push([profileKey(year), next]);
    }
    const saved = { ...payload, model: { ...model, integration: { ...model.integration, revision: next.revision } } };
    entries.push([tableKey(year, term), saved]);
    if (nextPeer && (!peer || peerAssignmentsChanged || changed)) {
      nextPeer.model = schoolModel(year, peerModel, peerTerm, next);
      entries.push([tableKey(year, peerTerm), nextPeer]);
    }
    commit(entries);
    if (model.integration) model.integration.revision = next.revision;
    return saved;
  }
  function legacyTimetable() { return get('sigan.timetable.v1'); }
  function legacyImportIssue(year, legacy) {
    if (!legacy?.model) return '이 브라우저에 연결할 독립 전담표가 없습니다.';
    if (legacy.secondTerm && !legacy.secondTerm.model) return '독립 전담표의 2학기 편성 자료를 확인하세요.';
    if (read(year)?.legacyImported) return '이전 전담표를 이미 연결한 학년도입니다.';
    if (loadTimetable(year, 1)) return year + '학년도 1학기에 전담표가 이미 저장되어 있습니다.';
    if (legacy.secondTerm && loadTimetable(year, 2)) return year + '학년도 2학기에 전담표가 이미 저장되어 있습니다.';
    return '';
  }
  function normalizedName(name) { return String(name).normalize('NFKC').replace(/\s/g, ''); }
  function className(row) {
    const name = normalizedName(row.name);
    const match = /^(\d)(?:학년|-)(\d+)반?$/.exec(name);
    return match ? match[1] + '-' + Number(match[2]) : String(row.grade || '') + '/' + name;
  }
  // Preserve legacy timetable IDs, including references in rooms, rules, visits and results.
  function migration(year, profile) {
    const legacy = legacyTimetable();
    const unavailable = legacyImportIssue(year, legacy);
    if (unavailable) throw new Error(unavailable);
    const next = copy(profile), model = legacy.model;
    const issue = allocationError(model) || allocationError(legacy.secondTerm?.model);
    if (issue) throw new Error(issue);
    const oldAcademic = get(oldPlanKey(year));
    const academic = rawPlan(year);
    const classPlans = { ...(academic?.classPlans || {}) }, events = [...(academic?.events || [])];
    const aliases = new Map(), teacherAliases = new Map();
    for (const type of catalog) {
      const legacyRows = (model[type] || []).map(item => identity(type, item));
      const merged = [...legacyRows];
      const normalized = row => type === 'classes' ? className(row) : normalizedName(row.name);
      for (const item of next[type]) {
        const candidates = legacyRows.filter(row => normalized(row) === normalized(item));
        const sameId = legacyRows.find(row => row.id === item.id);
        const uniqueInProfile = next[type].filter(row => normalized(row) === normalized(item)).length === 1;
        const match = sameId || (uniqueInProfile && candidates.length === 1 ? candidates[0] : null);
        if (!match) merged.push(item);
        else if (type === 'classes') {
          aliases.set(item.id, match.id);
          if (!match.grade) match.grade = item.grade;
        } else if (type === 'teachers') {
          teacherAliases.set(item.id, match.id);
          if (item.maxWeeklyHours != null) match.maxWeeklyHours = item.maxWeeklyHours;
          if (match.assignmentMode == null && item.assignmentMode) match.assignmentMode = item.assignmentMode;
        } else if (type === 'rooms' && (item.kind != null || item.capacity != null)) {
          if (item.kind != null) match.kind = item.kind;
          if (item.capacity == null) delete match.capacity;
          else match.capacity = item.capacity;
        }
      }
      next[type] = merged;
    }
    for (const row of next.classes) if (!grades.includes(row.grade))
      throw new Error(row.name + '의 학년을 기존 전담표의 학급 관리에서 지정하세요.');
    for (const old of oldAcademic?.classes || []) {
      const matched = next.classes.find(row => row.id === old.id || className(row) === className(old));
      if (!matched) continue;
      aliases.set(old.id, matched.id);
      if (old.versions?.length) classPlans[matched.id] ??= { ...old, id: matched.id };
    }
    for (const [oldId, newId] of aliases) if (oldId !== newId && classPlans[oldId]) {
      classPlans[newId] ??= { ...classPlans[oldId], id: newId };
      delete classPlans[oldId];
    }
    const eventIds = new Set(events.map(event => event.id));
    for (const event of oldAcademic?.events || []) {
      if (event.scope === 'class' && aliases.has(event.target) && !eventIds.has(event.id)) events.push(event);
    }
    return { next, legacy, classPlans, teacherAliases, events: events.map(e => e.scope === 'class' && aliases.has(e.target) ? { ...e, target: aliases.get(e.target) } : e) };
  }
  function remapTeachers(plan, aliases) {
    const remap = cell => { if (cell && aliases.has(cell.teacherId)) cell.teacherId = aliases.get(cell.teacherId); };
    for (const row of [...plan.grades, ...Object.values(plan.classPlans || {})])
      for (const version of row.versions || []) for (const day of version.week) for (const cell of day) remap(cell);
    for (const event of plan.events) {
      remap(event);
      for (const cell of Object.values(event.assignments || {})) remap(cell);
    }
    plan.teachers = plan.teachers.filter(row => !aliases.has(row.id) || aliases.get(row.id) === row.id);
  }
  function importLegacy(year, profile, expectedRevision) {
    const old = read(year);
    if ((old?.revision || 0) !== expectedRevision) throw new Error('학교 기본정보가 바뀌었습니다. 다시 확인하세요.');
    const { next, legacy, classPlans, events, teacherAliases } = migration(year, profile);
    validateProfile(next);
    next.legacyImported = true;
    next.revision = (old?.revision || 0) + 1;
    const plan = academicPlan(year, next);
    plan.gradeHours.base = copy(next.gradeHours);
    plan.classPlans = classPlans;
    if (rawPlan(year)) plan.events = events;
    remapTeachers(plan, teacherAliases);
    const {secondTerm, ...firstTerm} = legacy;
    const terms = secondTerm ? [firstTerm, secondTerm] : [firstTerm];
    commit([[profileKey(year), next], [planKey(year), storedPlan(plan)],
      ...terms.map((snapshot, i) => [tableKey(year, i + 1), {...snapshot, confirmed:null}]), [activeKey, year]]);
    return next;
  }
  function bandKeys(year) {
    return [1, 3, 5].flatMap(lower => [year - 1, year].map(first => 'sigan.academic.band.v1.' + first + '.' + lower));
  }
  function yearRecords(year) {
    const keys = [profileKey(year), planKey(year), oldPlanKey(year), tableKey(year,1), tableKey(year,2), ...bandKeys(year)];
    return Object.fromEntries(keys.map(key => [key, localStorage.getItem(key)]));
  }
  // A failed read must never turn into a null that clears another device's
  // term or a shared cohort. The normal browsing fallback is unsafe here.
  function readStored(key, label, fallbackKey) {
    try {
      let raw = localStorage.getItem(key);
      if (raw === null && fallbackKey) {
        key = fallbackKey;
        raw = localStorage.getItem(key);
      }
      return raw === null ? null : JSON.parse(raw);
    } catch {
      throw new Error(label + ' 자료를 읽지 못해 작업을 중단했습니다. 저장 항목을 확인하세요. (' + key + ')');
    }
  }
  function backup(year) {
    const profile = readStored(profileKey(year), '학교 기본정보');
    if (!profile) throw new Error('학교 기본정보를 먼저 저장하세요.');
    const data = { format:'sigan.school.backup.v1', year, profile,
      plan:readStored(planKey(year), '학사일정', oldPlanKey(year)),
      terms:[1,2].map(term => readStored(tableKey(year, term), term + '학기 전담표')),
      bands:Object.fromEntries(bandKeys(year).map(key => [key, readStored(key, '학년군 배당')])) };
    validateBackup(data);
    return data;
  }
  const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const hasText = value => typeof value === 'string' && value.trim() !== '';
  function validateBackupBands(year, bands) {
    const hours = value => Number.isSafeInteger(value) && value >= 0;
    const hourMap = value => record(value) && Object.values(value).every(n => n === null || hours(n));
    const autonomy = value => value === null || (record(value) &&
      Array.isArray(value.enabledTerms) && value.enabledTerms.every(term => term === 1 || term === 2) &&
      Array.isArray(value.items) && value.items.every(item => record(item) &&
        [item.id, item.name, item.groupId].every(text => typeof text === 'string' && text.trim()) &&
        ['subject','activity'].includes(item.kind) && [0,1,2].includes(item.term) && hours(item.hours)));
    for (const key of bandKeys(year)) {
      // An explicit null represents an unused cohort. An absent key cannot
      // authorize clearing a record shared with another school year.
      if (!record(bands) || !Object.hasOwn(bands, key))
        throw new Error('백업 파일에 학년군의 2개년 교과 시간 배당 자료가 누락되었습니다.');
      const band = bands[key];
      if (band === null) continue;
      if (!record(band) || ('hours' in band && !hours(band.hours)) ||
          ('goals' in band && !hourMap(band.goals)) ||
          ('targets' in band && (!Array.isArray(band.targets) || band.targets.length !== 2 || !band.targets.every(hourMap))) ||
          ('autonomy' in band && (!Array.isArray(band.autonomy) || band.autonomy.length > 2 || !band.autonomy.every(autonomy))))
        throw new Error('백업 파일의 학년군 교과 시간 배당과 학교자율시간 형식을 확인하세요.');
    }
  }
  function validateDocuments(details, inYear) {
    if (details == null) return;
    if (!record(details)) throw new Error('백업 파일의 교육계획서 서식 목록을 확인하세요.');
    const time = value => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
    const optionalText = value => value == null || typeof value === 'string';
    const lesson = row => grades.includes(row.grade) && inYear(row.date) &&
      Number.isInteger(row.period) && row.period >= 1 && row.period <= AcademicEngine.MAX_PERIODS;
    const schemas = {
      bell:['시정표', row => hasText(row.label) && Number.isInteger(row.scope) && row.scope >= 0 && row.scope <= 9 &&
        time(row.start) && time(row.end) && row.start < row.end],
      creative:['창체', row => lesson(row) && hasText(row.area) && hasText(row.activity)],
      cross:['범교과', row => lesson(row) && hasText(row.topic)],
      events:['행사', row => hasText(row.event) && optionalText(row.place) && optionalText(row.content)],
      autonomy:['학교자율시간', row => hasText(row.item) && optionalText(row.purpose) && optionalText(row.content)]
    };
    for (const [key, [label, valid]] of Object.entries(schemas)) {
      const rows = details[key];
      if (rows != null && (!Array.isArray(rows) || !rows.every(row => record(row) && valid(row))))
        throw new Error('백업 파일의 교육계획서 ' + label + ' 자료를 확인하세요.');
    }
  }
  function validateBackupPlan(plan, profile) {
    const { start, end } = AcademicEngine.bounds(plan.year);
    const inYear = date => AcademicEngine.isDate(date) && date >= start && date <= end;
    const validOverrides = rows => record(rows) && Object.entries(rows).every(([grade, week]) =>
      /^[1-6]$/.test(grade) && Array.isArray(week) && week.length === 5 &&
      week.every(n => n === null || (Number.isInteger(n) && n >= 0 && n <= AcademicEngine.MAX_PERIODS)));
    // Grade overrides are sparse. Null inherits the applicable weekly template.
    const hours = plan.gradeHours;
    if (hours != null && (!record(hours) || (hours.base != null && !validOverrides(hours.base)) ||
        (hours.weeks != null && (!record(hours.weeks) || !Object.entries(hours.weeks).every(([date, rows]) =>
          AcademicEngine.isDate(date) && AcademicEngine.mondayOf(date) === date &&
          date >= AcademicEngine.mondayOf(start) && date <= AcademicEngine.mondayOf(end) && validOverrides(rows))))))
      throw new Error('백업 파일의 학년별 기본·주간 교시 수를 확인하세요.');
    if (plan.teachers != null && (!Array.isArray(plan.teachers) || !plan.teachers.every(t => record(t) && hasText(t.id) && hasText(t.name))))
      throw new Error('백업 파일의 학사일정 교사 목록을 확인하세요.');
    validateDocuments(plan.documentDetails, inYear);
    const classes = new Map(profile.classes.map(cls => [cls.id, cls.grade]));
    const validRow = row => row && grades.includes(row.grade) && Array.isArray(row.versions) && row.versions.length &&
      row.versions.every(v => v && inYear(v.from) && Array.isArray(v.week) && v.week.length === 5 &&
        v.week.every(day => Array.isArray(day) && day.length <= 10 && day.every(cell => cell === null ||
          (typeof cell === 'object' && typeof cell.subjectId === 'string'))));
    if (!inYear(plan.secondTerm) || !Array.isArray(plan.grades) || plan.grades.length !== 6 ||
        !plan.grades.every(validRow) || new Set(plan.grades.map(row => row.grade)).size !== 6 ||
        (plan.classPlans != null && !record(plan.classPlans)) ||
        !Object.entries(plan.classPlans || {}).every(([id,row]) => row && classes.has(id) && classes.get(id) === row.grade &&
          (row.versions ? validRow(row) : Boolean(row.termSwaps)) &&
          (!row.termSwaps || AcademicEngine.validClassSwaps(row.termSwaps))))
      throw new Error('백업 파일의 학사일정과 기본시간표 형식을 확인하세요.');
    const targets = {year:plan.year, schoolClasses:profile.classes};
    const seen = new Set();
    for (const event of plan.events) {
      const issue = AcademicEngine.validateEventFields(targets, event);
      if (issue) throw new Error('백업 파일의 학사일정 · ' + issue);
      if (seen.has(event.id)) throw new Error('백업 파일에 중복된 일정 식별자가 있습니다.');
      seen.add(event.id);
    }
    // Exercise the same migration and filtering as readPlan, before any write.
    const prepared = academicPlan(plan.year, profile, plan);
    if (prepared.events.length !== plan.events.length)
      throw new Error('백업 파일의 일정 대상 학년과 학급을 확인하세요.');
  }
  function validDraftHistory(history) {
    if (history == null) return true;
    const valid = rows => Array.isArray(rows) && rows.every(row => row &&
      ['requirementId','teacherId','classId','subjectId'].every(key => typeof row[key] === 'string' && row[key].trim()) &&
      Number.isInteger(row.slot) && row.slot >= 0 && row.slot < 40);
    return Array.isArray(history.options) && history.options.length <= 3 && history.options.every(valid) &&
      (history.previous == null || valid(history.previous));
  }
  function validateSnapshot(snapshot, term, applied, profile) {
    const label = term + '학기 ' + (applied ? '적용본' : '편성안');
    if (!snapshot?.model || !['classes','teachers','subjects','requirements'].every(key => Array.isArray(snapshot.model[key])) ||
        (applied && snapshot.result?.ok !== true) || !validDraftHistory(snapshot.drafts) ||
        (snapshot.result != null && (typeof snapshot.result.ok !== 'boolean' ||
        (snapshot.result.ok && (!Array.isArray(snapshot.result.lessons) || snapshot.result.lessons.some(lesson =>
          !lesson || typeof lesson.classId !== 'string' || typeof lesson.teacherId !== 'string' || !Number.isInteger(lesson.slot) ||
          lesson.slot < 0 || lesson.slot >= 40))))))
      throw new Error(label + ' · 백업 파일의 전담 편성 자료를 확인하세요.');
    const issue = (applied ? TimetableEngine.validateSchedule(snapshot.model, snapshot.result.lessons)
      : TimetableEngine.validateDraft(snapshot.model)) || allocationError(snapshot.model);
    if (issue) throw new Error(label + ' · ' + issue);
    // Older snapshots can still list unused resources that have since been
    // removed. Only references in active assignments must survive the restore.
    if (applied) for (const type of catalog) {
      const ids = new Set(profile[type].map(item => item.id));
      for (const item of snapshot.model[type] || []) if (!ids.has(item.id) && usesResource(snapshot.model, type, item.id))
        throw new Error(label + ' · ' + item.name + '에 연결된 배정을 학교 기본정보에서 확인하세요.');
    }
    // Sync uses the school catalog after restore. A room or target absent there
    // would disappear or become an invalid ID on the first open of this term.
    for (const room of snapshot.model.rooms || []) {
      if (!room.allocations?.length) continue;
      if (!profile.rooms.some(item => item.id === room.id) ||
          room.allocations.some(row => row.classId && !profile.classes.some(cls => cls.id === row.classId))) {
        throw new Error(label + '의 ' + room.name + ' 사용 배정에 연결된 특별실과 학급을 학교 기본정보에서 확인하세요.');
      }
    }
  }
  function validateBackup(data) {
    if (data?.format !== 'sigan.school.backup.v1' || data.year !== data.profile?.year ||
      data.plan?.year !== data.year || !Array.isArray(data.plan?.events) || !Array.isArray(data.terms) || data.terms.length !== 2 ||
      data.terms.some(t => t !== null && (!t?.model || !Array.isArray(t.model.requirements))))
      throw new Error('짜봄의 학년도 백업 파일을 선택하세요.');
    validateProfile(data.profile);
    validateBackupPlan(data.plan, data.profile);
    validateBackupBands(data.year, data.bands);
    for (const [index, term] of data.terms.entries()) if (term) {
      if (term.confirmed != null) validateSnapshot(term.confirmed, index + 1, true, data.profile);
      validateSnapshot(term, index + 1, false, data.profile);
    }
  }
  function prepareRestore(data) {
    validateBackup(data);
    const year = data.year, original = yearRecords(year);
    const hasRecord = key => original[key] !== null && original[key].trim() !== 'null';
    return {
      clearedTerms:[1,2].filter(term => !data.terms[term-1] && hasRecord(tableKey(year,term))),
      clearedAppliedTerms:[1,2].filter(term => {
        const incoming = data.terms[term-1];
        if (!incoming || incoming.confirmed) return false;
        try { return Boolean(JSON.parse(original[tableKey(year,term)])?.confirmed); }
        catch { return false; } // A damaged record can still be replaced by a valid backup.
      }),
      clearedBands:bandKeys(year).filter(key => data.bands[key] === null && hasRecord(key)).length,
      apply:() => restore(data, original)
    };
  }
  function restore(data, original) {
    validateBackup(data);
    const year = data.year;
    // Check immediately before replacing the records, even if the storage
    // event for another tab has not arrived yet.
    if (original && Object.entries(original).some(([key, value]) => localStorage.getItem(key) !== value))
      throw new Error('복원 확인 중 다른 창에서 자료가 변경되었습니다. 최신 자료를 확인한 뒤 백업 파일을 다시 선택하세요.');
    const next = { ...data.profile, revision: (read(year)?.revision || 0) + 1 };
    commit([[profileKey(year), next], [planKey(year), data.plan], ...data.terms.map((t, i) => [tableKey(year, i + 1), t]),
      ...bandKeys(year).map(k => [k, data.bands[k]]), [activeKey, year]]);
    return next;
  }
  const api = { grades, yearFromLocation, selectYear, read, defaultProfile, saveProfile, readPlan, savePlan, syncModel, loadTimetable,
    saveTimetable, prepareTermAssignments, reconcileTermAssignments, pruneTermSettings, usesResource, checkRoomCapacity,
    legacyTimetable, legacyImportIssue, migration, importLegacy, backup, yearRecords, validateBackup, prepareRestore, restore };
  globalThis.SchoolWorkspace = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
