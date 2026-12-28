# SmartLab Pro — Android App

Clean Android app (`com.sahana.smartlab`) that loads the exact live SmartLab Pro workspace (`https://sahanan206.github.io/smart-lab/`), so web and mobile stay **100% synced** using the same backend API, Firebase Authentication, and encrypted Realtime Database.

## Features

- Same dark SmartLab Pro UI, interactive SVG growth curves, custom OD controls, and all 4 calculation modules.
- Pull-to-refresh, top loading progress bar, and offline retry screen.
- Native CSV export (`SmartLabNative.saveFile` → saves directly to `Downloads/SmartLab/` on Android 10+ or opens the Share sheet on Android 7–9).
- HTTPS-only (`usesCleartextTraffic="false"`), external links opened in the system browser, and back-button navigation through app history.
- Adaptive DNA launcher icon matching the website branding.

## Build Debug APK

Open `mobile/` in **Android Studio** or run from `mobile/`:

```powershell
.\gradlew.bat assembleDebug
```

Output APK: `mobile/app/build/outputs/apk/debug/app-debug.apk`

> **Sign-in tip on Android:** Sign in using **Email & Password** inside the Android app (Google blocks OAuth pop-ups inside embedded WebViews). On first sign-in, create or unlock your vault passphrase and save the recovery key. The passphrase and recovery key are not stored by SmartLab; encrypted history syncs between web and Android.
