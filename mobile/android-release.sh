#!/usr/bin/env bash
# Build the production Capacitor app without loading a developer key.
# Run npm ci && npm run sync first. Use android-sign.sh on the release owner's machine.
set -euo pipefail
cd "$(dirname "$0")"
node --test android-store.test.mjs
export ANDROID_HOME="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$PWD/.sdk}}"
tools="$ANDROID_HOME/build-tools/35.0.0"
if [[ ! -f "$ANDROID_HOME/platforms/android-36/android.jar" || ! -x "$tools/aapt2" || ! -x "$tools/zipalign" ]]; then
  echo 'Android SDK 36 and Build Tools 35.0.0 are required. Set ANDROID_HOME to an installed SDK.' >&2
  exit 1
fi
if [[ ! -f android/capacitor.settings.gradle || ! -f android/app/src/main/assets/public/bridge.js ]]; then
  echo 'Run npm ci and npm run sync inside mobile before building.' >&2
  exit 1
fi
# The SDK generates a debug key when running debug tasks. Never use it here.
(cd android && ./gradlew --no-daemon --max-workers=2 -Pandroid.builder.sdkDownload=false :app:assembleRelease)
apk=android/app/build/outputs/apk/release/app-release-unsigned.apk
node android-verify.mjs "$apk"
