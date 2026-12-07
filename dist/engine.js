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

  function validGrade(grade) {
    return Number.isInteger(grade) && grade >= 1 && grade <= 6;
  }

  function gradeOf(cls) {
    if (!cls) return null;
    if (cls.grade != null) return validGrade(cls.grade) ? cls.grade : null;
    const match = /^\s*([1-6])\s*(?:학년|[-–—]\s*\d+)/.exec(cls.name || '');
    return match ? Number(match[1]) : null;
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
      else minima.push({ slots, hours: rule.hours, count: 0 });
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
    const grades = new Map(model.classes.map(cls => [cls.id, gradeOf(cls)]));
    const teachers = new Map(model.teachers.map(t => [t.id, resource(t, t.blocked)]));
    const subjects = new Map(model.subjects.map(s => [s.id, s.name]));
    const pairs = new Map();
    const groups = [];
    for (const req of model.requirements) {
      const cls = classes.get(req.classId);
      const teacher = teachers.get(req.teacherId);
      const label = cls.name + ' ' + subjects.get(req.subjectId);
      const key = pairKey(req.classId, req.subjectId);
      if (!pairs.has(key)) {
        const rules = rulesForPair(model.timeRules || [], grades.get(req.classId), req.subjectId);
        pairs.set(key, { ...rules, label, hours: 0, days: 0, remaining: 0, groups: [], daily: new Uint8Array(DAYS.length) });
      }
      const pair = pairs.get(key);
      const available = slots.filter(s => !cls.busy[s] && !teacher.busy[s] && pair.only.every(allowed => allowed.has(s)));
      const days = available.reduce((mask, s) => mask | (1 << (s >> 3)), 0);
      const capacity = model.spreadDays ? dayCounts[days] : available.length;
      if (req.hours > capacity) {
        if (pair.only.length) {
          return { message: label + ' 수업은 주 ' + req.hours + '시간이 필요합니다. 학년·과목별 지정 시간과 ' +
            teacher.name + ' 선생님·학급의 가능 시간' + (model.spreadDays ? ', 요일 분산 조건' : '') +
            '을 함께 적용하면 최대 ' + capacity + '시간까지 배정할 수 있습니다.' };
        }
        return { message: label + ' 수업은 주 ' + req.hours + '시간이 필요하지만 ' +
          teacher.name + ' 선생님과 함께 배정할 수 있는 시간은 최대 ' + capacity + '시간입니다.' };
      }
      cls.hours += req.hours;
      teacher.hours += req.hours;
      pair.hours += req.hours;
      pair.remaining += req.hours;
      pair.days |= days;
      const group = { req, cls, teacher, pair, available, remaining: req.hours, excluded: new Uint8Array(SLOT_COUNT) };
      groups.push(group);
      pair.groups.push(group);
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
    const constrained = [...pairs.values()].filter(pair => pair.minima.length);
    for (const pair of constrained) {
      const missing = unreachableMinimum(pair, model.spreadDays);
      if (missing) {
        return { message: pair.label + ' 수업을 선택한 시간대에 최소 ' + missing.hours +
          '시간 배정할 수 없습니다. 시간대, 최소 시수 또는 수업 가능 시간을 조정해 주세요.' };
      }
    }
    return { groups, constrained };
  }

  function isFree(group, slot, spreadDays) {
    return !group.cls.busy[slot] && !group.teacher.busy[slot] && !group.excluded[slot] &&
      !(spreadDays && group.pair.daily[slot >> 3]);
  }

  function unreachableMinimum(pair, spreadDays) {
    for (const minimum of pair.minima) {
      const need = minimum.hours - minimum.count;
      if (need <= 0) continue;
      if (need > pair.remaining) return minimum;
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
            if (quota.slots.has(slot) && isFree(group, slot, spreadDays)) options.push({ group, slot });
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
    for (const participant of [group.cls, group.teacher]) {
      participant.busy[slot] = change > 0 ? 1 : 0;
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
    const total = groups.reduce((sum, group) => sum + group.remaining, 0);
    const stack = [];
    let choose = true;
    let steps = 0;
    while (true) {
      if ((++steps % 16 === 0) && Date.now() >= deadline) return { timedOut: true };
      if (choose) {
        if (stack.length === total) {
          if (constrained.every(pair => pair.minima.every(quota => quota.count >= quota.hours))) {
            return { lessons: stack.map(({ active: { group: { req }, slot } }) => ({
              requirementId: req.id, classId: req.classId, teacherId: req.teacherId,
              subjectId: req.subjectId, slot
            })).sort((a, b) => a.slot - b.slot) };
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
      choose = true;
    }
  }

  function generate(model) {
    const issue = validate(model);
    if (issue) return { ok: false, message: issue };
    if (model.requirements.length === 0) return { ok: false, message: '배정할 수업을 한 개 이상 추가해 주세요.' };
    const deadline = Date.now() + 1400;
    for (let attempt = 0; attempt < 3; attempt++) {
      const { groups, constrained, message } = prepare(model);
      if (message) return { ok: false, message };
      const slice = Math.max(20, Math.floor((deadline - Date.now()) / (3 - attempt)));
      const result = search(groups, constrained, model.spreadDays, Date.now() + slice);
      if (result.lessons) return { ok: true, lessons: result.lessons };
      if (!result.timedOut) {
        return { ok: false, message: '모든 수업을 함께 배정할 수 없습니다. 교사·학급의 수업 불가 시간, 과목별 시수 또는 시간 조건을 조정해 주세요.' };
      }
    }
    return { ok: false, message: '제한 시간 안에 시간표를 찾지 못했습니다. 다시 생성하거나 수업 조건을 조정해 주세요.' };
  }

  globalThis.TimetableEngine = Object.freeze({ defaultModel, generate, validate, gradeOf, fitsTimeRules, DAYS, PERIODS });
})();
