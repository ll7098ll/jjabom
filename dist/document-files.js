(() => {
  'use strict';

  const filename = value => String(value).replace(/[<>:"/\\|?*\u0000-\u001F]/g,'_').trim().slice(0,140);

  function create(data, format) {
    const writer = format === 'xlsx' ? globalThis.TimetableXlsx : globalThis.TimetableHwpx;
    return writer.create(data);
  }

  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.hidden = true;
    document.body.append(link);
    try { link.click(); } finally {
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url),30000);
    }
  }

  async function zipReports(reports, format) {
    const files = [];
    for (const [index,report] of reports.entries()) {
      const title = filename(report.title);
      const blob = create(report,format);
      const prefix = String(index+1).padStart(String(reports.length).length, '0');
      files.push([prefix+' '+title+'.'+format,new Uint8Array(await blob.arrayBuffer())]);
    }
    return TimetableZip.create(files,'application/zip');
  }

  function zip(data, format) {
    return zipReports(data.tables.map(table=>({title:table.title,tables:[table]})),format);
  }

  const api = {filename,create,download,zip,zipReports};
  globalThis.DocumentFiles = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
