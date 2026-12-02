"""Portable MLP (numpy): inference for exported models, group-aware retraining and honest evaluation."""
import numpy as np, json, os, time
from . import geo
BASE=os.path.join(os.path.dirname(__file__),'..')
FEATURES=['LINEAMENT_DENS_1KM','LINEAMENT_DENS_3KM','FAULT_PROXY_DENS_1KM','FAULT_PROXY_DENS_3KM','DIST_LINEAMENT_M','DIST_FAULT_PROXY_M']
CAT='GEOLOGY_CODE'; GEO_CODES=[1.0,2.0,3.0,4.0]

def _act(h,a): return np.maximum(h,0) if a=='relu' else np.tanh(h)
def predict_one(m,X):
    n=(np.column_stack([X[k] for k in m['num']])-np.array(m['mean']))/np.array(m['scale'])
    c=np.column_stack([(np.asarray(X[m['cat'][0]])==v).astype(float) for v in m['categories'][0]]); h=np.c_[n,c]
    for i,(W,b) in enumerate(zip(m['weights'],m['biases'])):
        h=h@np.array(W)+np.array(b)
        if i<len(m['weights'])-1: h=_act(h,m['activation'])
    return 1/(1+np.exp(-h[:,0]))
def predict(model,X): return np.mean([predict_one(m,X) for m in model['models']],axis=0)
def published(): return json.load(open(os.path.join(BASE,'data/mlp_published.json')))

# ---------- metrics
def auc(y,p):
    y=np.asarray(y); o=np.argsort(p); r=np.empty(len(p)); r[o]=np.arange(1,len(p)+1)
    # average ranks for ties
    ps=np.asarray(p)[o]; i=0
    while i<len(ps):
        j=i
        while j+1<len(ps) and ps[j+1]==ps[i]: j+=1
        if j>i: r[o[i:j+1]]=(i+j+2)/2
        i=j+1
    n1=y.sum(); n0=len(y)-n1
    return float((r[y==1].sum()-n1*(n1+1)/2)/(n1*n0)) if n1 and n0 else float('nan')
def metrics(y,p,thr=0.5):
    y=np.asarray(y).astype(int); yh=(np.asarray(p)>=thr).astype(int); tp=int(((yh==1)&(y==1)).sum()); tn=int(((yh==0)&(y==0)).sum()); fp=int(((yh==1)&(y==0)).sum()); fn=int(((yh==0)&(y==1)).sum())
    n=len(y); oa=(tp+tn)/n; pr=tp/(tp+fp) if tp+fp else 0.0; rc=tp/(tp+fn) if tp+fn else 0.0; f1=2*pr*rc/(pr+rc) if pr+rc else 0.0
    pe=((tp+fp)*(tp+fn)+(tn+fn)*(tn+fp))/n**2; kp=(oa-pe)/(1-pe) if pe<1 else 0.0
    return dict(OA=oa,Precision=pr,Recall=rc,F1=f1,AUC=auc(y,p),Kappa=kp)

# ---------- training
class Net:
    def __init__(s,hidden,alpha,act,seed): s.h,s.alpha,s.act,s.seed=hidden,alpha,act,seed
    def fit(s,X,y,iters=500,lr=0.02):
        rng=np.random.default_rng(s.seed); n,d=X.shape
        W1=rng.normal(0,np.sqrt(2/(d+s.h)),(d,s.h)); b1=np.zeros(s.h); W2=rng.normal(0,np.sqrt(2/(s.h+1)),(s.h,1)); b2=np.zeros(1)
        P=[W1,b1,W2,b2]; m=[np.zeros_like(p) for p in P]; v=[np.zeros_like(p) for p in P]; y=y.reshape(-1,1)
        for t in range(1,iters+1):
            z1=X@W1+b1; a1=_act(z1,s.act); z2=a1@W2+b2; p=1/(1+np.exp(-z2)); g2=(p-y)/n
            gW2=a1.T@g2+s.alpha*W2/n; gb2=g2.sum(0); ga1=g2@W2.T; gz1=ga1*((z1>0) if s.act=='relu' else (1-a1**2))
            gW1=X.T@gz1+s.alpha*W1/n; gb1=gz1.sum(0)
            for i,g in enumerate([gW1,gb1,gW2,gb2]):
                m[i]=0.9*m[i]+0.1*g; v[i]=0.999*v[i]+0.001*g*g; P[i]-=lr*(m[i]/(1-0.9**t))/(np.sqrt(v[i]/(1-0.999**t))+1e-8)
        s.P=P; return s
    def proba(s,X):
        W1,b1,W2,b2=s.P; return (1/(1+np.exp(-(_act(X@W1+b1,s.act)@W2+b2))))[:,0]

