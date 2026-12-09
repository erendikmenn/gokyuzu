#!/bin/bash
# Run a test or a measurement on the Mac mini test machine at an exact commit, results back on this Mac
# (docs/perf/macmini-test-ortami.md).
#
#   tools/perf/remote_run.sh <commit> <plan.json> [--detach]          tools/perf/ab.mjs session + ab-report
#   tools/perf/remote_run.sh <commit> -- <command...> [--detach]      any command, run in the commit's tree
#   tools/perf/remote_run.sh --fetch <run id>                         copy a finished (detached) run back
#   tools/perf/remote_run.sh --scrub                                  clean every fetched result (as --fetch does)
#   tools/perf/remote_run.sh --status                                 the mini's queue
#   tools/perf/remote_run.sh --install                                (re)install ~/bin/mm-queue on the mini
#
# 1. the commit (and, for a plan, every commit its arms name) is pushed to the remote `macmini` under refs/mm/<sha>
#    (never to GitHub); uncommitted changes are never tested
# 2. on the mini: a clean detached worktree ~/runs/<sha> (reset + clean before every run; node_modules and
#    .cache/assets, assets/, renders/ linked to those of the mini's repo $MM_DIR), the job queued in ~/bin/mm-queue (FIFO, one job at a time)
# 3. results in ~/results/<run id>/ on the mini: meta.json (sha, command, host, times, exit), run.log, plan.json,
#    out/ (PERF_OUT), report.md; copied back to $MM_RESULTS/<run id>/ (default ~/gokyuzu-perf-results), without the
#    exported roots and without job.sh (it holds the full command)
#    meta.json never names the machine or the command's arguments: host is the fixed label $MM_LABEL (default
#    macmini), command is "<program> [N args, sha256 <12 hex of the full command>]" (results get shared)
# Waits for the result unless --detach (then fetch later with --fetch). Exit code: the job's.
set -euo pipefail
# host and repo directory of the test machine: from the environment or the local, uncommitted config file
# ${MM_CONFIG:-~/.config/gokyuzu/macmini.env} (MM_HOST=<ssh host>, MM_DIR=<repo dir on it, relative to its home>)
[ -f "${MM_CONFIG:-$HOME/.config/gokyuzu/macmini.env}" ] && . "${MM_CONFIG:-$HOME/.config/gokyuzu/macmini.env}"
HOST=${MM_HOST:-}   # (required by every mode but --scrub, which is local)
need_host() { [ -n "$HOST" ] || { echo "set MM_HOST (or MM_CONFIG), see docs/perf/macmini-test-ortami.md" >&2; exit 2; }; }
MM_DIR=${MM_DIR:-gokyuzu}
REMOTE=${MM_REMOTE:-macmini}
RESULTS=${MM_RESULTS:-$HOME/gokyuzu-perf-results}
LABEL=${MM_LABEL:-macmini}
case "$LABEL" in *[!A-Za-z0-9._-]*|'') echo "MM_LABEL: letters, digits, . _ - only" >&2; exit 2 ;; esac
HERE=$(cd "$(dirname "$0")" && pwd)
cd "$HERE/../.."

