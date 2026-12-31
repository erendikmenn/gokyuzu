#!/bin/bash
# Staging (SITE_STAGING in the deploy config, tools/deploy/deploy.env.example) is only reachable from allow-listed IPv4 addresses.
# The lists live outside the repo: ~/.config/gokyuzu/staging_ips (one IP per line, added by hand) and staging_home_ip (the home's
# address of today, kept by --home).
# Usage: tools/deploy/staging_access.sh             → lets this computer's current public IP in, in place of the one it added before
#                                                     (kept in ~/.config/gokyuzu/staging_my_ip); no other address changes. Since 27
#                                                     December 2026 the published function also carries the private bridge: only its
#                                                     ALLOW line is edited, and the function before is kept in ~/.config/gokyuzu/backups.
#                                                     Without the bridge the address is added to staging_ips and stays there.
#        tools/deploy/staging_access.sh --list      → shows the allow list
#        tools/deploy/staging_access.sh --page      → publish only the winter 403 and keep it for subsequent IP updates
#        tools/deploy/staging_access.sh --plain     → restore the text 403; neither option adds the current IP
#        tools/deploy/staging_access.sh --home      → asks a machine that is always at home (HOME_HOST, over Tailscale, whose names never
#                                                     change) for the home's public IP; if it is a new one, it takes the old one's place.
#                                                     Nothing is written while it is the same or the machine does not answer.
#        tools/deploy/staging_access.sh --install   → runs --home every 3 minutes on this Mac (launchd; a copy in ~/.config/gokyuzu/bin,
#                                                     since background jobs may not read ~/Documents). Run it again after changing this file.
#        tools/deploy/staging_access.sh --uninstall → stops that
set -euo pipefail
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
. "$(dirname "$0")/config.sh"
cfg_profile AWS_PROFILE AWS_PROFILE_DEPLOY gokyuzu-deploy; export AWS_PROFILE   # least-privilege IAM user (not root)
DIR=~/.config/gokyuzu; LIST=$DIR/staging_ips; HOME_IP=$DIR/staging_home_ip; MY_IP=$DIR/staging_my_ip
FN=gokyuzu-staging-ip-allow
PAGE_FILE=$DIR/staging-page.js
HOME_HOST="${STAGING_HOME_HOST:-mehmet-mac-mini}"
JOB=com.gokyuzu.staging-home-ip; PLIST=~/Library/LaunchAgents/$JOB.plist; LOG=~/Library/Logs/gokyuzu-staging-ip.log
mkdir -p "$DIR"; touch "$LIST"; chmod 600 "$LIST"

