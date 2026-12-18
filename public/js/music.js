/* ==========================================================================
   music.js — música de fundo (opcional)
   • a pessoa escolhe um arquivo de áudio do próprio aparelho
   • o arquivo fica guardado no IndexedDB, junto com as fotos
   • tocar/pausar e volume; NUNCA começa sozinha (os navegadores bloqueiam, e seria chato)
   ========================================================================== */
(function (root) {
  'use strict';
  const NH = (root.NH = root.NH || {});
  const U = NH.utils;
  const DB = NH.db;
  const UI = NH.ui;
  const $ = UI.$;

  const audio = new Audio();
  audio.loop = true;
  audio.preload = 'auto';
  let currentURL = null;
  let trackName = '';
  let muted = false;
  const listeners = [];

  const hasTrack = () => !!currentURL;
  const onChange = (fn) => listeners.push(fn);
  const notify = () => listeners.forEach((fn) => fn());

  function syncPlayer() {
    const player = $('#player');
    player.hidden = !hasTrack();
    player.classList.toggle('is-playing', !audio.paused);
    player.classList.toggle('is-muted', muted || audio.volume === 0);
    $('#player-title').textContent = trackName;
    $('#player-title').title = trackName;
    const toggle = $('#player-toggle');
    toggle.setAttribute('aria-label', audio.paused ? 'Tocar música' : 'Pausar música');
    toggle.setAttribute('aria-pressed', String(!audio.paused));
    $('#player-mute').setAttribute('aria-label', muted ? 'Ativar o som' : 'Silenciar');
  }

  /** Carrega do banco a música guardada (se existir). */
  async function load() {
    audio.pause();
    if (currentURL) { URL.revokeObjectURL(currentURL); currentURL = null; }
    audio.removeAttribute('src');
    trackName = '';
    let rec = null;
    try { rec = await DB.Files.get('music'); } catch (e) { rec = null; }
    if (rec && rec.blob) {
      currentURL = URL.createObjectURL(rec.blob);
      audio.src = currentURL;
      trackName = rec.name || 'Nossa música';
    }
    syncPlayer();
    notify();
  }

  async function toggle() {
    if (!hasTrack()) return;
    if (audio.paused) {
      try { await audio.play(); } catch (e) { UI.toast('Não foi possível tocar esta música. Tente outro arquivo (MP3 costuma funcionar em todo lugar).', 'error'); }
    } else {
      audio.pause();
    }
    syncPlayer();
  }

  /** Valida, guarda e passa a usar uma nova música. Devolve mensagem de erro ou null. */
  async function setFile(file) {
    const problem = U.validateAudioFile(file);
    if (problem) return `${file.name}: ${problem}`;
    try {
      await DB.Files.put('music', file, { name: file.name.replace(/\.[^.]+$/, ''), type: file.type || 'audio/mpeg', demo: false });
    } catch (e) { return DB.friendlyError(e); }
    await load();
    return null;
  }

  async function remove() {
    await DB.Files.remove('music');
    await load();
  }

  function setVolume(v) {
    const vol = Math.min(1, Math.max(0, Number(v)));
    audio.volume = Number.isFinite(vol) ? vol : 0.7;
    DB.Prefs.set({ volume: audio.volume });
    syncPlayer();
  }

  function init() {
    const prefs = DB.Prefs.get();
    const vol = typeof prefs.volume === 'number' ? prefs.volume : 0.7;
    audio.volume = Math.min(1, Math.max(0, vol));
    $('#player-volume').value = String(audio.volume);

    $('#player-toggle').addEventListener('click', toggle);
    $('#player-volume').addEventListener('input', (e) => { muted = false; audio.muted = false; setVolume(e.target.value); });
    $('#player-mute').addEventListener('click', () => { muted = !muted; audio.muted = muted; syncPlayer(); });
    audio.addEventListener('play', syncPlayer);
    audio.addEventListener('pause', syncPlayer);
    audio.addEventListener('error', () => {
      if (!hasTrack()) return;
      UI.toast('Não foi possível ler a música escolhida. Escolha outro arquivo.', 'error');
      syncPlayer();
    });
    return load();
  }

  NH.music = { init, load, setFile, remove, toggle, hasTrack, name: () => trackName, onChange };
})(typeof globalThis !== 'undefined' ? globalThis : this);
