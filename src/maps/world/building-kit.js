import { cityDaylight } from './city-daylight.js';
import * as T from 'three';

// Six building families share a fixed vertex topology. The vertex shader
// selects the ridge, roof rise, facade, window pitch and material per row.
// One draw for an entire neighbourhood, including mixed types.
function template() {
  const pos=[], detail=[], index=[];
  const vertex=(x,y,z,u,v,face)=>{pos.push(x,y,z);detail.push(u,v,face);};
  const corners=[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]];
  for(let f=0;f<4;f++) {
    const [x,z]=corners[f],[X,Z]=corners[(f+1)%4],a=pos.length/3;
    vertex(x,-1,z,0,0,f);vertex(X,-1,Z,1,0,f);
    vertex(X,0,Z,1,1,f);vertex(x,0,z,0,1,f);
    index.push(a,a+1,a+2,a,a+2,a+3);
    const b=pos.length/3, side=f===1||f===3;
    vertex(x,0,z,0,0,4+f);vertex(X,0,Z,1,0,4+f);
    vertex(side?x:X,1,0,1,1,4+f);
    index.push(b,b+1,b+2);
    if(!side){vertex(x,1,0,0,1,4+f);index.push(b,b+2,b+3);}
  }
  return {pos:new T.Float32BufferAttribute(pos,3),detail:new T.Float32BufferAttribute(detail,3),index:new T.Uint16BufferAttribute(index,1)};
}

export function buildingKit(night,roof) {
  const shape=template(),material=new T.MeshBasicMaterial({side:T.DoubleSide});
  material.customProgramCacheKey=()=>night?'kit-night':'kit-day';
  material.onBeforeCompile=s=>{
    const vary='varying vec3 tint; varying vec3 pane;\n'+(night?'':'flat varying float vBayPhase;\n');
    s.vertexShader=vary+'attribute vec4 place,style; attribute float palette; attribute vec3 faceUV;\n'+s.vertexShader.replace('#include <begin_vertex>',`
      float kind=style.w;
      vec2 dims=style.xy;
      float height=style.z;
      float phase=fract(place.w*.137+place.x*.017+place.z*.033);
      ${night?'':'vBayPhase=phase;'}
      bool glass=kind>4.5;
      bool shed=kind>3.5&&!glass;
      bool roof=faceUV.z>3.5;
      bool side=mod(faceUV.z,2.)>.5;
      float rise=min(height*.24,kind<1.5?min(dims.y*.24,3.1):shed?1.5:0.);
      vec3 p=position;
      p.xz*=dims;
      if(p.y>0. && kind>.5&&kind<1.5)p.x*=.54;
      p.y=p.y<0.?-5.:height+rise*(p.y-1.);
      float a=radians(place.w);
      mat2 turn=mat2(cos(a),sin(a),-sin(a),cos(a));
      vec2 axis=turn*p.xz;
      vec3 transformed=vec3(place.x+axis.x,place.y+p.y,place.z+axis.y);
      float f=mod(faceUV.z,4.);
      vec2 n=turn*(f<.5?vec2(0.,-1.):f<1.5?vec2(1.,0.):f<2.5?vec2(0.,1.):vec2(-1.,0.));
      float sun=dot(n,vec2(-.89,.45));
      float warm=step(3.5,palette);
      vec3 wall=mix(vec3(.52,.49,.43),vec3(.74,.64,.5),phase);
      if(glass)wall=vec3(.13,.24,.32);
      if(shed)wall=vec3(.42,.46,.47);
      vec3 top=mix(vec3(.29,.26,.23),vec3(.65,.61,.53),fract(phase*2.7));
      if(kind<1.5)top=mix(vec3(.21,.235,.25),vec3(.52,.205,.106),max(warm,step(.64,phase)));
      if(shed)top=vec3(.58,.61,.64);
      tint=roof?top*(.62+sun*rise*.053):wall*(.46+sun*.24)*mix(.52,1.,faceUV.y);
      float units=max(1.,floor((side?dims.y:dims.x)/(glass?2.2:shed?7.:3.2)));
      pane=vec3(faceUV.x*units+floor(phase*23.),p.y/(shed?6.:3.1),roof?-1.:kind);
    `);
    s.fragmentShader=(night?'':cityDaylight)+vary+s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 edge=abs(fract(pane.xy)-.5);
      float mask=1.-smoothstep(.05,.48,max(fwidth(pane.x),fwidth(pane.y)));
      vec2 fill=1.-smoothstep(vec2(.18,.21),vec2(.27,.31),edge);
      if(pane.z>4.5)fill=1.-smoothstep(vec2(.34),vec2(.46),edge);
      float w=pane.z<0.?0.:fill.x*fill.y*mask;
      ${night?`float lit=step(.72,fract(sin(dot(floor(pane.xy),vec2(13.8,44.6)))*2132.));
        diffuseColor.rgb=tint*.029+w*lit*vec3(.9,.57,.25);`:`
        vec2 span=fwidth(pane.xy);
        diffuseColor.rgb=pane.z<0. ? tint*.75 : dayFacade(tint*.91,pane.xy,span,step(4.5,pane.z),vBayPhase);`}
    `);
    roof?.(s,'pane.z<0.');
  };
  function attach(parent,rows) {
    const count=rows.length/8;
    if(!count)return null;
    const geo=new T.InstancedBufferGeometry();
    geo.setAttribute('position',shape.pos);geo.setAttribute('faceUV',shape.detail);geo.setIndex(shape.index);
    const place=new T.InstancedBufferAttribute(new Float32Array(count*4),4);
    const style=new T.InstancedBufferAttribute(new Float32Array(count*4),4);
    const palette=new T.InstancedBufferAttribute(new Uint8Array(count),1);
    for(let j=0,i=0;j<count;j++,i+=8) {
      place.setXYZW(j,rows[i+1],0,rows[i+2],rows[i+3]);
      style.setXYZW(j,rows[i+4],rows[i+5],rows[i+6],rows[i]);
      palette.setX(j,rows[i+7]);
    }
    geo.setAttribute('place',place);geo.setAttribute('style',style);geo.setAttribute('palette',palette);
    geo.instanceCount=count;
    geo.boundingSphere=new T.Sphere(new T.Vector3(0,550,0),2500);
    const mesh=new T.Mesh(geo,material);
    mesh.name='world-blocks';parent.add(mesh);
    return {place,geo,style,count};
  }
  return {attach,dispose:()=>material.dispose()};
}
