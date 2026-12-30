// A cold flight into an existing survey has no loading screen. Its terrain
// layer starts filling its own tile batches while the other layers download.
// Start the real terrain program at that point, even on a cut straight into
// the centre where there is no hidden frame for the ordinary warm queue.
export function linkArrivalTerrain(terrain,ctx,wanted) {
  if(!ctx.playable||!ctx.precompile||!ctx.renderer?.isWebGLRenderer)return;
  const root=terrain.object;
  let done=false;
  function stop() {
    root.removeEventListener('childadded',added);
    done=true;
  }
  function link() {
    if(done)return;
    stop();
    // Give the selection pass a chance to finish attaching its second
    // (half resolution) grid. Do not force any pictures onto the card.
    Promise.resolve().then(()=>{
      if(wanted()&&!ctx.closed)return ctx.precompile(root,false);
    }).catch(()=>{}); // A failed link is retried by the normal draw path.
  }
  function added({child}) {
    if(child.isInstancedMesh||child.userData.node)link();
  }
  root.addEventListener('childadded',added);
  for(const child of root.children)added({child});
  Promise.resolve(terrain.ready).then(link,stop);
}

// A flight can select a field only a few miles from its threshold, e.g.
// after resuming on approach. That first airport missed the loading screen.
// Give pavement and markings the first available turns, as the airport
// streamer does. A late driver must never keep the runway hidden for 30 s.
export function arrivalField(ctx,wanted) {
  if(!ctx.playable||!ctx.precompile||!ctx.renderer?.isWebGLRenderer)return null;
  return async (objects,frame)=>{
    const job={stopped:false};
    const parts=[];
    let timer;
    async function issue() {
      for(const object of objects) {
        if(job.stopped||ctx.closed||!wanted())break;
        try {
          const soon=ctx.quality?.gpuBudgetMB>=1700?job:false;
          parts.push(Promise.resolve(ctx.precompile(object,soon)).catch(()=>{}));
        } catch {} // The normal draw remains available for any missed link.
        await frame();
      }
      await Promise.all(parts);
    }
    try {
      await Promise.race([issue(),new Promise(done=>{timer=setTimeout(done,450);})]);
    } finally {
      clearTimeout(timer);
      job.stopped=true;
      // Only the texture already being written may be incomplete. Its
      // remaining rows must be present before any draw can sample it.
      try { job.upload?.finish(); } catch {}
      job.upload=null;
    }
  };
}

// City vertex buffers are uploaded on a separate 1 px linear target. Their
// unlit material uses different programs from the actual city, even with
// the same geometry. Querying the first still-linking one from warmDraw
// blocks a whole simulation frame. Use the same tiny meshes and target,
// and collect *all* variants that share that one material.
export function arrivalUpload(ctx,wanted) {
  const r=ctx.renderer;
  if(!ctx.playable||!r?.isWebGLRenderer||!r.extensions?.has('KHR_parallel_shader_compile'))return null;
  return async ({scene,camera,target},meshes)=>{
    if(ctx.closed||!wanted())return;
    const previous=r.getRenderTarget(),programs=new Set();
    try {
      r.setRenderTarget(target);
      for(const mesh of meshes) {
        const material=mesh.material;
        try {
          mesh.material=scene.overrideMaterial;
          r.compile(mesh,camera,scene);
          const p=r.properties.get(mesh.material).currentProgram;
          if(p)programs.add(p);
        } finally { mesh.material=material; }
      }
    } catch { return; } finally { r.setRenderTarget(previous); }
    const deadline=performance.now()+450;
    // No render target, object or light state is held across an await.
    while(programs.size&&performance.now()<deadline) {
      await new Promise(resolve=>setTimeout(resolve,16));
      if(ctx.closed||!wanted()||r.getContext().isContextLost())return;
      for(const program of programs) {
        if(!program.program) {programs.delete(program);continue;}
        if(!program.isReady())continue;
        program.getUniforms();
        programs.delete(program);
        break;
      }
    }
  };
}

// The Bay has three nearby fields. Its static loader normally finishes
// the nearest terminal before starting the next runway. Approaching over
// Oakland at 16×, that can leave the selected strip until after overflight.
// Preserve the distance order for every other field and issue no extra I/O.
export function arrivalOrder(order,fields) {
  for(let i=(fields?.length??0)-1;i>=0;i--){
    const index=order.findIndex(field=>field.icao===fields[i].icao);
    if(index===0)return order;
    if(index>0)return [order[index],...order.slice(0,index),...order.slice(index+1)];
  }
  return order;
}