# Every file this script removes or writes is inside $RESULTS: a run id is one plain name (no '/', no '..'), a result
# directory must be a real directory (not a symlink) directly under $RESULTS' real path, and job.sh / meta.json must be
# regular files, not symlinks; anything else is refused with an error (exit 1) and left untouched.
results_root() { mkdir -p "$RESULTS" && (cd -P "$RESULTS" && pwd -P); }
valid_id() { case "$1" in ''|.*|*/*|*..*) return 1 ;; esac; case "$1" in *[!A-Za-z0-9._-]*) return 1 ;; esac; return 0; }
# $1: a path $RESULTS/<name>; true if it is a real directory whose real path is <real $RESULTS>/<name>
inside_results() {
  local root real
  root=$(results_root) || return 1
  [ -d "$1" ] && [ ! -L "$1" ] || return 1
  real=$(cd -P "$1" && pwd -P) || return 1
  [ "$real" = "$root/$(basename "$1")" ]
}
# a fetched result: no job.sh, meta.json with the label as host and a masked command (also for runs queued before
# remote_run.sh masked them on the mini, and results fetched before). Exit 1 if it refused or could not clean something.
scrub() {
  local rc=0
  inside_results "$1" || { echo "refused (not a directory inside $RESULTS): $1" >&2; return 1; }
  if [ -L "$1/job.sh" ] || { [ -e "$1/job.sh" ] && [ ! -f "$1/job.sh" ]; }; then echo "refused (job.sh is not a regular file): $1" >&2; rc=1
  elif [ -f "$1/job.sh" ]; then rm -f "$1/job.sh" || { echo "job.sh not removed: $1" >&2; rc=1; }; fi
  if [ -L "$1/meta.json" ] || { [ -e "$1/meta.json" ] && [ ! -f "$1/meta.json" ]; }; then echo "refused (meta.json is not a regular file): $1" >&2; return 1; fi
  [ -f "$1/meta.json" ] || return $rc
  node -e '
    const fs = require("fs"), f = process.argv[1], m = JSON.parse(fs.readFileSync(f, "utf8"));
    m.host = process.argv[2];
    if (m.command && !/^[A-Za-z0-9._-]* \[\d+ args, sha256 [0-9a-f]{12}\]$/.test(m.command)) {
      const w = m.command.trim().split(/\s+/), p = /=/.test(w[0]) ? "env" : require("path").basename(w[0]).replace(/[^A-Za-z0-9._-]/g, "_");
      m.command = p + " [" + (w.length - 1) + " args, sha256 " + require("crypto").createHash("sha256").update(m.command).digest("hex").slice(0, 12) + "]";
    }
    const t = f + ".tmp-" + process.pid; fs.writeFileSync(t, JSON.stringify(m, null, 1), { flag: "wx" }); fs.renameSync(t, f);' "$1/meta.json" "$LABEL" || { echo "meta.json not cleaned (not JSON?): $1" >&2; return 1; }
  return $rc
}
# a run id as this script makes it (<UTC yyyymmddThhmmssZ>-<sha12>)
run_id() { [[ "$1" =~ ^[0-9]{8}T[0-9]{6}Z-[0-9a-f]{12}$ ]]; }
# the job's exit code from a result (a regular file only: never read through a link the mini sent)
exit_of() { if [ -f "$1/exit" ] && [ ! -L "$1/exit" ]; then cat "$1/exit"; else echo '?'; fi; }
# (set -e is off inside fetch / scrub when the caller tests them: every step checks its own failure)
fetch() {
  { run_id "$1" && valid_id "$1"; } || { echo "not a run id: '$1' (<yyyymmddThhmmssZ>-<sha12>)" >&2; exit 2; }
  local d="$RESULTS/$1"
  [ -L "$d" ] && { echo "refused (a symlink): $d" >&2; exit 1; }
  mkdir -p "$d" || return 1
  inside_results "$d" || { echo "refused (not a directory inside $RESULTS): $d" >&2; exit 1; }
  rsync -a --exclude 'out/roots/' --exclude '/job.sh' "$HOST:results/$1/" "$d/" || { echo "rsync failed: $1" >&2; return 1; }
  local rc=0; scrub "$d" || rc=1
  echo "results: $d (exit $(exit_of "$d"))"
  return $rc
}

case "${1:-}" in
  --fetch) need_host; fetch "${2:-}" || exit 1; exit 0 ;;
  --scrub)
    rc=0
    [ -d "$RESULTS" ] || { echo "no $RESULTS"; exit 0; }
    for d in "$RESULTS"/*; do
      [ -e "$d" ] || [ -L "$d" ] || continue
      if [ -L "$d" ]; then echo "refused (a symlink): $d" >&2; rc=1; continue; fi
      [ -d "$d" ] || continue
      { [ -e "$d/meta.json" ] || [ -e "$d/job.sh" ] || [ -L "$d/meta.json" ] || [ -L "$d/job.sh" ]; } || continue
      scrub "$d" || rc=1
    done
    echo "scrubbed $RESULTS$([ $rc = 0 ] || echo ' (with errors, see above)')"; exit $rc ;;
  --status) need_host; ssh "$HOST" '~/bin/mm-queue status'; exit 0 ;;
  --install) need_host; ssh "$HOST" 'mkdir -p ~/bin && cat > ~/bin/mm-queue && chmod +x ~/bin/mm-queue' < "$HERE/mm-queue.sh"; echo "installed ~/bin/mm-queue on $HOST"; exit 0 ;;
  ''|-h|--help) sed -n '2,21p' "$0"; exit 2 ;;
esac

need_host
git remote get-url "$REMOTE" >/dev/null 2>&1 || { echo "no git remote '$REMOTE' (see docs/perf/macmini-test-ortami.md)" >&2; exit 2; }
SHA=$(git rev-parse --verify "$1^{commit}"); shift
DETACH=0; PLAN=''; CMD=''; CMDTAG=''
if [ "${1:-}" = "--" ]; then
  shift; args=(); for a in "$@"; do [ "$a" = "--detach" ] && DETACH=1 || args+=("$a"); done
  CMD=$(printf '%q ' "${args[@]}")
  # what meta.json records: the program and a digest, never the arguments (paths, tokens)
  CMDTAG=$(node -e 'const a=process.argv.slice(2);const p=/=/.test(a[0]||"")?"env":require("path").basename(a[0]||"").replace(/[^A-Za-z0-9._-]/g,"_");console.log(p+" ["+(a.length-1)+" args, sha256 "+require("crypto").createHash("sha256").update(process.argv[1]).digest("hex").slice(0,12)+"]")' "$CMD" "${args[@]}")
else
  PLAN=$(cd "$(dirname "$1")" && pwd)/$(basename "$1"); shift
  [ "${1:-}" = "--detach" ] && DETACH=1
fi
[ -n "$PLAN$CMD" ] || { echo "need a plan or -- <command>" >&2; exit 2; }

# commits to send: the run's, and for a plan every side's commit
COMMITS=("$SHA")
if [ -n "$PLAN" ]; then
  while read -r c; do [ -n "$c" ] && COMMITS+=("$(git rev-parse --verify "$c^{commit}")"); done < <(node -e '
    const p = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
    for (const a of p.arms || []) for (const s of [a.A, a.B]) if (s && s.commit) console.log(s.commit);' "$PLAN")
fi
REFS=(); for c in $(printf '%s\n' "${COMMITS[@]}" | sort -u); do REFS+=("$c:refs/mm/$c"); done
git push --quiet "$REMOTE" "${REFS[@]}"

ID=$(date -u +%Y%m%dT%H%M%SZ)-${SHA:0:12}
ssh "$HOST" "mkdir -p ~/results/$ID"
[ -n "$PLAN" ] && scp -q "$PLAN" "$HOST:results/$ID/plan.json"
# the job, run by mm-queue on the mini
ssh "$HOST" "cat > ~/results/$ID/job.sh" <<EOF
#!/bin/zsh
set -u
export PATH=/opt/homebrew/bin:\$PATH
SHA=$SHA; ID=$ID; M=\$HOME/$MM_DIR; R=\$HOME/results/\$ID; WT=\$HOME/runs/\$SHA
meta() { /opt/homebrew/bin/node -e 'const fs=require("fs");const f=process.argv[1];const m=fs.existsSync(f)?JSON.parse(fs.readFileSync(f)):{};Object.assign(m,JSON.parse(process.argv[2]));fs.writeFileSync(f,JSON.stringify(m,null,1))' \$R/meta.json "\$1"; }
meta '{"sha":"$SHA","id":"$ID","plan":$([ -n "$PLAN" ] && echo "\"$(basename "$PLAN")\"" || echo null),"command":$(node -e 'console.log(JSON.stringify(process.argv[1]))' "$CMDTAG"),"host":"$LABEL","node":"'\$(node -v)'","queued":"$(date -u +%FT%TZ)"}'
cd \$M
[ -d \$WT ] || git worktree add --quiet --detach \$WT \$SHA || { echo 9 > \$R/exit; exit 9; }
cd \$WT
git reset --quiet --hard \$SHA && git clean -qfdx -e node_modules -e .cache -e assets -e renders
[ "\$(git rev-parse HEAD)" = "\$SHA" ] || { echo "worktree not at \$SHA"; echo 9 > \$R/exit; exit 9; }
ln -sfn \$M/node_modules node_modules
mkdir -p .cache; ln -sfn \$M/.cache/assets .cache/assets
for d in assets renders; do [ -d \$M/\$d ] && ln -sfn \$M/\$d \$d; done
meta '{"start":"'\$(date -u +%FT%TZ)'"}'
if [ -f \$R/plan.json ]; then
  PERF_OUT=\$R/out node tools/perf/ab.mjs --config \$R/plan.json; rc=\$?
  for j in \$R/out/*.jsonl(N); do node tools/perf/ab-report.mjs \$j >> \$R/report.md 2>&1; done
else
  $CMD; rc=\$?
fi
meta '{"end":"'\$(date -u +%FT%TZ)'","exit":'\$rc'}'
echo \$rc > \$R/exit
exit \$rc
EOF
ssh "$HOST" "cd ~/results/$ID && nohup ~/bin/mm-queue run $ID /bin/zsh job.sh > run.log 2>&1 < /dev/null & echo queued $ID; ~/bin/mm-queue status"
if [ $DETACH = 1 ]; then echo "detached: tools/perf/remote_run.sh --fetch $ID"; exit 0; fi
until ssh -o ConnectTimeout=15 "$HOST" "test -f ~/results/$ID/exit" 2>/dev/null; do sleep 30; done
fetch "$ID"
e=$(exit_of "$RESULTS/$ID"); case "$e" in ''|*[!0-9]*) exit 1 ;; *) exit "$e" ;; esac
