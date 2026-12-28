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
