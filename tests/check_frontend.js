const fs = require('fs');
const vm = require('vm');
const html = fs.readFileSync(require('path').join(__dirname, '..', 'templates', 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map(m => m[1]).filter(s => s.trim());
const premium = fs.readFileSync(require('path').join(__dirname, '..', 'static', 'premium.js'), 'utf8');
new vm.Script(premium, { filename: 'premium.js' });
if (!scripts.length) throw new Error('No inline application script found');
for (const script of scripts) new vm.Script(script, { filename: 'index-inline.js' });

const ids = new Set([...html.matchAll(/\bid=["']([^"']+)["']/g)].map(m => m[1]));
const allIds = [...html.matchAll(/\bid=["']([^"']+)["']/g)].map(m => m[1]);
if (new Set(allIds).size !== allIds.length) throw new Error('Duplicate HTML IDs detected');
for (const removed of ['Task Manager','Focus Centre']) if (html.includes('>'+removed+'</button>')) throw new Error(`Removed navigation item still present: ${removed}`);
if (!html.includes('id="view-dashboard"') || !html.includes('id="habitHeatmap"') || !html.includes('id="studyHeatmap"')) throw new Error('Dashboard or activity heatmap is missing');
if (/id="(?:reminderTime|reminderEnabled|premiumReminderEnabled|premiumReminderTime|premiumSaveReminder)"/.test(html) || /function (?:saveReminder|checkReminder)\(/.test(html)) throw new Error('Daily reminder UI or scheduling logic should be disabled');
for (const id of ['loginScreen','appShell','taskList','weekGrid','insightWeekGrid','legacyStreakList','friendsList','testList','testSubjectMix','testTrendChart','testSubjectAverages','adminList','countdownDisplay','profileExportBtn','profileChangePinBtn','adminSignInBtn','insightMonthPicker','studyClockStartBtn','studyPomodoroMode','studyDeepMode','studyClockPauseBtn','studyClockResumeBtn','studyClockFinishBtn','studyClockResetBtn','themeToggleBtn','view-dashboard','view-today','view-planner','view-notifications','habitHeatmap','studyHeatmap','dashGoalsList','premiumCalendarList','premiumReportSummary','premiumNotificationList']) {
  if (!ids.has(id)) throw new Error(`Missing required UI element: ${id}`);
}

// Execute the real model functions from the shipped frontend source, with network/UI save stubbed.
const start = html.indexOf('function normalizeData');
const end = html.indexOf('function openModal', start);
if (start < 0 || end < 0) throw new Error('Could not locate daily model functions');
const localDateString = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const addDays = (s,n) => { const d=new Date(Number(s.slice(0,4)),Number(s.slice(5,7))-1,Number(s.slice(8,10))); d.setDate(d.getDate()+n); return localDateString(d); };
const context = { console, Date, Math, Number, Object, Array, String, JSON, parseInt, setTimeout, clearTimeout, localDateString, addDays };
vm.createContext(context);
vm.runInContext(html.slice(start, end), context);
context.saveData = () => {};
context.renderToday = () => {};
context.toast = () => {};
context.confirm = () => true;
context.selectedDate = '2026-12-03';

const legacy = {
  habits: [{ name: 'Study', notes: 'Old note' }, { name: 'Walk', notes: '' }],
  months: { '2026-12': { '01': { '0': 'done', '1': 'missed' }, '02': { '0': 'missed', '1': 'missed' } } },
  monthHabits: {}, dailyTargets: {}, dailyEntries: {}
};
const migrated = context.normalizeData(legacy);
if (!migrated._dailyMigrationPending || migrated._dailyMigrationVersion !== 1) throw new Error('Migration marker was not set for persistence');
if (!migrated.dailyEntries['2026-12-01']) throw new Error('Completed legacy day was not migrated');
if (migrated.dailyEntries['2026-12-02']) throw new Error('Missed-only legacy day should remain neutral');
const imported = migrated.dailyEntries['2026-12-01'].tasks;
if (imported[0].done !== 1 || imported[0].missed !== 0 || imported[0].detail !== 'Old note') throw new Error('Legacy task conversion lost completion or note');
const snapshot = JSON.stringify(migrated.dailyEntries['2026-12-01']);
context.migrateLegacyData(migrated);
if (JSON.stringify(migrated.dailyEntries['2026-12-01']) !== snapshot) throw new Error('Legacy migration is not idempotent');

context.data = { dailyEntries: {} };
const first = context.ensureDailyEntry('2026-12-03');
if (first.tasks.length !== 0) throw new Error('First daily entry must start empty');
context.data.dailyEntries['2026-12-03'] = { tasks: [{ id: 'a', name: 'Study', target: 2, done: 1, missed: 1, detail: 'AFM' }] };
const next = context.ensureDailyEntry('2026-12-04');
if (next.tasks.length !== 1 || next.tasks[0].done !== 0 || next.tasks[0].missed !== 0 || next.tasks[0].detail !== 'AFM' || next.tasks[0].id !== 'a') throw new Error('Copy-forward did not reset counts/preserve task details and stable task identity');
if (context.data.dailyEntries[context.selectedDate].tasks[0].done !== 1) throw new Error('Copy-forward mutated the prior day');

// Existing next-day entries must be reconciled when a habit was added/updated on another device.
context.data = { dailyEntries: {
  '2026-12-03': { tasks: [
    { id: 'a', name: 'Study', target: 1, done: 1, missed: 0, detail: 'Old note' },
    { id: 'b', name: 'Phone timing', target: 1, done: 1, missed: 0, detail: '' }
  ] },
  '2026-12-04': { tasks: [{ id: 'a', name: 'Study', target: 1, done: 0, missed: 0, detail: '' }] }
} };
const reconciled = context.ensureDailyEntry('2026-12-04');
if (reconciled.tasks.length !== 2 || reconciled.tasks[1].name !== 'Phone timing' || reconciled.tasks[1].done !== 0) throw new Error('A missing habit was not carried into an already-existing next-day entry');
context.data.dailyEntries['2026-12-04'].excludedTaskIds = ['b'];
context.data.dailyEntries['2026-12-04'].tasks = context.data.dailyEntries['2026-12-04'].tasks.filter(t => t.id !== 'b');
context.ensureDailyEntry('2026-12-04');
if (context.data.dailyEntries['2026-12-04'].tasks.some(t => t.id === 'b')) throw new Error('An intentionally removed habit was incorrectly restored');

context.data = { dailyEntries: { '2026-12-03': { tasks: [{ id: 'x', name: 'Read', target: 2, done: 1, missed: 0, detail: '' }] } } };
context.backfillDailyEntries('2026-12-06');
for (const day of ['2026-12-04','2026-12-05']) {
  const entry = context.data.dailyEntries[day];
  if (!entry || entry.autoMissed !== true || entry.tasks[0].done !== 0 || entry.tasks[0].missed !== 0) throw new Error('Automatic missed-day rollover did not create a zeroed inherited entry');
  if (context.entryStats(entry).pct !== 0 || !context.entryStats(entry).logged) throw new Error('Automatic missed day must count as a logged 0% day');
}
if (context.taskDayState('2026-12-04','x') !== 'missed') throw new Error('Automatic missed day must contribute to negative streaks');

context.data.dailyEntries['2026-12-02'] = { tasks: [{ id: 'a', name: 'Study', target: 1, done: 1, missed: 0 }] };
context.data.dailyEntries[context.selectedDate].tasks[0] = { id: 'a', name: 'Study', target: 1, done: 1, missed: 0 };
const streak = context.taskStreakInfo('a', '2026-12-03');
if (!streak || streak.type !== 'done' || streak.count !== 2) throw new Error('Per-task completed streak was not calculated across copied days');
context.data.dailyEntries['2026-12-02'].tasks[0].id = 'previous-day-copy';
context.data.dailyEntries['2026-12-03'].tasks[0].id = 'current-day-copy';
const regeneratedIdStreak = context.taskStreakInfo('current-day-copy', '2026-12-03', 'Study');
if (!regeneratedIdStreak || regeneratedIdStreak.type !== 'done' || regeneratedIdStreak.count !== 2) throw new Error('Completed streak did not match the same habit when daily task IDs changed');
context.data.dailyEntries['2026-12-02'].tasks.push({ id: 'b', name: 'Review', target: 1, done: 0, missed: 1 });
context.data.dailyEntries['2026-12-03'].tasks.push({ id: 'b', name: 'Review', target: 1, done: 0, missed: 1 });
const cold = context.taskStreakInfo('b', '2026-12-03');
if (!cold || cold.type !== 'missed' || cold.count !== 2) throw new Error('Per-task negative streak was not preserved');
if (context.blankTask('Overflow', 120).target !== 99) throw new Error('New task target was not capped at 99');
const bounded = context.taskStats({ target: 2, done: 9, missed: 9 });
if (bounded.done !== 2 || bounded.missed !== 0 || bounded.pct !== 100) throw new Error('Task counters are not bounded');
const score = context.entryStats({ tasks: [{ target: 2, done: 1, missed: 1 }, { target: 1, done: 0, missed: 0 }] });
if (score.pct !== 33 || score.logged !== true) throw new Error('Daily score calculation is incorrect');
context.selectedDate = localDateString(new Date());
context.data.dailyEntries[context.selectedDate] = { tasks: [{ id: 'counter', name: 'Read', target: 2, done: 0, missed: 0 }] };
const action = name => context.taskClick({ target: { closest: () => ({ dataset: { action: name, index: '0' } }) } });
action('done'); if (context.data.dailyEntries[context.selectedDate].tasks[0].done !== 1) throw new Error('Done counter did not increment');
action('undo-done'); if (context.data.dailyEntries[context.selectedDate].tasks[0].done !== 0) throw new Error('Done counter could not be reversed');
action('missed'); if (context.data.dailyEntries[context.selectedDate].tasks[0].missed !== 1) throw new Error('Missed counter did not increment');
action('undo-missed'); if (context.data.dailyEntries[context.selectedDate].tasks[0].missed !== 0) throw new Error('Missed counter could not be reversed');
action('done'); action('missed'); action('missed');
if (context.data.dailyEntries[context.selectedDate].tasks[0].done !== 1 || context.data.dailyEntries[context.selectedDate].tasks[0].missed !== 1) throw new Error('Counters exceeded the daily target');
console.log('Frontend syntax and daily-model checks passed.');
