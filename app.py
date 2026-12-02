"""Groundwise AI: Stony Athi groundwater potential platform (Flask, Vercel-ready)."""
import os, json, time, hmac, hashlib, secrets, functools, datetime, io, csv, re
import numpy as np
from flask import Flask, render_template, request, jsonify, session, send_from_directory, abort, redirect, Response, g
from core.store import store, prune
from core import mailer, geo, model as mlp, validate as val, mpesa

BASE = os.path.dirname(os.path.abspath(__file__))
APP_ENV = os.environ.get('APP_ENV', 'development')
app = Flask(__name__, static_folder='static', template_folder='templates')
app.secret_key = os.environ.get('SECRET_KEY') or ('dev-' + 'x' * 40 if APP_ENV != 'production' else None)
if not app.secret_key: raise RuntimeError('SECRET_KEY is required')
app.config.update(SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE='Lax', SESSION_COOKIE_SECURE=APP_ENV == 'production',
                  PERMANENT_SESSION_LIFETIME=datetime.timedelta(days=14), MAX_CONTENT_LENGTH=8 * 1024 * 1024, JSON_SORT_KEYS=False)
ADMIN_ROUTE = '/' + os.environ.get('ADMIN_ROUTE', '/admin-' + secrets.token_hex(6)).strip('/')
ADMIN_EMAILS = {e.strip().lower() for e in os.environ.get('ADMIN_EMAILS', '').split(',') if e.strip()}
ADMIN_HOURS = float(os.environ.get('ADMIN_SESSION_HOURS', 8)); OTP_TTL = int(os.environ.get('OTP_TTL_MINUTES', 10)) * 60
TOKEN_SECRET = (os.environ.get('TOKEN_SECRET') or app.secret_key).encode()
PUBLIC_SCOPES = {'maps': 'Map downloads (PNG, high resolution)', 'graphs': 'Graph downloads', 'tables': 'Tables (CSV / Excel)',
                 'editor': 'Map editor and high-resolution export', 'poi': 'Point-of-interest PDF reports', 'data': 'Point grid data (CSV)'}
SCOPES = dict(PUBLIC_SCOPES, boreholes='Borehole records')   # 'boreholes' is granted by the administrator only and never offered publicly
CATALOG = json.load(open(os.path.join(BASE, 'static/data/catalog.json')))
OUTPUTS = json.load(open(os.path.join(BASE, 'data/outputs.json')))
LAYERS = {l['id']: l for l in CATALOG['layers']}
GUEST_LAYERS = ['mlp_zones', 'mlp_prob', 'gwp_zones_2035', 'gwp_prob_2035', 'mgmt_zones', 'lulc', 'geology', 'dem', 'rain', 'change_1995_2035', 'change_2025_2035', 'hotspots']
S = lambda: store()

# ------------------------------------------------------------------ helpers
def now(): return time.time()
def audit(action, **kw):
    try: S().insert('audit', dict(action=action, at=datetime.datetime.utcnow(), who=session.get('email') or session.get('admin') or 'guest', ip=request.headers.get('x-forwarded-for', request.remote_addr), **kw))
    except Exception: pass
_settings = {'t': 0, 'v': None}
def settings(fresh=False):
    if fresh or now() - _settings['t'] > 15:
        try: doc = S().get('settings', {'_id': 'site'}) or {}
        except Exception: doc = {}
        _settings.update(t=now(), v=dict(site_on=doc.get('site_on', True), message=doc.get('message', ''), active_model=doc.get('active_model'), tea_on=bool(doc.get('tea_on', False))))
    return _settings['v']
def is_admin(): return bool(session.get('admin')) and session.get('admin_exp', 0) > now()
def current_user():
    if 'u' in g: return g.u
    g.u = None; email = session.get('email')
    if email and session.get('exp', 0) > now():
        try:
            r = S().get('requests', {'email': email, 'status': 'approved'})
            if r and (not r.get('expires') or r['expires'] > now()): g.u = dict(email=email, name=r.get('name'), scopes=r.get('scopes', []), institution=r.get('institution'))
        except Exception: g.u = None
    return g.u
def scopes():
    if is_admin(): return set(SCOPES)
    u = current_user(); return set(u['scopes']) if u else set()
def need(scope):
    def deco(f):
        @functools.wraps(f)
        def w(*a, **k):
            if scope not in scopes(): return jsonify(error='access_required', scope=scope, message='Request access to use this feature.'), 403
            return f(*a, **k)
        return w
    return deco
def csrf_ok(): return request.headers.get('X-Requested-With') == 'fetch'
def hash_code(email, code): return hmac.new(TOKEN_SECRET, f'{email}:{code}'.encode(), hashlib.sha256).hexdigest()
def clean(s, n=200): return re.sub(r'[\x00-\x1f<>]', '', str(s or '')).strip()[:n]
EMAIL_RE = re.compile(r'^[^@\s]+@[^@\s]+\.[^@\s]+$'); PHONE_RE = re.compile(r'^\+?[0-9 ]{9,16}$')

