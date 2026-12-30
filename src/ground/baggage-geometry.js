import * as T from 'three';

// Indexed bevels carry the highlights around the corners. The zipper,
// webbing and paper are skins on those solids, with no hidden back faces.
function geometry() {
  const positions=[], normals=[], colors=[], indices=[];
  const rgb=new T.Color(), u=new T.Vector3(), v=new T.Vector3();
  function vertex(c, p, n) {
    positions.push(...p);
    normals.push(...n);
    rgb.setHex(c).toArray(colors,colors.length);
    return positions.length/3-1;
  }
  function cap(ids) {
    for(let i=2;i<ids.length;i++)indices.push(ids[0],ids[i-1],ids[i]);
  }
  function face(c,...points) {
    const a=new T.Vector3(...points[0]);
    u.fromArray(points[1]).sub(a);
    v.fromArray(points[2]).sub(a);
    const n=u.cross(v).normalize().toArray();
    cap(points.map(p=>vertex(c,p,n)));
  }
  function rim(c,y,x,z,r,ny=0) {
    const points=[[-x+r,-z],[-x,-z+r],[-x,z-r],[-x+r,z],
                  [x-r,z],[x,z-r],[x,-z+r],[x-r,-z]];
    return points.map(([a,b])=>{
      const n=ny ? [0,ny,0] : Math.abs(a)===x ? [Math.sign(a),0,0] : [0,0,Math.sign(b)];
      return vertex(c,[a,y,b],n);
    });
  }
  function skin(a,b) {
    for(let i=0;i<8;i++){
      const j=(i+1)%8;
      indices.push(a[i],a[j],b[j],a[i],b[j],b[i]);
    }
  }
  // Run a narrow strip over a profile in the XY plane.
  function band(c,z,w,...path) {
    for(let i=1;i<path.length;i++){
      const [a,b]=path[i-1],[x,y]=path[i];
      face(c,[a,b,z-w],[a,b,z+w],[x,y,z+w],[x,y,z-w]);
    }
  }
  function finish() {
    const g=new T.BufferGeometry();
    for(const [name,values] of [['position',positions],['normal',normals],['color',colors]])
      g.setAttribute(name,new T.Float32BufferAttribute(values,3));
    g.setIndex(indices);
    return g;
  }
  return { cap, face, rim, skin, band, finish };
}

export function shell(soft) {
  const {cap,rim,skin,face,band,finish}=geometry();
  const base=rim(0xcdd4dd,0,.178,.251,.017,-1);
  const lower=rim(0xdce1e8,.023,.2,.273,.031);
  const upper=rim(0xffffff,soft?.17:.18,.2,.273,.031);
  const lid=rim(0xffffff,soft?.191:.204,.177,.25,.016,1);
  cap(base.slice().reverse());
  skin(base,lower);skin(lower,upper);skin(upper,lid);cap(lid);
  if(soft) {
    const pocket=rim(0xc4cddd,.191,.174,.234,.038);
    const top=rim(0xf4f7ff,.21,.155,.217,.027,1);
    skin(pocket,top);cap(top);
    for(const z of [-.045,.148]){
      band(0x676d7a,z,.006,[-.153,.2104],[.153,.2104]);
      band(0xffffff,z-.006,.002,[-.153,.211],[.153,.211]);
    }
  } else {
    // Five shallow, tapered ribs with a lighter sunward edge.
    for(let i=-2;i<=2;i++){
      const x=.069*i;
      face(0xfaffff,[x-.015,.204,-.212],[x-.015,.204,.212],[x,.21,.19],[x,.21,-.19]);
      face(0xc4ccd7,[x,.21,-.19],[x,.21,.19],[x+.015,.204,.212],[x+.015,.204,-.212]);
      for(const s of [-1,1])
        face(0xe3eafa,[x-s*.015,.204,s*.212],[x+s*.015,.204,s*.212],[x,.21,s*.19]);
    }
  }
  return finish();
}

export function hardware() {
  const {rim,skin,face,band,finish}=geometry();
  const black=0x1b2130, webbing=0x30374a, steel=0xc4ced4;
  skin(rim(black,.094,.201,.274,.031),rim(black,.107,.201,.274,.031));
  band(webbing,.09,.02,[-.202,.026],[-.202,.181],[-.17,.211],
    [.17,.211],[.202,.181],[.202,.026]);
  band(black,.09,.027,[.044,.213],[.113,.213]);
  band(steel,.09,.02,[.05,.214],[.107,.214]);
  band(webbing,.09,.012,[.056,.215],[.101,.215]);

  for(const s of [-1,1]){
    // Zipper pull and stowed telescopic rails.
    const x=.202*s;
    face(steel,[x,.093,-.138*s],[x,.116,-.138*s],[x,.116,-.075*s],[x,.093,-.075*s]);
    const a=.053*s;
    band(steel,.284,.015,[a-.009,.089],[a-.009,.109],[a+.009,.109],[a+.009,.089],[a-.009,.089]);
    // Four recessed spinners. Only the arc projecting out of the corner
    // block is exposed. The two little polished hubs face outwards.
    for(const y of [.051,.151]){
      const edge=t=>[[t,y+.023,-.27],[t,y+.023,-.295],[t,y,-.317],
        [t,y-.023,-.295],[t,y-.023,-.27]];
      const l=edge(s*.145-.018), r=edge(s*.145+.018);
      face(black,...l);face(black,...r.slice().reverse());
      for(let i=1;i<l.length;i++)face(webbing,l[i-1],r[i-1],r[i],l[i]);
      const h=s*.164;
      face(steel,[h,y-.01,-.293-.01*s],[h,y+.01,-.293-.01*s],
        [h,y+.01,-.293+.01*s],[h,y-.01,-.293+.01*s]);
    }
  }
  band(black,.301,.012,[-.077,.085],[-.077,.113],[.077,.113],[.077,.085],[-.077,.085]);
  for(const s of [-1,1])
    face(black,[-.077,.099-.014*s,.301+.012*s],[.077,.099-.014*s,.301+.012*s],
      [.077,.099+.014*s,.301+.012*s],[-.077,.099+.014*s,.301+.012*s]);
  // Folded side grip, recessed below the edge of the neighbouring slot.
  band(black,0,.063,[.199,.114],[.216,.114],[.216,.088],[.199,.088]);
  for(const s of [-1,1])
    face(black,[.199,.101-.013*s,.063*s],[.216,.101-.013*s,.063*s],
      [.216,.101+.013*s,.063*s],[.199,.101+.013*s,.063*s]);

  // Adhesive routing tag with an orange station stripe and barcode.
  band(0xfff5dc,-.109,.088,[-.122,.211],[-.035,.211]);
  band(0xfa671c,-.18,.014,[-.122,.212],[-.035,.212]);
  for(let i=0;i<5;i++)band(black,-.126+.013*i,i%2?.004:.002,[-.114,.212],[-.043,.212]);
  return finish();
}
