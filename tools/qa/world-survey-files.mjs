import { closeSync, existsSync, openSync, readFileSync, readSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { readSurveys } from '../../src/maps/world/survey-index.js';

// Read staged survey ranges in place, without a browser or network.
// Resolve a files.json entry relative to the working directory first.
export async function surveyFiles([path,manifest,...dirs]) {
  if(!path)throw Error('Expected staged map.json');
  dirs.push(join(dirname(path),'map'),dirname(path));
  const index=JSON.parse(readFileSync(path,'utf8'));
  const files=manifest&&manifest!=='-'?JSON.parse(readFileSync(manifest,'utf8')):{};
  function read([hash,offset,size]) {
    if(!/^[0-9a-f]{24}$/.test(hash)||!Number.isSafeInteger(offset)||!Number.isSafeInteger(size)||
        offset<0||size<=0||offset+size>24*1024**2)throw Error('Invalid stage range');
    const name=hash+'.bin';
    const file=[files[hash],...dirs.map(d=>join(d,name))].find(f=>f&&existsSync(f));
    if(!file)throw Error('Missing '+name);
    const target=Buffer.alloc(size),fd=openSync(file,'r');
    try {
      if(readSync(fd,target,0,size,offset)!==size)throw Error('Short read '+file);
    } finally { closeSync(fd); }
    return target;
  }
  const raw=index.survey52?read(index.survey52):null;
  const surveys=raw?await readSurveys(raw):null;
  return {index,read,surveys,raw};
}
