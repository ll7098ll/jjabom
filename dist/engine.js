(() => {
  'use strict';

  const DAYS = Object.freeze(['월', '화', '수', '목', '금']);
  const PERIODS = 8;
  const visitCalendar = globalThis.TimetableVisits ?? (typeof require === 'function' ? require('./visits.js') : null);
  const SLOT_COUNT = DAYS.length * PERIODS;
  const dayCounts = Array.from({ length: 32 }, (_, mask) =>
    DAYS.reduce((count, _, day) => count + ((mask >> day) & 1), 0));

  function defaultModel() {
    const classes = [
      { id: 'c31', name: '3학년 1반' }, { id: 'c32', name: '3학년 2반' },
      { id: 'c41', name: '4학년 1반' }, { id: 'c42', name: '4학년 2반' }
    ];
    const teachers = [
      { id: 't1', name: '김서연', blocked: [0, 1] },
      { id: 't2', name: '이준호', blocked: [20, 21] },
      { id: 't3', name: '박지은', blocked: [32, 33] },
      { id: 't4', name: '최민수', blocked: [12, 13] }
    ];
    const subjects = [
      { id: 'english', name: '영어', color: 'mint' },
      { id: 'science', name: '과학', color: 'blue' },
      { id: 'music', name: '음악', color: 'purple' },
      { id: 'pe', name: '체육', color: 'amber' }
    ];
    const rooms = [
      { id: 'science-lab', name: '과학실', blocked: [] },
      { id: 'music-room', name: '음악실', blocked: [] }
    ];
    const subjectRooms = { science: 'science-lab', music: 'music-room' };
    const requirements = classes.flatMap((cls, classIndex) => subjects.map((subject, index) => ({
      id: cls.id + '-' + subject.id,
      classId: cls.id, teacherId: teachers[(index + (classIndex < 2 ? 0 : 2)) % teachers.length].id,
      subjectId: subject.id, hours: 2, roomId: subjectRooms[subject.id] || ''
    })));
    return { classes, teachers, subjects, rooms, requirements, periods: 6, classBlocked: {}, spreadDays: true };
  }

  function validGrade(grade) {
    return Number.isInteger(grade) && grade >= 1 && grade <= 6;
  }

  const gradePrefix = /^0*([1-6])(?:학년|[-–—](?=\d))(\d+)?/;

  function normalizedClassName(name) {
    return String(name ?? '').normalize('NFKC').replace(/\s/g, '');
  }

  function gradeOf(cls) {
    if (!cls) return null;
    if (cls.grade != null) return validGrade(cls.grade) ? cls.grade : null;
    const match = gradePrefix.exec(normalizedClassName(cls.name));
    return match ? Number(match[1]) : null;
  }

  function classesToAdd(classes, counts) {
    if (!Array.isArray(classes)) throw new TypeError('기존 학급 목록을 확인해 주세요.');
    if (!Array.isArray(counts) || counts.length !== 6 ||
        !Array.from(counts).every(n => Number.isSafeInteger(n) && n >= 0 && n <= 99)) {
      throw new RangeError('1~6학년의 학급 수를 각각 0~99 사이의 정수로 입력해 주세요.');
    }
    const totals = Array(6).fill(0);
    const used = Array.from({ length: 6 }, () => new Set());
    for (const cls of classes) {
      const grade = gradeOf(cls);
      if (grade) totals[grade - 1]++;
      const name = normalizedClassName(cls?.name);
      const numbered = gradePrefix.exec(name);
      // An explicit grade controls the count; the visible name reserves its own grade and number.
      if (numbered?.[2]) used[Number(numbered[1]) - 1].add(Number(numbered[2]));
      else if (grade && /^\d+반$/.test(name)) used[grade - 1].add(Number(name.slice(0, -1)));
    }
    const additions = [];
    for (let i = 0; i < counts.length; i++) {
      let number = 1;
      for (let total = totals[i]; total < counts[i]; total++) {
        while (used[i].has(number)) number++;
        additions.push({ grade: i + 1, name: (i + 1) + '학년 ' + number + '반' });
        number++;
      }
    }
    return additions;
  }

  function validSlots(slots) {
    return Array.isArray(slots) && slots.every(slot =>
      Number.isInteger(slot) && slot >= 0 && slot < SLOT_COUNT);
  }

  function validateFields(model) {
    if (!model || !Number.isInteger(model.periods) || model.periods < 1 || model.periods > PERIODS) {
      return '하루 교시 수를 1부터 8까지의 정수로 설정해 주세요.';
    }
    if (typeof model.spreadDays !== 'boolean') return '과목별 요일 분산 조건을 확인해 주세요.';
    const ids = {};
    const labels = { classes: '학급', teachers: '교사', subjects: '과목', rooms: '특별실', requirements: '수업' };
    for (const [key, label] of Object.entries(labels)) {
      const items = key === 'rooms' && model.rooms === undefined ? [] : model[key];
      if (!Array.isArray(items)) return label + ' 목록을 확인해 주세요.';
      const seen = new Set();
      for (const item of items) {
        if (!item || typeof item.id !== 'string' || !item.id.trim() || seen.has(item.id)) {
          return label + ' 목록에 누락되거나 중복된 식별자가 있습니다.';
        }
        if (key !== 'requirements' && (typeof item.name !== 'string' || !item.name.trim())) {
          return label + ' 이름을 입력해 주세요.';
        }
        seen.add(item.id);
      }
      ids[key] = seen;
    }
    for (const teacher of model.teachers) {
      if (teacher.assignmentMode != null && !['shared', 'separate'].includes(teacher.assignmentMode)) {
        return teacher.name + ' 선생님의 담당 수업을 두 학기 공통 또는 학기별로 선택하세요.';
      }
      if (teacher.blocked !== undefined && !validSlots(teacher.blocked)) {
        return teacher.name + ' 선생님의 수업 불가 시간을 확인해 주세요.';
      }
    }
    for (const room of model.rooms || []) {
      if (room.blocked !== undefined && !validSlots(room.blocked)) {
        return room.name + '의 사용 불가 시간을 확인해 주세요.';
      }
      if (visitCalendar.isAuditorium(room) && room.capacity != null &&
          (!Number.isSafeInteger(room.capacity) || room.capacity < 1)) {
        return room.name + '의 동시 사용 학급 수를 1 이상의 정수로 입력해 주세요.';
      }
    }
    if (model.classBlocked !== undefined &&
        (!model.classBlocked || typeof model.classBlocked !== 'object' || Array.isArray(model.classBlocked))) {
      return '학급별 수업 불가 시간을 확인해 주세요.';
    }
    for (const [id, slots] of Object.entries(model.classBlocked || {})) {
      if (!ids.classes.has(id) || !validSlots(slots)) return '학급별 수업 불가 시간을 확인해 주세요.';
    }
    const teacherLoads = new Map();
    for (const req of model.requirements) {
      if (!ids.classes.has(req.classId) || !ids.teachers.has(req.teacherId) || !ids.subjects.has(req.subjectId)) {
        return '각 수업에 등록된 학급, 교사, 과목을 선택해 주세요.';
      }
      if (req.roomId != null && (typeof req.roomId !== 'string' || (req.roomId.trim() && !ids.rooms.has(req.roomId)))) {
        return '수업에 사용할 특별실을 등록된 목록에서 선택해 주세요.';
      }
      if (!Number.isSafeInteger(req.hours) || req.hours < 1) return '주당 수업 시수는 1 이상의 정수여야 합니다.';
      if (req.consecutive && req.hours % 2) return '2차시씩 연속 편성할 수업의 주당 시수는 짝수로 입력하세요.';
      teacherLoads.set(req.teacherId, (teacherLoads.get(req.teacherId) || 0) + req.hours);
    }
    if (model.integration) for (const teacher of model.teachers) {
      const hours = teacherLoads.get(teacher.id) || 0;
      if (teacher.maxWeeklyHours != null && hours > teacher.maxWeeklyHours) {
        return teacher.name + ' 선생님의 주당 배정은 ' + hours + '차시로 학교 기본정보의 상한 ' +
          teacher.maxWeeklyHours + '차시를 넘습니다. ' + (hours - teacher.maxWeeklyHours) + '차시 이상을 다른 교사에게 배정하거나 주당 상한을 수정하세요.';
      }
    }
    for (const cls of model.classes) {
      if (cls.grade != null && !validGrade(cls.grade)) return cls.name + '의 학년은 1~6학년 중에서 선택해 주세요.';
    }
    if (model.timeRules !== undefined && !Array.isArray(model.timeRules)) return '학년·과목별 시간 조건 목록을 확인해 주세요.';
    const ruleIds = new Set();
    for (const rule of model.timeRules || []) {
      if (!rule || typeof rule.id !== 'string' || !rule.id.trim() || ruleIds.has(rule.id)) {
        return '시간 조건에 누락되거나 중복된 식별자가 있습니다.';
      }
      ruleIds.add(rule.id);
      if (!validGrade(rule.grade) || !ids.subjects.has(rule.subjectId)) return '시간 조건의 학년과 과목을 확인해 주세요.';
      if (rule.mode !== 'only' && rule.mode !== 'minimum') return '시간 조건의 배정 방식을 선택해 주세요.';
      if (!validSlots(rule.slots) || !rule.slots.length) return '시간 조건에 요일과 교시를 한 칸 이상 선택해 주세요.';
      if (rule.mode === 'minimum' && (!Number.isSafeInteger(rule.hours) || rule.hours < 1)) {
        return '선택 시간대의 최소 시수는 1 이상의 정수여야 합니다.';
      }
    }
    return null;
  }

  function slotLabel(slot) {
    return DAYS[Math.floor(slot / PERIODS)] + '요일 ' + (slot % PERIODS + 1) + '교시';
  }

  function roomCalendar(model) {
    const classNames = new Map(model.classes.map(cls => [cls.id, cls.name]));
    const classBlocks = new Map(Object.entries(model.classBlocked || {}));
    const classBusy = new Map(model.classes.map(cls => [cls.id, new Set(classBlocks.get(cls.id))]));
    const bookedClasses = new Set();
    const roomBusy = new Map();
    for (const room of model.rooms || []) {
      const capacity = visitCalendar.roomCapacity(room);
      const occupied = new Float64Array(SLOT_COUNT);
      for (const slot of room.blocked || []) occupied[slot] = capacity;
      roomBusy.set(room.id, occupied);
      if (room.bookings !== undefined && !Array.isArray(room.bookings)) {
        return { message: room.name + '의 고정 사용 목록을 확인해 주세요.' };
      }
      const ids = new Set();
      const bookingsBySlot = new Map();
      for (const booking of room.bookings || []) {
        if (!booking || typeof booking.id !== 'string' || !booking.id.trim() || ids.has(booking.id)) {
          return { message: room.name + ' 고정 사용에 누락되거나 중복된 식별자가 있습니다.' };
        }
        ids.add(booking.id);
        if (typeof booking.label !== 'string' || !booking.label.trim()) {
          return { message: room.name + '의 고정 사용 이름을 입력해 주세요.' };
        }
        const { slot, classId } = booking;
        const label = room.name + '의 고정 사용 ‘' + booking.label + '’';
        if (!Number.isInteger(slot) || slot < 0 || slot >= SLOT_COUNT || slot % PERIODS >= model.periods) {
          return { message: label + '의 요일과 교시를 현재 설정(1~' + model.periods + '교시)에 맞게 선택해 주세요.' };
        }
        if (classId != null && (typeof classId !== 'string' || (classId.trim() && !classNames.has(classId)))) {
          return { message: label + '에 등록된 학급을 선택해 주세요.' };
        }
        const when = slotLabel(slot);
        const units = visitCalendar.bookingUnits(room, booking);
        if (units > capacity - occupied[slot]) {
          const conflict = room.blocked?.includes(slot) ? '사용 불가 시간' :
            '다른 고정 사용 ' + bookingsBySlot.get(slot).map(b => '‘' + b.label + '’').join(', ');
          return { message: label + '이 ' + when + '에 ' + conflict + ' 일정과 겹칩니다. ' + room.name +
            '의 한 교시 최대 학급 수는 ' + capacity + '개입니다.', conflict: {roomId:room.id, classId, slot} };
        }
        if (!bookingsBySlot.has(slot)) bookingsBySlot.set(slot, []);
        bookingsBySlot.get(slot).push(booking);
        occupied[slot] += units;
        const classSlots = classBusy.get(classId);
        if (classSlots) {
          if (classSlots.has(slot)) {
            const conflict = classBlocks.get(classId)?.includes(slot) ? '수업 불가 시간' : '다른 특별실 고정 사용';
            return { message: label + '이 ' + when + '에 ' + classNames.get(classId) + '의 ' + conflict + '과 겹칩니다.', conflict: {roomId:room.id, classId, slot} };
          }
          classSlots.add(slot);
          bookedClasses.add(classId);
        }
      }
    }
    return { classBusy, roomBusy, bookedClasses };
  }

  function validate(model, lessons, onConflict) {
    const fields = validateFields(model);
    if (fields) return fields;
    const calendar = roomCalendar(model);
    if (calendar.message) {
      if (calendar.conflict) onConflict?.(calendar.conflict);
      return calendar.message;
    }
    const weekly = lessons === undefined ? null : weeklyConflict(model, lessons, calendar);
    return weekly || validateVisits(model, lessons, onConflict);
  }

  function validateVisits(model, lessons, onConflict) {
    if (model.visits === undefined) return null;
    return visitCalendar ? visitCalendar.validate(model, lessons, undefined,
      onConflict && (() => onConflict({visits:true}))) : '기간 수업 모듈을 불러올 수 없습니다.';
  }

  function pairKey(classId, subjectId) {
    return JSON.stringify([classId, subjectId]);
  }

  function rulesForPair(rules, grade, subjectId) {
    const only = [];
    const minima = [];
    for (const rule of rules) {
      if (rule.grade !== grade || rule.subjectId !== subjectId) continue;
      const slots = new Set(rule.slots);
      if (rule.mode === 'only') only.push(slots);
      else minima.push({ id: rule.id, slots, hours: rule.hours, count: 0 });
    }
    return { only, minima };
  }

  function fitsTimeRules(model, lessons) {
    if (validate(model) || !Array.isArray(lessons)) return false;
    const rules = model.timeRules || [];
    if (!rules.length) return true;
    const grades = new Map(model.classes.map(cls => [cls.id, gradeOf(cls)]));
    const pairs = new Map();
    for (const req of model.requirements) {
      const key = pairKey(req.classId, req.subjectId);
      if (!pairs.has(key)) pairs.set(key, rulesForPair(rules, grades.get(req.classId), req.subjectId));
    }
    for (const lesson of lessons) {
      if (!lesson || !Number.isInteger(lesson.slot) || lesson.slot < 0 ||
          lesson.slot >= SLOT_COUNT || lesson.slot % PERIODS >= model.periods) return false;
      const pair = pairs.get(pairKey(lesson.classId, lesson.subjectId));
      if (!pair || !pair.only.every(slots => slots.has(lesson.slot))) return false;
      for (const minimum of pair.minima) {
        if (minimum.slots.has(lesson.slot)) minimum.count++;
      }
    }
    return [...pairs.values()].every(pair => pair.minima.every(minimum => minimum.count >= minimum.hours));
  }

  function weeklyConflict(model, lessons, calendar) {
    if (!Array.isArray(lessons)) return '현재 전담 시간표를 확인해 주세요.';
    const teachers = new Map(model.teachers.map(item => [item.id, item]));
    const classes = new Map(model.classes.map(item => [item.id, item.name]));
    const subjects = new Map(model.subjects.map(item => [item.id, item.name]));
    const rooms = new Map((model.rooms || []).map(item => [item.id, item]));
    const requirements = new Map(model.requirements.map(req => [req.id, req]));
    const prior = new Map();
    const roomLessons = new Map();
    for (const lesson of lessons) {
      const req = requirements.get(lesson?.requirementId);
      if (!req || !Number.isInteger(lesson.slot) || lesson.slot < 0 ||
          lesson.slot >= SLOT_COUNT || lesson.slot % PERIODS >= model.periods) return '현재 전담 시간표의 수업과 교시를 확인해 주세요.';
      const { slot } = lesson;
      const cls = classes.get(req.classId);
      const teacher = teachers.get(req.teacherId);
      const room = rooms.get(req.roomId);
      const label = cls + ' ' + subjects.get(req.subjectId) + '(' + teacher.name + ')';
      const teacherKey = JSON.stringify(['teacher', req.teacherId, slot]);
      const classKey = JSON.stringify(['class', req.classId, slot]);
      const roomKey = JSON.stringify(['room', req.roomId, slot]);
      const conflict = (resource, other) => slotLabel(slot) + '에 ' + resource + '의 ' + label + ' 수업이 ' + other + '과 겹칩니다.';
      if (teacher.blocked?.includes(slot)) return conflict(teacher.name + ' 선생님', '수업 불가 시간');
      if (prior.has(teacherKey)) return conflict(teacher.name + ' 선생님', prior.get(teacherKey) + ' 수업');
      if (prior.has(classKey)) return conflict(cls, prior.get(classKey) + ' 수업');
      if (calendar.classBusy.get(req.classId).has(slot)) {
        const booking = [...rooms.values()].flatMap(r => r.bookings || []).find(b => b.classId === req.classId && b.slot === slot);
        return conflict(cls, booking ? '특별실 고정 사용 ‘' + booking.label + '’' : '수업 불가 시간');
      }
      if (room) {
        const occupied = calendar.roomBusy.get(room.id);
        const capacity = visitCalendar.roomCapacity(room);
        if (occupied[slot] >= capacity) {
          if (room.blocked?.includes(slot)) return conflict(room.name, '사용 불가 시간');
          const bookings = (room.bookings || []).filter(b => b.slot === slot)
            .map(b => '고정 사용 ‘' + b.label + '’(' + (classes.get(b.classId) || '장소 전체') + ')');
          const uses = bookings.concat(roomLessons.get(roomKey) || []);
          return slotLabel(slot) + '에 ' + room.name + '(한 교시 최대 ' + capacity + '학급)의 ' + uses.join(', ') +
            ' 일정과 ' + label + ' 수업이 겹칩니다.';
        }
        occupied[slot]++;
        if (!roomLessons.has(roomKey)) roomLessons.set(roomKey, []);
        roomLessons.get(roomKey).push(label + ' 수업');
      }
      prior.set(teacherKey, label);
      prior.set(classKey, label);
    }
    return null;
  }

  function fitsRoomRules(model, lessons) {
    if (!Array.isArray(lessons) || validate(model, lessons)) return false;
    const requirements = new Map(model.requirements.map(req => [req.id, req]));
    return lessons.every(lesson => fitsAcademic(model, requirements.get(lesson.requirementId), lesson.slot));
  }

  function fitsAcademic(model, req, slot) {
    if (!model.integration) return true;
    const grade = gradeOf(model.classes.find(cls => cls.id === req.classId));
    const template = model.integration.grades?.[grade];
    if (!template) return false;
    const day = Math.floor(slot / PERIODS), period = slot % PERIODS;
    if (period >= template.hours[day]) return false;
    const week = model.integration.classes?.[req.classId]?.week || template.week;
    const cell = week?.[day]?.[period];
    if (!cell?.subjectId) return true;
    const subject = model.subjects.find(item => item.id === req.subjectId);
    const mappedId = subject?.academicByGrade?.[grade] ?? subject?.academicSubjectId ?? subject?.assignmentSubjectId ?? subject?.id;
    return cell.subjectId === mappedId && (!cell.teacherId || cell.teacherId === req.teacherId);
  }

  function fitsDistribution(model, lessons) {
    const byRequirement = new Map();
    for (const lesson of lessons) {
      if (!byRequirement.has(lesson.requirementId)) byRequirement.set(lesson.requirementId,[]);
      byRequirement.get(lesson.requirementId).push(lesson.slot);
    }
    const taughtDays = new Set();
    for (const req of model.requirements) {
      const slots = (byRequirement.get(req.id) || []).sort((a,b)=>a-b);
      const width = req.consecutive ? 2 : 1;
      for (let i=0; i<slots.length; i+=width) {
        const first = slots[i], day = Math.floor(first / PERIODS);
        if (width === 2 && (slots[i+1] !== first+1 || Math.floor(slots[i+1]/PERIODS) !== day)) return false;
        const key = JSON.stringify([req.classId,req.subjectId,day]);
        if (model.spreadDays && taughtDays.has(key)) return false;
        taughtDays.add(key);
      }
    }
    return true;
  }

  function resource(item, blocked, capacity = 1) {
    const busy = new Float64Array(SLOT_COUNT);
    for (const slot of blocked || []) busy[slot] = 1;
    return {
      id: item.id, name: item.name, busy, capacity, hours: 0, available: new Set(),
      daily: new Uint8Array(DAYS.length), byPeriod: new Uint8Array(PERIODS)
    };
  }

  function prepare(model, calendar) {
    const slots = [];
    for (let day = 0; day < DAYS.length; day++) {
      for (let period = 0; period < model.periods; period++) slots.push(day * PERIODS + period);
    }
    const classes = new Map(model.classes.map(cls => [cls.id, resource(cls, calendar.classBusy.get(cls.id))]));
    const grades = new Map(model.classes.map(cls => [cls.id, gradeOf(cls)]));
    const teachers = new Map(model.teachers.map(t => [t.id, resource(t, t.blocked)]));
    const rooms = new Map();
    const visitPeaks = visitCalendar.peakVisitRoomUse(model.visits || []);
    for (const room of model.rooms || []) {
      const item = resource(room, [], visitCalendar.roomCapacity(room));
      item.busy.set(calendar.roomBusy.get(room.id));
      for (const [slot, count] of visitPeaks.get(room.id) || []) {
        item.busy[slot] += count;
        item.hasVisit = true;
      }
      rooms.set(room.id, item);
    }
    for (const visit of model.visits || []) {
      for (const item of [teachers.get(visit.teacherId), classes.get(visit.classId)]) {
        item.busy[visit.slot] = 1;
        item.hasVisit = true;
      }
    }
    const subjects = new Map(model.subjects.map(s => [s.id, s.name]));
    const pairs = new Map();
    const groups = [];
    const mandatory = [];
    for (const req of model.requirements) {
      const cls = classes.get(req.classId);
      const teacher = teachers.get(req.teacherId);
      const room = rooms.get(req.roomId);
      const participants = room ? [cls, teacher, room] : [cls, teacher];
      const label = cls.name + ' ' + subjects.get(req.subjectId);
      const key = pairKey(req.classId, req.subjectId);
      if (!pairs.has(key)) {
        const rules = rulesForPair(model.timeRules || [], grades.get(req.classId), req.subjectId);
        pairs.set(key, { ...rules, label, hours: 0, meetings: 0, days: 0, remaining: 0, groups: [], daily: new Uint8Array(DAYS.length) });
      }
      const pair = pairs.get(key);
      const candidates = slots.filter(s => pair.only.every(allowed => allowed.has(s)) && fitsAcademic(model, req, s));
      const allowed = candidates.filter(s => participants.every(item => item.busy[s] < item.capacity));
      const width = req.consecutive ? 2 : 1;
      const available = req.consecutive ? allowed.filter(s => s % PERIODS + 1 < model.periods && allowed.includes(s+1)) : allowed;
      const days = available.reduce((mask, s) => mask | (1 << (s >> 3)), 0);
      const capacity = width * (model.spreadDays ? dayCounts[days] : available.length);
      if (req.hours > capacity) {
        const conflict = {teacherId:req.teacherId, classId:req.classId, roomId:req.roomId, availableSlots:allowed,
          ruleId:(model.timeRules || []).find(rule => rule.mode === 'only' && rule.grade === grades.get(req.classId) && rule.subjectId === req.subjectId)?.id};
        // If every candidate is needed, report the already occupied period and resource.
        const occupied = req.hours >= candidates.length && candidates.find(slot => !allowed.includes(slot));
        if (typeof occupied === 'number') {
          const message = validate(model, [{requirementId:req.id, slot:occupied}]);
          if (message) return {conflict:{...conflict, slot:occupied}, message};
        }
        if (req.consecutive) return {conflict, message:label+' 수업을 주 '+req.hours+'차시, 2차시씩 연속으로 배정할 수 없습니다. 같은 날 연이어 가능한 두 교시를 확인하세요.'};
        if (model.integration) return { conflict, message: label + ' 수업은 주 ' + req.hours + '차시가 필요하지만 배정할 수 있는 시간은 최대 ' + capacity +
          '차시입니다. 학년별 요일 시수, 다른 교과가 이미 배정된 교시, 교사·특별실의 가능 시간을 확인하세요.' };
        const hasVisit = participants.some(item => item.hasVisit);
        if (room || calendar.bookedClasses.has(req.classId) || hasVisit) {
          const factors = [teacher.name + ' 선생님·학급 가능 시간'];
          if (room) factors.push('특별실 ' + room.name + '의 사용 가능 시간');
          if (calendar.bookedClasses.has(req.classId)) factors.push('학급의 특별실 고정 사용');
          if (hasVisit) factors.push('기간 수업');
          if (pair.only.length) factors.push('학년·과목별 지정 시간');
          if (model.spreadDays) factors.push('요일 분산');
          return { conflict, message: label + ' 수업은 주 ' + req.hours + '차시가 필요합니다. 적용 조건(' + factors.join(', ') +
            ')에 따라 최대 ' + capacity + '차시까지 배정할 수 있습니다.' };
        }
        if (pair.only.length) {
          return { conflict, message: label + ' 수업은 주 ' + req.hours + '차시가 필요합니다. 학년·과목별 지정 시간과 ' +
            teacher.name + ' 선생님·학급의 가능 시간' + (model.spreadDays ? ', 요일 분산 조건' : '') +
            '을 함께 적용하면 최대 ' + capacity + '차시까지 배정할 수 있습니다.' };
        }
        return { conflict, message: label + ' 수업은 주 ' + req.hours + '차시가 필요하지만 ' +
          teacher.name + ' 선생님과 함께 배정할 수 있는 시간은 최대 ' + capacity + '차시입니다.' };
      }
      for (const item of participants) {
        item.hours += req.hours;
        for (const slot of allowed) item.available.add(slot);
      }
      pair.hours += req.hours;
      pair.meetings += req.hours / width;
      pair.remaining += req.hours;
      pair.days |= days;
      const group = { req, cls, teacher, participants, pair, available, width, remaining: req.hours, excluded: new Uint8Array(SLOT_COUNT) };
      groups.push(group);
      pair.groups.push(group);
      if (allowed.length === req.hours) {
        for (const slot of allowed) mandatory.push({requirementId:req.id, slot});
      }
    }
    if (mandatory.length > 1) {
      const message = validate(model, mandatory);
      if (message) return {message};
    }
    for (const room of rooms.values()) {
      const available = [...room.available].reduce((total, slot) => total + (room.capacity - room.busy[slot]), 0);
      if (room.hours > available) {
        return { conflict:{roomId:room.id,availableSlots:[...room.available]}, message: '특별실 ' + room.name + '에 주 ' + room.hours + '차시가 겹쳐 가능한 ' +
          available + '차시를 초과합니다. 특별실 지정이나 사용 가능 시간을 조정해 주세요.' };
      }
    }
    for (const person of [...classes.values(), ...teachers.values()]) {
      const availableSlots = [...person.available].sort((a,b) => a-b);
      if (person.hours > availableSlots.length) {
        const kind = teachers.get(person.id) === person ? 'teacherId' : 'classId';
        const times = availableSlots.length <= 5 ? '(' + availableSlots.map(slotLabel).join(', ') + ')' : '';
        return { conflict:{[kind]:person.id,availableSlots}, message: person.name + '의 주당 수업 ' + person.hours +
          '차시를 배정할 수 있는 교시는 ' + availableSlots.length + '개' + times + '여서 수업 시간이 겹칩니다. 시수 또는 배정 시간을 조정해 주세요.' };
      }
    }
    if (model.spreadDays) {
      for (const pair of pairs.values()) {
        const count = dayCounts[pair.days];
        if (pair.meetings > count) {
          return { conflict:{classId:pair.groups[0].req.classId}, message: pair.label + ' 수업 ' + pair.meetings + '회를 ' + count +
            '일에 하루 한 번씩 배정할 수 없습니다. 시수 또는 요일 분산 조건을 조정해 주세요.' };
        }
      }
    }
    const constrained = [...pairs.values()].filter(pair => pair.minima.length);
    for (const pair of constrained) {
      const missing = unreachableMinimum(pair, model.spreadDays);
      if (missing) {
        return { conflict:{classId:pair.groups[0].req.classId,ruleId:missing.id}, message: pair.label + ' 수업을 선택한 시간대에 최소 ' + missing.hours +
          '시간 배정할 수 없습니다. 시간대, 최소 시수 또는 수업 가능 시간을 조정해 주세요.' };
      }
    }
    return { groups, constrained };
  }

  function isFree(group, slot, spreadDays) {
    return !group.excluded[slot] && group.participants.every(item => item.busy[slot] < item.capacity &&
      (group.width === 1 || item.busy[slot+1] < item.capacity)) &&
      !(spreadDays && group.pair.daily[slot >> 3]);
  }

  function unreachableMinimum(pair, spreadDays) {
    for (const minimum of pair.minima) {
      const need = minimum.hours - minimum.count;
      if (need <= 0) continue;
      if (need > pair.remaining) return minimum;
      // A pair can cover two quota cells on one day. The search below checks both cells together.
      if (pair.groups.some(group => group.width === 2)) continue;
      const choices = new Set();
      let possible = 0;
      for (const group of pair.groups) {
        if (group.remaining === 0) continue;
        const forGroup = new Set();
        for (const slot of group.available) {
          if (!minimum.slots.has(slot) || !isFree(group, slot, spreadDays)) continue;
          const choice = spreadDays ? slot >> 3 : slot;
          choices.add(choice);
          forGroup.add(choice);
        }
        possible += Math.min(forGroup.size, group.remaining);
      }
      if (Math.min(possible, choices.size) < need) return minimum;
    }
    return null;
  }

  function nextGroup(groups, spreadDays) {
    let selected;
    let bestSlack = Infinity;
    let fewestSlots = Infinity;
    const offset = Math.floor(Math.random() * groups.length);
    for (let i = 0; i < groups.length; i++) {
      const group = groups[(i + offset) % groups.length];
      if (group.remaining === 0) continue;
      let count = 0;
      let days = 0;
      for (const slot of group.available) {
        const day = slot >> 3;
        if (!isFree(group, slot, spreadDays)) continue;
        count++;
        days |= 1 << day;
      }
      const slack = (spreadDays ? dayCounts[days] : count) - group.remaining / group.width;
      if (slack < 0) return null;
      if (slack < bestSlack || (slack === bestSlack && count < fewestSlots)) {
        selected = group;
        bestSlack = slack;
        fewestSlots = count;
      }
    }
    return selected;
  }

  function scoreOption(group, slot, occupancy) {
    const { cls, teacher, pair } = group;
    const day = slot >> 3;
    const period = slot % PERIODS;
    const quotasMet = pair.minima.reduce((count, quota) =>
      count + Number(quota.count < quota.hours && quota.slots.has(slot)), 0);
    return 2 * (cls.daily[day] + teacher.daily[day]) + 3 * pair.daily[day] +
      cls.byPeriod[period] + teacher.byPeriod[period] + occupancy[slot] + 3 * Math.random() - 20 * quotasMet;
  }

  function nextOptions(groups, constrained, spreadDays, occupancy) {
    const next = nextGroup(groups, spreadDays);
    if (!next) return [];
    // An unmet minimum must receive another lesson from at least one eligible teacher.
    // Branch on that choice directly, so a one-slot window gets reserved early.
    let best = null;
    for (const pair of constrained) {
      if (unreachableMinimum(pair, spreadDays)) return [];
      for (const quota of pair.minima) {
        if (quota.count >= quota.hours) continue;
        const options = [];
        for (const group of pair.groups) {
          if (!group.remaining) continue;
          for (const slot of group.available) {
            if ((quota.slots.has(slot) || (group.width === 2 && quota.slots.has(slot+1))) &&
                isFree(group, slot, spreadDays)) options.push({ group, slot });
          }
        }
        if (!best || options.length < best.length) best = options;
      }
    }
    const options = best || next.available.filter(slot => isFree(next, slot, spreadDays))
      .map(slot => ({ group: next, slot }));
    for (const option of options) option.score = scoreOption(option.group, option.slot, occupancy);
    return options.sort((a, b) => a.score - b.score);
  }

  function place(group, slot, change, occupancy) {
    const day = slot >> 3;
    const period = slot % PERIODS;
    for (const participant of group.participants) {
      participant.busy[slot] += change;
      participant.daily[day] += change;
      participant.byPeriod[period] += change;
    }
    group.pair.daily[day] += change;
    group.pair.remaining -= change;
    for (const quota of group.pair.minima) {
      if (quota.slots.has(slot)) quota.count += change;
    }
    occupancy[slot] += change;
    group.remaining -= change;
  }

  function search(groups, constrained, spreadDays, deadline) {
    const occupancy = new Uint32Array(SLOT_COUNT);
    const total = groups.reduce((sum, group) => sum + group.remaining / group.width, 0);
    const stack = [];
    let choose = true;
    let steps = 0;
    while (true) {
      if ((++steps % 16 === 0) && Date.now() >= deadline) return { timedOut: true };
      if (choose) {
        if (stack.length === total) {
          if (constrained.every(pair => pair.minima.every(quota => quota.count >= quota.hours))) {
            return { lessons: stack.flatMap(({ active: { group: { req, width }, slot } }) => Array.from({length:width}, (_, offset) => ({
              requirementId: req.id, classId: req.classId, teacherId: req.teacherId,
              subjectId: req.subjectId, slot:slot + offset
            }))).sort((a, b) => a.slot - b.slot) };
          }
        } else {
          const options = nextOptions(groups, constrained, spreadDays, occupancy);
          if (options.length) stack.push({ options, index: 0, active: null });
        }
        choose = false;
      }
      if (stack.length === 0) return {};
      const frame = stack[stack.length - 1];
      if (frame.active) {
        const { group, slot } = frame.active;
        place(group, slot, -1, occupancy);
        if (group.width === 2) place(group, slot+1, -1, occupancy);
        // Identical weekly lessons are interchangeable. Skip permutations of a failed placement.
        group.excluded[slot] = 1;
        frame.active = null;
      }
      if (frame.index === frame.options.length) {
        for (const { group, slot } of frame.options) group.excluded[slot] = 0;
        stack.pop();
        continue;
      }
      frame.active = frame.options[frame.index++];
      place(frame.active.group, frame.active.slot, 1, occupancy);
      if (frame.active.group.width === 2) place(frame.active.group, frame.active.slot+1, 1, occupancy);
      choose = true;
    }
  }

  function generate(model) {
    const issue = validateFields(model);
    if (issue) return { ok: false, message: issue };
    const calendar = roomCalendar(model);
    if (calendar.message) return { ok: false, ...calendar };
    const visitIssue = validateVisits(model);
    if (visitIssue) return { ok: false, message: visitIssue, conflict: {visits:true} };
    if (model.requirements.length === 0) {
      if (model.rooms?.length || model.visits?.length) return { ok: true, lessons: [] };
      return { ok: false, message: '배정할 수업을 한 개 이상 추가해 주세요.' };
    }
    const deadline = Date.now() + 1400;
    for (let attempt = 0; attempt < 3; attempt++) {
      const { groups, constrained, message, conflict } = prepare(model, calendar);
      if (message) return { ok: false, message, conflict };
      const slice = Math.max(20, Math.floor((deadline - Date.now()) / (3 - attempt)));
      const result = search(groups, constrained, model.spreadDays, Date.now() + slice);
      if (result.lessons) return { ok: true, lessons: result.lessons };
      if (!result.timedOut) {
        return { ok: false, message: '모든 수업을 함께 배정할 수 없습니다. 교사·학급의 수업 불가 시간, 특별실 지정, 과목별 시수 또는 시간 조건을 조정해 주세요.' };
      }
    }
    return { ok: false, message: '제한 시간 안에 시간표를 찾지 못했습니다. 다시 생성하거나 수업 조건을 조정해 주세요.' };
  }

  globalThis.TimetableEngine = Object.freeze({ defaultModel, generate, validate, gradeOf, classesToAdd, fitsTimeRules, fitsRoomRules, fitsDistribution, DAYS, PERIODS });
})();
