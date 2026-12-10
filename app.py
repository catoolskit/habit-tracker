from flask import Flask, request, jsonify, render_template, send_from_directory
import psycopg2
import psycopg2.extras
import os
import json
import secrets
from urllib.parse import urlparse
from datetime import datetime, timedelta, date
from werkzeug.security import generate_password_hash, check_password_hash

app = Flask(__name__)
@app.route('/.well-known/assetlinks.json')
def digital_asset_links():
    return send_from_directory(
        os.path.join(app.root_path, 'static'),
        'assetlinks.json',
        mimetype='application/json'
    )

DATABASE_URL = os.environ.get('DATABASE_URL', '')
SESSION_DAYS = 30


def get_db():
    if not DATABASE_URL:
        raise RuntimeError('DATABASE_URL is not set')
    return psycopg2.connect(
        DATABASE_URL, sslmode='require',
        cursor_factory=psycopg2.extras.RealDictCursor
    )


def query(sql, params=(), fetch=None, commit=False):
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute(sql, params)
            out = cur.fetchone() if fetch == 'one' else cur.fetchall() if fetch == 'all' else None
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
            cur.execute('CREATE TABLE IF NOT EXISTS user_data (name TEXT PRIMARY KEY, data JSONB)')
            cur.execute('CREATE TABLE IF NOT EXISTS sessions ('
                        'token TEXT PRIMARY KEY, '
                        'user_name TEXT NOT NULL REFERENCES users(name) ON DELETE CASCADE, '
                        'expires_at TIMESTAMPTZ NOT NULL)')
            cur.execute('CREATE TABLE IF NOT EXISTS admin_sessions ('
                        'token TEXT PRIMARY KEY, expires_at TIMESTAMPTZ NOT NULL)')
            cur.execute('CREATE TABLE IF NOT EXISTS push_subscriptions ('
                        'id BIGSERIAL PRIMARY KEY, user_name TEXT NOT NULL REFERENCES users(name) ON DELETE CASCADE, '
                        'endpoint TEXT NOT NULL UNIQUE, subscription JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())')
            cur.execute('CREATE INDEX IF NOT EXISTS push_subscriptions_user_idx ON push_subscriptions(user_name)')
            cur.execute('CREATE TABLE IF NOT EXISTS notification_deliveries ('
                        'user_name TEXT NOT NULL REFERENCES users(name) ON DELETE CASCADE, delivery_key TEXT NOT NULL, '
                        'created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY(user_name, delivery_key))')
        conn.commit()
    finally:
        conn.close()


if DATABASE_URL:
    init_db()

ADMIN_KEY = os.environ.get('ADMIN_KEY', '')


def load_json(value):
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
    return (req.headers.get('X-Auth-Token') or req.args.get('auth_token')
            or (req.get_json(silent=True) or {}).get('auth_token') or '').strip()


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
    return row['user_name'] if row else None


def is_admin_request(req):
    token = (req.headers.get('X-Admin-Token') or '').strip()
    if not token:
        return False
    row = query('SELECT token FROM admin_sessions WHERE token=%s AND expires_at > NOW()',
                (token,), fetch='one')
    return bool(row)


def day_entry_stats(entry):
    tasks = entry.get('tasks') or []
    target = done = missed = 0
    for task in tasks:
        if not isinstance(task, dict):
            continue
        try:
            t = max(1, min(99, int(task.get('target') or 1)))
            d = max(0, int(task.get('done') or 0))
            m = max(0, int(task.get('missed') or 0))
        except (TypeError, ValueError):
            continue
        target += t
        done += min(d, t)
        missed += min(m, max(0, t - min(d, t)))
    return {'target': target, 'done': done, 'missed': missed,
            'logged': (done + missed) > 0 or bool(entry.get('autoMissed')),
            'percent': round(done / target * 100) if target else (0 if entry.get('autoMissed') else None)}


