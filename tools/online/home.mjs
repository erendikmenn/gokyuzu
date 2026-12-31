#!/usr/bin/env node
// Opens the online room for the home network with one command, and closes it again: the game as it is on GitHub's main, in a
// folder of its own, whatever branch the checkout is on. Uses nothing but Node, git, tar and npm, so that it runs from a pipe:
//
//   d=$(mktemp -d); git fetch origin main && git show origin/main:tools/online/home.mjs > "$d/home.mjs" && node "$d/home.mjs"; rm -rf "$d"
//
//   --ref <ref>    another version than origin/main
//   --port <n>     the first port to try (5173)
//   --force        open although a measurement is running (its numbers are worth nothing then)
//
// Enter, Ctrl+C or closing the window ends it. It ends by itself after half an hour without anybody
// and after four hours in any case. The folder goes with it.
// While it is open it holds the lock the heavy jobs of this computer share, so no test suite or measurement runs beside it.
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';

const LOCK = '/tmp/irtifa-agir-is', NAME = 'online oda', EMPTY_MS = 30 * 60e3, LOOK_MS = 15e3, LONGEST_MS = 4 * 3600e3, WARN_MS = 10 * 60e3;

// The server ends when this script does, however that comes about: its input closes then.
const WITH_ME = 'data:text/javascript,process.stdin.on("end",()=>process.exit()).resume()';
// Tidies up behind a script that was killed outright, in a process of its own that waits for that in the same way.
const AFTER_ME = `const fs = require('fs'), [dir, lock, mine] = process.argv.slice(1);
process.stdin.on('end', () => setTimeout(() => {
  try { if (fs.readFileSync(lock + '/sahip', 'utf8').startsWith(mine)) fs.rmSync(lock, { recursive: true, force: true }); } catch {}
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); } catch {}
}, 500)).resume();`;

// What it means that one of these did not work, for somebody who has never seen a terminal.
const FAILED = { git: 'oyunun dosyaları alınamadı', tar: 'dosyalar açılamadı, diskte yer kalmamış olabilir', npm: 'oyunun gereken parçaları indirilemedi. İnternet bağlantısına bak, sonra yeniden dene' };
const absent = (command) => new Error(`bu bilgisayarda "${command}" programı bulunamadı`);

const mine = (pid) => `${NAME} ${pid} `;
/** Takes the lock: null, or the words of whoever holds it. */
export function takeLock(dir = LOCK, pid = process.pid) {
  const note = path.join(dir, 'sahip'), words = `${mine(pid)}${new Date().toLocaleString('tr-TR')}\n`;
  try { fs.mkdirSync(dir); } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    // (others name their note as they like)
    try { return fs.readFileSync(path.join(dir, fs.readdirSync(dir)[0]), 'utf8').trim().slice(0, 200) || 'adı yazılmamış bir iş'; } catch { return 'adı yazılmamış bir iş'; }
  }
  try { fs.writeFileSync(note, words); } catch (e) { fs.rmSync(dir, { recursive: true, force: true }); throw e; }
  return null;
}
/** Gives it back, if it is this process's own. */
export function freeLock(dir = LOCK, pid = process.pid) {
  try { if (fs.readFileSync(path.join(dir, 'sahip'), 'utf8').startsWith(mine(pid))) fs.rmSync(dir, { recursive: true, force: true }); } catch { /* not ours */ }
}

/** Is it a room's lock, and is that room still there? (All of its processes killed at once leave one behind.) */
export function roomOpen(who) {
  const pid = Number(/^online oda (\d+) [\d.]+ [\d:]+$/.exec(who || '')?.[1]);      // (as takeLock() writes it: another job's note may begin with the same words)
  if (!pid) return { pid: 0, alive: false };
  try { process.kill(pid, 0); return { pid, alive: true }; } catch (e) { return { pid, alive: e.code === 'EPERM' }; }
}

