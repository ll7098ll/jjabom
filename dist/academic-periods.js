(() => {
  'use strict';
  const E = globalThis.AcademicEngine || require('./academic-engine.js');
  const names = { summerBreak: '여름방학', winterBreak: '겨울방학' };

  function breakKind(event) {
    if (event.scope !== 'school' || event.type !== 'closed') return null;
    if (Object.hasOwn(names, event.category)) return event.category;
    if (event.category && event.category !== 'general') return null;
    return Object.keys(names).find(kind => names[kind] === event.title) || null;
  }

  function breaks(plan, kind) {
    if (!Object.hasOwn(names, kind)) return [];
    return plan.events.filter(event => breakKind(event) === kind)
      .sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
  }

  function offset(date, days) {
    const time = Date.parse(date + 'T00:00:00Z') + days * 86400000;
    return new Date(time).toISOString().slice(0, 10);
  }

  const lastDay = event => event.end || event.start;
  function lastBreak(events) {
    return events.reduce((last, event) => !last || lastDay(event) > lastDay(last) ? event : last, null);
  }

  function span(events) {
    return { start:events[0]?.start || '', end:events.length ? lastDay(lastBreak(events)) : '', count:events.length };
  }

  function flow(plan) {
    const ranges = plan.yearRanges;
    if (ranges) {
      return {
        term1:{start:ranges.term1Start || '', end:ranges.term1End || ''},
        summerBreak:{start:ranges.summerStart || '', end:ranges.summerEnd || '', count:breaks(plan, 'summerBreak').length},
        term2:{start:ranges.term2Start || '', end:ranges.term2End || ''},
        winterBreak:{start:ranges.winterStart || '', end:ranges.winterEnd || '', count:breaks(plan, 'winterBreak').length},
        yearEnd:{mode:ranges.mode, reopening:ranges.reopening || '', closing:ranges.closing || '', graduation:ranges.graduation || ''}
      };
    }
    const roles = Object.fromEntries(plan.events.filter(event => event.yearEndRole).map(event => [event.yearEndRole, event]));
    const mode = roles.reopening ? 'return' : roles.closing ? 'finish' : 'unset';
    const yearEnd = { mode, reopening:roles.reopening?.start || '',
      closing:roles.closing?.start || '', graduation:roles.graduation?.start || '' };
    const summerBreak = span(breaks(plan, 'summerBreak'));
    const winterBreak = mode === 'finish' ? span(roles.finalBreak ? [roles.finalBreak] : [])
      : span(breaks(plan, 'winterBreak'));
    const winterEve = winterBreak.start ? offset(winterBreak.start, -1) : '';
    return { term1:{start:E.bounds(plan.year).start, end:summerBreak.start ? offset(summerBreak.start, -1) : ''},
      summerBreak, term2:{start:plan.secondTerm, end:mode === 'finish' ? [yearEnd.closing, yearEnd.graduation].sort()[1] : winterEve},
      winterBreak, yearEnd };
  }

  function moveTerm(plan, kind, fields) {
    const year = E.bounds(plan.year);
    const date = kind === 'term1' ? fields.end : fields.start;
    if (!E.isDate(date) || date < year.start || date > year.end) {
      return { error:'해당 학년도 안에서 수업 기간을 선택하세요.' };
    }
    const summer = breaks(plan, 'summerBreak');
    if (kind === 'term1') {
      const start = offset(date, 1);
      const first = summer[0];
      const end = first ? lastDay(first) : offset(plan.secondTerm, -1);
      if (start > end || (summer[1] && start > summer[1].start) || start >= plan.secondTerm) {
        return { error:'1학기 마지막 날 뒤에 여름방학이 하루 이상 있도록 방학 기간이나 2학기 시작일을 조정하세요.' };
      }
      if (first?.start === start) return {plan};
      return editBreak(plan, 'summerBreak', { id:first?.id, start, end });
    }
    if (date === plan.secondTerm) return {plan};
    if (date <= year.start) return {error:'2학기 시작일은 1학기 시작일 이후로 선택하세요.'};
    const last = lastBreak(summer);
    if (!last) return checkSecondTerm({ ...plan, secondTerm:date });
    const end = offset(date, -1);
    if (end < last.start || summer.some(event => event !== last && lastDay(event) > end)) {
      return {error:'2학기는 마지막 여름방학이 끝난 뒤에 시작해야 합니다. 여름방학 기간을 확인하세요.'};
    }
    const result = editBreak(plan, 'summerBreak', {id:last.id, start:last.start, end});
    if (result.error) return result;
    return checkSecondTerm({ ...result.plan, secondTerm:date });
  }

  function checkSecondTerm(plan) {
    const winter = breaks(plan, 'winterBreak')[0];
    if (winter && plan.secondTerm >= winter.start) return {error:'2학기 시작일은 겨울방학 시작일보다 앞서야 합니다.'};
    const ceremony = plan.events.find(event => ['closing', 'graduation'].includes(event.yearEndRole) && event.start < plan.secondTerm);
    if (ceremony) return {error:'2학기 시작일은 종업일과 졸업일보다 늦을 수 없습니다.'};
    return {plan};
  }

  function newId(events, kind, start) {
    const base = kind + '-' + start;
    let id = base, suffix = 1;
    while (events.some(event => event.id === id)) id = base + '-' + (++suffix);
    return id;
  }

  function editBreak(plan, kind, fields) {
    if (!Object.hasOwn(names, kind)) return { error: '조정할 학기나 방학을 선택하세요.' };
    const { start, end, id, createId } = fields;
    const year = E.bounds(plan.year);
    if (!E.isDate(start) || !E.isDate(end) || start > end || start < year.start || end > year.end) {
      return { error: '해당 학년도 안에서 방학 첫날과 마지막 날을 순서대로 선택하세요.' };
    }
    const original = id == null ? null : plan.events.find(event => event.id === id);
    if (id != null && (!original || breakKind(original) !== kind)) {
      return { error: '조정할 전교 방학 일정을 다시 선택하세요.' };
    }
    if (original?.yearEndRole) return {error:'학년말 설정에서 겨울방학과 개학일을 함께 조정하세요.'};
    if (kind === 'summerBreak' && (start <= year.start || end >= year.end)) {
      return {error:'여름방학 앞뒤에 1학기와 2학기 수업 기간을 남겨 주세요.'};
    }
    if (kind === 'winterBreak' && start <= plan.secondTerm) {
      return {error:'겨울방학은 2학기 수업이 시작된 뒤에 지정하세요.'};
    }
    const overlap = breakOverlap(plan, original, start, end);
    if (overlap) return {error:overlap};
    if (!original && createId != null && plan.events.some(event => event.id === createId)) {
      return { error:'같은 식별자의 일정이 이미 있습니다. 일정을 다시 선택하세요.' };
    }
    const event = original ? { ...original, category: kind, start, end } : {
      id: createId ?? newId(plan.events, kind, start), category: kind, title: names[kind], type: 'closed', scope: 'school', start, end
    };
    if (fields.title != null) event.title = fields.title;
    const error = E.validateEvent(plan, event);
    if (error) return { error };
    const events = original ? plan.events.map(item => item === original ? event : item) : [...plan.events, event];
    const candidate = { ...plan, events };
    if (kind === 'summerBreak') {
      const before = lastBreak(breaks(plan, kind));
      const after = lastBreak(breaks(candidate, kind));
      // Keep an existing school-defined term boundary when only the start of a break moves.
      if (!before || lastDay(before) !== lastDay(after)) candidate.secondTerm = offset(lastDay(after), 1);
      return checkSecondTerm(candidate);
    }
    return { plan:candidate };
  }

  function breakOverlap(plan, original, start, end) {
    for (const other of plan.events) {
      if (other === original || !breakKind(other)) continue;
      const first = start > other.start ? start : other.start;
      const last = end < lastDay(other) ? end : lastDay(other);
      // Allow users to shorten an overlap already present in a saved plan.
      if (first <= last && (!original || !breakKind(original) || first < original.start || last > lastDay(original))) {
        return first + '에 ' + other.title + ' 일정과 겹칩니다. 방학 기간을 확인하세요.';
      }
    }
    return null;
  }

  function propose(plan, kind, fields = {}) {
    if (plan.yearRanges) return {error:'전교 학기와 방학 날짜는 연간 기간 설정에서 변경하세요.'};
    if (kind === 'term1' || kind === 'term2') return moveTerm(plan, kind, fields);
    return editBreak(plan, kind, fields);
  }

  const api = { breakKind, breakOverlap, breaks, offset, flow, propose };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  globalThis.AcademicPeriods = api;
})();
