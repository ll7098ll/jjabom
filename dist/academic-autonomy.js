(() => {
  'use strict';

  function copy(plan) {
    return {enabledTerms:[...plan.enabledTerms], items:plan.items.map(item => ({...item}))};
  }

  function read(profile, targets, saved) {
    if (saved && Array.isArray(saved.enabledTerms) && Array.isArray(saved.items)) return copy(saved);
    const items = profile.subjects.filter(subject => subject.optional && targets[subject.id] != null)
      .map(subject => ({id:'legacy-'+subject.groupId, name:subject.name, kind:'activity',
        groupId:subject.groupId, term:0, hours:targets[subject.id]}));
    return {enabledTerms:[], items};
  }

  // Only active semesters contribute hours. Historical annual entries contribute
  // to the year until a school assigns them to a semester.
  function totals(plan) {
    const annual = {}, first = {}, unassigned = new Set();
    for (const item of plan.items) {
      if (item.term && !plan.enabledTerms.includes(item.term)) continue;
      const key = 'autonomy-'+item.groupId;
      annual[key] = (annual[key] || 0) + item.hours;
      first[key] = (first[key] || 0) + (item.term === 1 ? item.hours : 0);
      if (!item.term && item.hours) unassigned.add(key);
    }
    for (const key of unassigned) delete first[key];
    return {annual, first};
  }

  function signature(plan) {
    if (!Array.isArray(plan?.items) || !Array.isArray(plan.enabledTerms)) return null;
    return JSON.stringify([[...plan.enabledTerms].sort(), plan.items.map(item =>
      [item.id,item.name,item.kind,item.groupId,item.term,item.hours])]);
  }

  function update(profile, current, previous, value) {
    if (profile.grade < 3 || !profile.applicable) throw new RangeError('2022 개정 교육과정이 적용되는 3~6학년에서 학교자율시간을 편성하세요.');
    if (signature(previous) !== signature(current)) throw new Error('다른 창에서 이 학년의 학교자율시간을 수정했습니다. 최신 편성을 확인한 뒤 다시 적용하세요.');
    if (!Array.isArray(value?.items) || !Array.isArray(value.enabledTerms) ||
        value.enabledTerms.some(term => term !== 1 && term !== 2)) {
      throw new TypeError('운영 학기를 확인하세요.');
    }
    const groups = new Set(profile.subjects.filter(subject => subject.optional).map(subject => subject.groupId));
    const old = new Map(current.items.map(item => [item.id,item]));
    const ids = new Set();
    const items = value.items.map(item => {
      if (!item || typeof item.id !== 'string' || !item.id.trim() || ids.has(item.id)) {
        throw new TypeError('학교자율시간 항목의 식별자가 없거나 중복되었습니다.');
      }
      ids.add(item.id);
      const before = old.get(item.id);
      if (typeof item.name !== 'string' || !item.name.trim()) throw new TypeError('과목·활동명을 입력하세요.');
      if (!['subject','activity'].includes(item.kind)) throw new TypeError('과목 또는 활동을 선택하세요.');
      if (!groups.has(item.groupId)) throw new TypeError('해당 학년에서 편성할 수 있는 교과(군)를 선택하세요.');
      if (![0,1,2].includes(item.term)) throw new TypeError('운영 학기를 선택하세요.');
      if (!item.term && (!before || before.term !== 0 || before.groupId !== item.groupId || before.hours !== item.hours)) {
        throw new TypeError('새로 배당하는 시수의 운영 학기를 선택하세요.');
      }
      if (!Number.isSafeInteger(item.hours) || item.hours < 0 || (item.hours === 0 && before?.hours !== 0)) {
        throw new TypeError('학교자율시간 시수는 1 이상의 정수로 입력하세요.');
      }
      return {id:item.id, name:item.name.trim(), kind:item.kind, groupId:item.groupId, term:item.term, hours:item.hours};
    });
    return {enabledTerms:[...new Set(value.enabledTerms)].sort(), items};
  }

  const api = {read, totals, update};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  globalThis.AcademicAutonomy = api;
})();
