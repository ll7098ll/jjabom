(() => {
  'use strict';

  const weekdays = ['월', '화', '수', '목', '금', '토', '일'];
  const monthLabel = date => Number(date.slice(5, 7)) + '월';
  const shortDate = date => Number(date.slice(5, 7)) + '.' + Number(date.slice(8)) + '.';
  const endDate = event => event.end || event.start;
  const sum = values => values.reduce((total, value) => total + value, 0);
  const cells = texts => texts.map(text => ({text}));

  function table(title, subtitle, headers, widths, rows, office = {}) {
    return {title, sheetName:title, subtitle, headers, widths, rows, office:{orientation:'portrait', ...office}};
  }

  function gradeLabel(numbers) {
    const ranges = [];
    for (const n of [...numbers].sort((a,b) => a-b)) {
      const last = ranges.at(-1);
      if (last && last[1] + 1 === n) last[1] = n;
      else ranges.push([n,n]);
    }
    return ranges.map(([a,b]) => a === b ? a : a + '~' + b).join('·') + '학년';
  }

  function data(view) {
    const {plan, E} = view;
    const grades = [...plan.grades].sort((a,b) => a.grade-b.grade);
    const school = view.school || globalThis.AcademicSchoolReport.summary(plan);
    const classes = new Map((plan.schoolClasses || []).map(cls => [cls.id, cls.name]));
    const events = [...plan.events].sort((a,b) => a.start.localeCompare(b.start) || a.title.localeCompare(b.title, 'ko'));
    const terms = [[], []];
    for (const [date, records] of school.byDate) {
      const days = grades.map(g => records.get(g.id));
      terms[days[0].term-1].push({date, days, weekday:days[0].weekday});
    }
    return {plan, E, grades, school, schoolName:view.schoolName, classes, events, terms};
  }

  function target(event, classes) {
    if (event.scope === 'school') return '';
    if (event.scope === 'class') return classes.get(event.target) || event.target;
    return gradeLabel(event.scope === 'grades' ? event.target : [Number(event.target)]);
  }

  function officialDate(date) {
    const weekday = (new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7;
    return date.slice(0,4) + '. ' + Number(date.slice(5,7)) + '. ' + Number(date.slice(8)) + '.(' + weekdays[weekday] + ')';
  }

  function vacation(event) {
    return event.type === 'closed' && (['summerBreak','winterBreak','yearEndBreak'].includes(event.category) ||
      Boolean(globalThis.AcademicPeriods.breakKind(event)));
  }

  function eventDetail(ctx, event) {
    const parts = [event.category === 'adjustmentPeriod' ? '' : target(event,ctx.classes)];
    if (event.type === 'replace') {
      const range = event.fromPeriod === event.toPeriod ? event.fromPeriod : event.fromPeriod+'~'+event.toPeriod;
      parts.push(range+'교시 ('+(event.toPeriod-event.fromPeriod+1)+'차시)');
    }
    if (['length','weekday','open'].includes(event.type)) parts.push(globalThis.AcademicReport.eventMode(event));
    return parts.filter(Boolean).join(' · ');
  }

  function eventsTable(ctx) {
    const rows = ctx.events.map(event => {
      const last = endDate(event);
      const period = officialDate(event.start) + (last !== event.start ? ' ~ ' + officialDate(last) : '');
      const notes = [eventDetail(ctx,event)];
      if (vacation(event)) notes.push(ctx.E.datesBetween(event.start, last).length + '일간');
      return [event.title, period, notes.filter(Boolean).join(' · ')];
    });
    const merges = [];
    if (!rows.length) {
      rows.push(['등록된 학사일정이 없습니다.','','']);
      merges.push({row:0,col:0,colSpan:3});
    }
    return table('주요 학사일정', ctx.plan.year + '학년도', ['행사','기간','비고'], [31,47,22], rows, {merges});
  }

  // Keep a common count in one row and expand only when grades follow different schedules.
  function grouped(grades, values) {
    const groups = new Map();
    grades.forEach((grade,i) => {
      const key = values[i].join(',');
      if (!groups.has(key)) groups.set(key, {grades:[], values:values[i]});
      groups.get(key).grades.push(grade.grade);
    });
    return [...groups.values()];
  }

  function monthTable(ctx) {
    const blocks = ctx.terms.map(dates => {
      const months = [...new Set(dates.map(day => day.date.slice(0,7)))];
      const counts = new Map(months.map(month => [month, Array(ctx.grades.length).fill(0)]));
      for (const {date, days} of dates) {
        const month = counts.get(date.slice(0,7));
        days.forEach((day,i) => { if (day.open) month[i]++; });
      }
      return {months, groups:grouped(ctx.grades, ctx.grades.map((_,i) => months.map(month => counts.get(month)[i])))};
    });
    const size = Math.max(...blocks.map(block => block.months.length));
    const headers = ['학기','구분',...Array(size).fill('월별 수업 일수'),'계'];
    const rows = [], merges = [], totalRows = [];
    const pad = values => [...values, ...Array(size-values.length).fill('')];
    function markGroup(start) {
      if (rows.length-start > 1) merges.push({row:start,col:0,rowSpan:rows.length-start});
    }
    for (const [i, {months, groups}] of blocks.entries()) {
      const start = rows.length;
      rows.push([(i+1)+'학기', '월', ...pad(months.map(monthLabel)), '계']);
      for (const group of groups) {
        rows.push(['', groups.length === 1 ? '일수' : gradeLabel(group.grades), ...pad(group.values), sum(group.values)]);
      }
      markGroup(start);
    }
    function addTotal(label, values) {
      const start = rows.length, groups = grouped(ctx.grades, values.map(value => [value]));
      for (const group of groups) {
        totalRows.push(rows.length);
        const caption = groups.length === 1 ? label : label + ' (' + gradeLabel(group.grades) + ')';
        merges.push({row:rows.length,col:1,colSpan:size+1});
        rows.push([rows.length === start ? '연간' : '',caption,...pad([]),group.values[0]]);
      }
      markGroup(start);
    }
    addTotal('수업 일수', ctx.grades.map(g => ctx.school.byGradeId.get(g.id).annual.schoolDays));
    if (ctx.events.some(vacation)) {
      const counts = ctx.grades.map(() => 0);
      for (const dates of ctx.terms) for (const {days} of dates) {
        days.forEach((day,i) => { if (!day.open && day.events.some(vacation)) counts[i]++; });
      }
      addTotal('방학 일수', counts);
    }
    return table('학기 및 월별 수업 일수', ctx.plan.year + '학년도 · 단위 일', headers,
      [9,16,...Array(size).fill(8),10], rows, {
        headerRows:[[{text:'학기'},{text:'구분'},{text:'월별 수업 일수',colSpan:size},{text:'계'}]],
        totalRows, totalCols:[headers.length-1], labelCols:[0], centerCols:[...headers.keys()].slice(1,-1), merges
      });
  }

  function allocation(ctx) {
    const {start} = ctx.E.bounds(ctx.plan.year);
    const {rows,subtitle} = globalThis.AcademicExportTables.basicAllocation({...ctx,year:ctx.plan.year});
    const changed = rows.some(row => row[1] !== start);
    const headers = ['학년', ...(changed ? ['적용 시작일'] : []), ...weekdays.slice(0,5), '계'];
    return table('학년별 수업 시간 배당', subtitle, headers,
      [14,...(changed ? [20] : []),10,10,10,10,10,10], changed ? rows : rows.map(([grade,date,...rest]) => [grade,...rest]),
      {totalCols:[headers.length-1], labelCols:[0], centerCols:[...headers.keys()].slice(1,-1)});
  }

  function withBanner(ctx, grid, heading, continuePage = false) {
    const banner = [ctx.plan.year+'학년도',ctx.schoolName,heading].filter(Boolean).join(' ');
    return {...grid, office:{...grid.office, banner, continuePage}};
  }

  function overviewTables(ctx) {
    return [eventsTable(ctx), monthTable(ctx), allocation(ctx)].map((grid,i) =>
      withBanner(ctx, grid, '주요 학사일정 및 수업 일수, 수업 시간 배당', i > 0));
  }

  function teachingWeeks(dates) {
    const weeks = [];
    for (const day of dates) {
      if (!weeks.length || day.weekday === 0) weeks.push({from:day.date,dates:[]});
      const week = weeks.at(-1);
      week.dates.push(day);
      week.until = day.date;
    }
    // Carry a closed, weekend-only boundary into the adjacent week's notes.
    // An open weekend still has its own teaching week and contributes its hours.
    const closedWeekend = week => week.dates.every(d => d.weekday >= 5 && d.days.every(g => !g.open));
    if (weeks.length > 1 && closedWeekend(weeks[0])) {
      const leading = weeks.shift();
      weeks[0].from = leading.from;
    }
    if (weeks.length > 1 && closedWeekend(weeks.at(-1))) {
      const trailing = weeks.pop();
      weeks.at(-1).until = trailing.until;
    }
    for (const week of weeks) {
      const workDays = week.dates.filter(d => d.weekday < 5);
      const group = workDays.length ? workDays : week.dates;
      // The middle weekday belongs to the majority month; an even split uses the earlier month.
      week.month = group[Math.floor((group.length-1)/2)].date.slice(0,7);
    }
    return weeks;
  }

  function weeklyTable(ctx, dates, term, standalone = false) {
    const activeWeekend = [5,6].filter(n => dates.some(day => day.weekday === n && day.days.some(g => g.open)));
    const columns = [0,1,2,3,4,...activeWeekend], labels = columns.map(n => weekdays[n]);
    const grades = ctx.grades.map(g => g.name);
    const notesHeading = standalone ? '휴업일·비고' : '비고(공휴일)';
    const headers = ['월','주',...labels,'수업 일수',...grades,'주요 교육 활동',notesHeading];
    const headerRows = [
      [{text:'월',rowSpan:2},{text:'주',rowSpan:2},{text:standalone ? '요일별 날짜' : '연간 수업 일수',colSpan:labels.length},
        {text:'수업 일수',rowSpan:2},{text:'학년별 주당 수업 시수',colSpan:grades.length},
        {text:'주요 교육 활동',rowSpan:2},{text:notesHeading,rowSpan:2}],
      cells([...labels,...ctx.grades.map(g => String(g.grade))])
    ];
    const weeks = teachingWeeks(dates);
    const rows = [], merges = [];
    let monthStart = 0;
    for (const [i, week] of weeks.entries()) {
      const {from, until} = week;
      const dateCells = Array(7).fill(''), days = ctx.grades.map(() => 0), hours = ctx.grades.map(() => 0);
      for (const day of week.dates) {
        dateCells[day.weekday] = Number(day.date.slice(8));
        day.days.forEach((g,j) => {
          if (g.open) { days[j]++; hours[j] += g.lessons.length; }
        });
      }
      const activities = [], notes = [];
      for (const e of ctx.events) {
        const end = endDate(e);
        if (end < from || e.start > until) continue;
        const first = e.start > from ? e.start : from, last = end < until ? end : until;
        const period = shortDate(first) + (first === last ? '' : '~'+shortDate(last));
        const detail = eventDetail(ctx,e);
        const text = period + ' ' + e.title + (detail ? ' ('+detail+')' : '');
        (['closed','length','weekday'].includes(e.type) ? notes : activities).push(text);
      }
      const min = Math.min(...days), max = Math.max(...days);
      if (min !== max) {
        for (const group of grouped(ctx.grades,days.map(value => [value]))) {
          notes.push(gradeLabel(group.grades) + ' ' + group.values[0] + '일');
        }
      }
      if (i === 0 || week.month !== weeks[i-1].month) monthStart = i;
      rows.push([i === monthStart ? monthLabel(week.month) : '',i+1,...columns.map(n => dateCells[n]),
        min === max ? min : min+'~'+max,...hours,activities.join('\n'),notes.join('\n')]);
      if (weeks[i+1]?.month !== week.month && i > monthStart) merges.push({row:monthStart,col:0,rowSpan:i-monthStart+1});
    }
    const start = dates[0]?.date, end = dates.at(-1)?.date;
    const period = start ? officialDate(start)+' ~ '+officialDate(end) : '';
    const widths = [5,4,...columns.map(() => 4),6,...grades.map(() => 4),23,19];
    const summaries = ctx.grades.map(g => ctx.school.byGradeId.get(g.id).terms[term-1]);
    const dayGroups = grouped(ctx.grades, summaries.map(s => [s.schoolDays]));
    const dayCounts = summaries.map(s => s.schoolDays);
    const differing = dayGroups.length > 1;
    const dayDetail = differing ? dayGroups.map(g => gradeLabel(g.grades)+' '+g.values[0]+'일').join(' · ') : '';
    const row = rows.length, dayCol = headers.indexOf('수업 일수');
    merges.push({row,col:0,colSpan:dayCol}, {row,col:headers.length-2,colSpan:2});
    rows.push([term+'학기 소계', ...Array(dayCol-1).fill(''),
      differing ? Math.min(...dayCounts)+'~'+Math.max(...dayCounts) : dayCounts[0],
      ...summaries.map(s => s.periods), dayDetail, '']);
    const office = {headerRows,merges,labelCols:[0],centerCols:[...headers.keys()].slice(0,-2),totalRows:[row]};
    const unit = '수업일수(일) · 시수(차시)';
    if (standalone) {
      const subtitle = [ctx.schoolName, ctx.plan.year+'학년도',period,unit].filter(Boolean).join('   |   ');
      return table(term+'학기 주별 교육과정 운영표', subtitle, headers, widths, rows,
        {...office, standalone:true, flow:false, orientation:activeWeekend.length ? 'landscape' : 'portrait'});
    }
    const subtitle = [term+'학기',period,unit].filter(Boolean).join(' · ');
    return table(term+'학기 연간 교육과정 운영 계획', subtitle, headers,
      widths, rows, office);
  }

  function summaryTable(ctx, annualOnly = false) {
    const records = (annualOnly ? [2] : [0,1,2]).map(i => ctx.grades.map(g => {
      const summary = ctx.school.byGradeId.get(g.id);
      return i < 2 ? summary.terms[i] : summary.annual;
    }));
    const different = records.some(term => term.some(s => s.schoolDays !== term[0].schoolDays));
    const grades = ctx.grades.map(g => g.name);
    const headers = ['구분',...(different ? grades.map(g => g+' 수업 일수') : ['수업 일수']),...grades];
    const headerRows = [[{text:'구분',rowSpan:2},different ? {text:'학년별 수업 일수',colSpan:grades.length} :
      {text:'수업 일수',rowSpan:2}, {text:'학년별 수업 시수',colSpan:grades.length}],
      cells(different ? [...grades,...grades] : grades)];
    const rows = records.map((term,i) => [annualOnly ? '연간' : ['1학기','2학기','계'][i], ...(different ? term : [term[0]]).map(s => s.schoolDays),
      ...term.map(s => s.periods)]);
    return table((annualOnly ? '연간' : '학기별')+' 수업 일수 및 시수', ctx.plan.year + '학년도 · 수업 일수(일), 수업 시수(차시)', headers,
      [10,...headers.slice(1).map(() => 9)], rows, {headerRows,totalRows:[rows.length-1],labelCols:[0],centerCols:[...headers.keys()].slice(1)});
  }

  function overview(view) { return overviewTables(data(view)); }
  function termPlan(view, term = 1) {
    const ctx = data(view);
    return weeklyTable(ctx,ctx.terms[term-1],term,true);
  }
  function schoolPlan(view) {
    const ctx = data(view);
    const overview = overviewTables(ctx);
    if (!ctx.events.length) overview.shift();
    return [...overview.map(grid => {
      return {...grid,office:{...grid.office,banner:undefined,continuePage:false}};
    }), ...ctx.terms.map((dates,i) => weeklyTable(ctx,dates,i+1,true)), summaryTable(ctx,true)];
  }
  function gradeWeeks(view, grade) {
    const ctx = data(view);
    const classes = new Set((view.plan.schoolClasses || []).filter(item => item.grade === grade).map(item => item.id));
    const gradeRow = ctx.grades.find(row => row.grade === grade);
    const index = ctx.grades.indexOf(gradeRow);
    const events = ctx.events.filter(event => ctx.E.appliesTo(event,gradeRow) ||
      (event.scope === 'class' && classes.has(event.target)));
    return ctx.terms.map(dates => teachingWeeks(dates).map((week,j) => ({
      number:j+1, dates:week.dates.map(day => day.days[index]),
      from:week.from, until:week.until,
      notes:events.filter(event => endDate(event)>=week.from && event.start<=week.until).map(event => {
        const start = event.start>week.from ? event.start : week.from;
        const end = endDate(event)<week.until ? endDate(event) : week.until;
        const dates = shortDate(start)+(start===end ? '' : '~'+shortDate(end));
        const detail = eventDetail(ctx,event);
        return dates+' '+event.title+(detail ? ' ('+detail+')' : '');
      }).join('\n')
    })));
  }
  function annual(view) {
    const ctx = data(view);
    const heading = '연간 교육과정 운영 계획';
    return [...overviewTables(ctx), ...ctx.terms.map((dates,i) => withBanner(ctx, weeklyTable(ctx, dates, i+1), heading)),
      withBanner(ctx, summaryTable(ctx), heading, true)];
  }

  const api = {overview, annual, termPlan, schoolPlan, gradeWeeks};
  globalThis.AcademicOfficeCalendar = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
