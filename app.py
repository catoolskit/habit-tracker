from flask import Flask, request, jsonify, render_template, send_from_directory
import psycopg2
import psycopg2.extras
import os
import json
import secrets
from datetime import datetime, timedelta
from werkzeug.security import generate_password_hash, check_password_hash

app = Flask(__name__)

# Supabase / Postgres connection string, e.g.
# postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres
DATABASE_URL = os.environ.get('DATABASE_URL', '')
SESSION_DAYS = 30


def get_db():
    """One short-lived connection per request. With Supabase's transaction
    pooler (port 6543) this is the recommended pattern — no long-lived
    pools, which suits Render's free tier where the process sleeps."""
    if not DATABASE_URL:
        raise RuntimeError('DATABASE_URL is not set')
    conn = psycopg2.connect(DATABASE_URL, sslmode='require',
                            cursor_factory=psycopg2.extras.RealDictCursor)
    return conn


def query(sql, params=(), fetch=None, commit=False):
    """Small helper so route code stays close to the original shape.
    fetch: None | 'one' | 'all'."""
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute(sql, params)
            out = None
            if fetch == 'one':
                out = cur.fetchone()
            elif fetch == 'all':
                out = cur.fetchall()
        if commit:
            conn.commit()
        return out
    finally:
        conn.close()


def init_db():
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute('CREATE TABLE IF NOT EXISTS users (name TEXT PRIMARY KEY)')
            cur.execute('ALTER TABLE users ADD COLUMN IF NOT EXISTS pin_hash TEXT')
            cur.execute('CREATE TABLE IF NOT EXISTS user_data ('
                        'name TEXT PRIMARY KEY, data JSONB)')
            cur.execute('CREATE TABLE IF NOT EXISTS sessions ('
                        'token TEXT PRIMARY KEY, '
                        'user_name TEXT NOT NULL REFERENCES users(name) ON DELETE CASCADE, '
                        'expires_at TIMESTAMPTZ NOT NULL)')
        conn.commit()
    finally:
        conn.close()


if DATABASE_URL:
    init_db()


ADMIN_KEY = os.environ.get('ADMIN_KEY', '')

# Comma-separated usernames that get in-app admin powers, e.g. "Sumit"
ADMIN_USERS = {n.strip().lower() for n in os.environ.get('ADMIN_USERS', '').split(',') if n.strip()}


def is_admin_user(name):
    return bool(name) and name.strip().lower() in ADMIN_USERS


def load_json(value):
    """user_data.data is JSONB, so psycopg2 hands back a dict already.
    Older rows migrated from SQLite may still be plain text."""
    if isinstance(value, (dict, list)):
        return value
    return json.loads(value)


def clean_name(value):
    return (value or '').strip()[:40]


def validate_pin(pin):
    pin = (pin or '').strip()
    if not pin:
        return 'PIN required'
    if not pin.isdigit():
        return 'PIN must contain digits only'
    if len(pin) < 4 or len(pin) > 8:
        return 'PIN must be 4 to 8 digits'
    return None


def extract_token(req):
    auth = req.headers.get('Authorization', '')
    if auth.startswith('Bearer '):
        return auth.split(' ', 1)[1].strip()
    return (req.headers.get('X-Auth-Token')
            or req.args.get('auth_token')
            or (req.get_json(silent=True) or {}).get('auth_token')
            or '').strip()


def create_session(user_name):
    token = secrets.token_urlsafe(32)
    expires_at = datetime.utcnow() + timedelta(days=SESSION_DAYS)
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute('DELETE FROM sessions WHERE expires_at <= NOW()')
            cur.execute('INSERT INTO sessions (token, user_name, expires_at) VALUES (%s, %s, %s)',
                        (token, user_name, expires_at))
        conn.commit()
    finally:
        conn.close()
    return token, expires_at


def current_user_from_request(req):
    token = extract_token(req)
    if not token:
        return None
    row = query('SELECT user_name FROM sessions WHERE token=%s AND expires_at > NOW()',
                (token,), fetch='one')
    if not row:
        return None
    return row['user_name']


def is_admin_request(req):
    """Checks a secret key set only in Render's environment settings —
    never committed to the repo. If ADMIN_KEY isn't set at all, admin
    routes stay locked (fail closed, not open)."""
    if is_admin_user(current_user_from_request(req)):
        return True
    if not ADMIN_KEY:
        return False
    supplied = req.args.get('admin_key') or (req.get_json(silent=True) or {}).get('admin_key')
    return supplied == ADMIN_KEY


