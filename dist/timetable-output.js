(() => {
  'use strict';

  function grid(table) {
    const headers = ['교시',...table.days];
    const rows = table.rows.map(row => [row.period,...row.cells.map(entries=>entries.map(entry=>{
      const details = [entry.className,entry.teacher].filter(Boolean).join(' · ');
      return [entry.subject,details,entry.location ? '장소 · '+entry.location : ''].filter(Boolean).join('\n');
    }).join('\n\n'))]);
    return {title:table.title,sheetName:table.sheetName,subtitle:table.subtitle,headers,rows,
      widths:[9,...table.days.map(()=>22)],rowHeight:1650,office:{orientation:'landscape',standalone:true,labelCols:[0]}};
  }

  function hasContent(table) {
    return Boolean(table.impacts.length || table.rows.some(row=>row.cells.some(cell=>cell.length)));
  }

  function report(title, tables) {
    const grids = tables.map(grid);
    const impacts = [...new Set(tables.flatMap(table=>table.impacts))];
    if (impacts.length) grids.push({title:'학사일정 변경 내역',sheetName:'학사일정 변경',
      headers:['변경된 수업'],rows:impacts.map(message=>[message]),office:{orientation:'landscape',standalone:true}});
    return {title,tables:grids};
  }

  const api = {grid,hasContent,report};
  globalThis.TimetableOutput = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
