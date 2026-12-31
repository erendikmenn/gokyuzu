#!/bin/bash
# Publish the game (AWS S3 + CloudFront; production behind the Cloudflare proxy, staging DNS only).
#   tools/deploy/deploy.sh staging --replace-all → SITE_STAGING (IP allow-list, any branch); deletes what the local disk lacks.
#                                             The staging site is published with tools/deploy/staging_add.mjs instead.
#   tools/deploy/deploy.sh production [--yes] → SITE_PRODUCTION (only from a clean `main`, asks for confirmation, tags the release)
#   tools/deploy/deploy.sh --check-config     → checks the deploy config and exits (key names only, no values, no AWS calls)
# Buckets, distribution ids, the Cloudflare zone and the site URLs come from the local, never-committed deploy config
# ~/.config/gokyuzu/deploy.env (or $GOKYUZU_DEPLOY_ENV; template and rules: tools/deploy/deploy.env.example).
# Needs: the ~/.aws/credentials profile AWS_PROFILE_DEPLOY (default "gokyuzu-deploy": IAM user gokyuzu-deployer, least privilege)
set -euo pipefail
cd "$(dirname "$0")/../.."
. tools/deploy/config.sh
if [ "${1:-}" = "--check-config" ]; then
  cfg_check S3_BUCKET_STAGING CF_DIST_STAGING SITE_STAGING S3_BUCKET_PRODUCTION CF_DIST_PRODUCTION SITE_PRODUCTION CLOUDFLARE_ZONE_ID
  exit 0
fi
cfg_profile AWS_PROFILE AWS_PROFILE_DEPLOY gokyuzu-deploy; export AWS_PROFILE   # least-privilege IAM user (not root)
TARGET="${1:-}"; YES="${2:-}"
case "$TARGET" in
  staging)
    [ "$YES" = "--replace-all" ] || { echo "Deneme sitesine tools/deploy/staging_add.mjs ile çıkılır: bu betik yerelde olmayan dosyaları siler, dünya haritası ve A350 olmadan derler. Yine de istersen: deploy.sh staging --replace-all"; exit 1; }
    cfg_set S3 S3_BUCKET_STAGING; cfg_set DIST_ID CF_DIST_STAGING; cfg_set URL SITE_STAGING; BUCKET="s3://$S3" ;;
  production)
    cfg_set S3 S3_BUCKET_PRODUCTION; cfg_set DIST_ID CF_DIST_PRODUCTION; cfg_set URL SITE_PRODUCTION; BUCKET="s3://$S3"
    cfg_set CF_ZONE CLOUDFLARE_ZONE_ID; HOST="${URL#https://}"
    [ "$(git branch --show-current)" = "main" ] || { echo "Canlıya yalnızca 'main' dalından çıkılır (şu an: $(git branch --show-current))."; exit 1; }
    [ -z "$(git status --porcelain)" ] || { echo "Commit edilmemiş değişiklikler var; canlıya çıkılmadı."; exit 1; }
    if [ "$YES" != "--yes" ]; then read -r -p "$HOST CANLI yayına çıkılsın mı? Onaylamak için 'evet' yaz: " a; [ "$a" = "evet" ] || { echo "İptal."; exit 1; }; fi ;;
  *) echo "Kullanım: tools/deploy/deploy.sh staging --replace-all | production [--yes] | --check-config"; exit 2 ;;
esac
node tools/make_gallery.mjs >/dev/null
# KTX2 textures (tools/assets): a GLB re-exported from Blender must be converted before it ships (phones would get a stale
# .phone.glb, desktops an uncompressed texture); the check covers the aircraft and every map's airports / landmarks
# (assets/sf, assets/ist: tools/assets/lib/policy.mjs FAMILIES). One-time setup on a new machine: node tools/assets/setup.mjs
node tools/assets/textures.mjs --check || { echo "Önce: node tools/assets/textures.mjs (KTX2 dönüşümü güncel değil)"; exit 1; }
# the WASM flight core (?fdm=wasm, docs/arch/rust-core.md): cargo rebuilds it when the Rust sources changed (build_dist.mjs
# refuses a missing or stale one for a deploy; rustup from Homebrew if cargo is not on PATH)
( cd rust && PATH="$PATH:$(brew --prefix rustup 2>/dev/null)/bin" cargo build --quiet --locked --profile wasm --target wasm32-unknown-unknown -p gokyuzu-wasm --features host-math ) || { echo "Önce: WASM uçuş çekirdeği derlenemedi (rust/, cargo)"; exit 1; }
DEPLOY_TARGET="$TARGET" node tools/deploy/build_dist.mjs --gallery
# node_modules/: only three's Draco/Basis decoders are files now (three itself is in the JS bundle). The unbundled modules of
# the pre-bundle site (three/build, the rest of three/examples/jsm) stay for pages opened before; prune_js.mjs removes them.
aws s3 sync dist/node_modules $BUCKET/node_modules --delete --only-show-errors --cache-control "public, max-age=604800" \
  --exclude "three/build/*" --exclude "three/examples/jsm/*" --include "three/examples/jsm/libs/draco/*" --include "three/examples/jsm/libs/basis/*"
