#!/usr/bin/env bash
# From a clean checkout. Builds never read developer keys or upload to the stores.
set -euo pipefail
cd "$(dirname "$0")"
OUT="$PWD/build/store"
mkdir -p "$OUT"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
case "$(uname -s)" in
  Darwin)
    if [ -z "${DEVELOPER_DIR:-}" ]; then
      export DEVELOPER_DIR=$(python3 -c 'from pathlib import Path
import re
apps=[(tuple(map(int,m.group(1).split("."))),p) for p in Path("/Applications").glob("Xcode_26*.app") if (m:=re.fullmatch(r"Xcode_([0-9.]+)\.app",p.name))]
print(max(apps)[1]/"Contents/Developer" if apps else "/Applications/Xcode.app/Contents/Developer")')
    fi
    xcodebuild -version
    npm ci --no-audit --no-fund
    npm run stage
    node store-materials.mjs check
    node --test test.mjs
    npx --no-install cap sync ios
    ./apple-build.sh unsigned-archive "$work/ios"
    tar -czf "$OUT/EchoDiary-unsigned.xcarchive.tar.gz" -C "$work/ios/unsigned" EchoDiary.xcarchive
    ./apple-build.sh simulator "$work/ios"
    tar -czf "$OUT/EchoDiary-simulator.tar.gz" -C "$work/ios/simulator" App.app
    if [[ -x ./apple-screens.sh ]]; then
      python3 -B apple-screens.test.py
      ./apple-screens.sh "$work/ios/simulator/App.app" "$OUT"
    fi
    ;;
  Linux)
    if [ -n "${JAVA_HOME_21_X64:-}" ]; then export JAVA_HOME="$JAVA_HOME_21_X64"; export PATH="$JAVA_HOME/bin:$PATH"; fi
    java -version
    npm ci --no-audit --no-fund
    npm run stage
    node store-materials.mjs check
    node --test test.mjs android-store.test.mjs harmony-release.test.mjs
    npx --no-install cap sync android
    ./android-release.sh
    cp android/app/build/outputs/apk/release/app-release-unsigned.apk "$OUT/EchoDiary-unsigned.apk"
    if [[ -x ./android-screens.sh ]]; then
      ./android-screens.sh "$OUT"
    fi
    ;;
  *) echo 'Requires a macOS or Linux build host.' >&2; exit 2;;
esac
(cd "$OUT" && find . -type f ! -name SHA256SUMS -print0 | xargs -0 shasum -a 256 > SHA256SUMS)
