(function () {
  'use strict';
  const E = globalThis.AcademicEngine || require('./academic-engine.js');

  function commonLesson(cells) {
    const first = cells[0];
    if (!first?.subjectId || !cells.every(cell => cell?.subjectId === first.subjectId)) return null;
    const serialized = JSON.stringify(first);
    if (cells.every(cell => JSON.stringify(cell) === serialized)) return JSON.parse(serialized);
    const lesson = { subjectId: first.subjectId };
    if (first.teacherId && cells.every(cell => cell.teacherId === first.teacherId)) lesson.teacherId = first.teacherId;
    return lesson;
  }

  function commonVersions(rows, grade, year) {
    const { start, end } = E.bounds(year);
    const defaultWeek = E.makeWeek(grade);
    if (!rows.length) return [{ from: start, week: defaultWeek }];
    const starts = new Set([start]);
    for (const row of rows) {
      for (const version of row.versions || []) {
        if (version.from > start && version.from <= end) starts.add(version.from);
      }
    }
    const versions = [];
    for (const from of [...starts].sort()) {
      const weeks = rows.map(row => E.effectiveVersion(row, from)?.week || defaultWeek);
      const week = defaultWeek.map((defaultDay, day) => {
        const days = weeks.map(template => template[day] || defaultDay);
        const lengths = days.map(lessons => lessons.length);
        const shortest = Math.min(...lengths);
        // When day lengths disagree retain all common periods and use the grade baseline for the remainder.
        const count = shortest === Math.max(...lengths) ? shortest : Math.max(shortest, defaultDay.length);
        return Array.from({ length: count }, (_, period) => commonLesson(days.map(lessons => lessons[period])));
      });
      if (rows.length === 1 || !versions.length || JSON.stringify(versions[versions.length - 1].week) !== JSON.stringify(week)) {
        versions.push({ from, week });
      }
    }
    return versions;
  }

  function gradeRow(plan, grade) {
    const id = 'grade-' + grade;
    const name = grade + '학년';
    const peers = E.gradeRows(plan).filter(row => Number(row.grade) === grade);
    if (plan.gradePlanVersion === 2 && peers.length === 1 && peers[0].id === id && peers[0].versions?.length) {
      return { ...peers[0], id, name, grade };
    }
    const versions = commonVersions(peers, grade, plan.year);
    const row = { id, grade, name, versions };
    const shared = Object.entries(peers[0]?.term1Targets || {}).filter(([subject, hours]) =>
      peers.every(peer => peer.term1Targets?.[subject] === hours));
    if (shared.length) row.term1Targets = Object.fromEntries(shared);
    return row;
  }

  function prepare(source) {
    const plan = JSON.parse(JSON.stringify(source));
    const rows = Array.from({ length: 6 }, (_, index) => gradeRow(plan, index + 1));
    const linkedIds = new Set((plan.schoolClasses || []).map(cls => cls.id));
    if (Array.isArray(plan.classes) && linkedIds.size) {
      const matched = plan.classes.filter(cls => linkedIds.has(cls.id) && cls.versions?.length);
      if (matched.length) plan.classPlans = { ...Object.fromEntries(matched.map(cls => [cls.id, cls])), ...plan.classPlans };
    }
    plan.grades = rows;
    delete plan.classes;
    plan.events = (plan.events || []).filter(event => event.scope === 'school' ||
      (event.scope === 'class' && linkedIds.has(event.target)) ||
      (event.scope === 'grade' && rows.some(row => E.appliesTo(event, row))) ||
      (event.scope === 'grades' && Array.isArray(event.target) && event.target.length > 0 &&
        event.target.every(grade => Number.isInteger(grade) && grade >= 1 && grade <= 6)));
    plan.gradePlanVersion = 2;
    return plan;
  }

  const api = { prepare };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  globalThis.AcademicGrades = api;
})();
