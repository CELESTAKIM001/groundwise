"""M-Pesa Daraja STK push (Buy Goods till) for the 'Buy me tea' button."""
import os, json, base64, time, datetime, urllib.request, urllib.error, re

def env(*names, default=''):
    for n in names:
        v = os.environ.get(n, '').strip()
        if v: return v
    return default
def cfg():
    base = env('MPESA_BASE_URL', default='https://sandbox.safaricom.co.ke' if env('DARAJA_ENV') == 'sandbox' else 'https://api.safaricom.co.ke').rstrip('/')
    pub = env('PUBLIC_BASE_URL').rstrip('/'); secret = env('MPESA_CALLBACK_SECRET')
    return dict(base=base, key=env('MPESA_CONSUMER_KEY', 'DARAJA_CONSUMER_KEY'), secret_key=env('MPESA_CONSUMER_SECRET', 'DARAJA_CONSUMER_SECRET'),
                shortcode=env('MPESA_SHORTCODE', 'DARAJA_BUSINESS_SHORTCODE'), till=env('MPESA_TILL_NUMBER', 'DARAJA_PARTY_B'), passkey=env('MPESA_PASSKEY', 'DARAJA_PASSKEY'),
                callback_secret=secret, callback=(f'{pub}/api/pay/callback/{secret}' if pub and secret else ''), ref=env('DARAJA_ACCOUNT_REFERENCE', default='TEA')[:12],
                ttype=env('MPESA_TRANSACTION_TYPE', 'TRANSACTION_TYPE', default='CustomerBuyGoodsOnline'))
def ready():
    c = cfg(); need = ['key', 'secret_key', 'shortcode', 'passkey', 'callback'] + ([] if c['ttype'] == 'CustomerPayBillOnline' else ['till'])
    return c['ttype'] in ('CustomerBuyGoodsOnline', 'CustomerPayBillOnline') and all(c[k] for k in need)
def phone(p):
    d = re.sub(r'\D', '', str(p or ''))
    if d.startswith('0') and len(d) == 10: d = '254' + d[1:]
    elif d.startswith('7') or d.startswith('1'):
        if len(d) == 9: d = '254' + d
    return d if re.fullmatch(r'254(7|1)\d{8}', d) else None
def mask(p): return p[:5] + '****' + p[-3:] if p else ''
_tok = {'v': None, 'exp': 0}
def _req(url, body=None, token=None, basic=None):
    h = {'Content-Type': 'application/json'}
    if token: h['Authorization'] = 'Bearer ' + token
    if basic: h['Authorization'] = 'Basic ' + basic
    r = urllib.request.Request(url, data=json.dumps(body).encode() if body is not None else None, headers=h, method='POST' if body is not None else 'GET')
    try:
        with urllib.request.urlopen(r, timeout=20) as f: return json.loads(f.read().decode())
    except urllib.error.HTTPError as e:
        try: return json.loads(e.read().decode())
        except Exception: return {'errorMessage': f'HTTP {e.code}'}
def token():
    if _tok['v'] and _tok['exp'] > time.time() + 60: return _tok['v']
    c = cfg(); d = _req(c['base'] + '/oauth/v1/generate?grant_type=client_credentials', basic=base64.b64encode(f"{c['key']}:{c['secret_key']}".encode()).decode())
    if 'access_token' not in d: raise RuntimeError(d.get('errorMessage') or 'M-Pesa authentication failed')
    _tok.update(v=d['access_token'], exp=time.time() + int(d.get('expires_in', 3599))); return _tok['v']
def _pw(c):
    ts = (datetime.datetime.utcnow() + datetime.timedelta(hours=3)).strftime('%Y%m%d%H%M%S')
    return base64.b64encode((c['shortcode'] + c['passkey'] + ts).encode()).decode(), ts
def stk_push(msisdn, amount, desc='Tea'):
    c = cfg(); pw, ts = _pw(c)
    paybill = c['ttype'] == 'CustomerPayBillOnline'
    body = dict(BusinessShortCode=c['shortcode'], Password=pw, Timestamp=ts, TransactionType=c['ttype'], Amount=int(amount), PartyA=msisdn, PartyB=c['shortcode'] if paybill else c['till'],
                PhoneNumber=msisdn, CallBackURL=c['callback'], AccountReference=c['ref'], TransactionDesc=desc[:13])
    return _req(c['base'] + '/mpesa/stkpush/v1/processrequest', body, token())
def stk_query(checkout_id):
    c = cfg(); pw, ts = _pw(c)
    return _req(c['base'] + '/mpesa/stkpushquery/v1/query', dict(BusinessShortCode=c['shortcode'], Password=pw, Timestamp=ts, CheckoutRequestID=checkout_id), token())
