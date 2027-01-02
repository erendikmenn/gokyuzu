// Install the game's weather for a specific flight, without starting audio.
import * as T from 'three';
import { cloudsWanted } from '../src/world-sf/clouds-gate.js';
import { installClouds } from '../src/world-sf/clouds.js';

export function gameWeather({renderer,scene,camera,world}, {kind='parcali',seed=5,preset='high',plan}={}) {
  const params = new URLSearchParams({hava:kind,tohum:seed});
  const quality = {id:preset,deviceClass:'desktop'};
  const wanted = cloudsWanted({params,quality,device:{kind:'desktop',tier:'apple'},webgl:true});
  const rig = { object:new T.Group(), bounds:{length:67} };
  const state = { scene,camera,world,choice:{map:'world'},quality,rig,paused:true };
  const clouds = installClouds({renderer,state,wanted,params,fine:preset==='ultra',plan});
  return { clouds,state };
}
