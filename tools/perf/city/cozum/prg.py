import json,gzip,collections,bisect,statistics as st
for k in('luanda-A1','luanda-B1','addis-A1','addis-B1'):
    B=f'prf/resim/{k}-hizli'; D=json.load(open(B+'.frames.json')); W0=D['from']
    E=json.load(gzip.open(B+'.trace.json.gz')); E=E['traceEvents'] if isinstance(E,dict) else E
    s0=[e for e in E if e['name']=='survey-start'][0]; T0=s0['ts']-s0['args']['data']['startTime']*1000
    g=sorted(((e['ts']-T0)/1000-W0,e['dur']/1000) for e in E if e['name']=='GPUTask' and 'dur' in e); s=[x[0] for x in g]
    def busy(a,b):
        i=max(0,bisect.bisect_left(s,a)-60); return sum(max(0,min(b,x+d)-max(a,x)) for x,d in g[i:bisect.bisect_left(s,b)])
    F=[f for f in D['frames'] if f[3]]; G=[(b[0]-a[0],busy(a[0],b[0]),a[5],b[5],b[2],b[0]) for a,b in zip(F,F[1:])]
    print(k); 
    for n,L in(('hepsi',G),('25+',[x for x in G if x[0]>25]),('33+',[x for x in G if x[0]>33])):
        if L: print('  ',n,len(L),'GPU süreci',round(st.mean(x[1] for x in L),1),'/',round(st.mean(x[0] for x in L),1),'yük MB (önceki+bu)',round(st.mean(x[2]+x[3] for x in L),2),'işl',round(st.mean(x[4] for x in L),1))
    for lo,hi in((0,.1),(.1,.5),(.5,1),(1,2),(2,4),(4,99)):
        L=[x for x in G if lo<=max(x[2],x[3])<hi]
        if L: print('   yük',lo,hi,'kare',len(L),'25+ payı %',round(100*sum(x[0]>25 for x in L)/len(L),1),'GPU süreci',round(st.mean(x[1] for x in L),1),'aralık',round(st.mean(x[0] for x in L),1))
    L=collections.Counter()
    for e in E:
        if 'dur' in e and e.get('pid')==next(x['pid'] for x in E if x['name']=='GPUTask') and e['dur']>2000: L[e['name']]+=e['dur']/1000
    print('   GPU süreci olayları',[(a,round(b)) for a,b in L.most_common(12)])
