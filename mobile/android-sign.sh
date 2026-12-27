#!/usr/bin/env bash
# Run locally with the release owner's key, never in a build that handles PRs.
# Set ECHO_ANDROID_KEYSTORE and ECHO_ANDROID_ALIAS. apksigner prompts for
# passwords unless the owner has supplied them via the environment.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
export ANDROID_HOME="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$PWD/.sdk}}"
tools="$ANDROID_HOME/build-tools/35.0.0"
: "${ECHO_ANDROID_KEYSTORE:?Set ECHO_ANDROID_KEYSTORE to an absolute key store path outside this repository}"
: "${ECHO_ANDROID_ALIAS:?Set ECHO_ANDROID_ALIAS to the production key alias}"
if [[ "$ECHO_ANDROID_KEYSTORE" != /* || ! -f "$ECHO_ANDROID_KEYSTORE" ]]; then
  echo 'Specify the absolute path to an existing release key store.' >&2
  exit 1
fi
key=$(node -p 'require("node:fs").realpathSync(process.env.ECHO_ANDROID_KEYSTORE)')
case "$key" in
  "$(cd .. && pwd -P)"/*|*/preview.p12|*/debug.keystore)
    echo 'An external release key is required. Preview and debug keys are forbidden.' >&2
    exit 1 ;;
esac
case "$ECHO_ANDROID_ALIAS" in
  preview|androiddebugkey) echo 'Use an independent release alias.' >&2; exit 1 ;;
esac
dir=android/app/build/outputs/apk/release
input="$dir/app-release-unsigned.apk"
output="$dir/app-release-signed.apk"
if [[ -e "$output" ]]; then
  echo "Move the existing signed artifact before signing again: $output" >&2
  exit 1
fi
node android-verify.mjs "$input"
tmp=$(mktemp -d "$dir/.sign.XXXXXXXX")
trap 'rm -rf "$tmp"' EXIT
args=(sign --ks "$key" --ks-key-alias "$ECHO_ANDROID_ALIAS" --v1-signing-enabled true
      --v2-signing-enabled true --v3-signing-enabled true --v4-signing-enabled false)
if [[ -n "${ECHO_ANDROID_STORE_PASSWORD:-}" ]]; then
  args+=(--ks-pass env:ECHO_ANDROID_STORE_PASSWORD)
fi
if [[ -n "${ECHO_ANDROID_KEY_PASSWORD:-}" ]]; then
  args+=(--key-pass env:ECHO_ANDROID_KEY_PASSWORD)
fi
"$tools/apksigner" "${args[@]}" --out "$tmp/candidate.apk" "$input"
node android-verify.mjs "$tmp/candidate.apk" --signed
mv "$tmp/candidate.apk" "$output"
echo "Verified $output. Nothing was uploaded."
