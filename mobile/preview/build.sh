#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
npm run stage
cd .sdk/preview
mkdir -p res/drawable classes
cp ../../harmony/AppScope/resources/base/media/app_icon.png res/drawable/cloud.png
javac --release 8 -Xlint:-options -encoding UTF-8 -classpath android.jar -d classes ../../preview/Diary.java
java -cp r8.jar com.android.tools.r8.D8 --min-api 26 --lib android.jar --output . classes/com/wangkaiming/echodiary/preview/*.class
./aapt2 compile --dir res -o res.zip
# Keep Android WebView compatibility code and the preview's own native bridge.
assets=$(mktemp -d)
trap 'rm -rf "$assets"' EXIT
cp -R ../../www/. "$assets/"
rm "$assets/bridge.js"
cp ../../device.js "$assets/device.js"
node - "$assets/index.html" <<'NODE'
const fs = require('node:fs')
const file = process.argv[2]
const html = fs.readFileSync(file,'utf8')
const tag = 'data-bridge-src="./bridge.js"'
if (!html.includes(tag) || !html.includes('./webview-compat.js')) throw Error('Check Android preview assets')
fs.writeFileSync(file,html.replace(tag,'data-bridge-src="./device.js"'))
NODE
./aapt2 link -I android.jar --manifest ../../preview/AndroidManifest.xml -A "$assets" -o unsigned.apk res.zip
zip -q unsigned.apk classes.dex
umask 077
if ! test -f preview.pass; then openssl rand -hex 32 >preview.pass; fi
export PREVIEW_PASS="$(cat preview.pass)"
if ! test -f preview.p12; then
  keytool -genkeypair -alias preview -keystore preview.p12 -storetype PKCS12 -storepass:env PREVIEW_PASS -dname 'CN=Echo Diary Preview' -keyalg RSA -keysize 3072 -validity 3650
fi
java -cp apksig.jar ../../preview/Sign.java
./aapt2 dump badging EchoDiary-preview.apk |head -10
unzip -tq EchoDiary-preview.apk
