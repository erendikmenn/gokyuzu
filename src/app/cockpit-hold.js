// A cockpit that arrives in flight. Machines with little memory of their own (every integrated card) fetch it when its view is first entered, and it was
// drawn in the frame it arrived in: the browser linked its programs and sent its pictures up while the game stood still, 231 ms on a Radeon (F-16, low).
// Here the rig takes the cockpit but goes on showing what it showed before (the simple cockpit, or the note that it is loading) until all of that is done.

const LIMIT_MS = 4000;

/** Lets `attach` give `rig` its cockpit without anybody seeing it. Returns what shows it, called with the view of that moment. */
export function holdCockpit(rig, cockpit, attach) {
  const { setView, illuminateCockpit: light } = rig, before = [], deck = cockpit.getObjectByName('interior') ?? cockpit;
  rig.setView('cockpit');   // (the frame that tells the rig may still be to come)
  rig.object.traverse((o) => before.push([o, o.visible]));
  rig.withoutCockpit = new Set(before.map(([o]) => o));   // (what is not in it is the cockpit's, wherever the rig has put it)
  attach();
  const lit = rig.illuminateCockpit;   // (an airliner's cockpit brings the cabin light of its own: the simple one went dark while it was still the one that showed)
  rig.illuminateCockpit = light;
  const own = [...new Set([cockpit, deck])].map((o) => [o, false, o.visible]);
  const all = [...before.filter(([o, was]) => o.visible !== was).map(([o, was]) => [o, was, o.visible]), ...own];
  const hide = (list) => { for (const [o, was] of list) o.visible = was; };
  hide(all);
  // (some rigs set all of it again in every frame. From outside, the aircraft is as it always is, without what is held)
  rig.setView = (view) => { setView.call(rig, view); hide(view === 'cockpit' ? all : own); };
  let held = true;
  return (view) => {
    if (!held) return;
    held = false;
    rig.setView = setView; rig.illuminateCockpit = lit; rig.withoutCockpit = null;
    for (const [o, , now] of all) o.visible = now;
    cockpit.visible = true;
    rig.setView(view === 'cockpit' ? 'exterior' : 'cockpit');   // (the view may have changed meanwhile, and most rigs only listen to a change)
    rig.setView(view);
  };
}

/**
 * The same with everything around it: attached out of sight, `setUp` (shadow flags, displays; may be a promise), two frames for the rig to settle,
 * then `compile` (its programs, beside the page) and `warm` (its pictures sent up, each program used once), then shown. After four seconds (`limit`) it is
 * shown as it is. An error on the way shows it as well: what is missing then comes in that frame, as it used to.
 */
export function attachWhenReady(rig, cockpit, { attach, setUp, settle, compile, warm, view, current, shown = () => {}, limit = LIMIT_MS, wait }) {
  const show = holdCockpit(rig, cockpit, attach);
  rig.setView(view());   // (it was told the pilot's view: from outside the next picture may come before the step that tells it again)
  let bound;
  try { bound = setUp(); } catch (e) { show(view()); throw e; }
  const ready = Promise.resolve(bound).then(settle).then(() => (current() ? compile() : null)).then(() => (current() ? warm() : null));
  return Promise.race([ready, wait(limit)]).catch((e) => console.warn('[app] cockpit', e)).then(() => { if (current()) { show(view()); shown(); } });
}
