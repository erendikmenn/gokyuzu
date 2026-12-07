"""Map v2 sample: AI-drawn ground for G1 (stylized) and G2 (photo) from the rule-based drafts.

usage: .cache/v2venv/bin/python tools/mapexp/v2_generate.py g2|g1 [--tiles N] [--steps 8] [--start 3] [--cn 0.7]
Model: Z-Image-Turbo (Tongyi-MAI, Apache-2.0) + Z-Image-Turbo-Fun-Controlnet-Union-2.1 (alibaba-pai, Apache-2.0),
run locally through mflux (MIT, MLX). No paid API.

Per 1024² tile (512 m at 0.5 m/px):
  init   = draft (G1: draft_style, G2: draft_photo); where a tile overlaps tiles already drawn, the drawn pixels
           (neighbour-aware: the seam content continues instead of being invented twice)
  SDEdit = the init is VAE-encoded and noised to step --start of --steps, then denoised with the ControlNet
  control= control.png (white OSM lines) in the Union 'hed' slot, used as-is (the HED preprocessor is skipped)
Then: feathered blend of 25 overlapping tiles (stride 768), low-frequency lock (the result's σ≈30 m colour is
replaced by the draft's, so tiles cannot drift in tone), water copied from the draft (the shader draws water).
Fidelity: share of grey (asphalt) pixels inside the road mask and of roof-coloured pixels inside footprints;
below the threshold the tile is redrawn once automatically, closer to the draft (no manual cherry-picking,
one fixed seed per tile).
Output (.cache/v2/): <style>_ground.png (4096²), <style>_stats.json.
"""
import argparse
import json
import sys
import time
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[2]
V2 = ROOT / '.cache/v2'
TILE, STRIDE = 1024, 768
SEED = 20261207

PROMPTS = {
    'g2': ('orthographic nadir aerial photograph, 50 cm ground resolution, historic peninsula of Istanbul, dense old town, '
           'terracotta tile hipped roofs, light grey concrete flat roofs with small water tanks and solar heaters, '
           'narrow asphalt streets, stone paved squares, park trees, overcast diffuse daylight, no cast shadows, '
           'sharp high detail satellite photo, no text, no labels'),
    'g1': ('clean stylized illustrated city map seen straight from above, orthographic game art, Istanbul old town, '
           'flat pastel colours, crisp thin dark outlines around every roof, terracotta roofs with simple tile rows, '
           'cream streets, round soft green tree blobs, tidy hand-drawn look, flat even lighting, no shadows, no text'),
}
DRAFT = {'g2': 'draft_photo.png', 'g1': 'draft_style.png'}


def load_model():
    import mlx.core as mx  # noqa: F401
    from mflux.models.z_image.variants.controlnet import controlnet_util as cu
    from mflux.models.z_image.variants.controlnet.z_image_turbo_controlnet import ZImageTurboControlnet
    cu.ZImageControlnetUtil._preprocess = staticmethod(lambda img, t: img)   # our line image is the hint
    return ZImageTurboControlnet(quantize=8)


