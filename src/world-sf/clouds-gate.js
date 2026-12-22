// Who sees the volumetric clouds (docs/visual/hava.md). Small and pure: the only cloud code a page without them loads.
// ?hava=acik|parcali|kapali|yagmur|firtina asks for a weather (levha: a flat test sheet), &tohum=<n> picks its seed.
export const WEATHERS = ['parcali', 'kapali', 'yagmur', 'firtina', 'levha'];

/**
 * The weather to draw, or null for today's clear sky. Desktops with a dedicated or an Apple GPU, preset high or ultra, WebGL with
 * the logarithmic depth; never a phone or a tablet, whatever preset is chosen there.
 * @param {{params: URLSearchParams, quality: object, device: object, webgl: boolean}} o
 */
export function cloudsWanted({ params, quality, device, webgl }) {
  const kind = params.get('hava');
  if (!WEATHERS.includes(kind) || !webgl) return null;
  if (device.kind !== 'desktop' || quality.deviceClass !== 'desktop') return null;
  if (device.tier !== 'apple' && device.tier !== 'apple-pro' && device.tier !== 'discrete') return null;
  if (quality.id !== 'high' && quality.id !== 'ultra') return null;
  const n = Number(params.get('tohum'));
  return { kind, seed: params.get('tohum') && Number.isFinite(n) ? Math.trunc(Math.abs(n)) % 1e9 : 1 };
}
