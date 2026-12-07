(() => {
  'use strict';

  const DAYS = Object.freeze(['월', '화', '수', '목', '금']);
  const PERIODS = 8;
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
    const requirements = classes.flatMap((cls, classIndex) => subjects.map((subject, index) => ({
      id: cls.id + '-' + subject.id,
      classId: cls.id, teacherId: teachers[(index + (classIndex < 2 ? 0 : 2)) % teachers.length].id,
      subjectId: subject.id, hours: 2
    })));
    return { classes, teachers, subjects, requirements, periods: 6, classBlocked: {}, spreadDays: true };
  }

  function validSlots(slots) {
    return Array.isArray(slots) && slots.every(slot =>
      Number.isInteger(slot) && slot >= 0 && slot < SLOT_COUNT);
  }

  function validate(model) {
    if (!model || !Number.isInteger(model.periods) || model.periods < 1 || model.periods > PERIODS) {
      return '하루 교시 수를 1부터 8까지의 정수로 설정해 주세요.';
    }
    if (typeof model.spreadDays !== 'boolean') return '과목별 요일 분산 조건을 확인해 주세요.';
    const ids = {};
    const labels = { classes: '학급', teachers: '교사', subjects: '과목', requirements: '수업' };
    for (const [key, label] of Object.entries(labels)) {
      if (!Array.isArray(model[key])) return label + ' 목록을 확인해 주세요.';
      const seen = new Set();
      for (const item of model[key]) {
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
      if (teacher.blocked !== undefined && !validSlots(teacher.blocked)) {
        return teacher.name + ' 선생님의 수업 불가 시간을 확인해 주세요.';
      }
    }
    if (model.classBlocked !== undefined &&
        (!model.classBlocked || typeof model.classBlocked !== 'object' || Array.isArray(model.classBlocked))) {
      return '학급별 수업 불가 시간을 확인해 주세요.';
    }
    for (const [id, slots] of Object.entries(model.classBlocked || {})) {
      if (!ids.classes.has(id) || !validSlots(slots)) return '학급별 수업 불가 시간을 확인해 주세요.';
    }
    for (const req of model.requirements) {
      if (!ids.classes.has(req.classId) || !ids.teachers.has(req.teacherId) || !ids.subjects.has(req.subjectId)) {
        return '각 수업에 등록된 학급, 교사, 과목을 선택해 주세요.';
      }
      if (!Number.isSafeInteger(req.hours) || req.hours < 1) return '주당 수업 시수는 1 이상의 정수여야 합니다.';
    }
    return null;
  }

  function resource(item, blocked) {
    const busy = new Uint8Array(SLOT_COUNT);
    for (const slot of blocked || []) busy[slot] = 1;
    return {
      name: item.name, busy, hours: 0,
      daily: new Uint8Array(DAYS.length), byPeriod: new Uint8Array(PERIODS)
    };
  }

  function prepare(model) {
    const slots = [];
    for (let day = 0; day < DAYS.length; day++) {
      for (let period = 0; period < model.periods; period++) slots.push(day * PERIODS + period);
    }
    const classBlocks = new Map(Object.entries(model.classBlocked || {}));
    const classes = new Map(model.classes.map(cls => [cls.id, resource(cls, classBlocks.get(cls.id))]));
    const teachers = new Map(model.teachers.map(t => [t.id, resource(t, t.blocked)]));
    const subjects = new Map(model.subjects.map(s => [s.id, s.name]));
    const pairs = new Map();
    const groups = [];
    for (const req of model.requirements) {
      const cls = classes.get(req.classId);
      const teacher = teachers.get(req.teacherId);
      const label = cls.name + ' ' + subjects.get(req.subjectId);
      const key = JSON.stringify([req.classId, req.subjectId]);
      if (!pairs.has(key)) pairs.set(key, { label, hours: 0, days: 0, daily: new Uint8Array(DAYS.length) });
      const pair = pairs.get(key);
      const available = slots.filter(s => !cls.busy[s] && !teacher.busy[s]);
      const days = available.reduce((mask, s) => mask | (1 << (s >> 3)), 0);
      const capacity = model.spreadDays ? dayCounts[days] : available.length;
      if (req.hours > capacity) {
        return { message: label + ' 수업은 주 ' + req.hours + '시간이 필요하지만 ' +
          teacher.name + ' 선생님과 함께 배정할 수 있는 시간은 최대 ' + capacity + '시간입니다.' };
      }
      cls.hours += req.hours;
      teacher.hours += req.hours;
      pair.hours += req.hours;
      pair.days |= days;
      groups.push({ req, cls, teacher, pair, available, remaining: req.hours, excluded: new Uint8Array(SLOT_COUNT) });
    }
    for (const person of [...classes.values(), ...teachers.values()]) {
      const count = slots.reduce((total, s) => total + (person.busy[s] ? 0 : 1), 0);
      if (person.hours > count) {
        return { message: person.name + '의 주당 수업은 ' + person.hours +
          '시간이고 가능한 시간은 ' + count + '시간입니다. 시수 또는 수업 불가 시간을 조정해 주세요.' };
      }
    }
    if (model.spreadDays) {
      for (const pair of pairs.values()) {
        const count = dayCounts[pair.days];
        if (pair.hours > count) {
          return { message: pair.label + ' 수업 ' + pair.hours + '시간을 ' + count +
            '일에 하루 한 번씩 배정할 수 없습니다. 시수 또는 요일 분산 조건을 조정해 주세요.' };
        }
      }
    }
    return { groups };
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
        if (group.cls.busy[slot] || group.teacher.busy[slot] || group.excluded[slot] ||
            (spreadDays && group.pair.daily[day])) continue;
        count++;
        days |= 1 << day;
      }
      const slack = (spreadDays ? dayCounts[days] : count) - group.remaining;
      if (slack < 0) return null;
      if (slack < bestSlack || (slack === bestSlack && count < fewestSlots)) {
        selected = group;
        bestSlack = slack;
        fewestSlots = count;
      }
    }
    return selected;
  }

  function orderedSlots(group, spreadDays, occupancy) {
    const { cls, teacher, pair } = group;
    const options = [];
    for (const slot of group.available) {
      const day = slot >> 3;
      const period = slot % PERIODS;
      if (cls.busy[slot] || teacher.busy[slot] || group.excluded[slot] || (spreadDays && pair.daily[day])) continue;
      const score = 2 * (cls.daily[day] + teacher.daily[day]) + 3 * pair.daily[day] +
        cls.byPeriod[period] + teacher.byPeriod[period] + occupancy[slot] + 3 * Math.random();
      options.push({ slot, score });
    }
    return options.sort((a, b) => a.score - b.score).map(opt => opt.slot);
  }

  function place(group, slot, change, occupancy) {
    const day = slot >> 3;
    const period = slot % PERIODS;
    for (const participant of [group.cls, group.teacher]) {
      participant.busy[slot] = change > 0 ? 1 : 0;
      participant.daily[day] += change;
      participant.byPeriod[period] += change;
    }
    group.pair.daily[day] += change;
    occupancy[slot] += change;
    group.remaining -= change;
  }

  function search(groups, spreadDays, deadline) {
    const occupancy = new Uint32Array(SLOT_COUNT);
    const total = groups.reduce((sum, group) => sum + group.remaining, 0);
    const stack = [];
    let choose = true;
    let steps = 0;
    while (true) {
      if ((++steps % 16 === 0) && Date.now() >= deadline) return { timedOut: true };
      if (choose) {
        const group = nextGroup(groups, spreadDays);
        if (group) stack.push({ group, options: orderedSlots(group, spreadDays, occupancy), index: 0, slot: null });
        choose = false;
      }
      if (stack.length === 0) return {};
      const frame = stack[stack.length - 1];
      const group = frame.group;
      if (frame.slot !== null) {
        place(group, frame.slot, -1, occupancy);
        // Identical weekly lessons are interchangeable. Skip permutations of a failed placement.
        group.excluded[frame.slot] = 1;
        frame.slot = null;
      }
      if (frame.index === frame.options.length) {
        for (const slot of frame.options) group.excluded[slot] = 0;
        stack.pop();
        continue;
      }
      frame.slot = frame.options[frame.index++];
      place(group, frame.slot, 1, occupancy);
      if (stack.length === total) {
        return { lessons: stack.map(({ group: { req }, slot }) => ({
          requirementId: req.id, classId: req.classId, teacherId: req.teacherId,
          subjectId: req.subjectId, slot
        })).sort((a, b) => a.slot - b.slot) };
      }
      choose = true;
    }
  }

  function generate(model) {
    const issue = validate(model);
    if (issue) return { ok: false, message: issue };
    if (model.requirements.length === 0) return { ok: false, message: '배정할 수업을 한 개 이상 추가해 주세요.' };
    const deadline = Date.now() + 1400;
    for (let attempt = 0; attempt < 3; attempt++) {
      const { groups, message } = prepare(model);
      if (message) return { ok: false, message };
      const slice = Math.max(20, Math.floor((deadline - Date.now()) / (3 - attempt)));
      const result = search(groups, model.spreadDays, Date.now() + slice);
      if (result.lessons) return { ok: true, lessons: result.lessons };
      if (!result.timedOut) {
        return { ok: false, message: '모든 수업을 함께 배정할 수 없습니다. 교사와 학급의 수업 불가 시간 또는 과목별 시수를 조정해 주세요.' };
      }
    }
    return { ok: false, message: '제한 시간 안에 시간표를 찾지 못했습니다. 다시 생성하거나 수업 조건을 조정해 주세요.' };
  }

  globalThis.TimetableEngine = Object.freeze({ defaultModel, generate, validate, DAYS, PERIODS });
})();