def compute_streak(data, today=None):
    """Consecutive intentionally logged days with at least one completion.
    Unopened dates are neutral only for today; an older gap ends the streak."""
    entries = data.get('dailyEntries') or {}
    if today is None:
        today = date.today()
    elif isinstance(today, str):
        try:
            today = date.fromisoformat(today)
        except ValueError:
            today = date.today()
    if not entries:
        # Compatibility for friends who have not yet migrated their client data.
        months = data.get('months') or {}
        if not ((data.get('habits') or []) or any(data.get('monthHabits', {}).values())):
            return 0
        check = today
        today_obj = (months.get(check.strftime('%Y-%m')) or {}).get(str(check.day))
        if not (today_obj and any(v == 'done' for v in today_obj.values())):
            check -= timedelta(days=1)
        streak = 0
        for offset in range(730):
            day = check - timedelta(days=offset)
            day_obj = (months.get(day.strftime('%Y-%m')) or {}).get(str(day.day))
            if not day_obj or not any(v == 'done' for v in day_obj.values()):
                break
            streak += 1
        return streak
    key = today.isoformat()
    if not (entries.get(key) and day_entry_stats(entries[key])['logged']):
        today -= timedelta(days=1)
    streak = 0
    for offset in range(730):
        day_key = (today - timedelta(days=offset)).isoformat()
        entry = entries.get(day_key)
        if not entry:
            break
        stats = day_entry_stats(entry)
        if not stats['logged'] or stats['done'] <= 0:
            break
        streak += 1
    return streak


def compute_test_average(data):
    pcts = []
    for test in data.get('tests') or []:
        try:
            marks, total = float(test.get('marks')), float(test.get('total'))
            if total > 0:
                pcts.append(marks / total * 100)
        except (TypeError, ValueError, AttributeError):
            continue
    return round(sum(pcts) / len(pcts)) if pcts else None


def monthly_stats(data, month_key):
    entries = data.get('dailyEntries') or {}
    done = target = days = 0
    if entries:
        for day_key, entry in entries.items():
            if not day_key.startswith(month_key):
                continue
            stats = day_entry_stats(entry)
            if not stats['logged']:
                continue
            done += stats['done']
            target += stats['target']
            days += 1
    else:
        # Read-only compatibility for friends who have not signed in since
        # the new client-side migration. Ignore old auto-filled misses: the
        # legacy schema cannot tell those apart from manually marked misses.
        habits_by_month = data.get('monthHabits') or {}
        habits = habits_by_month.get(month_key) or data.get('habits') or []
        month = (data.get('months') or {}).get(month_key) or {}
        named_indices = [i for i, h in enumerate(habits)
                         if isinstance(h, dict) and h.get('name')]
        if named_indices:
            for day_obj in month.values():
                if not isinstance(day_obj, dict) or not any(v == 'done' for v in day_obj.values()):
                    continue
                days += 1
                target += len(named_indices)
                done += sum(1 for i in named_indices if day_obj.get(str(i)) == 'done')
    return {'done': done, 'target': target, 'days': days,
            'percent': round(done / target * 100) if target else 0}


@app.route('/admin')
def admin_page():
    # Admin access is launched from My Profile and protected by a separate password.
    from flask import redirect
    return redirect('/')


@app.route('/api/admin/login', methods=['POST'])
def admin_login():
    payload = request.get_json(silent=True) or {}
    supplied = str(payload.get('password') or '')
    if not ADMIN_KEY or not secrets.compare_digest(supplied, ADMIN_KEY):
        return jsonify({'error': 'Incorrect administrator password'}), 401
    token = secrets.token_urlsafe(40)
    query('INSERT INTO admin_sessions (token, expires_at) VALUES (%s, %s)',
          (token, datetime.utcnow() + timedelta(hours=8)), commit=True)
    return jsonify({'ok': True, 'token': token, 'expires_in': 28800})


@app.route('/api/admin/logout', methods=['POST'])
def admin_logout():
    token = (request.headers.get('X-Admin-Token') or '').strip()
    if token:
        query('DELETE FROM admin_sessions WHERE token=%s', (token,), commit=True)
    return jsonify({'ok': True})


