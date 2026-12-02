"""Validation of uploaded borehole files (CSV / XLSX) before they can be used for tuning."""
import csv, io, datetime, numpy as np
from . import geo
REQUIRED=['lon','lat','yield_m3h']; OPTIONAL=['id','source','depth_m','year']
ALIASES={'longitude':'lon','x':'lon','long':'lon','latitude':'lat','y':'lat','yield':'yield_m3h','yield_m3_h':'yield_m3h','yield (m3/h)':'yield_m3h','depth':'depth_m','total_depth':'depth_m'}

def read_table(name,data):
    if name.lower().endswith(('.xlsx','.xlsm')):
        import openpyxl
        ws=openpyxl.load_workbook(io.BytesIO(data),read_only=True,data_only=True).worksheets[0]
        rows=[[c for c in r] for r in ws.iter_rows(values_only=True)]
    else:
        txt=data.decode('utf-8-sig',errors='replace'); rows=list(csv.reader(io.StringIO(txt)))
    rows=[r for r in rows if r and any(str(c).strip() for c in r if c is not None)]
    if not rows: return [],[]
    head=[ALIASES.get(str(h).strip().lower(),str(h).strip().lower()) for h in rows[0]]
    return head,[dict(zip(head,r)) for r in rows[1:]]

def num(v):
    try: return float(str(v).replace(',','').strip())
    except Exception: return float('nan')

def validate(name,data,existing):
    head,rows=read_table(name,data); checks=[]; ok=lambda c,l,t,n=None: checks.append(dict(check=c,level=l,text=t,rows=n))
    miss=[c for c in REQUIRED if c not in head]
    if miss: ok('columns','fail','Missing required columns: '+', '.join(miss)); return dict(ok=False,checks=checks,valid=[],total=len(rows))
    ok('columns','pass','Required columns found')
    yr=datetime.date.today().year; recs=[]
    for i,r in enumerate(rows,start=2):
        rec=dict(row=i,id=str(r.get('id') or f'U{i}'),source=str(r.get('source') or 'upload'),lon=num(r.get('lon')),lat=num(r.get('lat')),yield_m3h=num(r.get('yield_m3h')),
                 depth_m=num(r.get('depth_m')),year=num(r.get('year')),issues=[],status='valid'); recs.append(rec)
    def flag(rec,msg,fail=True):
        rec['issues'].append(msg)
        if fail: rec['status']='rejected'
    for r in recs:
        if any(np.isnan([r['lon'],r['lat'],r['yield_m3h']])): flag(r,'Non-numeric lon/lat/yield')
    lon=np.array([r['lon'] for r in recs]); lat=np.array([r['lat'] for r in recs]); good=~(np.isnan(lon)|np.isnan(lat))
    inside=np.zeros(len(recs),bool); inside[good]=geo.in_aoi(lon[good],lat[good])
    for r,k in zip(recs,inside):
        if r['status']=='valid' and not k: flag(r,'Outside the study area (AOI)')
    for r in recs:
        if r['status']!='valid': continue
        y=r['yield_m3h']
        if y<0: flag(r,'Negative yield')
        elif y>100: flag(r,'Yield above 100 m³/h (implausible for this aquifer setting)')
        elif y>50: flag(r,'Yield above 50 m³/h: verify',fail=False)
        if not np.isnan(r['depth_m']) and not (0<r['depth_m']<=1000): flag(r,'Depth outside 0–1000 m')
        if not np.isnan(r['year']) and not (1950<=r['year']<=yr): flag(r,f'Year outside 1950–{yr}')
        dec=min(len(str(r['lon']).split('.')[-1]),len(str(r['lat']).split('.')[-1]))
        if dec<3: flag(r,'Coordinates have fewer than 3 decimals (> ~100 m uncertainty)',fail=False)
    # duplicates within file
    seen={}
    for r in recs:
        if r['status']!='valid': continue
        k=(round(r['lon'],4),round(r['lat'],4),round(r['yield_m3h'],2))
        if k in seen: flag(r,f"Duplicate of row {seen[k]}")
        else: seen[k]=r['row']
    # duplicates against existing training data (same 30 m pixel and same yield)
    ex={(int(p),round(float(y),2)) for p,y in zip(existing['pixel'],existing['yield_m3h'])}
    v=[r for r in recs if r['status']=='valid']
    if v:
        F=geo.features_at([r['lon'] for r in v],[r['lat'] for r in v])
        for j,r in enumerate(v):
            r['pixel']=int(F['pixel'][j])
            for k in F:
                if k!='pixel': r[k]=None if np.isnan(F[k][j]) else float(F[k][j])
            if any(r.get(k) is None for k in F if k!='pixel'): flag(r,'No factor data at this location')
            elif (r['pixel'],round(r['yield_m3h'],2)) in ex: flag(r,'Already in the training data')
    valid=[r for r in recs if r['status']=='valid']; rej=len(recs)-len(valid)
    ok('aoi','pass' if inside[good].all() else 'warn',f"{int((~inside).sum())} row(s) outside the AOI",int((~inside).sum()))
    ok('rows','pass' if rej==0 else 'warn',f'{len(valid)} valid of {len(recs)} rows; {rej} rejected',rej)
    if valid:
        y=np.array([r['yield_m3h'] for r in valid]); share=np.mean(y>=1)
        vals,cnt=np.unique(np.round(y,2),return_counts=True); top=cnt.max()/len(y)
        if len(y)>=10 and top>0.50: ok('repeats','fail',f'{top:.0%} of yields share one value ({vals[cnt.argmax()]} m³/h): placeholder or synthetic values')
        elif len(y)>=10 and top>0.30: ok('repeats','warn',f'{top:.0%} of yields share one value ({vals[cnt.argmax()]} m³/h): possible placeholder values')
        else: ok('repeats','pass','Yield values are varied')
        lr=np.round([r['lat'] for r in valid],4); ur,uc=np.unique(lr,return_counts=True)
        if len(valid)>=10 and uc.max()/len(valid)>0.4: ok('grid','fail',f'{uc.max()/len(valid):.0%} of points share one latitude: gridded or generated coordinates')
        elif len(valid)>=10 and uc.max()/len(valid)>0.2: ok('grid','warn','Many points share the same latitude: possible gridded coordinates')
        q1,q3=np.percentile(y,[25,75]); out=int(((y>q3+3*(q3-q1))).sum())
        ok('outliers','warn' if out else 'pass',f'{out} extreme yield value(s) (> Q3 + 3×IQR)' if out else 'No extreme yield values',out)
        ok('balance','warn' if (share<0.1 or share>0.9) else 'pass',f'{share:.0%} productive (≥ 1 m³/h)')
        n_pix=len({r['pixel'] for r in valid}); ok('pixels','pass' if n_pix>=0.8*len(valid) else 'warn',f'{n_pix} distinct 30 m pixels for {len(valid)} records')
    if len(valid)<10: ok('size','fail',f'Only {len(valid)} valid rows (minimum 10)')
    else: ok('size','pass',f'{len(valid)} valid rows')
    fails=[c for c in checks if c['level']=='fail']
    return dict(ok=not fails,checks=checks,total=len(recs),valid=valid,rejected=[dict(row=r['row'],id=r['id'],issues=r['issues']) for r in recs if r['status']!='valid'],
                warnings=[dict(row=r['row'],id=r['id'],issues=r['issues']) for r in valid if r['issues']])
