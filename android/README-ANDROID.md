# Android APK build — GitHub Actions TWA

The project includes an Android **Trusted Web Activity (TWA)** wrapper and `.github/workflows/build.yml`. GitHub Actions installs Java 17, Android SDK platform/build tools 35, and Gradle 8.9, then builds the APK from the `android/` directory. A Gradle Wrapper is not required for this workflow; no third-party APK builder is involved.

A verified TWA opens the deployed website without the browser address bar. It still renders the web app using the installed Android browser engine. It is not a fully native/offline Android implementation. Website updates deployed to Render appear in the installed TWA the next time it loads the site. Changes to the Android wrapper, package ID, permissions or native assets require a new APK.

## 1. Create a release signing key once

On a computer with Java `keytool` installed, run:

```bash
keytool -genkeypair -v -keystore habit-tracker-release.jks -alias habittracker -keyalg RSA -keysize 2048 -validity 10000
```

Keep this `.jks` file and its passwords in a secure backup. **Do not commit it to GitHub or upload it to this project ZIP.** Future APK updates must be signed with this same key.

Get its SHA-256 fingerprint:

```bash
keytool -list -v -keystore habit-tracker-release.jks -alias habittracker
```

Copy the `SHA256:` value exactly.

## 2. Update Digital Asset Links

Edit `static/assetlinks.json` and ensure:

- `package_name` is `com.onrender.habit_tracker_9hcr.twa` (or the same package ID you enter when running the workflow).
- `sha256_cert_fingerprints` contains the SHA-256 fingerprint from your new keystore.

Deploy this change to Render. Confirm this URL returns the JSON publicly:

`https://habit-tracker-9hcr.onrender.com/.well-known/assetlinks.json`

The original ZIP contains a fingerprint, but it did not contain the matching private keystore. Unless you already own that original private key, you must replace the fingerprint with the one from the new key.

## 3. Add GitHub Actions secrets

Convert the keystore to Base64.

Linux/macOS:

```bash
base64 -w 0 habit-tracker-release.jks
```

Windows PowerShell:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes('habit-tracker-release.jks'))
```

In the GitHub repository, open **Settings → Secrets and variables → Actions → New repository secret** and add:

| Secret | Value |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | Full Base64 output of the `.jks` file |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore password |
| `ANDROID_KEY_ALIAS` | `habittracker` (or your chosen alias) |
| `ANDROID_KEY_PASSWORD` | Key password |

Do not put these values in source files, commits, or chat messages.

## 4. Build and download the APK

1. Push this complete project to the GitHub repository connected to Render.
2. In GitHub, open **Actions → Build Habit Tracker Android APK → Run workflow**.
3. Keep the default URL `https://habit-tracker-9hcr.onrender.com` if that is still your live website.
4. Keep the default package ID unless you intentionally changed it in `assetlinks.json`.
5. Wait for the workflow to finish. It checks the deployed Digital Asset Links association before building.
6. Open the successful run and download the `habit-tracker-android-apk` artifact. It contains `habit-tracker.apk` and a SHA-256 checksum. When the workflow is manually run from `main`, it also commits the APK to `static/downloads/` so Render can serve it publicly after deployment.

The workflow runs Gradle from `android/` (the project directory containing `settings.gradle`) and assigns a higher version code on each run so a later APK can update an earlier installation. Before building, it verifies that the live `/.well-known/assetlinks.json` includes the selected package ID and the release keystore fingerprint. The APK is not included in this source ZIP because signing depends on your private keystore and GitHub secrets.

## Website-hosted APK note

The GitHub repository is private, so a GitHub Release download URL would not be publicly accessible to ordinary website users. For that reason the workflow copies the signed APK into the app's public `static/downloads/` directory and pushes that one generated binary to `main`. Render serves it as a normal public static file. This adds the APK binary to Git history on each release; keep the repository history and APK versions in mind.


## Before the first build

- Keep the package ID `com.onrender.habit_tracker_9hcr.twa` unchanged if you want future APKs to update the same installed app.
- The workflow deliberately stops if the live Digital Asset Links file does not match both the package ID and the SHA-256 fingerprint of the keystore used to sign the APK. This is required for the TWA to be verified and display without browser controls.
- The website download link will return a not-found response until the first successful workflow run has published the APK and Render has deployed that commit.
- Keep a secure offline backup of the keystore. If it is lost, future APKs signed with a new key cannot update installations signed with the old key.
