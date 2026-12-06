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
