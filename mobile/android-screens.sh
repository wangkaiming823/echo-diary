#!/usr/bin/env bash
# Optional, disposable capture job after the unsigned APK has already been saved.
# This script deliberately cannot run on a developer's computer or self-hosted runner.
set -euo pipefail
skip() { printf 'Skipping Android simulator screenshots. %s\n' "$*"; exit 0; }
[[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_ENVIRONMENT:-} == github-hosted &&
   ${RUNNER_OS:-} == Linux && ${RUNNER_ARCH:-} == X64 &&
   ${ImageOS:-} == ubuntu24 && -n ${RUNNER_TEMP:-} ]] || skip 'Requires GitHub-hosted ubuntu-24.04 x64.'
grep -q '^VERSION_ID="24.04"$' /etc/os-release || skip 'Unexpected host image.'
cd "$(dirname "$0")"
if [[ ${1:-} != --capture ]]; then
  [[ -n ${1:-} ]] || skip 'Missing artifact directory.'
  # All failures, including a slow image download, are non-fatal to the release.
  if ! timeout --kill-after=20s 600s bash ./android-screens.sh --capture "$1"; then
    echo '::warning::Android emulator was unavailable or capture did not complete. Unsigned APK preserved.'
  fi
  exit 0
fi
out=$(realpath "$2")
[[ "$out" == "$PWD/build/store" && -s "$out/EchoDiary-unsigned.apk" && ! -e "$out/android-device" ]] ||
  skip 'Expected a fresh unsigned release artifact.'
[[ -r store-shots/scene.js && -r store-shots/gallery.mjs ]] || skip 'No local scene driver.'
sdk=${ANDROID_HOME:-}
[[ "$sdk" == /usr/local/lib/android/sdk && -x "$sdk/platform-tools/adb" ]] ||
  skip 'Expected the runner-provided Android SDK.'
[[ $(id -u) != 0 ]] || skip 'The emulator must run as the runner user.'
[[ -z ${ANDROID_SERIAL:-} && -z ${ADB_SERVER_SOCKET:-} && -z ${ANDROID_ADB_SERVER_PORT:-} ]] ||
  skip 'Another adb target is configured.'
group=()
accel=off
if [[ -c /dev/kvm && -r /dev/kvm && -w /dev/kvm ]]; then
  accel=on
elif [[ -c /dev/kvm && $(stat -c %G /dev/kvm) == kvm && -x /usr/bin/setpriv ]]; then
  # Hosted Ubuntu allows passwordless sudo for the system setpriv utility,
  # but not "sudo -u runner -g kvm". Drop to the original UID and GID before
  # launching anything, with only kvm as a supplementary group. Don't change
  # the runner account, device permissions, udev rules or any system files.
  group=(/usr/bin/sudo -n /usr/bin/setpriv --reuid "$(id -u)" --regid "$(id -g)"
    --groups "$(stat -c %g /dev/kvm)" --no-new-privs --bounding-set=-all
    --inh-caps=-all --ambient-caps=-all --)
  if [[ $("${group[@]}" /usr/bin/id -u) == "$(id -u)" ]] &&
      "${group[@]}" /usr/bin/test -w /dev/kvm; then
    accel=on
  else
    group=()
  fi
fi

work=$(mktemp -d "$RUNNER_TEMP/echo-shot.XXXXXXXX")
pid=
cleanup() {
  if [[ -n "$pid" ]]; then
    if owned; then device emu kill >/dev/null 2>&1 || true; fi
    kill "$pid" 2>/dev/null || true
  fi
  rm -rf -- "$work"
}
trap cleanup EXIT
trap 'exit 1' INT TERM
export ANDROID_USER_HOME="$work/user" ANDROID_AVD_HOME="$work/avd" ANDROID_EMULATOR_HOME="$work/user"
mkdir -p "$ANDROID_AVD_HOME" "$ANDROID_USER_HOME" "$work/pics"
avd="EchoShot_${work##*.}"
adb="$sdk/platform-tools/adb"

