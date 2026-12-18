/* Testes unitários da lógica pura (datas, EXIF e ZIP).
   Rodar com:  node tests/unit.test.js   (Node 18 ou mais novo; não precisa instalar nada) */
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const U = require(path.join(__dirname, '../public/js/utils.js'));
const exif = require(path.join(__dirname, '../public/js/exif.js'));
const zip = require(path.join(__dirname, '../public/js/zip.js'));

let passed = 0;
const tests = [];
const test = (name, fn) => tests.push({ name, fn });
const P = (y, m, d) => ({ y, m, d });

/* ---------- Datas ---------- */
test('parseISO aceita datas reais e recusa inexistentes', () => {
  assert.deepEqual(U.parseISO('2025-01-15'), P(2025, 1, 15));
  assert.equal(U.parseISO('2025-02-29'), null);
  assert.deepEqual(U.parseISO('2024-02-29'), P(2024, 2, 29));
  assert.equal(U.parseISO('2025-13-01'), null);
  assert.equal(U.parseISO('15/01/2025'), null);
  assert.equal(U.parseISO(''), null);
  assert.equal(U.parseISO(undefined), null);
});

test('elapsed: anos, meses, dias e total de dias', () => {
  let e = U.elapsed(P(2025, 1, 15), P(2025, 1, 15));
  assert.deepEqual([e.years, e.months, e.days, e.totalDays], [0, 0, 0, 0]);
  e = U.elapsed(P(2025, 1, 15), P(2026, 12, 15));
  assert.deepEqual([e.years, e.months, e.days, e.totalDays], [1, 11, 0, 699]);
  e = U.elapsed(P(2025, 1, 15), P(2025, 2, 14));
  assert.deepEqual([e.years, e.months, e.days], [0, 0, 30]);
  e = U.elapsed(P(2025, 1, 15), P(2027, 1, 15));
  assert.deepEqual([e.years, e.months, e.days], [2, 0, 0]);
  // início no dia 31: não pode gerar dias negativos
  e = U.elapsed(P(2025, 1, 31), P(2025, 3, 1));
  assert.deepEqual([e.years, e.months, e.days], [0, 1, 1]);
  e = U.elapsed(P(2025, 1, 31), P(2025, 2, 28));
  assert.deepEqual([e.years, e.months, e.days], [0, 1, 0]);
  assert.equal(U.elapsed(P(2026, 1, 1), P(2025, 1, 1)), null); // data no futuro
});

test('elapsed: totalDays atravessa ano bissexto', () => {
  assert.equal(U.elapsed(P(2024, 1, 1), P(2025, 1, 1)).totalDays, 366);
  assert.equal(U.elapsed(P(2025, 1, 1), P(2026, 1, 1)).totalDays, 365);
});

test('próximo aniversário de namoro', () => {
  const start = P(2025, 1, 15);
  let n = U.nextAnniversary(start, P(2025, 1, 15)); // no próprio dia: o primeiro é só em 2026
  assert.deepEqual(n.date, P(2026, 1, 15));
  assert.equal(n.daysLeft, 365);
  assert.equal(n.number, 1);
  n = U.nextAnniversary(start, P(2026, 1, 14));
  assert.deepEqual(n.date, P(2026, 1, 15));
  assert.equal(n.daysLeft, 1);
  n = U.nextAnniversary(start, P(2026, 1, 15)); // hoje é o aniversário
  assert.equal(n.daysLeft, 0);
  n = U.nextAnniversary(start, P(2026, 1, 16));
  assert.deepEqual(n.date, P(2027, 1, 15));
  assert.equal(n.number, 2);
  n = U.nextAnniversary(start, P(2026, 12, 15));
  assert.equal(n.daysLeft, 31);
});

test('aniversários já comemorados', () => {
  const start = P(2025, 1, 15);
  assert.equal(U.anniversariesCelebrated(start, P(2025, 1, 15)), 0);
  assert.equal(U.anniversariesCelebrated(start, P(2026, 1, 14)), 0);
  assert.equal(U.anniversariesCelebrated(start, P(2026, 1, 15)), 1);
  assert.equal(U.anniversariesCelebrated(start, P(2026, 12, 15)), 1);
  assert.equal(U.anniversariesCelebrated(start, P(2030, 6, 1)), 5);
});

test('quem começou em 29/02 comemora em 28/02 nos anos comuns', () => {
  const start = P(2024, 2, 29);
  assert.deepEqual(U.nextAnniversary(start, P(2025, 1, 1)).date, P(2025, 2, 28));
  assert.deepEqual(U.nextAnniversary(start, P(2028, 1, 1)).date, P(2028, 2, 29));
  assert.equal(U.anniversariesCelebrated(start, P(2025, 2, 28)), 1);
});