@app.route('/api/admin/users')
def admin_list_users():
    if not is_admin_request(request):
        return jsonify({'error': 'unauthorized'}), 401
    rows = query('SELECT u.name, u.pin_hash, d.data FROM users u '
                 'LEFT JOIN user_data d ON d.name = u.name ORDER BY lower(u.name)', fetch='all')
    result = []
    for row in rows:
        task_names, logged_days = set(), 0
        if row['data'] is not None:
            try:
                stored = load_json(row['data'])
                daily = stored.get('dailyEntries') or {}
                if daily:
                    for entry in daily.values():
                        stats = day_entry_stats(entry)
                        if stats['logged']:
                            logged_days += 1
                        for task in entry.get('tasks') or []:
                            if isinstance(task, dict) and task.get('name'):
                                task_names.add(str(task['name']))
                else:  # Legacy rows before the daily migration.
                    task_names = {str(h.get('name')) for h in stored.get('habits') or []
                                  if isinstance(h, dict) and h.get('name')}
                    logged_days = sum(len(v) for v in (stored.get('months') or {}).values())
            except (ValueError, TypeError, AttributeError):
                pass
        result.append({'name': row['name'], 'habit_count': len(task_names),
                       'logged_days': logged_days, 'has_pin': bool(row.get('pin_hash'))})
    return jsonify(result)


@app.route('/api/admin/users/<name>/reset-pin', methods=['POST'])
def admin_reset_pin(name):
    if not is_admin_request(request):
        return jsonify({'error': 'unauthorized'}), 401
    payload = request.get_json(silent=True) or {}
    new_pin = str(payload.get('new_pin') or '').strip()
    error = validate_pin(new_pin)
    if error:
        return jsonify({'error': error}), 400
    row = query('SELECT name FROM users WHERE name=%s', (name,), fetch='one')
    if not row:
        return jsonify({'error': 'User not found'}), 404
    conn = get_db()
    try:
        with conn.cursor() as cur:
            cur.execute('UPDATE users SET pin_hash=%s WHERE name=%s',
                        (generate_password_hash(new_pin), name))
            # A PIN reset immediately revokes all existing sessions for that account.
            cur.execute('DELETE FROM sessions WHERE user_name=%s', (name,))
        conn.commit()
    finally:
        conn.close()
    return jsonify({'ok': True})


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


@app.route('/sw.js')
def service_worker():
    response = send_from_directory(os.path.join(app.root_path, 'static'), 'sw.js', mimetype='application/javascript')
    response.headers['Service-Worker-Allowed'] = '/'
    response.headers['Cache-Control'] = 'no-cache'
    return response


@app.route('/')
def index():
    return render_template('index.html')


@app.route('/api/users', methods=['GET', 'POST'])
def users():
    if request.method == 'GET':
        return jsonify([])
    return jsonify({'error': 'Please update the app to the PIN login version'}), 410


@app.route('/api/auth/login', methods=['POST'])
def auth_login():
    payload = request.get_json(silent=True) or {}
    name, pin = clean_name(payload.get('name')), (payload.get('pin') or '').strip()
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
            created = migrated = False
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
    return jsonify({'ok': True, 'name': name, 'token': token, 'created': created,
                    'migrated': migrated,
                    'expires_at': expires_at.isoformat() + 'Z'})


@app.route('/api/auth/change-pin', methods=['POST'])
def change_pin():
    name = current_user_from_request(request)
    if not name:
        return jsonify({'error': 'unauthorized'}), 401
    payload = request.get_json(silent=True) or {}
    old_pin, new_pin = (payload.get('old_pin') or '').strip(), (payload.get('new_pin') or '').strip()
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



