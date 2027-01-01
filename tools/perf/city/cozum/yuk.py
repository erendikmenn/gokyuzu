import json,sys,collections
for l in open(sys.argv[1]+'/survey.jsonl'):
    r=json.loads(l); n=r['note']; k=r['key'].split('/')[0]
    if r['pose']!=(sys.argv[2] if len(sys.argv)>2 else r['pose']): continue
    L=n['links']; R=n['ready']; pre=[x for x in L if x[0]<R]; c=collections.Counter(x[2] for x in pre); nm=collections.defaultdict(list)
    for x in pre: nm[x[1]].append(x)
    dup=sum(v-1 for v in c.values()); 
    print(k,r['pose'],n['kind'],'hazır',R and round(R),'bağlama',len(pre),'ayrı kaynak',len(c),'aynı kaynak yine',dup,'sonra',len(L)-len(pre),'bağlama ms',round(sum(x[4] for x in pre)),'| ',{a:b for a,b in (n['prewarm'] or {}).items() if not isinstance(b,(list,dict))})
    last=L
    if k.endswith('1'): print('   ',sorted(((a,len(v)) for a,v in nm.items() if len(v)>1),key=lambda q:-q[1])[:25])
