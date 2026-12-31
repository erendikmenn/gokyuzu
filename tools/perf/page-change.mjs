// Does a page that was left keep its memory under the next flight? macOS, the system's WebKit (tools/perf/safari-window.swift; built
// into the temporary folder on the first run): a flight, the game's "Ana menü" button, a flight from the menu; or a link and "back".
//   node tools/perf/page-change.mjs [--base URL] [--map ist|sf] [--quality low|medium|…] [--how button|link] [--flights 2]
// Prints the footprint of the page's and the graphics process after each stage, and the stage's peak.
import { spawn, execFileSync, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { arg, sleep, BASE, OUT } from './lib.mjs';

const base = arg('--base', BASE), map = arg('--map', 'ist'), quality = arg('--quality', 'low'), how = arg('--how', 'button'), flights = Number(arg('--flights', 2));
const source = path.join(import.meta.dirname, 'safari-window.swift'), tool = path.join(OUT, 'safari-window');
fs.mkdirSync(OUT, { recursive: true });
if (!fs.existsSync(tool) || fs.statSync(tool).mtimeMs < fs.statSync(source).mtimeMs) execFileSync('xcrun', ['swiftc', '-O', '-o', tool, source], { stdio: ['ignore', 'ignore', 'inherit'] });

/** The system WebKit's processes: pid → page | graphics. */
function processes() {
  const out = new Map();
  for (const l of execSync('ps -axo pid=,command=', { encoding: 'utf8' }).split('\n')) {
    const m = /^\s*(\d+)\s+\/System\/.*com\.apple\.WebKit\.(WebContent|GPU)\.xpc/.exec(l);
    if (m) out.set(Number(m[1]), m[2] === 'GPU' ? 'graphics' : 'page');
  }
  return out;
}
function footprintMB(pid) {
  try {
    const m = /Footprint:\s*([\d.]+)\s*(KB|MB|GB)/.exec(execSync(`footprint ${pid}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
    return m ? Math.round(Number(m[1]) * { KB: 1 / 1024, MB: 1, GB: 1024 }[m[2]]) : 0;
  } catch { return 0; }
}

const others = processes(), t0 = Date.now(), log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(6), ...a);
const win = spawn(tool, ['1180', '820', '2']), waiting = [];
readline.createInterface({ input: win.stdout }).on('line', (l) => { if (l.startsWith('> ')) waiting.shift()?.(l.slice(2)); else log(l.slice(0, 200)); });
const say = (l) => new Promise((r) => { waiting.push(r); win.stdin.write(l + '\n'); }), js = (e) => say('js ' + e);
async function until(expression, seconds = 120) {
  const end = Date.now() + seconds * 1000;
  while (Date.now() < end) { if (await js(expression) === 'true') return; await sleep(300); }
  throw new Error('waited in vain for ' + expression);
}

let peak = 0, now = [], running = true;
const watch = (async () => {
  while (running) { now = [...processes()].filter(([pid]) => !others.has(pid)).map(([pid, kind]) => [kind, footprintMB(pid)]); peak = Math.max(peak, total()); await sleep(400); }
})();
function total() { return now.reduce((a, [, v]) => a + v, 0); }
async function stage(name, seconds) {
  await sleep(seconds * 1000);
  log(`== ${name}: ${total()} MB (${now.map((x) => x.join(' ')).join(' + ')}), peak ${peak}, meter ${await js('window.__game?.gpu?.meter.snapshot().gpu ?? 0')}, ${await js('window.__game?.quality?.id')}`);
  peak = 0;
}
const FLYING = '!!window.__game?.readyAt && !window.__game.halted', WHERE = 'JSON.stringify([window.__game.flight.position.x|0, window.__game.flight.position.z|0, window.__game.quality.id])';
try {
  await sleep(800);
  await say(`go ${base}?lang=tr&map=${map}&aircraft=f16&spawn=${map === 'ist' ? 'IST-AIR-BOGAZ' : 'AIR-CITY'}&quality=${quality}&device=tablet&touch=1&telemetry=0`);
  await until(FLYING); await stage('flight 1', 30);
  if (how === 'link') {
    log('at', await js(WHERE)); await js("(window.__game.leaving = true, location.href = '/build.json')"); await sleep(1500); await stage('another page', 20);
    await say('back'); await sleep(1500); await until(FLYING); log('back at', await js(WHERE)); await stage('back', 20);
  } else for (let i = 2; i <= flights; i++) {
    await js("[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Ana menü').click()"); await sleep(1500);
    await until("!!document.querySelector('.gkm-fly') && !window.__game?.readyAt"); await stage(`menu ${i - 1}`, 20);
    await js("document.querySelector('.gkm-fly').click()"); await until(FLYING); await stage(`flight ${i}`, 30);
  }
} finally { running = false; await watch; await Promise.race([say('quit'), sleep(1000)]); win.kill(); process.exit(); }
