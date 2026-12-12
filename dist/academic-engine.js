(() => {
  'use strict';

  const MAX_PERIODS = 10;
  const DAY_MS = 86400000;
  const scopeRank = { school: 0, grades: 1, grade: 1, class: 2 };
  const types = new Set(['note', 'closed', 'open', 'weekday', 'length', 'replace']);

  function isoDate(ms) {
    return new Date(ms).toISOString().slice(0, 10);
  }

  function isDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const ms = Date.parse(value + 'T00:00:00Z');
    return Number.isFinite(ms) && isoDate(ms) === value;
  }

  function bounds(year) {
    year = Number(year);
    return { start: year + '-03-01', end: isoDate(Date.UTC(year + 1, 2, 0)) };
  }

  function createYear(year) {
    year = Number(year);
    return { year, secondTerm: year + '-08-24', classes: [], events: [] };
  }

  function gradeRows(plan) {
    return plan.grades ?? plan.classes ?? [];
  }

  function schoolClassRow(plan, cls) {
    const grade = gradeRows(plan).find(row => Number(row.grade) === Number(cls.grade));
    const saved = plan.classPlans?.[cls.id];
    return { ...grade, ...saved, ...cls, versions: classVersions(plan, cls) };
  }

  function rowById(plan, id) {
    const row = gradeRows(plan).find(item => item.id === id);
    if (row) return row;
    const cls = (plan.schoolClasses || []).find(item => item.id === id);
    return cls ? schoolClassRow(plan, cls) : null;
  }

  function validClassSwaps(termSwaps) {
    const validSlot = slot => slot && Number.isInteger(slot.day) && slot.day >= 0 && slot.day <= 4 && isPeriod(slot.period);
    return termSwaps && typeof termSwaps === 'object' && !Array.isArray(termSwaps) &&
      Object.entries(termSwaps).every(([term, swaps]) => ['1','2'].includes(term) && Array.isArray(swaps) &&
        swaps.every(s => s && validSlot(s.first) && validSlot(s.second) &&
          (s.first.day !== s.second.day || s.first.period !== s.second.period)));
  }

  // A class exchange moves the whole assignment in each applicable weekly
  // template. Later grade edits and the other semester keep their own slots.
  function classVersions(plan, cls) {
    const saved = plan.classPlans?.[cls.id];
    const grade = plan.grades?.find(row => Number(row.grade) === Number(cls.grade));
    const old = plan.classes?.find(row => row.id === cls.id);
    const base = saved?.versions || old?.versions || cls.versions || grade?.versions || [];
    if (!saved?.termSwaps || !validClassSwaps(saved.termSwaps)) return base;
    const starts = new Set(base.map(v => v.from));
    starts.add(plan.secondTerm);
    const versions = [];
    for (const from of [...starts].sort()) {
      const template = effectiveVersion({versions:base},from);
      if (!template) continue;
      const swaps = saved.termSwaps[from < plan.secondTerm ? 1 : 2] || [];
      const week = template.week.map(day => day.map(cell => cell ? {...cell} : null));
      const available = slot => slot.period <= (gradeDayLength(plan,cls.grade,slot.day) ?? week[slot.day].length);
      for (const {first,second} of swaps) {
        if (!available(first) || !available(second)) continue;
        const a=week[first.day], b=week[second.day];
        while (a.length < first.period) a.push(null);
        while (b.length < second.period) b.push(null);
        [a[first.period-1],b[second.period-1]]=[b[second.period-1],a[first.period-1]];
      }
      versions.push({from,week});
    }
    return versions;
  }

  function validationRows(plan) {
    return [...gradeRows(plan), ...(plan.schoolClasses || []).map(cls => schoolClassRow(plan, cls))];
  }

  function makeWeek(grade) {
    const lengths = grade <= 2 ? [4, 5, 4, 5, 5] : grade <= 4 ? [5, 6, 5, 5, 5] : [6, 6, 5, 6, 6];
    return lengths.map(length => Array(length).fill(null));
  }

  function mondayOf(date) {
    const ms = Date.parse(date + 'T00:00:00Z');
    return isoDate(ms - ((new Date(ms).getUTCDay() + 6) % 7) * DAY_MS);
  }

  function hourAt(rows, grade, weekday) {
    const hours = rows?.[grade]?.[weekday];
    return Number.isInteger(hours) && hours >= 0 && hours <= MAX_PERIODS ? hours : null;
  }

  function gradeDayLength(plan, grade, weekday) {
    return hourAt(plan.gradeHours?.base, grade, weekday);
  }

  function appliesTo(event, cls) {
    if (event.scope === 'school') return true;
    if (event.scope === 'grade') return Number(event.target) === Number(cls.grade);
    if (event.scope === 'grades') return Array.isArray(event.target) && event.target.includes(Number(cls.grade));
    return event.scope === 'class' && event.target === cls.id;
  }

  function effectiveVersion(cls, date) {
    let active = null;
    for (const version of cls.versions || []) {
      if (version.from <= date && (!active || version.from > active.from)) active = version;
    }
    return active;
  }

  function datesBetween(start, end) {
    const dates = [];
    const last = Date.parse(end + 'T00:00:00Z');
    for (let ms = Date.parse(start + 'T00:00:00Z'); ms <= last; ms += DAY_MS) dates.push(isoDate(ms));
    return dates;
  }

  function assignment(cell) {
    return { subjectId: cell?.subjectId || null, teacherId: cell?.teacherId || null };
  }

  function originalPeriods(cells) {
    return Array.from(cells, (cell, index) => {
      const original = assignment(cell);
      return { period: index + 1, ...original, original, eventIds: [] };
    });
  }

  function isSchoolDay(events, weekday) {
    let rank = -1;
    let open = weekday < 5;
    for (const event of events) {
      if (event.type !== 'closed' && event.type !== 'open') continue;
      const nextRank = scopeRank[event.scope];
      if (nextRank > rank || (nextRank === rank && event.type === 'open')) {
        rank = nextRank;
        open = event.type === 'open';
      }
    }
    return open;
  }

  function isAdjustmentPeriod(event) {
    return event.type === 'length' && event.category === 'adjustmentPeriod';
  }

  // A recurring adjustment runs on teaching days only. Explicit one-day
  // changes and open-day requests still conflict with a managed vacation.
  function closureConflict(rows, events, closed, previous) {
    const prior = previous?.events.find(e => e.type === 'closed' && e.id === closed.id &&
      e.yearRangeRole === closed.yearRangeRole && e.yearEndRole === closed.yearEndRole);
    for (const event of events) {
      if (event.type === 'closed' || event.type === 'note' || isAdjustmentPeriod(event)) continue;
      const first = event.start > closed.start ? event.start : closed.start;
      const eventEnd = event.end || event.start, closedEnd = closed.end || closed.start;
      const last = eventEnd < closedEnd ? eventEnd : closedEnd;
      if (first > last) continue;
      // Editors keep untouched teaching events but rebuild managed vacations.
      // Only flag newly closed rows or dates for a pre-existing conflict.
      const existing = prior && previous.events.includes(event);
      for (const row of rows) {
        if (!appliesTo(closed, row) || !appliesTo(event, row)) continue;
        if (existing && appliesTo(prior, row) && prior.start <= first) {
          const until = prior.end || prior.start;
          if (last <= until) continue;
          if (first <= until) return { row, event, date: isoDate(Date.parse(until) + DAY_MS) };
        }
        return { row, event, date: first };
      }
    }
    return null;
  }

  function fixedPeriods(event, grade, weekday) {
    return isAdjustmentPeriod(event) ? event.gradePeriods?.[grade]?.[weekday] : event.periods;
  }

  function singleDay(event) {
    return !event.end || event.end === event.start;
  }

  // An explicit conflict keeps both event IDs so an edit can validate only its own impact.
  function resolve(plan, cls, date) {
    const scheduled = (plan.events || []).filter(event =>
      event.start <= date && date <= (event.end || event.start) && appliesTo(event, cls));
    const weekday = (new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7;
    const open = isSchoolDay(scheduled, weekday);
    const dayOverride = scheduled.some(event => event.type === 'length' && !isAdjustmentPeriod(event) &&
      event.delta == null && singleDay(event));
    const events = scheduled.filter(event => !isAdjustmentPeriod(event) ||
      (open && !dayOverride && isPeriod(fixedPeriods(event, cls.grade, weekday))));
    const issues = [];
    const addIssue = (message, involved) => issues.push({ message, ids: involved.map(event => event.id) });
    const weekdays = events.filter(event => event.type === 'weekday');
    const lengths = events.filter(event => event.type === 'length');
    const replacements = events.filter(event => event.type === 'replace');
    const week = effectiveVersion(cls, date)?.week || [];
    const baseLessons = originalPeriods(week[weekday] || []);
    const teachingEvents = [...weekdays, ...lengths, ...replacements];
    const lessons = [];
    const chosenWeekday = weekdays.length ? weekdays[0].weekday : (weekday < 5 ? weekday : 0);
    let hoursSource = 'class';

    if (!open && teachingEvents.length) {
      addIssue('휴업일의 수업 변경입니다. 수업일로 지정하거나 날짜를 조정해 주세요.',
        [...events.filter(event => event.type === 'closed'), ...teachingEvents]);
    }
    if (open) {
      if (new Set(weekdays.map(event => event.weekday)).size > 1) {
        addIssue('서로 다른 요일의 기본시간표가 지정되어 있습니다.', weekdays);
      }
      const periodPlans = lengths.filter(isAdjustmentPeriod);
      const periodCounts = new Set(periodPlans.map(event => fixedPeriods(event, cls.grade, weekday)));
      const adjustments = lengths.filter(event => !isAdjustmentPeriod(event));
      const adjustmentRules = new Set(adjustments.map(event => event.delta == null ? event.periods : 'delta:' + event.delta));
      // A one-day delta modifies the active period. Other ranges describe a
      // parallel instruction and must agree with its count on overlapping days.
      if (!adjustments.every(event => event.delta != null && singleDay(event))) {
        for (const value of periodCounts) adjustmentRules.add(value);
      }
      if (periodCounts.size > 1 || adjustmentRules.size > 1) {
        addIssue('운영 교시 수가 서로 다르게 지정되어 있습니다.', lengths);
      }
      const template = week[chosenWeekday] || [];
      // A weekly exception follows the actual date; a weekday swap takes the
      // chosen weekday's grade baseline and lessons. Neither changes saved cells.
      const weekOverride = plan.gradeHours?.weeks && weekday < 5
        ? hourAt(plan.gradeHours.weeks[mondayOf(date)], cls.grade, weekday) : null;
      const gradeHours = gradeDayLength(plan, cls.grade, chosenWeekday);
      const weeklyCount = weekOverride ?? gradeHours ?? template.length;
      const baseline = periodCounts.size === 1 ? fixedPeriods(periodPlans[0], cls.grade, weekday) : weeklyCount;
      const adjustment = adjustments[0];
      let adjusted = baseline;
      if (adjustment && periodCounts.size <= 1) {
        adjusted = adjustment.delta != null ? baseline + adjustment.delta : adjustment.periods;
      }
      if (adjustment && !isPeriod(adjusted)) {
        addIssue('기본 ' + baseline + '교시에서 조정한 결과가 ' + adjusted + '교시입니다. 수업일은 1~10교시로 지정해 주세요.', [...lengths, ...weekdays]);
      }
      const count = Math.max(0, Math.min(adjusted, MAX_PERIODS));
      if (lengths.length) hoursSource = 'event';
      else if (weekOverride !== null) hoursSource = 'week';
      else if (gradeHours !== null) hoursSource = 'grade';
      for (const event of replacements) {
        if (event.toPeriod > count) {
          addIssue('행사의 마지막 교시가 운영 교시 수를 넘습니다. 해당 날짜의 교시 수를 확인해 주세요.',
            [event, ...lengths, ...weekdays]);
        }
      }
      for (let period = 1; period <= count; period++) {
        const addedByPeriod = periodCounts.size === 1 && period > weeklyCount && period <= baseline;
        const addedByDay = adjustment?.delta > 0 && period > baseline;
        const original = assignment(addedByPeriod || addedByDay ? null : template[period - 1]);
        const active = replacements.filter(event => event.fromPeriod <= period && period <= event.toPeriod);
        if (active.length > 1) {
          addIssue(period + '교시에 수업을 대체하는 행사가 겹칩니다. 안내만 필요한 행사는 일정 안내로 등록해 주세요.', active);
        }
        const replacement = active[0];
        const value = replacement ? assignment(replacement.assignments?.[period] || replacement) : original;
        const eventIds = weekdays.map(event => event.id);
        if (replacement) eventIds.push(replacement.id);
        if (addedByDay) eventIds.push(...adjustments.map(event => event.id));
        else if (addedByPeriod) eventIds.push(...periodPlans.map(event => event.id));
        else if (period > template.length) eventIds.push(...lengths.map(event => event.id));
        lessons.push({ period, ...value, original, eventIds });
      }
    }
    const term = date < plan.secondTerm ? 1 : 2;
    return {
      day: { date, term, open, weekday, templateWeekday: chosenWeekday, hoursSource, baseLessons, lessons, events,
        conflicts: issues.map(issue => issue.message) },
      issues
    };
  }

  function resolveDay(plan, classId, date) {
    const cls = rowById(plan, classId);
    if (!cls || !isDate(date)) throw new RangeError('학년과 날짜를 확인해 주세요.');
    return resolve(plan, cls, date).day;
  }

  function emptyTotals() {
    return { schoolDays: 0, periods: 0, unassigned: 0, subjects: Object.create(null), teachers: Object.create(null) };
  }

  function addDay(totals, day) {
    if (!day.open) return;
    totals.schoolDays++;
    totals.periods += day.lessons.length;
    for (const lesson of day.lessons) {
      if (lesson.subjectId) {
        totals.subjects[lesson.subjectId] = (totals.subjects[lesson.subjectId] || 0) + 1;
        if (lesson.teacherId) totals.teachers[lesson.teacherId] = (totals.teachers[lesson.teacherId] || 0) + 1;
      } else {
        totals.unassigned++;
      }
    }
  }

  function summarize(plan, classId) {
    const cls = rowById(plan, classId);
    if (!cls) throw new RangeError('학년을 선택해 주세요.');
    const { start, end } = bounds(plan.year);
    const annual = emptyTotals();
    const terms = [emptyTotals(), emptyTotals()];
    const months = {};
    const days = [];
    for (const date of datesBetween(start, end)) {
      const day = resolve(plan, cls, date).day;
      days.push(day);
      const month = date.slice(0, 7);
      if (!months[month]) months[month] = emptyTotals();
      addDay(annual, day);
      addDay(terms[day.term - 1], day);
      addDay(months[month], day);
    }
    return { days, annual, terms, months };
  }

  function isPeriod(number) {
    return Number.isInteger(number) && number >= 1 && number <= MAX_PERIODS;
  }

  // Only replacements and relative hour adjustments can become invalid when
  // the grade baseline or a weekly override changes. Use the same daily rules
  // for class exceptions, weekday swaps and adjustment periods as the reports.
  function validateHoursChange(plan, gradeHours) {
    const dates = new Set();
    const { start, end } = bounds(plan.year);
    for (const event of plan.events || []) {
      if (event.type !== 'replace' && !(event.type === 'length' && event.delta != null)) continue;
      const last = event.end || event.start;
      for (const date of datesBetween(event.start < start ? start : event.start, last > end ? end : last)) dates.add(date);
    }
    return changedDayIssue(plan, { ...plan, gradeHours }, dates);
  }

  // Shortening or removing a vacation may reactivate two adjustment periods
  // that were allowed to overlap only while the school was closed.
  function validateReopening(plan, next) {
    const periods = next.events.filter(isAdjustmentPeriod);
    if (periods.length < 2) return null;
    const dates = new Set();
    for (const old of plan.events) {
      if (old.type !== 'closed' || !(old.yearRangeRole || old.yearEndRole)) continue;
      for (const date of datesBetween(old.start, old.end || old.start)) {
        if (periods.filter(p => p.start <= date && date <= (p.end || p.start)).length > 1) dates.add(date);
      }
    }
    return changedDayIssue(plan, next, dates);
  }

  function changedDayIssue(plan, next, dates) {
    if (!dates.size) return null;
    const before = new Map(validationRows(plan).map(row => [row.id, row]));
    const after = validationRows(next);
    for (const date of [...dates].sort()) {
      for (const row of after) {
        const issues = resolve(next, row, date).issues;
        if (!issues.length) continue;
        const previous = resolve(plan, before.get(row.id), date).issues;
        const conflict = issues.find(issue => !previous.some(old => old.message === issue.message &&
          old.ids.length === issue.ids.length && old.ids.every((id,i) => id === issue.ids[i])));
        if (!conflict) continue;
        const titles = next.events.filter(event => conflict.ids.includes(event.id)).map(event => event.title);
        return [date, row.name, ...titles, conflict.message].join(' · ');
      }
    }
    return null;
  }

  function changedConflict(plan, event, existing) {
    const nextEvents = (plan.events || []).filter(item => item.id !== (event || existing).id);
    if (event) nextEvents.push(event);
    const updated = { ...plan, events: nextEvents };
    const affected = [event, existing].filter(Boolean);
    const first = affected.map(item => item.start).sort()[0];
    const last = affected.map(item => item.end || item.start).sort().at(-1);
    const dates = datesBetween(first, last);
    for (const cls of validationRows(plan)) {
      if (!affected.some(item => appliesTo(item, cls))) continue;
      for (const date of dates) {
        const issues = resolve(updated, cls, date).issues;
        if (!issues.length) continue;
        // Reopening a weekday may activate conflicting period schedules which were
        // both dormant while the grade was closed.
        const revealsChanges = existing || event?.type === 'open';
        const previous = revealsChanges ? resolve(plan, cls, date).issues : [];
        const changed = issues.find(issue => (event && issue.ids.includes(event.id)) ||
          (revealsChanges && !previous.some(old => old.message === issue.message && old.ids.join() === issue.ids.join())));
        if (changed) return date + ' · ' + cls.name + ' · ' + changed.message;
      }
    }
    return null;
  }

  function validateRemoval(plan, eventId) {
    const existing = (plan.events || []).find(item => item.id === eventId);
    if (!existing || existing.type === 'note') return null;
    return changedConflict(plan, null, existing);
  }

  // Backup validation also needs the shape and target checks. Existing
  // calendar conflicts are handled separately from unreadable records.
  function validateEventFields(plan, event) {
    if (!event || typeof event.id !== 'string' || !event.id.trim()) return '일정 식별자를 확인해 주세요.';
    if (typeof event.title !== 'string' || !event.title.trim()) return '일정 이름을 입력해 주세요.';
    const { start, end } = bounds(plan.year);
    const last = event.end || event.start;
    if (!isDate(event.start) || !isDate(last) || event.start > last || event.start < start || last > end) {
      return '선택한 학년도 안에서 시작일과 종료일을 확인해 주세요.';
    }
    if (!types.has(event.type)) return '일정 종류를 선택해 주세요.';
    if (!Object.hasOwn(scopeRank, event.scope)) return '적용 범위를 선택해 주세요.';
    if (event.scope === 'class' && !(plan.schoolClasses || gradeRows(plan)).some(cls => cls.id === event.target)) return '적용할 학급을 선택해 주세요.';
    if (event.scope === 'grade' && ![1, 2, 3, 4, 5, 6].includes(Number(event.target))) return '적용할 학년을 선택해 주세요.';
    if (event.scope === 'grades' && (!Array.isArray(event.target) || !event.target.length ||
      !event.target.every(grade => Number.isInteger(grade) && grade >= 1 && grade <= 6) ||
      new Set(event.target).size !== event.target.length)) return '적용할 학년을 선택해 주세요.';
    if (isAdjustmentPeriod(event)) {
      const rows = event.gradePeriods;
      if (event.scope !== 'grades' || !rows || typeof rows !== 'object' || Array.isArray(rows) ||
          Object.keys(rows).length !== event.target.length || event.delta != null || event.periods != null ||
          !event.target.every(grade => {
            const row = rows[grade];
            return Object.hasOwn(rows, grade) && Array.isArray(row) && row.length === 5 &&
              Array.from(row).every(value => value === null || isPeriod(value)) && row.some(isPeriod);
          })) return '적용할 학년의 월~금 교시 수를 1~10의 정수로 입력하고, 기존 편성을 따를 요일은 비워 두세요.';
    } else if (event.type === 'length') {
      if (event.delta == null) {
        if (!isPeriod(event.periods)) return '운영 교시 수는 1~10 사이의 정수로 입력해 주세요.';
      } else if (event.periods != null || !isPeriod(Math.abs(event.delta)) || !Number.isInteger(event.delta)) {
        return '감축·증배할 시수는 1~10차시 중에서 선택해 주세요.';
      }
    }
    if (event.type === 'weekday' && (!Number.isInteger(event.weekday) || event.weekday < 0 || event.weekday > 4)) {
      return '적용할 기본시간표 요일을 선택해 주세요.';
    }
    if (event.type === 'replace') {
      if (!isPeriod(event.fromPeriod) || !isPeriod(event.toPeriod) || event.fromPeriod > event.toPeriod) {
        return '변경할 시작·종료 교시를 1~10 사이에서 확인해 주세요.';
      }
      for (let period = event.fromPeriod; period <= event.toPeriod; period++) {
        const cell = event.assignments?.[period] || event;
        if (typeof cell.subjectId !== 'string' || !cell.subjectId.trim()) return period + '교시의 과목을 선택해 주세요.';
      }
    }
    return null;
  }

  function validateEvent(plan, event) {
    const issue = validateEventFields(plan, event);
    if (issue) return issue;
    const existing = (plan.events || []).find(item => item.id === event.id);
    if (event.type === 'note' && (!existing || existing.type === 'note')) return null;
    return changedConflict(plan, event, existing);
  }

  const api = { MAX_PERIODS, isDate, bounds, createYear, gradeRows, validationRows,
    closureConflict, validateHoursChange, validateReopening,
    classVersions, validClassSwaps, makeWeek, mondayOf, gradeDayLength, datesBetween, appliesTo, effectiveVersion, resolveDay,
    summarize, validateEventFields, validateEvent, validateRemoval };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  globalThis.AcademicEngine = api;
})();
