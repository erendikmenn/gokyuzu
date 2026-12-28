// Match the World ground mask's rounded, full-width waterway strokes.
// Return zero for hidden features so neither layer removes dry land.
export function waterWidth(tags) {
  if(tags.brunnel==='tunnel'||tags.intermittent===1)return 0;
  return tags.class==='river'?11:tags.class==='canal'?6:2;
}

// The worker stores one edge/segment and a reference in each affected
// row. It can reject jittered roots exactly at a bank, with no new image
// or query-time geometry, even for a creek narrower than the cell.
export function waterRows(n,span) {
  const banks=[],lines=[];
  let id=0;
  function insert(table,entry,top,bottom) {
    const stop=Math.min(n,Math.ceil(bottom));
    for(let i=Math.max(0,Math.floor(top));i<stop;i++)(table[i]??=[]).push(entry);
  }
  function stroke(feature,ratio,width) {
    const r=width*n/(2*span);
    for(const line of feature.loadGeometry())for(let j=1;j<line.length;j++) {
      const x=line[j-1].x*ratio,y=line[j-1].y*ratio;
      const u=line[j].x*ratio,v=line[j].y*ratio,dx=u-x,dy=v-y;
      if(dx===0&&dy===0)continue;
      const seg={x,y,dx,dy,inv:1/(dx*dx+dy*dy),r2:r*r,left:Math.min(x,u)-r,right:Math.max(x,u)+r};
      insert(lines,seg,Math.min(y,v)-r,Math.max(y,v)+r);
    }
  }
  function edge(x,y,end,slope) {
    insert(banks,{id,x,y,end,slope},y,end);
  }
  function submerged(u,v) {
    const j=Math.floor(v),row=banks[j],ways=lines[j];
    // Odd/even within a feature preserves islands. Different water
    // features combine by union, including across the two vector layers.
    let inside=false,feature=-1;
    if(row)for(let i=0;i<row.length;i++) {
      const e=row[i];
      if(feature!==e.id) {
        if(inside)return true;
        feature=e.id;
      }
      if(v>=e.y&&v<e.end&&u<e.x+(v-e.y)*e.slope)inside=!inside;
    }
    if(inside)return true;
    if(ways)for(let i=0;i<ways.length;i++){
      const w=ways[i];
      if(u<w.left||u>w.right)continue;
      const dx=u-w.x,dy=v-w.y;
      const t=Math.max(0,Math.min(1,(dx*w.dx+dy*w.dy)*w.inv));
      if((dx-t*w.dx)**2+(dy-t*w.dy)**2<=w.r2)return true;
    }
    return false;
  }
  return {stroke,edge,submerged,polygon(){id++;}};
}