# Select a local image if present. Otherwise use only Google's SDK manager in
# scratch space and decline new terms. No 'yes', no --licenses and no updates
# to the preinstalled SDK. Only previously accepted runner licenses are visible.
image=
for api in 35 34 36; do
  for variant in default google_apis; do
    if [[ -s "$sdk/system-images/android-$api/$variant/x86_64/system.img" ]]; then
      image="system-images;android-$api;$variant;x86_64"
      break 2
    fi
  done
done
if [[ -z "$image" || ! -x "$sdk/emulator/emulator" ]]; then
  [[ -s "$sdk/licenses/android-sdk-license" && -x "$sdk/cmdline-tools/latest/bin/sdkmanager" ]] ||
    skip 'Offline system image missing or Android SDK terms not accepted.'
  [[ $(df -Pk "$work" | awk 'NR==2{print $4}') -gt 6500000 ]] || skip 'Insufficient temporary space.'
  root="$work/sdk"
  mkdir -p "$root/cmdline-tools"
  cp -aL "$sdk/cmdline-tools/latest" "$root/cmdline-tools/latest"
  for path in platform-tools licenses; do ln -s "$sdk/$path" "$root/$path"; done
  packages=()
  if [[ -z "$image" ]]; then
    image='system-images;android-35;default;x86_64'
    packages+=("$image")
  else
    ln -s "$sdk/system-images" "$root/system-images"
  fi
  if [[ ! -x "$sdk/emulator/emulator" ]]; then packages+=(emulator)
  else ln -s "$sdk/emulator" "$root/emulator"; fi
  echo 'Checking availability of an Android emulator under existing SDK terms.'
  if ! printf 'n\n' | timeout 130s env ANDROID_HOME="$root" ANDROID_SDK_ROOT="$root" \
      "$root/cmdline-tools/latest/bin/sdkmanager" --sdk_root="$root" "${packages[@]}" >"$work/install.log" 2>&1; then
    grep -Eio 'license not accepted|failed to find package|timeout|no space left|failed to download|network is unreachable|connection reset|unknown host|SSLHandshakeException' "$work/install.log" | sort -u || true
    skip 'Official image not available under the current terms or time limit.'
  fi
  sdk="$root"
fi
[[ -x "$sdk/emulator/emulator" && -s "$sdk/${image//;//}/system.img" ]] ||
  skip 'System image not available.'
avdmanager="$sdk/cmdline-tools/latest/bin/avdmanager"
[[ -x "$avdmanager" ]] || skip 'No AVD manager.'
printf 'no\n' | timeout 30s env ANDROID_HOME="$sdk" ANDROID_SDK_ROOT="$sdk" \
  "$avdmanager" create avd --name "$avd" --package "$image" --device 'Nexus 5' > "$work/avd.log" 2>&1 ||
  { tail -5 "$work/avd.log"; skip 'Could not create a disposable virtual device.'; }
config="$ANDROID_AVD_HOME/$avd.avd/config.ini"
[[ -s "$config" ]] || skip 'Missing temporary AVD configuration.'
sed -i -E '/^hw\.(lcd\.(width|height|density)|keyboard|camera\.(back|front)|ramSize)\s*=/d;/^skin\.(name|path)\s*=/d' "$config"
cat >> "$config" <<'AVD'
hw.lcd.width=450
hw.lcd.height=800
hw.lcd.density=170
hw.keyboard=yes
hw.camera.back=none
hw.camera.front=none
hw.ramSize=2048
skin.name=450x800
skin.path=_no_skin
AVD

