import json,sys
d=sys.argv[1]; J=json.load(open(d+'/job.json')); print(J['runs'],{k:[x for x in v if '/map/' in x[0]] for k,v in J['missing'].items()},{k:v['commit'] for k,v in J['versions'].items()})
for l in open(d+'/survey.jsonl'):
    r=json.loads(l)
    if 'note' not in r: print('BOZUK',json.dumps(r)[:500]); continue
    n=r['note'];s=n['stats'];p=r['play']; print(r['key'],n['cls'],n['lod'],'fps',p['fps'],'max',p['max'],{k:v for k,v in p.items() if k.startswith('over') and not isinstance(v,list)},'cpu',p.get('cpu'),'kart',(r.get('gpuMs') or {}).get('ms'),'bina',s.get('buildings'),s.get('cityCulled'))
