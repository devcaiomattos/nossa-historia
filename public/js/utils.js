/* ==========================================================================
   utils.js — funções de apoio
   • datas (cálculo do tempo juntos, aniversários, validação)
   • validação de arquivos enviados
   • pequenos auxiliares de DOM
   Não depende de nada além do navegador (e roda também no Node, para testes).
   ========================================================================== */
(function (root) {
  'use strict';
  const NH = (root.NH = root.NH || {});

  /* ---------- Constantes ---------- */
  const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  const MONTHS_LOWER = MONTHS.map((m) => m.toLowerCase());
  const MIN_YEAR = 1900;
  const MAX_YEAR = 2200;
  const MAX_IMAGE_BYTES = 40 * 1024 * 1024; // 40 MB por foto enviada
  const MAX_AUDIO_BYTES = 80 * 1024 * 1024; // 80 MB para a música
  const IMAGE_EXT = /\.(jpe?g|png|webp|gif|avif|bmp|heic|heif)$/i;
  const AUDIO_EXT = /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|weba)$/i;

  /* ---------- Datas ----------
     Trabalhamos com "partes" {y, m, d} (mês de 1 a 12), sempre no calendário
     local, para evitar os problemas clássicos de fuso horário do Date. */
  const pad = (n) => String(n).padStart(2, '0');
  const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const daysInMonth = (y, m) => [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];

  /** 'AAAA-MM-DD' -> {y,m,d}, ou null se não for uma data real do calendário. */
  function parseISO(str) {
    if (typeof str !== 'string') return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str.trim());
    if (!m) return null;
    const y = +m[1], mo = +m[2], d = +m[3];
    if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) return null;
    return { y, m: mo, d };
  }
  const toISO = (p) => `${String(p.y).padStart(4, '0')}-${pad(p.m)}-${pad(p.d)}`;
  const todayParts = (now) => {
    const n = now || new Date();
    return { y: n.getFullYear(), m: n.getMonth() + 1, d: n.getDate() };
  };
  const dayNumber = (p) => Math.floor(Date.UTC(p.y, p.m - 1, p.d) / 86400000);
  const daysBetween = (a, b) => dayNumber(b) - dayNumber(a);
  const compare = (a, b) => (a.y - b.y) || (a.m - b.m) || (a.d - b.d);

  /** Soma meses mantendo o dia (se o mês de destino for menor, usa o último dia dele). */
  function addMonths(p, n) {
    const total = p.y * 12 + (p.m - 1) + n;
    const y = Math.floor(total / 12);
    const m = (total % 12) + 1;
    return { y, m, d: Math.min(p.d, daysInMonth(y, m)) };
  }

  /** Tempo decorrido entre duas datas: anos, meses, dias e total de dias. null se start > end. */
  function elapsed(start, end) {
    if (!start || !end || compare(start, end) > 0) return null;
    let months = (end.y - start.y) * 12 + (end.m - start.m);
    if (compare(addMonths(start, months), end) > 0) months--;
    const anchor = addMonths(start, months);
    return {
      years: Math.floor(months / 12),
      months: months % 12,
      days: daysBetween(anchor, end),
      totalMonths: months,
      totalDays: daysBetween(start, end),
    };
  }

  /** Data do aniversário no ano `year`. Quem começou em 29/02 comemora em 28/02 nos anos não bissextos. */
  const anniversaryIn = (start, year) => ({ y: year, m: start.m, d: Math.min(start.d, daysInMonth(year, start.m)) });

  /** Próximo aniversário de namoro (hoje conta, com 0 dias restantes). */
  function nextAnniversary(start, today) {
    const year = Math.max(today.y, start.y + 1);
    let next = anniversaryIn(start, year);
    if (compare(next, today) < 0) next = anniversaryIn(start, year + 1);
    return { date: next, daysLeft: daysBetween(today, next), number: next.y - start.y };
  }

  /** Quantos aniversários de namoro já foram comemorados (inclui o de hoje). */
  function anniversariesCelebrated(start, today) {
    let n = today.y - start.y;
    if (compare(anniversaryIn(start, today.y), today) > 0) n--;
    return Math.max(0, n);
  }

  /** Próximo "mêsversário" (mesmo dia do mês em que começamos), a partir do primeiro mês completo. */
  function nextMonthiversary(start, today) {
    const firstOne = addMonths(start, 1);
    for (let k = 0; k < 3; k++) {
      const base = addMonths({ y: today.y, m: today.m, d: 1 }, k);
      const cand = { y: base.y, m: base.m, d: Math.min(start.d, daysInMonth(base.y, base.m)) };
      if (compare(cand, today) >= 0 && compare(cand, firstOne) >= 0) {
        return { date: cand, daysLeft: daysBetween(today, cand), number: (cand.y - start.y) * 12 + (cand.m - start.m) };
      }
    }
    return null;
  }

  /* ---------- Formatação ---------- */
  const formatBR = (p) => `${pad(p.d)}/${pad(p.m)}/${p.y}`;
  const formatLong = (p) => `${p.d} de ${MONTHS_LOWER[p.m - 1]} de ${p.y}`;
  const fmtInt = (n) => Math.trunc(n).toLocaleString('pt-BR');
  const plural = (n, one, many) => `${fmtInt(n)} ${n === 1 ? one : many}`;
  const monthTitle = (y, m) => `${MONTHS[m - 1]} de ${y}`;
  function formatBytes(b) {
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
    if (b < 1024 * 1024 * 1024) return `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
    return `${(b / 1024 / 1024 / 1024).toFixed(2).replace('.', ',')} GB`;
  }

  /* ---------- Validação ---------- */
  /**
   * Valida um texto de data ('AAAA-MM-DD').
   * Devolve {value, parts} quando está certo, ou {error} com uma mensagem em português.
   */
  function checkDate(str, opts) {
    const o = opts || {};
    const s = (str || '').trim();
    if (!s) return o.required ? { error: 'Informe uma data.' } : { value: '', parts: null };
    const p = parseISO(s);
    if (!p) return { error: 'Essa data não existe. Confira o dia, o mês e o ano.' };
    if (p.y < MIN_YEAR) return { error: `Use uma data a partir de ${MIN_YEAR}.` };
    if (p.y > MAX_YEAR) return { error: `Use uma data até ${MAX_YEAR}.` };
    if (!o.allowFuture && compare(p, todayParts()) > 0) return { error: 'Essa data ainda não chegou.' };
    return { value: toISO(p), parts: p };
  }

  /** Devolve uma mensagem de erro, ou null se o arquivo parece uma foto aceitável. */
  function validateImageFile(file) {
    if (!file || typeof file.size !== 'number') return 'arquivo inválido.';
    const type = file.type || '';
    const typeOk = /^image\//.test(type) && !/svg/.test(type); // SVG não é foto (e pode carregar scripts)
    const extOk = IMAGE_EXT.test(file.name || '');
    if (!typeOk && !(type === '' && extOk)) return 'não é uma imagem compatível. Use JPG, PNG, WebP ou GIF.';
    if (file.size === 0) return 'o arquivo está vazio.';
    if (file.size > MAX_IMAGE_BYTES) return `é grande demais (o máximo é ${MAX_IMAGE_BYTES / 1024 / 1024} MB).`;
    return null;
  }

  function validateAudioFile(file) {
    if (!file || typeof file.size !== 'number') return 'arquivo inválido.';
    const type = file.type || '';
    const typeOk = /^audio\//.test(type) || type === 'application/ogg';
    const extOk = AUDIO_EXT.test(file.name || '');
    if (!typeOk && !(type === '' && extOk)) return 'não é um arquivo de áudio. Use MP3, M4A, WAV ou OGG.';
    if (file.size === 0) return 'o arquivo está vazio.';
    if (file.size > MAX_AUDIO_BYTES) return `é grande demais (o máximo é ${MAX_AUDIO_BYTES / 1024 / 1024} MB).`;
    return null;
  }

  /** Identificador único e seguro para usar em nomes de arquivo (só a-z, 0-9 e hífen). */
  function uid() {
    const bytes = new Uint8Array(8);
    if (root.crypto && root.crypto.getRandomValues) root.crypto.getRandomValues(bytes);
    else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    const rand = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${Date.now().toString(36)}-${rand}`;
  }
  const isSafeId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(id);

  /* ---------- DOM ---------- */
  const SVG_NS = 'http://www.w3.org/2000/svg';

  /** Cria elementos sem usar innerHTML (textos do usuário nunca viram HTML). */
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v == null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k === 'dataset') Object.assign(el.dataset, v);
        else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
        else if (v === true) el.setAttribute(k, '');
        else el.setAttribute(k, v);
      }
    }
    for (const kid of kids.flat(Infinity)) {
      if (kid == null || kid === false) continue;
      el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }

  /** Ícone SVG do "sprite" que fica no index.html. */
  function icon(name, extraClass) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', `icon${extraClass ? ' ' + extraClass : ''}`);
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS(SVG_NS, 'use');
    use.setAttribute('href', `#i-${name}`);
    svg.append(use);
    return svg;
  }

  /** Controla URLs temporárias de imagens (blob:) para não vazar memória. */
  function urlScope() {
    const urls = new Set();
    return {
      url(blob) {
        const u = URL.createObjectURL(blob);
        urls.add(u);
        return u;
      },
      release() {
        urls.forEach((u) => URL.revokeObjectURL(u));
        urls.clear();
      },
    };
  }

  const api = {
    MONTHS, MONTHS_LOWER, MIN_YEAR, MAX_YEAR, MAX_IMAGE_BYTES, MAX_AUDIO_BYTES,
    pad, isLeap, daysInMonth, parseISO, toISO, todayParts, dayNumber, daysBetween, compare,
    addMonths, elapsed, anniversaryIn, nextAnniversary, anniversariesCelebrated, nextMonthiversary,
    formatBR, formatLong, fmtInt, plural, monthTitle, formatBytes,
    checkDate, validateImageFile, validateAudioFile, uid, isSafeId, h, icon, urlScope,
  };
  NH.utils = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