def design(rows,mean=None,scale=None):
    N=np.column_stack([rows[k] for k in FEATURES]).astype(float)
    if mean is None: mean=N.mean(0); scale=N.std(0); scale[scale==0]=1
    C=np.column_stack([(rows[CAT]==v).astype(float) for v in GEO_CODES]); return np.c_[(N-mean)/scale,C],mean,scale

def group_split(groups,y,seed,fr=(0.70,0.15,0.15)):
    rng=np.random.default_rng(seed); ug=np.unique(groups); lab={g:int(round(y[groups==g].mean())) for g in ug}; part=np.empty(len(y),object)
    for cls in (0,1):
        gs=[g for g in ug if lab[g]==cls]; rng.shuffle(gs); n=sum((groups==g).sum() for g in gs); acc=0
        for g in gs:
            k=groups==g; f=acc/n if n else 0; part[k]='train' if f<fr[0] else ('val' if f<fr[0]+fr[1] else 'test'); acc+=k.sum()
    return part

def make_groups(rows):
    """Records sharing a 30 m pixel, or an identical yield+depth record, are one group (prevents leakage)."""
    n=len(rows['label']); parent=list(range(n))
    def f(i):
        while parent[i]!=i: parent[i]=parent[parent[i]]; i=parent[i]
        return i
    for key in ('pixel','yd'):
        seen={}
        for i,k in enumerate(rows[key]):
            if key=='yd' and (k is None or 'nan' in str(k)): continue
            if k in seen: parent[f(i)]=f(seen[k])
            else: seen[k]=i
    return np.array([f(i) for i in range(n)])

GRID=[(8,10.0,'tanh'),(16,10.0,'relu')]
def evaluate(rows,repeats=10,iters=1500):
    """Repeated 70/15/15 group-aware splits; model chosen on validation, scored on test. Returns summary + diagnostics."""
    t0=time.time(); y=np.asarray(rows['label']).astype(int); groups=make_groups(rows); per=[]; models=[]
    for s in range(repeats):
        part=group_split(groups,y,s); tr,va,te=part=='train',part=='val',part=='test'
        if len(set(y[te]))<2 or len(set(y[va]))<2: continue
        sub=lambda k: {f:np.asarray(rows[f])[k] for f in FEATURES+[CAT]}
        Xtr,mu,sc=design(sub(tr)); Xva,_,_=design(sub(va),mu,sc); Xte,_,_=design(sub(te),mu,sc)
        best=None
        for h,a,act in GRID:
            net=Net(h,a,act,s).fit(Xtr,y[tr],iters); v=auc(y[va],net.proba(Xva))
            if best is None or v>best[0]: best=(v,net,(h,a,act))
        net=best[1]; mtr=metrics(y[tr],net.proba(Xtr)); mte=metrics(y[te],net.proba(Xte))
        per.append(dict(seed=s,config=best[2],n_train=int(tr.sum()),n_test=int(te.sum()),train=mtr,test=mte))
        W1,b1,W2,b2=net.P
        models.append(dict(seed=s,num=FEATURES,cat=[CAT],mean=mu.tolist(),scale=sc.tolist(),categories=[GEO_CODES],weights=[W1.tolist(),W2.tolist()],biases=[b1.tolist(),b2.tolist()],activation=best[2][2],threshold=0.5))
    if not per: return dict(ok=False,error='Not enough data in both classes to form test sets')
    keys=['OA','Precision','Recall','F1','AUC','Kappa']
    agg=lambda part: {k:dict(mean=float(np.nanmean([p[part][k] for p in per])),sd=float(np.nanstd([p[part][k] for p in per]))) for k in keys}
    te,trn=agg('test'),agg('train'); gap=trn['AUC']['mean']-te['AUC']['mean']
    flags=[]
    if gap>0.15: flags.append(dict(level='fail',code='overfit',text=f'Overfitting: train AUC exceeds test AUC by {gap:.2f} (> 0.15)'))
    elif gap>0.10: flags.append(dict(level='warn',code='gap',text=f'Train–test AUC gap {gap:.2f} (watch for overfitting)'))
    if te['AUC']['mean']<0.60: flags.append(dict(level='fail',code='weak',text=f"Test AUC {te['AUC']['mean']:.2f} is below 0.60"))
    if te['AUC']['sd']>0.15: flags.append(dict(level='warn',code='unstable',text=f"Test AUC varies widely between splits (SD {te['AUC']['sd']:.2f})"))
    if te['AUC']['mean']>0.95: flags.append(dict(level='warn',code='too_good',text='Test AUC above 0.95: check for duplicated or synthetic records'))
    return dict(ok=True,n=int(len(y)),n_productive=int(y.sum()),n_groups=int(len(np.unique(groups))),repeats=len(per),test=te,train=trn,gap_auc=gap,flags=flags,per_split=per,models=models,seconds=round(time.time()-t0,1))
