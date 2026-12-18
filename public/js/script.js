/* ==========================================================================
   script.js — o "maestro" do site
   • navegação entre as telas (rotas pelo # da URL, sem recarregar a página)
   • tela Início e tela Nosso Tempo Juntos (com os contadores ao vivo)
   • tela Configurações (casal, cor, foto, música, backup, exemplos)
   O álbum está em gallery.js e a linha do tempo em timeline.js.
   ========================================================================== */
(function (root) {
  'use strict';
  const NH = (root.NH = root.NH || {});
  const U = NH.utils;
  const DB = NH.db;
  const UI = NH.ui;
  const { h, icon } = U;
  const $ = UI.$;

  const VIEWS = { home: '#view-home', tempo: '#view-tempo', album: '#view-album', timeline: '#view-timeline', settings: '#view-settings' };
  const TITLES = { home: 'Início', tempo: 'Nosso Tempo Juntos', album: 'Álbum de Fotos', timeline: 'Linha do Tempo', settings: 'Configurações' };
  const PLACEHOLDER = 'assets/images/placeholder-casal.svg';
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const SWATCHES = [
    ['Framboesa', '#c8435f'], ['Coral', '#e2665a'], ['Rosa-chiclete', '#e0709a'], ['Vinho', '#9c2f55'],
    ['Ameixa', '#8a4f9e'], ['Lilás-azulado', '#6c79c4'], ['Pêssego queimado', '#d9825b'],
  ];

  let current = { view: null };
  let renderSeq = 0;
  let firstRender = true;
  const homeScope = U.urlScope();

  /* ==================================================================
     Foto principal do casal (carregada uma vez e reaproveitada)
     ================================================================== */
  let mainCache; // undefined = ainda não carregou · null = não tem · {url, rec}
  async function getMain() {
    if (mainCache === undefined) {
      const rec = await DB.Files.get('main');
      mainCache = rec && rec.blob ? { url: URL.createObjectURL(rec.blob), rec } : null;
    }
    return mainCache;
  }
  function resetMain() {
    if (mainCache && mainCache.url) URL.revokeObjectURL(mainCache.url);
    mainCache = undefined;
  }

  /* ==================================================================
     Contadores ao vivo
     Cada tela registra os textos que mudam com o tempo; um único relógio
     (a cada segundo) recalcula tudo e só mexe no que realmente mudou.
     ================================================================== */
  const live = [];
  function buildCtx() {
    const s = DB.Settings.get();
    const start = U.parseISO(s.startDate);
    const today = U.todayParts();
    const ok = start && U.compare(start, today) <= 0;
    return { s, start: ok ? start : null, today, e: ok ? U.elapsed(start, today) : null };
  }
  function bind(el, fn) { live.push({ el, fn }); return el; }
  function tick() {
    if (!live.length || document.hidden) return;
    const ctx = buildCtx();
    for (const item of live) {
      if (!item.el.isConnected) continue;
      const text = item.fn(ctx);
      if (item.el.textContent !== text) item.el.textContent = text;
    }
  }
  function runBindingsNow() {
    const ctx = buildCtx();
    live.forEach((item) => { item.el.textContent = item.fn(ctx); });
  }

  /* ==================================================================
     Rotas
     ================================================================== */
  function parseRoute(hash) {
    const parts = (hash || '').replace(/^#\/?/, '').split('/').filter(Boolean);
    const head = parts[0];
    if (!head) return { view: 'home' };
    if (head === 'tempo') return { view: 'tempo' };
    if (head === 'linha-do-tempo') return { view: 'timeline' };
    if (head === 'configuracoes') return { view: 'settings' };
    if (head === 'album') {
      const route = { view: 'album' };
      if (/^\d{4}$/.test(parts[1] || '')) {
        const y = +parts[1];
        if (y >= U.MIN_YEAR && y <= U.MAX_YEAR) {
          route.year = y;
          if (/^\d{1,2}$/.test(parts[2] || '') && +parts[2] >= 1 && +parts[2] <= 12) route.month = +parts[2];
        }
      }
      return route;
    }
    return { view: 'home' };
  }

  function showView(route, animate, focusHeading) {
    Object.entries(VIEWS).forEach(([name, sel]) => { $(sel).hidden = name !== route.view; });
    document.querySelectorAll('#nav a').forEach((a) => {
      if (a.dataset.route === route.view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    const title = route.view === 'album' && route.month ? U.monthTitle(route.year, route.month)
      : route.view === 'album' && route.year ? `Álbum de ${route.year}` : TITLES[route.view];
    document.title = route.view === 'home' ? 'Nossa História ❤️' : `${title} - Nossa História ❤️`;
    const el = $(VIEWS[route.view]);
    if (animate) {
      el.classList.remove('view-enter');
      void el.offsetWidth; // reinicia a animação
      el.classList.add('view-enter');
      if (focusHeading) {
        root.scrollTo(0, 0);
        const heading = el.querySelector('h1');
        if (heading) heading.focus({ preventScroll: true });
      }
    }
  }

  async function renderRoute(opts) {
    const animate = !opts || opts.animate !== false;
    const route = parseRoute(root.location.hash);
    const seq = ++renderSeq;
    const ctx = { isStale: () => seq !== renderSeq };
    // Saiu das Configurações sem salvar? Volta para a cor que está salva.
    if (current.view === 'settings' && route.view !== 'settings') UI.applyTheme(DB.Settings.get().color);
    live.length = 0;
    try {
      if (route.view === 'home') await renderHome(ctx);
      else if (route.view === 'tempo') await renderTempo(ctx);
      else if (route.view === 'album') await NH.gallery.render($('#view-album'), route, ctx);
      else if (route.view === 'timeline') await NH.timeline.render($('#view-timeline'), ctx);
      else if (route.view === 'settings') await fillSettings(ctx);
    } catch (e) {
      console.error(e);
      if (!ctx.isStale()) {
        $(VIEWS[route.view]).replaceChildren(h('div', { class: 'empty' }, icon('alert'),
          h('p', { text: 'Não foi possível mostrar esta página. Recarregue e, se continuar, faça um backup e tente de novo.' }),
          h('button', { type: 'button', class: 'btn btn-primary', onclick: () => root.location.reload() }, 'Recarregar')));
      }
    }
    if (ctx.isStale()) return;
    const boot = $('#boot');
    if (boot) boot.remove();
    current = { view: route.view };
    // na primeira abertura a tela aparece com a animação, mas sem puxar o foco para o título
    showView(route, animate || firstRender, !firstRender);
    firstRender = false;
    runBindingsNow();
    if (route.view === 'tempo') animateRing();
  }

  /* ==================================================================
     Início
     ================================================================== */
  function dateItem(label, iso) {
    const p = U.parseISO(iso);
    return h('div', null,
      h('dt', { text: label }),
      h('dd', null, p ? U.formatLong(p)
        : h('button', { type: 'button', class: 'link-btn', onclick: () => { root.location.hash = '#/configuracoes'; } }, 'Escolher a data')));
  }

  function buildCounter(ctx) {
    if (!ctx.e) {
      return h('div', { class: 'counter-empty' },
        h('p', { text: 'Escolha a data em que começamos a namorar e o nosso contador começa a andar.' }),
        h('a', { class: 'btn btn-primary', href: '#/configuracoes' }, 'Escolher as datas'));
    }
    const unit = (key, one, many) => h('div', { class: 'unit' },
      bind(h('b'), (c) => U.fmtInt(c.e ? c.e[key] : 0)),
      bind(h('span'), (c) => ((c.e ? c.e[key] : 0) === 1 ? one : many)));
    return h('div', { class: 'together' },
      h('p', { class: 'together-label', text: 'Estamos juntos há:' }),
      h('div', { class: 'units' }, unit('years', 'ano', 'anos'), unit('months', 'mês', 'meses'), unit('days', 'dia', 'dias')),
      h('p', { class: 'total-pill' }, icon('heart', 'fill'),
        bind(h('span'), (c) => `Total de dias juntos: ${U.fmtInt(c.e ? c.e.totalDays : 0)}`)));
  }

  async function renderHome(ctx) {
    const s = DB.Settings.get();
    const [main, memory] = await Promise.all([getMain(), NH.gallery.memoryOfTheDay()]);
    if (ctx.isStale()) return;
    homeScope.release();
    const bctx = buildCtx();

    // nomes
    const title = h('h1', { class: 'names', tabindex: '-1' });
    if (s.name1 && s.name2) title.append(s.name1, h('span', { class: 'visually-hidden', text: ' e ' }), icon('heart', 'fill names-heart'), s.name2);
    else title.append(s.name1 || s.name2 || 'Nós dois');

    // foto principal em moldura de polaroide
    const start = U.parseISO(s.startDate);
    const caption = start ? `Juntos desde ${U.formatLong(start)}` : (main ? '' : 'Aqui vai a foto de vocês');
    const photoBtn = h('button', {
      type: 'button', class: 'polaroid-btn',
      'aria-label': main ? 'Ver a foto do casal em tamanho grande' : 'Escolher a foto do casal',
      onclick: main ? openMainPhoto : () => $('#set-photo-input').click(),
    }, h('img', { src: main ? main.url : PLACEHOLDER, alt: main ? 'Foto do casal' : 'Espaço para a foto do casal', draggable: 'false' }));
    const polaroid = h('figure', { class: 'polaroid' }, photoBtn, caption ? h('figcaption', { text: caption }) : h('figcaption', { class: 'visually-hidden', text: 'Foto do casal' }));

    const hero = h('div', { class: 'hero' }, polaroid,
      h('div', { class: 'hero-text' },
        title,
        h('p', { class: 'phrase', text: DB.Settings.phrase() }),
        h('dl', { class: 'dates' }, dateItem('Nos conhecemos', s.metDate), dateItem('Começamos a namorar', s.startDate)),
        buildCounter(bctx)));

    // lembrança do dia
    let memoryBlock;
    if (memory) {
      const label = memory.caption || U.monthTitle(memory.year, memory.month);
      memoryBlock = h('section', { class: 'memory', 'aria-labelledby': 'memory-title' },
        h('figure', { class: 'polaroid' },
          h('a', { class: 'polaroid-btn', href: `#/album/${memory.year}/${memory.month}`, 'aria-label': `Abrir ${U.monthTitle(memory.year, memory.month)} no álbum` },
            h('img', { src: homeScope.url(memory.thumb), alt: memory.caption || 'Uma foto do nosso álbum', draggable: 'false' })),
          h('figcaption', { text: label })),
        h('div', null,
          h('h2', { id: 'memory-title', text: 'Uma lembrança para hoje' }),
          h('p', { text: `Guardada no álbum de ${U.monthTitle(memory.year, memory.month)}. Volte amanhã para rever outra.` }),
          h('div', { class: 'actions' },
            h('a', { class: 'btn btn-primary', href: `#/album/${memory.year}/${memory.month}` }, `Abrir ${U.MONTHS_LOWER[memory.month - 1]} de ${memory.year}`),
            h('a', { class: 'btn btn-ghost', href: '#/album' }, 'Ver o álbum inteiro'))));
    } else {
      memoryBlock = h('section', { class: 'memory memory-empty', 'aria-labelledby': 'memory-title' },
        icon('heart'),
        h('h2', { id: 'memory-title', text: 'O álbum está esperando a primeira foto' }),
        h('p', { text: 'Quando vocês adicionarem fotos, uma delas aparece aqui a cada dia, como uma surpresa do passado.' }),
        h('button', { type: 'button', class: 'btn btn-primary', onclick: () => NH.gallery.openUpload() }, icon('plus'), 'Adicionar fotos'));
    }
    $('#view-home').replaceChildren(hero, memoryBlock);
  }

  async function openMainPhoto() {
    const main = await getMain();
    if (!main) return;
    const s = DB.Settings.get();
    const names = [s.name1, s.name2].filter(Boolean).join(' e ');
    NH.gallery.openLightbox({ items: [{ load: async () => main.rec.blob, thumb: main.rec.blob, caption: names, alt: 'Foto do casal', dateText: '' }] });
  }

  /* ==================================================================
     Nosso Tempo Juntos
     ================================================================== */
  const RING_R = 108;
  const RING_C = 2 * Math.PI * RING_R;
  let ringTarget = null;

  function svg(tag, attrs) {
    const el = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs || {}).forEach(([k, v]) => el.setAttribute(k, v));
    return el;
  }

  function tile(title, bigFn, subFn, extra) {
    return h('article', { class: `tile${extra ? ' ' + extra : ''}` },
      h('h3', { text: title }),
      bind(h('p', { class: 'big' }), bigFn),
      subFn ? bind(h('p', { class: 'sub' }), subFn) : null);
  }

  async function renderTempo(ctx) {
    const s = DB.Settings.get();
    const bctx = buildCtx();
    const view = $('#view-tempo');
    ringTarget = null;

    if (!bctx.e) {
      view.replaceChildren(
        h('header', { class: 'page-head' }, h('h1', { tabindex: '-1', text: 'Nosso Tempo Juntos' }), h('p', { text: 'Aqui moram os números do nosso amor.' })),
        h('div', { class: 'empty' }, icon('heart'),
          h('p', { text: 'Escolha a data em que começamos a namorar para ver há quanto tempo estamos juntos, quanto falta para o próximo aniversário e muito mais.' }),
          h('a', { class: 'btn btn-primary', href: '#/configuracoes' }, 'Escolher a data')));
      return;
    }
    if (ctx.isStale()) return;

    const { start, today } = bctx;
    const next = U.nextAnniversary(start, today);
    const lastAnn = next.number === 1 ? start : U.anniversaryIn(start, next.date.y - 1);
    const span = U.daysBetween(lastAnn, next.date);
    const progress = next.daysLeft === 0 ? 1 : Math.min(1, Math.max(0, U.daysBetween(lastAnn, today) / (span || 1)));
    ringTarget = progress;

    // anel de progresso até o próximo aniversário
    const bar = svg('circle', { class: 'bar', cx: 125, cy: 125, r: RING_R, 'stroke-dasharray': RING_C.toFixed(2), 'stroke-dashoffset': RING_C.toFixed(2) });
    bar.id = 'ring-bar';
    const ring = h('div', { class: 'ring', role: 'img', 'aria-label': 'Progresso até o próximo aniversário de namoro' });
    const ringSvg = svg('svg', { viewBox: '0 0 250 250', 'aria-hidden': 'true' });
    ringSvg.append(svg('circle', { class: 'track', cx: 125, cy: 125, r: RING_R }), bar);
    ring.append(ringSvg,
      h('div', { class: 'ring-center' }, icon('heart', 'fill'),
        bind(h('b'), (c) => { const n = U.nextAnniversary(c.start, c.today); return n.daysLeft === 0 ? 'Hoje!' : U.fmtInt(n.daysLeft); }),
        bind(h('span'), (c) => { const n = U.nextAnniversary(c.start, c.today); return n.daysLeft === 0 ? 'é o nosso aniversário' : `${n.daysLeft === 1 ? 'dia' : 'dias'} para o próximo aniversário`; })));

    const hero = h('div', { class: 'tempo-hero' }, ring,
      h('div', null,
        h('h1', { class: 'tempo-lead', tabindex: '-1' }, `❤️ Nosso amor começou em ${U.formatBR(start)}.`),
        h('p', { class: 'tempo-days' },
          bind(h('b'), (c) => U.fmtInt(c.e ? c.e.totalDays : 0)),
          bind(h('span'), (c) => ((c.e ? c.e.totalDays : 0) === 1 ? 'dia de amor' : 'dias de amor'))),
        bind(h('p', { class: 'tempo-ymd' }), (c) => c.e
          ? `${U.plural(c.e.years, 'ano', 'anos')}, ${U.plural(c.e.months, 'mês', 'meses')} e ${U.plural(c.e.days, 'dia', 'dias')} juntos`
          : '')));

    const tiles = h('div', { class: 'tiles' },
      tile('Próximo aniversário de namoro',
        (c) => U.formatLong(U.nextAnniversary(c.start, c.today).date),
        (c) => { const n = U.nextAnniversary(c.start, c.today); return n.daysLeft === 0 ? `Hoje completamos ${U.plural(n.number, 'ano', 'anos')} juntos!` : `Faltam ${U.plural(n.daysLeft, 'dia', 'dias')} para completarmos ${U.plural(n.number, 'ano', 'anos')}.`; }),
      tile('Aniversários de namoro já comemorados',
        (c) => U.fmtInt(U.anniversariesCelebrated(c.start, c.today)),
        (c) => (U.anniversariesCelebrated(c.start, c.today) === 0 ? 'O primeiro está chegando.' : 'E muitos outros pela frente.')),
      tile('Próximo mêsversário',
        (c) => { const m = U.nextMonthiversary(c.start, c.today); return m ? U.formatLong(m.date) : ''; },
        (c) => { const m = U.nextMonthiversary(c.start, c.today); if (!m) return ''; return m.daysLeft === 0 ? `Hoje fazemos ${U.plural(m.number, 'mês', 'meses')} de namoro!` : `Em ${U.plural(m.daysLeft, 'dia', 'dias')} completamos ${U.plural(m.number, 'mês', 'meses')}.`; }));

    const met = U.parseISO(s.metDate);
    if (met && U.compare(met, start) <= 0) {
      const gap = U.daysBetween(met, start);
      tiles.append(h('article', { class: 'tile' },
        h('h3', { text: 'Nos conhecemos em' }),
        h('p', { class: 'big', text: U.formatLong(met) }),
        h('p', { class: 'sub', text: gap === 0 ? 'E começamos a namorar no mesmo dia.' : `${U.plural(gap, 'dia', 'dias')} depois, começamos a namorar.` })));
    }

    const since = new Date(start.y, start.m - 1, start.d).getTime();
    const secs = () => Math.max(0, Math.floor((Date.now() - since) / 1000));
    const liveCell = (label, fn) => h('div', null, bind(h('b'), fn), h('span', { text: label }));
    tiles.append(h('article', { class: 'tile wide' },
      h('h3', { text: 'O nosso tempo em horas, minutos e segundos' }),
      h('div', { class: 'live-grid' },
        liveCell('horas', () => U.fmtInt(secs() / 3600)),
        liveCell('minutos', () => U.fmtInt(secs() / 60)),
        liveCell('segundos', () => U.fmtInt(secs())))));

    view.replaceChildren(hero, tiles);
  }

  /** Faz o anel "encher" até o ponto certo (um único movimento ao abrir a tela). */
  function animateRing() {
    const bar = $('#ring-bar');
    if (!bar || ringTarget == null) return;
    const target = RING_C * (1 - ringTarget);
    requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.strokeDashoffset = String(target); }));
  }

  /* ==================================================================
     Configurações
     ================================================================== */
  function setColorUI(hex, preview) {
    $('#set-color').value = hex;
    document.querySelectorAll('#swatches .swatch').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.color === hex.toLowerCase())));
    if (preview) UI.applyTheme(hex);
  }

  async function fillSettings(ctx) {
    const s = DB.Settings.get();
    const today = U.toISO(U.todayParts());
    $('#set-name1').value = s.name1;
    $('#set-name2').value = s.name2;
    $('#set-met').value = s.metDate; $('#set-met').max = today;
    $('#set-start').value = s.startDate; $('#set-start').max = today;
    $('#set-phrase').value = s.phrase || DB.Settings.DEFAULT_PHRASE;
    $('#phrase-count').textContent = String($('#set-phrase').value.length);
    setColorUI(s.color, false);
    $('#couple-error').textContent = '';
    ['#set-met', '#set-start'].forEach((sel) => $(sel).removeAttribute('aria-invalid'));

    const main = await getMain();
    if (ctx && ctx.isStale()) return;
    $('#set-photo-preview').src = main ? main.url : PLACEHOLDER;
    $('#set-photo-hint').textContent = main ? 'Esta foto aparece na página inicial.' : 'Ainda não há foto do casal. Escolha uma para aparecer na página inicial.';
    $('#set-photo-remove').disabled = !main;

    const hasMusic = NH.music.hasTrack();
    $('#set-music-name').textContent = hasMusic ? `Tocando no site: ${NH.music.name()}` : 'Nenhuma música escolhida.';
    $('#set-music-remove').disabled = !hasMusic;

    const last = DB.Prefs.get().lastBackup;
    const d = last ? new Date(last) : null;
    $('#backup-last').textContent = d && !isNaN(d)
      ? `Último backup feito neste aparelho: ${U.formatBR(U.todayParts(d))} às ${U.pad(d.getHours())}:${U.pad(d.getMinutes())}.`
      : 'Você ainda não fez nenhum backup neste aparelho.';

    refreshStorageInfo();
    const demo = await NH.demo.isActive();
    $('#demo-remove').disabled = !demo;
  }

  async function refreshStorageInfo() {
    const est = await DB.Storage.estimate();
    const persisted = await DB.Storage.isPersistent();
    if (DB.mode() === 'server') {
      $('#storage-info').textContent = 'Os dados ficam guardados no servidor do site, e não neste navegador. Mesmo assim, vale fazer backups de vez em quando.';
      $('#storage-persist').hidden = true;
      return;
    }
    const parts = [];
    if (est && typeof est.usage === 'number') parts.push(`Este site está usando ${U.formatBytes(est.usage)} de espaço neste navegador.`);
    parts.push(persisted
      ? 'O navegador marcou estes dados como protegidos contra limpeza automática.'
      : 'Se o aparelho ficar sem espaço, o navegador pode apagar dados de sites. Peça proteção abaixo e faça backups.');
    $('#storage-info').textContent = parts.join(' ');
    $('#storage-persist').hidden = persisted;
  }

  function validateCouple() {
    const err = $('#couple-error');
    const metEl = $('#set-met');
    const startEl = $('#set-start');
    [metEl, startEl].forEach((e) => e.removeAttribute('aria-invalid'));
    const fail = (msg, el) => { err.textContent = msg; if (el) { el.setAttribute('aria-invalid', 'true'); el.focus(); } return null; };
    const met = U.checkDate(metEl.value);
    if (met.error) return fail(`Data em que nos conhecemos: ${met.error}`, metEl);
    const start = U.checkDate(startEl.value);
    if (start.error) return fail(`Data em que começamos a namorar: ${start.error}`, startEl);
    if (met.value && start.value && met.value > start.value) {
      return fail('O início do namoro não pode ser antes do dia em que nos conhecemos.', startEl);
    }
    err.textContent = '';
    const phrase = $('#set-phrase').value.trim();
    return {
      name1: $('#set-name1').value.trim(), name2: $('#set-name2').value.trim(),
      metDate: met.value, startDate: start.value,
      phrase: phrase === DB.Settings.DEFAULT_PHRASE ? '' : phrase,
      color: $('#set-color').value,
    };
  }

  async function setMainPhoto(file) {
    const problem = U.validateImageFile(file);
    if (problem) { UI.toast(`${file.name}: ${problem}`, 'error'); return; }
    try {
      const out = await NH.images.process(file, { maxSide: 1600 });
      await DB.Files.put('main', out.full, { name: file.name, type: 'image/jpeg', demo: false });
      resetMain();
      UI.toast('Foto do casal atualizada.');
      await afterDataChange();
    } catch (e) {
      UI.toast(e.message ? DB.friendlyError(e) : NH.images.CANT_OPEN, 'error');
    }
  }

  async function removeMainPhoto() {
    const ok = await UI.confirm({ title: 'Remover a foto do casal?', message: 'A foto principal deixa de aparecer na página inicial. As fotos do álbum não são afetadas.', confirmText: 'Remover foto', danger: true });
    if (!ok) return;
    await DB.Files.remove('main');
    resetMain();
    UI.toast('Foto do casal removida.');
    await afterDataChange();
  }

  async function doExport() {
    const btn = $('#backup-export');
    const status = $('#backup-status');
    btn.disabled = true;
    status.textContent = 'Preparando o backup…';
    try {
      const out = await NH.backup.exportBackup((n, total) => { status.textContent = `Preparando o backup… ${n} de ${total}`; });
      status.textContent = `Backup pronto: ${out.filename} (${U.plural(out.counts.photos, 'foto', 'fotos')} e ${U.plural(out.counts.timeline, 'momento', 'momentos')}, ${U.formatBytes(out.blob.size)}). Guarde o arquivo em um lugar seguro.`;
      UI.toast('Backup baixado. Guarde o arquivo em um lugar seguro.');
      const d = new Date();
      $('#backup-last').textContent = `Último backup feito neste aparelho: ${U.formatBR(U.todayParts(d))} às ${U.pad(d.getHours())}:${U.pad(d.getMinutes())}.`;
    } catch (e) {
      status.textContent = '';
      UI.toast(`Não foi possível criar o backup: ${e.message || e}`, 'error');
    } finally {
      btn.disabled = false;
    }
  }

  let pendingImport = null;
  async function chooseBackup(file) {
    const status = $('#backup-status');
    status.textContent = 'Lendo o backup…';
    try {
      const info = await NH.backup.inspect(file);
      pendingImport = { info, file };
      const c = info.counts;
      const extras = [c.hasMain ? 'a foto do casal' : null, c.hasMusic ? 'a música de fundo' : null].filter(Boolean);
      $('#import-summary').textContent = `O arquivo “${file.name}” tem ${U.plural(c.photos, 'foto', 'fotos')} no álbum, ${U.plural(c.timeline, 'momento', 'momentos')} na linha do tempo${extras.length ? ` e ${extras.join(' e ')}` : ''}.`;
      $('#import-error').textContent = '';
      $('#import-form').elements['import-mode'].value = 'merge';
      status.textContent = '';
      $('#dlg-import').showModal();
    } catch (e) {
      status.textContent = '';
      UI.toast(e.message || 'Não foi possível ler este backup.', 'error');
    }
  }

  async function submitImport(e) {
    e.preventDefault();
    if (!pendingImport) return;
    const mode = $('#import-form').elements['import-mode'].value;
    const err = $('#import-error');
    err.textContent = '';
    if (mode === 'replace') {
      const ok = await UI.confirm({ title: 'Substituir tudo?', message: 'Tudo o que está neste navegador agora (fotos, momentos, configurações) será apagado e trocado pelo conteúdo do backup. Isso não pode ser desfeito.', confirmText: 'Substituir tudo', danger: true });
      if (!ok) return;
    }
    const btn = $('#import-ok');
    btn.disabled = true;
    try {
      const res = await NH.backup.restore(pendingImport.info, mode, (n, total) => { btn.textContent = `Restaurando… ${n} de ${total}`; });
      $('#dlg-import').close();
      UI.toast(`Backup restaurado: ${U.plural(res.photos, 'foto', 'fotos')} e ${U.plural(res.timeline, 'momento', 'momentos')}.`);
      resetMain();
      await NH.music.load();
      await afterDataChange();
    } catch (ex) {
      err.textContent = `Não foi possível restaurar: ${ex.message || ex}. Nada foi alterado.`;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Restaurar';
    }
  }

  function initSettings() {
    // cores
    const box = $('#swatches');
    SWATCHES.forEach(([name, hex]) => {
      const b = h('button', { type: 'button', class: 'swatch', 'aria-label': name, title: name, 'aria-pressed': 'false', dataset: { color: hex }, onclick: () => setColorUI(hex, true) }, icon('check'));
      b.style.background = hex;
      box.append(b);
    });
    $('#set-color').addEventListener('input', (e) => setColorUI(e.target.value, true));
    $('#color-reset').addEventListener('click', () => setColorUI(DB.Settings.DEFAULT_COLOR, true));
    $('#set-phrase').addEventListener('input', (e) => { $('#phrase-count').textContent = String(e.target.value.length); });

    $('#form-couple').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = validateCouple();
      if (!v) return;
      DB.Settings.set(v);
      UI.applyTheme(DB.Settings.get().color);
      UI.toast('Configurações salvas.');
      fillSettings();
    });

    // foto principal
    $('#set-photo-pick').addEventListener('click', () => $('#set-photo-input').click());
    $('#set-photo-input').addEventListener('change', async (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) await setMainPhoto(f); });
    $('#set-photo-remove').addEventListener('click', removeMainPhoto);

    // música
    $('#set-music-pick').addEventListener('click', () => $('#set-music-input').click());
    $('#set-music-input').addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!f) return;
      const problem = await NH.music.setFile(f);
      if (problem) UI.toast(problem, 'error'); else UI.toast('Música escolhida. Use o botão de tocar no canto da tela.');
      fillSettings();
    });
    $('#set-music-remove').addEventListener('click', async () => {
      const ok = await UI.confirm({ title: 'Remover a música?', message: 'A música escolhida deixa de ficar guardada no site. Você pode escolher outra depois.', confirmText: 'Remover música', danger: true });
      if (!ok) return;
      await NH.music.remove();
      UI.toast('Música removida.');
      fillSettings();
    });

    // backup
    $('#backup-export').addEventListener('click', doExport);
    $('#backup-import').addEventListener('click', () => $('#backup-input').click());
    $('#backup-input').addEventListener('change', async (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) await chooseBackup(f); });
    $('#import-form').addEventListener('submit', submitImport);
    $('#import-cancel').addEventListener('click', () => $('#dlg-import').close());
    $('#dlg-import').addEventListener('close', () => { pendingImport = null; });

    // armazenamento e exemplos
    $('#storage-persist').addEventListener('click', async () => {
      const ok = await DB.Storage.requestPersistence();
      UI.toast(ok ? 'Pronto: o navegador vai proteger estes dados.' : 'O navegador não concedeu a proteção agora. Continue fazendo backups.', ok ? undefined : 'error');
      refreshStorageInfo();
    });
    $('#demo-load').addEventListener('click', async () => {
      const btn = $('#demo-load');
      btn.disabled = true;
      btn.textContent = 'Carregando…';
      try {
        await NH.demo.load();
        resetMain();
        UI.toast('Exemplos carregados. Eles aparecem identificados como “exemplo”.');
        await afterDataChange();
      } catch (e) {
        UI.toast(`Não foi possível carregar os exemplos: ${DB.friendlyError(e)}`, 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Carregar exemplos';
      }
    });
    $('#demo-remove').addEventListener('click', removeDemo);
    $('#demo-banner-remove').addEventListener('click', removeDemo);
  }

  async function removeDemo() {
    const ok = await UI.confirm({ title: 'Remover os exemplos?', message: 'Somente as fotos, os momentos e os dados marcados como exemplo serão apagados. O que vocês adicionaram fica como está.', confirmText: 'Remover exemplos', danger: true });
    if (!ok) return;
    try {
      await NH.demo.remove();
      resetMain();
      UI.toast('Exemplos removidos.');
      await afterDataChange();
    } catch (e) {
      UI.toast(DB.friendlyError(e), 'error');
    }
  }

  /* ==================================================================
     Atualização geral depois de mudar dados (backup, exemplos, foto...)
     ================================================================== */
  async function updateDemoBanner() {
    let active = false;
    try { active = await NH.demo.isActive(); } catch (e) { active = false; }
    $('#demo-banner').hidden = !active;
  }

  async function afterDataChange() {
    UI.applyTheme(DB.Settings.get().color);
    await updateDemoBanner();
    await renderRoute({ animate: false });
  }

  /* ==================================================================
     Início do site
     ================================================================== */
  async function boot() {
    await DB.init();
    UI.applyTheme(DB.Settings.get().color);
    $('#skip-link').addEventListener('click', () => $('#app').focus());
    UI.closeOnBackdrop($('#dlg-confirm'));
    try {
      await DB.open();
    } catch (e) {
      $('#boot').textContent = `${e.message || 'Não foi possível abrir o armazenamento do navegador.'} O site precisa dele para guardar fotos e textos.`;
      return;
    }
    NH.gallery.init();
    NH.timeline.init();
    initSettings();
    try { await NH.music.init(); } catch (e) { console.error(e); }
    await updateDemoBanner();
    root.addEventListener('hashchange', () => renderRoute({ animate: true }));
    await renderRoute({ animate: false });
    // um relógio só, a cada segundo, mantém todos os contadores em dia
    setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
  }

  NH.app = { refresh: () => renderRoute({ animate: false }), afterDataChange };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(typeof globalThis !== 'undefined' ? globalThis : this);
