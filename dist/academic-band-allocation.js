(() => {
  'use strict';
  const curriculum = globalThis.AcademicCurriculum || require('./curriculum.js');
  const autonomy = globalThis.AcademicAutonomy || require('./academic-autonomy.js');
  const hours = value => Number.isSafeInteger(value) && value >= 0;
  const sum = values => values.reduce((total, value) => total + value, 0);
  const completeSum = values => values.every(hours) ? sum(values) : null;

  // A null overlay clears even a value inherited from an older annual plan.
  function mergeHours(base, overlay) {
    const result = {};
    for (const [key, value] of Object.entries(base || {})) {
      if (hours(value)) result[key] = value;
    }
    for (const [key, value] of Object.entries(overlay || {})) {
      if (value === null) delete result[key];
      else if (hours(value)) result[key] = value;
    }
    return result;
  }

  function read({grade, year, plan, pairedPlan, record}) {
    const selected = curriculum.get(grade, year);
    const firstGrade = Math.min(selected.grade, selected.companionGrade);
    const firstYear = Math.min(selected.year, selected.companionYear);
    const plans = selected.grade === firstGrade ? [plan, pairedPlan] : [pairedPlan, plan];
    const allocations = plans.map((source, index) => {
      if (source?.year != null && Number(source.year) !== firstYear + index) return {};
      return source?.allocations?.[firstGrade + index] || {};
    });
    const years = allocations.map((allocation, index) => {
      const profile = curriculum.get(firstGrade + index, firstYear + index);
      const overlay = record?.targets?.[index] || {};
      const targets = mergeHours(allocation.targets,overlay), overrides = {...overlay};
      const planning = autonomy.read(profile,targets,record?.autonomy?.[index]);
      const derived = autonomy.totals(planning);
      for (const subject of profile.subjects.filter(subject => subject.optional)) {
        const key = subject.id, value = derived.annual[key];
        if (targets[key] !== value) overrides[key] = value ?? null;
        if (value == null) delete targets[key];
        else targets[key] = value;
      }
      return {grade:profile.grade, year:profile.year, profile, targets, overrides,
        autonomy:planning, autonomyTerm1Targets:derived.first, legacyGroups:allocations[1 - index].companion || {}};
    });
    return {firstGrade, firstYear, band:selected.band, years, goals:mergeHours({}, record?.goals)};
  }

  function groupAllocation(entry, group) {
    if (!group) return {offered:false, subjects:[], hours:0, known:0, source:'notOffered'};
    const subjects = group.subjects;
    const entered = subjects.map(subject => entry.targets[subject.id]).filter(hours);
    const known = sum(entered);
    if (subjects.every(subject => subject.optional || hours(entry.targets[subject.id]))) {
      return {offered:true, subjects, hours:known, known, source:'subjects'};
    }
    const oldTotal = entry.legacyGroups[group.id];
    const edited = subjects.some(subject => Object.hasOwn(entry.overrides, subject.id));
    // An undivided historical total cannot be assigned to an individual subject.
    // Once a subject is edited, use that year's entries and leave missing subjects open.
    if (hours(oldTotal) && !edited && oldTotal >= known) {
      return {offered:true, subjects, hours:oldTotal, known:oldTotal, source:'legacy'};
    }
    return {offered:true, subjects, hours:null, known, source:entered.length ? 'partial' : 'empty'};
  }

  function yearAllocation(entry) {
    return new Map(entry.profile.groups.map(group => [group.id, groupAllocation(entry, group)]));
  }

  function evaluate(state) {
    const [first, second] = state.years.map(yearAllocation);
    const groupHours = map => Object.fromEntries([...map].map(([id, value]) => [id, value.hours]));
    const result = curriculum.evaluateGroups(state.years[1].profile, groupHours(second), groupHours(first));
    const rows = result.rows.map(row => {
      const years = [first.get(row.id) || groupAllocation(null, null), second.get(row.id) || groupAllocation(null, null)];
      const knownTotal = sum(years.map(year => year.known));
      const goal = state.goals[row.id] ?? null;
      const transition = row.status === 'transition';
      let goalStatus = 'missing';
      if (transition) goalStatus = 'transition';
      else if (goal !== null) goalStatus = goal < row.group.min ? 'under' : goal > row.group.max ? 'over' : 'within';
      return {id:row.id, group:row.group, standard:transition ? null : row.group.hours, years,
        goal, goalStatus, total:row.total, status:row.status, knownTotal,
        remaining:goal === null ? null : goal - knownTotal};
    });
    const minimumTotal = state.years[1].profile.minimumTotal;
    const goalTotal = completeSum(rows.map(row => row.goal));
    const knownGoalTotal = sum(rows.map(row => row.goal || 0));
    const knownTotal = sum(rows.map(row => row.knownTotal));
    const goalStatus = result.totalStatus === 'transition' ? 'transition' :
      goalTotal === null ? 'missing' : goalTotal < minimumTotal ? 'under' : 'within';
    return {rows, minimumTotal, goalTotal, knownGoalTotal, knownTotal, total:result.total, totalStatus:result.totalStatus,
      goalStatus, yearTotals:[result.companionTotal, result.currentTotal], remaining:goalTotal === null ? null : goalTotal - knownTotal};
  }

  function annual(state, grade) {
    const index = state.years.findIndex(entry => entry.grade === Number(grade));
    if (index < 0) throw new RangeError('해당 학년군의 학년을 선택하세요.');
    const companion = {};
    for (const [id, group] of yearAllocation(state.years[1 - index])) {
      if (group.hours !== null) companion[id] = group.hours;
    }
    const entry = state.years[index];
    return {targets:{...entry.targets}, companion, autonomy:entry.autonomy, autonomyTerm1Targets:{...entry.autonomyTerm1Targets}};
  }

  function patch(record = {}, changes = [], context) {
    const goals = {...record?.goals};
    const targets = [{...record?.targets?.[0]}, {...record?.targets?.[1]}];
    const scopes = {goal:goals, first:targets[0], second:targets[1]};
    const result = {...record, goals, targets};
    for (const {scope, id, value, previous} of changes) {
      if (scope === 'autonomy') {
        const index = ['first','second'].indexOf(id);
        if (index < 0 || !context) throw new TypeError('편성할 학년도와 학년을 확인하세요.');
        const entry = read({...context,record:result}).years[index];
        const updated = autonomy.update(entry.profile,entry.autonomy,previous,value);
        const plans = [...(result.autonomy || [])];
        plans[index] = updated;
        result.autonomy = plans;
        continue;
      }
      if (!Object.hasOwn(scopes,scope) || typeof id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(id) ||
          (value !== null && !hours(value))) throw new TypeError('시수는 0 이상의 정수 또는 빈칸이어야 합니다.');
      const index = ['first','second'].indexOf(scope);
      if (result.autonomy?.[index] && id.startsWith('autonomy-')) {
        throw new TypeError('학교자율시간 시수는 학기별 과목·활동에서 조정하세요.');
      }
      scopes[scope][id] = value;
    }
    return result;
  }

  const api = {read, evaluate, annual, patch};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  globalThis.AcademicBandAllocation = api;
})();
