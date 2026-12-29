# JalGo Partner Android APK Build & Release Guide

- **Application Name:** JalGo Partner
- **Slug:** `jalgo-partner`
- **Android Package Name:** `com.jalgo.partner`
- **Version:** `1.0.0` (versionCode `1`)
- **Target Artifact:** `release/jalgo-partner.apk` (preview APK) / `.aab` (production Play Store bundle)

## Cloud Build via Expo EAS (Recommended)

```bash
cd mobile/driver-app
npm install
npx expo-doctor
npx expo install --check
npx eas-cli login
npx eas-cli build:configure
npx eas-cli build --platform android --profile preview
```

For Google Play Store `.aab`:
```bash
npx eas-cli build --platform android --profile production
```

After the build finishes, download the real APK artifact URL printed by EAS to `release/jalgo-partner.apk`.

## Local Build via Android SDK + Gradle (Alternative)

```powershell
cd mobile\driver-app
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
npx expo prebuild --platform android --clean
cd android
.\gradlew.bat assembleRelease
```

Copy `android/app/build/outputs/apk/release/app-release.apk` to `release/jalgo-partner.apk`.

## Connecting the APK to Your Backend

- Android Emulator hitting host PC: `http://10.0.2.2:8000/api/v1` (default)
- Physical phone on same Wi-Fi: tap **Configure Backend API URL** on the login screen and enter `http://<YOUR_PC_LAN_IP>:8000/api/v1`
- Production: set `EXPO_PUBLIC_API_BASE_URL=https://api.jalgo.in/api/v1` before building.

## Enabling Real Firebase Cloud Messaging (FCM)

1. Create a Firebase project and register Android app `com.jalgo.partner`.
2. Download `google-services.json` into `mobile/driver-app/google-services.json`.
3. Add `"googleServicesFile": "./google-services.json"` under `expo.android` in `app.json`.
4. Add `FIREBASE_CREDENTIALS_PATH` to backend `.env`.
