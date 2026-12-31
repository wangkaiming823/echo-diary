"""Capture five local-only scenes on two newly created iOS simulators."""
import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import struct
import subprocess
import sys
import tempfile
import time
import uuid

ROOT = Path(__file__).resolve().parent
CAPTURE_SECONDS = 30 * 60  # Leave time for builds, cleanup and upload in the 40 min CI job.
SCENES = ("today", "echo", "calendar", "capsules", "review")
MODELS = {
    "iphone": (("iPhone 17 Pro Max", "iPhone 16 Pro Max"), (1320, 2868)),
    "ipad": (("iPad Pro 13-inch",), (2064, 2752)),
}

# A different marker per installation prevents a previous process/data container
# from acknowledging a new scene. Never write this script into a release bundle.
SIGNAL = """window.addEventListener('echo-shot', async event => {
  const {status,scene,message} = event.detail
  const report = JSON.stringify({status, scene, message})
  for (let i=0;i<4;i++) {
    try {
      await window.Capacitor.nativePromise('Filesystem', 'writeFile', {
        directory:'CACHE',path:'__MARKER__',data:report,encoding:'utf8',recursive:true
      })
      return
    } catch { await new Promise(r => setTimeout(r,250)) }
  }
}, {once:true})"""


def run(*command, timeout=70, optional=False):
    result = subprocess.run(command, text=True, capture_output=True, timeout=timeout)
    if result.returncode:
        if optional:
            return ""  # Some simctl versions print diagnostics to stdout.
        detail = (result.stderr or result.stdout).strip().splitlines()
        raise RuntimeError(f"{command[0]} {command[1]} {command[2]} failed ({result.returncode}) " +
                           " ".join(detail[-3:])[:500])
    return result.stdout.strip()


def sim(*args, **options):
    return run("xcrun", "simctl", *args, **options)


def list_devices():
    return json.loads(sim("list", "--json"))


def candidates(inventory, models):
    runtimes = [x for x in inventory["runtimes"]
                if x.get("isAvailable") and ".iOS-" in x["identifier"]]
    runtimes.sort(key=lambda r: tuple(int(v) for v in re.findall(r"\d+", r["version"])), reverse=True)
    for runtime in runtimes:
        for model in models:
            for kind in inventory["devicetypes"]:
                name = kind["name"]
                if name == model or name.startswith(model + " ("):
                    yield name, kind["identifier"], runtime["identifier"]


def new_device(family):
    inventory = list_devices()
    existing = {d["udid"] for group in inventory["devices"].values() for d in group}
    label = "EchoDiary-Shots-" + uuid.uuid4().hex
    errors = []
    for model, devtype, runtime in candidates(inventory, MODELS[family][0]):
        try:
            udid = sim("create", label, devtype, runtime)
        except RuntimeError as exc:
            errors.append(str(exc))
            continue
        if not re.fullmatch(r"[0-9A-Fa-f-]{36}", udid) or udid in existing:
            raise RuntimeError("Refusing to use an unverified or existing simulator")
        check = list_devices()["devices"].get(runtime, [])
        if not any(d["udid"] == udid and d["name"] == label for d in check):
            raise RuntimeError("Could not verify ownership of newly created simulator")
        return udid, model, runtime
    raise RuntimeError(f"No compatible {family} simulator/runtime. " + " ".join(errors[-2:]))


def instrument(app, folder, scene):
    copy = folder / "App.app"
    run("ditto", "--norsrc", "--noextattr", str(app), str(copy))
    public = copy / "public"
    index = public / "index.html"
    # Reject unsafe resource links, even inside a disposable copy.
    if public.is_symlink() or any((public / name).is_symlink()
                                  for name in ("index.html", "scene.js", "capture-signal.js")):
        raise ValueError("Unexpected symbolic link in simulator bundle")
    html = index.read_text()
    if html.count("</body>") != 1 or "echo-offline" not in html or "scene.js" in html:
        raise ValueError("Expected an unmodified local-only iOS client")
    marker = "echo-shot-" + uuid.uuid4().hex + ".json"
    (public / "capture-signal.js").write_text(SIGNAL.replace("__MARKER__", marker))
    (public / "scene.js").write_bytes((ROOT / "store-shots/scene.js").read_bytes())
    inject = '<script src="./capture-signal.js"></script>' + \
             f'<script src="./scene.js" data-scene="{scene}"></script>'
    index.write_text(html.replace("</body>", inject + "</body>"))
    run("codesign", "--force", "--sign", "-", "--timestamp=none", str(copy))
    run("codesign", "--verify", "--deep", "--strict", str(copy))
    return copy, marker