test('próximo mêsversário', () => {
  const start = P(2025, 1, 15);
  let m = U.nextMonthiversary(start, P(2025, 1, 15)); // ainda não completou 1 mês
  assert.deepEqual(m.date, P(2025, 2, 15));
  m = U.nextMonthiversary(start, P(2026, 12, 15));
  assert.equal(m.daysLeft, 0);
  m = U.nextMonthiversary(start, P(2026, 12, 16));
  assert.deepEqual(m.date, P(2027, 1, 15));
  m = U.nextMonthiversary(P(2025, 1, 31), P(2025, 2, 10));
  assert.deepEqual(m.date, P(2025, 2, 28)); // fevereiro não tem dia 31
});

test('checkDate valida formato, existência e futuro', () => {
  assert.ok(U.checkDate('2020-05-10').value);
  assert.ok(U.checkDate('2020-02-30').error);
  assert.ok(U.checkDate('1800-01-01').error);
  assert.ok(U.checkDate('2999-01-01').error);
  assert.ok(U.checkDate('2999-01-01', { allowFuture: true }).error); // além do limite de 2200
  assert.ok(U.checkDate('2100-01-01', { allowFuture: true }).value);
  assert.ok(U.checkDate('', { required: true }).error);
  assert.equal(U.checkDate('').value, '');
  assert.ok(U.checkDate('abc').error);
});

test('formatação em português', () => {
  assert.equal(U.formatBR(P(2025, 1, 5)), '05/01/2025');
  assert.equal(U.formatLong(P(2025, 3, 9)), '9 de março de 2025');
  assert.equal(U.monthTitle(2025, 1), 'Janeiro de 2025');
  assert.equal(U.plural(1, 'dia', 'dias'), '1 dia');
  assert.equal(U.plural(1500, 'dia', 'dias'), '1.500 dias');
});

test('validação de arquivos de imagem e áudio', () => {
  const f = (name, type, size) => ({ name, type, size });
  assert.equal(U.validateImageFile(f('a.jpg', 'image/jpeg', 1000)), null);
  assert.equal(U.validateImageFile(f('a.heic', '', 1000)), null);
  assert.ok(U.validateImageFile(f('a.pdf', 'application/pdf', 1000)));
  assert.ok(U.validateImageFile(f('a.svg', 'image/svg+xml', 1000)));
  assert.ok(U.validateImageFile(f('a.jpg', 'image/jpeg', 0)));
  assert.ok(U.validateImageFile(f('a.jpg', 'image/jpeg', U.MAX_IMAGE_BYTES + 1)));
  assert.equal(U.validateAudioFile(f('m.mp3', 'audio/mpeg', 1000)), null);
  assert.ok(U.validateAudioFile(f('m.txt', 'text/plain', 1000)));
});

test('uid gera ids únicos e seguros para nome de arquivo', () => {
  const ids = new Set(Array.from({ length: 500 }, () => U.uid()));
  assert.equal(ids.size, 500);
  for (const id of ids) assert.ok(U.isSafeId(id));
  assert.ok(!U.isSafeId('../x'));
});

/* ---------- EXIF ---------- */
function buildJpegWithExif(dateStr, littleEndian = true) {
  const le = littleEndian;
  const tiff = new Uint8Array(64);
  const dv = new DataView(tiff.buffer);
  dv.setUint16(0, le ? 0x4949 : 0x4d4d);
  dv.setUint16(2, 42, le);
  dv.setUint32(4, 8, le);
  dv.setUint16(8, 1, le);                 // IFD0: 1 entrada
  dv.setUint16(10, 0x8769, le); dv.setUint16(12, 4, le); dv.setUint32(14, 1, le); dv.setUint32(18, 26, le);
  dv.setUint32(22, 0, le);
  dv.setUint16(26, 1, le);                // ExifIFD: 1 entrada
  dv.setUint16(28, 0x9003, le); dv.setUint16(30, 2, le); dv.setUint32(32, 20, le); dv.setUint32(36, 44, le);
  dv.setUint32(40, 0, le);
  for (let i = 0; i < dateStr.length; i++) tiff[44 + i] = dateStr.charCodeAt(i);
  const app1 = new Uint8Array(2 + 2 + 6 + 64);
  const av = new DataView(app1.buffer);
  av.setUint16(0, 0xffe1); av.setUint16(2, 2 + 6 + 64);
  app1.set([0x45, 0x78, 0x69, 0x66, 0, 0], 4);
  app1.set(tiff, 10);
  const out = new Uint8Array(2 + app1.length + 4);
  out.set([0xff, 0xd8], 0); out.set(app1, 2); out.set([0xff, 0xda, 0, 2], 2 + app1.length);
  return out.buffer;
}

