/* ==========================================================================
   images.js — prepara as fotos antes de guardar
   • corrige a rotação (fotos de celular),
   • reduz fotos enormes (lado maior de até 2000 px) para o navegador guardar milhares delas,
   • cria uma miniatura leve para as grades,
   • remove metadados (como o local da foto) ao regravar o arquivo.
   ========================================================================== */
(function (root) {
  'use strict';
  const NH = (root.NH = root.NH || {});

  const FULL_MAX = 2000;   // px do lado maior da foto guardada
  const FULL_QUALITY = 0.86;
  const THUMB_MAX = 520;   // px do lado maior da miniatura
  const THUMB_QUALITY = 0.8;
  const MAX_PIXELS = 160e6; // proteção contra imagens gigantes que travariam o navegador

  const CANT_OPEN = 'Não foi possível abrir esta imagem. Se for do iPhone (HEIC), exporte como JPG ou tire a foto no formato "Mais compatível".';

  async function decode(file) {
    if (typeof root.createImageBitmap === 'function') {
      try { return await root.createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { /* tenta pelo <img> */ }
    }
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(CANT_OPEN)); };
      img.src = url;
    });
  }

  function draw(src, w, h, maxSide, quality) {
    const scale = Math.min(1, maxSide / Math.max(w, h));
    const cw = Math.max(1, Math.round(w * scale));
    const ch = Math.max(1, Math.round(h * scale));
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; // PNG com transparência vira fundo branco no JPG
    ctx.fillRect(0, 0, cw, ch);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, 0, 0, cw, ch);
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve({ blob, width: cw, height: ch }) : reject(new Error(CANT_OPEN))), 'image/jpeg', quality);
    });
  }

  /**
   * Devolve { full: Blob, thumb: Blob, width, height } (ambos JPEG).
   * Lança Error com mensagem em português se a imagem não puder ser lida.
   */
  async function process(file, opts) {
    const o = opts || {};
    const src = await decode(file);
    try {
      const w = src.width || src.naturalWidth;
      const h = src.height || src.naturalHeight;
      if (!w || !h) throw new Error(CANT_OPEN);
      if (w * h > MAX_PIXELS) throw new Error('Esta imagem é grande demais para ser aberta com segurança.');
      const full = await draw(src, w, h, o.maxSide || FULL_MAX, FULL_QUALITY);
      const thumb = await draw(src, w, h, THUMB_MAX, THUMB_QUALITY);
      return { full: full.blob, thumb: thumb.blob, width: full.width, height: full.height };
    } finally {
      if (src && typeof src.close === 'function') src.close();
    }
  }

  /** Cria só a miniatura a partir de uma imagem já tratada (usado ao restaurar backups antigos). */
  async function makeThumb(blob) {
    const src = await decode(blob);
    try {
      const out = await draw(src, src.width || src.naturalWidth, src.height || src.naturalHeight, THUMB_MAX, THUMB_QUALITY);
      return out.blob;
    } finally {
      if (src && typeof src.close === 'function') src.close();
    }
  }

  NH.images = { process, makeThumb, CANT_OPEN };
})(typeof globalThis !== 'undefined' ? globalThis : this);