@app.before_request
def gate():
    p = request.path
    if p.startswith('/static/') or p.startswith(ADMIN_ROUTE) or p == '/favicon.ico': return
    if p.startswith('/api/pay/callback/'): return
    if request.method == 'POST' and p.startswith('/api/') and not csrf_ok(): return jsonify(error='bad_request'), 400
    st = settings()
    if not st['site_on'] and not is_admin():
        if p.startswith('/api/') or p.startswith('/dl/'): return jsonify(error='offline', message=st['message']), 503
        return render_template('maintenance.html', message=st['message']), 503

@app.after_request
def headers(r):
    r.headers['X-Content-Type-Options'] = 'nosniff'; r.headers['Referrer-Policy'] = 'strict-origin-when-cross-origin'; r.headers['X-Frame-Options'] = 'SAMEORIGIN'
    return r

@app.context_processor
def ctx():
    u = current_user() if session.get('email') else None
    st = settings()
    return dict(user=u, scopes=sorted(scopes()), SCOPES=PUBLIC_SCOPES, year=datetime.date.today().year, asset_v='7', tea_on=st.get('tea_on') and mpesa.ready(), bh='boreholes' in scopes())

# ------------------------------------------------------------------ pages
OBJ = {'obj1': ('Objective 1', 'Geo-environmental factors, 1995–2025'), 'obj2': ('Objective 2', 'MLP groundwater potential zones, 1995–2025'),
       'obj3': ('Objective 3', 'GTWR prediction and change to 2035'), 'combined': ('Combined outputs', 'Key results across the three objectives')}
@app.route('/')
def home():
    pf = mlp.published()['metrics']; cal = json.load(open(os.path.join(BASE, 'data/tables/gtwr_calib.json')))
    return render_template('index.html', pf=pf, cal=cal, page='home')
@app.route('/explore')
def explore(): return render_template('explore.html', page='explore')
@app.route('/objectives/<key>')
def objective(key):
    if key not in OBJ: abort(404)
    order = ['intro', key] if key == 'obj1' else [key]
    HEAD = ['g25_key_results', 'study_area', 'flowchart', 'g20_gwp_trend_curve_1995_2035', 'map_13_lulc_1995_2025', 'g12_lulc_area_1995_2025', 'map_20_mlp_gwp_zones_1995_2025', 'g04_mlp_accuracy_assessment',
            'g06_mlp_factor_importance', 'g16_gtwr_vs_ols', 'map_25_gwp_zones_2035', 'g17_gwp_zone_area_1995_2035', 'map_28_groundwater_management_zones_2035', 'g19_management_zone_area_2035']
    bykey = {i['key']: i for i in OUTPUTS['gallery']}
    items = [i for i in OUTPUTS['gallery'] if i['obj'] in order] if key != 'combined' else [bykey[k] for k in HEAD if k in bykey]
    tables = [t for t in OUTPUTS['tables'] if t['obj'] == key] if key != 'combined' else [t for t in OUTPUTS['tables'] if t['num'] in (3, 17, 21, 23, 25)]
    if 'boreholes' not in scopes(): items = [i for i in items if not i.get('bh')]; tables = [t for t in tables if not t.get('bh')]
    layers = [l for l in CATALOG['layers'] if l['group'] == OBJ[key][0]] if key != 'combined' else []
    kp = None
    if key == 'obj3':
        cal = json.load(open(os.path.join(BASE, 'data/tables/gtwr_calib.json')))
        mz = {r['zone']: r for r in csv.DictReader(open(os.path.join(BASE, 'data/tables/t7_management_zones.csv')))}
        G = geo.grid(); c = G['cols']; a = G['values'][:, c.index('mlp_zones|2025')]; b = G['values'][:, c.index('gwp_zones_2035|2035')]; ok = ~np.isnan(a) & ~np.isnan(b)
        kp = dict(cal=cal, same=float((a[ok] == b[ok]).mean() * 100), dev=mz['Development'], prot=mz['Protect (declining)'])
    return render_template('objective.html', key=key, title=OBJ[key][0], sub=OBJ[key][1], items=items, tables=tables, layers=layers, page=key, kp=kp)
@app.route('/editor')
def editor(): return render_template('editor.html', page='editor')
@app.route('/downloads')
def downloads():
    hide = 'boreholes' not in scopes()
    out = dict(gallery=[i for i in OUTPUTS['gallery'] if not (hide and i.get('bh'))], tables=[t for t in OUTPUTS['tables'] if not (hide and t.get('bh'))])
    return render_template('downloads.html', page='downloads', outputs=out)
@app.route('/access')
def access(): return render_template('access.html', page='access')
@app.route('/favicon.ico')
def favicon(): return redirect('/static/img/favicon.png', 301)

# ------------------------------------------------------------------ public API
@app.route('/api/me')
def me():
    u = current_user()
    return jsonify(user=u, scopes=sorted(scopes()), guest=not u and not is_admin())

