# Mac mini test ve ölçüm ortamı

From 2026-12-08, Gökyüzü's performance measurements (`tools/perf/ab.mjs` and the rest of the perf harness) run on a
dedicated Mac mini. Development continues on the dev Mac. The mini runs only measurements: no apps, no other projects'
services.

## Rule: nothing else runs during a measurement

While a measurement session runs on the mini, nothing that is not part of the measurement may run there: no apps, no
builds, no installs, no tests, no copies, no other sessions' jobs, no development work. If the mini is also used for
development later, that work stops for the measurement window and resumes after it. Before starting a session, check
that no `node`, `cargo`, `python`, browser or editor process outside the harness is running; large copies (rsync,
`git push` of many objects) finish before it, and Spotlight settles after them (see "Known noise").

## Machine

- Apple M4 (10 cores, 10-core GPU), 16 GB, macOS 26.7.3, display 2560×1440 connected.
- Power (`pmset -g custom`, already set, not changed): `sleep 0`, `standby 0`, `displaysleep 0`, `disksleep 0`,
  `powernap 0`, `autorestart 1` (powers back on after an outage). `ab.mjs` also holds `caffeinate -dims` during a
  session when the plan sets `"caffeinate": true`.
- Caveat: Apple GPU (tile-based, Metal under ANGLE / Dawn). Good for relative A/B; Windows- or Android-specific effects
  (e.g. log depth and early-Z on discrete / Adreno GPUs) do not show here.

## Connection

- Over Tailscale: `ssh <mini-host>` (the mini's Tailscale name; the dev Mac's existing SSH key, no password).
- The scripts read the host and the repo directory from `MM_HOST` / `MM_DIR` or from the local, uncommitted file
  `~/.config/gokyuzu/macmini.env` (`MM_HOST=<mini-host>`, `MM_DIR=gokyuzu`, the repo directory relative to the mini's
  home; `MM_CONFIG` points elsewhere). Nothing machine-specific is committed.
- The harness opens a headed Chromium on the mini's logged-in console session; the session must stay logged in
  and unlocked (R5 excludes "screen locked" and "display asleep").

## What is installed / where

| what | where | from |
|---|---|---|
| repo | `~/gokyuzu` (non-bare, checked out on `feature/altyapi`) | `git push` of every local branch and tag from the dev Mac; **no remote** (nothing can be pushed to GitHub from here) |
| node_modules | `~/gokyuzu/node_modules` | rsync from the dev Mac (three 0.187, esbuild, playwright 1.63) |
| Playwright Chromium 1243 (+ headless shell, ffmpeg) | `~/Library/Caches/ms-playwright` | rsync from the dev Mac (1255 was already there) |
| game assets cache | `~/gokyuzu/.cache/assets` | rsync of the dev Mac's `.cache/assets` (public files of fs.erenailab.com) |
| Node | `/opt/homebrew/bin/node` v25.8.1 | was already installed (dev Mac: v26.8.2; both sides of an A/B use the same Node) |
| plans, scripts | `~/perf-plans/` | written there |
| results | `~/perf-out/` (`PERF_OUT`) | `<tag>.jsonl`, `<tag>.meta.json`, `roots/` (git-archive exports) |

Not installed: rustup / cargo (no Rust is needed to measure built branches; ask before installing). No secrets were
copied: no `.local/`, no `~/.config/*`, no `*.env`, no deploy configuration.

Stopped when the machine was dedicated (not removed): ChatGPT / Codex, WhatsApp, Safari, Music, OrbStack (its two
postgres containers stopped with it). Their login items still exist, so after a reboot check
`osascript -e 'tell application "System Events" to get name of every application process whose background only is false'`
(should list only Tailscale and Finder) and quit anything else.

## Standing arrangement: develop here, test there

Development happens on the dev Mac; every test and measurement runs on the mini. The two sides are kept equal through
git only (no live file copies), and through a one-way asset copy for what git does not hold.

1. **Code: git.** The mini's repo is the dev Mac's remote `macmini`
   (`git remote add macmini ssh://<mini-host>/<home on the mini>/gokyuzu`, once; no default push
   refspec). Sessions send commits there, never to GitHub. The mini runs every test and measurement at an exact commit
   hash and writes the hash into the result. **Uncommitted files are never tested**: commit first (any branch).
