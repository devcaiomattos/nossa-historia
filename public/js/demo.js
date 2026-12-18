/* ==========================================================================
   demo.js — dados de exemplo (opcionais)
   Servem só para ver o site "cheio" antes de colocar as fotos de vocês.
   • As imagens são desenhadas na hora e dizem "Foto de exemplo".
   • Tudo é marcado como exemplo e aparece identificado na tela.
   • "Remover exemplos" apaga somente o que veio daqui, sem tocar no que é de vocês.
   ========================================================================== */
(function (root) {
  'use strict';
  const NH = (root.NH = root.NH || {});
  const U = NH.utils;
  const DB = NH.db;

  const DEMO_SETTINGS = { name1: 'Ana', name2: 'Bruno', metDate: '2024-12-20', startDate: '2025-01-15' };
  const PALETTES = [['#fbd1da', '#f4a0b5'], ['#fde3d3', '#f6b08f'], ['#e9dcf5', '#c3a0e3'], ['#d6ecf0', '#93c9d4'], ['#fbe6b8', '#efc060'], ['#f9cfe0', '#e47fa8']];
  const HEART = 'M12 21s-7-4.6-9.3-9A5.3 5.3 0 0 1 12 6.6 5.3 5.3 0 0 1 21.3 12C19 16.4 12 21 12 21z';

  // [ano, mês, dia, legenda, formato]  (p = retrato, l = paisagem)
  const PHOTOS = [
    [2025, 1, 15, 'Primeiro dia de namoro', 'p'], [2025, 1, 18, 'Passeio no parque', 'l'], [2025, 1, 25, 'Jantar a dois', 'p'],
    [2025, 2, 1, 'Tarde de café', 'p'], [2025, 2, 14, 'Cartinha de Dia dos Namorados', 'l'],
    [2025, 3, 8, 'Sessão de cinema', 'p'],
    [2025, 5, 4, 'Piquenique', 'l'], [2025, 5, 17, 'Dia de chuva em casa', 'p'],
    [2025, 7, 12, 'Primeira viagem juntos', 'l'], [2025, 7, 13, 'Pôr do sol na praia', 'l'], [2025, 7, 14, 'Volta para casa', 'p'],
    [2025, 9, 6, 'Festa de aniversário', 'p'],
    [2025, 12, 24, 'Natal em família', 'l'], [2025, 12, 31, 'Virada de ano', 'p'],
    [2026, 1, 15, 'Nosso primeiro ano', 'p'], [2026, 2, 20, 'Fim de semana na serra', 'l'],
    [2026, 6, 13, 'Festa junina', 'p'], [2026, 6, 28, 'Trilha de domingo', 'l'],
    [2026, 12, 5, 'Montando a árvore', 'p'],
  ];

  const MOMENTS = [
    { date: '2024-12-20', title: 'Nos conhecemos', description: 'Um encontro sem pretensão, numa tarde qualquer. Quem diria que ali começava tudo.' },
    { date: '2024-12-28', title: 'Primeiro encontro', description: 'Nervosismo, risadas e a sensação de que o tempo tinha passado rápido demais.' },
    { date: '2025-01-15', title: 'Começamos a namorar', description: 'O dia em que a gente decidiu escrever esta história juntos.' },
    { date: '2025-07-12', title: 'Primeira viagem juntos', description: 'Estrada, música alta e o mar no fim do caminho.', photo: [2025, 7, 12, 'Primeira viagem juntos', 'l'] },
    { date: '2026-01-15', title: 'Um ano de nós', description: 'Um ano inteiro de capítulos. E tantos outros ainda por escrever.' },
  ];

  /** Desenha uma "foto" de exemplo (fundo suave, coração e o aviso). */
  async function drawExample(index, label, shape) {
    const w = shape === 'l' ? 800 : 640;
    const h = shape === 'l' ? 600 : 800;
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    const [c1, c2] = PALETTES[index % PALETTES.length];
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, c1); g.addColorStop(1, c2);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    const s = Math.min(w, h) / 24 * 0.52;
    ctx.translate(w / 2 - 12 * s, h * 0.4 - 12 * s);
    ctx.scale(s, s);
    ctx.fillStyle = 'rgba(255,255,255,.78)';
    ctx.fill(new Path2D(HEART));
    ctx.restore();
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(67,32,44,.82)';
    ctx.font = `italic ${Math.round(w * 0.065)}px Georgia, "Times New Roman", serif`;
    ctx.fillText('Foto de exemplo', w / 2, h * 0.78);
    ctx.fillStyle = 'rgba(67,32,44,.62)';
    ctx.font = `${Math.round(w * 0.036)}px system-ui, sans-serif`;
    ctx.fillText(label, w / 2, h * 0.78 + w * 0.07);
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.9));
    return NH.images.process(new File([blob], 'exemplo.jpg', { type: 'image/jpeg' }));
  }

  /** Há algo de exemplo no site agora? */
  async function isActive() {
    const s = DB.Settings.get();
    if (Object.keys(s.demoFilled).length) return true;
    const [photos, moments, main] = await Promise.all([DB.Photos.list(), DB.Timeline.list(), DB.Files.get('main')]);
    return photos.some((p) => p.demo) || moments.some((t) => t.demo) || !!(main && main.demo);
  }

  /** Carrega os exemplos. Só preenche configurações que ainda estão vazias. */
  async function load() {
    const now = U.todayParts();
    const base = Date.now();
    const photos = [];
    let i = 0;
    for (const [year, month, day, caption, shape] of PHOTOS) {
      if (year > now.y || (year === now.y && month > now.m)) continue; // nada de foto "do futuro"
      if (year === now.y && month === now.m && day > now.d) continue;
      const out = await drawExample(i, caption, shape);
      photos.push({
        full: out.full,
        meta: { id: U.uid(), year, month, takenAt: U.toISO({ y: year, m: month, d: day }), caption, name: 'foto-de-exemplo.jpg', width: out.width, height: out.height, size: out.full.size, addedAt: base + i, demo: true, thumb: out.thumb },
      });
      i++;
    }
    if (photos.length) await DB.Photos.addMany(photos);

    const moments = [];
    for (const m of MOMENTS) {
      const rec = { id: U.uid(), title: m.title, date: m.date, description: m.description, createdAt: base + moments.length, demo: true };
      const p = U.parseISO(m.date);
      if (m.photo && U.compare(p, now) <= 0) {
        const out = await drawExample(moments.length + 2, m.photo[3], m.photo[4]);
        rec.photo = out.full; rec.thumb = out.thumb;
      }
      moments.push(rec);
    }
    await DB.Timeline.putMany(moments);

    const cur = DB.Settings.get();
    const patch = { demoFilled: Object.assign({}, cur.demoFilled) };
    Object.keys(DEMO_SETTINGS).forEach((k) => {
      if (!cur[k]) { patch[k] = DEMO_SETTINGS[k]; patch.demoFilled[k] = DEMO_SETTINGS[k]; }
    });
    DB.Settings.set(patch);

    if (!(await DB.Files.get('main'))) {
      const out = await drawExample(0, 'Ana e Bruno', 'p');
      await DB.Files.put('main', out.full, { name: 'exemplo.jpg', type: 'image/jpeg', demo: true });
    }
    return { photos: photos.length, moments: moments.length };
  }

  /** Remove só o que é exemplo. */
  async function remove() {
    const a = await DB.Photos.removeDemo();
    const b = await DB.Timeline.removeDemo();
    const main = await DB.Files.get('main');
    if (main && main.demo) await DB.Files.remove('main');
    const music = await DB.Files.get('music');
    if (music && music.demo) await DB.Files.remove('music');
    const s = DB.Settings.get();
    const patch = { demoFilled: {} };
    Object.keys(s.demoFilled).forEach((k) => { if (s[k] === s.demoFilled[k]) patch[k] = ''; });
    DB.Settings.set(patch);
    return a + b;
  }

  NH.demo = { load, remove, isActive };
})(typeof globalThis !== 'undefined' ? globalThis : this);
