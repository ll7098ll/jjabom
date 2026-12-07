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
  const sectionProperties = '<hp:secPr id="" textDirection="HORIZONTAL" spaceColumns="1134" tabStop="8000" tabStopVal="4000" tabStopUnit="HWPUNIT" outlineShapeIDRef="1" memoShapeIDRef="0" textVerticalWidthHead="0" masterPageCnt="0"><hp:grid lineGrid="0" charGrid="0" wonggojiFormat="0"/><hp:startNum pageStartsOn="BOTH" page="0" pic="0" tbl="0" equation="0"/><hp:visibility hideFirstHeader="0" hideFirstFooter="0" hideFirstMasterPage="0" border="SHOW_ALL" fill="SHOW_ALL" hideFirstPageNum="0" hideFirstEmptyLine="0" showLineNumber="0"/><hp:lineNumberShape restartType="0" countBy="0" distance="0" startNumber="0"/><hp:pagePr landscape="NARROWLY" width="59528" height="84186" gutterType="LEFT_ONLY"><hp:margin header="0" footer="0" gutter="0" left="3402" right="3402" top="2835" bottom="2835"/></hp:pagePr><hp:footNotePr><hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar=")" supscript="0"/><hp:noteLine length="-1" type="SOLID" width="0.12 mm" color="#000000"/><hp:noteSpacing betweenNotes="283" belowLine="567" aboveLine="850"/><hp:numbering type="CONTINUOUS" newNum="1"/><hp:placement place="EACH_COLUMN" beneathText="0"/></hp:footNotePr><hp:endNotePr><hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar=")" supscript="0"/><hp:noteLine length="14692344" type="SOLID" width="0.12 mm" color="#000000"/><hp:noteSpacing betweenNotes="0" belowLine="567" aboveLine="850"/><hp:numbering type="CONTINUOUS" newNum="1"/><hp:placement place="END_OF_DOCUMENT" beneathText="0"/></hp:endNotePr><hp:pageBorderFill type="BOTH" borderFillIDRef="1" textBorder="PAPER" headerInside="0" footerInside="0" fillArea="PAPER"><hp:offset left="1417" right="1417" top="1417" bottom="1417"/></hp:pageBorderFill><hp:pageBorderFill type="EVEN" borderFillIDRef="1" textBorder="PAPER" headerInside="0" footerInside="0" fillArea="PAPER"><hp:offset left="1417" right="1417" top="1417" bottom="1417"/></hp:pageBorderFill><hp:pageBorderFill type="ODD" borderFillIDRef="1" textBorder="PAPER" headerInside="0" footerInside="0" fillArea="PAPER"><hp:offset left="1417" right="1417" top="1417" bottom="1417"/></hp:pageBorderFill></hp:secPr>';
  const numbering = '<hh:numberings itemCnt="1"><hh:numbering id="1" start="0"><hh:paraHead start="1" level="1" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="DIGIT" charPrIDRef="4294967295" checkable="0">^1.</hh:paraHead><hh:paraHead start="1" level="2" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="HANGUL_SYLLABLE" charPrIDRef="4294967295" checkable="0">^2.</hh:paraHead><hh:paraHead start="1" level="3" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="DIGIT" charPrIDRef="4294967295" checkable="0">^3)</hh:paraHead><hh:paraHead start="1" level="4" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="HANGUL_SYLLABLE" charPrIDRef="4294967295" checkable="0">^4)</hh:paraHead><hh:paraHead start="1" level="5" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="DIGIT" charPrIDRef="4294967295" checkable="0">(^5)</hh:paraHead><hh:paraHead start="1" level="6" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="HANGUL_SYLLABLE" charPrIDRef="4294967295" checkable="0">(^6)</hh:paraHead><hh:paraHead start="1" level="7" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="CIRCLED_DIGIT" charPrIDRef="4294967295" checkable="1">^7</hh:paraHead><hh:paraHead start="1" level="8" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="CIRCLED_HANGUL_SYLLABLE" charPrIDRef="4294967295" checkable="1">^8</hh:paraHead><hh:paraHead start="1" level="9" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="HANGUL_JAMO" charPrIDRef="4294967295" checkable="0"/><hh:paraHead start="1" level="10" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="ROMAN_SMALL" charPrIDRef="4294967295" checkable="1"/></hh:numbering></hh:numberings>';

  function escaped(value) {
    return String(value ?? '').replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '\uFFFD')
      .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;').replaceAll("'", '&apos;');
  }

  function border(id, edges, fill) {
    const style = edges ? 'SOLID' : 'NONE';
    const sides = ['leftBorder', 'rightBorder', 'topBorder', 'bottomBorder']
      .map(side => '<hh:' + side + ' type="' + style + '" width="0.12 mm" color="#A6B8BC"/>').join('');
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

  function paraStyle(id, alignment, before, after, spacing) {
    const margins = [['intent', 0], ['left', 0], ['right', 0], ['prev', before], ['next', after]]
      .map(([tag, n]) => '<hc:' + tag + ' value="' + n + '" unit="HWPUNIT"/>').join('');
    return '<hh:paraPr id="' + id + '" tabPrIDRef="0" condense="0" fontLineHeight="0" snapToGrid="0" suppressLineNumbers="0" checked="0">' +
      '<hh:align horizontal="' + alignment + '" vertical="BASELINE"/><hh:heading type="NONE" idRef="0" level="0"/>' +
      '<hh:breakSetting breakLatinWord="BREAK_WORD" breakNonLatinWord="BREAK_WORD" widowOrphan="0" keepWithNext="0" keepLines="0" pageBreakBefore="0" lineWrap="BREAK"/>' +
      '<hh:autoSpacing eAsianEng="0" eAsianNum="0"/><hh:margin>' + margins + '</hh:margin>' +
      '<hh:lineSpacing type="PERCENT" value="' + spacing + '" unit="HWPUNIT"/>' +
      '<hh:border borderFillIDRef="1" offsetLeft="0" offsetRight="0" offsetTop="0" offsetBottom="0" connect="0" ignoreMargin="0"/></hh:paraPr>';
  }

  function headerXml() {
    const fonts = languages.map(lang => '<hh:fontface lang="' + lang.toUpperCase() + '" fontCnt="1">' +
      '<hh:font id="0" face="맑은 고딕" type="TTF" isEmbedded="0"><hh:typeInfo familyType="FCAT_GOTHIC" weight="6" proportion="4" contrast="0" strokeVariation="1" armStyle="1" letterform="1" midline="1" xHeight="1"/></hh:font></hh:fontface>').join('');
    return XML + '<hh:head ' + namespaces + ' version="1.4" secCnt="1">' +
      '<hh:beginNum page="1" footnote="1" endnote="1" pic="1" tbl="1" equation="1"/><hh:refList>' +
      '<hh:fontfaces itemCnt="7">' + fonts + '</hh:fontfaces><hh:borderFills itemCnt="4">' +
      border(1, false) + border(2, true) + border(3, true, '#DCEBE8') + border(4, true, '#F0F5F4') +
      '</hh:borderFills><hh:charProperties itemCnt="5">' +
      charStyle(0, 1000, '#253C40', false) + charStyle(1, 2000, '#183F42', true) +
      charStyle(2, 950, '#475E60', false) + charStyle(3, 1050, '#214D4D', true) + charStyle(4, 1050, '#253C40', true) +
      '</hh:charProperties><hh:tabProperties itemCnt="1"><hh:tabPr id="0" autoTabLeft="0" autoTabRight="0"/></hh:tabProperties>' +
      numbering + '<hh:paraProperties itemCnt="4">' + paraStyle(0, 'LEFT', 0, 0, 125) + paraStyle(1, 'CENTER', 0, 0, 135) +
      paraStyle(2, 'LEFT', 0, 350, 135) + paraStyle(3, 'LEFT', 0, 650, 135) + '</hh:paraProperties>' +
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

  function cell(row, col, paragraphs) {
    const head = row === 0;
    const background = head ? 3 : col === 0 ? 4 : 2;
    return '<hp:tc name="" header="' + Number(head) + '" hasMargin="0" protect="0" editable="0" dirty="0" borderFillIDRef="' + background + '">' +
      '<hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">' +
      paragraphs + '</hp:subList><hp:cellAddr colAddr="' + col + '" rowAddr="' + row + '"/><hp:cellSpan colSpan="1" rowSpan="1"/>' +
      '<hp:cellSz width="' + columnWidths[col] + '" height="' + (head ? 2400 : 3800) + '"/>' +
      '<hp:cellMargin left="420" right="420" top="240" bottom="240"/></hp:tc>';
  }

  function timetable({ days, rows }, index) {
    const head = ['교시', ...days].map((label, col) => cell(0, col, paragraph(textRun(label, 3), 1))).join('');
    const body = rows.map((row, index) => {
      const periodCell = cell(index + 1, 0, paragraph(textRun(row.period, 3), 1));
      const cells = row.cells.map((lessons, day) => {
        const paragraphs = lessons.map((lesson, i) => {
          const subject = paragraph(textRun(lesson.subject, 4));
          const details = paragraph(textRun([lesson.teacher, lesson.className].filter(Boolean).join(' · '), 2), i < lessons.length - 1 ? 2 : 0);
          return subject + details;
        }).join('') || paragraph(textRun(''));
        return cell(index + 1, day + 1, paragraphs);
      });
      return '<hp:tr>' + periodCell + cells.join('') + '</hp:tr>';
    }).join('');
    return '<hp:tbl id="' + (1200000001 + index) + '" zOrder="' + index + '" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="1" rowCnt="' + (rows.length + 1) + '" colCnt="6" cellSpacing="0" borderFillIDRef="2" noAdjust="0">' +
      '<hp:sz width="' + width + '" widthRelTo="ABSOLUTE" height="0" heightRelTo="ABSOLUTE" protect="0"/>' +
      '<hp:pos treatAsChar="0" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/>' +
      '<hp:outMargin left="0" right="0" top="0" bottom="0"/><hp:inMargin left="420" right="420" top="240" bottom="240"/>' +
      '<hp:tr>' + head + '</hp:tr>' + body + '</hp:tbl>';
  }

  function sectionXml(tables) {
    const setup = '<hp:run charPrIDRef="0">' + sectionProperties +
      '<hp:ctrl><hp:colPr id="" type="NEWSPAPER" layout="LEFT" colCount="1" sameSz="1" sameGap="0"/></hp:ctrl></hp:run>';
    const body = tables.map((table, index) => {
      const first = index === 0;
      const heading = paragraph((first ? setup : '') + textRun(table.title, 1), 2, !first);
      const subtitle = table.subtitle ? paragraph(textRun(table.subtitle, 2), 3) : '';
      const anchor = '<hp:run charPrIDRef="0">' + timetable(table, index) + '<hp:t/></hp:run>';
      return heading + subtitle + paragraph(anchor);
    }).join('');
    return XML + '<hs:sec ' + namespaces + '>' + body + '</hs:sec>';
  }

  function packageFiles(title, tables) {
    const manifest = '<opf:manifest><opf:item id="header" href="Contents/header.xml" media-type="application/xml"/>' +
      '<opf:item id="section0" href="Contents/section0.xml" media-type="application/xml"/><opf:item id="settings" href="settings.xml" media-type="application/xml"/></opf:manifest>';
    const opf = XML + '<opf:package xmlns:opf="http://www.idpf.org/2007/opf/" version="" unique-identifier="" id="">' +
      '<opf:metadata><opf:title>' + escaped(title) + '</opf:title><opf:language>ko</opf:language></opf:metadata>' + manifest +
      '<opf:spine><opf:itemref idref="header" linear="yes"/><opf:itemref idref="section0" linear="yes"/></opf:spine></opf:package>';
    const rdf = 'http://www.hancom.co.kr/hwpml/2016/meta/pkg#';
    const parts = [['Contents/header.xml', 'HeaderFile'], ['Contents/section0.xml', 'SectionFile']].map(([path, type]) =>
      '<rdf:Description rdf:about=""><pkg:hasPart rdf:resource="' + path + '"/></rdf:Description>' +
      '<rdf:Description rdf:about="' + path + '"><rdf:type rdf:resource="' + rdf + type + '"/></rdf:Description>').join('');
    const previews = tables.map(table => [table.title, table.subtitle, ['교시', ...table.days].join('\t'), ...table.rows.map(row =>
      [row.period, ...row.cells.map(lessons => lessons.map(l => [l.subject, l.teacher, l.className].join(' ')).join(' / '))].join('\t'))].filter(Boolean).join('\r\n'));
    if (title !== tables[0].title) previews.unshift(title);
    const preview = previews.join('\r\n\r\n');
    return [
      ['mimetype', MIME],
      ['version.xml', XML + '<hv:HCFVersion xmlns:hv="' + NS + 'version" tagetApplication="WORDPROCESSOR" major="5" minor="1" micro="0" buildNumber="1" os="1" xmlVersion="1.4" application="전담시간표 생성기" appVersion="1.0"/>'],
      ['Contents/header.xml', headerXml()], ['Contents/section0.xml', sectionXml(tables)], ['Contents/content.hpf', opf],
      ['settings.xml', XML + '<ha:HWPApplicationSetting xmlns:ha="' + NS + 'app"><ha:CaretPosition listIDRef="0" paraIDRef="0" pos="0"/></ha:HWPApplicationSetting>'],
      ['Preview/PrvText.txt', preview],
      ['META-INF/container.rdf', XML + '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:pkg="' + rdf + '">' + parts + '<rdf:Description rdf:about=""><rdf:type rdf:resource="' + rdf + 'Document"/></rdf:Description></rdf:RDF>'],
      ['META-INF/container.xml', XML + '<ocf:container xmlns:ocf="urn:oasis:names:tc:opendocument:xmlns:container"><ocf:rootfiles><ocf:rootfile full-path="Contents/content.hpf" media-type="application/hwpml-package+xml"/><ocf:rootfile full-path="Preview/PrvText.txt" media-type="text/plain"/><ocf:rootfile full-path="META-INF/container.rdf" media-type="application/rdf+xml"/></ocf:rootfiles></ocf:container>'],
      ['META-INF/manifest.xml', XML + '<odf:manifest xmlns:odf="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"/>']
    ];
  }

  const crcTable = Uint32Array.from({ length: 256 }, (_, byte) => {
    let value = byte;
    for (let i = 0; i < 8; i++) value = (value >>> 1) ^ ((value & 1) ? 0xEDB88320 : 0);
    return value >>> 0;
  });

  function crc32(bytes) {
    let value = 0xFFFFFFFF;
    for (const byte of bytes) value = (value >>> 8) ^ crcTable[(byte ^ value) & 255];
    return (value ^ 0xFFFFFFFF) >>> 0;
  }

  function record(size, signature) {
    const bytes = new Uint8Array(size);
    const view = new DataView(bytes.buffer);
    view.setUint32(0, signature, true);
    return { bytes, word: (offset, n) => view.setUint16(offset, n, true), dword: (offset, n) => view.setUint32(offset, n, true) };
  }

  // ZIP STORE keeps the MIME entry first and uncompressed, and works directly from file://.
  function zip(files) {
    const localParts = [], centralParts = [];
    const encode = new TextEncoder();
    let offset = 0, centralSize = 0;
    for (const [path, value] of files) {
      const name = encode.encode(path);
      const data = encode.encode(value);
      const checksum = crc32(data);
      const local = record(30, 0x04034B50);
      local.word(4, 20); local.word(6, 0x0800); local.word(12, 0x21);
      local.dword(14, checksum); local.dword(18, data.length); local.dword(22, data.length); local.word(26, name.length);
      const central = record(46, 0x02014B50);
      central.word(4, 20); central.word(6, 20); central.word(8, 0x0800); central.word(14, 0x21);
      central.dword(16, checksum); central.dword(20, data.length); central.dword(24, data.length);
      central.word(28, name.length); central.dword(42, offset);
      localParts.push(local.bytes, name, data);
      centralParts.push(central.bytes, name);
      offset += 30 + name.length + data.length;
      centralSize += 46 + name.length;
    }
    const end = record(22, 0x06054B50);
    end.word(8, files.length); end.word(10, files.length); end.dword(12, centralSize); end.dword(16, offset);
    return new Blob([...localParts, ...centralParts, end.bytes], { type: MIME });
  }

  function create(data) {
    const tables = data?.tables === undefined ? [data] : data.tables;
    if (!Array.isArray(tables) || !tables.length || tables.some(table => !table ||
        !Array.isArray(table.days) || table.days.length !== 5 || !Array.isArray(table.rows) ||
        table.rows.some(row => !row || !Array.isArray(row.cells) || row.cells.length !== 5 || !row.cells.every(Array.isArray)))) {
      throw new Error('주중 5일의 교시별 시간표가 필요합니다.');
    }
    return zip(packageFiles(data.title, tables));
  }

  globalThis.TimetableHwpx = Object.freeze({ create });
})();