# a public IPv4 address and nothing else (no private, carrier or Tailscale range, no error page)
public_ip() {
  [[ "$1" =~ ^([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})$ ]] || return 1
  local a=$((10#${BASH_REMATCH[1]})) b=$((10#${BASH_REMATCH[2]})) c=$((10#${BASH_REMATCH[3]})) d=$((10#${BASH_REMATCH[4]}))
  (( a > 0 && a < 224 && b < 256 && c < 256 && d < 256 && a != 10 && a != 127 )) || return 1
  (( !(a == 100 && b >= 64 && b < 128) && !(a == 172 && b >= 16 && b < 32) && !(a == 192 && b == 168) && !(a == 169 && b == 254) ))
}

all_ips() { { cat "$LIST" "$1" 2>/dev/null || true; } | { grep -E '^[0-9.]+$' || true; } | sort -u; }

# The published function's own description, or the draft's when nothing is published. No function at all: this script may write one.
# Any other failure is an error, so a lost answer never passes for a gate that may be replaced.
OURS='Gokyuzu staging IP allow-list'
live_policy() {
  local stage error
  for stage in LIVE DEVELOPMENT; do
    ! aws cloudfront describe-function --name "$FN" --stage $stage --query FunctionSummary.FunctionConfig.Comment --output text 2>/dev/null || return 0
    error=$(aws cloudfront describe-function --name "$FN" --stage $stage 2>&1 >/dev/null) || true
    [[ "$error" == *NoSuchFunctionExists* ]] || return 1
  done
  echo "$OURS"
}
# Whatever this script did not write itself is taken for the bridge, so a new description of it can never open the way to replacing it.
is_bridge() { [ "$1" != "$OURS" ]; }
plain_gate() {
  local policy
  policy=$(live_policy) || { echo 'Staging kapısı okunamadı.' >&2; return 1; }
  ! is_bridge "$policy" || { echo 'Kapıda özel adresin köprüsü var. IP listesi yayımlanmadı.' >&2; return 1; }
}

# swap_mine <new ip>: in the published function's ALLOW line, the new address in, the ones noted in MY_IP out. The rest of the function
# stays byte for byte. MY_IP holds every address this command has put in and not yet taken out: the new one is noted before AWS hears of
# it, so a run that stops half way forgets none. An address that was there already is not noted and is never taken out later. Tried on
# the development stage first: the new address passes, an unknown one gets 403.
swap_mine() (
  set -e; umask 077
  rm -rf "$DIR"/.gate.*   # (a killed run; this one holds the lock)
  W=$(mktemp -d "$DIR/.gate.XXXXXXXX"); draft=; old=$(grep -E '^[0-9.]+$' "$MY_IP" 2>/dev/null || true)
  fetch() { aws cloudfront get-function --name "$FN" --stage "$1" "$W/$2" >/dev/null; }
  draft_tag() { aws cloudfront describe-function --name "$FN" --stage DEVELOPMENT --query ETag --output text; }
  update() { aws cloudfront update-function --name "$FN" --if-match "$etag" --function-config "file://$W/config.json" --function-code "fileb://$W/$1" --query ETag --output text; }
  note() { if [ -n "$1" ]; then echo "$1" > "$MY_IP.new"; mv "$MY_IP.new" "$MY_IP"; else rm -f "$MY_IP"; fi; }
  # After a refusal, a lost answer or Ctrl-C: see what AWS has, and leave no draft behind, which would stop every later run.
  settle() {
    etag=$(draft_tag) && fetch DEVELOPMENT dev.js && fetch LIVE out.js || return 1
    if cmp -s "$W/out.js" "$W/next.js"; then note "$mine"; [ $code = 130 ] || code=0; return 0; fi   # (published after all)
    ! cmp -s "$W/dev.js" "$W/next.js" || update live.js >/dev/null || return 1
    note "$old"; echo "Yayımlanmadı, kapı eskisi gibi." >&2
  }
  leave() {
    local code=$?
    set +e; trap '' INT TERM HUP PIPE   # (a closed terminal takes no more words)
    if [ -n "$draft" ]; then settle || echo "Kapının taslağı geri alınamamış olabilir. Önceki kapı: $DIR/backups/staging-ip-allow-$stamp.js" >&2; fi
    rm -rf "$W"; exit $code
  }
  trap leave EXIT; trap 'exit 130' INT TERM HUP PIPE
  etag=$(draft_tag); fetch DEVELOPMENT dev.js; fetch LIVE live.js
  cmp -s "$W/dev.js" "$W/live.js" || { echo "Kapının yayımlanmamış bir değişikliği var, dokunulmadı." >&2; exit 1; }
  aws cloudfront describe-function --name "$FN" --stage LIVE --query FunctionSummary.FunctionConfig --output json > "$W/config.json"
  python3 -I - "$W" "$1" "$old" <<'PY'
import json, re, sys
d, new, old = sys.argv[1], sys.argv[2], sys.argv[3].split()
code = open(d + '/live.js', newline='', encoding='utf-8').read()
lines = list(re.finditer(r'^var ALLOW = (\[[^\]\n]*\]);', code, re.M))
if len(lines) != 1: sys.exit('Kapıda tek bir ALLOW satırı bulunamadı, dokunulmadı.')
try: allow = json.loads(lines[0][1])
except ValueError: sys.exit('Kapının ALLOW satırı okunamadı, dokunulmadı.')
after = [ip for ip in allow if ip == new or ip not in old]
if new not in after: after.append(new)
open(d + '/mine', 'w').write(new if new in old or new not in allow else '')
if after != allow: code = code[:lines[0].start(1)] + json.dumps(after) + code[lines[0].end(1):]
if len(code.encode()) > 10240: sys.exit('CloudFront Function 10 KB sınırını aşıyor, yayımlanmadı.')
open(d + '/next.js', 'w', newline='', encoding='utf-8').write(code)
for name, ip in (('me', new), ('other', '203.0.113.9')):
    json.dump({'version': '1.0', 'context': {'eventType': 'viewer-request'}, 'viewer': {'ip': ip}, 'request': {'method': 'GET',
      'uri': '/build.json', 'querystring': {}, 'headers': {}, 'cookies': {}}}, open(d + '/' + name + '.json', 'w'))
PY
  mine=$(cat "$W/mine")
  if cmp -s "$W/live.js" "$W/next.js"; then note "$mine"; exit 0; fi
  mkdir -p "$DIR/backups"; stamp=$(date +%Y%m%dT%H%M%S)
  cp "$W/live.js" "$DIR/backups/staging-ip-allow-$stamp.js"; cp "$W/config.json" "$DIR/backups/staging-ip-allow-$stamp.config.json"
  note "$(printf '%s\n' $old $mine | sort -u)"; draft=1
  etag=$(update next.js)
  try() { aws cloudfront test-function --name "$FN" --if-match "$etag" --stage DEVELOPMENT --event-object "fileb://$W/$1.json" --query TestResult.FunctionOutput --output text; }
  me=$(try me); other=$(try other)
  [[ "$me" == *'"uri":"/build.json"'* && "$other" == *'"statusCode":403'* ]] || { echo "Deneme tutmadı." >&2; exit 1; }
  aws cloudfront publish-function --name "$FN" --if-match "$etag" >/dev/null
  draft=; note "$mine"
)

# publish <home file> [page file]: never put the IP list in the public files.
publish() {
  plain_gate || return 1
  local ips code etag page=${2:-$PAGE_FILE}
  ips=$(all_ips "$1" | sed "s/.*/'&'/" | paste -sd, -)
  [ -n "$ips" ] || return 1   # (never publish an empty list)
  code=$(mktemp)
  cat > "$code" <<JS
// Generated by tools/deploy/staging_access.sh — do not edit in the console.
var ALLOW = [$ips];
JS
  if [ -s "$page" ]; then
    cat "$page" >> "$code" || { rm -f "$code"; return 1; }
  else
    echo 'var PAGE = null;' >> "$code"
  fi
  cat >> "$code" <<'JS'
function handler(event) {
  var req = event.request;
  if (ALLOW.indexOf(event.viewer.ip) !== -1) return req;
  if (PAGE && (req.method === 'GET' || req.method === 'HEAD') &&
      PAGE.art.indexOf(req.uri) !== -1 && Object.keys(req.querystring).length === 0) return req;
  var response = { statusCode: 403, statusDescription: 'Forbidden',
    headers: {
      'content-type': { value: (PAGE ? 'text/html' : 'text/plain') + '; charset=utf-8' },
      'cache-control': { value: 'no-store' },
      'x-robots-tag': { value: 'noindex, nofollow' },
      'referrer-policy': { value: 'no-referrer' },
      'x-content-type-options': { value: 'nosniff' },
      'content-security-policy': { value: "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'" }
    }};
  if (req.method !== 'HEAD') response.body = { encoding: 'text',
    data: PAGE ? PAGE.html : 'Bu test ortamina yalnizca yetkili IP adreslerinden erisilebilir.' };
  return response;
}
JS
  if [ "$(wc -c < "$code")" -gt 10240 ]; then
    echo "CloudFront Function 10 KB sınırını aşıyor, yayınlanmadı." >&2
    rm -f "$code"; return 1
  fi
  if etag=$(aws cloudfront describe-function --name $FN --query ETag --output text 2>/dev/null); then
    etag=$(aws cloudfront update-function --name $FN --if-match "$etag" --function-config "Comment=$OURS,Runtime=cloudfront-js-2.0" --function-code "fileb://$code" --query ETag --output text) || { rm -f "$code"; return 1; }
  elif aws cloudfront list-functions --query "FunctionList.Items[?Name=='$FN'].Name" --output text 2>/dev/null | grep -qx "$FN"; then
    rm -f "$code"; return 1
  else
    etag=$(aws cloudfront create-function --name $FN --function-config "Comment=$OURS,Runtime=cloudfront-js-2.0" --function-code "fileb://$code" --query ETag --output text) || { rm -f "$code"; return 1; }
  fi
  rm -f "$code"
  aws cloudfront publish-function --name $FN --if-match "$etag" >/dev/null
}

lock_gate() {
  LOCK=${TMPDIR:-/tmp}/$JOB.lock   # a killed process can leave an old lock
  [ -z "$(find "$LOCK" -maxdepth 0 -mmin +10 2>/dev/null)" ] || rmdir "$LOCK"
  mkdir "$LOCK" 2>/dev/null || return 1
  trap 'rmdir "$LOCK"' EXIT
}

case "${1:-}" in
  --list) all_ips "$HOME_IP"; exit 0 ;;
  --page|--plain)
    lock_gate || { echo "Staging listesi güncelleniyor, tekrar deneyin." >&2; exit 1; }
    if [ "$1" = "--plain" ]; then
      publish "$HOME_IP" /dev/null
      rm -f "$PAGE_FILE"
    else
      plain_gate || exit 1   # (before anything is uploaded)
      cfg_set BUCKET S3_BUCKET_STAGING
      OUT=$(mktemp -d "$DIR/.winter.XXXXXXXX")
      trap 'rm -rf "$OUT"; rmdir "$LOCK"' EXIT
      node "$(dirname "$0")/winter/build.mjs" "$OUT"
      for file in "$OUT"/js/*; do
        case "$file" in
          *.js) mime='text/javascript; charset=utf-8' ;;
          *.webp) mime=image/webp ;;
          *) exit 1 ;;
        esac
        aws s3 cp "$file" "s3://$BUCKET/js/${file##*/}" --only-show-errors --content-type "$mime" --cache-control "public, max-age=31536000, immutable"
      done
      test -s "$OUT/page.js"
      publish "$HOME_IP" "$OUT/page.js"
      # launchd can use this copy without access to Documents, node or a browser.
      mv "$OUT/page.js" "$PAGE_FILE"
    fi
    echo "Staging 403 ekranı güncellendi."; exit 0 ;;
  --home)
    say() { echo "$(date '+%Y-%m-%d %H:%M:%S') $*"; }
    lock_gate || exit 0
    NOW=$(ssh -n -o BatchMode=yes -o ConnectTimeout=8 "$HOME_HOST" 'curl -s -4 --max-time 8 https://checkip.amazonaws.com' 2>/dev/null | tr -d '[:space:]') || exit 0
    public_ip "$NOW" || exit 0
    [ "$NOW" != "$(cat "$HOME_IP" 2>/dev/null)" ] || exit 0
    (umask 077; echo "$NOW" > "$HOME_IP.new")
    if publish "$HOME_IP.new"; then mv "$HOME_IP.new" "$HOME_IP"; say "evin IP'si değişti, staging listesi güncellendi"; else rm -f "$HOME_IP.new"; say "evin IP'si değişti ama liste güncellenemedi, yeniden denenecek"; exit 1; fi
    exit 0 ;;
  --install)
    mkdir -p "$DIR/bin" ~/Library/LaunchAgents ~/Library/Logs
    cp "$0" "$(dirname "$0")/config.sh" "$DIR/bin/"; chmod 700 "$DIR/bin/staging_access.sh"
    cat > "$PLIST" <<XML
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$JOB</string>
  <key>ProgramArguments</key><array><string>/bin/bash</string><string>$DIR/bin/staging_access.sh</string><string>--home</string></array>
  <key>StartInterval</key><integer>180</integer>
  <key>RunAtLoad</key><true/>
  <key>ProcessType</key><string>Background</string>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict></plist>
