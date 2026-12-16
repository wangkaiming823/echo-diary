#!/bin/sh
set -eu
cd "$(dirname "$0")"
sdk="${ANDROID_HOME:-$PWD/.sdk}"
jar="$sdk/cmdline-tools/latest/lib/sdkmanager-classpath.jar"
if [ ! -f "$jar" ]; then
  echo '请先通过 Android Studio 安装 Android SDK Command-line Tools，并设置 ANDROID_HOME。'
  exit 1
fi
java -cp "$jar" com.android.sdklib.tool.sdkmanager.SdkManagerCli --sdk_root="$sdk" 'platforms;android-36' 'build-tools;35.0.0' 'platform-tools'
test -f "$sdk/platforms/android-36/android.jar"
test -d "$sdk/build-tools/35.0.0"
export ANDROID_HOME="$sdk"
npm run sync
cd android
./gradlew assembleDebug
