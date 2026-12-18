/* ==========================================================================
   backup.js — exportar e importar o backup das memórias
   O backup é um arquivo .zip com:
     dados.json          textos, datas, configurações (o "mapa" de tudo)
     fotos/              as fotos do álbum, como JPG comuns
     miniaturas/         as miniaturas das fotos
     linha-do-tempo/     fotos dos momentos da linha do tempo
     casal/              a foto principal do casal
     musica/             a música de fundo (se houver)
     LEIA-ME.txt         explicação, para quem abrir o arquivo no futuro
   Como as fotos são JPG normais, dá para abrir o .zip em qualquer computador
   e ver as fotos mesmo que este site deixe de existir.
   ========================================================================== */
(function (root) {
  'use strict';
  const NH = (root.NH = root.NH || {});
  const U = NH.utils;
  const DB = NH.db;

  const APP = 'nossa-historia';
  const FORMAT_VERSION = 1;

  const README_TEXT = [
    'BACKUP DO "NOSSA HISTÓRIA"',
    '',
    'Este arquivo guarda as memórias do casal: fotos, linha do tempo e configurações.',
    '',
    'Para restaurar: abra o site, vá em Configurações > Backup das memórias > Restaurar backup',
    'e escolha ESTE arquivo .zip (sem descompactar).',
    '',
    'Para só ver as fotos: descompacte o arquivo. As fotos do álbum estão na pasta "fotos",',
    'em arquivos .jpg comuns. O arquivo "dados.json" diz a qual mês e legenda cada uma pertence.',
    '',
    'Guarde este arquivo em um lugar seguro (nuvem, pen drive, e-mail).',
    '',
  ].join('\r\n');

  const stamp = (d) => `${d.getFullYear()}-${U.pad(d.getMonth() + 1)}-${U.pad(d.getDate())}`;
  const extOf = (name) => {
    const m = /\.([A-Za-z0-9]{1,5})$/.exec(name || '');
    return m ? m[1].toLowerCase() : 'bin';
  };

  /* ---------- Exportar ---------- */
  /** Monta o ZIP do backup. Devolve { blob, filename, counts }. */
  async function build(onProgress) {
    const now = new Date();
    const photos = await DB.Photos.all();
    const timeline = await DB.Timeline.allFull();
    const main = await DB.Files.get('main');
    const music = await DB.Files.get('music');
    const total = photos.length + timeline.length + 3;
    let step = 0;
    const tick = () => { if (onProgress) onProgress(++step, total); };

    const manifest = {
      app: APP,
      formatVersion: FORMAT_VERSION,
      exportedAt: now.toISOString(),
      settings: DB.Settings.get(),
      photos: [],
      timeline: [],
      files: {},
    };
    const entries = [];

    for (const p of photos) {
      const full = await DB.Photos.getFull(p.id);
      tick();
      if (!full) continue; // registro sem imagem: não entra no backup
      const { thumb, ...meta } = p;
      entries.push({ name: `fotos/${p.id}.jpg`, data: full });
      if (thumb) entries.push({ name: `miniaturas/${p.id}.jpg`, data: thumb });
      manifest.photos.push(meta);
    }

    for (const t of timeline) {
      const { photo, thumb, ...meta } = t;
      if (photo) {
        entries.push({ name: `linha-do-tempo/${t.id}.jpg`, data: photo });
        if (thumb) entries.push({ name: `linha-do-tempo/${t.id}-mini.jpg`, data: thumb });
        meta.hasPhoto = true;
      }
      manifest.timeline.push(meta);
      tick();
    }

    if (main) {
      entries.push({ name: 'casal/foto-principal.jpg', data: main.blob });
      manifest.files.main = { name: main.name || 'foto-principal.jpg', type: 'image/jpeg', demo: !!main.demo };
    }
    tick();
    if (music) {
      const path = `musica/musica.${extOf(music.name)}`;
      entries.push({ name: path, data: music.blob });
      manifest.files.music = { name: music.name || 'musica', type: music.type || music.blob.type || 'audio/mpeg', path, demo: !!music.demo };
    }
    tick();

    entries.unshift({ name: 'LEIA-ME.txt', data: README_TEXT });
    entries.unshift({ name: 'dados.json', data: JSON.stringify(manifest, null, 2) });
    const blob = await NH.zip.createZip(entries);
    return {
      blob,
      filename: `nossa-historia-backup-${stamp(now)}.zip`,
      counts: { photos: manifest.photos.length, timeline: manifest.timeline.length },
    };
  }

  /** Gera o backup e dispara o download. */
  async function exportBackup(onProgress) {
    const result = await build(onProgress);
    const url = URL.createObjectURL(result.blob);
    const a = U.h('a', { href: url, download: result.filename });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 120000);
    DB.Prefs.set({ lastBackup: new Date().toISOString() });
    return result;
  }

  /* ---------- Importar ---------- */
  const fail = (msg) => { throw new Error(msg); };
  const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const num = (v, fallback) => (Number.isFinite(v) ? v : fallback);

  /**
   * Abre o ZIP, confere a estrutura e devolve { reader, manifest (limpo), counts }.
   * Não grava nada: serve para mostrar o resumo antes de a pessoa confirmar.
   */
  async function inspect(file) {
    const reader = await NH.zip.readZip(file);
    if (!reader.has('dados.json')) fail('Este ZIP não é um backup do Nossa História (falta o arquivo dados.json).');
    let raw;
    try { raw = JSON.parse(await reader.text('dados.json')); } catch (e) {
      if (/corromp|incompleto/.test(e.message)) throw e;
      fail('O arquivo dados.json do backup está ilegível.');
    }
    if (!raw || raw.app !== APP) fail('Este ZIP não é um backup do Nossa História.');
    if (typeof raw.formatVersion !== 'number' || raw.formatVersion > FORMAT_VERSION) {
      fail('Este backup foi feito por uma versão mais nova do site. Atualize o site para conseguir restaurá-lo.');
    }

    const missing = [];
    const photos = [];
    for (const p of Array.isArray(raw.photos) ? raw.photos : []) {
      if (!p || !U.isSafeId(p.id)) continue;
      const year = Number.isInteger(p.year) ? p.year : NaN;
      const month = Number.isInteger(p.month) ? p.month : NaN;
      if (!(year >= U.MIN_YEAR && year <= U.MAX_YEAR && month >= 1 && month <= 12)) continue;
      if (!reader.has(`fotos/${p.id}.jpg`)) { missing.push(`fotos/${p.id}.jpg`); continue; }
      const takenAt = typeof p.takenAt === 'string' && U.checkDate(p.takenAt, { allowFuture: true }).value ? p.takenAt : null;
      photos.push({
        id: p.id, year, month, takenAt,
        caption: text(p.caption, 200), name: text(p.name, 200),
        width: num(p.width, 0), height: num(p.height, 0), size: num(p.size, 0),
        addedAt: num(p.addedAt, Date.now()), demo: !!p.demo,
      });
    }

    const timeline = [];
    for (const t of Array.isArray(raw.timeline) ? raw.timeline : []) {
      if (!t || !U.isSafeId(t.id)) continue;
      const date = U.checkDate(t.date, { required: true, allowFuture: true });
      const title = text(t.title, 80);
      if (date.error || !title) continue;
      const hasPhoto = !!t.hasPhoto;
      if (hasPhoto && !reader.has(`linha-do-tempo/${t.id}.jpg`)) { missing.push(`linha-do-tempo/${t.id}.jpg`); continue; }
      timeline.push({
        id: t.id, title, date: date.value, description: text(t.description, 1000),
        createdAt: num(t.createdAt, Date.now()), demo: !!t.demo, hasPhoto,
      });
    }

    const files = {};
    const f = raw.files && typeof raw.files === 'object' ? raw.files : {};
    if (f.main && reader.has('casal/foto-principal.jpg')) {
      files.main = { name: text(f.main.name, 120) || 'foto-principal.jpg', demo: !!f.main.demo };
    }
    if (f.music && typeof f.music.path === 'string' && /^musica\/musica\.[a-z0-9]{1,5}$/.test(f.music.path) && reader.has(f.music.path)) {
      const type = typeof f.music.type === 'string' && /^audio\/[\w.+-]+$/.test(f.music.type) ? f.music.type : 'audio/mpeg';
      files.music = { name: text(f.music.name, 160) || 'musica', type, path: f.music.path, demo: !!f.music.demo };
    }

    if (missing.length) {
      fail(`Este backup está incompleto: faltam ${missing.length} arquivo(s) dentro do ZIP. Ele pode ter sido cortado durante o download.`);
    }
    return {
      reader,
      manifest: { settings: DB.Settings.sanitize(raw.settings), photos, timeline, files },
      counts: { photos: photos.length, timeline: timeline.length, hasMain: !!files.main, hasMusic: !!files.music },
    };
  }

  /**
   * Grava o conteúdo do backup. mode: 'merge' (soma ao que existe) ou 'replace' (substitui tudo).
   * As fotos são lidas e conferidas (CRC) ANTES de gravar; a gravação é uma transação única.
   */
  async function restore(info, mode, onProgress) {
    const { reader, manifest } = info;
    const total = manifest.photos.length + manifest.timeline.length + 2;
    let step = 0;
    const tick = () => { if (onProgress) onProgress(++step, total); };

    const photos = [];
    const photoFiles = [];
    for (const p of manifest.photos) {
      const full = await reader.blob(`fotos/${p.id}.jpg`, 'image/jpeg');
      const thumbPath = `miniaturas/${p.id}.jpg`;
      const thumb = reader.has(thumbPath) ? await reader.blob(thumbPath, 'image/jpeg') : await NH.images.makeThumb(full);
      photos.push(Object.assign({}, p, { thumb }));
      photoFiles.push({ id: p.id, blob: full });
      tick();
    }

    const timeline = [];
    for (const t of manifest.timeline) {
      const { hasPhoto, ...rec } = t;
      if (hasPhoto) {
        rec.photo = await reader.blob(`linha-do-tempo/${t.id}.jpg`, 'image/jpeg');
        const miniPath = `linha-do-tempo/${t.id}-mini.jpg`;
        rec.thumb = reader.has(miniPath) ? await reader.blob(miniPath, 'image/jpeg') : await NH.images.makeThumb(rec.photo);
      }
      timeline.push(rec);
      tick();
    }

    const files = [];
    if (manifest.files.main) {
      files.push({ key: 'main', blob: await reader.blob('casal/foto-principal.jpg', 'image/jpeg'), name: manifest.files.main.name, type: 'image/jpeg', demo: manifest.files.main.demo });
    }
    tick();
    if (manifest.files.music) {
      const m = manifest.files.music;
      files.push({ key: 'music', blob: await reader.blob(m.path, m.type), name: m.name, type: m.type, demo: m.demo });
    }
    tick();

    await DB.restore({ photos, photoFiles, timeline, files }, mode);

    // Configurações simples (só depois de o banco ter sido gravado com sucesso)
    const incoming = manifest.settings;
    if (mode === 'replace') {
      DB.Settings.set(incoming);
    } else {
      const cur = DB.Settings.get();
      const patch = {};
      ['name1', 'name2', 'metDate', 'startDate', 'phrase'].forEach((k) => { if (!cur[k] && incoming[k]) patch[k] = incoming[k]; });
      if (cur.color === DB.Settings.DEFAULT_COLOR && incoming.color !== DB.Settings.DEFAULT_COLOR) patch.color = incoming.color;
      DB.Settings.set(patch);
    }
    return { photos: photos.length, timeline: timeline.length };
  }

  NH.backup = { build, exportBackup, inspect, restore, FORMAT_VERSION };
})(typeof globalThis !== 'undefined' ? globalThis : this);
