#!/usr/bin/env node
// Opens the online room for the home network with one command, and closes it again: the game as it is on GitHub's main, in a
// folder of its own, whatever branch the checkout is on. Uses nothing but Node, git, tar and npm, so that it runs from a pipe:
//
//   git fetch origin main && git show origin/main:tools/online/home.mjs > /tmp/home.mjs && node /tmp/home.mjs
//
//   --ref <ref>    another version than origin/main
//   --port <n>     the first port to try (5173)
//   --force        open although a measurement is running (its numbers are worth nothing then)
//
// Enter, Ctrl+C or closing the window ends it. It ends by itself after half an hour without anybody. The folder goes with it.
// While it is open it holds the lock the heavy jobs of this computer share, so no test suite or measurement runs beside it.
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const LOCK = '/tmp/irtifa-agir-is', NAME = 'online oda', EMPTY_MS = 30 * 60e3, LOOK_MS = 15e3;

// The server ends when this script does, however that comes about: its input closes then.
const WITH_ME = 'data:text/javascript,process.stdin.on("end",()=>process.exit()).resume()';

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
/** Takes the lock: null, or the words of whoever holds it. A lock this script left behind when it was killed is taken over. */
export function takeLock(dir = LOCK, pid = process.pid) {
  const note = path.join(dir, 'sahip');
  for (let again = 0; ; again++) {
    try { fs.mkdirSync(dir); fs.writeFileSync(note, `${NAME} ${pid} ${new Date().toLocaleString('tr-TR')}\n`); return null; } catch (e) { if (e.code !== 'EEXIST') throw e; }
    let who = '';
    try { who = fs.readFileSync(note, 'utf8').trim(); } catch { /* being written */ }
    const left = new RegExp(`^${NAME} (\\d+) `).exec(who);
    if (again || !left || alive(Number(left[1]))) return who || 'adı yazılmamış bir iş';
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
/** Gives it back, if it is still this process's own. */
export function freeLock(dir = LOCK, pid = process.pid) {
  try { if (fs.readFileSync(path.join(dir, 'sahip'), 'utf8').startsWith(`${NAME} ${pid} `)) fs.rmSync(dir, { recursive: true, force: true }); } catch { /* not ours */ }
}

const free = (port) => new Promise((yes) => { const s = net.createServer(); s.once('error', () => yes(false)); s.listen(port, () => s.close(() => yes(true))); });

async function main() {
  const argv = process.argv.slice(2), option = (name, or) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : or);
  const ref = option('--ref', 'origin/main'), first = Number(option('--port', 5173));
  const repo = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
  const children = new Set();
  let dir = null, ending = false, open = false;
  // (a group of their own: Ctrl+C and a closed window reach this script alone, which then ends them in order)
  const start = (command, args, options) => { const c = spawn(command, args, { detached: true, ...options }); children.add(c); c.once('close', () => children.delete(c)); return c; };
  const run = (command, args, options) => new Promise((yes, no) => { const c = start(command, args, { stdio: ['ignore', 'ignore', 'inherit'], ...options }); c.once('error', no); c.once('close', (code) => (code === 0 ? yes() : no(new Error(`${command}: ${code}`)))); });
  async function end(why, code = 0) {
    if (ending) return;
    ending = true;
    console.log(`\n${why}`);
    const gone = [...children].map((c) => new Promise((yes) => c.once('close', yes)));
    for (const c of children) c.kill();
    await Promise.race([Promise.all(gone), new Promise((yes) => setTimeout(yes, 3000))]);
    for (const c of children) c.kill('SIGKILL');
    if (dir) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
    freeLock();
    console.log('Oda kapandı, geçici dosyalar silindi.');
    process.exit(code);
  }
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => end('Kapatılıyor…'));
  if (process.stdin.isTTY) process.stdin.on('error', () => {}).on('data', () => { if (open) end('Kapatılıyor…'); }).on('end', () => end('Kapatılıyor…'));
  // (a window that is gone takes the output with it: the rest still has to be tidied up)
  for (const s of [process.stdout, process.stderr]) s.on('error', () => {});

  if (!argv.includes('--force')) {
    const who = takeLock();
    if (who) { console.log(`Bu bilgisayarda şu an bir test ya da ölçüm koşuyor (${who}).\nOda onu bozmasın diye açılmadı. Biraz sonra yeniden dene; hemen açmak için sonuna --force ekle.`); process.exit(1); }
  }
  try {
    console.log('Oyunun son hâli hazırlanıyor…');
    const commit = execFileSync('git', ['-C', repo, 'rev-parse', '--short', `${ref}^{commit}`], { encoding: 'utf8' }).trim();
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'irtifa-oda-'));
    await run('git', ['-C', repo, 'archive', '-o', path.join(dir, 'game.tar'), commit, '--', ':!blender', ':!docs', ':!tests']);
    await run('tar', ['-xf', 'game.tar'], { cwd: dir });
    fs.rmSync(path.join(dir, 'game.tar'));
    await run('npm', ['ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund', '--silent'], { cwd: dir });
    let port = first;
    while (!(await free(port))) if (++port > first + 20) throw new Error('boş kapı yok');
    if (ending) return;
    const log = fs.openSync(path.join(dir, 'server.log'), 'a');
    const server = start(process.execPath, ['--import', WITH_ME, 'tools/serve.mjs', String(port), '--assets-from', '--online'], { cwd: dir, stdio: ['pipe', log, log] });
    server.once('close', () => { if (!ending) { console.log(fs.readFileSync(path.join(dir, 'server.log'), 'utf8').slice(-2000)); end('Sunucu durdu.', 1); } });
    if (process.platform === 'darwin') start('caffeinate', ['-i', '-w', String(server.pid)], { stdio: 'ignore' }).once('error', () => {});
    let here = null;
    for (let i = 0; i < 100 && !here && !ending; i++) { await new Promise((yes) => setTimeout(yes, 100)); here = await fetch(`http://127.0.0.1:${port}/online`).then((r) => r.json(), () => null); }
    if (ending) return;
    if (!here?.online) throw new Error('sunucu cevap vermiyor');
    console.log(`\nOda sunucusu açık (sürüm ${commit}).\n\n  ${here.home || `http://localhost:${port}`}\n\n${here.home ? 'Bu adresi aynı ev ağındaki bilgisayarlarda ve telefonlarda aç.' : 'Ev ağı bulunamadı: yalnız bu bilgisayardan girilebilir.'} Uçağı seç, Online\'a bas, odayı kur, linki gönder.\nİlk açılışta haritanın inmesi biraz sürebilir.\n\nKapatmak için Enter'a bas. Yarım saat kimse olmazsa kendiliğinden kapanır.`);
    open = true;
    // Whoever flies has a line open to the server; a page left at the menu has none.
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
if (!process.argv[1] || import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) main();
