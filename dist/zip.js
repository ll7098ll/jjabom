(() => {
  'use strict';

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

  // Store entries in the supplied order. HWPX readers expect the MIME entry first.
  function create(files, mime) {
    const localParts = [], centralParts = [];
    const encode = new TextEncoder();
    let offset = 0, centralSize = 0;
    for (const [path, value] of files) {
      const name = encode.encode(path);
      const data = value instanceof Uint8Array ? value : encode.encode(value);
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
    return new Blob([...localParts, ...centralParts, end.bytes], { type: mime });
  }

  const api = Object.freeze({ create });
  globalThis.TimetableZip = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
