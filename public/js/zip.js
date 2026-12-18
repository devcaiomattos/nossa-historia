/* ==========================================================================
   zip.js — criador e leitor de arquivos ZIP, simples e sem dependências.
   Usado no backup: o arquivo .zip contém um "dados.json" e todas as fotos
   como arquivos JPG comuns, então dá para abrir o backup em qualquer
   computador e ver as fotos mesmo sem este site.
   • Criação: sem compressão (as fotos JPG já são comprimidas).
   • Leitura: aceita "sem compressão" e "deflate" (caso o ZIP seja refeito pelo sistema).
   • Cada arquivo tem o CRC-32 conferido ao ler, para detectar backup corrompido.
   ========================================================================== */
(function (root) {
  'use strict';
  const NH = (root.NH = root.NH || {});

  /* ---------- CRC-32 ---------- */
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes, previous) {
    let c = (previous || 0) ^ 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  /** CRC-32 de um Blob, lido em pedaços de 4 MB para não gastar memória. */
  async function crcOfBlob(blob) {
    const CHUNK = 4 * 1024 * 1024;
    let crc = 0;
    for (let pos = 0; pos < blob.size; pos += CHUNK) {
      const buf = await blob.slice(pos, Math.min(pos + CHUNK, blob.size)).arrayBuffer();
      crc = crc32(new Uint8Array(buf), crc);
    }
    return crc;
  }

  const toBlob = (data) => (data instanceof Blob ? data : new Blob([data]));

  function dosDateTime(d) {
    const date = d || new Date();
    const year = Math.max(1980, date.getFullYear());
    return {
      time: (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1),
      date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
    };
  }

  /* ---------- Criação ---------- */
  /**
   * entries: [{ name: 'pasta/arquivo.jpg', data: Blob | string | Uint8Array }]
   * Devolve um Blob (application/zip).
   */
  async function createZip(entries, onProgress) {
    const enc = new TextEncoder();
    const parts = [];
    const central = [];
    const stamp = dosDateTime();
    let offset = 0;

    for (let i = 0; i < entries.length; i++) {
      const blob = toBlob(entries[i].data);
      const nameBytes = enc.encode(entries[i].name);
      if (blob.size > 0xffffffff) throw new Error(`O arquivo "${entries[i].name}" é grande demais para o backup.`);
      const crc = await crcOfBlob(blob);

      const header = new Uint8Array(30 + nameBytes.length);
      const dv = new DataView(header.buffer);
      dv.setUint32(0, 0x04034b50, true);   // assinatura do cabeçalho local
      dv.setUint16(4, 20, true);           // versão necessária
      dv.setUint16(6, 0x0800, true);       // nomes em UTF-8
      dv.setUint16(8, 0, true);            // método 0 = sem compressão
      dv.setUint16(10, stamp.time, true);
      dv.setUint16(12, stamp.date, true);
      dv.setUint32(14, crc, true);
      dv.setUint32(18, blob.size, true);
      dv.setUint32(22, blob.size, true);
      dv.setUint16(26, nameBytes.length, true);
      dv.setUint16(28, 0, true);
      header.set(nameBytes, 30);

      parts.push(header, blob);
      central.push({ nameBytes, crc, size: blob.size, offset });
      offset += header.length + blob.size;
      if (onProgress) onProgress(i + 1, entries.length);
    }

    const cdStart = offset;
    let cdSize = 0;
    for (const c of central) {
      const rec = new Uint8Array(46 + c.nameBytes.length);
      const dv = new DataView(rec.buffer);
      dv.setUint32(0, 0x02014b50, true);   // assinatura do diretório central
      dv.setUint16(4, 20, true);
      dv.setUint16(6, 20, true);
      dv.setUint16(8, 0x0800, true);
      dv.setUint16(10, 0, true);
      dv.setUint16(12, stamp.time, true);
      dv.setUint16(14, stamp.date, true);
      dv.setUint32(16, c.crc, true);
      dv.setUint32(20, c.size, true);
      dv.setUint32(24, c.size, true);
      dv.setUint16(28, c.nameBytes.length, true);
      dv.setUint32(42, c.offset, true);
      rec.set(c.nameBytes, 46);
      parts.push(rec);
      cdSize += rec.length;
    }

    if (central.length > 0xffff || cdStart + cdSize > 0xffffffff) {
      throw new Error('O backup ficou grande demais para um único arquivo ZIP (limite de 4 GB).');
    }
    const end = new Uint8Array(22);
    const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, central.length, true);
    ev.setUint16(10, central.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, cdStart, true);
    parts.push(end);
    return new Blob(parts, { type: 'application/zip' });
  }

  /* ---------- Leitura ---------- */
  /** Abre um File/Blob ZIP e devolve um leitor. Lança erro em português se o arquivo não servir. */
  async function readZip(file) {
    const notZip = () => new Error('Este arquivo não é um backup válido (não é um ZIP, ou está incompleto).');
    if (!file || file.size < 22) throw notZip();

    const tailLen = Math.min(file.size, 22 + 65535);
    const tail = new DataView(await file.slice(file.size - tailLen).arrayBuffer());
    let eocd = -1;
    for (let i = tailLen - 22; i >= 0; i--) {
      if (tail.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw notZip();

    const total = tail.getUint16(eocd + 10, true);
    const cdSize = tail.getUint32(eocd + 12, true);
    const cdOffset = tail.getUint32(eocd + 16, true);
    if (total === 0xffff || cdOffset === 0xffffffff) throw new Error('Este ZIP usa um formato (ZIP64) que não é suportado.');
    if (cdOffset + cdSize > file.size) throw notZip();

    const cd = new DataView(await file.slice(cdOffset, cdOffset + cdSize).arrayBuffer());
    const dec = new TextDecoder('utf-8');
    const entries = new Map();
    let p = 0;
    for (let i = 0; i < total; i++) {
      if (p + 46 > cd.byteLength || cd.getUint32(p, true) !== 0x02014b50) throw notZip();
      const flags = cd.getUint16(p + 8, true);
      const method = cd.getUint16(p + 10, true);
      const nameLen = cd.getUint16(p + 28, true);
      const extraLen = cd.getUint16(p + 30, true);
      const commentLen = cd.getUint16(p + 32, true);
      const name = dec.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nameLen));
      if (!(flags & 1) && !name.endsWith('/')) {
        entries.set(name, {
          name, method,
          crc: cd.getUint32(p + 16, true),
          compressedSize: cd.getUint32(p + 20, true),
          size: cd.getUint32(p + 24, true),
          offset: cd.getUint32(p + 42, true),
        });
      } else if (flags & 1) {
        throw new Error('Este ZIP está protegido por senha e não pode ser lido.');
      }
      p += 46 + nameLen + extraLen + commentLen;
    }

    /** Devolve o conteúdo de um arquivo do ZIP como Blob (confere o CRC-32). */
    async function blob(name, type) {
      const e = entries.get(name);
      if (!e) throw new Error(`Arquivo ausente no backup: ${name}`);
      const lh = new DataView(await file.slice(e.offset, e.offset + 30).arrayBuffer());
      if (lh.byteLength < 30 || lh.getUint32(0, true) !== 0x04034b50) throw notZip();
      const start = e.offset + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
      const raw = file.slice(start, start + e.compressedSize);
      let out;
      if (e.method === 0) {
        out = raw;
      } else if (e.method === 8) {
        if (typeof DecompressionStream !== 'function') {
          throw new Error('Este navegador não consegue abrir ZIPs comprimidos. Use o backup original, sem recompactar.');
        }
        out = await new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
      } else {
        throw new Error(`Método de compressão não suportado em "${name}".`);
      }
      if (out.size !== e.size) throw new Error(`O arquivo "${name}" está incompleto no backup.`);
      if ((await crcOfBlob(out)) !== e.crc) throw new Error(`O arquivo "${name}" está corrompido no backup.`);
      return type ? new Blob([out], { type }) : out;
    }

    return {
      names: () => Array.from(entries.keys()),
      has: (name) => entries.has(name),
      blob,
      text: async (name) => (await blob(name)).text(),
    };
  }

  const api = { createZip, readZip, crc32, crcOfBlob };
  NH.zip = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