# Select an unused standard emulator port. All adb commands require an explicit
# serial. Before install, any interaction or capture, match the random AVD name.
port=$(python3 - <<'PY'
import socket
for start in range(5554,5585,2):
    with socket.socket() as a, socket.socket() as b:
        try:
            a.bind(('127.0.0.1',start))
            b.bind(('127.0.0.1',start+1))
        except OSError:
            continue
        print(start)
        break
PY
)
[[ "$port" =~ ^55[0-9]{2}$ ]] || skip 'No free emulator port.'
serial="emulator-$port"
device() { timeout 15s "$adb" -s "$serial" "$@"; }
owned() {
  [[ -d /proc/$pid ]] &&
    [[ $(device emu avd name 2>/dev/null | tr -d '\r' | head -n1) == "$avd" ]]
}
launch=(/usr/bin/env HOME="$HOME" USER="$(id -un)" ANDROID_HOME="$sdk" ANDROID_SDK_ROOT="$sdk"
  ANDROID_USER_HOME="$ANDROID_USER_HOME" ANDROID_AVD_HOME="$ANDROID_AVD_HOME"
  ANDROID_EMULATOR_HOME="$ANDROID_EMULATOR_HOME")
if [[ $accel == on ]] && ! timeout 15s "${group[@]}" "${launch[@]}" \
    "$sdk/emulator/emulator" -accel-check >"$work/accel.log" 2>&1; then
  accel=off
  group=()
fi
boot_limit=70
if [[ $accel == off ]]; then
  # The SDK requires an explicit opt-in for software CPU emulation.
  echo 'KVM unavailable. Attempting one time-limited software boot.'
  launch+=(ANDROID_I_WANT_MY_TCG=yes)
  boot_limit=240
fi
echo "Starting disposable Android emulator with -accel $accel."
timeout 15s "$adb" -s "$serial" start-server
"${group[@]}" "${launch[@]}" \
  "$sdk/emulator/emulator" -avd "$avd" -port "$port" -accel "$accel" -gpu swiftshader_indirect \
  -no-snapshot -no-window -no-audio -no-boot-anim -no-metrics \
  -camera-front none -camera-back none -cores 2 -timezone Asia/Shanghai >"$work/emulator.log" 2>&1 &
pid=$!

# Compile only a disposable Gradle copy. No build-type overlay, extra scene
# data or signing material ever touches the application used for distribution.
mkdir "$work/source"
tar --exclude='*/.gradle' --exclude='android/app/build' --exclude='android/build' \
    --exclude='*/android/build' --exclude='*/capacitor/build' -cf - android node_modules |
  tar xf - -C "$work/source"
project="$work/source/android"
public="$project/app/src/main/assets/public"
cp store-shots/scene.js "$public/scene.js"
python3 - "$project" "$public" <<'PY'
from pathlib import Path
import sys
p=Path(sys.argv[1])/'app/build.gradle'
source=p.read_text()
assert source.count('    buildTypes {') == 1
p.write_text(source.replace('    buildTypes {','    buildTypes {\n        debug { applicationIdSuffix ".storetest" }'))
p=Path(sys.argv[2])/'index.html'
source=p.read_text()
assert source.count('</body>')==1 and 'scene.js' not in source
p.with_name('scene-start.js').write_text('''
window.__ECHO_SCENE=Number(localStorage.getItem('echo-emulator-next') || 1)
window.addEventListener('echo-shot',({ detail })=>{
  if (detail.status!=='READY') return
  localStorage.setItem('echo-emulator-next',String(detail.scene+1))
  const n=detail.scene
  const find=s=>document.querySelector(s)
  function validate() {
    const tab=find('[data-tab][aria-current="page"]')?.dataset.tab
    const mode=find('[data-mode][aria-pressed="true"]')?.dataset.mode
    const expected=['','#moodStrip','.book-entry .book-copy','.rf-grid','.rf-pool','dialog[open] .life-sheet'][n]
    const el=find(expected), bounds=el?.getBoundingClientRect()
    if (document.hidden || !bounds?.height || bounds.top>=innerHeight ||
        bounds.bottom<=0 || find('#mobilePrivacy[open]')) return false
    if (n===1) return tab==='today' && !find('dialog[open]') &&
      el.querySelectorAll('button').length>=6 && bounds.bottom<=find('.dock').getBoundingClientRect().top
    if (n===5) return tab==='today' && el.textContent.includes('第一次上台唱歌') &&
      el.textContent.includes('第一排的笑脸')
    if (tab!=='echo' || find('dialog[open]')) return false
    if (n===2) return mode==='feed' && el.textContent.includes('第一排的笑脸')
    if (n===3) return mode==='calendar' && !!find('.rf-grid [data-day="2026-05-31"] .rf-day-count') &&
      bounds.bottom<=find('.dock').getBoundingClientRect().top
    return mode==='capsules' && el.querySelectorAll('.rf-capsule[data-state=sealed]').length===10
  }
  // A WebView can signal READY several frames before its surface actually
  // reaches the Android compositor. Revalidate after startup and any resumes.
  let stable=0, last=''
  function inspect() {
    const ok=validate()
    stable=ok?stable+1:0
    const status=stable>=3?'VISIBLE':ok?'SETTLING':'CHANGED'
    if (last!==status) {
      console.log('ECHO_FRAME '+n+' '+status+' '+innerWidth+'x'+innerHeight)
      last=status
    }
  }
  setTimeout(()=>{inspect();setInterval(inspect,500)},5500)
})
''')
p.write_text(source.replace('</body>', '<script src="./scene-start.js"></script><script src="./scene.js"></script></body>'))
PY
echo "Starting isolated screenshot build using $image"
if ! (cd "$project" && timeout 160s ./gradlew --no-daemon --max-workers=2 \
    -Pandroid.builder.sdkDownload=false :app:assembleDebug >"$work/build.log" 2>&1); then
  tail -20 "$work/build.log"
  skip 'Test-only debug build failed.'