def fmt_val(layer, v):
    if v is None or (isinstance(v, float) and np.isnan(v)): return None
    if layer['kind'] == 'class':
        c = layer['classes']
        try: i = c['values'].index(int(round(v))); return dict(value=int(round(v)), label=c['labels'][i], color=c['colors'][i])
        except ValueError: return None
    return dict(value=round(float(v), layer['fmt']))

@app.route('/api/point')
def point():
    try: lon = float(request.args['lon']); lat = float(request.args['lat'])
    except Exception: return jsonify(error='lon and lat required'), 400
    if not geo.in_aoi([lon], [lat])[0]: return jsonify(error='outside', message='Outside the Stony Athi sub-catchment'), 404
    i = geo.lookup(lon, lat)
    if i is None: return jsonify(error='nodata'), 404
    G = geo.grid(); vals = G['values'][i]; full = bool(scopes() & {'editor', 'poi', 'data', 'maps', 'tables', 'boreholes', 'graphs'})
    out = {}
    for col, v in zip(G['cols'], vals):
        lid, ep = col.split('|'); L = LAYERS[lid]
        if not full and lid not in GUEST_LAYERS: continue
        fv = fmt_val(L, float(v))
        if fv is not None: out.setdefault(lid, {})[ep] = fv
    x, y = geo.lonlat_to_utm(lon, lat)
    res = dict(lon=round(lon, 6), lat=round(lat, 6), grid_lon=float(G['lon'][i]), grid_lat=float(G['lat'][i]), utm_e=round(float(x)), utm_n=round(float(y)), values=out, full=full,
               hidden=0 if full else len({c.split('|')[0] for c in G['cols']}) - len(out))
    if 'boreholes' in scopes():
        bh = boreholes_cached(); d = np.hypot(bh['e'] - x, bh['n'] - y); k = int(np.argmin(d))
        res['nearest_borehole'] = dict(distance_m=round(float(d[k])), within_2km=int((d <= 2000).sum()), id=bh['rows'][k]['id'], yield_m3h=float(bh['rows'][k]['yield_m3h']), depth_m=bh['rows'][k]['depth_m'], source=bh['rows'][k]['source'])
    am = settings().get('active_model')
    if am and full:
        try:
            m = S().get('models', {'_id': am}); F = geo.features_at([lon], [lat])
            if m and not np.isnan(F['GEOLOGY_CODE'][0]): res['active_model'] = dict(name=m.get('name'), probability=round(float(mlp.predict(m, F)[0]), 3))
        except Exception: pass
    return jsonify(res)

_BH = {}
def boreholes_cached():
    if not _BH:
        rows = list(csv.DictReader(open(os.path.join(BASE, 'data/boreholes.csv'))))
        _BH.update(rows=rows, e=np.array([float(r['utm_e']) for r in rows]), n=np.array([float(r['utm_n']) for r in rows]))
    return _BH
BH_TABLES = {t['key'] for t in OUTPUTS['tables'] if t.get('bh')}
@app.route('/api/table/<key>')
def table(key):
    if not re.fullmatch(r'[a-z0-9_]+', key): abort(404)
    if key in BH_TABLES and 'boreholes' not in scopes(): abort(404)
    p = os.path.join(BASE, 'data/tables', key + '.csv')
    if not os.path.exists(p): abort(404)
    rows = list(csv.reader(open(p, encoding='utf-8')))
    return jsonify(columns=rows[0], rows=rows[1:])

@app.route('/api/charts')
def charts():
    t = lambda k: list(csv.DictReader(open(os.path.join(BASE, 'data/tables', k + '.csv'), encoding='utf-8')))
    return jsonify(zone_share=t('t4_class_share_pct_1995_2035'), mgmt=t('t7_management_zones'), trends=t('factor_trends_to_2035'), lulc=t('table_03'),
                   perf=mlp.published()['metrics'], gtwr=json.load(open(os.path.join(BASE, 'data/tables/gtwr_calib.json'))))

@app.route('/api/request', methods=['POST'])
def make_request():
    d = request.get_json(silent=True) or {}
    rec = dict(name=clean(d.get('name'), 80), email=clean(d.get('email'), 120).lower(), institution=clean(d.get('institution'), 120), whatsapp=clean(d.get('whatsapp'), 20),
               use_case=clean(d.get('use_case'), 60), purpose=clean(d.get('purpose'), 600), wanted=[s for s in (d.get('wanted') or []) if s in PUBLIC_SCOPES])
    errs = [k for k, ok in [('name', len(rec['name']) >= 3), ('email', EMAIL_RE.match(rec['email'])), ('institution', len(rec['institution']) >= 2),
                            ('whatsapp', PHONE_RE.match(rec['whatsapp'])), ('purpose', len(rec['purpose']) >= 10), ('wanted', rec['wanted'])] if not ok]
    if errs: return jsonify(error='invalid', fields=errs), 400
    old = S().get('requests', {'email': rec['email']})
    if old and old.get('status') in ('pending', 'approved'):
        return jsonify(ok=True, status=old['status'], message='A request for this email already exists.' if old['status'] == 'pending' else 'Already approved: sign in with your email.')
    if old: S().delete('requests', {'_id': old['_id']})
    rec.update(status='pending', scopes=[]); S().insert('requests', rec); audit('request', email=rec['email'])
    for a in ADMIN_EMAILS:
        try: mailer.send(a, 'Groundwise: new data access request', f"{rec['name']} ({rec['institution']}) <{rec['email']}>, WhatsApp {rec['whatsapp']}\nUse: {rec['use_case']}\nWants: {', '.join(rec['wanted'])}\n\n{rec['purpose']}")
        except Exception: pass
    return jsonify(ok=True, status='pending', message='Request received. You will get an email once it is approved.')

