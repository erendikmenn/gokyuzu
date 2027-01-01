import json,collections,bisect,gzip,sys
for k in sys.argv[2:] or ['luanda-A1','luanda-B1','addis-A1','addis-B1']:
    B=f'{sys.argv[1]}/resim/{k}-hizli'; D=json.load(open(B+'.frames.json')); W0,W1=D['from'],D['to']
    E=json.load(gzip.open(B+'.trace.json.gz')); E=E['traceEvents'] if isinstance(E,dict) else E
    s0=[e for e in E if e['name']=='survey-start']; s0=s0[0]; T0=s0['ts']-s0['args']['data']['startTime']*1000
    p=json.load(open(B+'.cpuprofile')); N={x['id']:x for x in p['nodes']}; par={c:x['id'] for x in p['nodes'] for c in x.get('children',[])}
    def nm(i): return N[i]['callFrame']['functionName'] or '·'+N[i]['callFrame']['url'].split('/')[-1]+':'+str(N[i]['callFrame']['lineNumber']+1)
    memo={}
    def chain(i):
        if i not in memo:
            o=[];j=i
            while j in N: o.append(nm(j)); j=par.get(j)
            memo[i]=o
        return memo[i]
    t=p['startTime'];S=[]
    for s,d in zip(p['samples'],p['timeDeltas']): t+=d; S.append(((t-T0)/1000-W0,s))
    TS=[x[0] for x in S]
    F=[f for f in D['frames'] if f[3]]; G=[(a[0],b[0],b[0]-a[0]) for a,b in zip(F,F[1:])]
    def prof(a,b,se,inc):
        for q in range(bisect.bisect_left(TS,a),bisect.bisect_left(TS,b)):
            dt=TS[q+1]-TS[q] if q+1<len(TS) else .3; c=chain(S[q][1]); se[c[0]]+=dt
            for x in set(c): inc[x]+=dt
    print('\n=====',k,'örnek',round(TS[0]),round(TS[-1]),'adım',round((TS[-1]-TS[0])/len(TS),2),'çizilen kare',len(F))
    for nme,L in(('bütün',[g for g in G]),('25+ ms',[g for g in G if g[2]>25]),('33+ ms',[g for g in G if g[2]>33])):
        if not L: continue
        se=collections.Counter();inc=collections.Counter()
        for g in L: prof(g[0],g[1],se,inc)
        n=len(L); print('--',nme,n,'kare, ort',round(sum(g[2] for g in L)/n,1),'ms; boş',round((se['(idle)'])/n,2),'program',round(se['(program)']/n,2),'çöp',round(se['(garbage collector)']/n,2))
        print('  seçili:',{x:round(inc[x]/n,2) for x in('settle','radialCoverage','resize','refresh','bufferSubData','bufferData','texSubImage2D','texSubImage3D','getBufferSubData','drawElements','drawArrays','multiDrawElementsWEBGL','update')})
        print('  öz:',[(x,round(v/n,2)) for x,v in se.most_common(16) if x not in('(idle)','(program)')])
        print('  kapsayan:',[(x,round(v/n,2)) for x,v in inc.most_common(44) if x not in('(root)','(idle)','(program)')])
    by=collections.Counter()
    for q in range(len(S)-1):
        if 0<=S[q][0]<=W1-W0:
            c=chain(S[q][1])
            if c[0] in('bufferSubData','bufferData'): by[' < '.join(c[:9])]+=TS[q+1]-TS[q]
    print('  tampon:',[(a,round(b)) for a,b in by.most_common(6)])
    gp=[e for e in E if e['name']=='GPUTask' and 'dur' in e]; gt=sum(e['dur'] for e in gp if W0<=(e['ts']-T0)/1000<=W1)/1000; print('  GPU süreci',round(gt/len(F),2),'ms/kare')
