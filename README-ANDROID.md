# Android TWA notes

The Android wrapper is a Trusted Web Activity (TWA) that opens the deployed Habit Tracker website at `https://studytracker001.vercel.app`. Website changes deployed to Vercel appear in the app the next time it loads. Changes to the Android wrapper, package ID, icon or native configuration require a new APK.

## Digital Asset Links

The website must serve the signing certificate association at:

`https://studytracker001.vercel.app/.well-known/assetlinks.json`

The repository keeps the source file at `static/assetlinks.json` and mirrors it to `public/.well-known/assetlinks.json` for Vercel static hosting. When changing the signing key, update both copies with the package ID already used by the installed app and the SHA-256 fingerprint of the release certificate. Do not change the package ID for an ordinary app update.

## APK workflow

The GitHub Actions workflow builds a signed APK after the Android signing secrets are configured. Keep the existing app URL and application ID in the workflow unless you are deliberately publishing a separate app. The workflow must publish the APK under `static/downloads/`; also sync the result into `public/static/downloads/` before Vercel deployment so the website download link is updated.
