(() => {
  'use strict';

  function lessonText(entry) {
    const details = [entry.className,entry.teacher].filter(Boolean).join(' · ');
    const prefix = entry.datedVisit ? (entry.rotation ? '순환 수업 · ' : '기간 수업 · ') : '';
    return [prefix+entry.subject,details,entry.location ? '장소 · '+entry.location : ''].filter(Boolean).join('\n');
  }

  function grid(table) {
    if (table.headers) return table;
    const headers = ['교시',...table.days];
    // Keep simultaneous classes on the same weekday. Limit each row so even a
    // busy school can print a continued period without splitting a lesson.
    const rows = table.rows.flatMap(row => {
      const lines = Math.max(1,...row.cells.map(cell => Math.ceil(cell.length / 2)));
      return Array.from({length:lines},(_,line) => [row.period,...row.cells.map(entries =>
        entries.slice(line*2,line*2+2).map(lessonText).join('\n\n'))]);
    });
    return {id:table.id,title:table.title,sheetName:table.sheetName,subtitle:table.subtitle,headers,rows,
      widths:[9,...table.days.map(()=>22)],rowHeight:2100,
      office:{orientation:'landscape',standalone:true,labelCols:[0],centerCols:table.days.map((_,i)=>i+1)}};
  }

  function hasContent(table) {
    return table.headers ? table.rows.length>0 :
      Boolean(table.impacts.length || table.conflicts?.length || table.rows.some(row=>row.cells.some(cell=>cell.length)));
  }

  function notes(tables) {
    const conflicts = new Set(tables.flatMap(table=>table.conflicts || []));
    const changes = new Set(tables.flatMap(table=>table.impacts || []).filter(message=>!conflicts.has(message)));
    const subtitle = tables[0]?.context || tables[0]?.subtitle || '';
    const result = [];
    function add(id,title,sheetName,header,messages) {
      if (messages.size) result.push({id,title,sheetName,subtitle,headers:[header],widths:[112],
        rows:[...messages].map(message=>[message]),office:{orientation:'landscape',standalone:true}});
    }
    add('changes','학사일정 변경 내역','학사일정 변경','변경된 수업',changes);
    add('conflicts','수업 충돌·배정 보류 내역','충돌·보류','확인할 배정',conflicts);
    return result;
  }

  function report(title,tables) {
    return {title,tables:[...tables.map(grid),...notes(tables)]};
  }

  // Each recipient gets only changes that belong to their own timetable.
  function individual(tables) {
    return tables.map(table=>report(table.title,[table]));
  }

  const api = {grid,hasContent,notes,report,individual};
  globalThis.TimetableOutput = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
