# SmartLab Android Appium Framework

Runs **510 structured Appium test cases** across 20 Android categories against `com.sahana.smartlab` (`mobile/`).

## Run Locally

```powershell
# Build APK
cd mobile && .\gradlew.bat assembleDebug && cd ..

# Start Appium server (in another terminal)
appium

# Execute Appium suite
$env:RUN_LIVE_APPIUM="true"
$env:APPIUM_SERVER_URL="http://127.0.0.1:4723"
python qa/appium/run_appium_runner.py
```

Runs automatically on Android emulator in [`.github/workflows/android-e2e.yml`](../../.github/workflows/android-e2e.yml).

Appium can create a session while the Android launcher is still foregrounded. The runner detects that state and activates `com.sahana.smartlab` before waiting for its WebView. If startup still fails, verify the APK is installed and inspect Android crash logs (`adb logcat -s AndroidRuntime:E`).

Live Notifications cases exercise the WebView's in-app toast module (live-region attributes, success/error/warning rendering, concurrent toasts, and dismissal). They fail rather than skip if the WebView or toast behavior is unavailable; a successful live run requires all 510 cases to pass.
