import json,sys,os
from esik import cross
d=sys.argv[1]; J=json.load(open(d+'/job.json'))['job']; C={c['id']:c for c in J['cities']}; tot={}
for l in open(d+'/survey.jsonl'):
    r=json.loads(l); k=r['key'].split('/')[0]; cid=k[:-3]; side=k[-2]; p=[x for x in C[cid]['poses'] if x['id']==r['pose']][0]
    D=json.load(open(f"{d}/resim/{r['key'].replace('/','-')}.frames.json")); F=[f for f in D['frames'] if f[3]]; card={round(c[0]):c[1] for c in (D["card"] or []) if c[0] is not None}
    cap=lambda t:[x for x in D['pace'] if x[0]<=t][-1][2] if [x for x in D['pace'] if x[0]<=t] else '?'
    W=[(b[0],b[0]-a[0],b[2],b[5],cap(b[0]),next((v for q,v in card.items() if abs(q-b[0])<2),None)) for a,b in zip(F,F[1:]) if b[0]-a[0]>33.4]
    tot.setdefault((cid,r['pose'],side),[]).append(len(W))
    print(r['key'],r['at'][11:19],'kare/sn',r['play']['fps'],'sys',(r['side'] or {}).get('cpu'),'sınır',[(x[0],x[2]) for x in D['pace']],'33+',len(W))
    for w in W: print('    %.2f sn  %d ms  işl %.0f  yük %.1f MB  sınır %s kart %s'%(w[0]/1000,w[1],w[2],w[3],w[4],w[5]))
for c in C.values():
    for p in c['poses']: print(c['id'],p['id'],cross(c,p))
print(tot)
