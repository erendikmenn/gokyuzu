import { checkLandmarks, checkRoofs } from './world-landmark-central-europe.mjs';

checkLandmarks({
  'saint-basil':[65,.1],
  'kremlin-wall':[71,.1],
  'kremlin-cathedrals':[81,.1],
  'christ-the-saviour':[103.4,.1],
  'bolshoi':[39.4,.1],
  'moscow-university':[239.8,.1],
  'ostankino':[540,.1],
});

// Main roofs, the same in both levels of detail.
checkRoofs('saint-basil',[[-4.3,12,13.2],[4.3,-4,35.9]]);
checkRoofs('kremlin-wall',[[-209.2,.8,12.1],[0,-28.8,6.4]]);
checkRoofs('kremlin-cathedrals',[[-53.8,-13.8,21.6],[0,-41.5,23.6]]);
checkRoofs('christ-the-saviour',[[0,24.6,42],[33.2,-12.3,46.7],[-66.5,-24.6,4]]);
checkRoofs('bolshoi',[[-29.2,-47.7,23.3],[5.8,-47.7,37.8]]);
checkRoofs('moscow-university',[[-173.8,-73.8,35.9],[208.6,-73.8,47.3],[104.3,-44.3,82.9]]);
checkRoofs('ostankino',[[24.6,-9.8,9.8],[14.8,-4.9,43.5]]);
console.log('PASS Moscow: Kremlin, cathedrals, theatre, university and tower');