def ready(marker, scene):
    deadline = time.monotonic() + 65
    while time.monotonic() < deadline:
        try:
            reply = json.loads(marker.read_text())
        except (FileNotFoundError, json.JSONDecodeError):
            time.sleep(0.2)
            continue
        if reply.get("scene") != scene or reply.get("status") != "READY":
            raise RuntimeError("Scene did not render. " + str(reply.get("message", ""))[:250])
        return
    raise TimeoutError("No READY signal from Capacitor within 65 seconds")


def reset_app(udid, app_id):
    # Report cleanup independently. A timeout in finally must neither discard
    # a verified image nor hide the original failure, and uninstall must run.
    for action in ("terminate", "uninstall"):
        try:
            sim(action, udid, app_id, optional=action == "terminate")
        except (subprocess.SubprocessError, OSError, RuntimeError) as exc:
            warn("Simulator cleanup " + action, exc)


def capture(udid, app, app_id, dest, scene, expected, deadline):
    def budget(seconds):
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise TimeoutError("Simulator capture budget exhausted")
        return min(remaining, seconds)

    with tempfile.TemporaryDirectory(prefix="echo-shot-") as temp:
        copy, marker = instrument(app, Path(temp), scene)
        # Only new_device() supplies this UUID. Don't start a scene on top of
        # an old installation if the preceding uninstall was interrupted.
        previous = sim("get_app_container", udid, app_id, "data", optional=True, timeout=budget(30))
        if previous.startswith("/"):
            sim("uninstall", udid, app_id, timeout=budget(70))
        sim("install", udid, str(copy), timeout=budget(120))
        try:
            sim("launch", udid, app_id, "-AppleLanguages", "(zh-Hans)", "-AppleLocale", "zh_CN",
                timeout=budget(120))
            container = Path(sim("get_app_container", udid, app_id, "data", timeout=budget(70)))
            ready(container / "Library/Caches" / marker, scene)
            # Let the simulator finish compositing its launch transition.
            time.sleep(0.7)
            png = Path(temp) / "screen.png"
            # The first framebuffer read on a cold hosted runner can stall
            # even though the WebView has already reported a completed scene.
            sim("io", udid, "screenshot", "--type=png", str(png), timeout=budget(150))
            rgb = Path(temp) / "opaque-rgb.png"
            run("node", str(ROOT / "apple-screens.mjs"), dest.name, str(png), str(rgb))
            data = rgb.read_bytes()
            if not data.startswith(b"\x89PNG\r\n\x1a\n") or len(data) < 10000:
                raise RuntimeError("Empty or invalid screenshot")
            size = struct.unpack(">II", data[16:24])
            if size != expected:
                raise RuntimeError(f"Unexpected resolution {size}, expected {expected}")
            filename = f"{scene:02}-{SCENES[scene-1]}.png"
            with (dest / filename).open("xb") as file:
                file.write(data)
            print(dest.name, filename, size, len(data), "bytes", flush=True)
            return {"name": filename, "size": size, "pngColorType": data[25],
                    "sha256": hashlib.sha256(data).hexdigest()}
        finally:
            reset_app(udid, app_id)


def warn(context, error):
    print("::warning::" + context + " " + " ".join(str(error).splitlines())[:700], flush=True)


