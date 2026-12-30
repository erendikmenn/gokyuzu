// The stabilizer trim wheels beside the thrust levers: one rule for what the pilot sees (model.js) and hears (src/audio/mechanics.js).
// They run in bursts, like those of the real trim motor: at one speed, from mark to mark, 0.04 of the stabilizer's range apart. (The
// flight model moves the stabilizer a little all the time, in rough air without a pause: wheels tied to it would creep in calm air and
// rattle in every gust. Marks, so that picture and sound agree again after a pause, or when the sound began later.)
const MARK = 0.04, SPEED = 0.06;          // units of the range -1..1; and a second: the most the assist trims (assistTrimRate, spec.js)
export const TURNS = 0.96 / SPEED;        // wheel turns per unit (an estimate): 0.96 turns a second are those of the sound (trim_wheel, tools/audio/gen_mech.py)

/** Wheels before their first step, which finds them where they belong and at rest. */
export const newWheels = () => ({ at: NaN, to: NaN, on: false });

/** One step of the wheels `w`: where they are, the mark they go to, whether they turn. On the ground nothing trims, and a long way is a new flight: they are there at once. */
export function trimWheels(w, trim, dt, onGround) {
  if (!(Math.abs(trim - w.to) < MARK)) w.to = Math.round(trim / MARK) * MARK;
  const way = w.to - w.at, step = SPEED * dt;
  w.on = !onGround && Math.abs(way) > step && Math.abs(way) < 0.15;
  w.at = w.on ? w.at + Math.sign(way) * step : w.to;
  return w;
}
