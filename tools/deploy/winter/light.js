import * as T from 'three';

// Cool light from the aurora and warm reflected runway lights on grazing edges.
export function finish(mat,kind='paint') {
  mat.customProgramCacheKey=()=>kind;
  mat.onBeforeCompile=shader=>{
    const lens=`
      vec3 ray=reflect(-V,normal);
      float horizon=ray.y+.11+.04*sin(8.*ray.x);
      vec3 sky=mix(vec3(.009,.021,.115),vec3(.013,.24,.6),smoothstep(.05,.96,horizon));
      sky+=vec3(.03,.28,.33)*pow(max(0.,1.-abs(horizon+.23*ray.x-.46)),13.);
      vec3 ground=mix(vec3(.06,.02,.09),vec3(.008,.006,.052),smoothstep(-.8,0.,horizon));
      vec3 landscape=mix(ground,sky,smoothstep(.0,.06,horizon));
      float streak=abs(horizon+.17*ray.x+.105);
      float bulbs=pow(max(cos(ray.x*38.),0.),6.);
      landscape+=vec3(1.,.43,.09)*(.22+bulbs)*exp(-streak*36.);
      outgoingLight=landscape+min(outgoingLight*.62,vec3(.42));`;
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 V=normalize(vViewPosition);
      float edge=pow(1.-clamp(dot(normal,V),0.,1.),6.);
      float moon=smoothstep(-.82,.65,dot(normal,vec3(.86,.76,.0)));
      vec3 skyRim=vec3(.12,.53,1.)*(.24+1.33*moon);
      vec3 groundRim=vec3(.85,.25,.042)*max(0.,-normal.y);
      ${kind==='lens'?lens:''}
      outgoingLight+=.51*edge*(skyRim+groundRim);
      #include <opaque_fragment>
    `);
  };
  return mat;
}

// A single draw for halos, depth tested against the airframe. The bulbs stay on
// their sockets during a roll because their positions are local to the plane.
export function garland(parent,bulbs) {
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(bulbs.flatMap(b=>b.position.toArray()),3));
  geometry.setAttribute('tint',new T.Float32BufferAttribute(bulbs.flatMap(b=>new T.Color(b.color).toArray()),3));
  const uniforms={pixels:{value:1},time:{value:0}};
  const material=new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      uniform float pixels,time;
      attribute vec3 tint;
      varying vec3 bulb;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        p.z+=.096;
        gl_Position=projectionMatrix*p;
        gl_PointSize=max(2.,pixels*projectionMatrix[1][1]*length(modelMatrix[0].xyz)*.37/-p.z);
        bulb=tint*(.9+.1*sin(time*3.+position.x*5.));
      }`,
    fragmentShader:`
      varying vec3 bulb;
      void main(){
        vec2 p=gl_PointCoord-.5;
        float d=length(p)*2.;
        float pulse=exp(-4.6*d)+.45*exp(-d*d*58.);
        gl_FragColor=vec4(bulb+vec3(.38)*exp(-d*d*65.),pulse*.92*smoothstep(0.,.25,1.-d));
        #include <colorspace_fragment>
      }`
  });
  parent.add(new T.Points(geometry,material));
  return (height,t)=>{ uniforms.pixels.value=height; uniforms.time.value=t; };
}
