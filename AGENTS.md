# FluxHub (`com.fluxhub.app`) Wave Engineering & Release Policy

1. **One Wave = One Focused Scope:**
   - Implement features and fixes strictly in isolated waves.
   - Never alter or regress previously verified modules outside the active wave's scope.
   - Always inspect target files from disk before editing.

2. **Mandatory Incremental Versioning (Every Wave):**
   - Every wave MUST increment `versionCode` by `+1` and bump `versionName` (`MAJOR.MINOR.PATCH`) cleanly in `app/build.gradle.kts`.
   - `SettingsAboutPane.kt` reads `BuildConfig.VERSION_NAME` and `BuildConfig.VERSION_CODE` directly so the About screen and OTA updater stay synchronized automatically.

3. **Verify Before Tagging & Pushing:**
   - Run `.\gradlew.bat testDebugUnitTest assembleDebug --stacktrace` in `D:\FluxHub\FluxHub\` and confirm `BUILD SUCCESSFUL` with zero test or compilation errors.
   - Deploy to the Fire TV Stick (`adb connect 192.168.88.4:5555` -> `adb -s 192.168.88.4:5555 install -r app/build/outputs/apk/debug/app-debug.apk`), launch `com.fluxhub.app/.MainActivity`, and verify zero startup crashes via `adb -s 192.168.88.4:5555 logcat -d -s AndroidRuntime:E`.
   - Only commit and tag the wave (e.g., `wave-1-vX.Y.Z`) once unit tests, APK build, and Fire TV verification pass.

4. **Security & Fire TV Stability:**
   - Never hardcode or log user API tokens, Debrid keys, Firebase credentials, or stream URLs.
   - Keep all user secrets encrypted in `CredentialVault` (Android Keystore AES-GCM) and Jetpack Preferences DataStore (`context.filesDir/datastore`).
   - Bound Coil image decoding sizes (`Size(360, 540)` for 2:3 posters, `Size(1280, 720)` for hero backdrops) to prevent OOM crashes on 1.5GB–2GB Fire TV sticks.
