import assert from 'node:assert/strict';
import { close, measure } from './world-landmark-measure.mjs';

for(const detail of [false,true]) {
  const y=measure('yivli-minare',detail);
  close(y.site.bearing,26.6);
  const x=20.89,z=2.85;
  close(y.max.y,39.62);
  close(y.roof(x,z),39.62);
  assert.ok(y.count(v=>Math.abs(v.y-38.25)<.001)>=8,'top of cone');
  for(const v of [3.84,6.45,9.56,12.61,28.97,30.38,31.23,34.81])
    assert.ok(y.count(p=>Math.abs(p.y-v)<.001&&p.x>17)>3,'section '+v);
  function radius(a,h) {
    const s=Math.sin(a),c=Math.cos(a);
    const q=y.hit([x+4*s,h,z+4*c],[-s,0,-c]);
    return Math.hypot(q.x-x,q.z-z);
  }
  close(radius(0,2),2.59,.032);
  close(radius(Math.PI/2,2),2.61,.032);
  for(let i=0;i<8;i++) {
    const a=i*Math.PI/4;
    assert.ok(radius(a,20)-radius(a+Math.PI/8,20)>.34,'deep flutes');
    assert.ok(radius(a,14)>radius(a,28)+.11,'taper');
  }
  for(const s of [-1,1])for(let j=-1;j<=1;j++)
    close(y.roof(1.96+7.16*j,3.52*s),10.4,.01,'six domes');
  close(y.roof(-11.12,0),8.75,.11,'hipped aisle');
  assert.equal(y.roof(16,2.85),undefined,'detached minaret');
  assert.equal(y.roof(4,-10.46),undefined,'footway');
  y.dispose();

  const c=measure('antalya-clock',detail);
  close(c.site.bearing,336);
  close(c.roof(0,0),22);
  close(c.roof(0,3.23),10.88);
  assert.equal(c.roof(4.61,-3.21),undefined,'pentagonal bastion');
  for(let i=0;i<4;i++) {
    const s=Math.sin(i*Math.PI/2),t=Math.cos(i*Math.PI/2);
    const depth=(u,y)=>{
      const p=c.hit([7*s+u*t,y,7*t-u*s],[-s,0,-t]);
      return p?p.x*s+p.z*t:-Infinity;
    };
    close(depth(0,14.15),2.328,.01,'clock face');
    if(detail)for(const u of [-1.03,0,1.03])
      assert.ok(depth(u,17.027)<1.81,'open belfry');
    assert.ok(depth(.7,17.029)>1.96,'stone pier');
    assert.ok(depth(0,18.92)>1.69&&depth(0,20.28)<.96,'restored dome');
  }
  c.dispose();

  const a=measure('hadrian-gate',detail);
  close(a.site.bearing,48.4);
  for(const x of [-5.27,0,5.27]) {
    for(const s of [-1,1]) {
      close(a.hit([x,2,0],[s,0,0]).x,x+2.075*s,.01,'4.15 m opening');
      for(const u of [-1.52,0,.14,1.52])
        assert.equal(a.hit([x+u,2.5,s*15],[0,0,-s]),undefined,'clear passage');
    }
    close(a.hit([x,2.5,0],[0,1,0]).y,6.195,.066,'vault');
    close(a.roof(x,0),7.94);
  }
  for(const s of [-1,1]) {
    for(const u of [-7.905,-2.635,2.635,7.905])
      close(a.hit([u,3.73,6*s],[0,0,-s]).z,3.78*s,.064,'freestanding column');
    close(a.hit([0,3.1,6],[s,0,0]).x,8.905*s,.04,'17.81 m between towers');
    assert.ok(a.roof(s*13.3,2)>11.79);
  }
  assert.ok(a.roof(-13.3,2)>a.roof(13.3,2)+.72,'distinct tower heights');
  if(detail)for(const x of [-5.27,0,5.27])for(let k=-2;k<=2;k++)
    assert.equal(a.count(p=>Math.abs(Math.hypot(p.x-x,p.y-4.12)-2.122)<.0001&&
      Math.abs(Math.abs(p.z-k*.504)-.121)<.0001),15*2,'coffers');
  a.dispose();

  const h=measure('hidirlik',detail);
  close(h.site.bearing,222);
  close(h.roof(0,0),19.14,.01,'flagpole');
  close(h.roof(.76,0),14,.01,'stone platform');
  close(h.roof(5,0),13.39,.01,'terrace');
  close(h.roof(8.37,0),6.879,.01,'square podium');
  for(const s of [-1,1]) {
    close(h.hit([19*s,4,4],[-s,0,0]).x,8.6*s,.056,'podium width');
    close(h.hit([2.3,4,19*s],[0,0,-s]).z,8.65*s,.056,'podium depth');
    close(h.hit([0,11,19*s],[0,0,-s]).z,7.95*s,.055,'visible exterior drum');
  }
  assert.equal(h.roof(7.99,12),undefined,'outside the wall');
  h.dispose();
}
console.log('PASS Antalya fluted minaret, six domes, restored clock, three open arches and coastal tower');
