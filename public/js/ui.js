/* ==========================================================================
   ui.js — peças de interface compartilhadas
   • avisos rápidos (toast)
   • caixa de confirmação (usada antes de excluir qualquer coisa)
   • diálogos que fecham ao clicar fora
   • tema: aplica a cor principal escolhida, cuidando do contraste do texto
   ========================================================================== */
(function (root) {
  'use strict';
  const NH = (root.NH = root.NH || {});
  const { h, icon } = NH.utils;
  const $ = (sel, el) => (el || document).querySelector(sel);

  /* ---------- Avisos ---------- */
  function toast(message, kind) {
    const box = $('#toasts');
    if (!box) return;
    const isError = kind === 'error';
    // o mesmo aviso repetido em seguida não empilha
    if (box.lastElementChild && box.lastElementChild.textContent === message && !box.lastElementChild.classList.contains('leaving')) return;
    const el = h('div', { class: `toast${isError ? ' toast-error' : ''}`, role: isError ? 'alert' : 'status' },
      icon(isError ? 'alert' : 'heart', isError ? '' : 'fill'),
      h('span', { text: message }));
    box.append(el);
    while (box.children.length > 3) box.firstElementChild.remove();
    setTimeout(() => {
      el.classList.add('leaving');
      setTimeout(() => el.remove(), 260);
    }, isError ? 7000 : 3800);
  }

  /* ---------- Confirmação ---------- */
  /** Mostra uma pergunta e devolve uma Promise<boolean>. O botão focado por padrão é o "Cancelar". */
  function confirm(opts) {
    const dlg = $('#dlg-confirm');
    $('#confirm-title').textContent = opts.title;
    $('#confirm-message').textContent = opts.message;
    const ok = $('#confirm-ok');
    ok.textContent = opts.confirmText || 'Confirmar';
    ok.className = `btn ${opts.danger ? 'btn-danger' : 'btn-primary'}`;
    $('#confirm-cancel').textContent = opts.cancelText || 'Cancelar';
    dlg.returnValue = '';
    return new Promise((resolve) => {
      dlg.addEventListener('close', () => resolve(dlg.returnValue === 'ok'), { once: true });
      dlg.showModal();
      $('#confirm-cancel').focus();
    });
  }

  /** Faz o diálogo fechar quando a pessoa clica na área escura de fora (só se o clique começou fora também). */
  function closeOnBackdrop(dlg) {
    let downOnBackdrop = false;
    dlg.addEventListener('pointerdown', (e) => { downOnBackdrop = e.target === dlg; });
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg && downOnBackdrop) dlg.close('cancel');
      downOnBackdrop = false;
    });
  }

  /* ---------- Tema ---------- */
  const hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const rgbToHex = (rgb) => '#' + rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  function luminance(rgb) {
    const [r, g, b] = rgb.map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  const contrast = (l1, l2) => (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

  /** Aplica a cor principal: botões, destaques e textos coloridos continuam legíveis em qualquer cor. */
  function applyTheme(hex) {
    const color = /^#[0-9a-f]{6}$/i.test(hex) ? hex.toLowerCase() : NH.db.Settings.DEFAULT_COLOR;
    const rgb = hexToRgb(color);
    const onAccent = contrast(luminance(rgb), 1) >= 4.5 ? '#ffffff' : '#2a0f18';
    const dark = hexToRgb('#2a0f18');
    let ink = rgb;
    for (let t = 0; t <= 1.001; t += 0.06) {
      ink = mix(rgb, dark, t);
      if (contrast(luminance(ink), 0.95) >= 5.5) break;
    }
    const st = document.documentElement.style;
    st.setProperty('--accent', color);
    st.setProperty('--on-accent', onAccent);
    st.setProperty('--accent-ink', rgbToHex(ink));
  }

  NH.ui = { toast, confirm, closeOnBackdrop, applyTheme, $ };
})(typeof globalThis !== 'undefined' ? globalThis : this);