fi
testapk="$project/app/build/outputs/apk/debug/app-debug.apk"
package=com.wangkaiming.echodiary.storetest
"$ANDROID_HOME/build-tools/35.0.0/aapt2" dump badging "$testapk" >"$work/badging"
grep -qF "package: name='$package' " "$work/badging" || skip 'Unrecognized test package.'
if [[ ! -d /proc/$pid ]] || ! timeout 80s "$adb" -s "$serial" wait-for-device; then
  grep -Ei '(^|[[:space:]])(error|fatal|panic)([ :]|$)' "$work/emulator.log" | tail -6 || true
  skip 'Emulator did not start.'
fi
owned || skip 'Wrong device. Refusing to interact.'
boot=$SECONDS
until [[ $(device shell getprop sys.boot_completed | tr -d '\r') == 1 ]]; do
  (( SECONDS-boot < boot_limit )) || skip 'Boot timed out.'
  sleep 2
done
owned || skip 'Temporary device disappeared.'
device shell wm size 450x800
device shell wm density 170
device shell input keyevent KEYCODE_WAKEUP
device shell wm dismiss-keyguard
for anim in window_animation_scale transition_animation_scale animator_duration_scale; do
  device shell settings put global "$anim" 0
done
device install -t "$testapk"
node --input-type=module -e "import {scenes} from './store-shots/gallery.mjs';for(const [name] of scenes)console.log(name)" >"$work/names"
mapfile -t names <"$work/names"
[[ ${#names[@]} == 5 ]] || skip 'Expected five scenes.'
# Reject a stale home surface even when the WebView has already switched tabs.
# Read the original pixels with the runner JDK. Never transform or re-encode.
cat > "$work/Frame.java" <<'JAVA'
import java.io.File;
import java.awt.image.BufferedImage;
import javax.imageio.ImageIO;
class Frame {
  static BufferedImage load(String path) throws Exception {
    BufferedImage frame=ImageIO.read(new File(path));
    if(frame==null || frame.getWidth()!=450 || frame.getHeight()!=800)
      throw new Exception("Unexpected capture size");
    return frame;
  }
  public static void main(String[] args) throws Exception {
    var frame=load(args[0]);
    if(args.length==1) return;
    var home=load(args[1]);
    long diff=0;
    for(int y=96;y<320;y++) for(int x=25;x<425;x++) {
      int p=frame.getRGB(x,y),q=home.getRGB(x,y);
      for(int bit=0;bit<=16;bit+=8) diff+=Math.abs((p>>bit&255)-(q>>bit&255));
    }
    double score=diff/(400.0*224*3);
    System.out.printf("Header difference from home %.2f%n",score);
    if(score<8) System.exit(1);
  }
}
JAVA
javac "$work/Frame.java"
foreground() {
  owned &&
    [[ $(device shell pidof -s "$package" | tr -d '\r') == "$process" ]] &&
    device shell dumpsys window >"$work/windows" &&
    grep -Eq 'mCurrentFocus.*com\.wangkaiming\.echodiary\.storetest/' "$work/windows" &&
    device shell dumpsys activity activities >"$work/activities" &&
    grep -Eiq 'resumedactivity.*com\.wangkaiming\.echodiary\.storetest/.*MainActivity' "$work/activities"
}
visible() {
  device logcat -d --pid="$process" -s 'Capacitor/Console:I' >"$work/console" &&
    [[ $(grep -oE "ECHO_FRAME $n [A-Z]+" "$work/console" | tail -1) == "ECHO_FRAME $n VISIBLE" ]]
}
for n in 1 2 3 4 5; do
  owned || skip 'Temporary device disappeared.'
  device shell am force-stop "$package"
  for attempt in 1 2 3 4 5; do
    [[ -z $(device shell pidof -s "$package") ]] && break
    sleep 1
  done
  [[ -z $(device shell pidof -s "$package") ]] || skip 'Previous process still running.'
  device shell am start -W -n "$package/com.wangkaiming.echodiary.MainActivity" >"$work/start.log"
  process=$(device shell pidof -s "$package" | tr -d '\r')
  [[ "$process" =~ ^[0-9]+$ ]] || skip 'App did not launch.'
  start=$SECONDS
  until device logcat -d --pid="$process" -s 'Capacitor/Console:I' >"$work/console" &&
      grep -qF "ECHO_SHOT $n READY" "$work/console"; do
    if grep -qF 'ECHO_SHOT' "$work/console" || (( SECONDS-start >= 30 )); then
      grep -oE 'ECHO_SHOT [1-5] (READY|ERROR)' "$work/console" || true
      # Only report generic browser error categories, never application logs.
      grep -Eio 'ReferenceError|SyntaxError|TypeError|Content Security Policy|ERR_ACCESS_DENIED' "$work/console" | sort -u || true
      skip "Scene $n not ready."
    fi
    sleep 1
  done
  sleep 7
  filename=${names[n-1]}
  [[ "$filename" =~ ^0[1-5]-[a-z]+\.png$ ]] || skip 'Malformed scene filename.'
  checks=()
  if (( n>1 )); then checks+=("$work/pics/${names[0]}"); fi
  for attempt in 1 2 3; do
    foreground || skip "Test app not in foreground for scene $n."
    if visible && device exec-out screencap -p >"$work/candidate.png" &&
        java -Djava.awt.headless=true -cp "$work" Frame "$work/candidate.png" "${checks[@]}" &&
        foreground && visible; then
      mv "$work/candidate.png" "$work/pics/$filename"
      break
    fi
    grep -oE 'ECHO_FRAME [1-5] [A-Z]+ [0-9]+x[0-9]+' "$work/console" | tail -4 || true
    echo "Scene $n not stable on attempt $attempt."
    sleep 3
  done
  [[ -s "$work/pics/$filename" ]] || skip "No verified frame for scene $n."
  echo "Captured $filename"
done
python3 - "$work/pics" <<'PY'
from pathlib import Path
import struct,sys
frames=[p.read_bytes() for p in Path(sys.argv[1]).glob('*.png')]
assert len(set(frames))==5
for frame in frames:
    assert frame[:8]==b'\x89PNG\r\n\x1a\n' and 10000<len(frame)<2000000
    assert struct.unpack('>II',frame[16:24])==(450,800)
    assert frame[-8:-4]==b'IEND'
PY
mv "$work/pics" "$out/android-device"
echo 'Saved five untouched Android emulator screenshots.'
