/* ==========================================================================
   core.js — a API do "Nossa História", sem saber ONDE os dados ficam.
   Quem guarda é o "storage" (pasta do computador ou Vercel Blob).
   Usado por local-server.js (no seu PC) e por api/[...path].js (na Vercel).

   storage = {
     loadDb():  Promise<{settings, photos, timeline, files}>
     saveDb(db): Promise
     putBlob(nome, Buffer, contentType): Promise
     getBlob(nome): Promise<Buffer|null>
     rmBlob(nome): Promise
     clearBlobs(): Promise
   }
   ========================================================================== */
'use strict';
const crypto = require('crypto');

const ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
const FILE_KEYS = new Set(['main', 'music']);
const PHOTO_PARTS = new Set(['thumb', 'full']);
const MOMENT_PARTS = new Set(['thumb', 'photo']);

const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v) => (Number.isFinite(v) ? v : 0);
const isoDate = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
const bad = (status, msg) => Object.assign(new Error(msg), { status });

function send(res, status, body, headers) {
  const h = Object.assign({ 'X-Content-Type-Options': 'nosniff' }, headers);
  if (!Buffer.isBuffer(body) && typeof body === 'object') { body = JSON.stringify(body); h['Content-Type'] = 'application/json; charset=utf-8'; }
  res.writeHead(status, h);
  res.end(body);
}
const fail = (res, status, msg) => send(res, status, { error: msg });