def send_otp(email, purpose):
    recent = len([o for o in S().find('otp', {'email': email}) if o.get('created', 0) > now() - 900])
    if recent >= 4: return False, 'Too many codes requested. Try again in 15 minutes.'
    code = f'{secrets.randbelow(10**6):06d}'
    S().insert('otp', dict(email=email, purpose=purpose, h=hash_code(email, code), exp=now() + OTP_TTL, exp_at=datetime.datetime.utcnow() + datetime.timedelta(seconds=OTP_TTL), tries=0))
    mailer.send(email, f'Groundwise sign-in code: {code}', f'Your Groundwise {purpose} code is {code}. It expires in {OTP_TTL // 60} minutes.', mailer.otp_html(code, purpose))
    return True, 'Code sent. Check your email.'
def check_otp(email, code, purpose):
    rows = [o for o in S().find('otp', {'email': email, 'purpose': purpose}) if o['exp'] > now()]
    if not rows: return False
    o = max(rows, key=lambda r: r['created'])
    if o.get('tries', 0) >= 5: return False
    S().update('otp', {'_id': o['_id']}, {'tries': o.get('tries', 0) + 1})
    if hmac.compare_digest(o['h'], hash_code(email, str(code).strip())):
        S().delete('otp', {'email': email}); return True
    return False

@app.route('/api/otp/send', methods=['POST'])
def otp_send():
    email = clean((request.get_json(silent=True) or {}).get('email'), 120).lower()
    if not EMAIL_RE.match(email): return jsonify(error='invalid email'), 400
    r = S().get('requests', {'email': email})
    if not r: return jsonify(error='no_request', message='No access request for this email. Request access first.'), 404
    if r['status'] != 'approved': return jsonify(error=r['status'], message='Your request is ' + r['status'] + '.'), 403
    try: ok, msg = send_otp(email, 'sign-in')
    except Exception: return jsonify(error='mail', message='Could not send email right now.'), 502
    return (jsonify(ok=True, message=msg) if ok else (jsonify(error='rate', message=msg), 429))

@app.route('/api/otp/verify', methods=['POST'])
def otp_verify():
    d = request.get_json(silent=True) or {}; email = clean(d.get('email'), 120).lower()
    if not check_otp(email, d.get('code', ''), 'sign-in'): return jsonify(error='invalid', message='Invalid or expired code.'), 401
    session.clear(); session.permanent = True; session.update(email=email, exp=now() + 14 * 86400); audit('signin', email=email)
    return jsonify(ok=True)

@app.route('/api/logout', methods=['POST'])
def logout(): session.pop('email', None); session.pop('exp', None); return jsonify(ok=True)

@app.route('/api/maps', methods=['GET', 'POST'])
@need('editor')
def saved_maps():
    owner = session.get('email') or session.get('admin')
    if request.method == 'POST':
        d = request.get_json(silent=True) or {}; cfg = d.get('config')
        if not isinstance(cfg, dict) or len(json.dumps(cfg)) > 60000: return jsonify(error='invalid'), 400
        mid = S().insert('maps', dict(owner=owner, title=clean(d.get('title') or cfg.get('title'), 120), config=cfg)); prune(S(), 'maps', 30, {'owner': owner}); return jsonify(ok=True, id=mid)
    return jsonify(maps=[dict(id=m['_id'], title=m['title'], created=m['created'], config=m['config']) for m in S().find('maps', {'owner': owner}, sort=('created', -1), limit=50)])

@app.route('/api/maps/<mid>', methods=['DELETE'])
@need('editor')
def delete_map(mid): S().delete('maps', {'_id': mid, 'owner': session.get('email') or session.get('admin')}); return jsonify(ok=True)

@app.route('/api/log', methods=['POST'])
def log_event():
    d = request.get_json(silent=True) or {}; audit(clean(d.get('action'), 30), detail=clean(d.get('detail'), 200)); return jsonify(ok=True)

@app.route('/api/bh-layer')
@need('boreholes')
def bh_layer(): return _send_protected('data', 'boreholes_public.geojson', 'application/geo+json', as_attachment=False)
@app.route('/pg/<key>.webp')
def protected_preview(key):
    if 'boreholes' not in scopes(): abort(404)
    return _send_protected('gallery', key + '.webp', 'image/webp', as_attachment=False)

