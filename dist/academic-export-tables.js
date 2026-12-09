(function () {
  'use strict';

  const weekdays = ['월', '화', '수', '목', '금'];
  const week = [...weekdays, '토', '일'];
  const monthName = month => month.slice(0, 4) + '년 ' + Number(month.slice(5)) + '월';
  const table = (title, subtitle, headers, widths, rows) => ({title, sheetName:title, subtitle, headers, widths, rows});

  function monthlyTotals(view,measure='schoolDays') {
    const school=view.school || AcademicSchoolReport.summary(view.plan);
    const grades=view.plan.grades;
    const first=school.byGradeId.get(grades[0].id);
    const rows=Object.keys(first.months).map(month=>[monthName(month),
      ...grades.map(g=>school.byGradeId.get(g.id).months[month][measure])]);
    for(const [i,label] of ['1학기 합계','2학기 합계','연간 합계'].entries()) {
      rows.push([label,...grades.map(g=>{
        const summary=school.byGradeId.get(g.id);
        return (i<2 ? summary.terms[i] : summary.annual)[measure];
      })]);
    }
    const days=measure==='schoolDays';
    return table(days?'월별·학기별 수업일수':'월별·학기별 운영 시수',view.plan.year+'학년도 전교 학사일정 · 단위 '+(days?'일':'차시'),
      ['기간',...grades.map(g=>g.name)],[21,...grades.map(()=>12)],rows);
  }

  function calendar(view) {
    const school = view.school || AcademicSchoolReport.summary(view.plan);
    const calendar = AcademicSchoolReport.aggregate({...view, school});
    const grids = new Map();
    for (const [index, part] of calendar.weeks.entries()) {
      const dates = view.E.datesBetween(part.start, part.end);
      for (const date of dates) {
        const month = date.slice(0, 7);
        if (!grids.has(month)) grids.set(month, []);
        const rows = grids.get(month);
        const weekday = school.byDate.get(date).values().next().value.weekday;
        if (!rows.length || weekday === 0) rows.push(Array(7).fill(''));
        rows.at(-1)[weekday] = calendar.calendar[index][weekday];
      }
    }
    const title = view.plan.year + '학년도 전교 학사일정';
    const summary = monthlyTotals({...view,school});
    const months = [...grids].map(([month, rows]) => ({
      ...table(monthName(month) + ' 학사일정', title, week, week.map(() => 16), rows),
      rowHeight:rows.length === 6 ? 5000 : 6500
    }));
    return [summary, ...months];
  }

  function dayCounts(view, grade, version) {
    return weekdays.map((_,i) => view.E.gradeDayLength(view.plan, grade, i) ?? version?.week[i]?.length ?? 0);
  }

  function versionDates(view, grade) {
    const {start, end} = view.E.bounds(view.year);
    return [...new Set([start, ...(grade.versions || []).map(v => v.from).filter(date => date > start && date <= end)])].sort();
  }

  function weekly(view, monday) {
    const school = view.school || AcademicSchoolReport.summary(view.plan);
    const grades = view.plan.grades;
    if (monday) {
      const start = view.E.mondayOf(monday);
      const dates = week.map((_,i) => AcademicPeriods.offset(start, i));
      const included = dates.filter((date,index) => index < 5 ||
        [...(school.byDate.get(date)?.values() || [])].some(day => day.open));
      const headers = ['학년', ...included.map(date => {
        const i = dates.indexOf(date);
        return week[i] + ' (' + Number(date.slice(5,7)) + '/' + Number(date.slice(8)) + ')';
      }), '계'];
      const rows = grades.map(g => {
        const cells = included.map(date => {
          const day = school.byDate.get(date)?.get(g.id);
          return !day ? '—' : day.open ? day.lessons.length : '휴업';
        });
        return [g.name, ...cells, cells.reduce((n,v) => n + (typeof v === 'number' ? v : 0), 0)];
      });
      return [table('학년별 주간 운영 시수', view.year + '학년도 · ' + start + ' ~ ' + dates[6] + ' · 단위 차시',
        headers, headers.map(() => 12), rows)];
    }
    const basic = basicAllocation(view);
    const actual = AcademicSchoolReport.build({...view, school}).tables.find(item => item.title === '주별 운영 시수');
    return [basic, actual];
  }

  function basicAllocation(view) {
    const rows = [];
    for (const grade of view.plan.grades) {
      let previous;
      for (const date of versionDates(view, grade)) {
        const counts = dayCounts(view, grade.grade, view.E.effectiveVersion(grade, date));
        if (!previous || counts.some((value,i) => value !== previous[i])) {
          rows.push([grade.name, date, ...counts, counts.reduce((sum,value) => sum+value,0)]);
        }
        previous = counts;
      }
    }
    return table('학년·요일별 수업시간 배당', view.year + '학년도 · 기본시간표 기준 · 단위 차시',
      ['학년', '적용 시작일', ...weekdays, '주당 합계'], [11,19,9,9,9,9,9,13], rows);
  }

  function timetable(view) {
    const grade = view.cls;
    const subjects = new Map(view.subjects.map(subject => [subject.id, subject.name]));
    const teachers = new Map((view.plan.teachers || []).map(teacher => [teacher.id, teacher.name]));
    const dates = versionDates(view, grade);
    return dates.map((date,i) => {
      const version = view.E.effectiveVersion(grade, date);
      const hours = dayCounts(view, grade.grade, version);
      const rows = Array.from({length:Math.max(...hours)}, (_,period) => [period+1+'교시', ...hours.map((count,day) => {
        if (period >= count) return '—';
        const lesson = version?.week[day]?.[period];
        if (!lesson?.subjectId) return '미배정';
        const subject = subjects.get(lesson.subjectId) || lesson.subjectId;
        const teacher = teachers.get(lesson.teacherId);
        return teacher ? subject + '\n' + teacher : subject;
      })]);
      rows.push(['운영 교시 수', ...hours]);
      const until = dates[i+1] ? AcademicPeriods.offset(dates[i+1], -1) : view.E.bounds(view.year).end;
      return table(grade.name+' 기본시간표', view.year+'학년도 · 적용 기간 '+date+' ~ '+until,
        ['교시', ...weekdays.map(d => d+'요일')], [10,18,18,18,18,18], rows);
    });
  }

  function adjustments(view, eventId) {
    const periods = view.plan.events.filter(event => event.category === 'adjustmentPeriod' && (!eventId || event.id === eventId))
      .sort((a,b) => a.start.localeCompare(b.start) || a.title.localeCompare(b.title));
    const headers = ['학년', ...weekdays.map(d => d+'요일')], widths = [12,16,16,16,16,16];
    if (!periods.length) {
      if (eventId) return [];
      return [table('조정기·단축기 작성용 서식',view.year+'학년도 · 기간 이름 __________ · 시작일 __________ · 종료일 __________',
        headers,widths,view.plan.grades.map(g => [g.name, ...weekdays.map(() => '')]))];
    }
    return periods.map(event => {
      const targets = view.plan.grades.filter(g => event.target.includes(g.grade));
      const rows = targets.map(g => [g.name, ...weekdays.map((_,i) => event.gradePeriods[g.grade][i] ?? '기존 편성')]);
      const subtitle = view.year+'학년도 · '+event.start+' ~ '+(event.end || event.start)+' · '+targets.map(g => g.name).join('·')+' · 단위 교시';
      return table(event.title, subtitle, headers, widths, rows);
    });
  }

  function ranges(view) {
    const plan = view.plan, flow = AcademicPeriods.flow(plan);
    const rows = [];
    function add(name, start, end, target = '전교') {
      rows.push([name, start || '미입력', end || '미입력', target]);
    }
    function eventRow(event) {
      const target = event.scope === 'class' ? (plan.schoolClasses || []).find(cls=>cls.id===event.target)?.name || event.target :
        event.scope === 'school' ? '전교' : plan.grades.filter(g => view.E.appliesTo(event,g)).map(g => g.grade).join('·')+'학년';
      add(event.title, event.start, event.end || event.start, target);
    }
    for (const [key, label, vacation] of [['term1','1학기','summerBreak'],['term2','2학기','winterBreak']]) {
      const beforeWinter = key === 'term2' && flow.yearEnd.mode === 'return';
      add(beforeWinter ? '2학기 수업 (겨울방학 전)' : label, flow[key].start, flow[key].end);
      const intervals = AcademicPeriods.breaks(plan, vacation);
      if (intervals.length) intervals.forEach(eventRow);
      else add(vacation === 'summerBreak' ? '여름방학' : '겨울방학',flow[vacation].start,flow[vacation].end);
    }
    if (flow.yearEnd.mode === 'return' && flow.yearEnd.reopening) {
      const {reopening, closing, graduation} = flow.yearEnd;
      if (closing === graduation) add('2학기 수업 (겨울방학 후)', reopening, closing);
      else {
        add('2학기 수업 (겨울방학 후)', reopening, closing, '1~5학년');
        add('2학기 수업 (겨울방학 후)', reopening, graduation, '6학년');
      }
    }
    const ceremonies = ['openingCeremony','entrance','vacationCeremony','reopening','closingCeremony','graduation'];
    const events = plan.events.filter(event => ceremonies.includes(event.category) ||
      (event.category === 'yearEndBreak' && !(event.yearEndRole === 'finalBreak' && flow.yearEnd.mode === 'finish')) ||
      ['earlyFinish','afterFinish'].includes(event.yearRangeRole));
    events.forEach(eventRow);
    rows.sort((a,b) => a[1].localeCompare(b[1]));
    return [table('학기·방학·학년말 일정',view.year+'학년도',
      ['기간·행사', '시작일', '종료일', '대상'], [34,22,22,18], rows)];
  }

  const api = {calendar,monthlyTotals,weekly,basicAllocation,timetable,adjustments,ranges};
  globalThis.AcademicExportTables = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
