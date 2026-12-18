/* ==========================================================================
   exif.js — lê a data em que a foto foi tirada (metadado EXIF de arquivos JPEG).
   Usada para sugerir automaticamente o ano, o mês e o dia de cada foto enviada.
   Se a foto não tiver esse metadado (PNG, WhatsApp, capturas de tela...), devolve null.
   ========================================================================== */
(function (root) {
  'use strict';
  const NH = (root.NH = root.NH || {});

  const TAG_EXIF_IFD = 0x8769;
  const TAG_DATETIME = 0x0132;
  const TAG_DATETIME_ORIGINAL = 0x9003;
  const TAG_DATETIME_DIGITIZED = 0x9004;

  /** 'AAAA:MM:DD HH:MM:SS' -> 'AAAA-MM-DD' (ou null se for inválido). */
  function exifStringToISO(s) {
    const m = /^(\d{4}):(\d{2}):(\d{2})/.exec(s);
    if (!m) return null;
    const iso = `${m[1]}-${m[2]}-${m[3]}`;
    const U = NH.utils || (typeof require === 'function' ? require('./utils.js') : null);
    const p = U && U.parseISO(iso);
    return p && p.y >= 1900 ? iso : null;
  }

  /** Lê as datas do bloco TIFF dentro do EXIF. */
  function parseTiff(view, base, end) {
    if (base + 8 > end) return null;
    const bo = view.getUint16(base);
    const little = bo === 0x4949;
    if (!little && bo !== 0x4d4d) return null;
    if (view.getUint16(base + 2, little) !== 42) return null;

    const readAscii = (entry) => {
      const count = view.getUint32(entry + 4, little);
      const valueAt = count <= 4 ? entry + 8 : base + view.getUint32(entry + 8, little);
      if (valueAt < base || valueAt + count > end || count < 10) return null;
      let out = '';
      for (let i = 0; i < count; i++) {
        const c = view.getUint8(valueAt + i);
        if (c === 0) break;
        out += String.fromCharCode(c);
      }
      return out;
    };

    const readIfd = (offset) => {
      const result = {};
      const start = base + offset;
      if (offset < 8 || start + 2 > end) return result;
      const count = view.getUint16(start, little);
      for (let i = 0; i < count; i++) {
        const entry = start + 2 + i * 12;
        if (entry + 12 > end) break;
        const tag = view.getUint16(entry, little);
        if (tag === TAG_EXIF_IFD) result.exifIfd = view.getUint32(entry + 8, little);
        else if (tag === TAG_DATETIME || tag === TAG_DATETIME_ORIGINAL || tag === TAG_DATETIME_DIGITIZED) {
          result[tag] = readAscii(entry);
        }
      }
      return result;
    };

    const ifd0 = readIfd(view.getUint32(base + 4, little));
    const exif = ifd0.exifIfd ? readIfd(ifd0.exifIfd) : {};
    const raw = exif[TAG_DATETIME_ORIGINAL] || exif[TAG_DATETIME_DIGITIZED] || ifd0[TAG_DATETIME] || null;
    return raw ? exifStringToISO(raw) : null;
  }

  /** Recebe os primeiros bytes de um arquivo (ArrayBuffer) e devolve 'AAAA-MM-DD' ou null. */
  function readExifDateFromBuffer(buffer) {
    try {
      const view = new DataView(buffer);
      if (view.byteLength < 12 || view.getUint16(0) !== 0xffd8) return null; // não é JPEG
      let off = 2;
      while (off + 4 <= view.byteLength) {
        if (view.getUint8(off) !== 0xff) return null;
        const marker = view.getUint8(off + 1);
        if (marker === 0xff) { off += 1; continue; } // bytes de preenchimento
        if (marker === 0xda || marker === 0xd9) return null; // começo da imagem: acabaram os metadados
        const len = view.getUint16(off + 2);
        if (marker === 0xe1 && view.getUint32(off + 4) === 0x45786966 && view.getUint16(off + 8) === 0) {
          return parseTiff(view, off + 10, Math.min(off + 2 + len, view.byteLength));
        }
        off += 2 + len;
      }
    } catch (e) { /* arquivo fora do padrão: ignora */ }
    return null;
  }

  /** Lê a data de um File/Blob. Nunca lança erro. */
  async function readExifDate(file) {
    try {
      const head = await file.slice(0, 262144).arrayBuffer();
      return readExifDateFromBuffer(head);
    } catch (e) { return null; }
  }

  const api = { readExifDate, readExifDateFromBuffer };
  NH.exif = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