# ------------------------------------------------------------------ gated files
def _send_protected(sub, name, mimetype=None, as_attachment=True):
    d = os.path.join(BASE, 'protected', sub)
    if not re.fullmatch(r'[A-Za-z0-9_.\-]+', name) or not os.path.exists(os.path.join(d, name)): abort(404)
    return send_from_directory(d, name, as_attachment=as_attachment, mimetype=mimetype, max_age=3600)
BH_KEYS = {i['key'] for i in OUTPUTS['gallery'] if i.get('bh')}
@app.route('/dl/map/<key>')
@need('maps')
def dl_map(key):
    if key in BH_KEYS and 'boreholes' not in scopes(): abort(404)
    audit('download', file=key); return _send_protected('downloads/maps', key + '.png')
@app.route('/dl/graph/<key>')
@need('graphs')
def dl_graph(key):
    if key in BH_KEYS and 'boreholes' not in scopes(): abort(404)
    audit('download', file=key); return _send_protected('downloads/graphs', key + '.png')
@app.route('/dl/table/<key>')
@need('tables')
def dl_table(key):
    audit('download', file=key)
    if key == 'all': return _send_protected('downloads', 'Stony_Athi_Project_Tables.xlsx')
    if not re.fullmatch(r'table_\d\d', key) or (key in BH_TABLES and 'boreholes' not in scopes()): abort(404)
    return send_from_directory(os.path.join(BASE, 'data/tables'), key + '.csv', as_attachment=True)
@app.route('/dl/boreholes')
@need('boreholes')
def dl_boreholes(): audit('download', file='boreholes'); return send_from_directory(os.path.join(BASE, 'data'), 'boreholes.csv', as_attachment=True, download_name='Stony_Athi_boreholes.csv')
@app.route('/dl/grid')
@need('data')
def dl_grid(): audit('download', file='grid'); return send_from_directory(os.path.join(BASE, 'data'), 'point_grid_180m.csv.gz', as_attachment=True)
@app.route('/editor-src/<key>.png')
@need('editor')
def editor_src(key): return _send_protected('editor', key + '.png', 'image/png', as_attachment=False)

# ------------------------------------------------------------------ admin (hidden path)
def admin_required(f):
    @functools.wraps(f)
    def w(*a, **k):
        if not is_admin(): return jsonify(error='auth'), 401
        if request.method == 'POST' and not csrf_ok(): return jsonify(error='bad_request'), 400
        return f(*a, **k)
    return w
A = ADMIN_ROUTE
@app.route(A)
def admin_page():
    if not is_admin(): return render_template('admin_login.html', admin_route=A)
    return render_template('admin.html', admin_route=A, admin=session['admin'], scopes_all=SCOPES)
@app.route(A + '/api/otp/send', methods=['POST'])
def admin_otp_send():
    if not csrf_ok(): return jsonify(error='bad_request'), 400
    email = clean((request.get_json(silent=True) or {}).get('email'), 120).lower()
    if email in ADMIN_EMAILS:
        try: send_otp(email, 'admin')
        except Exception: return jsonify(error='mail', message='Email is not configured.'), 502
    return jsonify(ok=True, message='If this email is an administrator, a code has been sent.')
@app.route(A + '/api/otp/verify', methods=['POST'])
def admin_otp_verify():
    if not csrf_ok(): return jsonify(error='bad_request'), 400
    d = request.get_json(silent=True) or {}; email = clean(d.get('email'), 120).lower()
    if email not in ADMIN_EMAILS or not check_otp(email, d.get('code', ''), 'admin'): return jsonify(error='invalid', message='Invalid or expired code.'), 401
    session.permanent = True; session.update(admin=email, admin_exp=now() + ADMIN_HOURS * 3600); audit('admin_signin'); return jsonify(ok=True)
@app.route(A + '/api/logout', methods=['POST'])
@admin_required
def admin_logout(): session.pop('admin', None); session.pop('admin_exp', None); return jsonify(ok=True)
@app.route(A + '/api/summary')
@admin_required
def admin_summary():
    st = settings(True)
    return jsonify(settings=st, mpesa_ready=mpesa.ready(), counts=dict(pending=S().count('requests', {'status': 'pending'}), approved=S().count('requests', {'status': 'approved'}),
                   denied=S().count('requests', {'status': 'denied'}), uploads=S().count('uploads'), models=S().count('models')), email_ready=mailer.configured())
