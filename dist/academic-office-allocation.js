(() => {
  'use strict';

  const missing = '미입력';
  const bands = [1, 3, 5];
  const curriculum = globalThis.AcademicCurriculum || require('./curriculum.js');
  const allocation = globalThis.AcademicBandAllocation || require('./academic-band-allocation.js');
  const sum = values => values.every(Number.isSafeInteger) ? values.reduce((a,b) => a+b, 0) : null;

  function structure(year) {
    const title = '학년군별 교육과정 편제';
    return {title, sheetName:title, headers:['학년군','교과(군)','창의적 체험활동'], widths:[15,58,27],
      rows:bands.map(grade => {
        const profile = curriculum.get(grade,year);
        return [profile.band,profile.groups.filter(group => group.id !== 'creative').map(group => group.name).join(' · '),
          '자율·자치활동, 동아리 활동, 진로 활동'];
      }),office:{labelCols:[0]}};
  }

  function standards(year) {
    const profiles = bands.map(grade => curriculum.get(grade, year));
    const headers = profiles.flatMap(() => ['교과(군)', '기준', '증감 범위']);
    const headerRows = [profiles.map(profile => ({text:profile.band, colSpan:3})), headers];
    const subjects = profiles.map(profile => profile.groups.filter(group => group.id !== 'creative'));
    const groupCells = group => group ? [group.name, group.hours, group.min + '~' + group.max] : ['', '', ''];
    const rows = Array.from({length:Math.max(...subjects.map(groups => groups.length))},
      (_, i) => subjects.flatMap(groups => groupCells(groups[i])));
    const subtotal = rows.length;
    rows.push(subjects.flatMap(groups => ['소계', sum(groups.map(group => group.hours)), '']));
    rows.push(profiles.flatMap(profile => groupCells(profile.groups.find(group => group.id === 'creative'))));
    rows.push(profiles.flatMap(profile => ['총 수업 시간 수', profile.minimumTotal, '']));
    const merges = [subtotal, rows.length - 1].flatMap(row => [1, 4, 7].map(col => ({row, col, colSpan:2})));
    return {title:'학년군별 시간 배당 기준', sheetName:'시간 배당 기준', subtitle:year+'학년도 교과(군)별 기준과 증감 범위 (단위: 차시)',
      headers, widths:profiles.flatMap(() => [18, 8, 13]), rows,
      office:{headerRows, merges, totalRows:[subtotal, rows.length-1], centerCols:headers.map((_,i) => i)}};
  }

  function cohort(state, year) {
    const result = allocation.evaluate(state);
    const current = state.years.find(entry => entry.year === year);
    const years = state.years.map(entry => entry.grade+'학년 ('+entry.year+'년)');
    const title = current.grade+'학년 시간 배당';
    const headers = ['교과(군)', '과목', '국가 기준', ...years, '시수 합계', '증감'];
    const headerRows = [[{text:'구분', colSpan:2}, {text:'국가 기준', rowSpan:2},
      {text:'본교 시수', colSpan:2}, {text:'시수 합계', rowSpan:2}, {text:'증감', rowSpan:2}],
      ['교과(군)', '과목', ...years]];
    const rows = [], merges = [], totalRows = [];
    function difference(total, standard) {
      return total == null || standard == null ? '—' : total-standard;
    }
    function groupRows(group) {
      const first = rows.length;
      const standard = group.standard ?? '전환기 확인';
      const total = group.total ?? missing;
      const delta = difference(group.total,group.standard);
      const subjects = new Map();
      for (const [index, part] of group.years.entries()) {
        for (const subject of part.subjects) {
          if (!subject.optional || state.years[index].targets[subject.id] != null) subjects.set(subject.id, subject.name);
        }
      }
      // Older plans sometimes contain only a whole-group figure.
      if (subjects.size <= 1 || group.years.some(part => part.source === 'legacy')) {
        rows.push([group.group.name, '', standard, ...group.years.map(part => part.offered ? part.hours ?? missing : '미개설'), total, delta]);
        merges.push({row:first, col:0, colSpan:2});
        return;
      }
      for (const [id, name] of subjects) {
        const start = rows.length === first;
        const values = group.years.map((part, index) => {
          const subject = part.subjects.find(s => s.id === id);
          return subject ? state.years[index].targets[id] ?? (subject.optional ? '미편성' : missing) : '미개설';
        });
        rows.push([start ? group.group.name : '', name, start ? standard : '', ...values, start ? total : '', start ? delta : '']);
      }
      for (const col of [0, 2, 5, 6]) merges.push({row:first, col, rowSpan:subjects.size});
    }
    function totalRow(label, standard, annual, total) {
      const row = rows.length;
      totalRows.push(row);
      merges.push({row,col:0,colSpan:2});
      rows.push([label, '', standard ?? '전환기 확인', ...annual.map(n => n ?? missing), total ?? missing, difference(total,standard)]);
    }
    const teaching = result.rows.filter(group => group.id !== 'creative');
    teaching.forEach(groupRows);
    totalRow('교과 소계', sum(teaching.map(g => g.standard)),
      state.years.map((_,i) => sum(teaching.map(g => g.years[i].hours))), sum(teaching.map(g => g.total)));
    result.rows.filter(group => group.id === 'creative').forEach(groupRows);
    totalRow('총 수업 시간 수', result.minimumTotal, result.yearTotals, result.total);
    return {title, sheetName:title, subtitle:state.band+' · '+years.join(' → ')+' · 증감은 시수 합계와 국가 기준의 차이 (단위: 차시)',
      headers, widths:[18,20,12,17,17,12,10], rows, office:{headerRows, merges, totalRows, centerCols:headers.map((_,i) => i)}};
  }

  const api = {structure, standards, cohort};
  globalThis.AcademicOfficeAllocation = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
