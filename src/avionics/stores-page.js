// The stores page of a cockpit display: what hangs on which station, seen from behind the aircraft (left wing left), with the
// weights. Inventory only. It reads spec.load.list (src/weapons/loaded-spec.js): [{ station, x (m, right +), name, count, bay }].
// The F-16 shows it in place of the map while storesPage.on (key F6), the F-4E 2020 on its one MFD, in one colour.
// The arrangement of the real pages is not copied: open sources show it only in part.
import { font, text, line } from './core.js';
import { storesPage } from '../aircraft/display-options.js';

const CX = 500, W = 176, H = 104;

/** The boxes' places: outer stations lowest, as the wing's dihedral in a fan, never one on another. */
export function placeStations(list) {
  const side = (s) => list.filter((e) => Math.sign(Math.round(e.x * 100)) === s).sort((a, b) => Math.abs(a.x) - Math.abs(b.x));
  const out = [];
  const middle = side(0);
  middle.forEach((e, i) => out.push({ e, x: CX, y: 235 + i * (H + 14) }));
  for (const s of [-1, 1]) {
    const row = side(s), step = Math.min(118, 520 / Math.max(1, row.length));
    row.forEach((e, i) => out.push({ e, x: CX + s * (i % 2 ? 370 : 205), y: 250 + i * step }));
  }
  return out;
}

/** As short as a box is wide: 'AIM-9X Sidewinder' → 'AIM-9X', '370 gal tank' → 'TK 370'. */
export const shortName = (name) => name.replace(/^(\d+) gal tank$/i, 'TK $1').replace(/^((?:AIM|GBU)-\w+) .*$/, '$1').toUpperCase();

export function createStoresPage(env, { colors: C, frame, title = 'SMS' }) {
  let of = null, places = [];
  return (g, S) => {
    frame.blit(g);
    const load = S.spec && S.spec.load;
    text(g, title === 'SMS' ? 'INV' : 'STORES', CX, 128, C.white, 'center', font(38));
    if (!load || !load.list || !load.list.length) { text(g, 'NO STORES', CX, 500, C.green, 'center', font(48)); return; }
    if (of !== load) { of = load; places = placeStations(load.list); }
    for (const { e, x, y } of places) {
      g.strokeStyle = C.dim; g.lineWidth = 3;
      g.strokeRect(x - W / 2, y - H / 2, W, H);
      if (e.bay) line(g, x - W / 2, y + H / 2 + 6, x + W / 2, y + H / 2 + 6);   // (a second line below: carried inside)
      text(g, String(e.station), x - W / 2 + 10, y - H / 2 + 32, C.cyan, 'left', font(26));
      text(g, String(e.count || 1), x + W / 2 - 10, y - H / 2 + 32, C.white, 'right', font(26));
      const name = shortName(e.name);
      text(g, name, x, y + 32, C.green, 'center', font(name.length > 8 ? 26 : 32));
    }
    const kg = (v) => `${Math.round(v / 10) * 10} KG`;
    text(g, `STORES ${kg(load.mass)}`, 130, 890, C.green, 'left', font(30));
    text(g, `GW ${kg(S.mass || 0)}`, 870, 890, C.green, 'right', font(30));
  };
}

/** Two pages on one display: the map, or the stores while storesPage.on and something is carried. */
export const withStores = (map, stores) => (g, S, ctx) => (storesPage.on && S.spec && S.spec.load ? stores : map)(g, S, ctx);
