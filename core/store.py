"""Storage: MongoDB Atlas in production, a local JSON file for development."""
import os, json, threading, time, uuid, copy

def _now(): return time.time()

class JsonStore:
    def __init__(self, path):
        self.path, self.lock = path, threading.Lock()
        if not os.path.exists(path):
            with open(path, 'w') as f: json.dump({}, f)
    def _load(self):
        with open(self.path) as f: return json.load(f)
    def _save(self, d):
        tmp = self.path + '.tmp'
        with open(tmp, 'w') as f: json.dump(d, f, default=lambda o: o.isoformat() if hasattr(o, 'isoformat') else str(o))
        os.replace(tmp, self.path)
    @staticmethod
    def _match(doc, q): return all(doc.get(k) == v for k, v in q.items())
    def _ttl(self, d):
        import datetime as _dt
        now = _dt.datetime.utcnow()
        for c in list(d):
            d[c] = [r for r in d[c] if not (isinstance(r.get('exp_at'), str) and r['exp_at'] < now.isoformat() and r.get('status', 'pending') == 'pending')]
    def insert(self, coll, doc):
        with self.lock:
            d = self._load(); self._ttl(d); doc = dict(doc); doc.setdefault('_id', uuid.uuid4().hex); doc.setdefault('created', _now())
            d.setdefault(coll, []).append(doc); self._save(d); return doc['_id']
    def find(self, coll, q=None, sort=None, limit=0):
        rows = [r for r in self._load().get(coll, []) if self._match(r, q or {})]
        if sort: rows.sort(key=lambda r: r.get(sort[0]) or 0, reverse=sort[1] < 0)
        return rows[:limit] if limit else rows
    def get(self, coll, q):
        r = self.find(coll, q); return r[0] if r else None
    def update(self, coll, q, fields):
        with self.lock:
            d = self._load(); n = 0
            for r in d.get(coll, []):
                if self._match(r, q): r.update(fields); n += 1
            self._save(d); return n
    def delete(self, coll, q):
        with self.lock:
            d = self._load(); before = len(d.get(coll, [])); d[coll] = [r for r in d.get(coll, []) if not self._match(r, q)]; self._save(d); return before - len(d[coll])
    def count(self, coll, q=None): return len(self.find(coll, q))

AUDIT_DAYS = 180

class MongoStore:
    """Tuned for the Atlas free tier (M0: 512 MB, 500 connections): small pool, TTL clean-up, indexes."""
    def __init__(self, uri, db):
        from pymongo import MongoClient
        self.db = MongoClient(uri, serverSelectionTimeoutMS=8000, maxPoolSize=5, minPoolSize=0, maxIdleTimeMS=60000, retryWrites=True, appname='groundwise')[db]
        self._indexes()
    def _indexes(self):
        from pymongo import ASCENDING, DESCENDING
        d = self.db
        try:
            if d['settings'].find_one({'_id': 'indexes_v1'}): return
            d['otp'].create_index('exp_at', expireAfterSeconds=0)                    # codes delete themselves
            d['otp'].create_index('email')
            d['audit'].create_index('at', expireAfterSeconds=AUDIT_DAYS * 86400)     # activity log auto-trims
            d['requests'].create_index('email', unique=True)
            d['requests'].create_index([('status', ASCENDING), ('created', DESCENDING)])
            d['maps'].create_index([('owner', ASCENDING), ('created', DESCENDING)])
            d['models'].create_index('created'); d['uploads'].create_index('created')
            d['payments'].create_index('checkout_id'); d['payments'].create_index('created')
            d['payments'].create_index('exp_at', expireAfterSeconds=0, partialFilterExpression={'status': 'pending'})  # abandoned prompts vanish
            d['settings'].insert_one({'_id': 'indexes_v1'})
        except Exception: pass
    def insert(self, coll, doc):
        doc = dict(doc); doc.setdefault('_id', uuid.uuid4().hex); doc.setdefault('created', _now()); self.db[coll].insert_one(doc); return doc['_id']
    def find(self, coll, q=None, sort=None, limit=0):
        cur = self.db[coll].find(q or {})
        if sort: cur = cur.sort(sort[0], sort[1])
        if limit: cur = cur.limit(limit)
        return list(cur)
    def get(self, coll, q): return self.db[coll].find_one(q)
    def update(self, coll, q, fields): return self.db[coll].update_many(q, {'$set': fields}).modified_count
    def delete(self, coll, q): return self.db[coll].delete_many(q).deleted_count
    def count(self, coll, q=None): return self.db[coll].count_documents(q or {})

def prune(st, coll, keep, q=None, protect=()):
    """Keep only the newest `keep` documents (optionally matching q); never delete ids in protect."""
    rows = st.find(coll, q or {}, sort=('created', -1))
    for r in rows[keep:]:
        if r['_id'] not in protect: st.delete(coll, {'_id': r['_id']})

_store = None
def store():
    global _store
    if _store is None:
        uri = os.environ.get('MONGODB_URI', '').strip()
        if uri:
            _store = MongoStore(uri, os.environ.get('MONGODB_DB', 'STONEYATHI'))
        else:
            if os.environ.get('APP_ENV') == 'production':
                raise RuntimeError('MONGODB_URI is required in production')
            _store = JsonStore(os.environ.get('LOCAL_DB', os.path.join(os.path.dirname(__file__), '..', 'local_db.json')))
    return _store
