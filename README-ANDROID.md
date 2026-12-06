# Build the Habit Tracker Android APK

This repository contains a Trusted Web Activity (TWA) wrapper and the GitHub Actions workflow at `.github/workflows/build.yml`. The workflow builds a **signed release APK** and publishes it as the latest GitHub Release. The website's “Download Android app” links point to that latest release.

A TWA displays the deployed website in an app-like Android window. It still uses the installed browser engine; it is not a separate native application. Web changes deployed to Render appear in the app when it next loads. Changes to the Android wrapper, package ID, icon or native configuration require a new APK.

## 1. Create a release signing key (once)

Install a Java JDK that includes `keytool`, then run this in PowerShell from a safe folder (not inside the Git repository):

```powershell
keytool -genkeypair -v -keystore habit-tracker-release.jks -alias habittracker -keyalg RSA -keysize 2048 -validity 10000
```

Keep the `.jks` file and passwords in a secure backup. **Never commit or upload the private keystore to GitHub or this project ZIP.** Every update must use the same key or Android will not install it as an update over the previous app.

Get the SHA-256 certificate fingerprint:

```powershell
keytool -list -v -keystore habit-tracker-release.jks -alias habittracker
```

Copy the SHA256 fingerprint. Update `static/assetlinks.json` so it contains this fingerprint and the package ID `com.onrender.habit_tracker_9hcr.twa`. Deploy that file to Render and verify `https://habit-tracker-9hcr.onrender.com/.well-known/assetlinks.json` returns the updated JSON. The fingerprint already in the source ZIP belongs to an earlier key; it cannot be assumed to match a newly generated key.

## 2. Add GitHub Actions secrets

Convert the keystore to Base64 in PowerShell (run from the folder containing the JKS file):

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes('habit-tracker-release.jks')) | Set-Clipboard
```

In GitHub, open **Settings → Secrets and variables → Actions → New repository secret** and create:

| Secret | Value |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | Base64 text copied from PowerShell |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore password |
| `ANDROID_KEY_ALIAS` | `habittracker` (or your chosen alias) |
| `ANDROID_KEY_PASSWORD` | Key password |

Never put these values in source files, commits, screenshots or chat messages.

## 3. Run the APK build

1. Push the complete project, including `.github/workflows/build.yml`, to the repository's `main` branch.
2. Open **GitHub → Actions → Build Habit Tracker Android APK → Run workflow**.
3. Keep the live website URL and existing package ID unless you intentionally changed them.
4. Choose the app version name and run the workflow.
5. Wait for the job to finish. The run produces an artifact named `habit-tracker-android-apk` and publishes a GitHub Release containing `habit-tracker.apk`.
6. The website download link is `https://github.com/catoolskit/habit-tracker/releases/latest/download/habit-tracker.apk`. It will work after the first successful signed release.

Each workflow run increases Android's version code, allowing a later build to update an earlier installation, provided the same application ID and signing key are retained.

## 4. Important TWA verification note

The APK can still build if Digital Asset Links is not configured correctly, but Android may show browser UI instead of a verified full-screen TWA. The certificate fingerprint in the live `assetlinks.json` must match the signing certificate used by the workflow. Do not change the package ID or signing key for routine updates.
