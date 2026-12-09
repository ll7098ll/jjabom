(() => {
  'use strict';

  // Keep cell addresses identical in Hancom, Excel and the print preview.
  function grid(table) {
    const office = table.office || {};
    const width = table.headers.length;
    const head = office.headerRows || [table.headers];
    const merges = new Map((office.merges || []).map(cell => [cell.row * width + cell.col, cell]));

    function block(rows, isHeader) {
      const occupied = rows.map(() => Array(width).fill(false));
      return rows.map((values, row) => {
        const cells = [];
        let col = 0;
        for (const value of values) {
          if (isHeader) {
            while (occupied[row][col]) col++;
          } else if (occupied[row][col]) {
            if (value !== '' && value != null) throw new Error('병합 범위 안에 값이 있습니다.');
            col++;
            continue;
          }
          const spec = isHeader ? (typeof value === 'object' ? value : {text:value}) : merges.get(row * width + col);
          const text = isHeader ? spec.text : value;
          const rowSpan = spec?.rowSpan ?? 1, colSpan = spec?.colSpan ?? 1;
          if (!Number.isInteger(rowSpan) || !Number.isInteger(colSpan) || rowSpan < 1 || colSpan < 1 ||
              row + rowSpan > rows.length || col + colSpan > width) throw new Error('표 병합 범위를 확인하세요.');
          for (let r = row; r < row + rowSpan; r++) {
            for (let c = col; c < col + colSpan; c++) {
              if (occupied[r][c]) throw new Error('겹치는 병합 범위가 있습니다.');
              occupied[r][c] = true;
            }
          }
          let role = spec?.role;
          if (!isHeader) {
            if (office.totalRows?.includes(row) || office.totalCols?.includes(col)) role = 'total';
            else if (office.labelCols?.includes(col)) role = 'label';
            else if (office.centerCols?.includes(col)) role = 'center';
          }
          cells.push({text, col, colSpan, rowSpan, role});
          col += isHeader ? colSpan : 1;
        }
        if (occupied[row].includes(false)) throw new Error('표의 열 수를 확인하세요.');
        return cells;
      });
    }
    return {headers:block(head, true), body:block(table.rows, false)};
  }

  const api = {grid};
  globalThis.AcademicOfficeLayout = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
