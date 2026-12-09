(() => {
  'use strict';

  const weekdays = ['월', '화', '수', '목', '금', '토', '일'];
  const missing = '미입력';

  function autonomyTermGoals(ctx) {
    const goals = {...ctx.allocation.autonomyTerm1Targets};
    for (const item of ctx.allocation.autonomy?.items || []) {
      const id = 'autonomy-' + item.groupId;
      if (ctx.allocation.targets?.[id] == null) goals[id] = null;
    }
    return goals;
  }

  function reportSubjects(ctx) {
    const used = ctx.summary.annual.subjects;
    const targets = ctx.allocation.targets || {};
    const first = {...ctx.cls.term1Targets, ...autonomyTermGoals(ctx)};
    const subjects = ctx.subjects.filter(s => !s.optional || used[s.id] || targets[s.id] != null || first[s.id] != null);
    for (const id of Object.keys(used)) {
      if (!subjects.some(s => s.id === id)) subjects.push({ id, name: id });
    }
    return subjects;
  }

  function subjectTable(ctx, subjects, showAllTerms = false) {
    const { annual, terms } = ctx.summary;
    const targets = ctx.allocation.targets || {};
    const firstGoals = {...ctx.cls.term1Targets, ...autonomyTermGoals(ctx)};
    const withTerms = showAllTerms || subjects.some(subject => Number.isSafeInteger(firstGoals[subject.id]));
    const measured = (planned, target) => [planned, target ?? missing, target == null ? '—' : planned - target];
    const rows = subjects.map(subject => {
      const id = subject.id;
      const target = targets[id], first = firstGoals[id];
      const hasBothGoals = Number.isSafeInteger(target) && Number.isSafeInteger(first);
      const second = hasBothGoals && target >= first ? target - first : null;
      const termPlans = terms.map(term => term.subjects[id] || 0);
      const termCells = withTerms ? [...measured(termPlans[0], first), ...measured(termPlans[1], second)] : termPlans;
      if (withTerms && hasBothGoals && first > target) termCells[4] = '목표 확인';
      return [subject.name, ...termCells, ...measured(annual.subjects[id] || 0, target)];
    });
    const headers = withTerms
      ? ['교과·과목', '1학기 편성', '1학기 목표', '1학기 차이', '2학기 편성', '2학기 목표', '2학기 차이', '연간 편성', '연간 목표', '연간 차이']
      : ['교과·과목', '1학기', '2학기', '연간 편성', '연간 목표', '편성 − 목표'];
    const totals = headers.slice(1).map((_, i) => {
      const values = rows.map(row => row[i + 1]);
      if (values.includes('목표 확인')) return '목표 확인';
      if (values.some(v => typeof v !== 'number')) return values.includes(missing) ? missing : '—';
      return values.reduce((a, b) => a + b, 0);
    });
    rows.push(['교과·창체 합계', ...totals]);
    const emptyTerms = withTerms ? [terms[0].unassigned, '—', '—', terms[1].unassigned, '—', '—'] :
      [terms[0].unassigned, terms[1].unassigned];
    rows.push(['미배정 교시', ...emptyTerms, annual.unassigned, '—', '—']);
    return { title: '교과별 시수표', headers, widths: headers.map((_, i) => i === 0 ? 28 : 13), rows };
  }

  function calendarTable(days) {
    const rows = [];
    let row;
    for (const day of days) {
      if (!row || day.weekday === 0) {
        row = Array(7).fill('');
        rows.push(row);
      }
      const title = Number(day.date.slice(5, 7)) + '/' + Number(day.date.slice(8)) + ' · ';
      row[day.weekday] = [title + (day.open ? day.lessons.length + '교시' : '휴업'),
        ...day.events.map(event => event.title)].join('\n');
    }
    return { title: '연간 학사일정', headers: weekdays, widths: [21, 21, 21, 21, 21, 18, 18], rows };
  }

  function monthlyTable(summary) {
    const row = (label, totals) => [label, totals.schoolDays, totals.periods - totals.unassigned,
      totals.unassigned, totals.periods];
    return { title: '월별 수업일수', headers: ['기간', '수업일수', '교과·창체 편성', '미배정 교시', '운영 교시'],
      widths: [18, 17, 20, 17, 17], rows: [
        ...Object.entries(summary.months).map(([month, totals]) => row(month, totals)),
        ...summary.terms.map((term, i) => row((i + 1) + '학기 합계', term)), row('연간 합계', summary.annual)
      ] };
  }

  function eventMode(event, grade) {
    if (event.type === 'length' && event.category === 'adjustmentPeriod') {
      const schedules = new Map();
      const grades = grade == null ? [...event.target].sort((a,b) => a-b) : [grade];
      for (const g of grades) {
        const byLength = new Map();
        (event.gradePeriods?.[g] || []).forEach((hours,i) => {
          if (!Number.isInteger(hours)) return;
          if (!byLength.has(hours)) byLength.set(hours, []);
          byLength.get(hours).push(weekdays[i]);
        });
        const schedule = [...byLength].map(([hours,days]) =>
          (days.length === 5 ? '월~금' : days.join('·')) + ' ' + hours + '교시').join(', ');
        if (!schedule) continue;
        if (!schedules.has(schedule)) schedules.set(schedule, []);
        schedules.get(schedule).push(g);
      }
      return [...schedules].map(([schedule,group]) => group.join('·') + '학년 ' + schedule).join('\n') || '조정기·단축기';
    }
    if (event.type === 'length' && event.delta != null) {
      return Math.abs(event.delta) + '차시 ' + (event.delta < 0 ? '감축' : '증배');
    }
    const labels = {closed:'휴업일', open:'수업일 지정', note:'일정 안내',
      length:event.periods+'교시 운영', weekday:weekdays[event.weekday]+'요일 시간표',
      replace:event.fromPeriod+'–'+event.toPeriod+'교시 대체'};
    return labels[event.type] || '일정 안내';
  }

  function eventTable(ctx) {
    const dayEvents = new Map();
    const names = new Map(ctx.subjects.map(s => [s.id, s.name]));
    for (const day of ctx.summary.days) {
      for (const event of day.events) {
        if (!dayEvents.has(event.id)) dayEvents.set(event.id, { event, assigned: new Map() });
      }
      for (const lesson of day.lessons) {
        for (const id of lesson.eventIds) {
          const info = dayEvents.get(id);
          if (info?.event.type !== 'replace' || !lesson.subjectId) continue;
          info.assigned.set(lesson.subjectId, (info.assigned.get(lesson.subjectId) || 0) + 1);
        }
      }
    }
    for (const event of ctx.plan.events || []) {
      if (event.category === 'adjustmentPeriod' && event.target.includes(ctx.cls.grade) && !dayEvents.has(event.id)) {
        dayEvents.set(event.id, {event, assigned:new Map()});
      }
    }
    const rows = Array.from(dayEvents.values(), ({ event, assigned }) => {
      const result = Array.from(assigned, ([id, count]) => (names.get(id) || id) + ' ' + count + '차시').join(', ');
      const target = event.scope === 'grades' ? [...event.target].sort((a,b)=>a-b).join('·') + '학년' :
        event.scope === 'grade' ? event.target + '학년' : event.scope === 'school' ? '전교' : ctx.cls.name;
      return [event.start, event.end || event.start, event.title, target, eventMode(event,ctx.cls.grade), result];
    });
    return { title: '행사별 시수 내역', headers: ['시작일', '종료일', '일정', '대상', '운영 방식', '해당 학년 배당'],
      widths: [15, 15, 25, 15, 20, 30], rows };
  }

  function teacherTable(ctx) {
    const totals = ctx.summary.annual.teachers;
    const teacherName = id => (ctx.plan.teachers || []).find(t => t.id === id)?.name || id;
    const rows = Object.entries(totals).map(([id, value]) => [teacherName(id),
      ...ctx.summary.terms.map(term => term.teachers[id] || 0), value]);
    return { title: '담당교사별 편성', headers: ['담당교사', '1학기', '2학기', '연간 편성'], widths: [26, 14, 14, 16], rows };
  }

  function schoolAutonomyTable(ctx) {
    const program = ctx.allocation.autonomy;
    if (!program || ctx.cls.grade < 3) return null;
    const groups = globalThis.AcademicCurriculum.get(ctx.cls.grade, ctx.year).groups;
    const rows = [];
    for (const term of [1, 2, 0]) {
      if (term && !program.enabledTerms.includes(term)) continue;
      const items = program.items.filter(item => item.term === term);
      const label = term ? term + '학기' : '학기 미지정';
      if (term && !items.length) rows.push([label, '—', '과목·활동 입력 대기', '—', '—']);
      for (const item of items) {
        const group = groups.find(group => group.id === item.groupId);
        rows.push([label, item.kind === 'subject' ? '과목' : '활동', item.name, group?.name ?? item.groupId, item.hours]);
      }
    }
    return rows.length ? {title:'학교자율시간 편성', headers:['학기','구분','과목·활동명','관련 교과(군)','배당 시수'],
      widths:[16,12,32,22,14], rows} : null;
  }

  function allocationTable(ctx) {
    if (ctx.band) {
      const result = globalThis.AcademicBandAllocation.evaluate(ctx.band);
      const years = ctx.band.years.map(entry => entry.year+'년 '+entry.grade+'학년');
      const status = {missing:'입력 대기', transition:'전환기 확인', under:'부족', over:'초과', within:'범위 내'};
      const rows = result.rows.map(row => [row.group.name, row.standard ?? '전환기 확인', row.goal ?? missing,
        ...row.years.map(entry => entry.offered ? entry.hours ?? missing : '미개설'),
        row.total ?? missing, row.remaining ?? missing, status[row.goalStatus]]);
      rows.push(['학년군 총시수', result.minimumTotal, result.goalTotal ?? missing,
        ...result.yearTotals.map(value => value ?? missing), result.total ?? missing, result.remaining ?? missing,
        result.goalStatus === 'within' ? '최소 충족' : status[result.goalStatus]]);
      return {title:'학년군 시간 배당',
        headers:['교과(군)','국가 기준','학교 2년 배당',...years,'학년군 합계','남은 배당','학교 배당 점검'],
        widths:[22,14,16,19,19,14,14,16], rows};
    }
    const curriculum = globalThis.AcademicCurriculum;
    const profile = curriculum.get(ctx.cls.grade, ctx.year);
    const result = curriculum.evaluate(profile, ctx.allocation.targets, ctx.allocation.companion);
    const statuses = { missing: '입력 대기', transition: '전환기 확인', within: '범위 내' };
    const rows = result.rows.map(row => {
      let status = statuses[row.status];
      if (row.status === 'under') status = (row.group.min - row.total) + '차시 부족';
      if (row.status === 'over') status = (row.total - row.group.max) + '차시 초과';
      return [row.group.name, row.status === 'transition' ? '전환기 확인' : row.group.hours, row.status === 'transition' ? '전환기 확인' : row.group.min + '–' + row.group.max,
        row.currentOffered ? (row.currentHours ?? missing) : '미개설',
        row.companionOffered ? (row.otherHours ?? missing) : '미개설', row.total ?? missing, status];
    });
    const totalStatus = result.totalStatus === 'within' ? '최소 충족' : result.totalStatus === 'under' ?
      (profile.minimumTotal - result.total) + '차시 부족' : statuses[result.totalStatus];
    rows.push(['학년군 총시수', profile.minimumTotal, '최소 ' + profile.minimumTotal,
      result.currentTotal ?? missing, result.companionTotal ?? missing, result.total ?? missing, totalStatus]);
    return { title: '학년군 시간 배당', headers: ['교과(군)', '국가 기준', '학년군 범위',
      profile.year + '년 ' + profile.grade + '학년', profile.companionYear + '년 ' + profile.companionGrade + '학년',
      '학년군 합계', '판정'], widths: [24, 13, 17, 20, 20, 16, 18], rows };
  }

  function build(ctx) {
    const subjects = reportSubjects(ctx);
    const teachers = teacherTable(ctx);
    const tables = [calendarTable(ctx.summary.days), monthlyTable(ctx.summary), subjectTable(ctx, subjects), eventTable(ctx), allocationTable(ctx)];
    const autonomy = schoolAutonomyTable(ctx);
    if (autonomy) tables.push(autonomy);
    if (teachers.rows.length) tables.push(teachers);
    const title = ctx.year + '학년도 ' + ctx.cls.name + ' 학사일정·시수';
    for (const table of tables) {
      table.sheetName = table.title;
      table.subtitle = title + (table.title === '교과별 시수표' && ctx.summary.annual.unassigned ? ' · 미배정 교시가 있어 차이는 잠정값입니다.' : '');
      if (table.title === '학년군 시간 배당') table.subtitle += ' · 2022 개정 교육과정 · 동일 학생의 두 학년도 학교 배당 합계 (차시)';
    }
    return { title, tables };
  }

  function trace(ctx, subjectId) {
    const records = [];
    for (const day of ctx.summary.days) {
      const count = Math.max(day.baseLessons.length, day.lessons.length, ...(day.impacts || []).map(entry => entry.period));
      for (let i = 0; i < count; i++) {
        const impact = day.impacts?.find(entry => entry.period === i+1 && entry.lesson?.subjectId === subjectId);
        const before = impact?.lesson || day.baseLessons[i], after = day.lessons[i];
        if (before?.subjectId !== subjectId && after?.subjectId !== subjectId) continue;
        const changes = before?.subjectId !== after?.subjectId || before?.teacherId !== after?.teacherId;
        const direct = after?.eventIds || [];
        const why = day.events.filter(event => direct.includes(event.id) ||
          (changes && ['closed', 'open', 'weekday', 'length'].includes(event.type)));
        let reason=[...new Set([impact?.reason,...why.map(e => e.title)].filter(Boolean))].join(' · ');
        if (!reason && (after?.kind === 'visit' || after?.kind === 'rotation')) reason = after.title || '기간 수업';
        if (!reason && after?.kind === 'weekly') reason = '전담시간표';
        if (!reason && changes) {
          if (day.hoursSource==='grade') reason='학년별 기본 주간 시수';
          if (day.hoursSource==='week') reason='해당 주의 학년별 시수';
        }
        records.push({ date: day.date, period: i + 1, before, after, changes,
          reason: reason || '기본시간표' });
      }
    }
    return records;
  }

  function gridHtml(table, escape, firstCell) {
    const heads = table.headers.map(header => '<th scope="col">' + escape(header) + '</th>').join('');
    const rows = table.rows.map((row, i) => '<tr>' + row.map((cell, col) => {
      const text = escape(cell).replaceAll('\n', '<br>');
      return col === 0 ? '<th scope="row">' + (firstCell ? firstCell(text, i) : text) + '</th>' : '<td>' + text + '</td>';
    }).join('') + '</tr>').join('');
    return '<div class="table-scroll"><table class="data-table"><thead><tr>' + heads + '</tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  function showTrace(ctx, subject, term) {
    const { host, escape } = ctx;
    const detail = host.querySelector('#subject-trace');
    const list = trace(ctx, subject.id).filter(record=>!term || (record.date < ctx.plan.secondTerm ? 1 : 2)===term);
    const changes = list.filter(row => row.changes).length;
    const label = lesson => {
      if (!lesson) return '수업 없음';
      const name = lesson.subjectName || ctx.subjects.find(s => s.id === lesson.subjectId)?.name || lesson.subjectId || '미배정';
      const teacher = (ctx.plan.teachers || []).find(t => t.id === lesson.teacherId)?.name || lesson.teacherId;
      return teacher ? name + ' · ' + teacher : name;
    };
    const draw = changedOnly => {
      const records = changedOnly ? list.filter(item => item.changes) : list;
      detail.hidden = false;
      detail.innerHTML = '<div class="panel-heading"><h3 tabindex="-1">' + (term ? term+'학기 ' : '연간 ') + escape(subject.name) +
        ' 편성 근거</h3><label><input type="checkbox" data-changes ' + (changedOnly ? 'checked' : '') +
        '> 변경된 교시만 보기 (' + changes + ')</label></div>' +
        (records.length ? gridHtml({ headers: ['날짜', '교시', '기본시간표', '최종 편성', '반영한 일정'],
          rows: records.map(r => [r.date, r.period, label(r.before), label(r.after), r.reason]) }, escape,
          (date, i) => '<button type="button" class="link-btn" data-date="' + records[i].date + '">' + date + '</button>')
          : '<p class="hint">해당하는 교시가 없습니다.</p>');
      detail.querySelector('[data-changes]').onchange = e => {draw(e.target.checked);detail.querySelector('[data-changes]').focus();};
      detail.querySelectorAll('[data-date]').forEach(button => {
        button.onclick = () => ctx.openDate(button.dataset.date);
      });
    };
    draw(changes > 0);
    detail.querySelector('h3').focus();
  }

  function editTermGoals(ctx, subjects) {
    const { escape } = ctx, annual = ctx.allocation.targets || {}, automatic = autonomyTermGoals(ctx);
    const first = {...ctx.cls.term1Targets, ...automatic};
    const body = ctx.modal('학기 목표 입력', '<form><p class="hint">' + escape(ctx.cls.name) +
      '의 1학기 목표를 입력하면 연간 목표에서 남은 시수가 2학기 목표가 됩니다. 비워 두면 학기 목표를 생략합니다.</p>' +
      (Object.keys(automatic).length ? '<p class="hint">학교자율시간 학기 목표는 등록한 과목·활동 시수로 계산합니다.</p>' : '') +
      '<div class="table-scroll"><table class="data-table"><thead><tr><th>과목</th><th>연간 목표</th><th>1학기 목표</th><th>2학기 목표</th></tr></thead><tbody>' +
      subjects.map((s, i) => '<tr><th scope="row">' + escape(s.name) + '</th><td>' + escape(annual[s.id] ?? missing) +
        '</td><td><input style="width:6ch" type="number" min="0" step="1" data-first="' + i +
        '"' + (Object.hasOwn(automatic,s.id) ? ' readonly' : '') + ' aria-label="' + escape(s.name) +
        ' 1학기 목표" value="' + escape(first[s.id] ?? '') + '"></td><td data-second></td></tr>').join('') +
      '</tbody></table></div><div class="button-row"><button class="primary-btn" type="submit">학기 목표 저장</button></div></form>');
    const inputs = [...body.querySelectorAll('[data-first]')];
    const checked = {...ctx.cls.term1Targets};
    const update = input => {
      const id = subjects[Number(input.dataset.first)].id, goal = annual[id];
      const hours = input.value === '' ? null : Number(input.value);
      input.setCustomValidity('');
      if (input.readOnly) {
        input.closest('tr').querySelector('[data-second]').textContent = goal == null || hours == null ? '—' : goal - hours;
        return;
      }
      if (hours == null) delete checked[id];
      else if (!Number.isSafeInteger(hours) || hours < 0) input.setCustomValidity('0 이상의 정수를 입력하세요.');
      else if (Number.isSafeInteger(goal) && hours > goal) input.setCustomValidity('1학기 목표가 연간 목표를 초과합니다.');
      else checked[id] = hours;
      input.closest('tr').querySelector('[data-second]').textContent =
        Number.isSafeInteger(goal) && hours != null && input.validity.valid ? goal - hours : '—';
    };
    inputs.forEach(input => { update(input); input.oninput = () => update(input); });
    body.querySelector('form').onsubmit = event => {
      event.preventDefault();
      ctx.cls.term1Targets = checked;
      ctx.close();
      ctx.onChange();
    };
  }

  const periodLabels = ['연간','1학기','2학기'];
  function periodSubjectTable(ctx, term=0, subjects=reportSubjects(ctx), main=subjectTable(ctx,subjects,true)) {
    const label=periodLabels[term], start=[7,1,4][term];
    const groups=new Map(AcademicBandAllocation.evaluate(ctx.band).rows.map(row=>[row.id,row]));
    const title=ctx.cls.name+' '+label+' 교과별 시수표';
    return {title,sheetName:title,subtitle:ctx.year+'학년도 · '+ctx.cls.name+' · '+label+' · 단위 차시',widths:[24,30,15,15,17],
      headers:['교과·과목','학년군 2년 배당',label+' 목표',label+' 편성','편성 − 목표'],
      rows:main.rows.map((row,index)=>{
        const group=groups.get(subjects[index]?.groupId);
        const groupGoal=group ? group.group.name+' · '+(group.goal==null ? missing : group.goal+'차시') : '—';
        return [row[0],groupGoal,row[start+1],row[start],row[start+2]];
      })};
  }
  function render(ctx) {
    const { host, escape } = ctx;
    const subjects = reportSubjects(ctx), main = subjectTable(ctx, subjects, true), teachers = teacherTable(ctx);
    const autonomy = schoolAutonomyTable(ctx);
    const canAddAutonomy=!ctx.classProjection && ctx.grade>=3 && ctx.band.years.some(entry=>entry.grade===ctx.grade && entry.profile.applicable);
    const adjustments = (ctx.plan.events || []).filter(e => e.category === 'adjustmentPeriod' && e.target.includes(ctx.cls.grade))
      .sort((a,b) => a.start.localeCompare(b.start));
    const adjustmentRows = adjustments.map(e => [e.title, e.start, e.end || e.start, eventMode(e,ctx.cls.grade)]);
    const shortfall = ctx.summary.annual.unassigned;
    const pending = shortfall ? '<aside class="unassigned-help"><strong>미배정 ' + shortfall + '교시 · 수업 반영이 필요합니다</strong>' +
      '<p>요일별 교시 수만 입력한 칸은 미배정으로 집계됩니다. 교과 목표를 입력해도 수업이 자동 배정되지는 않습니다. 전담 수업을 배정·적용하거나 학사일정에서 교과를 반영한 수업을 등록하세요.</p>' +
      '<div class="button-row"><a class="soft-btn" href="generator.html?year='+ctx.year+'">전담 수업 배정·적용</a><a class="soft-btn" href="#calendar">학사일정에 수업 등록</a></div></aside>' : '';
    const review = main.rows.some(row => row.includes('목표 확인')) ?
      '<p class="error">현재 연간 목표보다 큰 1학기 목표가 있습니다. 학기 목표를 확인하세요.</p>' : '';
    let term = ctx.reportTerm || 0;
    function drawHours() {
      const table=periodSubjectTable(ctx,term,subjects,main);
      host.querySelector('[data-hours-table]').innerHTML=gridHtml(table,escape,(name,i)=>{
        if (i>=subjects.length) return name;
        return '<button type="button" class="link-btn" data-subject="'+i+'" aria-controls="subject-trace">'+name+'</button>';
      });
      host.querySelectorAll('[data-subject]').forEach(button=>{
        button.onclick=()=>showTrace(ctx,subjects[Number(button.dataset.subject)],term);
      });
      host.querySelectorAll('[data-hours-term]').forEach(button=>button.setAttribute('aria-pressed',String(Number(button.dataset.hoursTerm)===term)));
      host.querySelector('#subject-trace').hidden=true;
    }
    host.innerHTML = '<section class="workspace-card"><div class="panel-heading"><div><h2>' + ctx.year+'학년도 '+escape(ctx.cls.name) + ' 교과별 시수표</h2>' +
      '<p class="hint">학년군 배당은 교과군 전체의 2년 목표입니다. 과목을 선택하면 해당 기간의 날짜별 편성 근거를 엽니다.</p></div>' +
      '<div class="button-row">'+(canAddAutonomy ? '<button type="button" class="soft-btn" data-add-autonomy>학교자율시간 추가</button>' : '') +
      (ctx.classProjection ? '' : '<button type="button" class="soft-btn" data-term-goals>학기 목표 입력</button>') +
      '<a class="soft-btn" href="#allocation" data-band-link>학년군 배당 설정</a></div></div>' + pending + review +
      '<div class="hours-terms" role="group" aria-label="시수표 기간">'+periodLabels.map((label,i)=>'<button type="button" data-hours-term="'+i+'">'+label+'</button>').join('')+'</div><div data-hours-table></div></section>' +
      '<section class="workspace-card" id="subject-trace" hidden></section>' +
      (autonomy ? '<section class="workspace-card"><h2>학교자율시간 편성</h2>' + gridHtml(autonomy, escape) + '</section>' : '') +
      (adjustmentRows.length ? '<details class="workspace-card"><summary>조정기·단축기</summary>' +
        gridHtml({headers:['일정','시작일','종료일','요일별 운영 교시'],rows:adjustmentRows},escape) + '</details>' : '') +
      '<details class="workspace-card"><summary>월별 수업일수와 시수</summary>' +
      gridHtml(monthlyTable(ctx.summary), escape) + '</details>' +
      (teachers.rows.length ? '<details class="workspace-card"><summary>담당교사별 편성</summary>' +
        gridHtml(teachers, escape) + '</details>' : '');
    drawHours();
    host.querySelectorAll('[data-hours-term]').forEach(button => {
      button.onclick = () => {term=Number(button.dataset.hoursTerm);ctx.selectReportTerm(term);drawHours();};
    });
    const goalsButton=host.querySelector('[data-term-goals]');
    if (goalsButton) goalsButton.onclick = () => editTermGoals(ctx, subjects);
    const autonomyButton=host.querySelector('[data-add-autonomy]');
    if (autonomyButton) autonomyButton.onclick = () => ctx.addAutonomy(term);
    if (ctx.selectBand) host.querySelector('[data-band-link]').addEventListener('click', () => ctx.selectBand());
  }

  function curriculumTables(ctx) {
    return [subjectTable(ctx, reportSubjects(ctx)), allocationTable(ctx), schoolAutonomyTable(ctx)].filter(Boolean).map(table => ({
      ...table, title:ctx.cls.name+' '+table.title, sheetName:ctx.cls.name+' '+table.title,
      subtitle:ctx.year+'학년도 · '+({'학년군 시간 배당':'2022 개정 교육과정 · 동일 학생의 두 학년도 배당 합계',
        '학교자율시간 편성':'운영 학기와 과목·활동별 배당 시수'}[table.title] || '교과와 창의적 체험활동 편성 시수')
    }));
  }

  function gradeDocumentTable(ctx, type) {
    let table;
    if(type==='subjects') table=subjectTable(ctx,reportSubjects(ctx));
    if(type==='days') table=monthlyTable(ctx.summary);
    if(type==='events') table=eventTable(ctx);
    if(type==='autonomy') table=schoolAutonomyTable(ctx) || {
      title:'학교자율시간 편성 · 작성용 서식', headers:['학기','구분','과목·활동명','관련 교과(군)','배당 시수'],
      widths:[14,14,30,22,14], rows:[['','','','','']]
    };
    const title=ctx.cls.name+' '+table.title;
    return {...table,title,sheetName:title,subtitle:ctx.year+'학년도'+
      (type==='subjects' && ctx.summary.annual.unassigned ? ' · 미배정 '+ctx.summary.annual.unassigned+'교시' : '')};
  }

  function eventPeriodTable(ctx) {
    const names=new Map(ctx.subjects.map(s=>[s.id,s.name]));
    const records=[];
    let lastPeriod=0;
    for(const day of ctx.summary.days) {
      for(const event of day.events.filter(item=>item.type==='replace')) {
        const periods=day.lessons.filter(lesson=>lesson.eventIds.includes(event.id));
        if(!periods.length) continue;
        lastPeriod=Math.max(lastPeriod,periods.at(-1).period);
        records.push({title:event.title,date:day.date,periods});
      }
    }
    if(!records.length) return null;
    const slots=Array.from({length:lastPeriod},(_,i)=>i+1);
    const title=ctx.cls.name+' 행사별 교시 배당';
    return {title,sheetName:title,subtitle:ctx.year+'학년도 · 행사에 배정한 교과 및 창의적 체험활동',
      headers:['교육활동','날짜',...slots.map(n=>n+'교시'),'계'],
      widths:[24,15,...slots.map(()=>13),8],
      rows:records.map(record=>{
        const values=new Map(record.periods.map(p=>[p.period,names.get(p.subjectId) || p.subjectId || '미배정']));
        return [record.title,record.date,...slots.map(n=>values.get(n) ?? ''),record.periods.length];
      })};
  }

  function bandGoalTable(state) {
    const result=globalThis.AcademicBandAllocation.evaluate(state);
    const grade=state.years[0].grade;
    const names=state.years.map(y=>y.year+'년 '+y.grade+'학년');
    const title=state.firstYear+'학년도 '+grade+'학년의 2년 시수 배당';
    const difference=(goal,standard)=>goal==null || standard==null ? '—' : goal-standard;
    const rows=result.rows.map(row=>[row.group.name,row.standard ?? '전환기 확인',row.goal ?? missing,
      difference(row.goal,row.standard),...row.years.map(y=>y.offered ? y.hours ?? missing : '미개설'),row.total ?? missing]);
    rows.push(['학년군 총시수',result.minimumTotal,result.goalTotal ?? missing,difference(result.goalTotal,result.minimumTotal),
      ...result.yearTotals.map(n=>n ?? missing),result.total ?? missing]);
    return {title,sheetName:title,subtitle:names.join(' → ')+' · 증감은 학교 2년 배당과 국가 기준의 차이입니다. 단위는 차시입니다.',
      headers:['교과(군)','국가 기준','학교 2년 배당','증감',...names,'편성 합계'],widths:[24,13,15,11,19,19,13],rows};
  }

  function threeYearTable(year, states) {
    const results = states.map(state => globalThis.AcademicBandAllocation.evaluate(state));
    const byGroup = results.map(result => new Map(result.rows.map(row => [row.id, row])));
    const ids = new Set([...byGroup[1].keys(), ...byGroup[0].keys()]);
    const years = states.flatMap(state => state.years);
    const lower = states[0].firstGrade, upper = lower + 1;
    const absent = '미개설', inactive = '미편성';
    const reference = (standard, goal) => (standard ?? '전환기 확인') + ' / ' + (goal ?? missing);
    const rows = [];
    function subjectTotal(pair) {
      if (pair.includes(missing)) return missing;
      const entered = pair.filter(Number.isSafeInteger);
      if (entered.length) return entered.reduce((a,b) => a+b, 0);
      return pair.includes(inactive) ? inactive : absent;
    }
    for (const id of ids) {
      const groups = byGroup.map(map => map.get(id));
      const annual = groups.flatMap(group => group ? group.years : [null, null]);
      const subjects = new Map();
      for (const part of annual) {
        for (const subject of part?.subjects || []) {
          if (!subject.optional || years.some(entry => entry.targets[subject.id] != null)) subjects.set(subject.id, subject);
        }
      }
      const name = (groups[1] || groups[0]).group.name;
      const detail = subjects.size > 1 || annual.some(part => part?.source === 'legacy');
      rows.push([detail ? name+' · 교과군 합계' : name,
        ...annual.map(part => part?.offered ? part.hours ?? missing : absent),
        ...groups.map(group => group ? group.total ?? missing : absent),
        ...groups.map(group => group ? reference(group.standard,group.goal) : absent)]);
      if (!detail) continue;
      for (const subject of subjects.values()) {
        const values = annual.map((part,i) => {
          if (!part?.subjects.some(s => s.id === subject.id)) return absent;
          return years[i].targets[subject.id] ?? (subject.optional ? inactive : missing);
        });
        rows.push([subject.name, ...values, subjectTotal(values.slice(0,2)), subjectTotal(values.slice(2)), '—', '—']);
      }
    }
    rows.push(['학년군 총시수', ...results.flatMap(result => result.yearTotals.map(value => value ?? missing)),
      ...results.map(result => result.total ?? missing),
      ...results.map(result => reference(result.minimumTotal, result.goalTotal))]);
    const title = lower+'~'+upper+'학년군 전해·당해·내년 시간 배당';
    const terms = ['전해','당해','당해','내년'];
    return {title, sheetName:title, subtitle:year+'학년도 기준 · 당해 '+upper+'학년은 전해와 당해, 당해 '+lower+'학년은 당해와 내년의 배당을 합산합니다. (차시)',
      headers:['교과(군)·과목', ...years.map((entry,i) => terms[i]+' '+entry.year+'년 '+entry.grade+'학년'),
        '당해 '+upper+'학년 2년 합계','당해 '+lower+'학년 2년 합계',
        '당해 '+upper+'학년 국가 기준 / 학교 목표','당해 '+lower+'학년 국가 기준 / 학교 목표'],
      widths:[26,17,17,17,17,16,16,21,21], rows};
  }

  function printData(report, host, escape) {
    const display = value => escape(String(value ?? '')).replaceAll('\n','<br>');
    function officeTable(table, index) {
      const office = table.office;
      const layout = AcademicOfficeLayout.grid(table);
      const continuation = index > 0 && office.continuePage;
      const section = 'print-section office-form office-' + (office.orientation === 'landscape' ? 'landscape' : 'portrait');
      const rowHtml = (row,header) => '<tr>'+row.map(cell => {
        const tag = header ? 'th' : 'td';
        const scope = header ? ' scope="'+(cell.colSpan > 1 ? 'colgroup' : 'col')+'"' : '';
        const cellRole = cell.role || (typeof cell.text === 'number' ? 'center' : '');
        const role = cellRole ? ' class="office-'+escape(cellRole)+'"' : '';
        return '<'+tag+scope+role+' colspan="'+cell.colSpan+'" rowspan="'+cell.rowSpan+'">'+display(cell.text)+'</'+tag+'>';
      }).join('')+'</tr>';
      const widths = table.widths || table.headers.map(() => 1);
      const total = widths.reduce((a,b) => a+b,0);
      const cols = widths.map(w=>'<col style="width:'+100*w/total+'%">').join('');
      return '<section class="'+section+(continuation || office.flow ? ' office-continuation' : '')+'">'+
        (office.caption && !continuation ? '<h2 class="office-caption">'+display(office.caption)+'</h2>' : '')+
        (office.banner && !continuation ? '<div class="office-banner">'+display(office.banner)+'</div>' : '')+
        '<h3>'+display(table.title)+'</h3>'+(table.subtitle && !continuation ? '<p>'+display(table.subtitle)+'</p>' : '')+
        '<div class="table-scroll"><table><colgroup>'+cols+'</colgroup><thead>'+layout.headers.map(row=>rowHtml(row,true)).join('')+
        '</thead><tbody>'+layout.body.map(row=>rowHtml(row,false)).join('')+'</tbody></table></div></section>';
    }
    host.innerHTML = report.tables.map((table,index) => table.office ? officeTable(table,index) :
      '<section class="print-section"><h2>'+escape(table.title)+'</h2><p>'+escape(table.subtitle)+'</p>'+
      gridHtml(table, escape)+'</section>').join('');
  }

  function downloadBlob(blob,filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    try { link.click(); } finally {
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    }
  }
  function downloadData(report, format) {
    const writer = format === 'xlsx' ? globalThis.TimetableXlsx : globalThis.TimetableHwpx;
    downloadBlob(writer.create(report),report.title+'.'+format);
  }

  globalThis.AcademicReport = { render, build, trace, eventMode, curriculumTables, gradeDocumentTable, periodSubjectTable, eventPeriodTable,
    bandGoalTable, threeYearTable, downloadBlob, downloadData, printData };
})();
