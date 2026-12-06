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
