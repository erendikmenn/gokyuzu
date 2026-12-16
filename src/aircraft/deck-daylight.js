// A restrained, blue-grey daylight finish on the two passenger flight decks.
// Work on shared GLB materials only once, even when the detailed deck moves from
// the stand-in to the full aircraft. Display surfaces and annunciators are exempt.
const finishes = {
  ck_panelA_baked: [0.13, 0.23, 0.35, 0.72],
  ck_panelB_baked: [0.15, 0.25, 0.37, 0.72],
  ck_shell_baked: [0.16, 0.28, 0.42, 0.69],
  ck_frame: [0.44, 0.59, 0.79, 0.46],
  ck_dark: [0.63, 0.76, 0.98, 0.48],
  fd_body: [0.69, 0.80, 0.97, 0.65],
  fd_panel: [0.91, 1.04, 1.18, 0.53]
};
const prepared = new WeakSet();

// A detailed deck may be handed from the stand-in to the final rig. Its
// current RGB multiplier alone can't tell us which daytime finish it started with.
export const hasDaylightFinish = (material) => prepared.has(material);

export function prepareDaylightDeck(root) {
  root.traverse((o) => {
    if (!o.isMesh || /^(screen_|light_)/.test(o.name)) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m?.color || prepared.has(m) || !Object.hasOwn(finishes, m.name)) continue;
      const [r,g,b,roughness] = finishes[m.name];
      m.color.r *= r;
      m.color.g *= g;
      m.color.b *= b;
      m.roughness = roughness;
      prepared.add(m);
    }
  });
}