@app.route(A + '/api/requests')
@admin_required
def admin_requests(): return jsonify(rows=S().find('requests', sort=('created', -1), limit=500))
@app.route(A + '/api/requests/<rid>', methods=['POST'])
@admin_required
def admin_request_action(rid):
    d = request.get_json(silent=True) or {}; r = S().get('requests', {'_id': rid})
    if not r: abort(404)
    act = d.get('action')
    if act == 'approve':
        sc = [s for s in d.get('scopes', r.get('wanted', [])) if s in SCOPES]; days = int(d.get('days') or 180)
        S().update('requests', {'_id': rid}, dict(status='approved', scopes=sc, expires=now() + days * 86400, decided=now(), decided_by=session['admin'], note=clean(d.get('note'), 300)))
        try: mailer.send(r['email'], 'Groundwise: access approved', f"Hello {r['name']},\n\nYour access to Groundwise is approved for {days} days: {', '.join(SCOPES[s] for s in sc)}.\nSign in at {os.environ.get('PUBLIC_BASE_URL', '')}/access with this email; a one-time code will be sent.\n")
        except Exception: pass
    elif act in ('deny', 'revoke'):
        S().update('requests', {'_id': rid}, dict(status='denied' if act == 'deny' else 'revoked', scopes=[], decided=now(), decided_by=session['admin'], note=clean(d.get('note'), 300)))
    elif act == 'delete': S().delete('requests', {'_id': rid})
    else: return jsonify(error='action'), 400
    audit('admin_' + act, request=rid); return jsonify(ok=True)
@app.route(A + '/api/settings', methods=['POST'])
@admin_required
def admin_settings():
    d = request.get_json(silent=True) or {}; cur = S().get('settings', {'_id': 'site'})
    f = {k: v for k, v in dict(site_on=bool(d['site_on']) if 'site_on' in d else None, message=clean(d.get('message'), 300) if 'message' in d else None,
                               tea_on=bool(d['tea_on']) if 'tea_on' in d else None).items() if v is not None}
    if cur: S().update('settings', {'_id': 'site'}, f)
    else: S().insert('settings', {**dict(_id='site', site_on=True, message='', tea_on=False), **f})
    audit('admin_settings', **{k: str(v) for k, v in f.items()}); settings(True); return jsonify(ok=True, settings=settings(True))
@app.route(A + '/api/audit')
@admin_required
def admin_audit(): return jsonify(rows=S().find('audit', sort=('created', -1), limit=300))

def base_rows():
    rows = list(csv.DictReader(open(os.path.join(BASE, 'data/training_base.csv'))))
    return rows
def to_arrays(recs):
    out = {k: np.array([float(r[k]) for r in recs]) for k in mlp.FEATURES + [mlp.CAT]}
    out['label'] = np.array([int(float(r['yield_m3h']) >= 1) for r in recs]); out['pixel'] = [int(float(r['pixel'])) for r in recs]
    out['yd'] = [f"{float(r['yield_m3h'])}_{r.get('depth_m')}" for r in recs]; return out
@app.route(A + '/api/model')
@admin_required
def admin_model():
    pub = mlp.published(); base = json.load(open(os.path.join(BASE, 'data/baseline_eval.json')))
    vers = [dict(id=m['_id'], name=m.get('name'), created=m['created'], n=m.get('n'), test=m.get('test'), train=m.get('train'), gap=m.get('gap_auc'), flags=m.get('flags'), uploads=m.get('uploads'))
            for m in S().find('models', sort=('created', -1), limit=30)]
    ups = [dict(id=u['_id'], name=u['name'], created=u['created'], valid=len(u.get('valid', [])), total=u.get('total'), checks=u.get('checks')) for u in S().find('uploads', sort=('created', -1), limit=30)]
    return jsonify(published=dict(name=pub['name'], features=pub['features'], metrics=pub['metrics'], target=pub['target'], ensemble=pub['ensemble'],
                   architectures=[dict(seed=m['seed'], layers=[len(m['weights'][0])] + [len(w[0]) for w in m['weights']], activation=m['activation'], inputs=m['num'] + m['cat']) for m in pub['models']]),
                   baseline=base, versions=vers, uploads=ups, active=settings(True).get('active_model'))
@app.route(A + '/api/model/download/<fmt>')
@admin_required
def admin_model_download(fmt):
    audit('admin_model_download', fmt=fmt)
    if fmt == 'json': return send_from_directory(os.path.join(BASE, 'data'), 'mlp_published.json', as_attachment=True)
    if fmt == 'pkl': return _send_protected('model', 'mlp_split_models_sklearn.pkl')
    if fmt == 'training': return send_from_directory(os.path.join(BASE, 'data'), 'training_base.csv', as_attachment=True)
    m = S().get('models', {'_id': fmt})
    if not m: abort(404)
    m = {k: v for k, v in m.items() if k not in ('per_split',)}
    return Response(json.dumps(m, default=str), mimetype='application/json', headers={'Content-Disposition': f'attachment; filename=mlp_{fmt[:8]}.json'})