def merge_daily_entries(existing_data, incoming_data):
    """Merge date-keyed habit history so a stale APK/browser snapshot cannot erase other days."""
    existing_data = existing_data if isinstance(existing_data, dict) else {}
    incoming_data = incoming_data if isinstance(incoming_data, dict) else {}
    old_entries = existing_data.get('dailyEntries') if isinstance(existing_data.get('dailyEntries'), dict) else {}
    new_entries = incoming_data.get('dailyEntries') if isinstance(incoming_data.get('dailyEntries'), dict) else {}
    merged = dict(old_entries)

    for day, new_entry in new_entries.items():
        if not isinstance(new_entry, dict):
            merged[day] = new_entry
            continue
        old_entry = old_entries.get(day) if isinstance(old_entries.get(day), dict) else {}
        combined = {**old_entry, **new_entry}
        old_excluded = old_entry.get('excludedTaskIds') if isinstance(old_entry.get('excludedTaskIds'), list) else []
        new_excluded = new_entry.get('excludedTaskIds') if isinstance(new_entry.get('excludedTaskIds'), list) else []
        excluded = {str(x) for x in old_excluded + new_excluded}
        combined['excludedTaskIds'] = sorted(excluded)
        tasks = []
        positions = {}

        # Incoming task data wins unless the stored copy has a newer edit timestamp.
        for source in (new_entry.get('tasks') or [], old_entry.get('tasks') or []):
            if not isinstance(source, list):
                continue
            for task in source:
                if not isinstance(task, dict):
                    continue
                task_id = str(task.get('id') or '')
                if task_id and task_id in excluded:
                    continue
                name_key = 'name:' + ' '.join(str(task.get('name') or '').lower().split())
                key = 'id:' + task_id if task_id else name_key
                if key in positions:
                    index = positions[key]
                    current = tasks[index]
                    try:
                        current_stamp = int(current.get('updatedAt') or 0)
                    except (TypeError, ValueError):
                        current_stamp = 0
                    try:
                        candidate_stamp = int(task.get('updatedAt') or 0)
                    except (TypeError, ValueError):
                        candidate_stamp = 0
                    if candidate_stamp > current_stamp:
                        tasks[index] = dict(task)
                else:
                    positions[key] = len(tasks)
                    tasks.append(dict(task))
        combined['tasks'] = tasks
        merged[day] = combined

    result = dict(incoming_data)
    result['dailyEntries'] = merged
    return result


@app.route('/api/data', methods=['GET', 'POST'])
def user_data():
    if request.method == 'GET':
        token = extract_token(request)
        if not token:
            return jsonify({'error': 'unauthorized'}), 401

        row = query(
            'SELECT s.user_name, ud.data '
            'FROM sessions s '
            'LEFT JOIN user_data ud ON ud.name = s.user_name '
            'WHERE s.token=%s AND s.expires_at > NOW()',
            (token,),
            fetch='one'
        )

        if not row:
            return jsonify({'error': 'unauthorized'}), 401

        if row['data'] is not None:
            try:
                return jsonify(load_json(row['data']))
            except (ValueError, TypeError):
                pass

        return jsonify({'dailyEntries': {}, 'tests': [], 'goals': []})

    name = current_user_from_request(request)
    if not name:
        return jsonify({'error': 'unauthorized'}), 401

    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({'error': 'Invalid data payload'}), 400

    # Merge date-based habit history with the stored account snapshot. This prevents
    # a browser or TWA holding an older snapshot from deleting days/tasks written by
    # the other device. Per-task updatedAt resolves concurrent edits when available.
    stored = query('SELECT data FROM user_data WHERE name=%s', (name,), fetch='one')
    if stored and stored.get('data') is not None:
        try:
            payload = merge_daily_entries(load_json(stored['data']), payload)
        except (ValueError, TypeError):
            pass

    query(
        'INSERT INTO user_data (name, data) VALUES (%s, %s) '
        'ON CONFLICT (name) DO UPDATE SET data = EXCLUDED.data',
        (name, json.dumps(payload)),
        commit=True
    )
    return jsonify({'ok': True})


@app.route('/api/notifications/public-key', methods=['GET'])
def notification_public_key():
    return jsonify({'publicKey': os.environ.get('VAPID_PUBLIC_KEY', '')})


