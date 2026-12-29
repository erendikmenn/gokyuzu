import assert from 'node:assert/strict';
import {setupPage,SmallNode} from './small-dom.mjs';
import {Canvas} from './strict-canvas.mjs';
import spec from '../src/aircraft/a350/spec.js';

setupPage();
globalThis.Image=class {};
globalThis.OffscreenCanvas=Canvas;
globalThis.fetch=async()=>new Response('',{status:404});
// Layout is synchronous. A help tip may schedule a long dismiss timer.
const schedule=globalThis.setTimeout;
globalThis.setTimeout=(...args)=>schedule(...args).unref();
SmallNode.prototype.getContext=function(k){
  if(this.tagName==='CANVAS' && k==='2d')return this._cv ||= new Canvas().getContext('2d');
};
Object.defineProperty(SmallNode.prototype,'content',{get(){return this;}});
document.createDocumentFragment=()=>document.createElement('fragment');
const {createHUD}=await import('../src/ui/hud.js');
const holder=document.body;
const hud=createHUD(holder);
hud.setAircraft({id:spec.id,spec});
hud.setMode('compact');
const size=(w,h,touch=null)=>{
  holder.clientWidth=w;
  holder.clientHeight=h;
  hud.setTouchLayout(touch);
  const panel=sel=>document.querySelector(sel).style;
  const [speed,height,heading]=[...document.querySelectorAll('.gkh-tape')].map(x=>x.style);
  const x=s=>parseInt(s.left),y=s=>parseInt(s.top),width=s=>parseInt(s.width),tall=s=>parseInt(s.height);
  const info=panel('.gkh-info'),map=panel('.gkh-map'),sys=panel('.gkh-sys');
  if(!touch && w<675){
    assert.ok(Math.abs(x(heading)+width(heading)/2-w/2)<=1);
    assert.equal(info.boxSizing,'border-box');
    assert.ok(x(heading)>12+parseInt(info.maxWidth));
    assert.ok(x(heading)+width(heading)<w-116);
    if(w<370){
      assert.ok(width(map)+width(sys)+28<w);
      assert.ok(tall(sys)+14<106);
      assert.ok(tall(map)+14<106);
    }
    if(h<390){
      assert.ok(y(speed)+tall(speed)<h-12-tall(map));
      assert.ok(y(height)+tall(height)<h-12-tall(sys));
      assert.ok(h-12-tall(sys)>.68*h,'clear the wing on a level chase view');
    }
  }else{
    assert.equal(info.maxWidth,'');
    assert.equal(map.width,'');
  }
  return [width(heading),tall(sys)];
};
const wide=size(1360,768);
for(const [w,h] of [[320,568],[390,844],[500,330],[531,330],[570,320],[640,360],[667,375]])size(w,h);
size(531,330,{left:20,right:90,top:60,bottom:120,tape:100});
assert.deepEqual(size(1360,768),wide);
console.log('PASS heading clear of labels, short systems panel and unmodified touch and desktop layouts');