def capture_family(family, app, app_id, out, item, deadline=None):
    if deadline is None:
        deadline = time.monotonic() + CAPTURE_SECONDS
    if deadline - time.monotonic() < 120:
        raise TimeoutError("Insufficient time to start another simulator")
    dest = out / family
    dest.mkdir(exist_ok=True)
    if any(dest.glob("*.png")):
        raise FileExistsError(f"Choose a fresh output directory for {family}")
    udid, model, runtime = new_device(family)
    item.update(model=model, runtime=runtime)
    print("New test simulator", model, runtime, flush=True)
    try:
        # A newly created device can spend several minutes on the first iOS
        # data migration on hosted runners. Waiting for all system services is
        # optional once it is booted; the app must still signal READY itself.
        started = time.monotonic()
        try:
            sim("bootstatus", udid, "-b", timeout=min(540, max(1, deadline-time.monotonic())))
        except subprocess.TimeoutExpired:
            owned = list_devices()["devices"].get(runtime, [])
            if not any(d["udid"] == udid and d.get("state") == "Booted" for d in owned):
                raise
            print("System setup is slow, checking app readiness directly", flush=True)
        print("Booted", model, "in", round(time.monotonic() - started), "seconds", flush=True)
        # Cosmetic overrides can hang on a freshly booted simulator. Keep the
        # system defaults in that case, then require the usual READY and PNG checks.
        for setup in [
            ("ui", udid, "appearance", "light"),
            ("status_bar", udid, "override", "--time", "17:48", "--batteryLevel", "100",
             "--batteryState", "charged", "--wifiBars", "3"),
        ]:
            remaining = deadline - time.monotonic()
            if remaining <= 120:
                break
            try:
                sim(*setup, timeout=min(20, remaining - 120))
            except (subprocess.TimeoutExpired, RuntimeError) as exc:
                warn(f"{family} optional {setup[0]} override skipped", exc)
        pending = list(range(1, len(SCENES) + 1))
        # Retry only failed scenes once, after the device has warmed up.
        # Every retry uses a fresh bundle, install and unique READY marker.
        for attempt in range(2):
            retry = []
            for scene in pending:
                if time.monotonic() >= deadline:
                    raise TimeoutError(f"Capture budget exhausted before {family} scene {scene}")
                try:
                    item["images"].append(capture(udid, app, app_id, dest, scene, MODELS[family][1], deadline))
                except Exception as exc:
                    if not attempt:
                        print("Will retry", family, scene, str(exc)[:350], flush=True)
                        retry.append(scene)
                    else:
                        item["errors"].append(f"{scene} {exc}")
                        warn(f"{family} scene {scene}", exc)
            pending = retry
        item["images"].sort(key=lambda image: image["name"])
    finally:
        try:
            sim("shutdown", udid, optional=True)
        except (subprocess.SubprocessError, OSError, RuntimeError) as exc:
            warn("Simulator cleanup shutdown", exc)
        finally:
            sim("delete", udid)


def main():
    if len(sys.argv) != 3:
        sys.exit("Usage: ./apple-screens.sh path/to/simulator/App.app output-directory")
    app = Path(sys.argv[1]).resolve(strict=True)
    out = Path(sys.argv[2]).resolve()
    if app == out or app in out.parents:
        sys.exit("Refusing to write inside the input application")
    info = plistlib.loads((app / "Info.plist").read_bytes())
    if info.get("DTPlatformName") != "iphonesimulator":
        sys.exit("Only a simulator build may be instrumented")
    app_id = info["CFBundleIdentifier"]
    os.environ["SIMCTL_CHILD_TZ"] = "Asia/Shanghai"
    out.mkdir(parents=True, exist_ok=True)
    deadline = time.monotonic() + CAPTURE_SECONDS
    report = {"bundle": app_id, "source": "iOS Simulator, synthetic diary entries only"}
    for family in MODELS:
        item = report[family] = {"images": [], "errors": []}
        try:
            capture_family(family, app, app_id, out, item, deadline)
        except Exception as exc:
            item["errors"].append(str(exc))
            warn(family, exc)
        item["complete"] = len(item["images"]) == len(SCENES) and not item["errors"]
        (out / "apple-screens.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    main()