@app.route('/api/notifications/subscribe', methods=['POST'])
def notification_subscribe():
    user_name = current_user_from_request(request)
    if not user_name:
        return jsonify({'error': 'unauthorized'}), 401
    payload = request.get_json(silent=True) or {}
    endpoint = str(payload.get('endpoint') or '').strip()
    parsed_endpoint = urlparse(endpoint)
    host = (parsed_endpoint.hostname or '').lower()
    try:
        endpoint_port = parsed_endpoint.port
    except ValueError:
        return jsonify({'error': 'Invalid push subscription'}), 400
    allowed_host = (host == 'fcm.googleapis.com' or host == 'web.push.apple.com'
                    or host.endswith('.push.services.mozilla.com')
                    or host.endswith('.notify.windows.com'))
    keys = payload.get('keys')
    if (parsed_endpoint.scheme != 'https' or not allowed_host or endpoint_port not in (None, 443)
            or parsed_endpoint.username or parsed_endpoint.password
            or not isinstance(keys, dict) or not isinstance(keys.get('p256dh'), str)
            or not isinstance(keys.get('auth'), str) or not keys.get('p256dh') or not keys.get('auth')):
        return jsonify({'error': 'Invalid push subscription'}), 400
    query('INSERT INTO push_subscriptions (user_name, endpoint, subscription) VALUES (%s, %s, %s) '
          'ON CONFLICT (endpoint) DO UPDATE SET user_name=EXCLUDED.user_name, subscription=EXCLUDED.subscription',
          (user_name, endpoint, json.dumps(payload)), commit=True)
    return jsonify({'ok': True})


@app.route('/api/notifications/subscribe', methods=['DELETE'])
def notification_unsubscribe():
    user_name = current_user_from_request(request)
    if not user_name:
        return jsonify({'error': 'unauthorized'}), 401
    payload = request.get_json(silent=True) or {}
    endpoint = str(payload.get('endpoint') or '').strip()
    if endpoint:
        query('DELETE FROM push_subscriptions WHERE user_name=%s AND endpoint=%s', (user_name, endpoint), commit=True)
    return jsonify({'ok': True})


@app.route('/api/notifications/dispatch', methods=['GET', 'POST'])
def notification_dispatch():
    """Compatibility endpoint: scheduled daily reminders are intentionally disabled."""
    configured_secrets = [value for value in (os.environ.get('NOTIFICATION_CRON_SECRET', ''),
                                               os.environ.get('CRON_SECRET', '')) if value]
    authorization = request.headers.get('Authorization', '')
    bearer = authorization[7:].strip() if authorization.startswith('Bearer ') else ''
    supplied = request.headers.get('X-Cron-Secret', '') or bearer
    if not supplied or not any(secrets.compare_digest(secret, supplied) for secret in configured_secrets):
        return jsonify({'error': 'unauthorized'}), 401
    return jsonify({'ok': True, 'sent': 0, 'disabled': True,
                    'message': 'Scheduled daily reminders are disabled.'})


@app.route('/api/friends')
def friends():
    auth_name = current_user_from_request(request)
    if not auth_name:
        return jsonify({'error': 'unauthorized'}), 401
    month_key = request.args.get('month') or datetime.now().strftime('%Y-%m')
    today = request.args.get('today')
    exclude = clean_name(request.args.get('exclude')) or auth_name
    rows = query('SELECT name, data FROM user_data', fetch='all')
    result = []
    for row in rows:
        if row['name'] == exclude or row['data'] is None:
            continue
        try:
            stored = load_json(row['data'])
        except (ValueError, TypeError):
            continue
        # Legacy accounts are migrated by the client on their next sign-in.
        # Until then, report zero rather than misread their old monthly schema.
        stats = monthly_stats(stored, month_key)
        result.append({'name': row['name'], 'percent': stats['percent'],
                       'streak': compute_streak(stored, today),
                       'test_avg': compute_test_average(stored), 'you': row['name'] == auth_name})
    result.sort(key=lambda item: -item['percent'])
    return jsonify(result)


if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5000))
    app.run(host='0.0.0.0', port=port, debug=True)
