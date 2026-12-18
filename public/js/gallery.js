/* ==========================================================================
   gallery.js — o álbum de fotos
   • visão do ano: sempre os 12 meses, com ou sem fotos
   • visão do mês: grade de fotos em molduras
   • adicionar várias fotos de uma vez (com ano, mês, data e legenda de cada uma)
   • editar, excluir (com confirmação) e ver em tamanho grande, navegando entre as fotos
   Rotas:  #/album  ·  #/album/2025  ·  #/album/2025/3
   ========================================================================== */
(function (root) {
  'use strict';
  const NH = (root.NH = root.NH || {});
  const U = NH.utils;
  const DB = NH.db;
  const UI = NH.ui;
  const { h, icon } = U;
  const $ = UI.$;

  const MAX_BATCH = 150;      // fotos por envio
  const MAX_CAPTION = 200;
  const scope = U.urlScope(); // miniaturas da tela atual do álbum

  /* ==================================================================
     Anos disponíveis
     ================================================================== */
  /** Menor e maior ano do álbum. Novos anos aparecem sozinhos quando o calendário vira. */
  async function yearBounds(extra) {
    const counts = await DB.Photos.yearCounts();
    const s = DB.Settings.get();
    const now = U.todayParts();
    const years = [now.y, ...counts.keys(), ...(extra || [])];
    [s.startDate, s.metDate].forEach((d) => { const p = U.parseISO(d); if (p) years.push(p.y); });
    const min = Math.max(U.MIN_YEAR, Math.min(...years));
    const max = Math.min(U.MAX_YEAR, Math.max(...years));
    return { min, max, counts };
  }
  /** Menor ano oferecido nas listas de escolha (nunca menos que 15 anos atrás, para fotos antigas). */
  const pickerMinYear = (bounds) => Math.min(bounds.min, U.todayParts().y - 15);

  /* ==================================================================
     Campos de ano, mês e data (usados ao adicionar e ao editar)
     ================================================================== */
  function buildDateFields(opts) {
    const now = U.todayParts();
    const id = U.uid();
    const ySel = h('select', { id: `y-${id}` });
    const mSel = h('select', { id: `m-${id}` });
    const dInp = h('input', { type: 'date', id: `d-${id}`, min: '1900-01-01', max: U.toISO(now), placeholder: 'AAAA-MM-DD' });
    const err = h('p', { class: 'field-error', role: 'alert' });

    const ensureYear = (y) => {
      if ([...ySel.options].some((o) => +o.value === y)) return;
      const opt = h('option', { value: y, text: y });
      const before = [...ySel.options].find((o) => +o.value < y);
      ySel.insertBefore(opt, before || null);
    };
    for (let y = now.y; y >= opts.yearMin; y--) ySel.append(h('option', { value: y, text: y }));
    U.MONTHS.forEach((name, i) => mSel.append(h('option', { value: i + 1, text: name })));

    const setYM = (y, m) => { ensureYear(y); ySel.value = String(y); mSel.value = String(m); };
    setYM(opts.year, opts.month);
    dInp.value = opts.date || '';

    const clearError = () => { err.textContent = ''; [ySel, mSel, dInp].forEach((e) => e.removeAttribute('aria-invalid')); };
    // Ao escolher uma data, o ano e o mês acompanham.
    dInp.addEventListener('change', () => {
      const p = U.parseISO(dInp.value);
      if (p && p.y >= U.MIN_YEAR && p.y <= now.y) setYM(p.y, p.m);
      clearError();
    });
    ySel.addEventListener('change', clearError);
    mSel.addEventListener('change', clearError);

    const field = (label, control, extraClass) => h('div', { class: `field compact ${extraClass || ''}` }, h('label', { for: control.id, text: label }), control);
    const el = h('div', { class: 'date-fields' },
      field('Ano', ySel), field('Mês', mSel), field('Data da foto (opcional)', dInp, 'date'), err);

    /** Confere os três campos. Devolve {year, month, date} ou {error}. */
    function validate() {
      clearError();
      const fail = (msg, ...bad) => { err.textContent = msg; bad.forEach((e) => e.setAttribute('aria-invalid', 'true')); return { error: msg }; };
      const year = +ySel.value;
      const month = +mSel.value;
      if (!(year >= U.MIN_YEAR && year <= now.y) || !(month >= 1 && month <= 12)) return fail('Escolha um ano e um mês válidos.', ySel, mSel);
      if (year === now.y && month > now.m) return fail('Esse mês ainda não chegou. Escolha um mês que já passou.', mSel);
      const d = U.checkDate(dInp.value);
      if (d.error) return fail(d.error, dInp);
      if (d.value && (d.parts.y !== year || d.parts.m !== month)) {
        return fail(`A data da foto (${U.formatBR(d.parts)}) não é de ${U.monthTitle(year, month)}. Corrija a data ou o mês.`, dInp, mSel);
      }
      return { year, month, date: d.value || null };
    }
    /** Muda ano/mês (ex.: "aplicar a todas") e limpa a data se ela deixou de combinar. */
    function applyMonth(y, m) {
      const p = U.parseISO(dInp.value);
      const cleared = !!(p && (p.y !== y || p.m !== m));
      if (cleared) dInp.value = '';
      setYM(y, m);
      clearError();
      return cleared;
    }
    return { el, validate, applyMonth, setYM };
  }

  /* ==================================================================
     Visão do álbum (anos e meses)
     ================================================================== */
  function monthCard(year, m, info, now) {
    const future = year > now.y || (year === now.y && m > now.m);
    const countText = info.count ? U.plural(info.count, 'foto', 'fotos') : (future ? 'Ainda vai chegar' : 'Sem fotos ainda');
    const cover = info.cover
      ? [h('img', { src: scope.url(info.cover), alt: '', loading: 'lazy', draggable: 'false' }),
        h('span', { class: 'month-count' }, icon('camera'), String(info.count))]
      : icon('heart');
    return h('li', null,
      h('a', {
        class: `month-card ${info.count ? 'has-photos' : 'is-empty'}${future ? ' is-future' : ''}`,
        href: `#/album/${year}/${m}`,
        'aria-label': `${U.monthTitle(year, m)}: ${countText}`,
      },
      h('div', { class: 'month-cover' }, cover),
      h('div', { class: 'month-meta' }, h('b', { text: U.MONTHS[m - 1] }), h('span', { text: countText }))));
  }

  async function renderYear(container, year, ctx) {
    const now = U.todayParts();
    const bounds = await yearBounds(year ? [year] : []);
    const selected = year || now.y;
    const summary = await DB.Photos.monthSummary(selected);
    if (ctx.isStale()) return;

    const total = [...bounds.counts.values()].reduce((a, b) => a + b, 0);
    const defMonth = selected === now.y ? now.m : 1;
    const addDefaults = { year: Math.min(selected, now.y), month: selected > now.y ? now.m : defMonth };

    const tabs = h('nav', { class: 'year-tabs', 'aria-label': 'Anos do álbum' });
    for (let y = bounds.min; y <= Math.max(bounds.max, selected); y++) {
      const n = bounds.counts.get(y) || 0;
      tabs.append(h('a', { href: `#/album/${y}`, 'aria-current': y === selected ? 'page' : null },
        String(y), n ? h('small', { text: String(n) }) : null));
    }
    const grid = h('ul', { class: 'month-grid', 'aria-label': `Meses de ${selected}` },
      summary.map((info) => monthCard(selected, info.month, info, now)));

    container.replaceChildren(
      h('header', { class: 'page-head split' },
        h('div', null,
          h('h1', { tabindex: '-1', text: 'Nosso Álbum de Fotos' }),
          h('p', { text: total
            ? `${U.plural(total, 'foto guardada', 'fotos guardadas')}. Escolha um mês para reviver aqueles dias.`
            : 'Cada mês tem o seu cantinho. Escolha um para começar a guardar lembranças.' })),
        h('button', { type: 'button', class: 'btn btn-primary', onclick: () => openUpload(addDefaults) },
          icon('plus'), 'Adicionar fotos')),
      tabs, grid);

    // centraliza o ano escolhido na faixa de anos (depois de a tela aparecer)
    requestAnimationFrame(() => {
      const current = tabs.querySelector('[aria-current]');
      if (current && tabs.clientWidth) tabs.scrollLeft = current.offsetLeft - (tabs.clientWidth - current.offsetWidth) / 2;
    });
  }

  /* ==================================================================
     Visão do mês
     ================================================================== */
  const toViewerItem = (p) => ({
    id: p.id,
    thumb: p.thumb,
    load: () => DB.Photos.getFull(p.id),
    caption: p.caption || '',
    alt: p.caption || `Foto de ${U.MONTHS_LOWER[p.month - 1]} de ${p.year}`,
    dateText: p.takenAt ? U.formatLong(U.parseISO(p.takenAt)) : U.monthTitle(p.year, p.month),
    photo: p,
  });

  async function deletePhoto(p) {
    const ok = await UI.confirm({
      title: 'Excluir esta foto?',
      message: `${p.caption ? `“${p.caption}” será removida` : 'A foto será removida'} do álbum para sempre. Se quiser garantir uma cópia, faça um backup antes.`,
      confirmText: 'Excluir foto',
      danger: true,
    });
    if (!ok) return false;
    try { await DB.Photos.remove(p.id); } catch (e) { UI.toast(DB.friendlyError(e), 'error'); return false; }
    UI.toast('Foto excluída.');
    return true;
  }

  function printCard(p, index, list, refresh) {
    const label = p.caption || `foto ${index + 1}`;
    return h('li', null,
      h('figure', { class: 'print' },
        h('button', { type: 'button', class: 'print-open', 'aria-label': `Ver em tamanho grande: ${label}`, onclick: () => openLightbox({ items: list.map(toViewerItem), index, onEdit: (it) => openEdit(it.photo, refresh), onDelete: async (it) => { const d = await deletePhoto(it.photo); if (d) refresh(); return d; } }) },
          h('img', { src: scope.url(p.thumb), alt: p.caption || `Foto de ${U.MONTHS_LOWER[p.month - 1]} de ${p.year}`, loading: 'lazy', draggable: 'false' })),
        h('figcaption', null,
          p.caption ? h('span', { class: 'print-caption', text: p.caption }) : null,
          p.takenAt ? h('span', { class: 'print-date', text: U.formatBR(U.parseISO(p.takenAt)) }) : null),
        p.demo ? h('span', { class: 'tag-demo', text: 'exemplo' }) : null,
        h('div', { class: 'print-actions' },
          h('button', { type: 'button', class: 'icon-btn', 'aria-label': `Editar: ${label}`, onclick: () => openEdit(p, refresh) }, icon('edit')),
          h('button', { type: 'button', class: 'icon-btn danger', 'aria-label': `Excluir: ${label}`, onclick: async () => { if (await deletePhoto(p)) refresh(); } }, icon('trash')))));
  }

  async function renderMonth(container, year, month, ctx) {
    const now = U.todayParts();
    const photos = await DB.Photos.byMonth(year, month);
    if (ctx.isStale()) return;
    const future = year > now.y || (year === now.y && month > now.m);
    const refresh = () => NH.app.refresh();

    const prev = U.addMonths({ y: year, m: month, d: 1 }, -1);
    const next = U.addMonths({ y: year, m: month, d: 1 }, 1);
    const nav = h('div', { class: 'month-nav' },
      prev.y >= U.MIN_YEAR ? h('a', { class: 'icon-btn', href: `#/album/${prev.y}/${prev.m}`, 'aria-label': `Mês anterior: ${U.monthTitle(prev.y, prev.m)}` }, icon('left')) : null,
      next.y <= U.MAX_YEAR ? h('a', { class: 'icon-btn', href: `#/album/${next.y}/${next.m}`, 'aria-label': `Próximo mês: ${U.monthTitle(next.y, next.m)}` }, icon('right')) : null);

    let body;
    if (photos.length) {
      body = h('ul', { class: 'prints', 'aria-label': `Fotos de ${U.monthTitle(year, month)}` }, photos.map((p, i) => printCard(p, i, photos, refresh)));
    } else if (future) {
      body = h('div', { class: 'empty' }, icon('heart'),
        h('p', { text: 'Este mês ainda vai chegar. Quanta lembrança bonita ainda vem por aí! ❤️' }));
    } else {
      body = h('div', { class: 'empty' }, icon('heart'),
        h('p', { text: 'Ainda não temos lembranças registradas por aqui. Que tal adicionar uma? ❤️' }),
        h('button', { type: 'button', class: 'btn btn-primary', onclick: () => openUpload({ year, month }) }, icon('plus'), 'Adicionar fotos'));
    }

    container.replaceChildren(
      h('a', { class: 'crumbs', href: `#/album/${year}` }, icon('left'), `Álbum de ${year}`),
      h('div', { class: 'month-head' },
        h('h1', { tabindex: '-1', text: `${U.monthTitle(year, month)} ❤️` }),
        nav,
        !future && photos.length ? h('button', { type: 'button', class: 'btn btn-primary', onclick: () => openUpload({ year, month }) }, icon('plus'), 'Adicionar fotos') : null),
      h('p', { class: 'month-sub', text: photos.length ? U.plural(photos.length, 'lembrança', 'lembranças') : '' }),
      body);
  }

  async function render(container, route, ctx) {
    scope.release();
    if (route.month) await renderMonth(container, route.year, route.month, ctx);
    else await renderYear(container, route.year, ctx);
  }

  /* ==================================================================
     Editar uma foto
     ================================================================== */
  let editing = null;
  const editScope = U.urlScope();

  async function openEdit(photo, onSaved) {
    const dlg = $('#dlg-photo');
    const bounds = await yearBounds([photo.year]);
    const caption = h('input', { type: 'text', id: 'photo-caption', maxlength: MAX_CAPTION, autocomplete: 'off', placeholder: 'Conte um pouquinho sobre esse momento' });
    caption.value = photo.caption || '';
    const fields = buildDateFields({ year: photo.year, month: photo.month, date: photo.takenAt || '', yearMin: pickerMinYear(bounds) });
    $('#photo-fields').replaceChildren(
      h('div', { class: 'field span-all' }, h('label', { for: 'photo-caption', text: 'Legenda' }), caption),
      fields.el);
    $('#photo-error').textContent = '';
    editScope.release();
    $('#photo-edit-thumb').src = editScope.url(photo.thumb);
    editing = { photo, caption, fields, onSaved };
    dlg.showModal();
    caption.focus();
  }

  async function submitEdit(e) {
    e.preventDefault();
    if (!editing) return;
    const { photo, caption, fields, onSaved } = editing;
    const v = fields.validate();
    if (v.error) return;
    const btn = e.submitter;
    if (btn) btn.disabled = true;
    try {
      await DB.Photos.update(photo.id, { caption: caption.value.trim().slice(0, MAX_CAPTION), year: v.year, month: v.month, takenAt: v.date });
      $('#dlg-photo').close();
      UI.toast('Lembrança atualizada.');
      if (onSaved) onSaved();
    } catch (err) {
      $('#photo-error').textContent = DB.friendlyError(err);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  /* ==================================================================
     Adicionar fotos
     ================================================================== */
  const up = { items: [], defaults: null, yearMin: 0, busy: false, scope: U.urlScope() };

  function updateUploadState() {
    const n = up.items.length;
    $('#upload-save').disabled = up.busy || !n;
    $('#upload-save').textContent = n ? `Salvar ${U.plural(n, 'foto', 'fotos')}` : 'Salvar fotos';
    $('#upload-bulk').hidden = n < 2;
    $('#upload-pick').disabled = up.busy;
    $('#upload-cancel').disabled = up.busy;
  }
  const setUploadStatus = (t) => { $('#upload-status').textContent = t; };

  function showRejected(list) {
    const ul = $('#upload-errors');
    ul.replaceChildren(...list.map((t) => h('li', { text: t })));
    ul.hidden = !list.length;
  }

  async function openUpload(defaults) {
    const dlg = $('#dlg-upload');
    const now = U.todayParts();
    const y = Math.min(defaults && defaults.year ? defaults.year : now.y, now.y);
    let m = defaults && defaults.month ? defaults.month : now.m;
    if (y === now.y && m > now.m) m = now.m;
    up.defaults = { year: y, month: m };
    up.items = [];
    up.busy = false;
    up.scope.release();
    const bounds = await yearBounds([y]);
    up.yearMin = pickerMinYear(bounds);

    const bYear = $('#bulk-year');
    const bMonth = $('#bulk-month');
    bYear.replaceChildren(); bMonth.replaceChildren();
    for (let yy = now.y; yy >= up.yearMin; yy--) bYear.append(h('option', { value: yy, text: yy }));
    U.MONTHS.forEach((n, i) => bMonth.append(h('option', { value: i + 1, text: n })));
    bYear.value = String(y); bMonth.value = String(m);

    $('#upload-list').replaceChildren();
    $('#upload-error').textContent = '';
    showRejected([]);
    setUploadStatus('');
    updateUploadState();
    dlg.showModal();
    $('#upload-pick').focus();
  }

  function buildUploadRow(item) {
    const caption = h('input', { type: 'text', maxlength: MAX_CAPTION, autocomplete: 'off', placeholder: 'Legenda (opcional)', 'aria-label': `Legenda da foto ${item.name}` });
    const fields = buildDateFields({ year: item.year, month: item.month, date: item.date, yearMin: up.yearMin });
    item.caption = caption;
    item.fields = fields;
    item.el = h('li', { class: 'up-row' },
      h('div', { class: 'up-side' },
        h('img', { class: 'up-thumb', src: up.scope.url(item.thumb), alt: '' }),
        h('button', { type: 'button', class: 'link-btn', onclick: () => removeUploadItem(item), 'aria-label': `Remover ${item.name} da lista`, text: 'Remover' })),
      h('div', { class: 'up-fields' },
        h('p', { class: 'up-file', text: item.name }),
        h('div', { class: 'field span-all' }, caption),
        fields.el));
    return item.el;
  }

  function removeUploadItem(item) {
    up.items = up.items.filter((x) => x !== item);
    item.el.remove();
    updateUploadState();
  }

  async function addFiles(fileList) {
    if (up.busy) return;
    let files = Array.from(fileList || []);
    if (!files.length) return;
    const rejected = [];
    const room = MAX_BATCH - up.items.length;
    if (files.length > room) {
      rejected.push(`Foram aceitas só ${Math.max(room, 0)} fotos nesta vez (o limite é ${MAX_BATCH} por envio). Salve estas e adicione o restante depois.`);
      files = files.slice(0, Math.max(room, 0));
    }
    const now = U.todayParts();
    up.busy = true;
    updateUploadState();
    $('#upload-error').textContent = '';
    let n = 0;
    for (const file of files) {
      n++;
      setUploadStatus(`Preparando as fotos… ${n} de ${files.length}`);
      const problem = U.validateImageFile(file);
      if (problem) { rejected.push(`${file.name}: ${problem}`); continue; }
      try {
        const [proc, exifDate] = await Promise.all([NH.images.process(file), NH.exif.readExifDate(file)]);
        let { year, month } = up.defaults;
        let date = '';
        const p = exifDate ? U.parseISO(exifDate) : null;
        if (p && U.compare(p, now) <= 0) { year = p.y; month = p.m; date = exifDate; }
        const item = { name: file.name, full: proc.full, thumb: proc.thumb, width: proc.width, height: proc.height, year, month, date };
        up.items.push(item);
        $('#upload-list').append(buildUploadRow(item));
      } catch (e) {
        rejected.push(`${file.name}: ${e.message || NH.images.CANT_OPEN}`);
      }
    }
    up.busy = false;
    showRejected(rejected);
    const withDate = up.items.filter((i) => i.date).length;
    setUploadStatus(up.items.length
      ? `${U.plural(up.items.length, 'foto pronta', 'fotos prontas')} para salvar.${withDate ? ` Em ${withDate} delas usamos a data em que foram tiradas; confira se está certo.` : ''}`
      : '');
    updateUploadState();
  }

  function applyBulk() {
    const y = +$('#bulk-year').value;
    const m = +$('#bulk-month').value;
    const now = U.todayParts();
    if (y === now.y && m > now.m) { $('#upload-error').textContent = 'Esse mês ainda não chegou. Escolha um mês que já passou.'; return; }
    $('#upload-error').textContent = '';
    let cleared = 0;
    up.items.forEach((it) => { if (it.fields.applyMonth(y, m)) cleared++; });
    setUploadStatus(cleared
      ? `Todas as fotos agora estão em ${U.monthTitle(y, m)}. Em ${cleared} delas a data da foto foi limpa, porque era de outro mês.`
      : `Todas as fotos agora estão em ${U.monthTitle(y, m)}.`);
  }

  async function saveUpload() {
    if (up.busy || !up.items.length) return;
    const err = $('#upload-error');
    err.textContent = '';
    let firstBad = null;
    for (const it of up.items) {
      const v = it.fields.validate();
      if (v.error) { it.el.classList.add('has-error'); firstBad = firstBad || it.el; } else { it.el.classList.remove('has-error'); it.value = v; }
    }
    if (firstBad) {
      err.textContent = 'Corrija os itens destacados em vermelho antes de salvar.';
      firstBad.scrollIntoView({ block: 'center' });
      return;
    }
    up.busy = true;
    updateUploadState();
    $('#upload-save').textContent = 'Salvando…';
    const base = Date.now();
    const records = up.items.map((it, i) => ({
      full: it.full,
      meta: {
        id: U.uid(), year: it.value.year, month: it.value.month, takenAt: it.value.date,
        caption: it.caption.value.trim().slice(0, MAX_CAPTION), name: it.name.slice(0, 200),
        width: it.width, height: it.height, size: it.full.size, addedAt: base + i, demo: false, thumb: it.thumb,
      },
    }));
    try {
      await DB.Photos.addMany(records);
    } catch (e) {
      up.busy = false;
      updateUploadState();
      err.textContent = DB.friendlyError(e);
      return;
    }
    DB.Storage.requestPersistence();
    const sameMonth = records.every((r) => r.meta.year === records[0].meta.year && r.meta.month === records[0].meta.month);
    const first = records[0].meta;
    up.busy = false;
    $('#dlg-upload').close('saved');
    UI.toast(`${U.plural(records.length, 'foto adicionada', 'fotos adicionadas')} ao álbum.`);
    const target = sameMonth ? `#/album/${first.year}/${first.month}` : `#/album/${first.year}`;
    if (root.location.hash === target) NH.app.refresh(); else root.location.hash = target;
  }

  /* ==================================================================
     Visualizador em tamanho grande
     ================================================================== */
  const lb = { items: [], index: 0, seq: 0, onEdit: null, onDelete: null, scope: U.urlScope() };

  async function showViewer(i) {
    lb.index = i;
    const it = lb.items[i];
    const seq = ++lb.seq;
    const many = lb.items.length > 1;
    $('#lb-count').textContent = many ? `${i + 1} de ${lb.items.length}` : '';
    $('#lb-prev').hidden = !many;
    $('#lb-next').hidden = !many;
    $('#lb-edit').hidden = !lb.onEdit;
    $('#lb-delete').hidden = !lb.onDelete;
    $('#lb-caption').textContent = it.caption || '';
    $('#lb-date').textContent = it.dateText || '';
    const img = $('#lb-img');
    img.alt = it.alt || it.caption || 'Foto';
    lb.scope.release();
    img.src = it.thumb ? lb.scope.url(it.thumb) : '';
    try {
      const full = await it.load();
      if (seq !== lb.seq) return; // a pessoa já passou para outra foto
      if (full) img.src = lb.scope.url(full);
    } catch (e) {
      if (seq === lb.seq) UI.toast('Não foi possível abrir esta foto.', 'error');
    }
  }

  /**
   * items: [{ thumb?, load(): Promise<Blob>, caption, alt, dateText }]
   * onEdit(item) e onDelete(item) são opcionais; sem eles os botões somem.
   */
  function openLightbox(opts) {
    lb.items = opts.items.slice();
    lb.onEdit = opts.onEdit || null;
    lb.onDelete = opts.onDelete || null;
    const dlg = $('#lightbox');
    if (!lb.items.length) return;
    dlg.showModal();
    showViewer(Math.min(Math.max(opts.index || 0, 0), lb.items.length - 1));
    $('#lb-close').focus();
  }

  function stepViewer(delta) {
    if (lb.items.length < 2) return;
    showViewer((lb.index + delta + lb.items.length) % lb.items.length);
  }

  function initViewer() {
    const dlg = $('#lightbox');
    $('#lb-close').addEventListener('click', () => dlg.close());
    $('#lb-prev').addEventListener('click', () => stepViewer(-1));
    $('#lb-next').addEventListener('click', () => stepViewer(1));
    dlg.addEventListener('close', () => { lb.seq++; lb.scope.release(); $('#lb-img').removeAttribute('src'); });
    dlg.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') { e.preventDefault(); stepViewer(-1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); stepViewer(1); }
    });
    // clicar no fundo escuro (fora da foto e dos botões) fecha
    $('#lb-body').addEventListener('click', (e) => { if (e.target === e.currentTarget) dlg.close(); });
    $('#lb-edit').addEventListener('click', () => {
      const it = lb.items[lb.index];
      const handler = lb.onEdit;
      dlg.close();
      if (handler && it) handler(it);
    });
    $('#lb-delete').addEventListener('click', async () => {
      const it = lb.items[lb.index];
      if (!lb.onDelete || !it) return;
      const deleted = await lb.onDelete(it);
      if (!deleted) return;
      lb.items.splice(lb.index, 1);
      if (!lb.items.length) dlg.close();
      else showViewer(Math.min(lb.index, lb.items.length - 1));
    });
    // deslizar o dedo para o lado troca de foto
    const fig = $('#lb-figure');
    let start = null;
    fig.addEventListener('pointerdown', (e) => { start = { x: e.clientX, y: e.clientY }; });
    fig.addEventListener('pointerup', (e) => {
      if (!start) return;
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      start = null;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) stepViewer(dx > 0 ? -1 : 1);
    });
    fig.addEventListener('pointercancel', () => { start = null; });
    $('#lb-img').setAttribute('draggable', 'false');
  }

  /* ==================================================================
     Lembrança do dia (página inicial)
     ================================================================== */
  async function memoryOfTheDay() {
    const seed = U.dayNumber(U.todayParts());
    return DB.Photos.pickForDay(seed);
  }

  /* ==================================================================
     Ligações dos botões fixos do HTML (feito uma única vez)
     ================================================================== */
  function init() {
    initViewer();

    // adicionar fotos
    const dlg = $('#dlg-upload');
    const input = $('#upload-input');
    $('#upload-pick').addEventListener('click', () => input.click());
    input.addEventListener('change', async () => { const files = Array.from(input.files || []); input.value = ''; await addFiles(files); });
    $('#upload-close').addEventListener('click', () => { if (!up.busy) dlg.close(); });
    $('#upload-cancel').addEventListener('click', () => dlg.close());
    $('#upload-save').addEventListener('click', saveUpload);
    $('#bulk-apply').addEventListener('click', applyBulk);
    dlg.addEventListener('cancel', (e) => { if (up.busy) e.preventDefault(); });
    dlg.addEventListener('close', () => { up.items = []; up.scope.release(); $('#upload-list').replaceChildren(); });
    const drop = $('#upload-drop');
    ['dragenter', 'dragover'].forEach((ev) => dlg.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('is-over'); }));
    ['dragleave', 'drop'].forEach((ev) => dlg.addEventListener(ev, (e) => { e.preventDefault(); if (ev === 'drop' || e.target === dlg) drop.classList.remove('is-over'); }));
    dlg.addEventListener('drop', (e) => { if (e.dataTransfer && e.dataTransfer.files) addFiles(e.dataTransfer.files); });

    // editar foto
    $('#photo-form').addEventListener('submit', submitEdit);
    $('#photo-cancel').addEventListener('click', () => $('#dlg-photo').close());
    $('#dlg-photo').addEventListener('close', () => { editing = null; editScope.release(); });
  }

  NH.gallery = { init, render, openUpload, openLightbox, memoryOfTheDay, yearBounds };
})(typeof globalThis !== 'undefined' ? globalThis : this);
