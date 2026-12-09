(() => {
  'use strict';

  const grades = [1,2,3,4,5,6];
  const areas = ['자율·자치활동','동아리 활동','진로 활동'];
  const gradeName = grade => grade+'학년';
  const lessonKey = (grade,date,period) => [grade,date,period].join('/');
  const gradeScopes = ['전교','1~2학년','3~4학년','5~6학년',...grades.map(gradeName)];
  const scopeGrades = [grades,[1,2],[3,4],[5,6],...grades.map(grade => [grade])];
  const entries = (view, type) => view.plan.documentDetails?.[type] || [];
  const dateLabel = date => date.slice(5).split('-').map(Number).join('.')+'.';
  const dateRange = (start,end) => dateLabel(start)+(end && end!==start ? '~'+dateLabel(end) : '');

  function formTable(view,title,headers,widths,rows,office = {},note = '') {
    const subtitle = [view.schoolName,view.year+'학년도',note].filter(Boolean).join(' · ');
    return {title,sheetName:title,subtitle,headers,widths,rows:rows.length ? rows : [headers.map(()=>'')],
      office:{standalone:true,orientation:'portrait',...office}};
  }

  function creativeIndex(view) {
    return new Map(entries(view,'creative').map(row => [lessonKey(row.grade,row.date,row.period),row]));
  }

  function weekly(view, grade, term) {
    const weeks = AcademicOfficeCalendar.gradeWeeks(view,grade);
    const creative = creativeIndex(view);
    const counts = weeks.map(semester => semester.map(week => {
      const subjects = new Map();
      let days = 0;
      for (const day of week.dates) {
        days += Number(day.open);
        for (const lesson of day.lessons) {
          const id = lesson.subjectId === 'creative' ?
            creative.get(lessonKey(grade,day.date,lesson.period))?.area || 'creative' : lesson.subjectId || '';
          subjects.set(id,(subjects.get(id) || 0)+1);
        }
      }
      return {...week,subjects,days};
    }));
    const used = new Set(counts.flat().flatMap(week => [...week.subjects.keys()]));
    const curriculum = AcademicCurriculum.get(grade,view.year).subjects;
    const known = new Set(curriculum.map(subject => subject.id));
    const teaching = curriculum.filter(subject => subject.id !== 'creative' && (!subject.optional || used.has(subject.id)));
    for (const id of used) if (id && !known.has(id) && !areas.includes(id)) teaching.push({id,name:id});
    const activity = areas.some(area => used.has(area)) ?
      [...areas.map(area => ({id:area,name:area})),{id:'creative',name:'영역 미지정'}] : [{id:'creative',name:'창체'}];
    const subjects = [...teaching,...activity,{id:'',name:'미배정'}];
    const headers = ['주','기간','수업일수',...subjects.map(subject => subject.name),'주계','행사·비고'];
    const headerRows = [[{text:'주',rowSpan:2},{text:'기간',rowSpan:2},{text:'수업일수',rowSpan:2},
      {text:'교과',colSpan:teaching.length},{text:'창의적 체험활동',colSpan:activity.length},
      {text:'미배정',rowSpan:2},{text:'계',rowSpan:2},{text:'행사·비고',rowSpan:2}],
      [...teaching,...activity].map(subject => subject.name)];
    const subtotal = (label,selected) => {
      const sums = subjects.map(subject => selected.reduce((n,week) => n+(week.subjects.get(subject.id) || 0),0));
      return [label,'',selected.reduce((n,week) => n+week.days,0),...sums,sums.reduce((a,b)=>a+b,0),''];
    };
    return counts.flatMap((semester,i) => {
      if (term && i+1 !== term) return [];
      const rows = semester.map(week => [week.number,dateRange(week.from,week.until),week.days,
        ...subjects.map(subject => week.subjects.get(subject.id) || 0),
        [...week.subjects.values()].reduce((a,b)=>a+b,0),week.notes]);
      rows.push(subtotal((i+1)+'학기 소계',semester));
      if (term || i===1) rows.push(subtotal('연간 총계',counts.flat()));
      const totalRows = rows.flatMap((row,index) => typeof row[0] === 'string' ? [index] : []);
      return [formTable(view,gradeName(grade)+' '+(i+1)+'학기 주간 시수 확보 계획',headers,
        [6,12,8,...subjects.map(()=>6),7,26],rows,{
          orientation:'landscape',headerRows,totalRows,
          merges:totalRows.map(row => ({row,col:0,colSpan:2})),
          centerCols:headers.slice(0,-1).map((_,index)=>index)
        },'수업일수(일) · 시수(차시)')];
    });
  }

  function bell(view) {
    const byLabel = new Map();
    for (const row of entries(view,'bell')) {
      if (!byLabel.has(row.label)) byLabel.set(row.label,grades.map(()=>''));
      const times = byLabel.get(row.label);
      scopeGrades[row.scope]?.forEach(grade => {times[grade-1]=row.start+'~'+row.end;});
    }
    const merges = [];
    const rows = [...byLabel].map(([label,times],row) => {
      for (let start=0,end=0; start<times.length; start=end) {
        end=start+1;
        while (end<times.length && times[end]===times[start]) end++;
        if (end-start>1) {
          merges.push({row,col:start+1,colSpan:end-start});
          times.fill('',start+1,end);
        }
      }
      return [label,...times];
    });
    return formTable(view,'일일 교육활동 시정표',['구분',...grades.map(gradeName)],[19,15,15,15,15,15,15],rows,
      {merges,labelCols:[0],centerCols:[1,2,3,4,5,6]});
  }

  function currentLesson(view,row) {
    return view.school.byDate.get(row.date)?.get('grade-'+row.grade)?.lessons.find(lesson => lesson.period === row.period);
  }

  function creative(view) {
    const records = entries(view,'creative').filter(row => currentLesson(view,row)?.subjectId === 'creative');
    const activities = new Map();
    for (const row of records) {
      const key = JSON.stringify([row.grade,row.area,row.activity]);
      if (!activities.has(key)) activities.set(key,[gradeName(row.grade),row.area,row.activity,[],0]);
      const values = activities.get(key);
      values[3].push(dateLabel(row.date)+' '+row.period+'교시');
      values[4]++;
    }
    const rows = [...activities.values()].map(([grade,area,activity,dates,hours]) => [grade,area,activity,dates.join(', '),hours]);
    for (const grade of grades) {
      const total = view.school.byGradeId.get('grade-'+grade).annual.subjects.creative || 0;
      const unclassified = total-records.filter(row => row.grade===grade).length;
      if (unclassified) rows.push([gradeName(grade),'영역 미지정','', '', unclassified]);
    }
    return formTable(view,'창의적 체험활동 영역별 운영 계획',['학년','영역','활동명','운영 일시','차시'],
      [10,20,24,37,9],rows,{centerCols:[0,1,4]});
  }

  function events(view) {
    const details = new Map(entries(view,'events').map(row => [row.event,row]));
    const classes = new Map((view.plan.schoolClasses || []).map(row => [row.id,row.name]));
    const scheduled = view.plan.events.filter(event => details.has(event.id) || ['note','replace'].includes(event.type));
    const rows = [...scheduled].sort((a,b)=>a.start.localeCompare(b.start)).map(event => {
      const detail = details.get(event.id);
      const target = event.scope==='school' ? '전교' : event.scope==='class' ? classes.get(event.target) || event.target :
        [].concat(event.target).map(Number).sort((a,b)=>a-b).map(gradeName).join('·');
      return [dateRange(event.start,event.end),event.title,target,detail?.place ?? '',detail?.content ?? ''];
    });
    return formTable(view,'학교 행사·체험학습 계획',['일자·기간','행사·활동','대상','장소·주관','내용'],
      [15,24,14,19,28],rows,{centerCols:[0,2]});
  }

  function cross(view) {
    const grouped = new Map();
    for (const row of entries(view,'cross')) {
      const lesson = currentLesson(view,row);
      if (!lesson?.subjectId) continue;
      if (!grouped.has(row.topic)) grouped.set(row.topic,Array(12).fill(0));
      grouped.get(row.topic)[(row.grade-1)*2+Number(lesson.subjectId==='creative')]++;
    }
    const columns = grades.flatMap(grade => [gradeName(grade)+' 교과',gradeName(grade)+' 창체']);
    return formTable(view,'범교과 학습 주제별 시수 확보 계획',['주제',...columns],[25,...columns.map(()=>7)],
      [...grouped].map(([topic,values]) => [topic,...values]),{
        orientation:'landscape',
        headerRows:[[{text:'주제',rowSpan:2},...grades.map(grade=>({text:gradeName(grade),colSpan:2}))],
          grades.flatMap(()=>['교과','창체'])],centerCols:columns.map((_,i)=>i+1)
      },'단위 차시 · 서로 다른 주제에 연결된 같은 교시는 전체 수업 시수에 한 번 반영');
  }

  function autonomy(view, details) {
    const notes = new Map(entries(view,'autonomy').map(row => [row.item,row]));
    const rows = details.flatMap(ctx => {
      const program = ctx.allocation.autonomy;
      const groups = AcademicCurriculum.get(ctx.cls.grade,view.year).groups;
      return (program?.items || []).filter(item => !item.term || program.enabledTerms.includes(item.term)).map(item => {
        const note = notes.get(ctx.cls.grade+'/'+item.id);
        return [ctx.cls.name,item.term ? item.term+'학기' : '학기 미지정',item.kind==='subject' ? '과목' : '활동',
          item.name,groups.find(group=>group.id===item.groupId)?.name || item.groupId,item.hours,
          note?.purpose ?? '',note?.content ?? ''];
      });
    });
    return formTable(view,'학교자율시간 운영 계획',['학년','학기','구분','과목·활동명','관련 교과(군)','차시','목적','주요 내용'],
      [8,9,8,19,13,7,17,26],rows,{orientation:'landscape',centerCols:[0,1,2,5]});
  }

  globalThis.AcademicPlanForms = {grades,areas,gradeScopes,entries,currentLesson,weekly,bell,creative,events,cross,autonomy};
})();
