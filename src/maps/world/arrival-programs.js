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
