import ast
import unittest
from datetime import date, timedelta
from pathlib import Path

APP_PATH = Path(__file__).resolve().parents[1] / 'app.py'
TREE = ast.parse(APP_PATH.read_text(encoding='utf-8'))
WANTED = {'day_entry_stats', 'compute_streak', 'compute_test_average', 'monthly_stats', 'merge_daily_entries'}
NODES = [node for node in TREE.body if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name in WANTED]
NAMESPACE = {'date': date, 'timedelta': timedelta}
for node in NODES:
    exec(compile(ast.Module(body=[node], type_ignores=[]), str(APP_PATH), 'exec'), NAMESPACE)

class BackendHelperTests(unittest.TestCase):
    def test_daily_stats_bound_counters(self):
        stats = NAMESPACE['day_entry_stats']({'tasks': [
            {'target': 2, 'done': 9, 'missed': 9},
            {'target': 2, 'done': 1, 'missed': 1},
        ]})
        self.assertEqual(stats, {'target': 4, 'done': 3, 'missed': 1, 'logged': True, 'percent': 75})

    def test_automatic_uncompleted_day_is_logged_zero_percent(self):
        stats = NAMESPACE['day_entry_stats']({'autoMissed': True, 'tasks': [
            {'target': 2, 'done': 0, 'missed': 0},
        ]})
        self.assertTrue(stats['logged'])
        self.assertEqual(stats['percent'], 0)
        self.assertEqual(stats['target'], 2)

    def test_empty_day_is_neutral(self):
        stats = NAMESPACE['day_entry_stats']({'tasks': []})
        self.assertEqual(stats['target'], 0)
        self.assertFalse(stats['logged'])
        self.assertIsNone(stats['percent'])

    def test_streak_skips_unlogged_today_but_breaks_on_older_gap(self):
        today = date(2026, 12, 6)
        entries = {
            '2026-12-05': {'tasks': [{'target': 1, 'done': 1, 'missed': 0}]},
            '2026-12-04': {'tasks': [{'target': 1, 'done': 1, 'missed': 0}]},
            '2026-12-02': {'tasks': [{'target': 1, 'done': 1, 'missed': 0}]},
        }
        self.assertEqual(NAMESPACE['compute_streak']({'dailyEntries': entries}, today), 2)

    def test_monthly_stats_ignores_unlogged_entries(self):
        data = {'dailyEntries': {
            '2026-12-01': {'tasks': [{'target': 2, 'done': 1, 'missed': 1}]},
            '2026-12-02': {'tasks': [{'target': 1, 'done': 0, 'missed': 0}]},
        }}
        self.assertEqual(NAMESPACE['monthly_stats'](data, '2026-12'),
                         {'done': 1, 'target': 2, 'days': 1, 'percent': 50})

    def test_monthly_stats_includes_automatic_zero_percent_days(self):
        data = {'dailyEntries': {
            '2026-12-01': {'tasks': [{'target': 1, 'done': 1, 'missed': 0}]},
            '2026-12-02': {'autoMissed': True, 'tasks': [{'target': 1, 'done': 0, 'missed': 0}]},
        }}
        self.assertEqual(NAMESPACE['monthly_stats'](data, '2026-12'),
                         {'done': 1, 'target': 2, 'days': 2, 'percent': 50})

    def test_test_average_ignores_invalid_records(self):
        data = {'tests': [{'marks': 8, 'total': 10}, {'marks': 5, 'total': 0}, {'marks': 'bad', 'total': 10}]}
        self.assertEqual(NAMESPACE['compute_test_average'](data), 80)

    def test_sync_merge_preserves_missing_dates_and_habits_across_devices(self):
        old = {'dailyEntries': {
            '2026-12-09': {'tasks': [{'id': 'a', 'name': 'Study', 'done': 1}]},
            '2026-12-10': {'tasks': [
                {'id': 'a', 'name': 'Study', 'done': 0, 'updatedAt': 100},
                {'id': 'b', 'name': 'Phone timing', 'done': 1, 'updatedAt': 200},
            ]},
        }}
        incoming = {'dailyEntries': {
            '2026-12-10': {'tasks': [
                {'id': 'a', 'name': 'Study', 'done': 1, 'updatedAt': 300},
            ]}
        }}
        merged = NAMESPACE['merge_daily_entries'](old, incoming)
        self.assertIn('2026-12-09', merged['dailyEntries'])
        tasks = merged['dailyEntries']['2026-12-10']['tasks']
        self.assertEqual({task['id'] for task in tasks}, {'a', 'b'})
        self.assertEqual(next(task for task in tasks if task['id'] == 'a')['done'], 1)

    def test_sync_merge_respects_deleted_habit_tombstones(self):
        old = {'dailyEntries': {'2026-12-10': {
            'tasks': [{'id': 'a', 'name': 'Study'}, {'id': 'b', 'name': 'Phone timing'}],
            'excludedTaskIds': ['b'],
        }}}
        incoming = {'dailyEntries': {'2026-12-10': {
            'tasks': [{'id': 'a', 'name': 'Study'}, {'id': 'b', 'name': 'Phone timing'}],
        }}}
        merged = NAMESPACE['merge_daily_entries'](old, incoming)
        self.assertEqual([task['id'] for task in merged['dailyEntries']['2026-12-10']['tasks']], ['a'])

if __name__ == '__main__':
    unittest.main()
