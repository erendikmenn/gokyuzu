import { Frustum, InstancedMesh, Matrix4, Sphere, Vector3 } from 'three';

// The stream already shares one render matrix and tint buffer between the
// trunk and the foliage of a species. Put the closest distant trees first
// so the matching near pack's leaf cards can draw that prefix. The source
// tiles, their ground samples and the full far draw remain unchanged.
function swap(a,i,j,size) {
  const end=(i+1)*size;
  for(let x=i*size,y=j*size;x<end;x++,y++) {
    const tmp=a[x];a[x]=a[y];a[y]=tmp;
  }
}

function select(source,cam,view,ball,scale,budget) {
  const {instanceMatrix:matrix,instanceColor:tint,count}=source;
  const m=matrix.array,c=tint.array;
  let n=0,changed=false;
  // Prioritize the first ring beyond the model change, even when the
  // nearest cells streamed last. Vary the outer limit with tree size.
  const inner=435*scale;
  for(let pass=0;pass<2&&n<budget;pass++) {
    for(let i=n;i<count&&n<budget;i++) {
      const k=i*16,x=m[k+12],y=m[k+13],z=m[k+14],size=m[k+5];
      const dx=x-cam.x,dy=y-cam.y,dz=z-cam.z;
      const limit=pass===0?inner:(420+Math.min(1.4,size)*172)*scale;
      if(dx*dx+dy*dy+dz*dz>limit*limit)continue;
      ball.center.set(x,y+10*size,z);
      ball.radius=18*size;
      if(!view.intersectsSphere(ball))continue;
      if(i!==n) {
        swap(m,n,i,16);
        swap(c,n,i,3);
        changed=true;
      }
      n++;
    }
  }
  if(changed){matrix.needsUpdate=true;tint.needsUpdate=true;}
  return n;
}

export function createLeafEdges(group) {
  const pairs=[];
  for(const part of group.children) {
    if(!part.isInstancedMesh||!part.name.endsWith('_lod0'))continue;
    const species=part.material?.name?.match(/^cards_(.+)$/)?.[1];
    if(!species||species==='shrub')continue;
    const source=group.children.find(m=>m.name==='tree_'+species+'_lod1'&&m.material?.name==='leaves_'+species+'_far');
    if(!source?.instanceColor)continue;
    const edge=new InstancedMesh(part.geometry,part.material,0);
    edge.name='tree_'+species+'_edge';
    edge.receiveShadow=true;
    edge.frustumCulled=false;
    edge.visible=false;
    pairs.push({source,edge,version:-1});
  }
  if(!pairs.length)return null;
  for(const {edge} of pairs)group.add(edge);
  const cam=new Vector3(),view=new Frustum(),pv=new Matrix4(),ball=new Sphere();
  return function update(camera,quality) {
    const enabled=quality?.cityShadows&&quality.treeDensity>=.95&&quality.deviceClass!=='software';
    const scale=quality?.treeDistance||1,budget=scale>1?320:240;
    let total=0,fresh=false;
    for(const pair of pairs) {
      const {source,edge}=pair;
      if(!enabled||!source.count) {
        edge.count=0;edge.visible=false;pair.version=-1;
        continue;
      }
      const m=source.instanceMatrix;
      if(m!==edge.instanceMatrix||m.version!==pair.version||scale!==pair.scale||source.count!==pair.count) {
        if(!fresh) {
          camera.getWorldPosition(cam);
          group.worldToLocal(cam);
          pv.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(group.matrixWorld);
          view.setFromProjectionMatrix(pv,camera.coordinateSystem,camera.reversedDepth);
          fresh=true;
        }
        edge.instanceMatrix=m;
        edge.instanceColor=source.instanceColor;
        edge.count=select(source,cam,view,ball,scale,budget);
        edge.visible=edge.count>0;
        pair.version=m.version;pair.scale=scale;pair.count=source.count;
      }
      total+=edge.count;
    }
    return total;
  };
}
