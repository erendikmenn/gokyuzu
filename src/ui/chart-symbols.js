// A local chart can show more airports than the three fields currently
// streamed by the simulator. Add the original symbols to the chart only.
// Never append a visual-only runway to the flight's live route or AP.
export function chartAirports(airports, chart) {
  if (!chart?.fields) return airports;
  const [a,b,c,d,tx,tz] = chart.axes;
  const position = p => ({ ...p, x:tx+a*p.x+c*p.z, z:tz+b*p.x+d*p.z });
  let out = airports;
  for (const field of chart.fields) {
    if (airports.some(a => a.icao === field.icao)) continue;
    if (out === airports) out = airports.slice();
    out.push({ ...field, center:position(field.center),
      runways:field.runways.map(r => ({ ...r, ends:r.ends.map(position) })) });
  }
  return out;
}

// Let each city keep its own fonts, colours and scale cutoffs. The chart
// turns with a route's grid, so apply the live axes to each label as a pair.
export function chartPlaces(draw, axes) {
  if (!draw) return;
  const identity = v => v;
  return (ctx, X, Y, label, zoom, big) => {
    const [a,b,c,d,tx,tz] = axes;
    draw(ctx, identity, identity, (name,x,z,colour,font) => {
      const u=tx+a*x+c*z, v=tz+b*x+d*z;
      return label(name, X(u,v), Y(v,u), colour, font);
    }, zoom, big);
  };
}
