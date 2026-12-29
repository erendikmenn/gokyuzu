// Project both the planet and the 5-degree atlas into the great-circle
// grid. Work in atlas cells so the row and column never round to 36 or 72.
const step=12, turn=72;
const delta=(a,b)=>((a-b+108)%turn)-36;
const column=x=>(x+turn)%turn;
const row=y=>Math.max(0,Math.min(36-1e-8,y));

export function routeBlocks(grid,m) {
  const {minX,minZ,maxX,maxZ,width,height}=m;
  const point=(x,y)=>{
    const ll=grid.inv(minX+x*(maxX-minX)/width,-minZ-y*(maxZ-minZ)/height);
    return {x:column((180+ll.lon)/5),y:row((90-ll.lat)/5)};
  };
  const blocks=[];
  let top=[];
  for(let i=0;i<width+step;i+=step)top.push(point(i,0));
  for(let j=0;j<height;j+=step) {
    const bottom=top.map((_,i)=>point(i*step,j+step));
    for(let i=0;i<width;i+=step){
      const k=i/step;
      blocks.push({i,j,a:top[k],b:top[k+1],c:bottom[k],d:bottom[k+1]});
    }
    top=bottom;
  }
  return blocks;
}

// Filter the photograph before applying the chart grade. Nearest sampling
// of the global picture made the coast a staircase on short flights.
function pixel(source,w,h,x,y,wrap,out,q) {
  const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j;
  const l=wrap?(i+w)%w:Math.max(0,i), r=wrap?(i+1)%w:Math.min(w-1,i+1);
  const t=Math.max(0,j)*w,b=Math.min(h-1,j+1)*w;
  const a=(l+t)*4,d=(r+t)*4,e=(l+b)*4,f=(r+b)*4;
  const A=(1-u)*(1-v),B=u*(1-v),C=(1-u)*v,D=u*v;
  const red=A*source[a]+B*source[d]+C*source[e]+D*source[f];
  const green=A*source[a+1]+B*source[d+1]+C*source[e+1]+D*source[f+1];
  const blue=A*source[a+2]+B*source[d+2]+C*source[e+2]+D*source[f+2];
  const luma=.58*(red*.299+green*.587+blue*.114);
  const sea=(blue>red*1.45 && blue>green*1.12)||luma<5;
  // The overview was baked against white, while the chart pages are
  // naturally dark. Put both in the tonal range of the SF underlay.
  out[q]=sea?10:Math.max(26,Math.min(129,(red*.42+luma)*(wrap?.30:.56)+(wrap?0:18)));
  out[q+1]=sea?24:Math.max(39,Math.min(140,(green*.42+luma)*(wrap?.33:.60)+(wrap?0:20)));
  out[q+2]=sea?42:Math.max(46,Math.min(152,(blue*.42+luma)*(wrap?.36:.65)+(wrap?0:23)));
  out[q+3]=255;
}

export async function paintRoute(blocks,input,output,page,signal) {
  const {data:out,width,height}=output,{data:source,width:w,height:h}=input;
  const sx=page?w:w/72,sy=page?h:h/36;
  for(let k=0;k<blocks.length;k++){
    if(k && k%320===0){
      await new Promise(go=>setTimeout(go,0));
      if(signal?.aborted)return;
    }
    const {i,j,a,b,c,d}=blocks[k];
    for(let v=0;v<step && j+v<height;v++) {
      const t=(v+.5)/step;
      const x0=a.x+t*delta(c.x,a.x),y0=a.y+t*(c.y-a.y);
      const dx=delta(b.x+t*delta(d.x,b.x),x0)/step,dy=(b.y+t*(d.y-b.y)-y0)/step;
      for(let u=0;u<step && i+u<width;u++){
        let x=column(x0+dx*(u+.5)),y=row(y0+dy*(u+.5));
        if(page){
          if(Math.floor(x)!==page.x||Math.floor(y)!==page.y)continue;
          x-=page.x;y-=page.y;
        }
        pixel(source,w,h,x*sx-.5,y*sy-.5,!page,out,4*(i+u+(j+v)*width));
      }
    }
  }
}

