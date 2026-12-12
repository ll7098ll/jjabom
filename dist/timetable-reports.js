(() => {
  'use strict';

  const E = globalThis.AcademicEngine || require('./academic-engine.js');
  const V = globalThis.TimetableVisits || require('./visits.js');
  const I = globalThis.IntegratedSchedule || require('./integrated-schedule.js');
  const classReport = globalThis.AcademicClassReport || require('./academic-class-report.js');
  const names = list => new Map((list || []).map(item => [item.id,item.name]));
  const hours = list => list.reduce((sum,row) => sum + row.hours,0);

  function table(ctx,id,title,headers,widths,rows,note,office = {}) {
    const prefix = [ctx.year && ctx.year+'학년도',ctx.term+'학기'].filter(Boolean).join(' ');
    return {id,title:prefix+' '+title,sheetName:title,
      subtitle:[ctx.schoolName || (!ctx.plan && '학교 미연결'),ctx.status,note].filter(Boolean).join(' · '),
      headers,widths,rows,office:{standalone:true,orientation:'portrait',labelCols:[0],...office}};
  }

  function groupBy(list,key) {
    const groups = new Map();
    for (const item of list) {
      if (!groups.has(item[key])) groups.set(item[key],[]);
      groups.get(item[key]).push(item);
    }
    return groups;
  }

  function assignments(ctx) {
    const {model} = ctx;
    if (!model.requirements?.length) return [];
    const subjects = names(model.subjects), classes = names(model.classes);
    const byTeacher = groupBy(model.requirements,'teacherId');
    const rows = [];
    for (const teacher of model.teachers) {
      const list = byTeacher.get(teacher.id);
      if (!list) continue;
      const courses = [...groupBy(list,'subjectId')].map(([id,items]) => subjects.get(id)+' ('+hours(items)+')');
      const ids = [...new Set(list.map(row => row.classId))];
      rows.push([teacher.name,courses.join('\n'),ids.map(id => classes.get(id)).join(', '),
        ids.length,hours(list),teacher.maxWeeklyHours ?? '—']);
    }
    rows.push(['합계','','','',hours(model.requirements),'']);
    return [table(ctx,'assignments','전담교사별 주당 시수 총괄표',
      ['담당 교사','담당 과목(주당 차시)','담당 학급','학급 수','주당 합계','주당 상한'],[17,26,48,12,14,14],rows,
      '기본 주간 배정 기준 · 기간·순환 수업 제외',
      {orientation:'landscape',totalRows:[rows.length-1],totalCols:[4],centerCols:[5]})];
  }

  function classAssignments(ctx) {
    const {model} = ctx;
    if (!model.requirements?.length) return [];
    const subjects = names(model.subjects), teachers = names(model.teachers), rooms = names(model.rooms);
    const byClass = groupBy(model.requirements,'classId');
    const location = ctx.showLocations !== false && model.requirements.some(row => row.roomId);
    const headers = ['학급','전담 교과','담당 교사',...(location ? ['특별실'] : []),'편성 방식','주당 차시','학급 합계'];
    const widths = [19,21,18,...(location ? [20] : []),20,14,14];
    const rows = [], merges = [];
    for (const cls of model.classes) {
      const list = byClass.get(cls.id);
      if (!list) continue;
      if (list.length > 1) {
        for (const col of [0,headers.length-1]) merges.push({row:rows.length,col,rowSpan:list.length});
      }
      list.forEach((item,i) => rows.push([i ? '' : cls.name,subjects.get(item.subjectId),teachers.get(item.teacherId),
        ...(location ? [rooms.get(item.roomId) || '—'] : []),item.consecutive ? '2차시씩 연속' : '1차시씩',
        item.hours,i ? '' : hours(list)]));
    }
    return [table(ctx,'classAssignments','학급별 전담교과 배정표',headers,widths,rows,
      '기본 주간 배정 기준 · 기간·순환 수업 제외',
      {orientation:'landscape',merges,totalCols:[headers.length-1],centerCols:[1,2,3,4]})];
  }

  function semesterDates({plan,year,term}) {
    if (!plan || !year) return null;
    const bounds = E.bounds(year);
    return Number(term) === 1 ? {start:bounds.start,end:V.shiftDate(plan.secondTerm,-1)} :
      {start:plan.secondTerm,end:bounds.end};
  }

  function visits(ctx) {
    const {model} = ctx;
    if (!model.visits?.length) return [];
    const teachers = names(model.teachers), rooms = names(model.rooms);
    const classes = new Map(model.classes.map(cls => [cls.id,cls]));
    const location = ctx.showLocations !== false && model.visits.some(visit => visit.roomId);
    const range = semesterDates(ctx);
    const projection = range && I.createProjector(ctx);
    const sessions = [];
    // Rotation sessions are already materialized as visits. Their original targets are not extra lessons.
    for (const visit of model.visits) {
      const start = range && range.start > visit.start ? range.start : visit.start;
      const end = range && range.end < visit.end ? range.end : visit.end;
      const first = V.firstDate({...visit,start,end});
      if (!first) continue;
      if (!projection) {
        sessions.push({date:first,visit});
        continue;
      }
      const cls = classes.get(visit.classId);
      for (let date = first; date && date <= end; date = V.shiftDate(date,7)) {
        const day = projection.resolveDay(cls,date);
        const impact = day.impacts.find(change => change.lesson.visitId === visit.id);
        sessions.push({date,visit,status:impact?.reason || '편성'});
      }
    }
    if (!sessions.length) return [];
    sessions.sort((a,b) => a.date.localeCompare(b.date) || a.visit.slot-b.visit.slot);
    const rows = sessions.map(({date,visit,status}) => {
      const repeat = !projection && visit.start !== visit.end;
      const day = '월화수목금'[Math.floor(visit.slot/8)];
      return [repeat ? visit.start+' ~ '+visit.end : date,(repeat ? '매주 ' : '')+day+' '+(visit.slot%8+1)+'교시',
        visit.rotationId ? '순환' : '기간',visit.title,classes.get(visit.classId).name,
        teachers.get(visit.teacherId),visit.role,...(location ? [rooms.get(visit.roomId) || '—'] : []),
        ...(projection ? [status] : [])];
    });
    return [table(ctx,'visits','기간·순환 수업 운영 일정표',
      [projection ? '수업일' : '기간 또는 수업일','요일·교시','구분','수업명','학급','담당자','역할',
        ...(location ? ['특별실'] : []),...(projection ? ['편성 결과'] : [])],
      [20,16,9,22,17,14,14,...(location ? [15] : []),...(projection ? [23] : [])],rows,
      projection ? '학사일정에 따른 제외 사유 포함' : '등록한 수업 기간과 요일 기준',
      {orientation:'landscape',centerCols:[1,2,4,5,6]})];
  }

  function semester(ctx) {
    const range = semesterDates(ctx);
    if (!range) return [];
    const {model,plan,term} = ctx;
    const dates = E.datesBetween(range.start,range.end);
    const projector = I.createProjector(ctx);
    const workload = new Map(), classes = [], subjects = [];
    const daysByClass = new Map();
    for (const cls of model.classes) {
      const days = dates.map(date => projector.resolveDay(cls,date));
      daysByClass.set(cls.id,days);
      const courses = new Map();
      let total = 0, specialist = 0, removed = 0;
      for (const day of days) {
        total += day.lessons.length;
        for (const lesson of day.lessons) {
          if (!lesson.requirementId && !lesson.visitId) continue;
          specialist++;
          const label = lesson.subjectId && lesson.subjectName || '교과 미지정';
          courses.set(label,(courses.get(label) || 0)+1);
          if (lesson.teacherId) workload.set(lesson.teacherId,(workload.get(lesson.teacherId) || 0)+1);
        }
        removed += day.impacts.filter(({lesson,code}) => code !== 'weekday-added' && (lesson.requirementId || lesson.visitId)).length;
      }
      classes.push([cls.name,total,specialist,removed]);
      for (const [label,count] of courses) subjects.push([cls.name,label,count]);
    }
    const teachers = model.teachers.map(t => [t.name,workload.get(t.id) || 0]);
    // Share the academic report's date/period deduplication for rooms used by several classes at once.
    const resources = classReport.resourceTable({plan:{...plan,schoolClasses:model.classes},rooms:model.rooms,
      getProjector:() => ({summarize:cls => ({days:daysByClass.get(cls.id)})})});
    const rooms = resources.rows.filter(row => row[0] === '특별실').map(row => [row[1],row[Number(term)+1]]);
    const period = range.start+' ~ '+range.end+(ctx.result?.ok === false ? ' · 기본 주간표 미편성' : '');
    return [
      table(ctx,'semester-classes','학급별 학기 시수',['학급','총 운영','전담·기간·순환 수업','휴업·대체 등 제외'],
        [21,16,29,24],classes,period+' · 전담 시수는 총 운영 시수에 포함',{totalCols:[2]}),
      table(ctx,'semester-subjects','학급별 전담 교과 시수',['학급','반영 교과','차시'],
        [25,39,17],subjects,period),
      table(ctx,'semester-teachers','교사·강사별 학기 담당 시수',['담당 교사·강사','학기 담당 차시'],
        [45,29],teachers,period+' · 전담·기간·순환 수업 기준'),
      table(ctx,'semester-rooms','특별실별 학기 사용 시수',['특별실','학기 사용 차시'],
        [45,29],rooms,period+' · 학급 수업 기준 · 같은 교시의 동시 사용은 1차시로 집계')
    ];
  }

  const api = {assignments,classAssignments,visits,semester};
  globalThis.TimetableReports = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