XML
    launchctl bootout "gui/$(id -u)/$JOB" 2>/dev/null || true
    launchctl bootstrap "gui/$(id -u)" "$PLIST"
    echo "Kuruldu: evin IP'si 3 dakikada bir sorulacak ($HOME_HOST). Kayıt: $LOG"; exit 0 ;;
  --uninstall) launchctl bootout "gui/$(id -u)/$JOB" 2>/dev/null || true; rm -f "$PLIST"; echo "Kaldırıldı."; exit 0 ;;
  "") ;;
  *) echo "Bilinmeyen seçenek: $1" >&2; exit 2 ;;
esac

ME=$(curl -s -4 https://checkip.amazonaws.com | tr -d '[:space:]') || true
public_ip "$ME" || { echo "Genel IP öğrenilemedi, liste değişmedi." >&2; exit 1; }
POLICY=$(live_policy) || { echo "Staging kapısı okunamadı, liste değişmedi." >&2; exit 1; }
if is_bridge "$POLICY"; then
  lock_gate || { echo "Staging listesi güncelleniyor, tekrar deneyin." >&2; exit 1; }
  trap : INT TERM HUP PIPE   # (the lock stays until swap_mine has cleaned up)
  swap_mine "$ME"
  echo "Staging bu bilgisayara açık: $ME (yeni bir adresse bir dakika içinde geçerli olur)"
  exit 0
fi
grep -qx "$ME" "$LIST" || echo "$ME" >> "$LIST"
publish "$HOME_IP"
echo "Staging erişimi güncellendi: $(all_ips "$HOME_IP" | wc -l | tr -d ' ') IP izinli (sizinki: $ME)"
