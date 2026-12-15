// First entry into a lazily loaded passenger cockpit can pay for five or six
// brand-new 2D canvases, their static layers and all their texture uploads in
// one frame. Seed the *same* shared cores that will be bound to the meshes, while
// the pilot can already look and fly. Never allocate panels before the request.
export async function preparePanels(displays, createDisplay, flight, world, nextFrame, upload, current) {
  const unique = new Set(Object.values(displays));
  for (const type of unique) {
    await nextFrame();
    if (!current()) return;
    const display = createDisplay(type);
    if (display.draws) continue;
    display.update(0, flight, world, true);
    // A separate slot for the upload: a first PFD paint can be expensive on mobile.
    await nextFrame();
    if (!current()) return;
    upload(display.texture);
  }
}
