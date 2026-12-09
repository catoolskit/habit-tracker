# Deploy Habit Tracker on Vercel + Supabase

This release is prepared for the existing Vercel website `https://studytracker001.vercel.app` and the existing Supabase PostgreSQL project. It does not create a new database, migrate providers, or reset user data.

## Before deploying

1. Export a JSON backup from Habit Tracker if you can.
2. In Supabase, take a database backup if your plan/settings provide it.
3. In Vercel → Project → Settings → Environment Variables, keep the existing `DATABASE_URL` exactly as configured. Do not paste it into GitHub, source files, or screenshots.
4. Keep the existing `ADMIN_KEY` and any other working environment variables.
5. Confirm the Vercel project is connected to the intended GitHub repository and that its Root Directory is the repository root containing `app.py`.

## Vercel project settings

- Framework preset: Other (or allow Vercel to detect Flask).
- Root Directory: `./` (project root).
- Build Command: leave blank / default.
- Output Directory: leave blank / default.
- Install Command: leave blank / default.
- Python version: pinned to 3.12 by `.python-version`.

Vercel detects the Flask WSGI `app` exported from root-level `app.py`. Do not add a legacy `builds` configuration. Static files are mirrored under `public/` because Vercel serves `public/**` through its CDN; `static/` is retained for local Flask development and the existing Android build workflow.

## Environment variables

Required:

- `DATABASE_URL` — the existing Supabase PostgreSQL connection string. Use the connection method and pooler/direct endpoint recommended in your Supabase dashboard for your deployment environment. Keep SSL enabled.
- `ADMIN_KEY` — separate administrator password used inside the app.

Optional for closed-app Web Push:

- `VAPID_PUBLIC_KEY`
- `VAPID_PRIVATE_KEY`
- `VAPID_CLAIMS_EMAIL`
- `NOTIFICATION_CRON_SECRET` (or Vercel's `CRON_SECRET`)

Never commit secrets to the repository. If your Supabase connection string contains a password, treat it as a credential and rotate it if exposed.

## Deploy

1. Upload/commit the complete project contents to the same GitHub repository connected to the existing Vercel project. Keep the root-level `app.py`, `requirements.txt`, `templates/`, `static/`, and new `public/` directory.
2. Push to the production branch used by Vercel.
3. Wait for the production deployment to finish successfully.
4. Open `https://studytracker001.vercel.app` and sign in with an existing account.
5. Verify Dashboard, Today, Insights, Study Time, Planner, Friends, Tests and My Profile. Long-term Goals should appear on Dashboard; the single Study Time clock should offer Stopwatch, Pomodoro (25/5), Deep Work (50/10) and Custom modes; reports should appear inside Insights; Notifications should open from the top-bar control. Confirm old habits and study sessions are still present.
6. Check `https://studytracker001.vercel.app/static/premium.css`, `https://studytracker001.vercel.app/static/premium.js`, `https://studytracker001.vercel.app/sw.js`, and `https://studytracker001.vercel.app/.well-known/assetlinks.json` load successfully.

## Database safety

The app continues using the existing `users`, `user_data`, `sessions`, and `admin_sessions` PostgreSQL tables. Startup uses idempotent `CREATE TABLE IF NOT EXISTS` / `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` statements and adds the optional `push_subscriptions` and `notification_deliveries` tables. It does not drop or truncate existing account or habit data. Do not delete or replace your Supabase project.

The app's user records remain in the existing `user_data.data` JSONB column. The daily-task migration is client-side, versioned and idempotent; legacy fields are retained. Back up before deploying.

## Notifications and scheduling

Daily check-in reminders are intentionally disabled and their controls have been removed from Today and Notifications. Existing reminder preference values, notification history, push subscriptions, and database tables are retained; the app simply no longer reads or dispatches daily reminders. The protected `/api/notifications/dispatch` endpoint remains as a compatibility endpoint and returns `disabled: true` after authenticating the scheduler request. Do not configure Vercel Cron or an external scheduler for daily reminders.

The notification permission and push-subscription flow is retained for future event-based app notifications. VAPID environment variables are not needed for the current daily-reminder-disabled release. If event-based closed-app push is implemented later, configure `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_CLAIMS_EMAIL`, and a scheduler secret at that time; never commit secrets to GitHub.

## Android app

The existing APK and Android wrapper are retained unchanged. The TWA continues to open the same Vercel website URL. The package ID is intentionally preserved so existing installations are not broken. The Android workflow continues copying built APKs into `static/downloads/`; the matching file is also copied into `public/static/downloads/` for Vercel CDN delivery when you publish a new APK. If you run the APK workflow, ensure it commits both copies (or run the sync step below before pushing).

## Local development

```bash
pip install -r requirements.txt
# Set DATABASE_URL and ADMIN_KEY in your local environment, then:
python app.py
```

The local Flask server serves `/static/**` from `static/` and `/sw.js` from the same source. Vercel serves the mirrored assets from `public/`.
