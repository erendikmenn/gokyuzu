import { checkLandmarks, checkRoofs } from './world-landmark-central-europe.mjs';
import { close, measure } from './world-landmark-measure.mjs';

checkLandmarks({
  'saint-basil':[65,.1],
  'kremlin-wall':[71,.1,0,10],
  'kremlin-cathedrals':[81,.1,0,12],
  'christ-the-saviour':[103.4,.1,0,8],
  'bolshoi':[39.4,.1,0,8],
  'moscow-university':[239.8,.1,0,8],
  'ostankino':[540,.1],
});

// Main roofs, the same in both levels of detail.
checkRoofs('saint-basil',[[-4.3,12,13.2],[4.3,-4,35.9]]);
// Its eight domes at the points of the compass, the four large ones higher.
for(const detail of [false,true]) {
  const m=measure('saint-basil',detail);
  // Beside the axis. In the middle only the cross and the drum are hit.
  for(const [x,z] of [[0,-13.6],[0,14.2],[14.4,0],[-15,.8]])close(m.roof(x+2,z),43.2,1.8,'large dome at '+x+','+z);
  for(const [x,z] of [[-8.6,-7.3],[8.4,-7.6],[8.8,7.2],[-8.2,7.7]])close(m.roof(x+1.4,z),32.7,1.3,'small dome at '+x+','+z);
  m.dispose();
}
checkRoofs('kremlin-wall',[[-209.2,.8,12.1],[0,-28.8,6.4],[-264,1.6,60.2]]);
checkRoofs('kremlin-cathedrals',[[-53.8,-13.8,21.6],[0,-41.5,23.6],[-45,-3,24.8],[-10,-67.5,16.9]]);
checkRoofs('christ-the-saviour',[[0,24.6,42],[33.2,-12.3,46.7],[-66.5,-24.6,4]]);
checkRoofs('bolshoi',[[-29.2,-47.7,23.3],[5.8,-47.7,37.8]]);
checkRoofs('moscow-university',[[-173.8,-73.8,35.9],[208.6,-73.8,47.3],[104.3,-44.3,82.9]]);
checkRoofs('ostankino',[[24.6,-9.8,9.8],[14.8,-4.9,43.5],[8,0,358],[6,0,363.1]]);
console.log('PASS Moscow: Kremlin, cathedrals, theatre, university and tower');
