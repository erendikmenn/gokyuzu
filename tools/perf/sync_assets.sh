#!/bin/bash
# One-way copy of game assets that are not in git, this Mac -> the Mac mini test machine (docs/perf/macmini-test-ortami.md).
# The mini's ~/$MM_DIR/.cache/assets is the single full copy; this adds what was built or fetched here since.
#
#   tools/perf/sync_assets.sh [--dry] [<checkout or worktree> ...]     default: this checkout
#
# Per source: <src>/.cache/assets/ -> mini ~/$MM_DIR/.cache/assets/ (site files fetched here, with their .meta.json
# versions), and <src>/assets/, <src>/renders/ (built here, e.g. map tiles, _ty landmarks; not yet on the site) ->
# mini ~/$MM_DIR/assets/, ~/$MM_DIR/renders/ (local files always win in tools/serve.mjs; remote_run.sh links them into
# every run's worktree; NOT into tools/perf/ab.mjs's exported roots, which link only .cache/assets). Additive only: never deletes on the mini. Excluded: secrets and local config (.local/,
# *.env, .env*, deploy*), partial downloads (*.part), tool caches (_cache/), .DS_Store.
# Do not run while a measurement is running on the mini (tools/perf/remote_run.sh --status).
set -euo pipefail
# host and repo directory of the test machine: from the environment or the local, uncommitted config file
# ${MM_CONFIG:-~/.config/gokyuzu/macmini.env} (MM_HOST=<ssh host>, MM_DIR=<repo dir on it, relative to its home>)
[ -f "${MM_CONFIG:-$HOME/.config/gokyuzu/macmini.env}" ] && . "${MM_CONFIG:-$HOME/.config/gokyuzu/macmini.env}"
HOST=${MM_HOST:?set MM_HOST (or MM_CONFIG), see docs/perf/macmini-test-ortami.md}
MM_DIR=${MM_DIR:-gokyuzu}
DRY=(); [ "${1:-}" = "--dry" ] && { DRY=(--dry-run); shift; }
SRCS=("$@"); [ ${#SRCS[@]} -gt 0 ] || SRCS=("$(cd "$(dirname "$0")/../.." && pwd)")
EXCL=(--exclude '.local/' --exclude '*.env' --exclude '.env*' --exclude 'deploy*' --exclude '*.part' --exclude '_cache/' --exclude '.DS_Store')
if ssh "$HOST" 'test -d ~/queue/lock' 2>/dev/null; then echo "the mini is running a job ($(ssh "$HOST" 'cat ~/queue/lock/info')): not copying now" >&2; exit 3; fi
for s in "${SRCS[@]}"; do
  [ -d "$s/.cache/assets" ] && rsync -a --itemize-changes ${DRY[@]+"${DRY[@]}"} "${EXCL[@]}" "$s/.cache/assets/" "$HOST:$MM_DIR/.cache/assets/" | grep -v '/$' | sed "s#^#$s .cache/assets: #" || true
  for d in assets renders; do
    [ -d "$s/$d" ] && rsync -a --itemize-changes ${DRY[@]+"${DRY[@]}"} "${EXCL[@]}" "$s/$d/" "$HOST:$MM_DIR/$d/" | grep -v '/$' | sed "s#^#$s $d: #" || true
  done
done
