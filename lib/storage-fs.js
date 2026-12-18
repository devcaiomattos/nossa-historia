/* Guarda numa pasta do computador (modo "node server.js"). */
'use strict';
const fsp = require('fs').promises;
const path = require('path');

function createFsStorage(dataDir) {
  const blobDir = path.join(dataDir, 'arquivos');
  const dbFile = path.join(dataDir, 'banco.json');
  let db = null;
  let writing = Promise.resolve();
  const empty = () => ({ settings: {}, photos: {}, timeline: {}, files: {} });
  return {
    dataDir,
    async init() {
      await fsp.mkdir(blobDir, { recursive: true });
      try { db = Object.assign(empty(), JSON.parse(await fsp.readFile(dbFile, 'utf8'))); }
      catch (e) { if (e.code !== 'ENOENT') throw new Error(`Não consegui ler ${dbFile}: ${e.message}`); db = empty(); }
    },
    async loadDb() { return db; },
    /** Grava em arquivo temporário e troca: nunca deixa o banco pela metade. */
    saveDb(next) {
      db = next;
      writing = writing.then(async () => {
        const tmp = dbFile + '.tmp';
        await fsp.writeFile(tmp, JSON.stringify(db));
        await fsp.rename(tmp, dbFile);
      });
      return writing;
    },
    async putBlob(name, buf) {
      const tmp = path.join(blobDir, name + '.tmp');
      await fsp.writeFile(tmp, buf);
      await fsp.rename(tmp, path.join(blobDir, name));
    },
    async getBlob(name) { try { return await fsp.readFile(path.join(blobDir, name)); } catch (e) { return null; } },
    async rmBlob(name) { await fsp.rm(path.join(blobDir, name), { force: true }); },
    async clearBlobs() { await fsp.rm(blobDir, { recursive: true, force: true }); await fsp.mkdir(blobDir, { recursive: true }); },
  };
}
module.exports = { createFsStorage };
