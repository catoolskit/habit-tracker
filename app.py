from flask import Flask, request, jsonify, render_template, send_from_directory
import psycopg2
import psycopg2.extras
import os
import json
from datetime import datetime, timedelta

app = Flask(__name__)

# Supabase / Postgres connection string, e.g.
# postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres
DATABASE_URL = os.environ.get('DATABASE_URL', '')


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
            cur.execute('CREATE TABLE IF NOT EXISTS user_data ('
                        'name TEXT PRIMARY KEY, data JSONB)')
        conn.commit()
    finally:
        conn.close()


if DATABASE_URL:
    init_db()


ADMIN_KEY = os.environ.get('ADMIN_KEY', '')


def load_json(value):
    """user_data.data is JSONB, so psycopg2 hands back a dict already.
    Older rows migrated from SQLite may still be plain text."""
    if isinstance(value, (dict, list)):
        return value
    return json.loads(value)


def is_admin_request(req):
    """Checks a secret key set only in Render's environment settings —
    never committed to the repo. If ADMIN_KEY isn't set at all, admin
    routes stay locked (fail closed, not open)."""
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
    rows = query('SELECT u.name, d.data FROM users u '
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
                       'logged_days': logged_days})
    return jsonify(result)


@app.route('/api/admin/users/<name>', methods=['DELETE'])
def admin_delete_user(name):
    if not is_admin_request(request):
        return jsonify({'error': 'unauthorized'}), 401
    conn = get_db()
    try:
        with conn.cursor() as cur:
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
    if request.method == 'POST':
        payload = request.get_json(silent=True) or {}
        name = (payload.get('name') or '').strip()
        if not name:
            return jsonify({'error': 'name required'}), 400
        if len(name) > 40:
            name = name[:40]
        query('INSERT INTO users (name) VALUES (%s) ON CONFLICT (name) DO NOTHING',
              (name,), commit=True)
    rows = query('SELECT name FROM users ORDER BY lower(name)', fetch='all')
    return jsonify([r['name'] for r in rows])


@app.route('/api/data', methods=['GET', 'POST'])
def user_data():
    name = (request.args.get('user') or '').strip()
    if not name:
        return jsonify({'error': 'user required'}), 400
    if request.method == 'POST':
        payload = request.get_json(silent=True) or {}
        conn = get_db()
        try:
            with conn.cursor() as cur:
                cur.execute(
                    'INSERT INTO user_data (name, data) VALUES (%s, %s) '
                    'ON CONFLICT (name) DO UPDATE SET data = EXCLUDED.data',
                    (name, json.dumps(payload))
                )
                cur.execute('INSERT INTO users (name) VALUES (%s) '
                            'ON CONFLICT (name) DO NOTHING', (name,))
            conn.commit()
        finally:
            conn.close()
        return jsonify({'ok': True})
    row = query('SELECT data FROM user_data WHERE name=%s', (name,), fetch='one')
    if row and row['data'] is not None:
        try:
            return jsonify(load_json(row['data']))
        except (ValueError, TypeError):
            pass
    return jsonify({'habits': [], 'months': {}})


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
    """Returns only aggregate stats per person — percent-of-target,
    current streak, and test average. Never exposes habit names, notes,
    day-by-day logs, or test subjects/topics/mistakes."""
    exclude = (request.args.get('exclude') or '').strip()
    me = (request.args.get('me') or '').strip()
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

        percents = []
        for h_idx, habit in enumerate(habits):
            target = habit.get('target') if isinstance(habit, dict) else None
            if not target:
                continue
            done = 0
            for day_entries in month_data.values():
                if day_entries.get(str(h_idx)) == 'done':
                    done += 1
            percents.append(min(100, (done / target) * 100))

        overall = round(sum(percents) / len(percents)) if percents else 0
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

