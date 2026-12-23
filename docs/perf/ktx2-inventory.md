# KTX2 texture inventory and the `?tex=ktx2` evaluation

Status: evaluation behind a flag. Nothing here is published: the KTX2 files exist only in `.cache/ktx2/` (git-ignored),
written by `tools/textures/encode_ktx2.py` and served locally by `tools/serve.mjs`. The game requests them only with
`?tex=ktx2` and only when `assets/ktx2-manifest.json` lists them; anything else keeps the WebP / JPEG / PNG path.

## 1. Every texture the game uploads

GPU bytes include the mip chain (×4/3). "Today" = as uploaded now (RGB images go up as RGBA8). Device classes: desktop
(high), tablet, phone (packs.json variants).

| Texture | Source (size, format) | Use | Mips | Today, GPU | Status |
|---|---|---|---|---|---|
| Aircraft exterior / cockpit / LOD, landmarks, airport buildings (GLB-embedded) | up to 4096², KTX2 | colour, normal, ORM | encoder mips | 0.5–1 B/texel | **KTX2 already** (`tools/assets/textures.mjs`, `lib/policy.mjs`): ETC1S behind a quality gate, else UASTC; normals UASTC; phone `.phone.glb` variants |
| Airport shared facades `assets/{sf,ist}/airports/shared/*.ktx2` | 512–1024², KTX2 | colour | yes | – | **KTX2 already** (`shareKTX2` in `core/assets.js`) |
| City facade atlas `assets/{sf,ist}/city/atlas/atlas_{albedo,mat,nrm}.webp` | 3 × 4096² RGB WebP (8×8 grid, 35 cells used) | albedo sRGB; mat = r tint mask, g roughness, b window mask (linear); nrm = rg tangent normal, b metalness (linear) | GPU-generated | 3 × DataArrayTexture 512²×35 RGBA8 = **3 × 46.7 = 140 MB** (desktop); tablet `atlas_256` 35 MB, phone `atlas_128` 8.8 MB | **this branch** |
| Airport ground `assets/sf/airports/tex/*.jpg` (IST uses the same files) | 4 × 2048² RGB (asphalt rwy/twy, concrete, concrete rwy), shoulder 1024² RGB, macro / paintwear 1024² grey, rubber 512×1024 grey, detail_n 512² normal | pavement albedo sRGB; macro / rubber / paint masks linear; detail normal | GPU | **≈ 104 MB** desktop (2048²: 21.3 MB each); phones / tablets the 1024² pack `sf/packs/airport-ground-1024` (5.3 MB each) | **this branch** |
| Terrain `water_depth.png` | 4096² RGB (depth, shore distance; smooth fields) | data, linear, flipY false | GPU | 85 MB desktop (tablet 2048² 21 MB, phone 1024² 5 MB) | encoded for evaluation; **not wired** (see §5) |
| Terrain `detail.png`, `waves.png`, `waves_lo.png` | 512², 512², 64² RGB | data, linear, flipY | GPU | 1.4 MB each | encoded; not wired (small) |
| Terrain imagery `assets/{sf,ist}/terrain/img/<L>/<i>_<j>.webp` | 512² RGB(A) WebP, ~3100 files (SF avg 61 KB, IST 35 KB; 166 MB in all) | colour sRGB, flipY false, clamp | GPU | 1.4 MB per tile; up to `maxImageryTiles` resident = 520 on high → **up to ≈ 730 MB** | sample only (40 tiles), see §4 |
| Terrain horizon (`hz/`), heights, bank (`*.bin`) | binary | geometry / data | – | – | not textures |
| Tree species packs `sf/city/packs/trees/species_lod{0,1}.glb` | 1024² JPEG normals, 512² WebP colour | normal / colour | GPU | ≈ 20 MB | leftover: add as a `textures.mjs` family (not this branch) |
| `aircraft/{f22,uh60}/*_lod.glb` | one 1024² JPEG metal-rough each | data | GPU | 5.3 MB each | leftover: below the policy's family rules |
| Fog bank (`environment-fogbank.js`) | half-float R DataTexture | data | – | small | not a candidate (float) |
| Avionics, signs, menu, missions, Ada procedural textures | CanvasTexture / DataTexture | UI / procedural | – | small | not candidates (drawn at runtime) |
| Map tiles / bay map (`ui/map-tiles.js`, `ui/baymap.js`) | 2D canvas images | UI | – | not on the GPU | not candidates |

