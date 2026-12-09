(() => {
  'use strict';

  const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const DOC_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const PKG_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';
  function columnName(index) {
    let name = '';
    for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
      name = String.fromCharCode(65 + (n - 1) % 26) + name;
    }
    return name;
  }

  function xml(value) {
    return String(value ?? '').replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '\uFFFD')
      .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;').replaceAll("'", '&apos;');
  }

  function spreadsheetText(value) {
    // Protect literal escape notation before encoding controls as SpreadsheetML ST_Xstring.
    const encoded = value.replace(/_(?=x[0-9a-f]{4}_)/gi, '_x005F_')
      .replace(/[\u0000-\u0008\u000B-\u001F\uFFFE\uFFFF]/g, ch =>
        '_x' + ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0') + '_');
    return xml(encoded);
  }

  function sheetNames(tables) {
    const used = new Set(['HISTORY', '변경 내용', '변경 기록']);
    return tables.map(table => {
      const raw = String(table.sheetName || table.title || '시간표').normalize('NFC');
      const base = raw.replace(/[\x00-\x1F\x7F:\\/?*\[\]\uFFFE\uFFFF]/g, ' ')
        .replace(/[\uD800-\uDFFF]/gu, '\uFFFD').replace(/^[\s']+|[\s']+$/g, '') || '시간표';
      let counter = 1;
      while (true) {
        const suffix = counter === 1 ? '' : ' (' + counter + ')';
        // Excel counts UTF-16 code units. The truncation boundary must preserve surrogate pairs.
        const prefix = base.slice(0, 31 - suffix.length).replace(/[\uD800-\uDBFF]$/, '')
          .replace(/[\s']+$/g, '');
        const name = (prefix || '시간표') + suffix;
        const key = name.normalize('NFKC').toUpperCase();
        if (!used.has(key)) {
          used.add(key);
          return name;
        }
        counter++;
      }
    });
  }

  function sharedStrings() {
    const items = new Map();
    let references = 0;
    return {
      id(value) {
        references++;
        if (!items.has(value)) items.set(value, items.size);
        return items.get(value);
      },
      content() {
        const strings = Array.from(items.keys(), s => '<si><t xml:space="preserve">' + spreadsheetText(s) + '</t></si>').join('');
        return XML + '<sst xmlns="' + MAIN + '" count="' + references + '" uniqueCount="' + items.size + '">' + strings + '</sst>';
      }
    };
  }

  // Estimate wrap in default-font digit widths. Leave room for Excel's word wrapping,
  // use a conservative row height, and keep each chunk well below Excel's 409-point limit.
  function visualWidth(ch) {
    if (ch === '\t') return 4;
    if (ch.codePointAt(0) >= 0x1100) return 2;
    return /[MW@%]/.test(ch) ? 1.5 : 1;
  }

  function splitText(value, width, maxLines) {
    const parts = [];
    let text = '', lines = 1, units = 0;
    for (const ch of String(value ?? '')) {
      const lineBreak = ch === '\n' || ch === '\r';
      const advance = lineBreak ? 0 : visualWidth(ch);
      const newLine = lineBreak || (units > 0 && units + advance > width);
      if ((newLine && lines === maxLines) || text.length + ch.length > 32767) {
        parts.push({ text, lines });
        text = ''; lines = 1; units = 0;
      }
      if (lineBreak || (units > 0 && units + advance > width)) {
        lines++; units = 0;
      }
      text += ch;
      units += advance;
    }
    parts.push({ text, lines });
    return parts;
  }

  function lessonChunks(lessons) {
    const chunks = [];
    for (const lesson of lessons) {
      const detail = [lesson.className, lesson.teacher].filter(v => v != null && v !== '').join(' · ');
      const lines = [String(lesson.subject ?? '')];
      if (detail) lines.push(detail);
      const location = lesson.location?.trim();
      if (location) lines.push('장소 · ' + location);
      const parts = splitText(lines.join('\n'), 24, 14);
      const last = chunks[chunks.length - 1];
      if (last && last.lines + 1 + parts[0].lines <= 14) {
        last.text += '\n\n' + parts[0].text;
        last.lines += 1 + parts[0].lines;
        for (let i = 1; i < parts.length; i++) chunks.push(parts[i]);
      } else {
        for (const part of parts) chunks.push(part);
      }
    }
    return chunks;
  }

  function stylesXml() {
    const font = (size, color, bold) => '<font>' + (bold ? '<b/>' : '') + '<sz val="' + size +
      '"/><color rgb="FF' + color + '"/><name val="맑은 고딕"/><family val="2"/><charset val="129"/></font>';
    const fill = color => '<fill><patternFill patternType="solid"><fgColor rgb="FF' + color +
      '"/><bgColor indexed="64"/></patternFill></fill>';
    const edge = side => '<' + side + ' style="thin"><color rgb="FFDEDDE3"/></' + side + '>';
    const format = (fontId, fillId, borderId, horizontal) => '<xf numFmtId="0" fontId="' + fontId +
      '" fillId="' + fillId + '" borderId="' + borderId + '" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">' +
      '<alignment horizontal="' + horizontal + '" vertical="center" wrapText="1"/></xf>';
    return XML + '<styleSheet xmlns="' + MAIN + '"><fonts count="5">' +
      font(10, '23232A', false) + font(16, '832044', true) + font(10, '565761', false) +
      font(10, 'FFFFFF', true) + font(10, '58243B', true) + '</fonts>' +
      '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
      fill('A32A53') + fill('FAEBF0') + '</fills><borders count="2">' +
      '<border><left/><right/><top/><bottom/><diagonal/></border><border>' +
      ['left', 'right', 'top', 'bottom'].map(edge).join('') + '<diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
      format(1, 0, 0, 'left') + format(2, 0, 0, 'left') + format(3, 2, 1, 'center') +
      format(4, 3, 1, 'center') + format(0, 0, 1, 'left') + '</cellXfs>' +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  }

  function worksheet(table, strings) {
    const rows = [], merges = [];
    const grid = Array.isArray(table.headers);
    const widths = grid ? table.headers.map((_, i) => table.widths?.[i] || 20) : [10, 29, 29, 29, 29, 29];
    const lastCol = columnName(widths.length - 1);
    function addRow(values, styles, height) {
      const n = rows.length + 1;
      if (n > 1048576) throw new Error('시간표가 Excel 시트의 최대 행 수를 초과합니다.');
      const cells = values.map((value, col) => {
        const start = '<c r="' + columnName(col) + n + '" s="' + styles[col] + '"';
        if (typeof value === 'number') return start + '><v>' + value + '</v></c>';
        return value === '' ? start + '/>' : start + ' t="s"><v>' + strings.id(value) + '</v></c>';
      }).join('');
      rows.push('<row r="' + n + '" ht="' + height + '" customHeight="1">' + cells + '</row>');
    }
    function addHeading(value, style, width, lineHeight) {
      for (const part of splitText(value, width, 12)) {
        addRow([part.text], [style], part.lines * lineHeight + 10);
        const n = rows.length;
        merges.push('<mergeCell ref="A' + n + ':' + lastCol + n + '"/>');
      }
    }
    addHeading(table.title, 1, 86, 24);
    addHeading(table.subtitle, 2, 120, 16);
    addRow(grid ? table.headers : ['교시', ...table.days.map(String)], widths.map(() => 3), 26);
    const headerRow = rows.length;
    for (const period of table.rows) {
      if (grid) {
        const fragments = period.map((value, i) => typeof value === 'number'
          ? [{ text: value, lines: 1 }] : splitText(value, Math.max(4, widths[i] - 2), 14));
        for (let line = 0; line < Math.max(...fragments.map(parts => parts.length)); line++) {
          const parts = fragments.map(parts => parts[line]);
          addRow(parts.map(part => part?.text ?? ''), widths.map((_, i) => i === 0 ? 4 : 5),
            Math.max(...parts.map(part => part?.lines || 1)) * 18 + 8);
        }
        continue;
      }
      const dayChunks = period.cells.map(lessonChunks);
      const periodChunks = splitText(period.period, 8, 14);
      const count = Math.max(periodChunks.length, ...dayChunks.map(day => day.length));
      for (let i = 0; i < count; i++) {
        const label = periodChunks.length === 1 ? periodChunks[0] : periodChunks[i];
        const parts = [label, ...dayChunks.map(day => day[i])];
        const tallest = Math.max(1, ...parts.map(part => part?.lines || 0));
        addRow(parts.map(part => part?.text ?? ''), [4, 5, 5, 5, 5, 5], Math.max(38, tallest * 19 + 10));
      }
    }
    const active = 'A' + (headerRow + 1);
    const content = XML + '<worksheet xmlns="' + MAIN + '"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' +
      '<dimension ref="A1:' + lastCol + rows.length + '"/><sheetViews><sheetView showGridLines="0" workbookViewId="0">' +
      '<pane ySplit="' + headerRow + '" topLeftCell="' + active + '" activePane="bottomLeft" state="frozen"/>' +
      '<selection pane="bottomLeft" activeCell="' + active + '" sqref="' + active + '"/></sheetView></sheetViews>' +
      '<sheetFormatPr defaultRowHeight="18"/><cols>' + widths.map((w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>').join('') + '</cols><sheetData>' + rows.join('') +
      '</sheetData><mergeCells count="' + merges.length + '">' + merges.join('') + '</mergeCells>' +
      '<printOptions horizontalCentered="1"/><pageMargins left="0.3" right="0.3" top="0.4" bottom="0.4" header="0.15" footer="0.15"/>' +
      '<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>';
    return { content, headerRow };
  }

  function relationship(id, type, target) {
    return '<Relationship Id="rId' + id + '" Type="' + type + '" Target="' + target + '"/>';
  }

  function relationships(items) {
    return XML + '<Relationships xmlns="' + PKG_REL + '">' + items.join('') + '</Relationships>';
  }

  function packageFiles(data) {
    const names = sheetNames(data.tables);
    const strings = sharedStrings();
    const sheets = data.tables.map(table => worksheet(table, strings));
    const sheetTags = names.map((name, i) => '<sheet name="' + spreadsheetText(name) + '" sheetId="' + (i + 1) +
      '" r:id="rId' + (i + 1) + '"/>');
    const printTitles = names.map((name, i) => '<definedName name="_xlnm.Print_Titles" localSheetId="' + i +
      '">' + spreadsheetText("'" + name.replaceAll("'", "''") + "'!$" + sheets[i].headerRow + ':$' + sheets[i].headerRow) + '</definedName>');
    const workbook = XML + '<workbook xmlns="' + MAIN + '" xmlns:r="' + DOC_REL + '">' +
      '<bookViews><workbookView activeTab="0"/></bookViews><sheets>' + sheetTags.join('') + '</sheets>' +
      '<definedNames>' + printTitles.join('') + '</definedNames></workbook>';
    const sheetRels = sheets.map((_, i) => relationship(i + 1, DOC_REL + '/worksheet', 'worksheets/sheet' + (i + 1) + '.xml'));
    sheetRels.push(relationship(sheets.length + 1, DOC_REL + '/styles', 'styles.xml'),
      relationship(sheets.length + 2, DOC_REL + '/sharedStrings', 'sharedStrings.xml'));
    const types = [
      ['/xl/workbook.xml', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml'],
      ['/xl/styles.xml', 'application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml'],
      ['/xl/sharedStrings.xml', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml'],
      ['/docProps/core.xml', 'application/vnd.openxmlformats-package.core-properties+xml'],
      ...sheets.map((_, i) => ['/xl/worksheets/sheet' + (i + 1) + '.xml', 'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml'])
    ];
    const contentTypes = XML + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      types.map(([part, type]) => '<Override PartName="' + part + '" ContentType="' + type + '"/>').join('') + '</Types>';
    const core = XML + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">' +
      '<dc:title>' + xml(data.title || '전담시간표 모음') + '</dc:title><dc:creator>짜봄</dc:creator></cp:coreProperties>';
    return [
      ['[Content_Types].xml', contentTypes],
      ['_rels/.rels', relationships([relationship(1, DOC_REL + '/officeDocument', 'xl/workbook.xml'),
        relationship(2, PKG_REL + '/metadata/core-properties', 'docProps/core.xml')])],
      ['docProps/core.xml', core], ['xl/workbook.xml', workbook], ['xl/_rels/workbook.xml.rels', relationships(sheetRels)],
      ['xl/styles.xml', stylesXml()], ['xl/sharedStrings.xml', strings.content()],
      ...sheets.map((sheet, i) => ['xl/worksheets/sheet' + (i + 1) + '.xml', sheet.content])
    ];
  }

  function create(data) {
    if (!Array.isArray(data?.tables) || !data.tables.length || data.tables.some(table =>
      Array.isArray(table?.headers) ? (!table.headers.length || !Array.isArray(table.rows) ||
        table.rows.some(row => !Array.isArray(row) || row.length !== table.headers.length)) :
        (!Array.isArray(table?.days) || table.days.length !== 5 || !Array.isArray(table.rows) ||
        table.rows.some(row => !Array.isArray(row?.cells) || row.cells.length !== 5 || !row.cells.every(Array.isArray))))) {
      throw new Error('요일별 시간표가 한 개 이상 필요합니다.');
    }
    const zip = globalThis.TimetableZip ?? (typeof require === 'function' ? require('./zip.js') : null);
    return zip.create(packageFiles(data), MIME);
  }

  globalThis.TimetableXlsx = Object.freeze({ create });
})();