@app.route('/admin')
def admin_page():
    return render_template('admin.html')


@app.route('/api/admin/users')
def admin_list_users():
    if not is_admin_request(request):
        return jsonify({'error': 'unauthorized'}), 401
    rows = query('SELECT u.name, u.pin_hash, d.data FROM users u '
                 'LEFT JOIN user_data d ON d.name = u.name '
                 'ORDER BY lower(u.name)', fetch='all')
    result = []
    for r in rows:
        habit_count = 0
        logged_days = 0
        if r['data'] is not None:
            try:
                d = load_json(r['data'])
                habit_count = len([h for h in (d.get('habits') or [])
                                   if isinstance(h, dict) and h.get('name')])
                logged_days = sum(len(v) for v in (d.get('months') or {}).values())
            except (ValueError, TypeError):
                pass
        result.append({'name': r['name'], 'habit_count': habit_count,
                       'logged_days': logged_days,
                       'has_pin': bool(r.get('pin_hash'))})
    return jsonify(result)


@app.route('/api/admin/users/<name>', methods=['DELETE'])
def admin_delete_user(name):
    if not is_admin_request(request):
        return jsonify({'error': 'unauthorized'}), 401
    requester = current_user_from_request(request)
    if requester and requester.strip().lower() == name.strip().lower():
        return jsonify({'error': "You can't delete your own account from the admin panel."}), 400
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute('DELETE FROM sessions WHERE user_name=%s', (name,))
            cur.execute('DELETE FROM users WHERE name=%s', (name,))
            cur.execute('DELETE FROM user_data WHERE name=%s', (name,))
        conn.commit()
    finally:
        conn.close()
    return jsonify({'ok': True})


@app.route('/.well-known/assetlinks.json')
def assetlinks():
    """Digital Asset Links file — proves to Android that this website and the
    APK are owned by the same person, so the app opens with NO address bar
    instead of the Custom-Tab-style browser chrome."""
    return send_from_directory(app.static_folder, 'assetlinks.json',
                               mimetype='application/json')


@app.route('/')
def index():
    return render_template('index.html')


@app.route('/api/users', methods=['GET', 'POST'])
def users():
    # Legacy endpoint kept closed so public pages never leak account names
    # and old frontends cannot create name-only accounts anymore.
    if request.method == 'GET':
        return jsonify([])
    return jsonify({'error': 'Please update the app to the PIN login version'}), 410


@app.route('/api/auth/login', methods=['POST'])
def auth_login():
    payload = request.get_json(silent=True) or {}
    name = clean_name(payload.get('name'))
    pin = (payload.get('pin') or '').strip()

    if not name:
        return jsonify({'error': 'Name required'}), 400
    pin_error = validate_pin(pin)
    if pin_error:
        return jsonify({'error': pin_error}), 400

    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute('SELECT name, pin_hash FROM users WHERE name=%s', (name,))
            row = cur.fetchone()
            created = False
            migrated = False

            if row is None:
                cur.execute('INSERT INTO users (name, pin_hash) VALUES (%s, %s)',
                            (name, generate_password_hash(pin)))
                created = True
            elif not row.get('pin_hash'):
                cur.execute('UPDATE users SET pin_hash=%s WHERE name=%s',
                            (generate_password_hash(pin), name))
                migrated = True
            elif not check_password_hash(row['pin_hash'], pin):
                return jsonify({'error': 'Incorrect PIN'}), 401

        conn.commit()
    finally:
        conn.close()

    token, expires_at = create_session(name)
    return jsonify({
        'ok': True,
        'name': name,
        'token': token,
        'created': created,
        'migrated': migrated,
        'is_admin': is_admin_user(name),
        'expires_at': expires_at.isoformat() + 'Z'
    })


@app.route('/api/auth/change-pin', methods=['POST'])
def change_pin():
    name = current_user_from_request(request)
    if not name:
        return jsonify({'error': 'unauthorized'}), 401
    payload = request.get_json(silent=True) or {}
    old_pin = (payload.get('old_pin') or '').strip()
    new_pin = (payload.get('new_pin') or '').strip()
    err = validate_pin(new_pin)
    if err:
        return jsonify({'error': 'New ' + err[0].lower() + err[1:]}), 400
    row = query('SELECT pin_hash FROM users WHERE name=%s', (name,), fetch='one')
    if not row:
        return jsonify({'error': 'Account not found'}), 404
    if row['pin_hash'] and not check_password_hash(row['pin_hash'], old_pin):
        return jsonify({'error': 'Current PIN is incorrect'}), 401
    query('UPDATE users SET pin_hash=%s WHERE name=%s',
          (generate_password_hash(new_pin), name), commit=True)
    return jsonify({'ok': True})


