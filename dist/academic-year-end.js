(() => {
  'use strict';
  const E = globalThis.AcademicEngine || require('./academic-engine.js');
  const periods = globalThis.AcademicPeriods || require('./academic-periods.js');
  const younger = [1, 2, 3, 4, 5];
  const roles = new Set(['closing', 'graduation', 'winter', 'reopening', 'earlyBreak', 'finalBreak']);
  const managed = event => roles.has(event.yearEndRole);
  const configured = plan => plan.events.some(managed);

  function read(plan) {
    const byRole = Object.fromEntries(plan.events.filter(managed).map(event => [event.yearEndRole, event]));
    const priorWinter = byRole.finalBreak?.yearEndOriginal || byRole.closing?.yearEndOriginal;
    return {
      mode: byRole.reopening || byRole.winter ? 'return' : 'finish',
      closing: byRole.closing?.start || '', graduation: byRole.graduation?.start || '',
      winterStart: byRole.winter?.start || '', reopening: byRole.reopening?.start || '',
      winterEventId: byRole.winter?.id || priorWinter?.id || ''
    };
  }

  function dateError(plan, fields) {
    const until = E.bounds(plan.year).end;
    const dates = [['closing', '종업일'], ['graduation', '졸업일']];
    if (fields.mode === 'return') dates.push(['winterStart', '겨울방학 시작일'], ['reopening', '개학일']);
    for (const [key, name] of dates) {
      if (!E.isDate(fields[key]) || fields[key] < plan.secondTerm || fields[key] > until) {
        return name + '을 2학기 안의 날짜로 지정하세요.';
      }
    }
    if (fields.mode === 'return') {
      if (fields.winterStart <= plan.secondTerm) return '겨울방학은 2학기 수업이 시작된 뒤에 지정하세요.';
      if (fields.reopening <= fields.winterStart) return '개학일은 겨울방학 시작일 다음 날부터 선택하세요.';
      if (fields.closing < fields.reopening || fields.graduation < fields.reopening) return '졸업일과 종업일은 개학일 당일이나 그 이후로 지정하세요.';
    }
    return null;
  }

  function gradeScope(graduating) {
    return graduating ? { scope:'grade', target:6 } : { scope:'grades', target:[...younger] };
  }

  // Lower grades and graduates can finish on different days. Only the gap between
  // those two dates needs a grade-specific closure.
  function closures(fields, end) {
    const result = [];
    const finalTitle = fields.mode === 'finish' ? '겨울방학' : '학년말방학';
    if (fields.mode === 'return') {
      result.push({role:'winter', category:'winterBreak', title:'겨울방학', start:fields.winterStart,
        end:periods.offset(fields.reopening, -1), scope:'school'});
    }
    const [first, last] = [fields.closing, fields.graduation].sort();
    if (first < last) {
      result.push({role:'earlyBreak', category:'yearEndBreak', title:finalTitle,
        start:periods.offset(first, 1), end:last, ...gradeScope(first === fields.graduation)});
    }
    if (last < end) {
      result.push({role:'finalBreak', category:'yearEndBreak', title:finalTitle,
        start:periods.offset(last, 1), end, scope:'school'});
    }
    return result;
  }

  function validate(plan) {
    if (plan.yearRanges) {
      const ranges = globalThis.AcademicYearRanges || require('./academic-year-ranges.js');
      return ranges.validate(plan);
    }
    if (!configured(plan)) return null;
    const fields = read(plan);
    const dates = dateError(plan, fields);
    if (dates) return dates;
    if (fields.mode === 'finish') {
      const lastCeremony = fields.closing > fields.graduation ? fields.closing : fields.graduation;
      const earlierWinter = periods.breaks(plan, 'winterBreak').find(event => event.start <= lastCeremony);
      if (earlierWinter) return '‘'+earlierWinter.title+'’이 종업·졸업 전에 시작합니다. 이 방학을 연결해 종업·졸업 뒤로 옮기거나 ‘개학 후 종업·졸업’을 선택하세요.';
    }
    const grades = E.gradeRows(plan);
    for (const grade of grades) {
      const anchors = grade.grade === 6 ? [[fields.graduation, '졸업일']] : [[fields.closing, '종업일']];
      if (fields.mode === 'return') anchors.unshift([fields.reopening, '개학일']);
      for (const [date, label] of anchors) {
        const day = E.resolveDay(plan, grade.id, date);
        if (!day.open) {
          const reason = day.events.filter(event => event.type === 'closed').map(event => event.title).join(' · ') || '주말';
          return date + ' · ' + grade.name + ' ' + label + '은 ' + reason + '에 해당합니다. 수업일로 지정하거나 날짜를 옮겨 주세요.';
        }
      }
    }
    const teaching = plan.events.filter(event => !managed(event) && event.type !== 'closed' && event.type !== 'note');
    for (const window of closures(fields, E.bounds(plan.year).end)) {
      const record = plan.events.find(event => event.yearEndRole === window.role);
      if (!record || record.type !== 'closed' || record.start !== window.start || record.end !== window.end ||
          grades.some(grade => E.appliesTo(record, grade) !== E.appliesTo(window, grade))) {
        return window.title + ' 기간을 학년말 설정에서 졸업·종업일 및 개학일과 함께 조정하세요.';
      }
      for (const event of teaching) {
        if (event.start > window.end || (event.end || event.start) < window.start) continue;
        const grade = grades.find(row => E.appliesTo(window, row) && E.appliesTo(event, row));
        if (!grade) continue;
        const date = event.start > window.start ? event.start : window.start;
        return date + ' · ' + grade.name + ' ' + window.title + '에 ‘' + event.title + '’ 수업 일정이 있습니다. 해당 일정이나 학년말 날짜를 조정하세요.';
      }
    }
    return null;
  }

  function propose(plan, fields = {}) {
    if (plan.yearRanges) return {error:'개학일과 종업·졸업일은 연간 기간 설정에서 변경하세요.'};
    const oldRecords = new Map(plan.events.filter(managed).map(event => [event.yearEndRole, event]));
    const events = plan.events.filter(event => !managed(event));
    const original = oldRecords.get('winter')?.yearEndOriginal || oldRecords.get('finalBreak')?.yearEndOriginal ||
      oldRecords.get('closing')?.yearEndOriginal;
    if (original) events.push(original);
    if (fields.mode === 'none') {
      if (!configured(plan)) return { plan };
      const cleared = { ...plan, events };
      // Restoring a previously adopted closure can conflict with changes made in the meantime.
      if (original) {
        const error = E.validateEvent(cleared, original);
        if (error) return { error:'기존 겨울방학을 복원할 수 없습니다. ' + error };
      }
      return { plan:cleared };
    }
    if (fields.mode !== 'finish' && fields.mode !== 'return') return { error:'학년말 운영 방식을 선택하세요.' };
    const error = dateError(plan, fields);
    if (error) return { error };
    const existingWinter = periods.breaks({ ...plan, events }, 'winterBreak');
    const id = fields.winterEventId;
    const adopted = id ? existingWinter.find(event => event.id === id) : null;
    if (id && !adopted && oldRecords.get('winter')?.id !== id) {
      return { error:'연결할 전교 겨울방학을 다시 선택하세요.' };
    }
    const retained = events.filter(event => event !== adopted);
    const used = new Set(retained.map(event => event.id));
    const winterRole = fields.mode === 'finish' ? 'finalBreak' : 'winter';
    function add(role, defaults) {
      const oldId = oldRecords.get(role)?.id;
      const baseId = 'year-end-' + plan.year + '-' + role;
      let id = role === winterRole && adopted ? adopted.id : oldId || baseId;
      for (let n = 2; used.has(id); n++) id = baseId + '-' + n;
      used.add(id);
      retained.push({ ...defaults, id, yearEndRole:role });
    }
    const termEnd = E.bounds(plan.year).end;
    const vacation = closures(fields, termEnd);
    function ceremony(role, title, date, category, scope) {
      const event = {type:'note', title, category, start:date, end:date, ...scope};
      // If the ceremony falls on the final calendar day, there is no vacation record to hold the original.
      if (role === 'closing' && adopted && !vacation.some(record => record.role === winterRole)) event.yearEndOriginal = adopted;
      add(role, event);
    }
    ceremony('closing', '종업식', fields.closing, 'closingCeremony', gradeScope(false));
    ceremony('graduation', '졸업식', fields.graduation, 'graduation', gradeScope(true));
    if (fields.mode === 'return') ceremony('reopening', '겨울방학 후 개학', fields.reopening, 'reopening', {scope:'school'});
    for (const {role, ...interval} of vacation) {
      if (role === 'winter') {
        const overlap = existingWinter.find(event => event !== adopted &&
          event.start <= interval.end && (event.end || event.start) >= interval.start);
        if (overlap) return { error:'‘' + overlap.title + '’ 기간과 겹칩니다. 기존 겨울방학을 선택해 연결하거나 날짜를 조정하세요.' };
      }
      const previous = role === winterRole && adopted ? { ...adopted, yearEndOriginal:adopted } : {};
      add(role, { ...previous, ...interval, title:previous.title || interval.title, type:'closed' });
    }
    const candidate = { ...plan, events:retained };
    if (original && adopted !== original) {
      const error = E.validateEvent(candidate, original);
      if (error) return { error:'기존 겨울방학을 복원할 수 없습니다. ' + error };
    }
    const issue = validate(candidate);
    return issue ? { error:issue } : { plan:candidate };
  }

  const api = { configured, read, propose, validate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  globalThis.AcademicYearEnd = api;
})();
