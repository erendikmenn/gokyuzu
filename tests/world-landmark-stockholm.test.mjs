import { checkLandmarks, checkRoofs } from './world-landmark-central-europe.mjs';

checkLandmarks({
  'stockholm-city-hall':[106,.1],
  'stockholm-palace':[46.4,.1],
  'riddarholmen-church':[86.6,.1],
  'stockholm-globe':[86.2,.1,0,6],
});

// Main roofs, the same in both levels of detail.
checkRoofs('stockholm-city-hall',[[-62.8,0,25.5],[52.3,-6.5,31.2],[10.5,25.8,31.7]]);
checkRoofs('stockholm-palace',[[0,50.5,28.4],[-97.8,-50.5,21.8],[48.9,0,28.5]]);
checkRoofs('riddarholmen-church',[[-33.2,6.2,13.1],[0,-3.1,19.5],[0,0,24.2],[18.9,-12.2,30],[21.2,13.2,24.6]]);
checkRoofs('stockholm-globe',[[52.3,-21.5,14.9],[0,64.6,14.3]]);
console.log('PASS Stockholm: city hall, palace, church and globe');
