(() => {
  'use strict';
  const E = globalThis.AcademicEngine || require('./academic-engine.js');
  const P = globalThis.AcademicPeriods || require('./academic-periods.js');
  const shift = P.offset;
  const last = event => event.end || event.start;
  const max = (a, b) => a > b ? a : b;
  const fields = {
    term1Start:'1학기 시작일', term1End:'1학기 종료일', summerStart:'여름방학 시작일', summerEnd:'여름방학 종료일',
    term2Start:'2학기 시작일', term2End:'2학기 종료일', winterStart:'겨울방학 시작일', winterEnd:'겨울방학 종료일',
    reopening:'개학일', closing:'1~5학년 종업일', graduation:'6학년 졸업일'
  };

  function read(plan) {
    if (plan.yearRanges) return {...plan.yearRanges};
    const f = P.flow(plan);
    return {
      term1Start:f.term1.start, term1End:f.term1.end, summerStart:f.summerBreak.start, summerEnd:f.summerBreak.end,
      term2Start:f.term2.start, term2End:f.term2.end, winterStart:f.winterBreak.start, winterEnd:f.winterBreak.end,
      ...f.yearEnd
    };
  }

  function secondTermStart(plan, d) {
    if (d.term2Start) return d.term2Start;
    const year = E.bounds(plan.year);
    const prior = [d.term1Start,d.term1End,d.summerStart,d.summerEnd].filter(Boolean).sort().at(-1);
    const first = prior ? shift(prior,1) : year.start;
    const latest = [year.end, d.term2End, d.closing, d.graduation,
      d.winterStart && shift(d.winterStart,-1), d.winterEnd && shift(d.winterEnd,-1)].filter(Boolean).sort()[0];
    if (first > latest) return '';
    const preferred = d.summerEnd ? shift(d.summerEnd,1) : plan.secondTerm;
    return preferred < first ? first : preferred > latest ? latest : preferred;
  }

  function dateError(plan, d) {
    const year = E.bounds(plan.year);
    if (!['unset','return','finish'].includes(d.mode)) return '학년말 운영 방식을 선택하세요.';
    for (const [key, label] of Object.entries(fields)) {
      const date = d[key];
      if (date && (!E.isDate(date) || date < year.start || date > year.end)) return label+'을 해당 학년도 안의 날짜로 입력하세요.';
    }
    let previous;
    for (const key of Object.keys(fields).slice(0,8)) {
      if (!d[key]) continue;
      const sameStage = previous && key.replace(/Start|End/, '') === previous.replace(/Start|End/, '');
      if (previous && (d[previous] > d[key] || (!sameStage && d[previous] === d[key]))) {
        return fields[key]+'을 '+fields[previous]+(sameStage ? ' 당일이나 그 이후로 입력하세요.' : ' 다음 날 이후로 입력하세요.');
      }
      previous = key;
    }
    const term2 = secondTermStart(plan,d);
    if (!term2) return '학기·방학 경계 사이에 2학기 시작일을 둘 수 있도록 날짜를 확인하세요.';
    if (d.mode === 'unset') return null;
    if (!d.closing || !d.graduation) return '1~5학년 종업일과 6학년 졸업일을 입력하세요.';
    if (d.mode === 'finish') {
      const finalDay = max(d.closing,d.graduation);
      if (d.term2End && d.term2End !== finalDay) return '방학 전 종업·졸업 방식의 2학기 종료일은 마지막 종업일 또는 졸업일과 같아야 합니다.';
      if (d.winterStart && d.winterStart <= finalDay || d.winterEnd && d.winterEnd <= finalDay) return '겨울방학은 마지막 종업·졸업일 다음 날 이후로 지정하세요.';
    } else {
      if (!d.winterStart || !d.winterEnd || !d.reopening) return '겨울방학 시작일·종료일과 방학 뒤 개학일을 입력하세요.';
      if (d.reopening <= d.winterEnd) return '개학일은 겨울방학 종료일 다음 날 이후로 정하세요.';
      if (d.closing < d.reopening || d.graduation < d.reopening) return '종업일·졸업일은 개학일 당일이나 그 이후로 지정하세요.';
    }
    if (d.closing < term2 || d.graduation < term2) return '종업일·졸업일은 2학기 시작일 당일이나 그 이후로 정하세요.';
    return null;
  }

  function sources(plan, kind) {
    const events = P.breaks(plan, kind);
    if (kind === 'winterBreak' && !plan.yearRanges && !plan.events.some(e => e.yearEndRole === 'reopening')) {
      const finalBreak = plan.events.find(e => e.yearEndRole === 'finalBreak');
      if (finalBreak) events.push(finalBreak);
    }
    return events.sort((a,b) => a.start.localeCompare(b.start) || last(a).localeCompare(last(b)));
  }

  function validate(plan) {
    const d = plan.yearRanges;
    if (!d) return null;
    const issue = dateError(plan, d);
    if (issue) return issue;
    const closures = plan.events.filter(e => e.yearRangeRole && e.type === 'closed');
    for (const e of plan.events.filter(e => e.type !== 'closed' && e.type !== 'note')) {
      for (const closed of closures) {
        if (e.start > last(closed) || last(e) < closed.start) continue;
        const grade = E.gradeRows(plan).find(g => E.appliesTo(e, g) && E.appliesTo(closed, g));
        if (grade) return max(closed.start,e.start)+' · '+grade.name+' ‘'+e.title+'’ 일정이 '+closed.title+' 기간과 겹칩니다.';
      }
    }
    for (const e of plan.events.filter(e => ['reopening','closing','graduation'].includes(e.yearRangeRole))) {
      for (const grade of E.gradeRows(plan).filter(g => E.appliesTo(e, g))) {
        if (!E.resolveDay(plan,grade.id,e.start).open) return e.start+' · '+grade.name+' '+e.title+'은 수업일에 지정하세요.';
      }
    }
    return null;
  }

  function propose(plan, draft = {}) {
    const d = {mode:draft.mode || 'unset'};
    for (const key of Object.keys(fields)) d[key] = draft[key] ?? '';
    if (d.mode !== 'return') d.reopening = '';
    if (d.mode === 'unset') d.closing = d.graduation = '';
    const error = dateError(plan,d);
    if (error) return {error};
    const year = E.bounds(plan.year);
    const finalDay = max(d.closing,d.graduation);
    if (d.mode === 'finish' && !d.winterStart && !d.winterEnd && finalDay < year.end) {
      d.winterStart = shift(finalDay,1);
      d.winterEnd = year.end;
    }
    const summer = sources(plan,'summerBreak'), winter = sources(plan,'winterBreak');
    const vacations = new Set([...summer,...winter]);
    const events = plan.events.filter(e => !vacations.has(e) && !e.yearEndRole && !e.yearRangeRole);
    const used = new Set(plan.events.map(e => e.id));
    function add(role, event, source) {
      const old = source || plan.events.find(e => (e.yearRangeRole || e.yearEndRole) === role);
      const base = 'year-range-'+plan.year+'-'+role;
      let id = old?.id || base;
      if (!old) for (let i = 2; used.has(id); i++) id = base+'-'+i;
      used.add(id);
      const record = {...source, scope:'school', ...event, yearRangeRole:role, id};
      delete record.yearEndRole;
      events.push(record);
    }
    function closed(role,title,start,end,scope) {
      if (start && end && start <= end) add(role,{title,start,end,type:'closed',...scope});
    }
    function gap(role,title,left,right) {
      if (left && right) closed(role,title,shift(left,1),shift(right,-1));
    }
    // A school may already have a split vacation. Keep the individual events and the
    // teaching days between them when the outer boundaries are moved.
    function vacation(kind, title, original, start, end) {
      if (!start || !end) return original.length > 1 ? '기존 '+title+' 여러 구간을 보존하려면 방학 첫날과 마지막 날을 입력하세요.' : null;
      if (start > end) return title+' 시작일과 종료일을 확인하세요.';
      const latest = original.reduce((record,e) => !record || last(e) > last(record) ? e : record,null);
      const rows = original.length ? original : [null];
      for (const e of rows) {
        const first = !e || e === original[0] ? start : e.start;
        const until = !e || e === latest ? end : last(e);
        if (first > until || first < start || until > end) return title+'의 기존 분할 구간과 겹칩니다. 첫 구간과 마지막 구간을 포함하도록 날짜를 정하세요.';
        add(kind,{title:e?.title || title,type:'closed',category:kind,start:first,end:until}, e);
      }
      return null;
    }
    // An unfinished vacation marks only the date the school supplied. The dates
    // between two confirmed stages have their own closures without extending that vacation.
    const summerStart = d.summerStart || d.summerEnd;
    const summerEnd = d.summerEnd || d.summerStart;
    const secondTerm = secondTermStart(plan,d);
    const secondEnd = d.term2End || (d.mode === 'finish' ? finalDay : '');
    const winterStart = d.winterStart || d.winterEnd;
    const winterEnd = d.winterEnd || d.winterStart;
    const vacationIssue = vacation('summerBreak','여름방학',summer,summerStart,summerEnd) ||
      vacation('winterBreak','겨울방학',winter,winterStart,winterEnd);
    if (vacationIssue) return {error:vacationIssue};
    if (d.term1Start) closed('beforeTerm1','1학기 시작 전',year.start,shift(d.term1Start,-1));
    gap('beforeSummer','1학기 종료 후',d.term1End,summerStart || secondTerm);
    gap('beforeTerm2','2학기 시작 전',summerEnd,secondTerm);
    gap('beforeWinter','2학기 종료 후',secondEnd,winterStart);
    gap('beforeReopening','개학 전 휴업',winterEnd,d.reopening);
    const younger = {scope:'grades',target:[1,2,3,4,5]}, sixth = {scope:'grade',target:6};
    function ceremony(role, title, category, scope) {
      if (d[role]) add(role,{title,category,type:'note',start:d[role],end:d[role],...scope});
    }
    ceremony('reopening','겨울방학 후 개학','reopening');
    ceremony('closing','종업식','closingCeremony',younger);
    ceremony('graduation','졸업식','graduation',sixth);
    if (d.closing && d.graduation && d.closing !== d.graduation) {
      const lowerFirst = d.closing < d.graduation;
      closed('earlyFinish','학년말 휴업',shift(lowerFirst ? d.closing : d.graduation,1),finalDay,lowerFirst ? younger : sixth);
    }
    const endOfTeaching = d.mode === 'return' ? finalDay :
      secondEnd && (winterEnd || secondEnd);
    if (endOfTeaching) closed('afterFinish','학년말 휴업',shift(endOfTeaching,1),year.end);
    const candidate = {...plan,secondTerm,events,yearRanges:d};
    const issue = validate(candidate);
    return issue ? {error:issue} : {plan:candidate};
  }

  const api = {read,propose,validate};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  globalThis.AcademicYearRanges = api;
})();