// (a server for this computer alone does not stand in the way of one for all addresses, but answers in its place)
const opens = (...at) => new Promise((yes) => { const s = net.createServer(); s.once('error', () => yes(false)); s.listen(...at, () => s.close(() => yes(true))); });
const free = async (port) => (await opens(port)) && (await opens(port, '127.0.0.1'));
const answer = () => new Promise((yes) => { const q = createInterface({ input: process.stdin }); let a = ''; q.once('line', (l) => { a = l; q.close(); }); q.once('close', () => yes(a.trim().toLowerCase())); });

async function main() {
  const argv = process.argv.slice(2), option = (name, or) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : or);
  const ref = option('--ref', 'origin/main'), first = Number(option('--port', 5173));
  const git = (why, ...args) => { try { return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch (e) { throw e.code === 'ENOENT' ? absent('git') : new Error(why); } };
  const repo = git('burası oyunun klasörü değil', 'rev-parse', '--show-toplevel');
  const children = new Set();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'irtifa-oda-'));
  let ending = false, open = false;
  spawn(process.execPath, ['-e', AFTER_ME, dir, LOCK, mine(process.pid)], { detached: true, stdio: ['pipe', 'ignore', 'ignore'] }).unref();
  // (a group of their own: Ctrl+C and a closed window reach this script alone, which then ends them in order)
  const start = (command, args, options) => { const c = spawn(command, args, { detached: true, ...options }); children.add(c); c.once('close', () => children.delete(c)); return c; };
  const run = (command, args, options) => new Promise((yes, no) => { const c = start(command, args, { stdio: ['ignore', 'ignore', 'inherit'], ...options }); c.once('error', (e) => no(e.code === 'ENOENT' ? absent(command) : e)); c.once('close', (code) => (code === 0 ? yes() : no(new Error(`${FAILED[command]} (${command}: ${code})`)))); });
  async function end(why, code = 0) {
    if (ending) return;
    ending = true;
    console.log(`\n${why}`);
    const gone = [...children].map((c) => new Promise((yes) => c.once('close', yes)));
    for (const c of children) c.kill();
    await Promise.race([Promise.all(gone), new Promise((yes) => setTimeout(yes, 3000))]);
    for (const c of children) c.kill('SIGKILL');
    freeLock();
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); if (open) console.log('Oda kapandı, geçici dosyalar silindi.'); } catch (e) { console.log(`Geçici klasör silinemedi: ${e.message}`); }
    process.exit(code);
  }
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => end('Kapatılıyor…'));
  // (a window that is gone takes the output with it: the rest still has to be tidied up)
  for (const s of [process.stdout, process.stderr]) s.on('error', () => {});

  // Only now, with everything in place that gives it back.
  let who = takeLock();
  const room = roomOpen(who);
  if (room.pid && !room.alive) { freeLock(LOCK, room.pid); who = takeLock(); }
  if (room.alive) return end('Oda zaten açık: öbür pencereye bak.', 1);
  if (who && !argv.includes('--force')) {
    console.log(`Bu bilgisayarda şu an bir test ya da ölçüm koşuyor (${who}). Oda onu bozabilir.`);
    if (!process.stdin.isTTY) return end('Biraz sonra yeniden dene; hemen açmak için sonuna --force ekle.', 1);
    console.log('Vazgeçmek için Enter\'a bas. Yine de açmak için a yazıp Enter\'a bas.');
    if (await answer() !== 'a') return end('Açılmadı.', 1);
    takeLock();      // (it may have become free meanwhile; else it stays the other job's)
  }
  // (over ssh without a terminal the input is a pipe or a socket; /dev/null, which ends at once, is neither)
  let typed = process.stdin.isTTY;
  try { const at = fs.fstatSync(0); typed ||= at.isFIFO() || at.isSocket(); } catch { /* no input at all */ }
  if (typed) process.stdin.on('error', () => {}).on('data', () => { if (open) end('Kapatılıyor…'); }).on('end', () => end('Kapatılıyor…')).resume();

  try {
    console.log('Oyunun son hâli hazırlanıyor…');
    const commit = git(`oyunun "${ref}" sürümü bulunamadı`, '-C', repo, 'rev-parse', '--short', `${ref}^{commit}`);
    await run('git', ['-C', repo, 'archive', '-o', path.join(dir, 'game.tar'), commit, '--', ':!blender', ':!docs', ':!tests']);
    await run('tar', ['-xf', 'game.tar'], { cwd: dir });
    fs.rmSync(path.join(dir, 'game.tar'));
    await run('npm', ['ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund', '--silent'], { cwd: dir });
    let port = first;
    while (!(await free(port))) if (++port > first + 20) throw new Error('boş kapı yok');
    if (ending) return;
    const server = start(process.execPath, ['--import', WITH_ME, 'tools/serve.mjs', String(port), '--assets-from', '--online'], { cwd: dir, stdio: ['pipe', 'pipe', 'pipe'] });
    let said = '';
    for (const s of [server.stdout, server.stderr]) s.on('data', (d) => { said = (said + d).slice(-2000); });
    server.once('close', () => { if (!ending) { console.log(said); end('Sunucu durdu.', 1); } });
    if (process.platform === 'darwin') start('caffeinate', ['-i', '-w', String(server.pid)], { stdio: 'ignore' }).once('error', () => {});
    let here = null;
    for (let i = 0; i < 100 && !here && !ending; i++) { await new Promise((yes) => setTimeout(yes, 100)); here = await fetch(`http://127.0.0.1:${port}/online`).then((r) => r.json(), () => null); }
    if (ending) return;
    if (!here?.online) throw new Error('sunucu cevap vermiyor');
    console.log(`\nOda sunucusu açık (sürüm ${commit}).\n\n  ${here.home || `http://localhost:${port}`}\n\n${here.home ? 'Bu adresi aynı ev ağındaki bilgisayarlarda ve telefonlarda aç.' : 'Ev ağı bulunamadı: yalnız bu bilgisayardan girilebilir.'} Uçağı seç, Online\'a bas, odayı kur, linki gönder.\nİlk açılışta haritanın inmesi biraz sürebilir. Adres öbür cihazda açılmazsa: aynı Wi-Fi'da mı, VPN'i kapalı mı diye bak. Bu Mac "node" için gelen bağlantılara izin verilsin mi diye sorarsa İzin Ver'e bas.\n\nKapatmak için Enter'a bas. Yarım saat kimse olmazsa, en geç de dört saat sonra kendiliğinden kapanır.`);
    open = true;
    // Whoever flies has a line open to the server; a page left at the menu has none.
    setTimeout(() => console.log('\x07On dakika sonra dört saat doluyor ve oda kapanıyor. Uçanlara haber ver; sonra yeniden açabilirsin.'), LONGEST_MS - WARN_MS);
    setTimeout(() => end('Dört saat doldu.'), LONGEST_MS);
    let last = Date.now(), before = 0;
    setInterval(() => {
      let n = 0;
      try { n = execFileSync('lsof', ['-nP', '-a', '-p', String(server.pid), `-iTCP:${port}`, '-sTCP:ESTABLISHED', '-Ff'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter((l) => l[0] === 'f').length; } catch (e) { if (e.code === 'ENOENT') n = 1; }
      if (n) last = Date.now();
      if (!!n !== !!before) console.log(n ? 'Birisi bağlandı.' : 'Şu an kimse yok.');
      before = n;
      if (Date.now() - last > EMPTY_MS) end('Yarım saattir kimse yok.');
    }, LOOK_MS);
  } catch (e) { await end(`Açılamadı: ${e.message}`, 1); }
}
if (!process.argv[1] || import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) main().catch((e) => { console.error(`Açılamadı: ${e.message}`); process.exit(1); });