@app.route(A + '/api/model/validate', methods=['POST'])
@admin_required
def admin_validate():
    f = request.files.get('file')
    if not f or not f.filename.lower().endswith(('.csv', '.xlsx', '.xlsm')): return jsonify(error='Upload a .csv or .xlsx file'), 400
    br = base_rows(); existing = dict(pixel=[r['pixel'] for r in br], yield_m3h=[r['yield_m3h'] for r in br])
    rep = val.validate(f.filename, f.read(), existing)
    uid = S().insert('uploads', dict(name=clean(f.filename, 120), total=rep['total'], valid=rep['valid'] if rep['ok'] else [], checks=rep['checks'], usable=rep['ok']))
    prune(S(), 'uploads', 20)
    audit('admin_upload', file=f.filename, valid=len(rep['valid']))
    return jsonify(id=uid, ok=rep['ok'], total=rep['total'], valid=len(rep['valid']), checks=rep['checks'], rejected=rep['rejected'][:200], warnings=rep['warnings'][:200],
                   preview=[{k: r.get(k) for k in ('row', 'id', 'lon', 'lat', 'yield_m3h', 'depth_m', 'GEOLOGY_CODE', 'DIST_LINEAMENT_M')} for r in rep['valid'][:15]])
@app.route(A + '/api/model/train', methods=['POST'])
@admin_required
def admin_train():
    d = request.get_json(silent=True) or {}; ids = d.get('uploads') or []
    new = []
    for i in ids:
        u = S().get('uploads', {'_id': i})
        if u and u.get('usable'): new += u['valid']
    if not new: return jsonify(error='Select at least one validated upload'), 400
    recs = base_rows() + [dict(r, depth_m=r.get('depth_m')) for r in new]
    res = mlp.evaluate(to_arrays(recs))
    if not res.get('ok'): return jsonify(error=res.get('error')), 400
    base = json.load(open(os.path.join(BASE, 'data/baseline_eval.json')))
    delta = res['test']['AUC']['mean'] - base['test']['AUC']['mean']
    promotable = not any(f['level'] == 'fail' for f in res['flags']) and delta >= -0.02
    doc = dict(name=clean(d.get('name') or f'Tuned {datetime.date.today()}', 80), n=res['n'], uploads=ids, test=res['test'], train=res['train'], gap_auc=res['gap_auc'], flags=res['flags'],
               per_split=res['per_split'], models=res['models'], features=mlp.FEATURES + [mlp.CAT], promotable=promotable, delta_auc=delta)
    mid = S().insert('models', doc); audit('admin_train', model=mid, n=res['n'])
    prune(S(), 'models', 10, protect=(settings(True).get('active_model'),))
    return jsonify(id=mid, n=res['n'], n_new=len(new), test=res['test'], train=res['train'], gap=res['gap_auc'], flags=res['flags'], delta_auc=delta, promotable=promotable,
                   per_split=[dict(seed=p['seed'], test_auc=p['test']['AUC'], train_auc=p['train']['AUC']) for p in res['per_split']], seconds=res['seconds'])
@app.route(A + '/sample/<name>')
@admin_required
def admin_sample(name):
    if name not in ('sample_boreholes.csv', 'sample_boreholes.xlsx'): abort(404)
    return _send_protected('data', name)
@app.route(A + '/api/payments')
@admin_required
def admin_payments():
    rows = S().find('payments', sort=('created', -1), limit=300)
    paid = [r for r in rows if r.get('status') == 'paid']
    return jsonify(rows=[{k: v for k, v in r.items() if k != 'exp_at'} for r in rows], total=sum(r.get('amount', 0) for r in paid), count=len(paid), ready=mpesa.ready())
@app.route(A + '/api/model/promote', methods=['POST'])
@admin_required
def admin_promote():
    d = request.get_json(silent=True) or {}; mid = d.get('id')
    if mid:
        m = S().get('models', {'_id': mid})
        if not m or not m.get('promotable'): return jsonify(error='This version did not pass the checks and cannot be activated.'), 400
    cur = S().get('settings', {'_id': 'site'})
    if cur: S().update('settings', {'_id': 'site'}, {'active_model': mid})
    else: S().insert('settings', dict(_id='site', site_on=True, message='', tea_on=False, active_model=mid))
    audit('admin_promote', model=str(mid)); return jsonify(ok=True, settings=settings(True))

# ------------------------------------------------------------------ buy me tea (M-Pesa STK push)
@app.route('/api/pay/tea', methods=['POST'])
def pay_tea():
    if not (settings().get('tea_on') and mpesa.ready()): return jsonify(error='off', message='Tea payments are not available right now.'), 503
    d = request.get_json(silent=True) or {}; msisdn = mpesa.phone(d.get('phone'))
    try: amount = int(float(d.get('amount', 0)))
    except Exception: amount = 0
    if not msisdn: return jsonify(error='phone', message='Enter a Safaricom number, e.g. 0712 345 678.'), 400
    if not 10 <= amount <= 10000: return jsonify(error='amount', message='Amount must be KSh 10 – 10,000.'), 400
    ip = request.headers.get('x-forwarded-for', request.remote_addr); recent = [p for p in S().find('payments', {'ip': ip}) if p.get('created', 0) > now() - 600]
    if len(recent) >= 3: return jsonify(error='rate', message='Please wait a few minutes before trying again.'), 429
    try: r = mpesa.stk_push(msisdn, amount, 'Tea')
    except Exception as e: return jsonify(error='mpesa', message='M-Pesa is unavailable. Try again shortly.'), 502
    if str(r.get('ResponseCode')) != '0': return jsonify(error='mpesa', message=r.get('errorMessage') or r.get('ResponseDescription') or 'Prompt failed.'), 502
    pid = S().insert('payments', dict(checkout_id=r['CheckoutRequestID'], amount=amount, phone=mpesa.mask(msisdn), name=clean(d.get('name'), 60), message=clean(d.get('message'), 160),
                                     status='pending', ip=ip, exp_at=datetime.datetime.utcnow() + datetime.timedelta(days=2)))
    return jsonify(ok=True, id=pid, message='Check your phone and enter your M-Pesa PIN.')
