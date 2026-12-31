import { checkLandmarks, checkRoofs } from './world-landmark-central-europe.mjs';

checkLandmarks({
  'stephansdom':[136.4,.1,-4,12],
  'schonbrunn':[30.4,.1,0,8],
  'karlskirche':[72,.1,0,6],
  'vienna-city-hall':[104.3,.1,0,13],
  'riesenrad':[64.8,.1],
});

// Main roofs, the same in both levels of detail.
checkRoofs('stephansdom',[[-12.9,-32.8,35],[9.7,-32.8,41.4],[3.2,-32.8,54.6]]);
checkRoofs('schonbrunn',[[-84.9,-38,25.1],[70.8,-38,26.4],[14.2,10,24.6]]);
checkRoofs('karlskirche',[[-16.2,-20.9,17.7],[19.4,-5.2,21.2],[16.2,-26.2,44.1]]);
checkRoofs('vienna-city-hall',[[24.6,-24,34.9],[-61.5,48,29.7],[73.8,-36,33.3]]);
checkRoofs('riesenrad',[[0,30.5,37.2],[0,-5.1,63]]);
console.log('PASS Vienna: cathedral, palace, church, city hall and wheel');
