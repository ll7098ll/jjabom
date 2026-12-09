(() => {
  'use strict';

  const weekdays = ['월', '화', '수', '목', '금', '토', '일'];
  const dateLabel = date => Number(date.slice(5, 7)) + '/' + Number(date.slice(8));
  const weekLabel = week => dateLabel(week.start) + '~' + dateLabel(week.end);
  const gradeName = grade => grade + '학년';
  const termLabels = ['1학기', '2학기', '연간'];
  const byGradeNumber = (a, b) => a.grade - b.grade;

  function summary(plan) {
    const byGradeId = new Map(), byDate = new Map();
    for (const grade of plan.grades) {
      const result = globalThis.AcademicEngine.summarize(plan, grade.id);
      byGradeId.set(grade.id, result);
      for (const day of result.days) {
        if (!byDate.has(day.date)) byDate.set(day.date, new Map());
        byDate.get(day.date).set(grade.id, day);
      }
    }
    const classEventsByDate = new Map();
    const names = new Map((plan.schoolClasses || []).map(cls => [cls.id, cls.name]));
    for (const event of plan.events.filter(entry => entry.scope === 'class' && names.has(entry.target))) {
      const labeled = {...event, className:names.get(event.target)};
      for (const date of globalThis.AcademicEngine.datesBetween(event.start,event.end || event.start)) {
        if (!classEventsByDate.has(date)) classEventsByDate.set(date, []);
        classEventsByDate.get(date).push(labeled);
      }
    }
    return { byGradeId, byDate, byClass: byGradeId, classEventsByDate };
  }

  function targetName(event) {
    if (event.scope === 'class') return event.className || event.target;
    if (event.scope === 'school') return '전교';
    if (event.scope === 'grades') return [...event.target].sort((a, b) => a - b).join('·') + '학년';
    return gradeName(event.target);
  }

  function entryLabel(event) {
    return event.scope === 'school' ? event.title : event.title + ' (' + targetName(event) + ')';
  }

  function sortedEvents(events) {
    return [...events.values()].sort((a, b) => a.start.localeCompare(b.start) || a.title.localeCompare(b.title, 'ko'));
  }

  function weekEvents(week) {
    return sortedEvents(week.events).map(event => {
      const from = event.start < week.start ? week.start : event.start;
      const end = event.end || event.start;
      const until = end > week.end ? week.end : end;
      const date = from === until ? dateLabel(from) : dateLabel(from) + '~' + dateLabel(until);
      return date + ' ' + entryLabel(event);
    }).join('\n');
  }

  function termTotals(gradePlans, school) {
    return termLabels.map((label, i) => ({
      label: label + ' 합계', stats: new Map(gradePlans.map(grade => {
        const result = school.byGradeId.get(grade.id);
        return [grade.id, i === 2 ? result.annual : result.terms[i]];
      }))
    }));
  }

  function aggregate(ctx) {
    const school = ctx.school || summary(ctx.plan);
    const gradePlans = [...ctx.plan.grades].sort(byGradeNumber);
    const weeks = [], calendar = [], allEvents = new Map();
    for (const [date, gradeDays] of school.byDate) {
      const weekday = gradeDays.get(gradePlans[0].id).weekday;
      if (!weeks.length || weekday === 0) {
        weeks.push({
          index: weeks.length + 1, start: date, end: date, events: new Map(),
          stats: new Map(gradePlans.map(g => [g.id, { schoolDays: 0, periods: 0 }]))
        });
        calendar.push(Array(7).fill(''));
      }
      const week = weeks.at(-1), dayEvents = new Map(), openGrades = [];
      week.end = date;
      for (const grade of gradePlans) {
        const day = gradeDays.get(grade.id);
        if (day.open) {
          openGrades.push(grade.grade);
          const stats = week.stats.get(grade.id);
          stats.schoolDays++;
          stats.periods += day.lessons.length;
        }
        for (const event of day.events) {
          dayEvents.set(event.id, event);
          week.events.set(event.id, event);
          allEvents.set(event.id, event);
        }
      }
      for (const event of school.classEventsByDate?.get(date) || []) {
        dayEvents.set(event.id,event);
        week.events.set(event.id,event);
        allEvents.set(event.id,event);
      }
      const state = openGrades.length === gradePlans.length ? '수업일' :
        openGrades.length ? openGrades.join('·') + '학년 수업' : '휴업일';
      calendar.at(-1)[weekday] = [dateLabel(date) + ' ' + state,
        ...sortedEvents(dayEvents).map(event => {
          if (event.category !== 'adjustmentPeriod') return entryLabel(event);
          const applied = gradePlans.filter(g => gradeDays.get(g.id).events.some(e => e.id === event.id));
          return event.title + ' (' + applied.map(g => gradeName(g.grade) + ' ' + gradeDays.get(g.id).lessons.length + '교시').join(', ') + ')';
        })].join('\n');
    }
    for (const event of ctx.plan.events || []) {
      if (event.category === 'adjustmentPeriod') allEvents.set(event.id, event);
    }
    return {
      weeks, calendar, allEvents, terms: termTotals(gradePlans, school), gradePlans,
      classes: gradePlans, grades: gradePlans.map(g => g.grade),
      byGrade: new Map(gradePlans.map(g => [g.grade, [g]])), scopeName: '전교'
    };
  }

  function table(title, subtitle, headers, widths, rows) {
    return { title, sheetName: title, subtitle, headers, widths, rows };
  }

  function weekTable(report, title, subtitle, measure, withEvents) {
    const headers = ['주차', '기간', ...report.gradePlans.map(g => gradeName(g.grade))];
    const widths = [8, 17, ...report.gradePlans.map(() => 10)];
    if (withEvents) {
      headers.push('주요 일정·휴업일');
      widths.push(35);
    }
    function row(week, label, stats, events) {
      const values = [week, label, ...report.gradePlans.map(g => measure(stats.get(g.id)))];
      if (withEvents) values.push(events);
      return values;
    }
    const rows = report.weeks.map(w => row(w.index, weekLabel(w), w.stats, withEvents ? weekEvents(w) : ''));
    rows.push(...report.terms.map(t => row('', t.label, t.stats, '')));
    return table(title, subtitle, headers, widths, rows);
  }

  function build(ctx) {
    const report = aggregate(ctx);
    const title = ctx.plan.year + '학년도 전교 학사일정';
    const totals = table('학년별 학기·연간 합계', title,
      ['학년', ...termLabels.flatMap(label => [label + ' 수업일수', label + ' 운영 시수'])],
      [11, 16, 16, 16, 16, 16, 16], report.gradePlans.map(g => [
        gradeName(g.grade), ...report.terms.flatMap(t => {
          const stats = t.stats.get(g.id);
          return [stats.schoolDays, stats.periods];
        })
      ]));
    const calendar = table('연간 학사일정', title, weekdays, weekdays.map(() => 24), report.calendar);
    const eventRows = sortedEvents(report.allEvents).map(e =>
      [e.start, e.end || e.start, e.title, targetName(e), globalThis.AcademicReport.eventMode(e)]);
    const events = table('일정 목록', title, ['시작일', '종료일', '일정', '적용 대상', '운영 방식'], [15, 15, 32, 17, 35], eventRows);
    return {title, tables: [calendar, totals,
      weekTable(report, '주별 운영 시수', title + ' · 단위: 차시', s => s.periods, true),
      weekTable(report, '주별 수업일수', title + ' · 단위: 일', s => s.schoolDays, false), events]};
  }

  function htmlGrid(grid, escape, formatCell) {
    const display = value => escape(String(value)).replaceAll('\n', '<br>');
    const headers = grid.headers.map(h => '<th scope="col">' + display(h) + '</th>').join('');
    const rows = grid.rows.map((row, i) => '<tr>' + row.map((cell, j) => {
      const value = display(cell);
      const content = formatCell ? formatCell(value, i, j) : value;
      return j === 0 ? '<th scope="row">' + content + '</th>' : '<td>' + content + '</td>';
    }).join('') + '</tr>').join('');
    return '<div class="table-scroll" tabindex="0"><table class="data-table"><thead><tr>' + headers +
      '</tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  function daysAndPeriods(stats) {
    return stats.schoolDays + '일 · ' + stats.periods + '차시';
  }

  function renderOverview(ctx, host) {
    const gradePlans = [...ctx.plan.grades].sort(byGradeNumber);
    const terms = termTotals(gradePlans, ctx.school || summary(ctx.plan));
    const grid = {
      headers: ['학기', ...gradePlans.map(g => gradeName(g.grade))],
      rows: terms.map((t, i) => [termLabels[i], ...gradePlans.map(g => daysAndPeriods(t.stats.get(g.id)))])
    };
    host.innerHTML = '<section class="workspace-card school-term-report"><h2>학년별 수업일수·운영 시수</h2>' +
      htmlGrid(grid, ctx.escape) + '</section>';
  }

  function render(ctx, host) {
    host.innerHTML = '<details class="workspace-card school-week-report"><summary>학년별 주간 수업일수·운영 시수</summary><div data-school-rows></div></details>';
    const details = host.firstElementChild;
    details.addEventListener('toggle', () => {
      if (!details.open || details.querySelector('table')) return;
      const report = aggregate(ctx);
      const grid = weekTable(report, '', '', daysAndPeriods, true);
      const body = details.querySelector('[data-school-rows]');
      body.innerHTML = htmlGrid(grid, ctx.escape, (value, index, col) => {
        if (index >= report.weeks.length || col !== 0) return value;
        return ctx.openWeek ? '<button type="button" class="link-btn" data-edit-week="' + index +
          '" aria-label="' + value + '주 수업시간 편집">' + value + '주</button>' : value + '주';
      });
      body.addEventListener('click', e => {
        const button = e.target.closest('[data-edit-week]');
        if (button) ctx.openWeek(report.weeks[Number(button.dataset.editWeek)].start);
      });
    });
  }

  function print(ctx, host) {
    host.innerHTML = build(ctx).tables.map(grid => '<section class="print-section"><h2>' + ctx.escape(grid.title) +
      '</h2><p>' + ctx.escape(grid.subtitle) + '</p>' + htmlGrid(grid, ctx.escape) + '</section>').join('');
  }

  function download(ctx, format) {
    const data = build(ctx);
    const writer = format === 'xlsx' ? globalThis.TimetableXlsx : globalThis.TimetableHwpx;
    const url = URL.createObjectURL(writer.create(data));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = data.title + '.' + format;
    document.body.append(anchor);
    try { anchor.click(); } finally {
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    }
  }

  const api = {summary, aggregate, build, renderOverview, render, print, download};
  globalThis.AcademicSchoolReport = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
