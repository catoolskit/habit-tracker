## Premium productivity upgrade

- Added a premium visual layer with persistent dark/light themes and refreshed navigation.
- Added a compact mobile bottom navigation with a More menu and retained the desktop sidebar.
- Added an independent Task Manager with priorities, due dates, completion, editing and recurring task generation.
- Added a monthly calendar and date-based agenda for events and due tasks.
- Added a separate Focus Centre with custom, Pomodoro and deep-work intervals; optionally links completed focus intervals to existing Study Time subjects and sessions.
- Added combined productivity reports and study-session CSV export.
- Added account-scoped in-app notification history, browser/Android service-worker notification support, and optional VAPID Web Push delivery through a secured scheduled endpoint.
- Added merge-based JSON backup import that preserves existing records, alongside the existing full JSON export.
- Kept Flask + PostgreSQL, existing authentication, user JSONB records, current Study Time clock markup and all five timer control IDs. The existing APK binary and Android wrapper are retained unchanged.
- Added idempotent push-subscription and notification-delivery tables; no existing user or data table is dropped or reset.

# Changelog

## Daily revamp release

- Replaced the month-wide habit grid with independent date-keyed daily task entries.
- Added daily targets and reversible completed/missed counters with bounded values.
- Added copy-forward of the latest earlier daily task list, resetting the new day's counters; first-ever daily entries start empty.
- Removed automatic missed-day filling from the new model; unlogged dates remain neutral.
- Added weekly consistency, monthly progress graph and previous-month comparison.
- Retained the existing authentication/session, friends, tests, admin, export, reminder, countdown, goals, PWA and PostgreSQL JSONB structure.
- Added cautious legacy import, stable task identity across copied days, per-task positive/negative streaks, and a read-only archive of the previous monthly per-habit streaks.
- Updated PWA metadata and service-worker cache strategy.
- Added Android TWA Gradle project and GitHub Actions workflow for signed APK builds.

## Migration caveats

Legacy dates with only old `missed` values are intentionally not imported because the old application auto-filled unmarked dates as missed. Imported legacy targets default to one and legacy missed counts reset to zero. The old JSON fields remain in the saved data for recovery and audit.


## 1.1.0 — Daily reliability, profile and Android release workflow

- Added date-based automatic uncompleted entries for days missed between logins. These entries inherit the previous day's task definitions, reset counts, count as 0% in reports and break completed/negative task streaks appropriately.
- Made past dates read-only to protect historical records.
- Made the completed-count control visibly undoable and accessible.
- Moved the Insights month selector into a prominent toolbar.
- Replaced the ordinary Admin navigation item with My Profile. Administrator access now requires a separate password and an expiring server-side admin session.
- Restored administrator user listing, PIN reset (with session revocation), and account deletion behind the admin session.
- Added Android APK download links to the login screen and My Profile.
- Added a GitHub Actions workflow to build a signed Android APK and publish it as the latest GitHub Release.
- Improved notification permission prompting for the existing in-app reminder. Background push delivery still requires a push service and server-side scheduling configuration; the current reminder is not guaranteed when the app is closed.


## 1.1.1 — Android workflow reliability

- Corrected the GitHub Actions Gradle working directory to `android/`.
- Added explicit Android SDK setup and live Digital Asset Links validation against the release signing certificate.
- Added `.gitignore` rules for local secrets and generated build files.

## Premium completion pass — 2026-12-09

- Added separate 12-month GitHub-style habit-activity and study-time heatmaps, with daily intensity, keyboard-focusable cells, hover/tap titles, active-day counts and study-time totals.
- Added System / Light / Dark appearance selection and a persistent user-selected accent colour.
- Added per-subject colour selection and colour markers in the Study Time subject table.
- Added optional notes to manual study entries and editable study-session notes in Study History.
- Added completed break-session records for Pomodoro / Deep Work break intervals and included break totals in combined reports and PDF exports.
- Preserved the existing Study Time clock markup, controls, IDs and timer implementation.
- Mirrored all updated static assets into Vercel's `public/` tree and updated the service-worker cache version.

- Added a separate Habit Library for reusable categorized/icon habits, daily/weekday/weekend/custom-day schedules, automatic Today insertion, archive/restore, and per-day skip/rest states. Existing daily entries and historical completion counters remain intact.
