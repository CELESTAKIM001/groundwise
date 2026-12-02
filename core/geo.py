"""Lon/lat <-> Arc 1960 / UTM 37S (EPSG:21037), point-in-polygon, point grid lookup."""
import numpy as np, json, os
A_C,F_C=6378249.145,1/293.465; A_W,F_W=6378137.0,1/298.257223563; DX,DY,DZ=-160.0,-6.0,-302.0
K0,LON0,FE,FN=0.9996,np.radians(39.0),500000.0,10000000.0
def _molo(lat,lon,a,f,da,df,dx,dy,dz):
    e2=f*(2-f); sl,cl,sn,cn=np.sin(lat),np.cos(lat),np.sin(lon),np.cos(lon)
    Rn=a/np.sqrt(1-e2*sl**2); Rm=a*(1-e2)/(1-e2*sl**2)**1.5
    dlat=(-dx*sl*cn-dy*sl*sn+dz*cl+da*(Rn*e2*sl*cl)/a+df*(Rm*a/(a*(1-f))+Rn*(1-f))*sl*cl)/Rm
    return lat+dlat, lon+(-dx*sn+dy*cn)/(Rn*cl)
def lonlat_to_utm(lon,lat):
    la,lo=_molo(np.radians(lat),np.radians(lon),A_W,F_W,A_C-A_W,F_C-F_W,-DX,-DY,-DZ); a,f=A_C,F_C
    e2=f*(2-f); ep2=e2/(1-e2); N=a/np.sqrt(1-e2*np.sin(la)**2); T=np.tan(la)**2; C=ep2*np.cos(la)**2; Aa=(lo-LON0)*np.cos(la)
    M=a*((1-e2/4-3*e2**2/64-5*e2**3/256)*la-(3*e2/8+3*e2**2/32+45*e2**3/1024)*np.sin(2*la)+(15*e2**2/256+45*e2**3/1024)*np.sin(4*la)-(35*e2**3/3072)*np.sin(6*la))
    x=FE+K0*N*(Aa+(1-T+C)*Aa**3/6+(5-18*T+T**2+72*C-58*ep2)*Aa**5/120)
    y=FN+K0*(M+N*np.tan(la)*(Aa**2/2+(5-T+9*C+4*C**2)*Aa**4/24+(61-58*T+T**2+600*C-330*ep2)*Aa**6/720)); return x,y
BASE=os.path.join(os.path.dirname(__file__),'..')
_AOI=None
def aoi_ring():
    global _AOI
    if _AOI is None: _AOI=np.array(json.load(open(os.path.join(BASE,'static/data/aoi.geojson')))['features'][0]['geometry']['coordinates'][0])
    return _AOI
def in_aoi(lon,lat):
    lon=np.atleast_1d(np.asarray(lon,float)); lat=np.atleast_1d(np.asarray(lat,float)); P=aoi_ring(); x,y=P[:,0],P[:,1]; inside=np.zeros(len(lon),bool)
    j=len(P)-1
    for i in range(len(P)):
        c=((y[i]>lat)!=(y[j]>lat))&(lon<(x[j]-x[i])*(lat-y[i])/(y[j]-y[i]+1e-15)+x[i]); inside^=c; j=i
    return inside
_G=None
def grid():
    global _G
    if _G is None:
        z=np.load(os.path.join(BASE,'data/point_grid.npz')); idx={(int(r),int(c)):i for i,(r,c) in enumerate(zip(z['r'],z['c']))}
        _G=dict(idx=idx,values=z['values'],cols=[str(c) for c in z['cols']],lon=z['lon'],lat=z['lat'],meta=z['meta'])
    return _G
def lookup(lon,lat):
    g=grid(); x0,y0,st=g['meta']; c=int(np.floor((lon-x0)/st)); r=int(np.floor((y0-lat)/st))
    best=None
    for dr in (0,-1,1):
        for dc in (0,-1,1):
            i=g['idx'].get((r+dr,c+dc))
            if i is not None:
                d=(g['lon'][i]-lon)**2+(g['lat'][i]-lat)**2
                if best is None or d<best[0]: best=(d,i)
    return None if best is None else best[1]
_F=None
def features_at(lon,lat):
    """30 m model factor values at points (arrays)."""
    global _F
    if _F is None: _F=dict(np.load(os.path.join(BASE,'data/model_features_30m.npz')))
    x0,y0,px,H,W=_F['grid']; lon=np.asarray(lon,float); lat=np.asarray(lat,float)
    c=np.floor((lon-x0)/px).astype(int); r=np.floor((y0-lat)/px).astype(int); ok=(r>=0)&(r<int(H))&(c>=0)&(c<int(W)); r=np.clip(r,0,int(H)-1); c=np.clip(c,0,int(W)-1)
    out={k:np.where(ok,_F[k][r,c].astype(float),np.nan) for k in _F if k!='grid'}
    out['GEOLOGY_CODE']=np.where(out['GEOLOGY_CODE']==0,np.nan,out['GEOLOGY_CODE']); out['pixel']=np.where(ok,r*int(W)+c,-1); return out
