/* ==========================================================================
   timeline.js — "Nossa Linha do Tempo"
   Momentos especiais em ordem cronológica, cada um com título, data,
   descrição e foto opcional. Dá para adicionar, editar e excluir.
   ========================================================================== */
(function (root) {
  'use strict';
  const NH = (root.NH = root.NH || {});
  const U = NH.utils;
  const DB = NH.db;
  const UI = NH.ui;
  const { h, icon } = U;
  const $ = UI.$;

  const scope = U.urlScope();      // miniaturas da linha do tempo na tela
  const formScope = U.urlScope();  // pré-visualização da foto dentro do formulário
  const SUGGESTIONS = ['Nos conhecemos', 'Primeiro encontro', 'Primeiro beijo', 'Começamos a namorar', 'Primeira viagem juntos', 'Aniversário de namoro', 'Data especial'];

  /* ---------- Tela ---------- */
  function momentItem(t, side, refresh) {
    const parts = U.parseISO(t.date);
    const longText = (t.description || '').length > 180 || (t.description || '').split('\n').length > 3;
    const desc = t.description ? h('p', { class: `moment-desc${longText ? ' clamped' : ''}`, text: t.description }) : null;
    const more = longText
      ? h('button', { type: 'button', class: 'btn-text', 'aria-expanded': 'false', onclick: (e) => {
        const open = desc.classList.toggle('clamped') === false;
        e.currentTarget.setAttribute('aria-expanded', String(open));
        e.currentTarget.textContent = open ? 'Ler menos' : 'Ler mais';
      }, text: 'Ler mais' })
      : null;

    const photo = t.thumb
      ? h('button', { type: 'button', class: 'moment-photo-btn', 'aria-label': `Ver a foto de “${t.title}” em tamanho grande`, onclick: () => NH.gallery.openLightbox({
        items: [{ thumb: t.thumb, load: async () => (await DB.Timeline.getPhoto(t.id)) || t.photo || t.thumb, caption: t.title, alt: t.title, dateText: U.formatLong(parts) }],
      }) }, h('img', { src: scope.url(t.thumb), alt: '', loading: 'lazy', draggable: 'false' }))
      : null;

    return h('li', { class: 'moment', dataset: { side } },
      h('span', { class: 'node', 'aria-hidden': 'true' }, icon('heart', 'fill')),
      h('article', { class: 'moment-card' },
        h('p', { class: 'moment-date', text: U.formatLong(parts) }),
        h('h3', { text: t.title }),
        photo,
        desc,
        h('div', { class: 'moment-actions' },
          more,
          t.demo ? h('span', { class: 'tag-demo', text: 'exemplo' }) : null,
          h('button', { type: 'button', class: 'btn-text push', onclick: async () => { try { openForm((await DB.Timeline.get(t.id)) || t, refresh); } catch (e) { UI.toast(DB.friendlyError(e), 'error'); } }, 'aria-label': `Editar o momento “${t.title}”` }, icon('edit'), 'Editar'),
          h('button', { type: 'button', class: 'btn-text danger', onclick: () => removeMoment(t, refresh), 'aria-label': `Excluir o momento “${t.title}”` }, icon('trash'), 'Excluir'))));
  }

  async function render(container, ctx) {
    scope.release();
    const items = await DB.Timeline.all();
    if (ctx.isStale()) return;
    const refresh = () => NH.app.refresh();

    const head = h('header', { class: 'page-head split' },
      h('div', null,
        h('h1', { tabindex: '-1', text: 'Nossa Linha do Tempo' }),
        h('p', { text: 'Os momentos que construíram a nossa história, do primeiro olhar até hoje.' })),
      h('button', { type: 'button', class: 'btn btn-primary', onclick: () => openForm(null, refresh) }, icon('plus'), 'Adicionar momento'));

    if (!items.length) {
      container.replaceChildren(head,
        h('div', { class: 'empty' }, icon('heart'),
          h('p', { text: 'A nossa linha do tempo está esperando o primeiro capítulo. Que tal começar pelo dia em que nos conhecemos? ❤️' }),
          h('button', { type: 'button', class: 'btn btn-primary', onclick: () => openForm(null, refresh) }, icon('plus'), 'Adicionar o primeiro momento')));
      return;
    }

    const list = h('ol', { class: 'tl', 'aria-label': 'Momentos em ordem cronológica' });
    let lastYear = null;
    let n = 0;
    items.forEach((t) => {
      const y = U.parseISO(t.date).y;
      if (y !== lastYear) {
        list.append(h('li', { class: 'tl-year', 'aria-hidden': 'true' }, h('span', { text: String(y) })));
        lastYear = y;
      }
      list.append(momentItem(t, n % 2 === 0 ? 'left' : 'right', refresh));
      n++;
    });
    container.replaceChildren(head, list);
  }

  async function removeMoment(t, refresh) {
    const ok = await UI.confirm({
      title: 'Excluir este momento?',
      message: `“${t.title}” será removido da linha do tempo para sempre. Se quiser garantir uma cópia, faça um backup antes.`,
      confirmText: 'Excluir momento',
      danger: true,
    });
    if (!ok) return;
    try { await DB.Timeline.remove(t.id); } catch (e) { UI.toast(DB.friendlyError(e), 'error'); return; }
    UI.toast('Momento excluído.');
    refresh();
  }

  /* ---------- Formulário (novo ou editar) ---------- */
  const form = { rec: null, photo: null, onSaved: null, busy: false };

  function renderPhotoPreview() {
    const img = $('#moment-photo-preview');
    formScope.release();
    if (form.photo) {
      img.src = formScope.url(form.photo.thumb);
      img.hidden = false;
    } else {
      img.removeAttribute('src');
      img.hidden = true;
    }
    $('#moment-photo-remove').hidden = !form.photo;
    $('#moment-photo-pick').lastChild.textContent = form.photo ? 'Trocar foto' : 'Escolher foto';
  }

  function openForm(rec, onSaved) {
    const dlg = $('#dlg-moment');
    form.rec = rec;
    form.onSaved = onSaved;
    form.busy = false;
    form.photo = rec && rec.photo ? { full: rec.photo, thumb: rec.thumb } : null;
    $('#moment-title').textContent = rec ? 'Editar momento' : 'Novo momento';
    $('#moment-name').value = rec ? rec.title : '';
    $('#moment-date').value = rec ? rec.date : '';
    $('#moment-desc').value = rec ? (rec.description || '') : '';
    $('#moment-error').textContent = '';
    ['#moment-name', '#moment-date'].forEach((s) => $(s).removeAttribute('aria-invalid'));
    $('#moment-suggestions').hidden = !!rec;
    renderPhotoPreview();
    dlg.showModal();
    $('#moment-name').focus();
  }

  async function chooseMomentPhoto(file) {
    const problem = U.validateImageFile(file);
    if (problem) { $('#moment-error').textContent = `${file.name}: ${problem}`; return; }
    $('#moment-error').textContent = '';
    try {
      const out = await NH.images.process(file, { maxSide: 1600 });
      form.photo = { full: out.full, thumb: out.thumb };
      renderPhotoPreview();
    } catch (e) {
      $('#moment-error').textContent = e.message || NH.images.CANT_OPEN;
    }
  }

  async function submit(e) {
    e.preventDefault();
    if (form.busy) return;
    const err = $('#moment-error');
    const nameEl = $('#moment-name');
    const dateEl = $('#moment-date');
    [nameEl, dateEl].forEach((x) => x.removeAttribute('aria-invalid'));
    err.textContent = '';

    const title = nameEl.value.trim();
    if (!title) { err.textContent = 'Dê um título ao momento.'; nameEl.setAttribute('aria-invalid', 'true'); nameEl.focus(); return; }
    const d = U.checkDate(dateEl.value, { required: true, allowFuture: true });
    if (d.error) { err.textContent = d.error; dateEl.setAttribute('aria-invalid', 'true'); dateEl.focus(); return; }

    const rec = {
      id: form.rec ? form.rec.id : U.uid(),
      title: title.slice(0, 80),
      date: d.value,
      description: $('#moment-desc').value.trim().slice(0, 1000),
      createdAt: form.rec ? form.rec.createdAt : Date.now(),
      demo: form.rec ? !!form.rec.demo : false,
    };
    if (form.photo) { rec.photo = form.photo.full; rec.thumb = form.photo.thumb; }

    form.busy = true;
    $('#moment-save').disabled = true;
    try {
      await DB.Timeline.put(rec);
    } catch (ex) {
      err.textContent = DB.friendlyError(ex);
      form.busy = false;
      $('#moment-save').disabled = false;
      return;
    }
    form.busy = false;
    $('#moment-save').disabled = false;
    $('#dlg-moment').close();
    UI.toast(form.rec ? 'Momento atualizado.' : 'Momento adicionado à nossa linha do tempo.');
    if (form.onSaved) form.onSaved();
  }

  function init() {
    const sugg = $('#moment-suggestions');
    SUGGESTIONS.forEach((text) => sugg.append(h('button', { type: 'button', class: 'chip', text, onclick: () => {
      $('#moment-name').value = text;
      const s = DB.Settings.get();
      const date = $('#moment-date');
      if (!date.value) {
        if (text === 'Nos conhecemos' && s.metDate) date.value = s.metDate;
        if (text === 'Começamos a namorar' && s.startDate) date.value = s.startDate;
      }
      $('#moment-name').focus();
    } })));

    $('#moment-form').addEventListener('submit', submit);
    $('#moment-cancel').addEventListener('click', () => $('#dlg-moment').close());
    $('#moment-photo-pick').addEventListener('click', () => $('#moment-photo-input').click());
    $('#moment-photo-input').addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = '';
      if (f) await chooseMomentPhoto(f);
    });
    $('#moment-photo-remove').addEventListener('click', () => { form.photo = null; renderPhotoPreview(); });
    $('#dlg-moment').addEventListener('close', () => { formScope.release(); form.photo = null; form.rec = null; });
  }

  NH.timeline = { init, render };
})(typeof globalThis !== 'undefined' ? globalThis : this);
