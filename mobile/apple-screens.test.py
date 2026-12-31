"""Run with python3 -B mobile/apple-screens.test.py. No Xcode or simulator required."""
import hashlib
import json
from pathlib import Path
import runpy
import subprocess
import tempfile
import unittest
from unittest.mock import Mock, patch

ROOT = Path(__file__).resolve().parent
shots = runpy.run_path(str(ROOT / "apple-screens.py"))
capture_family = shots["capture_family"]
# A real, local RGB PNG stands in for the already validated simctl output.
PNG = (ROOT / "ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png").read_bytes()


class CaptureReportTest(unittest.TestCase):
    def exercise(self, invalid=False, slow_setup=False):
        with tempfile.TemporaryDirectory() as directory:
            out = Path(directory)
            calls, scenes = [], []
            installed = False
            data = out / "data"
            (data / "Library/Caches").mkdir(parents=True)

            def instrument(app, folder, scene):
                scenes.append(scene)
                marker = f"signal-{len(scenes)}"
                (data / "Library/Caches" / marker).write_text(json.dumps({"status": "READY", "scene": scene}))
                return folder / "App.app", marker

            def sim(action, udid, *args, **options):
                nonlocal installed
                self.assertEqual(udid, "new-simulator")
                calls.append(action)
                if slow_setup and action in ("ui", "status_bar"):
                    self.assertLessEqual(options["timeout"], 20)
                    raise subprocess.TimeoutExpired(action, options["timeout"])
                if action == "get_app_container":
                    return str(data) if installed else ""
                if action == "install":
                    self.assertFalse(installed)
                    installed = True
                if action in ("terminate", "shutdown"):
                    raise subprocess.TimeoutExpired(action, 70)
                if action == "uninstall":
                    if calls.count(action) == 1:
                        raise subprocess.TimeoutExpired(action, 70)
                    installed = False

            def encode(node, script, family, source, dest):
                Path(dest).write_bytes(b"broken" if invalid else PNG)

            item = {"images": [], "errors": []}
            with patch.dict(capture_family.__globals__, sim=sim, run=encode, instrument=instrument,
                            new_device=lambda _: ("new-simulator", "test", "runtime"),
                            time=Mock(monotonic=lambda: 0), MODELS={"iphone": ((), (1024, 1024))},
                            SCENES=("one", "two"), warn=Mock(), print=Mock()):
                capture_family("iphone", None, "test.app", out, item)

            self.assertEqual(calls[-2:], ["shutdown", "delete"])
            for i, action in enumerate(calls):
                if action == "terminate":
                    self.assertEqual(calls[i + 1], "uninstall")
            self.assertEqual(calls.count("terminate"), len(scenes))
            self.assertFalse(installed)
            self.assertEqual(len(list(out.glob("iphone/*.png"))), len(item["images"]))
            return item, scenes

    def test_slow_cosmetic_settings_do_not_skip_capture_or_mask_invalid_images(self):
        item, scenes = self.exercise(slow_setup=True)
        self.assertEqual(scenes, [1, 2])
        self.assertEqual(len(item["images"]), 2)
        self.assertEqual(item["errors"], [])
        item, scenes = self.exercise(invalid=True, slow_setup=True)
        self.assertEqual(scenes, [1, 2, 1, 2])
        self.assertEqual(item["images"], [])
        self.assertEqual(len(item["errors"]), 2)

    def test_cleanup_timeouts_preserve_verified_images_without_retry(self):
        item, scenes = self.exercise()
        self.assertEqual(scenes, [1, 2])
        self.assertEqual(item["errors"], [])
        self.assertEqual([x["name"] for x in item["images"]], ["01-one.png", "02-two.png"])
        self.assertTrue(all(x["sha256"] == hashlib.sha256(PNG).hexdigest() for x in item["images"]))

    def test_bad_images_fail_even_when_cleanup_times_out(self):
        item, scenes = self.exercise(invalid=True)
        self.assertEqual(scenes, [1, 2, 1, 2])
        self.assertEqual(item["images"], [])
        self.assertEqual(item["errors"], ["1 Empty or invalid screenshot", "2 Empty or invalid screenshot"])

    def test_existing_simulator_never_used(self):
        udid = "00000000-0000-4000-8000-000000000001"
        sim = Mock(return_value=udid)
        devices = {"devices": {"runtime": [{"udid": udid}]}}
        with patch.dict(capture_family.__globals__, sim=sim, list_devices=lambda: devices,
                        candidates=lambda *_: [("model", "type", "runtime")]):
            with self.assertRaisesRegex(RuntimeError, "existing simulator"):
                shots["new_device"]("iphone")
        self.assertEqual([call.args[0] for call in sim.call_args_list], ["create"])

    def test_failed_optional_lookup_is_never_a_container_path(self):
        failure = subprocess.CompletedProcess([], 2, stdout="/not/a/container: lookup failed", stderr="")
        with patch.object(subprocess, "run", return_value=failure):
            self.assertEqual(shots["sim"]("get_app_container", "new-simulator", "app", optional=True), "")
            with self.assertRaisesRegex(RuntimeError, "lookup failed"):
                shots["sim"]("get_app_container", "new-simulator", "app")


if __name__ == "__main__":
    unittest.main()
