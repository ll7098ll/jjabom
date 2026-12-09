(() => {
  'use strict';

  const MIME = 'application/hwp+zip';
  const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const NS = 'http://www.hancom.co.kr/hwpml/2011/';
  const namespaces = ['hp:paragraph', 'hh:head', 'hs:section', 'hc:core']
    .map(entry => entry.split(':')).map(([prefix, local]) => 'xmlns:' + prefix + '="' + NS + local + '"').join(' ');
  const languages = ['hangul', 'latin', 'hanja', 'japanese', 'other', 'symbol', 'user'];
  const width = 77380;
  const columnWidths = [5600, 14356, 14356, 14356, 14356, 14356];

  // Ordinary section and outline settings from a fresh, empty Hangul document.
  const sectionProperties = pageProperties => '<hp:secPr id="" textDirection="HORIZONTAL" spaceColumns="1134" tabStop="8000" tabStopVal="4000" tabStopUnit="HWPUNIT" outlineShapeIDRef="1" memoShapeIDRef="0" textVerticalWidthHead="0" masterPageCnt="0"><hp:grid lineGrid="0" charGrid="0" wonggojiFormat="0"/><hp:startNum pageStartsOn="BOTH" page="0" pic="0" tbl="0" equation="0"/><hp:visibility hideFirstHeader="0" hideFirstFooter="0" hideFirstMasterPage="0" border="SHOW_ALL" fill="SHOW_ALL" hideFirstPageNum="0" hideFirstEmptyLine="0" showLineNumber="0"/><hp:lineNumberShape restartType="0" countBy="0" distance="0" startNumber="0"/>' + pageProperties + '<hp:footNotePr><hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar=")" supscript="0"/><hp:noteLine length="-1" type="SOLID" width="0.12 mm" color="#000000"/><hp:noteSpacing betweenNotes="283" belowLine="567" aboveLine="850"/><hp:numbering type="CONTINUOUS" newNum="1"/><hp:placement place="EACH_COLUMN" beneathText="0"/></hp:footNotePr><hp:endNotePr><hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar=")" supscript="0"/><hp:noteLine length="14692344" type="SOLID" width="0.12 mm" color="#000000"/><hp:noteSpacing betweenNotes="0" belowLine="567" aboveLine="850"/><hp:numbering type="CONTINUOUS" newNum="1"/><hp:placement place="END_OF_DOCUMENT" beneathText="0"/></hp:endNotePr><hp:pageBorderFill type="BOTH" borderFillIDRef="1" textBorder="PAPER" headerInside="0" footerInside="0" fillArea="PAPER"><hp:offset left="1417" right="1417" top="1417" bottom="1417"/></hp:pageBorderFill><hp:pageBorderFill type="EVEN" borderFillIDRef="1" textBorder="PAPER" headerInside="0" footerInside="0" fillArea="PAPER"><hp:offset left="1417" right="1417" top="1417" bottom="1417"/></hp:pageBorderFill><hp:pageBorderFill type="ODD" borderFillIDRef="1" textBorder="PAPER" headerInside="0" footerInside="0" fillArea="PAPER"><hp:offset left="1417" right="1417" top="1417" bottom="1417"/></hp:pageBorderFill></hp:secPr>';
  const numbering = '<hh:numberings itemCnt="1"><hh:numbering id="1" start="0"><hh:paraHead start="1" level="1" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="DIGIT" charPrIDRef="4294967295" checkable="0">^1.</hh:paraHead><hh:paraHead start="1" level="2" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="HANGUL_SYLLABLE" charPrIDRef="4294967295" checkable="0">^2.</hh:paraHead><hh:paraHead start="1" level="3" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="DIGIT" charPrIDRef="4294967295" checkable="0">^3)</hh:paraHead><hh:paraHead start="1" level="4" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="HANGUL_SYLLABLE" charPrIDRef="4294967295" checkable="0">^4)</hh:paraHead><hh:paraHead start="1" level="5" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="DIGIT" charPrIDRef="4294967295" checkable="0">(^5)</hh:paraHead><hh:paraHead start="1" level="6" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="HANGUL_SYLLABLE" charPrIDRef="4294967295" checkable="0">(^6)</hh:paraHead><hh:paraHead start="1" level="7" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="CIRCLED_DIGIT" charPrIDRef="4294967295" checkable="1">^7</hh:paraHead><hh:paraHead start="1" level="8" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="CIRCLED_HANGUL_SYLLABLE" charPrIDRef="4294967295" checkable="1">^8</hh:paraHead><hh:paraHead start="1" level="9" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="HANGUL_JAMO" charPrIDRef="4294967295" checkable="0"/><hh:paraHead start="1" level="10" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="ROMAN_SMALL" charPrIDRef="4294967295" checkable="1"/></hh:numbering></hh:numberings>';

  function escaped(value) {
    return String(value ?? '').replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '\uFFFD')
      .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;').replaceAll("'", '&apos;');
  }

  function border(id, edges, fill) {
    const style = edges ? 'SOLID' : 'NONE';
    const sides = ['leftBorder', 'rightBorder', 'topBorder', 'bottomBorder']
      .map(side => '<hh:' + side + ' type="' + style + '" width="0.12 mm" color="#7F7F7F"/>').join('');
    const brush = fill ? '<hc:fillBrush><hc:winBrush faceColor="' + fill + '" hatchColor="#999999" alpha="0"/></hc:fillBrush>' : '';
    return '<hh:borderFill id="' + id + '" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0">' +
      '<hh:slash type="NONE" Crooked="0" isCounter="0"/><hh:backSlash type="NONE" Crooked="0" isCounter="0"/>' +
      sides + '<hh:diagonal type="NONE" width="0.1 mm" color="#000000"/>' + brush + '</hh:borderFill>';
  }

  function charStyle(id, size, color, bold) {
    const metrics = [['fontRef', 0], ['ratio', 100], ['spacing', 0], ['relSz', 100], ['offset', 0]]
      .map(([tag, n]) => '<hh:' + tag + ' ' + languages.map(lang => lang + '="' + n + '"').join(' ') + '/>').join('');
    return '<hh:charPr id="' + id + '" height="' + size + '" textColor="' + color +
      '" shadeColor="none" useFontSpace="0" useKerning="0" symMark="NONE" borderFillIDRef="1">' +
      metrics + (bold ? '<hh:bold/>' : '') + '<hh:underline type="NONE" shape="SOLID" color="#000000"/>' +
      '<hh:strikeout shape="NONE" color="#000000"/><hh:outline type="NONE"/>' +
      '<hh:shadow type="NONE" color="#B2B2B2" offsetX="10" offsetY="10"/></hh:charPr>';
  }

  function paraStyle(id, alignment, before, after, spacing, fill = 1, inset = 0, keepWithNext = false) {
    const margins = [['intent', 0], ['left', inset], ['right', inset], ['prev', before], ['next', after]]
      .map(([tag, n]) => '<hc:' + tag + ' value="' + n + '" unit="HWPUNIT"/>').join('');
    return '<hh:paraPr id="' + id + '" tabPrIDRef="0" condense="0" fontLineHeight="0" snapToGrid="0" suppressLineNumbers="0" checked="0">' +
      '<hh:align horizontal="' + alignment + '" vertical="BASELINE"/><hh:heading type="NONE" idRef="0" level="0"/>' +
      '<hh:breakSetting breakLatinWord="BREAK_WORD" breakNonLatinWord="BREAK_WORD" widowOrphan="0" keepWithNext="' +
      Number(keepWithNext) + '" keepLines="0" pageBreakBefore="0" lineWrap="BREAK"/>' +
      '<hh:autoSpacing eAsianEng="0" eAsianNum="0"/><hh:margin>' + margins + '</hh:margin>' +
      '<hh:lineSpacing type="PERCENT" value="' + spacing + '" unit="HWPUNIT"/>' +
      '<hh:border borderFillIDRef="' + fill + '" offsetLeft="0" offsetRight="0" offsetTop="0" offsetBottom="0" connect="0" ignoreMargin="0"/></hh:paraPr>';
  }

  function headerXml(sectionCount) {
    const fonts = languages.map(lang => '<hh:fontface lang="' + lang.toUpperCase() + '" fontCnt="1">' +
      '<hh:font id="0" face="함초롬돋움" type="TTF" isEmbedded="0"><hh:typeInfo familyType="FCAT_GOTHIC" weight="6" proportion="4" contrast="0" strokeVariation="1" armStyle="1" letterform="1" midline="1" xHeight="1"/></hh:font></hh:fontface>').join('');
    return XML + '<hh:head ' + namespaces + ' version="1.4" secCnt="' + sectionCount + '">' +
      '<hh:beginNum page="1" footnote="1" endnote="1" pic="1" tbl="1" equation="1"/><hh:refList>' +
      '<hh:fontfaces itemCnt="7">' + fonts + '</hh:fontfaces><hh:borderFills itemCnt="6">' +
      border(1, false) + border(2, true) + border(3, true, '#E5E5E5') + border(4, true, '#F2F2F2') +
      border(5, true, '#D9D9D9') + border(6, false, '#305F81') +
      '</hh:borderFills><hh:charProperties itemCnt="9">' +
      charStyle(0, 1000, '#000000', false) + charStyle(1, 2000, '#000000', true) +
      charStyle(2, 950, '#333333', false) + charStyle(3, 1050, '#000000', true) +
      charStyle(4, 900, '#000000', false) + charStyle(5, 900, '#000000', true) +
      charStyle(6, 1150, '#000000', true) + charStyle(7, 1050, '#FFFFFF', true) + charStyle(8, 900, '#C00000', false) +
      '</hh:charProperties><hh:tabProperties itemCnt="1"><hh:tabPr id="0" autoTabLeft="0" autoTabRight="0"/></hh:tabProperties>' +
      numbering + '<hh:paraProperties itemCnt="10">' + paraStyle(0, 'LEFT', 0, 0, 125) + paraStyle(1, 'CENTER', 0, 0, 135) +
      paraStyle(2, 'LEFT', 0, 350, 135) + paraStyle(3, 'LEFT', 0, 650, 135) +
      paraStyle(4, 'CENTER', 300, 500, 150, 6, 1200) + paraStyle(5, 'LEFT', 380, 200, 115) +
      paraStyle(6, 'CENTER', 0, 0, 110) + paraStyle(7, 'LEFT', 0, 0, 110) +
      paraStyle(8, 'LEFT', 620, 200, 115, 1, 0, true) + paraStyle(9, 'LEFT', 0, 170, 110, 1, 0, true) + '</hh:paraProperties>' +
      '<hh:styles itemCnt="1"><hh:style id="0" type="PARA" name="바탕글" engName="Normal" paraPrIDRef="0" charPrIDRef="0" nextStyleIDRef="0" langID="1042" lockForm="0"/></hh:styles></hh:refList>' +
      '<hh:compatibleDocument targetProgram="HWP201X"><hh:layoutCompatibility/></hh:compatibleDocument>' +
      '<hh:docOption><hh:linkinfo path="" pageInherit="0" footnoteInherit="0"/></hh:docOption><hh:trackchageConfig flags="56"/></hh:head>';
  }

  function paragraph(contents, style = 0, newPage = false) {
    return '<hp:p id="0" paraPrIDRef="' + style + '" styleIDRef="0" pageBreak="' + Number(newPage) +
      '" columnBreak="0" merged="0">' + contents + '</hp:p>';
  }

  function textRun(value, charStyleId = 0) {
    const text = escaped(value).replace(/\r\n|\r|\n/g, '<hp:lineBreak/>');
    return '<hp:run charPrIDRef="' + charStyleId + '"><hp:t>' + text + '</hp:t></hp:run>';
  }

  function cell(row, col, paragraphs, {width = columnWidths[col], head = row === 0, height = head ? 2400 : 3800,
      background = head ? 3 : col === 0 ? 4 : 2, colSpan = 1, rowSpan = 1, office = false} = {}) {
    return '<hp:tc name="" header="' + Number(head) + '" hasMargin="0" protect="0" editable="0" dirty="0" borderFillIDRef="' + background + '">' +
      '<hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">' +
      paragraphs + '</hp:subList><hp:cellAddr colAddr="' + col + '" rowAddr="' + row + '"/><hp:cellSpan colSpan="' + colSpan + '" rowSpan="' + rowSpan + '"/>' +
      '<hp:cellSz width="' + width + '" height="' + height + '"/>' +
      '<hp:cellMargin ' + marginsForCell(office) + '/></hp:tc>';
  }

  function marginsForCell(office) {
    return office ? 'left="135" right="135" top="80" bottom="80"' : 'left="420" right="420" top="240" bottom="240"';
  }

  function locationLabel(lesson) {
    const location = lesson.location?.trim();
    return location ? '장소 · ' + location : '';
  }

  function timetable({ days, rows }, index) {
    const head = ['교시', ...days].map((label, col) => cell(0, col, paragraph(textRun(label, 3), 1))).join('');
    const body = rows.map((row, index) => {
      const periodCell = cell(index + 1, 0, paragraph(textRun(row.period, 3), 1));
      const cells = row.cells.map((lessons, day) => {
        const paragraphs = lessons.map((lesson, i) => {
          const subject = paragraph(textRun(lesson.subject, 3));
          const location = locationLabel(lesson);
          const endStyle = i < lessons.length - 1 ? 2 : 0;
          const details = paragraph(textRun([lesson.teacher, lesson.className].filter(Boolean).join(' · '), 2), location ? 0 : endStyle);
          return subject + details + (location ? paragraph(textRun(location, 2), endStyle) : '');
        }).join('') || paragraph(textRun(''));
        return cell(index + 1, day + 1, paragraphs);
      });
      return '<hp:tr>' + periodCell + cells.join('') + '</hp:tr>';
    }).join('');
    return tableXml(index, rows.length + 1, 6, '<hp:tr>' + head + '</hp:tr>' + body);
  }

  function gridTable(table, index, pageWidth) {
    const weights = table.headers.map((_, col) => table.widths?.[col] || 20);
    const totalWeight = weights.reduce((sum, value) => sum + value, 0);
    const widths = weights.map(weight => Math.floor(pageWidth * weight / totalWeight));
    widths[widths.length - 1] += pageWidth - widths.reduce((sum, value) => sum + value, 0);
    if (table.office) {
      const {headers, body} = (globalThis.AcademicOfficeLayout || require('./academic-office-layout.js')).grid(table);
      const rows = [...headers, ...body].map((row, n) => {
        const head = n < headers.length;
        const cells = row.map(({text, col, colSpan, rowSpan, role}) => {
          const label = role === 'label', total = role === 'total', sunday = role === 'sunday';
          const centered = head || label || total || sunday || role === 'center' || typeof text === 'number';
          const style = sunday ? 8 : total || head ? 5 : 4;
          return cell(n, col, paragraph(textRun(text, style), centered ? 6 : 7), {
            width: widths.slice(col, col + colSpan).reduce((sum, size) => sum + size, 0),
            height: (head ? 1450 : table.rowHeight || 1280) * rowSpan,
            background: head ? 3 : total ? 5 : label ? 4 : 2, colSpan, rowSpan, head, office: true
          });
        });
        return '<hp:tr>' + cells.join('') + '</hp:tr>';
      });
      return tableXml(index, rows.length, widths.length, rows.join(''), pageWidth, true);
    }
    const rowHeight = Number.isSafeInteger(table.rowHeight) && table.rowHeight > 0 ? table.rowHeight : 2100;
    const rows = [table.headers, ...table.rows].map((row, n) => '<hp:tr>' + row.map((value, col) => cell(n, col,
      paragraph(textRun(value, n === 0 ? 3 : 0), n === 0 || typeof value === 'number' ? 1 : 0),
      {width: widths[col], height: n === 0 ? 2400 : rowHeight})).join('') + '</hp:tr>');
    return tableXml(index, rows.length, widths.length, rows.join(''), pageWidth);
  }

  function tableXml(index, rowCount, columnCount, rows, tableWidth = width, office = false) {
    return '<hp:tbl id="' + (1200000001 + index) + '" zOrder="' + index + '" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="1" rowCnt="' + rowCount + '" colCnt="' + columnCount + '" cellSpacing="0" borderFillIDRef="2" noAdjust="0">' +
      '<hp:sz width="' + tableWidth + '" widthRelTo="ABSOLUTE" height="0" heightRelTo="ABSOLUTE" protect="0"/>' +
      '<hp:pos treatAsChar="0" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/>' +
      '<hp:outMargin left="0" right="0" top="0" bottom="0"/><hp:inMargin ' + marginsForCell(office) + '/>' +
      rows + '</hp:tbl>';
  }

  function sectionXml({tables, format, start}) {
    const office = format !== 'timetable';
    const portrait = format === 'portrait';
    const sideMargin = office ? 5669 : 3402;
    const pageWidth = office ? (portrait ? 59528 : 84186) - 2 * sideMargin : width;
    const properties = '<hp:pagePr landscape="' + (portrait ? 'WIDELY' : 'NARROWLY') +
      '" width="59528" height="84186" gutterType="LEFT_ONLY"><hp:margin header="' + (office ? 2834 : 0) +
      '" footer="' + (office ? 2834 : 0) + '" gutter="0" left="' + sideMargin + '" right="' + sideMargin +
      '" top="' + (office ? 2834 : 2835) + '" bottom="' + (office ? 2834 : 2835) + '"/></hp:pagePr>';
    const setup = '<hp:run charPrIDRef="0">' + sectionProperties(properties) +
      '<hp:ctrl><hp:colPr id="" type="NEWSPAPER" layout="LEFT" colCount="1" sameSz="1" sameGap="0"/></hp:ctrl></hp:run>';
    const body = tables.map((table, index) => {
      const first = index === 0;
      const continued = !first && !!table.office?.continuePage;
      const headings = [];
      if (office && !continued) {
        if (table.office.caption) headings.push([table.office.caption, 6, 2]);
        if (table.office.banner) headings.push([table.office.banner, 7, 4]);
      }
      const standalone = table.office?.standalone;
      headings.push([table.title, standalone ? 6 : office ? 0 : 1, standalone ? 8 : office ? 5 : 2]);
      if (table.subtitle && !continued) headings.push([table.subtitle, office ? 4 : 2, standalone ? 9 : office ? 7 : 3]);
      const heading = headings.map(([label, char, para], n) => paragraph((first && !n ? setup : '') + textRun(label, char),
        para, !first && !continued && !table.office?.flow && !n)).join('');
      const contents = table.headers ? gridTable(table, start + index, pageWidth) : timetable(table, start + index);
      const anchor = '<hp:run charPrIDRef="0">' + contents + '<hp:t/></hp:run>';
      return heading + paragraph(anchor);
    }).join('');
    return XML + '<hs:sec ' + namespaces + '>' + body + '</hs:sec>';
  }

  function packageFiles(title, tables) {
    // Hangul stores page geometry per section. Keep consecutive tables together while it matches.
    const sections = [];
    for (const [index, table] of tables.entries()) {
      const format = table.office ? table.office.orientation || 'portrait' : 'timetable';
      if (sections.at(-1)?.format !== format) sections.push({format, start:index, tables:[]});
      sections.at(-1).tables.push(table);
    }
    const sectionIds = sections.map((_,index) => 'section' + index);
    const manifest = '<opf:manifest><opf:item id="header" href="Contents/header.xml" media-type="application/xml"/>' +
      sectionIds.map(id => '<opf:item id="' + id + '" href="Contents/' + id + '.xml" media-type="application/xml"/>').join('') +
      '<opf:item id="settings" href="settings.xml" media-type="application/xml"/></opf:manifest>';
    const opf = XML + '<opf:package xmlns:opf="http://www.idpf.org/2007/opf/" version="" unique-identifier="" id="">' +
      '<opf:metadata><opf:title>' + escaped(title) + '</opf:title><opf:language>ko</opf:language></opf:metadata>' + manifest +
      '<opf:spine><opf:itemref idref="header" linear="yes"/>' + sectionIds.map(id => '<opf:itemref idref="' + id + '" linear="yes"/>').join('') + '</opf:spine></opf:package>';
    const rdf = 'http://www.hancom.co.kr/hwpml/2016/meta/pkg#';
    const parts = [['Contents/header.xml', 'HeaderFile'], ...sectionIds.map(id => ['Contents/' + id + '.xml', 'SectionFile'])].map(([path, type]) =>
      '<rdf:Description rdf:about=""><pkg:hasPart rdf:resource="' + path + '"/></rdf:Description>' +
      '<rdf:Description rdf:about="' + path + '"><rdf:type rdf:resource="' + rdf + type + '"/></rdf:Description>').join('');
    const previewLesson = lesson => {
      const parts = [lesson.subject, lesson.teacher, lesson.className];
      const location = locationLabel(lesson);
      if (location) parts.push(location);
      return parts.join(' ');
    };
    const previews = tables.map(table => {
      const headerRows = table.office?.headerRows?.map(row => row.map(cell => cell.text ?? cell)) || [table.headers];
      const records = table.headers ? [...headerRows, ...table.rows] : [
        ['교시', ...table.days], ...table.rows.map(row => [row.period, ...row.cells.map(lessons =>
          lessons.map(previewLesson).join(' / '))])];
      return [table.office?.caption, table.office?.banner, table.title, table.subtitle, ...records.map(row => row.join('\t'))].filter(Boolean).join('\r\n');
    });
    if (title !== tables[0].title) previews.unshift(title);
    const preview = previews.join('\r\n\r\n');
    return [
      ['mimetype', MIME],
      ['version.xml', XML + '<hv:HCFVersion xmlns:hv="' + NS + 'version" tagetApplication="WORDPROCESSOR" major="5" minor="1" micro="0" buildNumber="1" os="1" xmlVersion="1.4" application="짜봄" appVersion="1.0"/>'],
      ['Contents/header.xml', headerXml(sections.length)], ...sections.map((section,index) => ['Contents/' + sectionIds[index] + '.xml', sectionXml(section)]), ['Contents/content.hpf', opf],
      ['settings.xml', XML + '<ha:HWPApplicationSetting xmlns:ha="' + NS + 'app"><ha:CaretPosition listIDRef="0" paraIDRef="0" pos="0"/></ha:HWPApplicationSetting>'],
      ['Preview/PrvText.txt', preview],
      ['META-INF/container.rdf', XML + '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:pkg="' + rdf + '">' + parts + '<rdf:Description rdf:about=""><rdf:type rdf:resource="' + rdf + 'Document"/></rdf:Description></rdf:RDF>'],
      ['META-INF/container.xml', XML + '<ocf:container xmlns:ocf="urn:oasis:names:tc:opendocument:xmlns:container"><ocf:rootfiles><ocf:rootfile full-path="Contents/content.hpf" media-type="application/hwpml-package+xml"/><ocf:rootfile full-path="Preview/PrvText.txt" media-type="text/plain"/><ocf:rootfile full-path="META-INF/container.rdf" media-type="application/rdf+xml"/></ocf:rootfiles></ocf:container>'],
      ['META-INF/manifest.xml', XML + '<odf:manifest xmlns:odf="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"/>']
    ];
  }


  function create(data) {
    const tables = data?.tables === undefined ? [data] : data.tables;
    if (!Array.isArray(tables) || !tables.length || tables.some(table =>
        Array.isArray(table?.headers) ? (!table.headers.length || !Array.isArray(table.rows) ||
          table.rows.some(row => !Array.isArray(row) || row.length !== table.headers.length)) :
          (!Array.isArray(table?.days) || table.days.length !== 5 || !Array.isArray(table.rows) ||
          table.rows.some(row => !row || !Array.isArray(row.cells) || row.cells.length !== 5 || !row.cells.every(Array.isArray))))) {
      throw new Error('주중 5일의 교시별 시간표가 필요합니다.');
    }
    const zip = globalThis.TimetableZip || require('./zip.js');
    return zip.create(packageFiles(data.title, tables), MIME);
  }

  globalThis.TimetableHwpx = Object.freeze({ create });
})();
