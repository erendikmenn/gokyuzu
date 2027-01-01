import { checkLandmarks, checkRoofs } from './world-landmark-central-europe.mjs';

checkLandmarks({
  'palace-of-culture':[237,.1,8,9],
  'warsaw-royal-castle':[60,.1],
  'national-stadium-warsaw':[100,.1,0,12],
});

// Main roofs, the same in both levels of detail.
checkRoofs('palace-of-culture',[[-76.9,-60,18],[76.9,-100,24.6],[0,20,113.2]]);
checkRoofs('warsaw-royal-castle',[[16.9,-35.5,12.2],[-33.8,-26.5,18.1],[50.8,27.5,19.2]]);
checkRoofs('national-stadium-warsaw',[[-107.7,-98.5,41.1],[43.1,-98.5,43.5]]);
console.log('PASS Warsaw: Palace of Culture, castle and stadium');