def generate(model, init: Image.Image, ctrl_path: Path, prompt: str, seed: int, steps: int, start: int, cn: float):
    """SDEdit + ControlNet: ZImageTurboControlnet.generate_image with img2img init latents."""
    import mlx.core as mx
    from mflux.models.common.config.config import Config
    from mflux.models.common.latent_creator.latent_creator import LatentCreator
    from mflux.models.common.vae.vae_util import VAEUtil
    from mflux.models.z_image.latent_creator import ZImageLatentCreator
    from mflux.models.z_image.model.z_image_text_encoder.prompt_encoder import PromptEncoder
    from mflux.models.z_image.variants.controlnet.controlnet_util import ZImageControlnetUtil
    from mflux.utils.image_util import ImageUtil
    from mflux.models.z_image.variants.controlnet.control_types import ControlSpec, ControlType

    W = H = TILE
    config = Config(width=W, height=H, guidance=0.0, scheduler='linear', model_config=model.model_config,
                    num_inference_steps=steps, controlnet_strength=cn)
    noise = ZImageLatentCreator.create_noise(seed=seed, height=H, width=W)
    enc = VAEUtil.encode(vae=model.vae, image=ImageUtil.to_array(init.convert('RGB')), tiling_config=None)
    clean = ZImageLatentCreator.pack_latents(enc, H, W)
    sig = config.scheduler.sigmas[start]
    latents = LatentCreator.add_noise_by_interpolation(clean=clean, noise=noise, sigma=sig)
    if not hasattr(model, '_v2_cap') or model._v2_cap[0] != prompt:
        model._v2_cap = (prompt, PromptEncoder.encode_prompt(prompt=prompt, tokenizer=model.tokenizers['z_image'],
                                                             text_encoder=model.text_encoder))
    text = model._v2_cap[1]
    ctrls = ZImageControlnetUtil.encode_controls(vae=model.vae, width=W, height=H,
                                                 controls=[ControlSpec(type=ControlType.hed, image_path=str(ctrl_path), strength=1.0)],
                                                 control_in_dim=model.controlnet.config.control_in_dim)
    for t in range(start, steps):
        merged = {}
        for cl, cs in zip(ctrls.control_latents, ctrls.strengths):
            s = model.controlnet(x=latents, t=t, sigmas=config.scheduler.sigmas, cap_feats=text, control_context=cl,
                                 conditioning_scale=cn * float(cs))
            for k, v in s.items(): merged[k] = merged[k] + v if k in merged else v
        n = model.transformer(timestep=t, x=latents, cap_feats=text, sigmas=config.scheduler.sigmas,
                              controlnet_block_samples=merged)
        latents = config.scheduler.step(noise=n, timestep=t, latents=latents)
        mx.eval(latents)
    dec = VAEUtil.decode(vae=model.vae, latent=ZImageLatentCreator.unpack_latents(latents, H, W), tiling_config=None)
    return np.asarray(ImageUtil.to_pil(dec).convert('RGB'), np.float32)


def fidelity(tile, road, bid, water):
    """Share of road pixels that read as asphalt/paving (low saturation) and of footprint pixels that differ from road."""
    t = tile / 255
    mx_, mn = t.max(-1), t.min(-1)
    sat = (mx_ - mn) / np.maximum(mx_, 1e-3)
    rm = np.isin(road, (1, 2, 3, 4)) & ~water
    bm = (bid > 0) & ~water
    r = float((sat[rm] < 0.28).mean()) if rm.sum() > 200 else 1.0
    b = float(((sat[bm] > 0.18) | (mx_[bm] > 0.62)).mean()) if bm.sum() > 200 else 1.0
    return r, b


