import json,sys
from collections import defaultdict
D=defaultdict(lambda:defaultdict(list));W=set()
for l in open(sys.argv[1]+'/survey.jsonl'):
    r=json.loads(l); k=r['key'].split('/')[0]; f=r['facts']; D[(k[:-3],r['pose'])][k[-2]].append((f['meterMB']['gpu'],f['meterMB']['peak'],f['cap'],r['loadMs']))
    for e in r['errors']:
        if '404' not in e and 'CACHE_OP' not in e: W.add(e[:140])
for k,v in D.items(): print(k,dict(v))
print(W); print([(k,[x for x in v if 'catalog' not in x[0] and 'cdn' not in x[0]]) for k,v in json.load(open(sys.argv[1]+'/job.json'))['missing'].items()])
