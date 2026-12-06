# Render deployment notes

This project is a Flask application. Keep your existing Render web service and PostgreSQL database; this release does not require a new database or a SQL migration.

## Before replacing the deployed files

1. Export a JSON backup from the current app if available.
2. Take a PostgreSQL backup/snapshot from your database provider.
3. Keep your existing Render environment variables and service settings.

## Deploy

1. Update the files in the same GitHub repository connected to Render.
2. Confirm the repository still contains `app.py`, `templates/`, `static/`, and `requirements.txt` at the project root.
3. Commit and push. Render should deploy using the existing service configuration.
4. Open the website, sign in, and check Today, Insights, Friends, Tests and My Profile. Open My Profile → Administrator sign-in and verify the separate admin password before using user management.

## Environment variables

- `DATABASE_URL` — PostgreSQL connection string (required).
- `ADMIN_KEY` — required separate administrator password for My Profile → Administrator sign-in. Keep it private.
- `ADMIN_USERS` — legacy variable; it no longer grants admin access and can remain set without effect.
- `PORT` — supplied by Render; local development defaults to 5000.

The app stores user data in the existing `user_data.data` JSONB column. The daily-task migration runs in the browser on the user's first sign-in after the update and preserves legacy JSON fields. Back up the database before rollout. Do not manually delete legacy fields.

For the Android APK workflow, follow `android/README-ANDROID.md` after the website is deployed and the signing key is configured.

## Automatic missed-day rollover

On a user's next successful login, missing dates between their earliest saved daily entry and the current date are filled from the most recent prior task list. Done/missed counters reset to zero and the date is marked `autoMissed`; these days count as 0% in reports and break streaks. Existing entries are not overwritten. The browser persists the additions through the existing `/api/data` route.
