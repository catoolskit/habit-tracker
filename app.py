from flask import Flask, request, jsonify, render_template
import sqlite3
import os
import json
from datetime import datetime

app = Flask(__name__)
DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data.db')


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = get_db()
    conn.execute('CREATE TABLE IF NOT EXISTS users (name TEXT PRIMARY KEY)')
    conn.execute('CREATE TABLE IF NOT EXISTS user_data (name TEXT PRIMARY KEY, data TEXT)')
    conn.commit()
    conn.close()


init_db()


@app.route('/')
def index():
    return render_template('index.html')


@app.route('/api/users', methods=['GET', 'POST'])
def users():
    conn = get_db()
    if request.method == 'POST':
        payload = request.get_json(silent=True) or {}
        name = (payload.get('name') or '').strip()
        if not name:
            conn.close()
            return jsonify({'error': 'name required'}), 400
        if len(name) > 40:
            name = name[:40]
        conn.execute('INSERT OR IGNORE INTO users (name) VALUES (?)', (name,))
        conn.commit()
    rows = conn.execute('SELECT name FROM users ORDER BY name COLLATE NOCASE').fetchall()
    conn.close()
    return jsonify([r['name'] for r in rows])


@app.route('/api/data', methods=['GET', 'POST'])
def user_data():
    name = (request.args.get('user') or '').strip()
    if not name:
        return jsonify({'error': 'user required'}), 400
    conn = get_db()
    if request.method == 'POST':
        payload = request.get_json(silent=True) or {}
        conn.execute(
            'INSERT INTO user_data (name, data) VALUES (?, ?) '
            'ON CONFLICT(name) DO UPDATE SET data=excluded.data',
            (name, json.dumps(payload))
        )
        conn.execute('INSERT OR IGNORE INTO users (name) VALUES (?)', (name,))
        conn.commit()
        conn.close()
        return jsonify({'ok': True})
    row = conn.execute('SELECT data FROM user_data WHERE name=?', (name,)).fetchone()
    conn.close()
    if row:
        try:
            return jsonify(json.loads(row['data']))
        except (ValueError, TypeError):
            pass
    return jsonify({'habits': [], 'months': {}})


def current_month_key():
    now = datetime.now()
    return '%d-%02d' % (now.year, now.month)


@app.route('/api/friends')
def friends():
    """Returns only an aggregate percent-of-target per person.
    Never exposes habit names, notes, or day-by-day logs.
    - `exclude`: drop this name entirely (used by the Friends tab).
    - `me`: keep this name in the list but flag it as `you` (used by the
      You-vs-Friends comparison chart)."""
    exclude = (request.args.get('exclude') or '').strip()
    me = (request.args.get('me') or '').strip()
    key = current_month_key()
    conn = get_db()
    rows = conn.execute('SELECT name, data FROM user_data').fetchall()
    conn.close()

    result = []
    for row in rows:
        if exclude and row['name'] == exclude:
            continue
        try:
            d = json.loads(row['data'])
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
        result.append({'name': row['name'], 'percent': overall, 'you': bool(me) and row['name'] == me})

    result.sort(key=lambda x: -x['percent'])
    return jsonify(result)


if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5000))
    app.run(host='0.0.0.0', port=port, debug=True)