## 2. Codec per texture (encoded results, `ktx2-manifest.json`)

Encoder: KTX-Software `ktx create` 4.4.2, box-filtered mips (like the GPU's generateMipmap), ETC1S quality 255 /
effort 3, UASTC level 2 + zstd 19 (`tools/assets/lib/policy.mjs` settings). Quality = level 0 transcoded back to RGBA
vs the source: RGB PSNR, mean / worst-64-px-tile luma SSIM (worst layer for arrays).

| Texture | Codec | TF | KTX2 vs source download | GPU today → KTX2 (ETC2/BC1 or ASTC/BC7) | PSNR / SSIM / tile-min |
|---|---|---|---|---|---|
| atlas albedo 512²×35 | ETC1S | sRGB | 867 KB vs 510 KB | 46.7 → 5.8 MB (11.7 where BC7 wins) | 30.1 / 0.975 / 0.969 |
| atlas mat 512²×35 | UASTC (no RDO: window-mask threshold) | linear | 761 vs 166 KB | 46.7 → 11.7 | 48.1 / 0.999 / 0.990 |
| atlas nrm 512²×35 | UASTC, RDO λ 1 | linear | 1914 vs 537 KB | 46.7 → 11.7 | 40.2 / 0.963 / 0.925 |
| atlas_256 (tablet) albedo / mat / nrm | same | | 1188 vs 523 KB | 35 → 7.3 | ≥ 31.7 / ≥ 0.967 |
| atlas_128 (phone) albedo / mat / nrm | same | | 410 vs 182 KB | 8.8 → 1.8 | ≥ 33.4 / ≥ 0.969 (nrm tile-min 0.72) |
| ground asphalt / concrete 2048² (×4) | UASTC, RDO λ 1 | sRGB | 3.1–3.9 MB vs 0.56–0.79 MB each | 21.3 → 5.3 each | 44–51 dB / ≥ 0.984 |
| ground shoulder 1024² | ETC1S | sRGB | 224 vs 159 KB | 5.3 → 0.7 | 38.1 / 0.953 |
| ground macro / paintwear / rubber | UASTC, RDO λ 1 | linear | 0.5–0.9 MB vs 0.15–0.45 | 13.3 → 3.3 | ≥ 37.5 / ≥ 0.992 |
| ground detail_n 512² | UASTC | linear | 314 vs 104 KB | 1.3 → 0.3 | angle error mean 4.1°, p99 11.2° |
| ground 1024² pack (×4, phones / tablets) | UASTC, RDO λ 1 | sRGB | 0.65–0.96 MB vs 0.18–0.24 | 5.3 → 1.3 each | ≥ 43.5 / ≥ 0.973 |
| water_depth 4096² | UASTC (no RDO) | linear | 1.85 vs 1.45 MB | 85.3 → 21.3 | 61 / 0.9999 |
| detail / waves 512² | UASTC | linear | ~0.31 vs ~0.5 MB | 1.3 → 0.3 | 31–35 / 0.97 |
| imagery sample, 40 tiles over all levels | ETC1S | sRGB | avg 91 vs 70 KB (+29 %) | 1.4 → 0.17 MB per tile | mean 34.4 dB (min 30.3) / 0.972 |

Why these codecs (design review, §6): ETC1S for colour where it passes the world gate (≥ 30 dB); runway asphalt /
concrete at 4–8 mm per texel go UASTC because ETC1S (tested: asphalt_rwy 34.7 dB / SSIM 0.906) smears the grain into
repeating blocks; mat stays UASTC without RDO because the night window lights are a `step()` on its blue channel;
normal / metalness as plain RGB UASTC (b = metalness, so no BC5 / RG swizzle). sRGB vs linear comes from the file's
DFD (`--assign-tf`), which KTX2Loader turns into the texture's colour space; the loader re-applies the game's values
and rejects an atlas file whose TF does not match.

Download cost: the desktop set is +1.9 MB for the atlas (1.2 → 3.5 MB) and +11.6 MB for the 2048² ground set (2.8 → 14.4
MB, which today is a 1024² first view + 2048² later). That is the price of UASTC at these sizes; ETC1S would keep the
ground at JPEG size with visibly worse grain. Not a concern while this is local evaluation; it is the main open
decision before any publishing (§5).

## 3. Loader (`?tex=ktx2`)

- `src/core/ktx2-textures.js`: flag, manifest (one request at import under the flag; never probing by 404), `loadKTX2`
  (fetch through `assetData`, transcode with the game's shared KTX2Loader via `parse()` so results are never shared
  between callers; transcoder files are three's `examples/jsm/libs/basis/`, served locally), `releaseAfterUpload`
  (frees the transcoded levels from `onUpdate`, on both backends).
- City atlas (`world-sf/city_material.js`): KTX2 → `CompressedArrayTexture` (same layer order, rows top-down, no flipY);
  rejected (WebP path) when size, layer count or TF do not match `atlas.json`. Repeat wrap, trilinear, anisotropy as
  before; `setAnisotropy` (raw GL on `TEXTURE_2D_ARRAY`) works for compressed arrays.
- Airport ground (`world-sf/airports_ground.js`): the materials keep a `CompressedTexture` holder, decided after the
  manifest has loaded; listed and within the device cap → the KTX2 levels move into it (files stored pre-flipped,
  since the JPEG path uploads with flipY and compressed uploads ignore it); otherwise the holder turns into a plain
  texture and the JPEG path runs as before (including the 1024² first view and the later 2048² upgrade).
- Node path: the same textures go through three r187's WebGPU / WebGL2 backends (`isCompressedArrayTexture` is handled
  by WGSLNodeBuilder / GLSLNodeBuilder / WebGPUTextureUtils). Smoke on `gpu.html` (WebGPU): same formats, no warnings.
- Without the flag: no manifest request, no KTX2 code path; the only difference is that the atlas images decode and
  slice per image instead of after all three.

## 4. Terrain imagery

The largest GPU consumer (up to ≈ 730 MB at high with 520 resident tiles; ETC1S would make that ≈ 90 MB) but also the
largest download (166 MB WebP for the whole set, +29 % as ETC1S in the sample) and photo content where ETC1S at 512²
is visibly blockier (sample mean 34.4 dB). docs/perf/plan.md chose WebP + `maxImageryTiles`. A full encode (~3100
tiles) and a loader in `terrain.js` (the sim worker's file) are out of scope here; the sample is there to size the
decision.

## 5. Open questions

- Publishing: download growth (above) and whether to version KTX2 URLs (`?v=`) through `versions.json`; the manifest
  would need to ship with the assets.
- water_depth: encoded at 61 dB (UASTC, no RDO), −64 MB on desktop; needs a loader in `terrain.js` and a
  `terrainDebug=3/5` banding check.
- BC-only desktops (Windows / Linux) and the RGBA fallback are not tested here (this Mac picks ETC2 / ASTC). Where
  three picks sRGB BC1 / BC3 without `WEBGL_compressed_texture_s3tc_srgb` there is no GL format: the texture would be
  black with no fallback. Check before any default-on.
- Tree species packs and the two LOD metal-rough JPEGs: a `textures.mjs` family.

## 6. Measurements (2026-12-07, Mac / Chromium on Metal, WebGL path, quiet window)

`tools/perf/ktx2-bench.mjs --rounds 2` (base and `?tex=ktx2` alternating order per round; GPU busy before every run
0 %; draws settled before sampling, after GC) and `tools/perf/refshots.mjs capture` (base ×1, ktx2 ×2). The phone-cpu4
throttle was verified in every run: 3.71–3.79× measured (JS loop vs an unthrottled calibration; a run below 60 % of
the requested rate fails). An earlier bench attempt was discarded (settle did not see draw counts; the probe was not
attached) and rerun; its one "page closed" failure came from stopping that attempt.

| Profile / pose | GPU meter total, base → ktx2 (r0 / r1) | texture part | heap MB | draws | GPU busy at pose |
|---|---|---|---|---|---|
| desktop-high sfo-ground | 987 / 987 → 813 / 813 (**−174 MB**) | 806 → 632 | 240 / 233 → 239 / 239 | 340 = 340 | 30–33 % → 38–47 % (the game's own rendering) |
| desktop-high free-downtown | 1394 / 1394 → 1220 / 1220 (**−174 MB**) | 1038 → 864 | 286 / 292 → 297 / 297 | 298 = 298 | 34–42 % → 32–35 % |
| phone-cpu4 sfo-ground | 178 / 178 → 143 / 143 (**−35 MB**) | 143 → 109 | 183 / 185 → 171 / 191 | 207 = 207 | 2 % → 2–5 % |
| phone-cpu4 free-downtown | 265 / 264 → 230 / 230 (**−35 MB**) | 184 → 150 | 218 / 219 → 222 / 221 | 139 = 139 | 2 % |

Time to the first playable frame (`readyAt`): desktop 1032 / 1090 → 926 / 906 ms; phone-cpu4 1936 / 1914 → 1932 /
1919 ms. A/A spread: memory 0–1 MB, ready ±30–60 ms. Downloads (static file sizes, localhost hides them): desktop atlas
1.2 → 3.5 MB, ground 2048² set 2.8 MB (after a 0.9 MB 1024² first view) → 14.4 MB; phone atlas_128 0.18 → 0.41 MB,
ground 1024² pack 0.87 → 3.3 MB. (The bench's own texture-byte column was wrong in this run: the 250-entry resource
timing buffer had dropped the ground requests; fixed in the tool afterwards.)

Refshots (luma SSIM / worst 64 px tile; gate of `tools/perf/ssim.py` against `.cache/perf-ref-0187`): 33 poses × 3
captures. FAILs vs the reference: base 2 (desktop-free-sfo 0.940, phone-sfo-ground 0.963: pre-existing drift, same in
every capture), ktx2-a 4, ktx2-b 4. Each extra one explained:
- desktop-cockpit tile 0.889–0.891 in both ktx2 captures (base vs ref 0.986, A/A 0.987): the F-16 DED text drawn
  wider in both ktx2 captures, same characters (besides the real-time clock digits): the look of the fallback font
  before the avionics font loaded. A live load with and without the flag draws the DED identically, so it is a
  font-load race in the avionics that the different download order under the flag exposes, not a texture change.
  Open (avionics: redraw once the font has loaded).
- tablet-free-ggb (ktx2-a 0.970) and tablet-sfo-ground (ktx2-b 0.948): A/A noise (they differ between the two ktx2
  captures by the same amount); desktop-free-ggb likewise (A/A 0.918).
- phone-free-downtown: base vs ktx2 tile 0.930 in both captures (A/A 0.998): a systematic, visually invisible change of
  roof shading from the 128² phone atlas (ETC1S albedo / UASTC normal at 128² cells); it equals the reference's own
  noise entry (0.930), so the gate passes, but it is a real difference.
- Ground poses (sfo-ground, ist-ltfm-ground) base vs ktx2 ≥ 0.990 / 0.976 tile; the encoder's pre-flip is right
  (rubber / paint directional textures line up).

Interpretation (design-review agent, §7 opinion 3): memory saving is solid but is the meter's format-size accounting
on Apple formats (ETC2 / ASTC); load time is not established (desktop −0.1–0.2 s may be the dropped 1024² first-view
path; phone unchanged); downloads grow 3–5×; keep it opt-in.

Before any default-on: base A/A refshots (≥ 3 per mode) with the DED clock / font race masked or fixed; time to final
textures (not only `readyAt`) over ≥ 10 alternating runs; cold-cache loads under network throttle (≈ 10 and 50 Mbps);
GPU time per pose; a real phone and a BC-only desktop (Windows / Intel, the sRGB-S3TC case above); the node path
(WebGPU / webgl2n) measured the same way (only smoke-tested here: same formats, no warnings, WebGPU meter 664 → 436 MB
texture at sfo-ground).

## 7. Design-review opinions (Fable advisor) and what was done with them

1. Design (before code): manifest instead of 404 probing; pre-flip the ground set; TF from the file; RGB only; free the
   transcoded levels; reuse policy.mjs settings; codecs as in §2. All followed, except: trees / LOD leftovers not
   added (out of scope); atlas nrm uses UASTC RDO λ 1 (download 3.1 → 1.9 MB) against "UASTC as proposed".
2. Diff review before the rendering commit: no must-fix; manifest race in the synchronous ground path and a missing
   `.catch` fixed before committing; atlas height / TF check and a dispose note added; `keyOf` taking the first
   `assets/` and unversioned KTX2 URLs left as they are (local evaluation), noted in §5.
3. Measurements: as summarised above. Its reading of desktop-cockpit as "deterministic per mode, not the clock" was
   right; the cause found afterwards is the DED font-load race (live loads identical with and without the flag).
