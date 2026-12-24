// A cockpit that arrives in flight. Machines with little memory of their own (every integrated card) fetch it when its view is first entered, and it was
// drawn in the frame it arrived in: the browser linked its programs and sent its pictures up while the game stood still, 231 ms on a Radeon (F-16, low).
// Here the rig takes the cockpit but goes on showing what it showed before (the simple cockpit, or the note that it is loading) until all of that is done.

/** Lets `attach` give `rig` its cockpit without anybody seeing it. Returns what shows it, called with the view of that moment. */
export function holdCockpit(rig, cockpit, attach) {
  const before = [], deck = cockpit.getObjectByName('interior') ?? cockpit;
  rig.object.traverse((o) => before.push([o, o.visible]));
  attach();
  const changed = before.filter(([o, was]) => o.visible !== was).map(([o, was]) => [o, was, o.visible]);
  const own = [...new Set([cockpit, deck])].map((o) => [o, false, o.visible]), all = [...changed, ...own], { setView } = rig;
  for (const [o, was] of all) o.visible = was;
  rig.setView = () => {};   // (some rigs set all of it again in every frame)
  let held = true;
  return (view) => {
    if (!held) return;
    held = false;
    rig.setView = setView;
    for (const [o, , now] of all) o.visible = now;
    cockpit.visible = true;
    rig.setView(view === 'cockpit' ? 'exterior' : 'cockpit');   // (the view may have changed meanwhile, and most rigs only listen to a change)
    rig.setView(view);
  };
}
