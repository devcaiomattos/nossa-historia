/* ==========================================================================
   database.js — onde tudo fica guardado
   • IndexedDB  -> fotos, linha do tempo, foto principal e música (arquivos grandes)
   • localStorage -> configurações simples (nomes, datas, frase, cor)
   Tudo fica no navegador/dispositivo em uso. Não há servidor nem conta.

   Estrutura do IndexedDB ("nossa-historia", versão 1):
     photos      { id, year, month, takenAt, caption, name, width, height, size, addedAt, demo, thumb:Blob }
                 índices: byMonth [year, month]  e  byYear year
     photoFiles  { id, blob:Blob }            (a foto grande, separada para a lista ficar leve)
     timeline    { id, title, date, description, createdAt, demo, thumb?:Blob, photo?:Blob }
     files       { key:'main'|'music', blob, name, type, demo }
   ========================================================================== */
(function (root) {
  'use strict';
  const NH = (root.NH = root.NH || {});

  const DB_NAME = 'nossa-historia';
  const DB_VERSION = 1;
  const S_PHOTOS = 'photos';
  const S_PHOTO_FILES = 'photoFiles';
  const S_TIMELINE = 'timeline';
  const S_FILES = 'files';

  /* ---------- Abrir o banco ---------- */
  let dbPromise = null;
  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!root.indexedDB) {
        reject(new Error('Este navegador não oferece armazenamento local (IndexedDB). Tente outro navegador ou saia da janela anônima.'));
        return;
      }
      let req;
      try { req = root.indexedDB.open(DB_NAME, DB_VERSION); } catch (e) { reject(e); return; }
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(S_PHOTOS)) {
          const s = db.createObjectStore(S_PHOTOS, { keyPath: 'id' });
          s.createIndex('byMonth', ['year', 'month']);
          s.createIndex('byYear', 'year');
        }
        if (!db.objectStoreNames.contains(S_PHOTO_FILES)) db.createObjectStore(S_PHOTO_FILES, { keyPath: 'id' });
        if (!db.objectStoreNames.contains(S_TIMELINE)) db.createObjectStore(S_TIMELINE, { keyPath: 'id' });
        if (!db.objectStoreNames.contains(S_FILES)) db.createObjectStore(S_FILES, { keyPath: 'key' });
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => { db.close(); dbPromise = null; };
        resolve(db);
      };
      req.onerror = () => reject(req.error || new Error('Não foi possível abrir o armazenamento do navegador.'));
      req.onblocked = () => reject(new Error('O armazenamento está bloqueado por outra aba do site. Feche as outras abas e recarregue.'));
    });
    dbPromise.catch(() => { dbPromise = null; });
    return dbPromise;
  }

  const reqP = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

  /**
   * Executa `work(stores)` dentro de UMA transação. Se algo falhar, nada é gravado.
   * `work` deve usar apenas pedidos do IndexedDB (nada de fetch/timeout lá dentro).
   */
  async function run(storeNames, mode, work) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeNames, mode);
      let result;
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Operação cancelada.'));
      const stores = {};
      storeNames.forEach((n) => { stores[n] = tx.objectStore(n); });
      Promise.resolve()
        .then(() => work(stores))
        .then((v) => { result = v; })
        .catch((e) => { try { tx.abort(); } catch (x) { /* já finalizada */ } reject(e); });
    });
  }

  /** Traduz erros técnicos em mensagens que fazem sentido para quem usa. */
  function friendlyError(e) {
    const name = e && e.name;
    if (name === 'QuotaExceededError') return 'O navegador ficou sem espaço para guardar mais fotos. Faça um backup, libere espaço no dispositivo e tente de novo.';
    if (name === 'InvalidStateError' || name === 'SecurityError') return 'O navegador não permitiu salvar aqui (talvez esteja em janela anônima).';
    return (e && e.message) || 'Algo deu errado ao salvar.';
  }

  /* ---------- Fotos do álbum ---------- */
  const LPhotos = {
    /** Grava várias fotos de uma vez, tudo ou nada. items: [{meta, full:Blob}] (meta já inclui thumb). */
    async addMany(items) {
      return run([S_PHOTOS, S_PHOTO_FILES], 'readwrite', (s) => {
        items.forEach(({ meta, full }) => {
          s[S_PHOTOS].put(meta);
          s[S_PHOTO_FILES].put({ id: meta.id, blob: full });
        });
      });
    },
    /** Atualiza só os dados (legenda, ano, mês, data) sem mexer na imagem. */
    async update(id, patch) {
      return run([S_PHOTOS], 'readwrite', async (s) => {
        const cur = await reqP(s[S_PHOTOS].get(id));
        if (!cur) throw new Error('Essa foto não existe mais.');
        const next = Object.assign({}, cur, patch);
        s[S_PHOTOS].put(next);
        return next;
      });
    },
    async remove(id) {
      return run([S_PHOTOS, S_PHOTO_FILES], 'readwrite', (s) => {
        s[S_PHOTOS].delete(id);
        s[S_PHOTO_FILES].delete(id);
      });
    },
    /** Fotos de um mês, da mais antiga para a mais nova (usa a data da foto quando existe). */
    async byMonth(year, month) {
      const list = await run([S_PHOTOS], 'readonly', (s) =>
        reqP(s[S_PHOTOS].index('byMonth').getAll(IDBKeyRange.only([year, month]))));
      return list.sort((a, b) => (a.takenAt || '9999').localeCompare(b.takenAt || '9999') || a.addedAt - b.addedAt);
    },
    /** Resumo dos 12 meses de um ano: quantidade e uma miniatura de capa. */
    async monthSummary(year) {
      return run([S_PHOTOS], 'readonly', async (s) => {
        const idx = s[S_PHOTOS].index('byMonth');
        const out = [];
        for (let m = 1; m <= 12; m++) {
          const range = IDBKeyRange.only([year, m]);
          const count = await reqP(idx.count(range));
          const first = count ? await reqP(idx.get(range)) : null;
          out.push({ month: m, count, cover: first ? first.thumb : null });
        }
        return out;
      });
    },
    /** Map ano -> quantidade de fotos (só lê as chaves, é bem leve). */
    async yearCounts() {
      return run([S_PHOTOS], 'readonly', (s) => new Promise((resolve, reject) => {
        const counts = new Map();
        const req = s[S_PHOTOS].index('byYear').openKeyCursor();
        req.onsuccess = () => {
          const c = req.result;
          if (!c) return resolve(counts);
          counts.set(c.key, (counts.get(c.key) || 0) + 1);
          c.continue();
        };
        req.onerror = () => reject(req.error);
      }));
    },
    async count() { return run([S_PHOTOS], 'readonly', (s) => reqP(s[S_PHOTOS].count())); },
    async get(id) { return run([S_PHOTOS], 'readonly', (s) => reqP(s[S_PHOTOS].get(id))); },
    async getFull(id) {
      const rec = await run([S_PHOTO_FILES], 'readonly', (s) => reqP(s[S_PHOTO_FILES].get(id)));
      return rec ? rec.blob : null;
    },
    async all() { return run([S_PHOTOS], 'readonly', (s) => reqP(s[S_PHOTOS].getAll())); },
    async list() { return this.all(); },
    /** Escolhe uma foto "do dia": a mesma o dia inteiro, e outra amanhã. */
    async pickForDay(seed) {
      return run([S_PHOTOS], 'readonly', async (s) => {
        const keys = await reqP(s[S_PHOTOS].getAllKeys());
        if (!keys.length) return null;
        return reqP(s[S_PHOTOS].get(keys[seed % keys.length]));
      });
    },
    async removeDemo() {
      return run([S_PHOTOS, S_PHOTO_FILES], 'readwrite', async (s) => {
        const all = await reqP(s[S_PHOTOS].getAll());
        let n = 0;
        all.filter((p) => p.demo).forEach((p) => { s[S_PHOTOS].delete(p.id); s[S_PHOTO_FILES].delete(p.id); n++; });
        return n;
      });
    },
  };

  /* ---------- Linha do tempo ---------- */
  const LTimeline = {
    async put(rec) { return run([S_TIMELINE], 'readwrite', (s) => { s[S_TIMELINE].put(rec); }); },
    async putMany(recs) { return run([S_TIMELINE], 'readwrite', (s) => { recs.forEach((r) => s[S_TIMELINE].put(r)); }); },
    async remove(id) { return run([S_TIMELINE], 'readwrite', (s) => { s[S_TIMELINE].delete(id); }); },
    async get(id) { return run([S_TIMELINE], 'readonly', (s) => reqP(s[S_TIMELINE].get(id))); },
    /** Em ordem cronológica (mais antigo primeiro). */
    async all() {
      const list = await run([S_TIMELINE], 'readonly', (s) => reqP(s[S_TIMELINE].getAll()));
      return list.sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
    },
    async count() { return run([S_TIMELINE], 'readonly', (s) => reqP(s[S_TIMELINE].count())); },
    /** Foto grande de um momento (no modo local já vem junto com o registro). */
    async getPhoto(id) { const r = await this.get(id); return r ? r.photo || null : null; },
    async allFull() { return this.all(); },
    async list() { return this.all(); },
    async removeDemo() {
      return run([S_TIMELINE], 'readwrite', async (s) => {
        const all = await reqP(s[S_TIMELINE].getAll());
        let n = 0;
        all.filter((t) => t.demo).forEach((t) => { s[S_TIMELINE].delete(t.id); n++; });
        return n;
      });
    },
  };

  /* ---------- Arquivos avulsos: foto principal ('main') e música ('music') ---------- */
  const LFiles = {
    async get(key) { return run([S_FILES], 'readonly', (s) => reqP(s[S_FILES].get(key))); },
    async put(key, blob, extra) {
      return run([S_FILES], 'readwrite', (s) => { s[S_FILES].put(Object.assign({ key, blob }, extra || {})); });
    },
    async remove(key) { return run([S_FILES], 'readwrite', (s) => { s[S_FILES].delete(key); }); },
  };

  /* ---------- Restauração de backup (tudo ou nada) ---------- */
  /**
   * data: { photos:[meta], photoFiles:[{id,blob}], timeline:[rec], files:[{key,blob,...}] }
   * mode: 'replace' apaga o que existe antes; 'merge' soma ao que existe (mesmo id = atualiza).
   * Tudo acontece em uma única transação: se der erro no meio, nada muda.
   */
  async function localRestore(data, mode) {
    return run([S_PHOTOS, S_PHOTO_FILES, S_TIMELINE, S_FILES], 'readwrite', async (s) => {
      if (mode === 'replace') {
        s[S_PHOTOS].clear(); s[S_PHOTO_FILES].clear(); s[S_TIMELINE].clear(); s[S_FILES].clear();
      }
      data.photos.forEach((p) => s[S_PHOTOS].put(p));
      data.photoFiles.forEach((f) => s[S_PHOTO_FILES].put(f));
      data.timeline.forEach((t) => s[S_TIMELINE].put(t));
      for (const f of data.files) {
        if (mode === 'merge') {
          const existing = await reqP(s[S_FILES].get(f.key));
          if (existing) continue; // no modo mesclar, mantém a foto principal/música atuais
        }
        s[S_FILES].put(f);
      }
    });
  }

  /* ---------- Configurações simples (localStorage) ---------- */
  const SETTINGS_KEY = 'nossa-historia:config:v1';
  const PREFS_KEY = 'nossa-historia:prefs:v1';
  const DEFAULT_COLOR = '#c8435f';
  const DEFAULT_PHRASE = 'Cada dia ao seu lado é mais um capítulo da nossa história. ❤️';
  const memory = {}; // plano B caso o navegador bloqueie o localStorage

  function readJSON(key) {
    let raw = null;
    try { raw = root.localStorage.getItem(key); } catch (e) { raw = memory[key] || null; }
    if (!raw) return {};
    try { const v = JSON.parse(raw); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; }
  }
  function writeJSON(key, value) {
    const raw = JSON.stringify(value);
    try { root.localStorage.setItem(key, raw); } catch (e) { memory[key] = raw; }
  }

  /** Limpa qualquer valor vindo do armazenamento ou de um backup: nada inesperado passa. */
  function sanitizeSettings(src) {
    const s = src && typeof src === 'object' ? src : {};
    const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
    const date = (v) => {
      const p = NH.utils.parseISO(typeof v === 'string' ? v : '');
      return p && p.y >= NH.utils.MIN_YEAR && p.y <= NH.utils.MAX_YEAR ? NH.utils.toISO(p) : '';
    };
    const demoFilled = {};
    if (s.demoFilled && typeof s.demoFilled === 'object') {
      for (const k of ['name1', 'name2', 'metDate', 'startDate']) if (typeof s.demoFilled[k] === 'string') demoFilled[k] = s.demoFilled[k];
    }
    return {
      name1: str(s.name1, 40),
      name2: str(s.name2, 40),
      metDate: date(s.metDate),
      startDate: date(s.startDate),
      phrase: str(s.phrase, 160),
      color: typeof s.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(s.color) ? s.color.toLowerCase() : DEFAULT_COLOR,
      demoFilled,
    };
  }

  let settingsCache = null;
  const LSettings = {
    DEFAULT_COLOR, DEFAULT_PHRASE,
    sanitize: sanitizeSettings,
    get() {
      if (!settingsCache) settingsCache = sanitizeSettings(readJSON(SETTINGS_KEY));
      return Object.assign({}, settingsCache);
    },
    set(patch) {
      settingsCache = sanitizeSettings(Object.assign({}, this.get(), patch));
      writeJSON(SETTINGS_KEY, settingsCache);
      return this.get();
    },
    /** Frase de destaque: a escolhida, ou a padrão se estiver vazia. */
    phrase() { return this.get().phrase || DEFAULT_PHRASE; },
    reload() { settingsCache = null; },
  };

  /** Preferências deste aparelho que NÃO entram no backup (volume, data do último backup). */
  const Prefs = {
    get() { return readJSON(PREFS_KEY); },
    set(patch) { writeJSON(PREFS_KEY, Object.assign(this.get(), patch)); },
  };

  /* ---------- Armazenamento do navegador ---------- */
  const LStorage = {
    async estimate() {
      try {
        if (root.navigator.storage && root.navigator.storage.estimate) return await root.navigator.storage.estimate();
      } catch (e) { /* sem suporte */ }
      return null;
    },
    async isPersistent() {
      try { return !!(root.navigator.storage && root.navigator.storage.persisted && (await root.navigator.storage.persisted())); } catch (e) { return false; }
    },
    /** Pede ao navegador para não apagar estes dados sozinho quando o espaço do aparelho ficar curto. */
    async requestPersistence() {
      try {
        if (root.navigator.storage && root.navigator.storage.persist) return await root.navigator.storage.persist();
      } catch (e) { /* sem suporte */ }
      return false;
    },
  };

  /* ==========================================================================
     MODO SERVIDOR
     Quando o site é aberto por um servidor (node server.js), tudo é guardado no
     banco do servidor e qualquer pessoa com o link vê o mesmo conteúdo.
     Abrindo o index.html direto no PC (ou com Live Server), nada disso é usado
     e o site continua guardando no navegador, como antes.
     ========================================================================== */
  let mode = 'local';
  let canEdit = true;
  const SENHA_KEY = 'nossa-historia:senha';
  const getPw = () => { try { return root.localStorage.getItem(SENHA_KEY) || ''; } catch (e) { return memory[SENHA_KEY] || ''; } };
  const setPw = (v) => { try { root.localStorage.setItem(SENHA_KEY, v); } catch (e) { memory[SENHA_KEY] = v; } };

  let askingPw = null;
  /** Pede a senha de edição (uma vez por vez) e confere no servidor. */
  function askPassword() {
    if (askingPw) return askingPw;
    askingPw = (async () => {
      const typed = root.prompt('Para alterar o site, digite a senha de edição.\n(Quem só quer ver não precisa de senha: é só cancelar.)');
      if (!typed) return false;
      const res = await root.fetch(apiUrl('login'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ senha: typed }) });
      if (!res.ok) { root.alert('Senha incorreta.'); return false; }
      setPw(typed); canEdit = true;
      return true;
    })().finally(() => { askingPw = null; });
    return askingPw;
  }

  /** Todas as chamadas vão para um único endereço (api/handler) com o caminho no parâmetro p. */
  const apiUrl = (path) => 'api/handler?p=' + path;

  async function call(method, path, opts, retried) {
    const o = opts || {};
    const headers = Object.assign({}, o.headers);
    const pw = getPw();
    if (pw) headers['X-Senha'] = pw;
    let body = o.body;
    if (o.json !== undefined) { body = JSON.stringify(o.json); headers['Content-Type'] = 'application/json'; }
    let res;
    try { res = await root.fetch(apiUrl(path), { method, headers, body, cache: 'no-store' }); }
    catch (e) { throw new Error('Não consegui falar com o servidor. Confira a internet e tente de novo.'); }
    if (res.status === 401 && method !== 'GET' && !retried && (await askPassword())) return call(method, path, o, true);
    if ((res.status === 404 || res.status === 204) && o.allow404) return null;
    if (res.status === 413) throw new Error('O arquivo é grande demais para este servidor. Tente um menor (na Vercel o limite é de cerca de 4 MB por arquivo).');
    if (!res.ok) {
      let msg = '';
      try { msg = (await res.json()).error; } catch (e) { /* sem corpo */ }
      throw new Error(msg || `O servidor respondeu com erro ${res.status}.`);
    }
    return res;
  }
  const getJSON = async (path) => (await call('GET', path)).json();
  const getBlob = async (path, type) => {
    const r = await call('GET', path, { allow404: true });
    if (!r) return null;
    const b = await r.blob();
    return type ? new Blob([b], { type }) : b;
  };
  const putBlob = (path, blob, extraHeaders) => call('PUT', path, { body: blob, headers: Object.assign({ 'Content-Type': blob.type || 'application/octet-stream' }, extraHeaders) });
  /** Faz vários pedidos ao mesmo tempo, mas sem exagerar. */
  async function pool(items, n, fn) {
    const out = new Array(items.length);
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) { const k = next++; out[k] = await fn(items[k], k); }
    }));
    return out;
  }
  const enc = encodeURIComponent;
  const withThumb = async (m) => Object.assign({}, m, { thumb: await getBlob(`photos/${enc(m.id)}/thumb`, 'image/jpeg') });

  const RPhotos = {
    async addMany(items) {
      const done = [];
      try {
        for (const { meta, full } of items) {
          const { thumb, ...plain } = meta;
          await putBlob(`photos/${enc(meta.id)}/full`, full);
          await putBlob(`photos/${enc(meta.id)}/thumb`, thumb);
          await call('PUT', `photos/${enc(meta.id)}`, { json: plain });
          done.push(meta.id);
        }
      } catch (e) {
        await Promise.all(items.map((it) => call('DELETE', `photos/${enc(it.meta.id)}`).catch(() => {})));
        throw e;
      }
    },
    async update(id, patch) {
      const keep = {};
      ['year', 'month', 'takenAt', 'caption'].forEach((k) => { if (k in patch) keep[k] = patch[k]; });
      return (await call('PATCH', `photos/${enc(id)}`, { json: keep })).json();
    },
    async remove(id) { await call('DELETE', `photos/${enc(id)}`); },
    async list() { return getJSON('photos'); },
    async byMonth(year, month) {
      const list = (await getJSON('photos')).filter((p) => p.year === year && p.month === month);
      list.sort((a, b) => (a.takenAt || '9999').localeCompare(b.takenAt || '9999') || a.addedAt - b.addedAt);
      return pool(list, 6, withThumb);
    },
    async monthSummary(year) {
      const list = (await getJSON('photos')).filter((p) => p.year === year).sort((a, b) => (a.id < b.id ? -1 : 1));
      const out = [];
      for (let m = 1; m <= 12; m++) {
        const inMonth = list.filter((p) => p.month === m);
        out.push({ month: m, count: inMonth.length, cover: inMonth.length ? (await withThumb(inMonth[0])).thumb : null });
      }
      return out;
    },
    async yearCounts() {
      const counts = new Map();
      (await getJSON('photos')).forEach((p) => counts.set(p.year, (counts.get(p.year) || 0) + 1));
      return counts;
    },
    async count() { return (await getJSON('photos')).length; },
    async get(id) { try { return await withThumb(await getJSON(`photos/${enc(id)}`)); } catch (e) { return undefined; } },
    async getFull(id) { return getBlob(`photos/${enc(id)}/full`, 'image/jpeg'); },
    async all() { return pool(await getJSON('photos'), 6, withThumb); },
    async pickForDay(seed) {
      const list = (await getJSON('photos')).sort((a, b) => (a.id < b.id ? -1 : 1));
      return list.length ? withThumb(list[seed % list.length]) : null;
    },
    async removeDemo() {
      const demo = (await getJSON('photos')).filter((p) => p.demo);
      for (const p of demo) await call('DELETE', `photos/${enc(p.id)}`);
      return demo.length;
    },
  };

  const momentSort = (a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt;
  const RTimeline = {
    async put(rec) {
      const { photo, thumb, ...meta } = rec;
      if (photo) await putBlob(`timeline/${enc(rec.id)}/photo`, photo);
      if (thumb) await putBlob(`timeline/${enc(rec.id)}/thumb`, thumb);
      await call('PUT', `timeline/${enc(rec.id)}`, { json: Object.assign({}, meta, { hasPhoto: !!photo, hasThumb: !!thumb }) });
    },
    async putMany(recs) { for (const r of recs) await this.put(r); },
    async remove(id) { await call('DELETE', `timeline/${enc(id)}`); },
    async list() { return (await getJSON('timeline')).sort(momentSort); },
    async get(id) {
      let m;
      try { m = await getJSON(`timeline/${enc(id)}`); } catch (e) { return undefined; }
      if (m.hasThumb) m.thumb = await getBlob(`timeline/${enc(id)}/thumb`, 'image/jpeg');
      if (m.hasPhoto) m.photo = await getBlob(`timeline/${enc(id)}/photo`, 'image/jpeg');
      return m;
    },
    /** Lista para a tela: traz só as miniaturas (a foto grande vem quando se abre). */
    async all() {
      const list = (await getJSON('timeline')).sort(momentSort);
      return pool(list, 6, async (m) => (m.hasThumb ? Object.assign({}, m, { thumb: await getBlob(`timeline/${enc(m.id)}/thumb`, 'image/jpeg') }) : m));
    },
    async allFull() { return pool(await this.list(), 4, (m) => this.get(m.id)); },
    async getPhoto(id) { return getBlob(`timeline/${enc(id)}/photo`, 'image/jpeg'); },
    async count() { return (await getJSON('timeline')).length; },
    async removeDemo() {
      const demo = (await getJSON('timeline')).filter((t) => t.demo);
      for (const t of demo) await call('DELETE', `timeline/${enc(t.id)}`);
      return demo.length;
    },
  };

  const RFiles = {
    async get(key) {
      const r = await call('GET', `files/${key}`, { allow404: true });
      if (!r) return undefined;
      let meta = {};
      try { meta = JSON.parse(decodeURIComponent(r.headers.get('X-Meta') || '{}')); } catch (e) { /* sem metadados */ }
      const raw = await r.blob();
      return { key, blob: new Blob([raw], { type: meta.type || raw.type }), name: meta.name, type: meta.type, demo: !!meta.demo };
    },
    async put(key, blob, extra) {
      const e = extra || {};
      await putBlob(`files/${key}`, blob, { 'X-Meta': enc(JSON.stringify({ name: e.name || '', type: e.type || blob.type || '', demo: !!e.demo })) });
    },
    async remove(key) { await call('DELETE', `files/${key}`); },
  };

  async function remoteRestore(data, m) {
    if (m === 'replace') await call('POST', 'clear');
    const fulls = new Map(data.photoFiles.map((f) => [f.id, f.blob]));
    await RPhotos.addMany(data.photos.map((meta) => ({ meta, full: fulls.get(meta.id) })).filter((x) => x.full));
    await RTimeline.putMany(data.timeline);
    for (const f of data.files) {
      if (m === 'merge' && (await RFiles.get(f.key))) continue;
      await RFiles.put(f.key, f.blob, f);
    }
  }

  let rCache = null;
  const RSettings = {
    DEFAULT_COLOR, DEFAULT_PHRASE,
    sanitize: sanitizeSettings,
    get() { return Object.assign({}, rCache || sanitizeSettings({})); },
    set(patch) {
      const before = rCache;
      rCache = sanitizeSettings(Object.assign({}, this.get(), patch));
      call('PUT', 'settings', { json: rCache }).catch((e) => {
        rCache = before; // não salvou: volta ao que estava
        if (NH.ui && NH.ui.toast) NH.ui.toast(`Não foi possível salvar: ${e.message}`, 'error');
        if (NH.app && NH.app.refresh) NH.app.refresh();
      });
      return this.get();
    },
    phrase() { return this.get().phrase || DEFAULT_PHRASE; },
    reload() { /* o servidor é a fonte */ },
  };
  const RStorage = {
    async estimate() { return null; },
    async isPersistent() { return true; },
    async requestPersistence() { return true; },
  };

  /** Descobre se há um servidor Nossa História por trás desta página. */
  async function init() {
    if (!/^https?:$/.test(root.location.protocol)) return;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 2500);
      const headers = getPw() ? { 'X-Senha': getPw() } : {};
      const r = await root.fetch(apiUrl('ping'), { signal: ctrl.signal, cache: 'no-store', headers });
      clearTimeout(timer);
      const j = r.ok ? await r.json() : null;
      if (!j || j.app !== 'nossa-historia') return;
      rCache = sanitizeSettings(await getJSON('settings'));
      canEdit = !!j.canEdit;
      mode = 'server';
    } catch (e) { /* sem servidor: segue no modo local */ }
  }

  /* ---------- Escolhe o armazenamento certo a cada chamada ---------- */
  const pick = (local, remote) => new Proxy({}, { get: (_, k) => (mode === 'server' ? remote : local)[k] });
  const Photos = pick(LPhotos, RPhotos);
  const Timeline = pick(LTimeline, RTimeline);
  const Files = pick(LFiles, RFiles);
  const Settings = pick(LSettings, RSettings);
  const Storage = pick(LStorage, RStorage);
  const restore = (data, m) => (mode === 'server' ? remoteRestore(data, m) : localRestore(data, m));
  const openAny = () => (mode === 'server' ? Promise.resolve() : open());

  NH.db = {
    init, open: openAny, friendlyError, Photos, Timeline, Files, Settings, Prefs, Storage, restore,
    mode: () => mode,
    canEdit: () => canEdit,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
