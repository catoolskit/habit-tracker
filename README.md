# Habit Tracker — Daily Revamp

A Flask + Supabase PostgreSQL habit tracker with a date-keyed daily task model, responsive web/PWA interface, and optional Android Trusted Web Activity (TWA) wrapper.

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
3. Keep the existing Vercel environment variables, especially `DATABASE_URL` and `ADMIN_KEY`. `ADMIN_KEY` is the separate administrator password. `ADMIN_USERS` is no longer used to grant administrator access and may be left in place harmlessly. The app adds an `admin_sessions` table idempotently; existing user and habit tables/data are not recreated or wiped.
4. Deploy the updated repository on Vercel. The existing `requirements.txt` is retained.
5. Sign in. The browser migrates legacy monthly records locally into `dailyEntries`, backfills missing dates after the first daily entry as automatic 0% days, and saves the JSON document to the same `user_data.data` JSONB field.

### Legacy-data migration notes

- The original `months`, `monthHabits`, `dailyTargets`, and other legacy fields are retained in the saved JSON; migration does not delete them.
- Only old dates with at least one explicit `done` state are imported. Old `missed` values are not trusted because the former app auto-filled unmarked days as missed; imported missed counters therefore start at zero.
- Imported targets default to 1. Habit notes are copied into the new task detail field where available.
- The migration is versioned and idempotent: existing daily entries are not overwritten, and the migration marker prevents repeated conversion.
- Before a user's first sign-in after deployment, export/backup their data if possible. No live database migration or restore was run as part of producing this ZIP.

## Streamlined premium interface

The current release uses a focused navigation: Dashboard, Today, Insights, Study Time, Planner, Friends, Tests and My Profile. Long-term Goals are shown on the Dashboard rather than as a separate navigation destination.

- Dashboard: daily habit progress, study time, test count, upcoming calendar events and long-term goal progress.
- Today: create, edit and track daily habits directly; there is no separate Habit Library screen.
- Insights: habit/study activity heatmaps begin at the first recorded activity, plus existing consistency analytics and month-scoped reports. Dates before the first saved activity are not rendered as historical activity.
- Study Time: the existing stopwatch remains intact; Pomodoro, Deep Work and custom focus intervals are integrated into the same section and write to Study Time history.
- Planner: calendar events, daily habit summary and study sessions. The separate Task Manager interface is removed.
- Notifications are available from the top-bar notification control and My Profile settings.

The former Task Manager and Focus Centre screens are removed from navigation. Their old JSON data is retained in the user's existing data document; it is not automatically deleted. The separate Reports screen is folded into Insights. The original Study Time clock controls and IDs are preserved.

### Background push notifications (optional deployment setup)

The app includes a Web Push subscription endpoint and service-worker push handlers. To enable delivery while the website/TWA is not open, configure these Vercel environment variables:

- `VAPID_PUBLIC_KEY` — VAPID public key (also served to signed-in clients).
- `VAPID_PRIVATE_KEY` — VAPID private key; keep secret.
- `VAPID_CLAIMS_EMAIL` — contact address, e.g. `mailto:admin@your-domain.com`.
- `NOTIFICATION_CRON_SECRET` — long random secret for the dispatcher endpoint.

For minute-level closed-app reminders, use Vercel Cron on a plan that supports per-minute schedules, or an external scheduler. Vercel Hobby Cron is limited to one run per day, so it cannot deliver reminders at each user's configured minute. The dispatcher accepts a Vercel Cron `GET` with `Authorization: Bearer <CRON_SECRET>` or an external `POST` with `X-Cron-Secret: <NOTIFICATION_CRON_SECRET>`. Without VAPID keys and a sufficiently frequent scheduler, in-app and foreground browser notifications still work, but closed-app push delivery is not active. Android TWA push support depends on the installed browser/Android version and user permission.

The database creates `push_subscriptions` and `notification_deliveries` tables idempotently. These tables do not replace or delete existing account/data tables.

## Android APK

The existing Android wrapper and APK are retained unchanged in this website-focused upgrade. The `android/` directory and `.github/workflows/build.yml` continue to provide a GitHub Actions build for a signed Android TWA APK when a wrapper update is needed. The workflow installs Gradle 8.9 directly (this repository does not include a Gradle Wrapper) and runs the Android build from `android/`. After the first successful signed workflow run from `main`, the login screen and My Profile download links serve the APK from the public Vercel website once Vercel deploys the generated APK commit. The workflow copies the APK into both `static/downloads/` and `public/static/downloads/`, then pushes both copies to `main`, triggering a Vercel deploy. A private GitHub Release is also retained for repository owners. It does not use a third-party APK-builder website.

A TWA can launch without browser address controls once Digital Asset Links are verified, but it still renders the website using the installed Android browser engine. It is not a fully native/offline Android rewrite. Website changes deployed to Vercel appear in the installed TWA when it next loads the site; changes to the Android wrapper itself require a new APK.

Follow [android/README-ANDROID.md](android/README-ANDROID.md) to create a signing keystore, update `static/assetlinks.json`, add GitHub Actions secrets and run the workflow. The private signing key was not included in the source ZIP, so a signed APK cannot be produced until that setup is completed. Do not lose the keystore; future app updates must use the same key.

## Deployment

See [README-DEPLOY.md](README-DEPLOY.md) for the Vercel + Supabase deployment procedure.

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
node tests/check_premium.js
node tests/check_study_clock.js
node tests/check_vercel.js
node --check static/sw.js
python -m py_compile app.py
```

Live Vercel, Supabase PostgreSQL, Android SDK, GitHub Actions and signing-key checks require your deployment credentials and are not run by local ZIP generation. Background push delivery requires the optional VAPID keys and scheduled dispatcher described above; without them, reminders are limited to the active app/browser context.
