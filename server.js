#!/usr/bin/env node
/* ==========================================================================
   server.js — servidor local do "Nossa História" (sem dependências, só o Node 18+)
   Entrega o site (pasta public/) e guarda tudo na pasta ./dados :
     dados/banco.json  -> configurações, fotos e momentos (textos e datas)
     dados/arquivos/   -> imagens e música
     dados/senha.txt   -> senha para EDITAR (criada na primeira execução)
   Quem tem o link só VÊ. Só quem sabe a senha ADICIONA, EDITA ou APAGA.

   Uso:  node server.js        (opcionais: PORT=3000  SENHA=abc123  DATA_DIR=...)
   ========================================================================== */
'use strict';
const http = require('http');
const fsp = require('fs').promises;
const path = require('path');
const crypto = require('crypto');
const { createApi, sendError, send, fail } = require('./lib/core');
const { createFsStorage } = require('./lib/storage-fs');

const PUBLIC = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'dados'));
const storage = createFsStorage(DATA_DIR);
let PASSWORD = process.env.SENHA || '';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.json': 'application/json',
};

async function serveStatic(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, 405, 'Método não permitido.');
  let rel;
  try { rel = decodeURIComponent(url.pathname); } catch (e) { return fail(res, 400, 'Endereço inválido.'); }
  if (rel === '/' || rel === '') rel = '/index.html';
  const full = path.join(PUBLIC, path.normalize(rel));
  if (!full.startsWith(PUBLIC + path.sep)) return fail(res, 404, 'Página não encontrada.');
  try {
    const buf = await fsp.readFile(full);
    send(res, 200, req.method === 'HEAD' ? Buffer.alloc(0) : buf, { 'Content-Type': MIME[path.extname(full).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  } catch (e) { fail(res, 404, 'Página não encontrada.'); }
}

(async () => {
  await storage.init();
  if (!PASSWORD) {
    const f = path.join(DATA_DIR, 'senha.txt');
    try { PASSWORD = (await fsp.readFile(f, 'utf8')).trim(); } catch (e) { /* ainda não existe */ }
    if (!PASSWORD) { PASSWORD = crypto.randomBytes(4).toString('hex'); await fsp.writeFile(f, PASSWORD + '\n'); }
  }
  const handle = createApi({ storage, getPassword: () => PASSWORD });
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      if (url.pathname.startsWith('/api/')) return await handle(req, res, url);
      return await serveStatic(req, res, url);
    } catch (e) { sendError(res, e); }
  });
  server.listen(PORT, () => {
    console.log('\n  Nossa História ❤️  no ar!');
    console.log(`  Abra:   http://localhost:${PORT}`);
    console.log(`  Senha para editar: ${PASSWORD}   (guardada em ${path.join(DATA_DIR, 'senha.txt')})`);
    console.log('  Quem tiver o link só consegue ver. Para parar: Ctrl+C\n');
  });
})().catch((e) => { console.error(e.message); process.exit(1); });
