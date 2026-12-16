// ANGLE / D3D11 can upload an opaque canvas faster in its native row order.
// A320 meshes adapt their UVs to map.flipY. The 737 uses fixed UVs, so
// transform V in the texture matrix. Its standby page shares the Airbus
// core across aircraft. Set both fields on reuse, including during warmup.
export function panelFactory(createDisplay, aircraft, nativeRows) {
  if (!nativeRows || (aircraft !== 'a320neo' && aircraft !== 'b737')) return createDisplay;
  const boeing = aircraft === 'b737';
  return (type, options) => {
    const display = createDisplay(type, options);
    const { canvas, texture } = display;
    // The 737 CDU has an odd-height mip level. Flipping before averaging
    // that level changes its texels, so keep its original upload path.
    if (canvas.width !== canvas.height || (canvas.height & (canvas.height - 1))) return display;
    // Rebinding a shared texture only changes the transform uniform.
    // Only a change to upload orientation invalidates the GPU texels.
    texture.repeat.y = boeing ? -1 : 1;
    texture.offset.y = boeing ? 1 : 0;
    if (texture.flipY) { texture.flipY = false; texture.needsUpdate = true; }
    return display;
  };
}

// First entry into a lazily loaded passenger cockpit can pay for five or six
// brand-new 2D canvases, their static layers and all their texture uploads in
// one frame. Seed the *same* shared cores that will be bound to the meshes, while
// the pilot can already look and fly. Never allocate panels before the request.
export async function preparePanels(displays, createDisplay, flight, world, nextFrame, upload, current,
  { now = () => performance.now(), paired = false } = {}) {
  const unique = new Set(Object.values(displays));
  let reuse = false, uploads = 0, startOfBatch = paired ? now() : 0;
  for (const type of unique) {
    // On a slow integrated Windows GPU, six compulsory refreshes alone
    // can take 400 ms. Start alongside the GLB request. Pair only cheap
    // pages and never submit more than two in one animation callback.
    if (paired ? uploads >= 2 || now() - startOfBatch >= 5 : !reuse) {
      await nextFrame();
      if (paired) { startOfBatch = now(); uploads = 0; }
    }
    if (!current()) return;
    const start = now();
    const display = createDisplay(type);
    if (display.draws) continue;
    display.update(0, flight, world, true);
    // A cold canvas may use most of a refresh. Defer its upload in that
    // case, but use the rest of the upload slot to start the next page
    // when the driver returns quickly. Other devices still get at most
    // one upload per refresh, including phones and tablets.
    const deferred = paired ? now() - startOfBatch >= 12 : reuse || now() - start >= 3;
    if (deferred) {
      await nextFrame();
      if (paired) { startOfBatch = now(); uploads = 0; }
    }
    if (!current()) return;
    const sent = now();
    upload(display.texture);
    if (paired) uploads++;
    else reuse = deferred && now() - sent < 1.5;
  }
}

// Several small compressed atlases can fit inside a refresh. Yield after
// a slow transfer, or after three submissions even on a coarse clock.
export async function prepareAtlases(textures, nextFrame, upload, current, now = () => performance.now()) {
  let count = 0, start = now();
  for (const texture of textures) {
    if (!current()) return;
    if (count === 3 || now() - start >= 2) {
      await nextFrame();
      if (!current()) return;
      count = 0;
      start = now();
    }
    try { upload(texture); } catch { return; } // normal rendering retries
    count++;
  }
}

// The two seats often sample the same CanvasTexture. Tick that core once,
// and place the other large canvas (navigation map) between PFD refreshes.
// Retain the rate limits of the individual pages and flush warnings in sync.
export function panelClock(screens, upload = null) {
  const seen = new Set(), primary = [], secondary = [];
  for (const { display } of screens) {
    if (seen.has(display)) continue;
    seen.add(display);
    const group = /\.(nd|isis|lower|sd)$/.test(display.type) ? secondary : primary;
    group.push(display);
  }
  let phase = 0, elapsedA = 0, elapsedB = 0, nextB = false, sampleAt;
  let first = [...seen].some(d => !d.draws), hadIdle = false, pending = false;
  function tick(dt, interval, flight, world, urgent, now) {
    elapsedA += dt;
    elapsedB += dt;
    phase += dt;
    // A capped WebKit phone often has one unused browser refresh between
    // scene renders. Offload the canvas work only after seeing such a slot.
    // If it disappears (low power, tab switch), flush at the next simulation.
    const flush = first || urgent || pending;
    const defer = hadIdle && !flush && !nextB && phase > interval && dt < interval;
    hadIdle = false;
    pending = defer;
    if (defer) { phase = 0; sampleAt = now; return; }
    const primaryDue = phase > interval;
    if (primaryDue || flush) {
      for (const display of primary) display.update(elapsedA, flight, world, urgent, now);
      elapsedA = 0;
      if (primaryDue || first || urgent) phase = 0;
    }
    if (nextB || flush || (primaryDue && dt >= interval)) {
      for (const display of secondary) display.update(elapsedB, flight, world, urgent, now);
      elapsedB = 0;
    }
    nextB = primaryDue && !flush && dt < interval;
    first = false;
  }
  function send(group, elapsed, flight, world, now) {
    for (const d of group) {
      const version = d.texture.version;
      // Rate-limit against the time of the simulation that supplied this
      // panel, not when the spare refresh arrived. Sampling must survive
      // a switch between regular and low-power refresh rates.
      d.update(elapsed, flight, world, false, sampleAt ?? now);
      if (version !== d.texture.version && (!d.watched || now - d.lastSeen < 100)) upload(d.texture);
    }
  }
  if (upload) tick.idle = (flight, world, now) => {
    hadIdle = true;
    if (!pending) return false;
    pending = false;
    send(primary, elapsedA, flight, world, now);
    send(secondary, elapsedB, flight, world, now);
    elapsedA = elapsedB = 0;
    return true;
  };
  return tick;
}