def feather(n=TILE, ov=TILE - STRIDE):
    w = np.ones(n, np.float32)
    ramp = (np.arange(ov, dtype=np.float32) + 0.5) / ov
    w[:ov] = ramp; w[-ov:] = ramp[::-1]
    return np.outer(w, w)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('style', choices=('g1', 'g2'))
    ap.add_argument('--steps', type=int, default=8)
    ap.add_argument('--start', type=int, default=None)
    ap.add_argument('--cn', type=float, default=0.7)
    ap.add_argument('--tiles', type=int, default=0, help='only the first N tiles (test)')
    ap.add_argument('--lock', type=float, default=60, help='low-frequency lock σ in px (0 = off)')
    a = ap.parse_args()
    start = a.start if a.start is not None else (3 if a.style == 'g2' else 3)

    draft = np.asarray(Image.open(V2 / DRAFT[a.style]).convert('RGB'), np.float32)
    ctrl = Image.open(V2 / 'control.png').convert('RGB')
    m = np.load(V2 / 'masks.npz')
    road, bid, water = m['road'], m['bid'], m['water']
    N = draft.shape[0]
    pos = list(range(0, N - TILE + 1, STRIDE))
    if pos[-1] != N - TILE: pos.append(N - TILE)
    order = [(i, j) for j in pos for i in pos]

    acc = np.zeros_like(draft); wsum = np.zeros(draft.shape[:2], np.float32)
    fw = feather()
    tmp = V2 / 'tmp'; tmp.mkdir(exist_ok=True)
    t0 = time.time(); model = load_model(); t_load = time.time() - t0
    stats = {'style': a.style, 'steps': a.steps, 'start': start, 'cn': a.cn, 'tile': TILE, 'stride': STRIDE,
             'seed': SEED, 'load_s': round(t_load, 1), 'tiles': []}
    for k, (i, j) in enumerate(order[: a.tiles or None]):
        sl = np.s_[j:j + TILE, i:i + TILE]
        # neighbour-aware init: drawn pixels where earlier tiles already cover the area
        w = wsum[sl][..., None]
        drawn = np.where(w > 0, acc[sl] / np.maximum(w, 1e-6), draft[sl])
        cover = np.clip(w / 0.5, 0, 1)
        init = draft[sl] * (1 - cover) + drawn * cover
        ctrl.crop((i, j, i + TILE, j + TILE)).save(tmp / 'ctrl.png')
        rec = {'i': i, 'j': j}
        best = None
        for attempt in range(2):
            st, cn = (start, a.cn) if attempt == 0 else (start + 1, min(1.0, a.cn + 0.2))
            t1 = time.time()
            out = generate(model, Image.fromarray(init.astype(np.uint8)), tmp / 'ctrl.png', PROMPTS[a.style],
                           SEED + k, a.steps, st, cn)
            dt = time.time() - t1
            fr, fb = fidelity(out, road[sl], bid[sl], water[sl])
            rec.setdefault('runs', []).append({'s': round(dt, 1), 'road': round(fr, 3), 'roof': round(fb, 3), 'start': st, 'cn': cn})
            if best is None or fr + fb > best[0]: best = (fr + fb, out)   # keep the better-scoring attempt (Fable review)
            if a.style == 'g1' or (fr >= 0.55 and fb >= 0.6): break
        out = best[1]
        stats['tiles'].append(rec)
        acc[sl] += out * fw[..., None]; wsum[sl] += fw
        print(f'tile {k + 1}/{len(order)} ({i},{j}) {rec["runs"]}', flush=True)
        Image.fromarray(out.astype(np.uint8)).save(V2 / f'{a.style}_tile{k}.png')   # every tile on disk (an interrupted run keeps its work)

    res = np.where(wsum[..., None] > 0, acc / np.maximum(wsum, 1e-6)[..., None], draft)
    res[water] = draft[water]   # before the lock too: the model's water tone must not bleed onto the shore (Fable review)
    raw = res.copy()
    if a.lock > 0:
        lo = lambda x: np.stack([ndimage.gaussian_filter(x[..., c], a.lock) for c in range(3)], -1)
        res = res - lo(res) + lo(draft)
    res[water] = draft[water]
    Image.fromarray(np.clip(res, 0, 255).astype(np.uint8)).save(V2 / f'{a.style}_ground.png')
    Image.fromarray(np.clip(raw, 0, 255).astype(np.uint8)).save(V2 / f'{a.style}_ground_nolock.png')
    runs = [r for t in stats['tiles'] for r in t['runs']]
    stats['total_s'] = round(sum(r['s'] for r in runs), 1)
    stats['per_tile_s'] = round(stats['total_s'] / max(1, len(runs)), 1)
    stats['regen_rate'] = round(sum(len(t['runs']) - 1 for t in stats['tiles']) / max(1, len(stats['tiles'])), 3)
    (V2 / f'{a.style}_stats.json').write_text(json.dumps(stats, indent=1))
    print(json.dumps({k: v for k, v in stats.items() if k != 'tiles'}))


if __name__ == '__main__':
    sys.exit(main())
