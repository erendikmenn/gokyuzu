// Where a helicopter let down falls into the water. The sea's surface is flat at zero, so its mask there is the shore as drawn. A lake's shore is drawn finer than
// the mask of its tile knows it (a value every 16 to 64 m, rounded to the nearest): up to about 30 m of dry-looking bank counts as wet. Above the sea it therefore
// takes water on all four sides too: a narrow stream or a pond is ground, as it always was. (Twin: rust/gokyuzu-fdm/src/helicopter.rs `open_water`.)
const SEA = 0.5, BANK = 32, EARLY = 16;   // m
/** Whether (x, z), its ground at `h`, is water one falls into. */
export function openWater(world, x, z, h) {
  if (!(world && world.isWater && world.isWater(x, z))) return false;
  return h <= SEA || (world.isWater(x + BANK, z) && world.isWater(x - BANK, z) && world.isWater(x, z + BANK) && world.isWater(x, z - BANK));
}
/** Whether the flight assist lets nothing down at (x, z): such water, or a wet place of the mask within 16 m of it (it drifts some metres on the way down). */
export function besideOpenWater(world, x, z) {
  const at = (x, z) => { const h = world.getGroundHeight ? world.getGroundHeight(x, z) : 0; return openWater(world, x, z, Number.isFinite(h) ? h : 0); };
  return !!(world && world.isWater && world.isWater(x, z)) && (at(x, z) || at(x + EARLY, z) || at(x - EARLY, z) || at(x, z + EARLY) || at(x, z - EARLY));
}