// Assign whole blocks, including blocks straddling a page corner, to
// the atlas pages visible in the current viewport. The same bounds are
// used for both sides of the date line, without requesting the long way.
export function routePages(blocks,m,bounds) {
  const x=(v)=>(v-m.minX)*m.width/(m.maxX-m.minX);
  const y=(v)=>(v-m.minZ)*m.height/(m.maxZ-m.minZ);
  const l=x(bounds[0]),t=y(bounds[1]),r=x(bounds[2]),b=y(bounds[3]);
  const found=new Map();
  for(const block of blocks){
    const {i,j,a,b:e,c,d}=block;
    const visible=i+step>=l&&j+step>=t&&i<r&&j<b;
    const x1=Math.floor(a.x),x2=Math.floor(e.x),x3=Math.floor(c.x),x4=Math.floor(d.x);
    const top=Math.floor(Math.min(a.y,e.y,c.y,d.y)),bottom=Math.floor(Math.max(a.y,e.y,c.y,d.y));
    // At the pole itself keep the small continuous overview.
    if(bottom-top>1||Math.abs(delta(x2,x1))>1||Math.abs(delta(x3,x1))>1||Math.abs(delta(x4,x1))>1)continue;
    const cols=(x1===x2&&x1===x3&&x1===x4)?[x1]:new Set([x1,x2,x3,x4]);
    for(const x of cols)for(let y=top;y<=bottom;y++){
      const key=x+turn*y;
      let page=found.get(key);
      if(!page){page={x,y,key,blocks:[],rank:Infinity};found.set(key,page);}
      page.blocks.push(block);
      if(visible)page.rank=Math.min(page.rank,Math.abs(i-(l+r)/2)+Math.abs(j-(t+b)/2));
    }
  }
  const pages=[...found.values()].filter(p=>isFinite(p.rank));
  return pages.length>12?[]:pages.sort((a,b)=>a.rank-b.rank);
}

// The original SF bake lightens navy water near the shore. At route
// scale the shelf is only a few pixels wide. Compute it once after all
// requested pages join, never on every tile edge or animation frame.
export function coastShelf({data,width:w,height:h}) {
  const d=new Uint8Array(w*h);
  for(let i=0;i<d.length;i++) {
    if(data[i*4]>=26)continue;
    const left=i%w,up=i>=w;
    let v=left?d[i-1]+2:12;
    if(up){
      v=Math.min(v,d[i-w]+2);
      if(left)v=Math.min(v,d[i-w-1]+3);
      if(left+1<w)v=Math.min(v,d[i-w+1]+3);
    }
    d[i]=Math.min(12,v);
  }
  for(let i=d.length-1;i>=0;i--){
    if(!d[i])continue;
    const left=i%w,right=left+1<w;
    let v=right?Math.min(d[i],d[i+1]+2):d[i];
    if(i+w<d.length){
      v=Math.min(v,d[i+w]+2);
      if(left)v=Math.min(v,d[i+w-1]+3);
      if(right)v=Math.min(v,d[i+w+1]+3);
    }
    d[i]=v;
    const s=(1-v/12)**1.6;
    data[i*4]=10+14*s;
    data[i*4+1]=24+34*s+(v===2?13:0);
    data[i*4+2]=42+44*s+(v===2?19:0);
  }
}

// Only an open chart may request detail. One independently owned atlas
// bitmap at a time. Reuse the rendered canvas on reopen, release all
// staging pixels on close, and never keep a failed page as completed.
export function routeDetail(result,blocks) {
  const {img,meta}=result,done=new Set();
  let request,last;
  result.cancel=()=>{
    const interrupted=!!request;
    request?.abort();request=null;last=null;
    return interrupted;
  };
  result.refine=async(bounds,changed)=>{
    if(request||!globalThis.irtifaAtlas)return;
    const stamp=bounds.map(v=>Math.round(v/16000)).join('/');
    if(stamp===last)return;
    last=stamp;
    const job=request=new AbortController();
    const {signal}=job;
    const pages=routePages(blocks,meta,bounds).filter(p=>!done.has(p.key));
    if(!pages.length){request=null;return;}
    const ctx=img.getContext('2d');
    const tmp=document.createElement('canvas');
    const g=tmp.getContext('2d',{willReadFrequently:true});
    let frame;
    const painted=[];
    try{
      for(const page of pages){
        if(signal.aborted)return;
        let photo;
        try{
          photo=await globalThis.irtifaAtlas({x:page.x*5,y:page.y*5,n:1,wholePage:true},signal);
          if(signal.aborted||!photo?.width)continue;
          tmp.width=photo.width;tmp.height=photo.height;
          g.drawImage(photo,0,0);
          const pixels=g.getImageData(0,0,tmp.width,tmp.height);
          frame??=ctx.getImageData(0,0,img.width,img.height);
          await paintRoute(page.blocks,pixels,frame,page,signal);
          if(signal.aborted)return;
          painted.push(page.key);
        }catch{/* Leave the planet visible under a missing page. */}
        finally{photo?.close();}
      }
      if(painted.length&&!signal.aborted){
        coastShelf(frame);
        ctx.putImageData(frame,0,0);
        for(const key of painted)done.add(key);
        changed();
      }
    }finally{
      tmp.width=tmp.height=0;
      if(request===job)request=null;
    }
  };
}