2. **Assets: one copy on the mini.** `~/gokyuzu/.cache/assets` (site files, fetched with their versions) plus
   `~/gokyuzu/assets/` and `~/gokyuzu/renders/` (files built on the dev Mac that are not on the site yet: map tiles,
   `_ty` landmarks). `tools/perf/sync_assets.sh [--dry] [<checkout or worktree> ...]` copies dev Mac -> mini, one way,
   additive (never deletes), without secrets / local config (`.local/`, `*.env`, `deploy*`), partial downloads or tool
   caches; it refuses while the mini runs a job. Note: `tools/perf/ab.mjs`'s exported roots link only `.cache/assets`,
   so locally built `assets/` files are not seen by an A/B session (harness owner's call).
3. **One command:** `tools/perf/remote_run.sh <commit> <plan.json | -- command...> [--detach]`
   - pushes the commit (for a plan, also every commit its arms name) to `macmini` as `refs/mm/<sha>`;
   - on the mini: a clean detached worktree `~/runs/<sha>` (reset + `git clean` before each run; `node_modules`,
     `.cache/assets`, `assets/`, `renders/` linked to `~/gokyuzu`'s), the job queued;
   - a plan runs `ab.mjs` (the harness version is the given commit's) and `ab-report.mjs`; a command runs in the
     worktree (e.g. `-- npm test`, `-- node tools/build/...`);
   - results in `~/results/<UTC time>-<sha12>/` (meta.json with sha / command / host / Node / times / exit, run.log,
     plan.json, out/, report.md), copied back to `~/gokyuzu-perf-results/<run id>/` (`MM_RESULTS`), without the exported
     roots and without job.sh (it holds the full command). meta.json never names the machine or the arguments: host is
     the fixed label `MM_LABEL` (default `macmini`), command is the program, the argument count and a sha256 of the
     full command. `--fetch` also cleans what an older run left (meta.json, job.sh); `--scrub` cleans every result
     already in `~/gokyuzu-perf-results` (local: no `MM_HOST` needed). Neither ever removes or writes a file outside
     that directory: `--fetch` takes only a run id as the script makes it (`<yyyymmddThhmmssZ>-<sha12>`), and a result directory or a job.sh / meta.json that is
     a symlink is refused (exit 1, left as it is), as is a meta.json that is not JSON. run.log, report.md and out/ are the job's own output, unfiltered: a command
     that prints a URL, a token or a path (e.g. a server started with `--assets-from <url>`) brings it back there; keep
     secrets out of arguments and output, and check run.log before sharing a result. Waits by default; `--detach` returns at once, `--fetch <run id>` copies later. `--status` shows the queue,
     `--install` (re)installs the queue script on the mini.
4. **Queue: one job at a time.** `~/bin/mm-queue` (source `tools/perf/mm-queue.sh`) runs jobs first-come first-served
   under the lock `~/queue/lock`; a dead job's ticket or lock is cleared by the next waiter. Long jobs started by hand
   (e.g. a night window script) also go through it: `nohup ~/bin/mm-queue run <id> <script> &`.
5. **Who sends work:** performance phase 2 (altyapı session), wind physics (fizik session), the map session. Each sends
   a commit hash and a plan or command; the test-machine session queues it and returns the result directory.

The mini's own `~/gokyuzu` checkout is detached (so a push of any branch is accepted) and is only the object store and
the shared `node_modules` / assets; runs never happen in it.

## Running a measurement by hand

```bash
ssh <mini-host>
export PATH=/opt/homebrew/bin:$PATH PERF_OUT=$HOME/perf-out
cd ~/runs/<sha>     # or any clean worktree at the harness commit
node tools/perf/ab.mjs --config ~/perf-plans/<plan>.json --dry      # schedule only
node tools/perf/ab.mjs --config ~/perf-plans/<plan>.json --smoke    # one block, tag <tag>-smoke
nohup ~/bin/mm-queue run <tag> node tools/perf/ab.mjs --config ~/perf-plans/<plan>.json > ~/perf-out/<tag>.log 2>&1 < /dev/null &
node tools/perf/ab-report.mjs ~/perf-out/<tag>.jsonl
```

Always detach long sessions with `nohup … &` so a dropped SSH link does not stop them; `--resume` continues a paused
session under the same tag. Results measured on the mini are tagged as such (`-mm` / their own result directory) and
never pooled with dev-Mac sessions.

## Known noise on this machine

- `com.apple.Safari.SafeBrowsing.Service` (a system XPC service, not the Safari app) occasionally uses ~0.1 core and
  matches R10's browser pattern (`/safari/i`): it excluded one pose-pair in the first smoke session. Reported to the
  harness owner; no harness change made here.
- Spotlight (`mds_stores`, up to ~2 cores) indexes freshly copied trees (new `roots/`, assets) for a few minutes:
  let it settle after a large copy before starting a session.

## A/A baseline (first session on this machine)

Plans `~/perf-plans/mm-aa-phone.json` (phone-cpu4, `gpu.html`, WebGPU, primary render ms per drawn frame, seed 21) and
`mm-aa-desk.json` (desktop-high, `index.html`, WebGL, primary CPU ms per drawn frame, seed 22): poses downtown-300 and
ggb-low, `aa36b0f` copy 2 vs copy 1, 4 blocks + up to 1 extra, R1–R10 as committed at `aa36b0f`. Acceptance per
`docs/perf/webgpu-port.md`: |estimate| and half-width ≤ 0.3 ms (phone) / 0.15 ms (desktop) at 6–8 valid pairs.

Sessions 2026-12-08 19:06–19:51Z, no pause (phone 20 runs incl. one extra block, desktop 16 runs). Machine-state
exclusions: one R9 pair (desktop); no R4, R5 or R10. Throttle 4.08–4.14×, background CPU about 0.1 core.

| profile, metric | pose | estimate [95 % t CI] ms | valid pairs | verdict |
|---|---|---|---|---|
| desktop-high, CPU ms / drawn frame | downtown-300 | +0.00 [-0.04, +0.05] | 6 / 8 | PASS, floor 0.05 |
| desktop-high, CPU ms / drawn frame | ggb-low | -0.04 [-0.08, +0.01] | 8 / 8 | PASS, floor 0.08 |
| phone-cpu4, render ms / drawn frame | ggb-low | +0.01 [-0.07, +0.09] | 7 / 10 | PASS, floor 0.09 |
| phone-cpu4, render ms / drawn frame | downtown-300 | +0.04 [-0.08, +0.16] | 6 / 10 | inconclusive (4 pairs R7 world: content, not machine) |

The desktop floors are tighter than the dev Mac's (w5-desk: 0.09 / 0.10). Results: `~/perf-out/mm-aa-{phone,desk}.*`
on the mini. On this basis the 2026-12-09 night window (w6 + refresh-tail, tags `-mm`) was moved to the mini.
