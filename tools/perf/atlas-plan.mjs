// Matched paths at 1080p. Two separate profiles, identical build, order reversed by device.
import { pathToFileURL } from 'node:url';

const legs = [
  ['cukurova',585338,430876,38,230,83],
  ['oludeniz',22722,497337,41,760,92],
  ['adana',585338,430876,344,6200,205],
  ['kapadokya',519150,237058,330,1860,91],
  ['erciyes',568532,246943,45,3840,82]
];

export function atlasPlan(gpu, base = 'http://localhost:5819/') {
  if (!['low', 'high'].includes(gpu)) throw Error('Invalid GPU profile');
  const order = gpu === 'high' ? ['A','B'] : ['B','A'];
  const pages = order.map(tag => ({
    id: 'tr-' + tag, map: 'tr', aircraft: 'a320neo', spawn: 'TR-AIR-ERCIYES', quality: gpu, w: 1920, h: 1080, pr: 1, dpr: 1,
    extra: '&fps=0&telemetry=0&clouds=0&look=cinema' + (tag === 'B' ? '&terrainExp=atlas' : ''),
    poses: legs.map(([id,x,z,hdg,alt,v]) => ({id,x,z,hdg,alt,v,min:4000,ms:7500,burst:32,gpu:0})),
  }));
  return {label:'atlas-'+gpu,gpu,base,browser:{channel:'chrome'},pages};
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(atlasPlan(...process.argv.slice(2))));
