(() => {
  'use strict';

  const names = {
    korean: '국어', math: '수학', good: '바른 생활', wise: '슬기로운 생활',
    healthy: '건강한 생활', joyful: '즐거운 생활', social: '사회', ethics: '도덕',
    science: '과학', practical: '실과', pe: '체육', music: '음악', art: '미술',
    english: '영어', creative: '창의적 체험활동'
  };

  function group(id, name, hours, subjectIds, upperGrade) {
    const delta = Math.floor(hours / 5);
    const protectedHours = id === 'pe' || id === 'arts';
    const subjects = subjectIds.map(subjectId => ({ id: subjectId, name: names[subjectId], groupId: id }));
    if (upperGrade && id !== 'creative') {
      subjects.push({ id: 'autonomy-' + id, name: '학교자율시간(' + name + ')', groupId: id, optional: true });
    }
    return { id, name, hours, subjects, min: protectedHours ? hours : hours - delta,
      max: hours + delta, protectedHours };
  }

  function groupsFor(grade, year) {
    if (grade <= 2) {
      const groups = [['korean', 482], ['math', 256], ['good', 144], ['wise', 224]];
      if (year >= 2028) groups.push(['healthy', 144], ['joyful', 256]);
      else groups.push(['joyful', 400]);
      groups.push(['creative', 238]);
      return groups.map(([id, hours]) => group(id, names[id], hours, [id], false));
    }
    const senior = grade >= 5;
    return [
      ['korean', '국어', 408, ['korean']],
      ['society', '사회/도덕', 272, ['social', 'ethics']],
      ['math', '수학', 272, ['math']],
      ['sciences', senior ? '과학/실과' : '과학', senior ? 340 : 204, senior ? ['science', 'practical'] : ['science']],
      ['pe', '체육', 204, ['pe']],
      ['arts', '예술(음악/미술)', 272, ['music', 'art']],
      ['english', '영어', senior ? 204 : 136, ['english']],
      ['creative', '창의적 체험활동', 204, ['creative']]
    ].map(spec => group(...spec, true));
  }

  function get(grade, year) {
    grade = Number(grade);
    year = Number(year);
    if (!Number.isInteger(grade) || grade < 1 || grade > 6 || !Number.isInteger(year)) {
      throw new RangeError('학년(1~6)과 학년도를 확인하세요.');
    }
    const bandStart = grade % 2 ? grade : grade - 1;
    const direction = grade % 2 ? 1 : -1;
    const companionYear = year + direction;
    const companionGrade = grade + direction;
    const firstYear = 2024 + (bandStart - 1) / 2;
    const groups = groupsFor(grade, year);
    return {
      grade, year, band: bandStart + '~' + (bandStart + 1) + '학년군',
      applicable: year >= firstYear, companionApplicable: companionYear >= firstYear,
      companionGrade, companionYear, companionGroups: groupsFor(companionGrade, companionYear),
      changingIntegrated: grade <= 2 && Math.min(year, companionYear) === 2027,
      minimumTotal: groups.reduce((total, item) => total + item.hours, 0),
      groups, subjects: groups.flatMap(item => item.subjects)
    };
  }

  function validHours(value) {
    return Number.isSafeInteger(value) && value >= 0;
  }

  function annualGroup(group, targets) {
    let total = 0;
    for (const subject of group.subjects) {
      const hours = targets[subject.id];
      if (subject.optional && hours == null) continue;
      if (!validHours(hours)) return null;
      total += hours;
    }
    return total;
  }

  function sumComplete(numbers) {
    if (!numbers.every(validHours)) return null;
    return numbers.reduce((sum, number) => sum + number, 0);
  }

  function evaluateGroups(profile, currentGroups = {}, companion = {}) {
    const current = new Map(profile.groups.map(item => [item.id, item]));
    const other = new Map(profile.companionGroups.map(item => [item.id, item]));
    const ids = new Set([...current.keys(), ...other.keys()]);
    // The upper and middle bands keep their subject groups across the rollout.
    // Use both years of the same cohort even when opened from its earlier year.
    const bothRevised = profile.applicable && profile.companionApplicable;
    const compatible = bothRevised || (profile.grade >= 3 && (profile.applicable || profile.companionApplicable));
    const rows = Array.from(ids, id => {
      const group = current.get(id) || other.get(id);
      const currentHours = current.has(id) ? (validHours(currentGroups[id]) ? currentGroups[id] : null) : 0;
      const otherHours = other.has(id) ? (validHours(companion[id]) ? companion[id] : null) : 0;
      const total = sumComplete([currentHours, otherHours]);
      let status = 'missing';
      if (!compatible || (profile.changingIntegrated && ['joyful', 'healthy'].includes(id))) status = 'transition';
      else if (total !== null) {
        if (total < group.min) status = 'under';
        else if (total > group.max) status = 'over';
        else status = 'within';
      }
      return { id, group, currentHours, otherHours, total, status,
        currentOffered: current.has(id), companionOffered: other.has(id) };
    });
    const total = sumComplete(rows.map(row => row.total));
    let totalStatus = 'missing';
    if (!compatible) totalStatus = 'transition';
    else if (total !== null) totalStatus = total < profile.minimumTotal ? 'under' : 'within';
    return { rows, total, totalStatus,
      currentTotal: sumComplete(rows.map(row => row.currentHours)),
      companionTotal: sumComplete(rows.map(row => row.otherHours)) };
  }

  function evaluate(profile, targets = {}, companion = {}) {
    const currentGroups = Object.fromEntries(profile.groups.map(group => [group.id, annualGroup(group, targets)]));
    return evaluateGroups(profile, currentGroups, companion);
  }

  const api = Object.freeze({ get, evaluate, evaluateGroups });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.AcademicCurriculum = api;
})();
