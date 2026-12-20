"""Offline tests for the framing guide. No camera, OpenCV import or GUI."""

from collections import deque
import importlib.util
from pathlib import Path
import threading
import time
import unittest
from unittest.mock import Mock, patch


spec = importlib.util.spec_from_file_location(
    "preview", Path(__file__).with_name("preview.py")
)
guide = importlib.util.module_from_spec(spec)
spec.loader.exec_module(guide)


class PreviewTests(unittest.TestCase):
    def setUp(self):
        self.cv = Mock(CAP_DSHOW=700)
        self.camera = self.cv.VideoCapture.return_value
        self.camera.isOpened.return_value = True
        self.camera.read.return_value = (True, Mock(shape=(720, 1280, 3)))
        self.cv.cvtColor.return_value.tobytes.return_value = b"RGB"
        self.tk = Mock()
        self.window = self.tk.Tk.return_value
        self.configure = Mock()

    def run_preview(self):
        return guide.preview(self.cv, self.configure, self.tk, self.window)

    def test_requires_an_explicit_invocation(self):
        with patch.object(guide.sys, "platform", "win32"):
            for args in ([], ["preview"], ["--preview", "extra"]):
                with patch.object(guide.sys, "argv", ["preview.py", *args]):
                    self.assertEqual(guide.main(), 2)

    def test_shutdown_keys_and_close_button_during_slow_configuration(self):
        for key in ("<Escape>", "<KeyPress-t>", "<KeyPress-T>", "WM_DELETE_WINDOW"):
            self.window.reset_mock()
            self.camera.reset_mock()
            configuring = threading.Event()
            cancelled_during_setup = threading.Event()

            def configure(cv, cam, cancelled):
                configuring.set()
                limit = time.monotonic() + 1
                while not cancelled() and time.monotonic() < limit:
                    time.sleep(0.002)
                if cancelled():
                    cancelled_during_setup.set()

            def update():
                if configuring.is_set():
                    handlers = (
                        self.window.bind.call_args_list
                        + self.window.protocol.call_args_list
                    )
                    dict(c.args for c in handlers)[key]()

            self.window.update.side_effect = update
            self.configure.side_effect = configure
            self.assertEqual(self.run_preview(), 0)
            self.assertTrue(cancelled_during_setup.is_set())
            self.camera.read.assert_not_called()
            self.camera.release.assert_called_once()

    def test_headless_opencv_uses_one_tk_surface_and_times_out(self):
        # Simulate a blocked renderer while two seconds of raw frames arrive.
        drawing = threading.Event()
        caught_up = threading.Event()
        exited = threading.Event()
        elapsed = 0.0
        owner = threading.get_ident()
        threads = []
        displayed = []

        def read():
            nonlocal elapsed
            threads.append(threading.get_ident())
            n = len(threads)
            if n == 2 and not drawing.wait(1):
                raise RuntimeError()
            if n == 62:
                caught_up.set()
                exited.wait(1)
                return False, None
            elapsed = n / 30
            return True, n

        def render(cv, frame, fps, left):
            nonlocal elapsed
            self.assertEqual(owner, threading.get_ident())
            displayed.append((frame, fps))
            if frame == 1:
                drawing.set()
                self.assertTrue(caught_up.wait(1))
            else:
                elapsed = guide.SECONDS
            return Mock()

        self.camera.read.side_effect = read
        self.window.withdraw.side_effect = exited.set
        with patch.object(guide, "compose", render):
            result = guide.preview(
                self.cv, self.configure, self.tk, self.window, lambda: elapsed
            )
        self.assertEqual(result, 0)
        self.assertEqual([n for n, fps in displayed], [1, 61])
        self.assertAlmostEqual(displayed[-1][1], 30)
        self.assertNotIn(owner, threads)
        self.assertEqual(len(set(threads)), 1)
        self.cv.VideoCapture.assert_called_once_with(0, 700)
        self.assertEqual(self.configure.call_args.args, (self.cv, self.camera))
        self.assertTrue(self.configure.call_args.kwargs["cancelled"]())
        self.cv.imshow.assert_not_called()
        self.tk.PhotoImage.assert_called_once_with(master=self.window, format="PPM")
        surface = self.tk.PhotoImage.return_value
        self.assertEqual(surface.configure.call_count, 2)
        surface.configure.assert_called_with(data=b"P6\n832 596\n255\nRGB")
        self.camera.release.assert_called_once()

    def run_main(self):
        with (
            patch.object(guide.sys, "argv", ["preview.py", "--preview"]),
            patch.object(guide.sys, "platform", "win32"),
            patch.object(guide.sys, "path", []),
            patch.dict(
                guide.sys.modules,
                {"cv2": self.cv, "webcam": Mock(), "tkinter": self.tk},
            ),
            patch.object(guide.threading, "Timer"),
        ):
            return guide.main()

    def test_no_desktop_skips_camera(self):
        self.tk.Tk.side_effect = RuntimeError()
        self.assertEqual(self.run_main(), 2)
        self.cv.VideoCapture.assert_not_called()

    def test_display_failure_closes_window_and_camera(self):
        def read():
            time.sleep(0.003)
            return True, Mock()

        self.tk.PhotoImage.return_value.configure.side_effect = RuntimeError()
        self.camera.read.side_effect = read
        with patch.object(guide, "compose"):
            self.assertEqual(self.run_main(), 3)
        self.camera.release.assert_called_once()
        self.window.destroy.assert_called_once()

    def test_camera_failure_releases_the_device(self):
        self.camera.isOpened.return_value = False
        self.assertEqual(self.run_preview(), 3)
        self.camera.read.assert_not_called()
        self.camera.isOpened.return_value = True
        self.camera.read.return_value = (False, None)
        self.assertEqual(self.run_preview(), 3)
        self.camera.read.side_effect = RuntimeError()
        self.assertEqual(self.run_preview(), 3)
        self.assertEqual(self.camera.release.call_count, 3)

    def test_fps_tracks_cadence_and_forgets_old_intervals(self):
        times = deque()
        self.assertIsNone(guide.cadence(times, 0))
        for i in range(1, 61):
            rate = guide.cadence(times, i / 30)
        self.assertAlmostEqual(rate, 30)
        for i in range(1, 31):
            rate = guide.cadence(times, 2 + i / 15)
        self.assertAlmostEqual(rate, 15)

    def test_light_guidance_and_mirroring(self):
        self.assertIn("Add", guide.lighting(40)[0])
        self.assertIn("even", guide.lighting(120)[0])
        self.assertIn("glare", guide.lighting(230)[0])
        cv = self.cv
        cv.copyMakeBorder.return_value = unittest.mock.MagicMock()
        cv.mean.return_value = (130, 0, 0, 0)
        guide.compose(cv, Mock(shape=(480, 640, 3)), 23, 8)
        cv.flip.assert_called_once_with(cv.resize.return_value, 1)
        self.assertIn("23.0 FPS", [c.args[1] for c in cv.putText.call_args_list])
        cv.ellipse.assert_called()


if __name__ == "__main__":
    unittest.main()
