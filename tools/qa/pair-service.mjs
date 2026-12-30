// Inspect captured state, not the time spent taking screenshots. Fuel is
// independent of the dry weight. Count only cases crossing the cargo door.
export function inspectTransfer(steps, loading) {
  const labels = loading
    ? ['beltFirst', 'belt25', 'belt50', 'belt75', 'beltLast']
    : ['returnBelt25', 'returnBelt50', 'returnBelt75', 'returnBeltLast'];
  const phase = loading ? 'loading' : 'unloading';
  const issues = [];
  let prev;
  for (const label of labels) {
    const step = steps.find(s => s.label === label);
    if (!step || step.phase !== phase) {
      issues.push(label + ': missing ' + phase + ' sample');
      continue;
    }
    const { bags, planned, progress, mass, fuel, parking, speedKt } = step;
    if (!parking || !(speedKt < .3)) issues.push(label + ': moving during service');
    const crossed = loading ? bags : planned - bags;
    if (!(Number.isInteger(planned) && planned > 0 && Number.isInteger(bags) &&
        crossed >= 0 && crossed <= planned && progress > 0 && progress < 1 &&
        Math.abs(crossed - Math.floor(progress * planned)) <= 1)) {
      issues.push(label + ': case count does not follow belt progress');
    }
    if (prev) {
      const delta = bags - prev.bags, dry = mass - fuel - (prev.mass - prev.fuel);
      if (!(loading ? delta > 0 : delta < 0)) issues.push(label + ': incorrect transfer direction');
      if (!(Math.abs(dry - 20 * delta) < 1)) issues.push(label + ': incorrect dry weight');
    }
    prev = step;
  }
  return issues;
}