test('EXIF: lê DateTimeOriginal (little e big endian)', () => {
  assert.equal(exif.readExifDateFromBuffer(buildJpegWithExif('2025:03:14 10:20:30\0', true)), '2025-03-14');
  assert.equal(exif.readExifDateFromBuffer(buildJpegWithExif('2024:12:25 23:59:59\0', false)), '2024-12-25');
});

test('EXIF: ignora arquivos sem EXIF, datas inválidas e lixo', () => {
  assert.equal(exif.readExifDateFromBuffer(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2, 0, 0, 0, 0, 0, 0]).buffer), null);
  assert.equal(exif.readExifDateFromBuffer(buildJpegWithExif('0000:00:00 00:00:00\0')), null);
  assert.equal(exif.readExifDateFromBuffer(buildJpegWithExif('2025:02:31 10:00:00\0')), null);
  assert.equal(exif.readExifDateFromBuffer(new TextEncoder().encode('isto não é um jpeg, só texto').buffer), null);
  assert.equal(exif.readExifDateFromBuffer(new ArrayBuffer(3)), null);
});

/* ---------- ZIP ---------- */
test('ZIP: cria e lê de volta (textos acentuados e binários)', async () => {
  const bin = new Uint8Array(70000).map((_, i) => (i * 7) % 256);
  const blob = await zip.createZip([
    { name: 'dados.json', data: JSON.stringify({ nome: 'Coração ❤️ São João' }) },
    { name: 'fotos/a.jpg', data: new Blob([bin], { type: 'image/jpeg' }) },
    { name: 'vazio.txt', data: '' },
  ]);
  const r = await zip.readZip(blob);
  assert.deepEqual(r.names().sort(), ['dados.json', 'fotos/a.jpg', 'vazio.txt']);
  assert.equal(JSON.parse(await r.text('dados.json')).nome, 'Coração ❤️ São João');
  const back = new Uint8Array(await (await r.blob('fotos/a.jpg')).arrayBuffer());
  assert.equal(back.length, bin.length);
  assert.ok(back.every((v, i) => v === bin[i]));
  assert.equal((await r.blob('vazio.txt')).size, 0);
  await assert.rejects(() => r.blob('nao-existe'), /ausente/);
});

test('ZIP: detecta conteúdo corrompido', async () => {
  const blob = await zip.createZip([{ name: 'x.txt', data: 'conteúdo importante' }]);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  bytes[40] ^= 0xff; // estraga um byte dentro do dado
  const r = await zip.readZip(new Blob([bytes]));
  await assert.rejects(() => r.text('x.txt'), /corrompido/);
});

test('ZIP: recusa arquivos que não são ZIP', async () => {
  await assert.rejects(() => zip.readZip(new Blob(['isto não é um zip, é só texto comum, mais de vinte e dois bytes'])), /não é um backup/);
  await assert.rejects(() => zip.readZip(new Blob(['curto'])), /não é um backup/);
});

test('ZIP: lê arquivos comprimidos com deflate (ZIP feito por outro programa)', async () => {
  const { execFileSync } = require('node:child_process');
  const fs = require('node:fs');
  const os = require('node:os');
  let have = true;
  try { execFileSync('zip', ['-v'], { stdio: 'ignore' }); } catch (e) { have = false; }
  if (!have) return; // sem o utilitário zip na máquina: pula
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nh-zip-'));
  fs.writeFileSync(path.join(dir, 'texto.txt'), 'ola mundo '.repeat(500));
  execFileSync('zip', ['-q', '-9', 'saida.zip', 'texto.txt'], { cwd: dir });
  const r = await zip.readZip(new Blob([fs.readFileSync(path.join(dir, 'saida.zip'))]));
  assert.equal(await r.text('texto.txt'), 'ola mundo '.repeat(500));
});

/* ---------- Execução ---------- */
(async () => {
  let failed = 0;
  for (const t of tests) {
    try { await t.fn(); passed++; console.log(`  ok   ${t.name}`); }
    catch (e) { failed++; console.log(`  FALHOU ${t.name}\n${e.stack}`); }
  }
  console.log(`\n${passed} passaram, ${failed} falharam.`);
  process.exit(failed ? 1 : 0);
})();
