import { checkLandmarks, checkRoofs } from './world-landmark-central-europe.mjs';

checkLandmarks({
  'christiansborg':[106,.1],
  'marble-church-copenhagen':[79,.1],
  'our-saviour-copenhagen':[90,.1],
  'rosenborg':[47,.1],
});

// Main roofs, the same in both levels of detail.
checkRoofs('christiansborg',[[36.9,-30.5,27.7],[-46.2,-20.3,38],[0,-50.8,36.4],[27.9,36,26],[-27.9,36,26],[0,-34,105.1]]);
checkRoofs('marble-church-copenhagen',[[0,23.8,29.4],[14.8,-9.5,44]]);
checkRoofs('our-saviour-copenhagen',[[-20,-4.5,27],[0,-4.5,33.9],[20,-8.9,20.2]]);
checkRoofs('rosenborg',[[0,4.3,16],[0,0,21.4],[-11.5,-10.8,25.5]]);
console.log('PASS Copenhagen: palace, churches and Rosenborg');