/** Lê o corpo do pedido. Na Vercel ele pode já vir pronto em req.body. */
function readBody(req, limit) {
  if ('body' in req && req.body !== undefined) {
    const b = req.body;
    const buf = Buffer.isBuffer(b) ? b : typeof b === 'string' ? Buffer.from(b) : Buffer.from(JSON.stringify(b));
    return buf.length > limit ? Promise.reject(bad(413, 'Arquivo grande demais.')) : Promise.resolve(buf);
  }
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(bad(413, 'Arquivo grande demais.')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
async function readJson(req) {
  const buf = await readBody(req, 1024 * 1024);
  try { const v = JSON.parse(buf.toString('utf8') || '{}'); return v && typeof v === 'object' ? v : {}; }
  catch (e) { throw bad(400, 'Dados inválidos.'); }
}

/* ---------- Validação do que chega ---------- */
function cleanSettings(s) {
  const demoFilled = {};
  if (s.demoFilled && typeof s.demoFilled === 'object') {
    for (const k of ['name1', 'name2', 'metDate', 'startDate']) if (typeof s.demoFilled[k] === 'string') demoFilled[k] = str(s.demoFilled[k], 40);
  }
  return {
    name1: str(s.name1, 40), name2: str(s.name2, 40),
    metDate: isoDate(s.metDate), startDate: isoDate(s.startDate),
    phrase: str(s.phrase, 160),
    color: /^#[0-9a-fA-F]{6}$/.test(s.color || '') ? s.color.toLowerCase() : '#c8435f',
    demoFilled,
  };
}
function cleanPhoto(id, m, old) {
  const year = Math.trunc(num(m.year)), month = Math.trunc(num(m.month));
  if (year < 1900 || year > 2200 || month < 1 || month > 12) throw bad(400, 'Ano ou mês inválido.');
  return {
    id, year, month,
    takenAt: isoDate(m.takenAt) || null,
    caption: str(m.caption, 300),
    name: str(m.name, 200),
    width: num(m.width), height: num(m.height), size: num(m.size),
    addedAt: num(m.addedAt) || (old && old.addedAt) || Date.now(),
    demo: !!m.demo,
  };
}
function cleanMoment(id, m) {
  const title = str(m.title, 120).trim();
  const date = isoDate(m.date);
  if (!title || !date) throw bad(400, 'Título e data são obrigatórios.');
  return { id, title, date, description: str(m.description, 4000), createdAt: num(m.createdAt) || Date.now(), demo: !!m.demo };
}

function createApi({ storage, getPassword, maxBody }) {
  const LIMIT = maxBody || 120 * 1024 * 1024;
  const fails = new Map();

  function passwordOk(given) {
    const pw = getPassword();
    if (!pw) return false;
    const a = crypto.createHash('sha256').update(String(given || '')).digest();
    const b = crypto.createHash('sha256').update(pw).digest();
    return crypto.timingSafeEqual(a, b);
  }
  const tooManyFails = (ip) => { const f = fails.get(ip); return f && f.n >= 8 && Date.now() - f.t < 10 * 60 * 1000; };
  const noteFail = (ip) => { const f = fails.get(ip) || { n: 0, t: 0 }; fails.set(ip, { n: f.n + 1, t: Date.now() }); };
  const clientIp = (req) => String(req.headers['x-forwarded-for'] || (req.socket && req.socket.remoteAddress) || '?').split(',')[0].trim();

  async function sendBlob(res, name, extra) {
    if (!name) return fail(res, 404, 'Não encontrado.');
    const buf = await storage.getBlob(name);
    if (!buf) return fail(res, 404, 'Arquivo não encontrado.');
    send(res, 200, buf, Object.assign({ 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' }, extra));
  }
  async function putBlob(req, res, name, limit, type, after) {
    const buf = await readBody(req, limit);
    if (!buf.length) return fail(res, 400, 'Arquivo vazio.');
    await storage.putBlob(name, buf, type || 'application/octet-stream');
    if (after) await after();
    send(res, 200, { ok: true });
  }

  /** Atende /api/... */
  return async function handle(req, res, url) {
    if (!getPassword()) return fail(res, 500, 'O servidor está sem senha de edição. Defina a variável SENHA.');
    const ip = clientIp(req);
    const parts = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
    const [kind, id, part] = parts;
    const M = req.method;
    const validId = ID_RE.test(id || '');

    if (kind === 'ping' && M === 'GET') return send(res, 200, { app: 'nossa-historia', ok: true, canEdit: passwordOk(req.headers['x-senha']) }, { 'Cache-Control': 'no-store' });
    if (kind === 'login' && M === 'POST') {
      if (tooManyFails(ip)) return fail(res, 429, 'Muitas tentativas. Espere alguns minutos.');
      const b = await readJson(req);
      if (passwordOk(b.senha)) { fails.delete(ip); return send(res, 200, { ok: true }); }
      noteFail(ip);
      return fail(res, 401, 'Senha incorreta.');
    }

    const db = await storage.loadDb();
    const NOSTORE = { 'Cache-Control': 'no-store' };

    /* ----- leituras (abertas a quem tem o link) ----- */
    if (M === 'GET') {
      if (kind === 'settings') return send(res, 200, db.settings, NOSTORE);
      if (kind === 'photos' && !id) return send(res, 200, Object.values(db.photos), NOSTORE);
      if (kind === 'photos' && validId && PHOTO_PARTS.has(part)) return sendBlob(res, db.photos[id] && `p-${id}-${part}`);
      if (kind === 'photos' && validId) return db.photos[id] ? send(res, 200, db.photos[id], NOSTORE) : fail(res, 404, 'Não encontrada.');
      if (kind === 'timeline' && !id) return send(res, 200, Object.values(db.timeline), NOSTORE);
      if (kind === 'timeline' && validId && MOMENT_PARTS.has(part)) {
        const m = db.timeline[id];
        return sendBlob(res, m && m[part === 'photo' ? 'hasPhoto' : 'hasThumb'] && `t-${id}-${part}`);
      }
      if (kind === 'timeline' && validId) return db.timeline[id] ? send(res, 200, db.timeline[id], NOSTORE) : fail(res, 404, 'Não encontrado.');
      if (kind === 'files' && FILE_KEYS.has(id)) {
        const f = db.files[id];
        if (!f) return send(res, 204, '', NOSTORE); // ainda não há (sem erro no console)
        return sendBlob(res, `f-${id}`, { 'X-Meta': encodeURIComponent(JSON.stringify(f.meta)), 'Access-Control-Expose-Headers': 'X-Meta', 'Content-Type': f.meta.type });
      }
      return fail(res, 404, 'Não encontrado.');
    }

    /* ----- escritas (exigem a senha) ----- */
    if (!['PUT', 'POST', 'PATCH', 'DELETE'].includes(M)) return fail(res, 405, 'Método não permitido.');
    if (tooManyFails(ip)) return fail(res, 429, 'Muitas tentativas. Espere alguns minutos.');
    if (!passwordOk(req.headers['x-senha'])) { noteFail(ip); return fail(res, 401, 'Somente quem tem a senha pode alterar o site.'); }
    fails.delete(ip);

    if (kind === 'settings' && M === 'PUT') { db.settings = cleanSettings(await readJson(req)); await storage.saveDb(db); return send(res, 200, db.settings); }

    if (kind === 'photos' && validId) {
      if (M === 'PUT' && PHOTO_PARTS.has(part)) return putBlob(req, res, `p-${id}-${part}`, Math.min(LIMIT, 30 * 1024 * 1024), 'image/jpeg');
      if (M === 'PUT' && !part) { db.photos[id] = cleanPhoto(id, await readJson(req), db.photos[id]); await storage.saveDb(db); return send(res, 200, db.photos[id]); }
      if (M === 'PATCH' && !part) {
        const cur = db.photos[id];
        if (!cur) return fail(res, 404, 'Essa foto não existe mais.');
        const b = await readJson(req);
        db.photos[id] = cleanPhoto(id, Object.assign({}, cur, {
          year: b.year ?? cur.year, month: b.month ?? cur.month,
          takenAt: 'takenAt' in b ? b.takenAt : cur.takenAt, caption: 'caption' in b ? b.caption : cur.caption,
        }), cur);
        await storage.saveDb(db);
        return send(res, 200, db.photos[id]);
      }
      if (M === 'DELETE') {
        delete db.photos[id]; await storage.saveDb(db);
        await Promise.all([storage.rmBlob(`p-${id}-thumb`), storage.rmBlob(`p-${id}-full`)]);
        return send(res, 200, { ok: true });
      }
    }
    if (kind === 'timeline' && validId) {
      if (M === 'PUT' && MOMENT_PARTS.has(part)) return putBlob(req, res, `t-${id}-${part}`, Math.min(LIMIT, 30 * 1024 * 1024), 'image/jpeg');
      if (M === 'PUT' && !part) {
        const b = await readJson(req);
        const rec = cleanMoment(id, b);
        rec.hasPhoto = !!b.hasPhoto; rec.hasThumb = !!b.hasThumb;
        db.timeline[id] = rec; await storage.saveDb(db);
        if (!rec.hasPhoto) await storage.rmBlob(`t-${id}-photo`);
        if (!rec.hasThumb) await storage.rmBlob(`t-${id}-thumb`);
        return send(res, 200, rec);
      }
      if (M === 'DELETE') {
        delete db.timeline[id]; await storage.saveDb(db);
        await Promise.all([storage.rmBlob(`t-${id}-photo`), storage.rmBlob(`t-${id}-thumb`)]);
        return send(res, 200, { ok: true });
      }
    }
    if (kind === 'files' && FILE_KEYS.has(id)) {
      if (M === 'PUT') {
        let meta = {};
        try { meta = JSON.parse(decodeURIComponent(req.headers['x-meta'] || '{}')); } catch (e) { /* sem metadados */ }
        const type = typeof meta.type === 'string' && /^(image|audio)\/[\w.+-]+$/.test(meta.type) ? meta.type : (id === 'music' ? 'audio/mpeg' : 'image/jpeg');
        return putBlob(req, res, `f-${id}`, LIMIT, type, async () => {
          db.files[id] = { meta: { name: str(meta.name, 200), type, demo: !!meta.demo } };
          await storage.saveDb(db);
        });
      }
      if (M === 'DELETE') { delete db.files[id]; await storage.saveDb(db); await storage.rmBlob(`f-${id}`); return send(res, 200, { ok: true }); }
    }
    if (kind === 'clear' && M === 'POST') {
      await storage.saveDb({ settings: db.settings, photos: {}, timeline: {}, files: {} });
      await storage.clearBlobs();
      return send(res, 200, { ok: true });
    }
    return fail(res, 404, 'Não encontrado.');
  };
}

/** Transforma um erro em resposta (uso comum dos dois servidores). */
function sendError(res, e) {
  if (res.headersSent) return;
  // Erros esperados (400, 401, 413...) mostram a própria mensagem. Os inesperados (ex.: armazenamento)
  // mostram o nome e o texto do erro para facilitar achar o problema; este site é privado, sem dados sensíveis aqui.
  fail(res, e.status || 500, e.status ? e.message : `Erro no servidor (${e.name || 'Error'}): ${String(e.message || e).slice(0, 300)}`);
  if (!e.status) console.error(e);
}

module.exports = { createApi, sendError, send, fail };