# Game files are requested as <file>?v=<hash of its directory> (CONTRACTS-SF.md §9, the version map in the page), so a
# changed file gets a new URL and no browser keeps an old copy. They still get 1 day, not a year + immutable: S3 and
# CloudFront send one Cache-Control per object whatever the query string (CloudFront's cache key leaves the query out,
# too), some requests stay unversioned (render gallery, dev pages), a player who loaded the old version map just before a
# deploy fetches new bytes under old ?v= URLs while the sync runs, and rollback.py brings old hashes back. One day of
# freshness bounds all of these. Past that day a copy may still be used for 30 days while the browser revalidates it in
# the background (stale-while-revalidate; Chrome 75, Firefox 68, Safari 14): a returning player starts from the cache
# instead of waiting for one conditional request per file before the first frame (desktop, 4G: 264 revalidations, 5.1 s
# instead of 2.1 s from the menu click); a copy that did change is replaced for the next start, so each case above lasts
# at most one page load longer than before.
ASSET_CC="public, max-age=86400, stale-while-revalidate=2592000"
# The terrain height packs sf/terrain/h/<L>.bin (range requests) are no longer published: the game reads hz/ (small
# cacheable files). The copies already in the bucket stay for pages loaded before the switch; once no such page can be
# open any more (a week), remove them with `aws s3 rm $BUCKET/assets/sf/terrain/h --recursive`, then drop this exclude
# and the Cloudflare cache-bypass rule for /assets/sf/terrain/h/.
aws s3 sync dist/assets $BUCKET/assets --delete --only-show-errors --exclude "versions.json" --exclude "sf/terrain/h/*" --exclude ".cache-policy" --cache-control "$ASSET_CC"
# manifests/indexes: 5 minutes of freshness (the version map aside, every one is versioned like its directory's other
# files), then the same background revalidation; re-set on every deploy with their JSON content type
JSON_CC="public, max-age=300, stale-while-revalidate=2592000"
aws s3 cp $BUCKET/assets $BUCKET/assets --recursive --exclude "*" --include "*.json" --exclude "versions.json" --metadata-directive REPLACE --cache-control "$JSON_CC" --content-type "application/json" --only-show-errors
aws s3 sync dist/renders $BUCKET/renders --delete --only-show-errors --cache-control "$ASSET_CC"
# the sounds that come with the code: asked for with the hash of their content, like the assets
for d in loops voices; do aws s3 sync dist/src/audio/$d $BUCKET/src/audio/$d --delete --only-show-errors --cache-control "$ASSET_CC"; done
# The sync goes by size and time: a changed file as long as the old one, with an older time than the object, is skipped
# (24 December 2026: 49 of 640 on staging, San Francisco's airport did not load). So compare the content, and upload what
# differs before the version map names it.
ASSET_CC="$ASSET_CC" JSON_CC="$JSON_CC" python3 tools/deploy/same_content.py "$S3" dist --fix assets renders src/audio/loops src/audio/voices || { echo "İçerik denetimi: yüklenemeyen dosya var, sayfalar yenilenmedi."; exit 1; }
# The sync uploads changed files only: the files it skips keep the Cache-Control they were uploaded with. When the policy
# above changes (its text is kept in the bucket, assets/.cache-policy), every other asset / render object is copied onto
# itself once with the new header, per file type with the content type it already has (a copy that replaces metadata
# must name the type, S3 would store binary/octet-stream otherwise). About 50,000 objects, a few minutes, once.
if [ "$(aws s3 cp "$BUCKET/assets/.cache-policy" - 2>/dev/null || true)" != "$ASSET_CC" ]; then
  echo "Önbellek başlıkları yenileniyor (bir kerelik, birkaç dakika)…"
  for prefix in assets renders; do
    for ext in $(cd dist && find "$prefix" -type f ! -name "*.json" | sed -n 's/.*\.\([A-Za-z0-9]*\)$/\1/p' | sort -u); do
      key=$(cd dist && find "$prefix" -type f -name "*.$ext" ! -name "*.json" ! -path "*/sf/terrain/h/*" -print -quit)   # (not | head: SIGPIPE under pipefail)
      ct=$(aws s3api head-object --bucket "$S3" --key "$key" --query ContentType --output text 2>/dev/null) || { echo "UYARI: $key okunamadı, .$ext atlandı"; continue; }
      aws s3 cp "$BUCKET/$prefix" "$BUCKET/$prefix" --recursive --exclude "*" --include "*.$ext" --exclude "sf/terrain/h/*" --exclude "*.json" \
        --metadata-directive REPLACE --cache-control "$ASSET_CC" --content-type "$ct" --only-show-errors
    done
  done
  printf '%s' "$ASSET_CC" | aws s3 cp - "$BUCKET/assets/.cache-policy" --cache-control "no-store" --content-type "text/plain" --only-show-errors