@app.route('/api/auth/logout', methods=['POST'])
def auth_logout():
    token = extract_token(request)
    if token:
        query('DELETE FROM sessions WHERE token=%s', (token,), commit=True)
    return jsonify({'ok': True})


@app.route('/api/data', methods=['GET', 'POST'])
def user_data():
    name = current_user_from_request(request)
    if not name:
        return jsonify({'error': 'unauthorized'}), 401

    if request.method == 'POST':
        payload = request.get_json(silent=True) or {}
        query('INSERT INTO user_data (name, data) VALUES (%s, %s) '
              'ON CONFLICT (name) DO UPDATE SET data = EXCLUDED.data',
              (name, json.dumps(payload)), commit=True)
        return jsonify({'ok': True})

    row = query('SELECT data FROM user_data WHERE name=%s', (name,), fetch='one')
    if row and row['data'] is not None:
        try:
            return jsonify(load_json(row['data']))
        except (ValueError, TypeError):
            pass
    return jsonify({'habits': [], 'months': {}, 'dailyTargets': {}, 'tests': []})


def current_month_key():
    now = datetime.now()
    return '%d-%02d' % (now.year, now.month)


def compute_streak(d):
    """Consecutive days (ending today or yesterday) where at least one
    habit was marked done. Walks real calendar days across month
    boundaries, unlike a single month's view."""
    habits = d.get('habits') or []
    months = d.get('months') or {}
    if not habits:
        return 0
    today = datetime.now().date()
    streak = 0
    day = today
    first_check = True
    while True:
        mkey = '%d-%02d' % (day.year, day.month)
        day_obj = (months.get(mkey) or {}).get(str(day.day))
        if day_obj is None:
            if first_check:
                # today may not be logged yet — don't break the streak on that alone
                first_check = False
                day = day - timedelta(days=1)
                continue
            break
        first_check = False
        if any(v == 'done' for v in day_obj.values()):
            streak += 1
            day = day - timedelta(days=1)
        else:
            break
    return streak


def compute_test_average(d):
    """Average score-% across all logged tests. Returns None if no tests
    yet, so the frontend can hide the stat rather than show a fake 0%."""
    tests = d.get('tests') or []
    pcts = []
    for t in tests:
        try:
            marks = float(t.get('marks'))
            total = float(t.get('total'))
            if total > 0:
                pcts.append((marks / total) * 100)
        except (TypeError, ValueError):
            continue
    if not pcts:
        return None
    return round(sum(pcts) / len(pcts))


@app.route('/api/friends')
def friends():
    """Returns only aggregate stats per person — % of habits completed on
    logged days this month (same metric as their own "This Month" donut),
    current streak, and test average. Never exposes habit names, notes,
    day-by-day logs, or test subjects/topics/mistakes."""
    auth_name = current_user_from_request(request)
    if not auth_name:
        return jsonify({'error': 'unauthorized'}), 401

    exclude = clean_name(request.args.get('exclude')) or auth_name
    me = clean_name(request.args.get('me')) or auth_name
    key = current_month_key()
    rows = query('SELECT name, data FROM user_data', fetch='all')

    result = []
    for row in rows:
        if exclude and row['name'] == exclude:
            continue
        if row['data'] is None:
            continue
        try:
            d = load_json(row['data'])
        except (ValueError, TypeError):
            continue
        habits = d.get('habits') or []
        month_data = (d.get('months') or {}).get(key, {})

        # Same metric as the frontend's own "This Month" donut: count only
        # days with at least one 'done' (intentionally logged), then done
        # vs missed across every habit on those days. This used to instead
        # require a numeric per-habit target, which silently showed 0% for
        # anyone who hadn't set targets — even if their own donut showed a
        # healthy percentage from ticking habits normally.
        done = 0
        missed = 0
        for day_entries in month_data.values():
            if not any(v == 'done' for v in day_entries.values()):
                continue
            for h_idx in range(len(habits)):
                if day_entries.get(str(h_idx)) == 'done':
                    done += 1
                else:
                    missed += 1

        total = done + missed
        overall = round((done / total) * 100) if total else 0
        result.append({
            'name': row['name'],
            'percent': overall,
            'streak': compute_streak(d),
            'test_avg': compute_test_average(d),
            'you': bool(me) and row['name'] == me,
        })

    result.sort(key=lambda x: -x['percent'])
    return jsonify(result)


if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5000))
    app.run(host='0.0.0.0', port=port, debug=True)
