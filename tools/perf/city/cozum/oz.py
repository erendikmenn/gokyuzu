import json,collections,sys
d=sys.argv[1]; j=json.load(open(d+'/job.json')); print(j.get('runs'),j.get('lack'),{k:[x for x in v if '/map/' in x[0]] for k,v in j['missing'].items()},{k:v['commit'] for k,v in j['versions'].items()})
T=collections.defaultdict(lambda:[0,0,0]); C=collections.defaultdict(list); S=collections.defaultdict(set)
for l in open(d+'/survey.jsonl'):
    r=json.loads(l)
    if r.get('failed'): print('FAILED',r['key'],r['failed'][:200]); continue
    c,v=r['key'].rsplit('-',1)[0],r['key'].rsplit('-',1)[1][0]; p=r['play']; f=r['facts']; T[v][0]+=1;T[v][1]+=p['over33'];T[v][2]+=p['over50']
    C[(c,r['pose'],v)].append((p['fps'],p['p99'],p['max'],p['over33'],p['over50'],p['cpu'],r['gpuMs']['ms'],p['draws'],p['ktris'],f['buildings'])); S[(c,v)].add(str(f['sets']))
    s=[x for x in p['slow'] if x[1]>33]
    if s: print(r['key'],r['pose'],s)
    E=[e for e in r['errors'] if '404' not in e and 'CACHE_OP' not in e]; E and print(r['key'],E[:3])
for k,v in sorted(C.items()): print(k,['%.1f/%.0f/%.0f/%d/%d'%x[:5] for x in v],'cpu %.1f gpu %.1f draws %.0f ktri %.0f bina %.0f'%tuple(sum(x[i] for x in v)/len(v) for i in (5,6,7,8,9)))
print(dict(T)); print(dict(S))
