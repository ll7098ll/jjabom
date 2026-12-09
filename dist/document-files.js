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

  async function zip(data, format) {
    const files = [];
    for (const [index,table] of data.tables.entries()) {
      const title = filename(table.title);
      const blob = create({title,tables:[table]},format);
      const prefix = String(index+1).padStart(String(data.tables.length).length, '0');
      files.push([prefix+' '+title+'.'+format,new Uint8Array(await blob.arrayBuffer())]);
    }
    return TimetableZip.create(files,'application/zip');
  }

  const api = {filename,create,download,zip};
  globalThis.DocumentFiles = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
