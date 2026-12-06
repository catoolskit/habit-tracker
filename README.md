# Habit Tracker — Daily Revamp

A Flask + PostgreSQL habit tracker with a date-keyed daily task model, responsive web/PWA interface, and optional Android Trusted Web Activity (TWA) wrapper.

## What's included

- Independent task lists for each date; editing one date does not change another.
- A new date copies the most recent earlier saved day's task names, targets and notes, with done/missed counters reset. If there is no earlier daily entry, the date starts empty.
- Per-task daily target, done and missed counts, reversible counter controls, and a daily completion score.
- Days skipped between the last saved entry and the next login are backfilled as automatic uncompleted days: prior task definitions/targets/notes carry forward, counters reset, and each missed date counts as 0% in monthly/weekly reporting and streaks. Untouched dates before a user’s first saved entry remain neutral.
- Weekly completion strip and summary, monthly graph and previous-month percentage-point comparison.
- Friends leaderboard (aggregate statistics only), test log, PDF test export, JSON data export, long-term goals, reminders and countdown. My Profile replaces the ordinary Admin navigation item; administrator sign-in requires the separate `ADMIN_KEY` password and a time-limited server-side admin session.
- Per-task 🔥 completed / ❄️ missed streaks continue across copied daily task series; the old monthly per-habit streaks also remain visible in Insights as a read-only archive. Historical ❄️ values may include the previous app’s auto-filled misses, so they are kept separate from new daily metrics.
- Existing Flask authentication, PIN/session handling, PostgreSQL JSONB storage, routes, PWA manifest and icon assets are retained.

## Deploy the website

1. Back up your PostgreSQL database before deploying. Also export a JSON copy from the current app if you can still access it.
2. Replace the files in your existing GitHub repository with this project, preserving any deployment-specific files or secrets that are not part of this ZIP.
3. Keep the existing Render environment variables, especially `DATABASE_URL` and `ADMIN_KEY`. `ADMIN_KEY` is the separate administrator password. `ADMIN_USERS` is no longer used to grant administrator access and may be left in place harmlessly. The app adds an `admin_sessions` table idempotently; existing user and habit tables/data are not recreated or wiped.
4. Deploy the updated repository on Render. The existing `requirements.txt` is retained.
5. Sign in. The browser migrates legacy monthly records locally into `dailyEntries`, backfills missing dates after the first daily entry as automatic 0% days, and saves the JSON document to the same `user_data.data` JSONB field.

### Legacy-data migration notes

- The original `months`, `monthHabits`, `dailyTargets`, and other legacy fields are retained in the saved JSON; migration does not delete them.
- Only old dates with at least one explicit `done` state are imported. Old `missed` values are not trusted because the former app auto-filled unmarked days as missed; imported missed counters therefore start at zero.
- Imported targets default to 1. Habit notes are copied into the new task detail field where available.
- The migration is versioned and idempotent: existing daily entries are not overwritten, and the migration marker prevents repeated conversion.
- Before a user's first sign-in after deployment, export/backup their data if possible. No live database migration or restore was run as part of producing this ZIP.

## Android APK

The `android/` directory and `.github/workflows/build.yml` provide a GitHub Actions build for a signed Android TWA APK. The workflow installs Gradle 8.9 directly (this repository does not include a Gradle Wrapper) and runs the Android build from `android/`. After the first successful signed workflow run from `main`, the login screen and My Profile download links serve the APK from the public Render website once Render deploys the generated APK commit. The workflow copies the APK into `static/downloads/` and pushes it to `main`, triggering a Render deploy. A private GitHub Release is also retained for repository owners. It does not use a third-party APK-builder website.

A TWA can launch without browser address controls once Digital Asset Links are verified, but it still renders the website using the installed Android browser engine. It is not a fully native/offline Android rewrite. Website changes deployed to Render appear in the installed TWA when it next loads the site; changes to the Android wrapper itself require a new APK.

Follow [android/README-ANDROID.md](android/README-ANDROID.md) to create a signing keystore, update `static/assetlinks.json`, add GitHub Actions secrets and run the workflow. The private signing key was not included in the source ZIP, so a signed APK cannot be produced until that setup is completed. Do not lose the keystore; future app updates must use the same key.

## Run locally

```bash
python -m venv .venv
# Activate the environment, then:
pip install -r requirements.txt
export DATABASE_URL='postgresql://...'
python app.py
```

On Windows PowerShell, set the environment variable with `$env:DATABASE_URL='postgresql://...'` before `python app.py`.

## Checks

Run the available static checks with:

```bash
python -m unittest discover -s tests -v
node tests/check_frontend.js
python -m py_compile app.py
```

Live Render, PostgreSQL, Android SDK, GitHub Actions and signing-key checks require your deployment credentials and are not run by local ZIP generation. The existing daily reminder currently displays notifications only while the web app is active; reliable push delivery while fully closed is not included until VAPID push credentials and a server-side scheduled dispatcher are configured.
