/* Guarda no Vercel Blob (modo Vercel). Precisa de um Blob store PRIVADO conectado ao projeto. */
'use strict';
const PREFIX = 'nossa-historia/';
const DB_PATH = PREFIX + 'banco.json';

function createBlobStorage(blob) {
  // blob = require('@vercel/blob'); recebido de fora para facilitar testes
  const read = async (pathname) => {
    const r = await blob.get(pathname, { access: 'private', useCache: false });
    if (!r || r.statusCode !== 200) return null;
    return Buffer.from(await new Response(r.stream).arrayBuffer());
  };
  return {
    async loadDb() {
      const empty = { settings: {}, photos: {}, timeline: {}, files: {} };
      const buf = await read(DB_PATH);
      if (!buf) return empty;
      return Object.assign(empty, JSON.parse(buf.toString('utf8')));
    },
    async saveDb(db) {
      await blob.put(DB_PATH, JSON.stringify(db), { access: 'private', allowOverwrite: true, addRandomSuffix: false, contentType: 'application/json', cacheControlMaxAge: 60 });
    },
    async putBlob(name, buf, contentType) {
      await blob.put(`${PREFIX}arquivos/${name}`, buf, { access: 'private', allowOverwrite: true, addRandomSuffix: false, contentType, cacheControlMaxAge: 60 });
    },
    getBlob: (name) => read(`${PREFIX}arquivos/${name}`),
    async rmBlob(name) { await blob.del(`${PREFIX}arquivos/${name}`); },
    async clearBlobs() {
      let cursor;
      do {
        const page = await blob.list({ prefix: `${PREFIX}arquivos/`, cursor, limit: 1000 });
        if (page.blobs.length) await blob.del(page.blobs.map((b) => b.url));
        cursor = page.hasMore ? page.cursor : undefined;
      } while (cursor);
    },
  };
}
module.exports = { createBlobStorage };