fi
# the version map goes up only after every file it points to (nobody gets a new ?v= URL before its file is there);
# short-lived. The game reads the copy inside its page (build_dist.mjs), which goes up last of all; this file serves
# pages opened before that and tools
aws s3 cp dist/assets/versions.json $BUCKET/assets/versions.json --only-show-errors --cache-control "public, max-age=300" --content-type "application/json"
# JavaScript (tools/build/bundle.mjs): chunk names carry their content hash, so a year + immutable (no revalidation), and
# uploaded before the pages that name them. Never --delete here: pages opened before this deploy still import their
# lazy chunks (aircraft, sounds) from their own build; prune_js.mjs below removes chunks no open page can need.
# Source maps (*.map) are never uploaded (kept locally: dist/js and node_modules/.cache/gokyuzu/sourcemaps/).
aws s3 sync dist/js $BUCKET/js --size-only --only-show-errors --exclude "*.map" --exclude "*.wasm" --cache-control "public, max-age=31536000, immutable" --content-type "text/javascript; charset=utf-8"
# the WASM flight core (?fdm=wasm), content-hashed in js/ like the chunks, with its own type
aws s3 sync dist/js $BUCKET/js --size-only --only-show-errors --exclude "*" --include "*.wasm" --cache-control "public, max-age=31536000, immutable" --content-type "application/wasm"
# the rest (pages, build.json, icons, fonts/images under src/, data/): 5 min; the unbundled src/**/*.js of the pre-bundle
# site is left to prune_js.mjs
aws s3 sync dist $BUCKET --delete --only-show-errors --exclude "assets/*" --exclude "node_modules/*" --exclude "renders/*" --exclude "js/*" --exclude "src/*.js" --exclude "src/audio/loops/*" --exclude "src/audio/voices/*" --exclude "*.map" --cache-control "public, max-age=300"
# pages last and never cached without revalidation: a page names the hashed chunks of exactly its own build, so a
# reload always gets the current build in one piece (no mix of old and new modules)
aws s3 cp dist $BUCKET --recursive --exclude "*" --include "*.html" --only-show-errors --cache-control "no-cache" --content-type "text/html; charset=utf-8"
node tools/build/prune_js.mjs $BUCKET
INV_ID=$(aws cloudfront create-invalidation --distribution-id $DIST_ID --paths "/*" --query "Invalidation.Id" --output text)
if [ "$TARGET" = "production" ]; then
  # the production host sits behind the Cloudflare proxy: once CloudFront serves the new files, drop Cloudflare's copies
  # too (purging earlier would let Cloudflare re-fetch old files from CloudFront edges that are still invalidating)
  echo "CloudFront tazeleniyor, ardından Cloudflare önbelleği temizlenecek…"
  aws cloudfront wait invalidation-completed --distribution-id $DIST_ID --id "$INV_ID"
  if [ -f "$HOME/.config/cloudflare.env" ]; then
    set -a; source "$HOME/.config/cloudflare.env"; set +a
    curl -sf -X POST "https://api.cloudflare.com/client/v4/zones/$CF_ZONE/purge_cache" \
      -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" -H "Content-Type: application/json" \
      --data "{\"hosts\":[\"$HOST\"]}" >/dev/null && echo "Cloudflare önbelleği temizlendi." \
      || echo "UYARI: Cloudflare önbelleği temizlenemedi (dosyalar en geç 5 dk–1 gün içinde kendiliğinden yenilenir)."
  else
    echo "UYARI: ~/.config/cloudflare.env yok, Cloudflare önbelleği temizlenmedi."
  fi
fi
if [ "$TARGET" = "production" ]; then
  TAG="release-$(date +%Y%m%d-%H%M)"; git tag -a "$TAG" -m "Canlı yayın: $URL"; echo "Etiket: $TAG"
fi
echo "Yayınlandı ($TARGET): $URL  ·  sürüm $(python3 -c "import json; print(json.load(open('dist/build.json'))['version'])")  (önbellek tazeleme 1-2 dk)"