@app.route('/api/pay/status/<pid>')
def pay_status(pid):
    p = S().get('payments', {'_id': pid})
    if not p: return jsonify(error='not_found'), 404
    if p['status'] == 'pending' and now() - p['created'] > 20 and now() - p.get('queried', 0) > 8:
        try:
            q = mpesa.stk_query(p['checkout_id']); S().update('payments', {'_id': pid}, {'queried': now()})
            if 'ResultCode' in q:
                code = str(q['ResultCode'])
                if code == '0': S().update('payments', {'_id': pid}, {'status': 'paid'})
                elif code not in ('4999',): S().update('payments', {'_id': pid}, {'status': 'cancelled' if code == '1032' else 'failed', 'result': clean(q.get('ResultDesc'), 120)})
                p = S().get('payments', {'_id': pid})
        except Exception: pass
    return jsonify(status=p['status'], receipt=p.get('receipt'), amount=p['amount'], result=p.get('result'))
@app.route('/api/pay/callback/<secret>', methods=['POST'])
def pay_callback(secret):
    exp = mpesa.cfg()['callback_secret']
    if not exp or not hmac.compare_digest(secret, exp): abort(404)
    cb = ((request.get_json(silent=True) or {}).get('Body') or {}).get('stkCallback') or {}
    p = S().get('payments', {'checkout_id': cb.get('CheckoutRequestID')})
    if p:
        meta = {i.get('Name'): i.get('Value') for i in (cb.get('CallbackMetadata') or {}).get('Item', [])}
        code = str(cb.get('ResultCode'))
        f = dict(status='paid' if code == '0' else ('cancelled' if code == '1032' else 'failed'), result=clean(cb.get('ResultDesc'), 120))
        if code == '0': f.update(receipt=clean(meta.get('MpesaReceiptNumber'), 20), amount=int(float(meta.get('Amount') or p['amount'])), paid_at=now())
        S().update('payments', {'_id': p['_id']}, f)
    return jsonify(ResultCode=0, ResultDesc='Accepted')

# ------------------------------------------------------------------ graceful errors (never a broken page)
from werkzeug.exceptions import HTTPException
ERR = {400: ('Bad request', 'The request could not be understood.'), 401: ('Sign-in needed', 'Please sign in to continue.'),
       403: ('Access needed', 'You do not have access to this. Request access or sign in.'), 404: ('Page not found', 'This page or file does not exist.'),
       405: ('Not allowed', 'This action is not allowed here.'), 413: ('File too large', 'Uploads are limited to 8 MB.'),
       429: ('Too many requests', 'Please wait a moment and try again.'), 500: ('Something went wrong', 'An unexpected error happened. It has been logged; please try again.'),
       502: ('Service unavailable', 'A connected service did not respond. Please try again shortly.'), 503: ('Temporarily unavailable', 'Please try again in a few minutes.')}
def _wants_json():
    p = request.path
    return p.startswith('/api/') or p.startswith(ADMIN_ROUTE + '/api/') or p.startswith('/dl/') or p.startswith('/editor-src/') or request.headers.get('X-Requested-With') == 'fetch'
def _error_response(code):
    title, msg = ERR.get(code, ERR[500] if code >= 500 else ERR[400])
    if _wants_json(): return jsonify(error=title.lower().replace(' ', '_'), message=msg, status=code), code
    try: return render_template('error.html', code=code, title=title, message=msg), code
    except Exception:
        return (f'<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><title>{title}</title><body style="font-family:Arial;text-align:center;padding:80px 20px;color:#13201a">'
                f'<h1 style="color:#14532d">{code}</h1><h2>{title}</h2><p>{msg}</p><p><a href="/">Back to home</a></p></body>'), code
@app.errorhandler(HTTPException)
def http_error(e): return _error_response(e.code or 500)
@app.errorhandler(Exception)
def any_error(e):
    app.logger.exception('Unhandled error on %s', request.path)
    return _error_response(500)

if __name__ == '__main__':
    app.run(debug=APP_ENV != 'production', port=int(os.environ.get('PORT', 5000)))
