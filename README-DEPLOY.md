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
4. Open the website, sign in, and check Today, Insights, Friends, Tests and (if authorized) Admin.

## Environment variables

- `DATABASE_URL` — PostgreSQL connection string (required).
- `ADMIN_USERS` — optional comma-separated list of admin account names.
- `ADMIN_KEY` — optional admin key fallback. Keep it private.
- `PORT` — supplied by Render; local development defaults to 5000.

The app stores user data in the existing `user_data.data` JSONB column. The daily-task migration runs in the browser on the user's first sign-in after the update and preserves legacy JSON fields. Back up the database before rollout. Do not manually delete legacy fields.

For the Android APK workflow, follow `android/README-ANDROID.md` after the website is deployed and the signing key is configured.

## Admin console configuration

Set two private environment variables in Render:

- `ADMIN_KEY`: a strong, unique admin password (do not reuse your user PIN).
- `ADMIN_TOKEN_SECRET`: a separate long random secret used to sign short-lived admin sessions.

Open `https://YOUR-SITE/admin` or use the Administrator access link on the login screen. The admin console supports listing accounts, resetting a user's 4–8 digit PIN, and permanently deleting an account and its saved data. PIN resets revoke all of that user's active sessions. Admin controls are not shown inside the habit-tracking app. The admin URL is a separate website route; do not treat hiding its link as a substitute for keeping the admin password and secrets private.
