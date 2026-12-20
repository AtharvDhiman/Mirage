"""Offline tests for python -I -B tools/presage/test_webcam.py."""

import importlib.util
import io
from pathlib import Path
import struct
import sys
import threading
import unittest
from unittest.mock import Mock, call, patch

import numpy as np

spec = importlib.util.spec_from_file_location(
    "webcam", Path(__file__).with_name("webcam.py")
)
worker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(worker)


class PipeTests(unittest.TestCase):
    def setUp(self):
        self.output = io.BytesIO()
        self.cv = Mock(CAP_DSHOW=700, error=RuntimeError)
        self.cv.videoio_registry.getCameraBackends.return_value = (700,)
        self.camera = self.cv.VideoCapture.return_value
        self.camera.isOpened.return_value = True
        self.end = threading.Event()
        self.addCleanup(self.end.set)
        self.enterContext(patch.dict(sys.modules, {"cv2": self.cv}))

    def go(self):
        def begin():
            self.assertEqual(self.output.getvalue(), b"READY\n")
            self.cv.VideoCapture.assert_not_called()
            return b"G"

        return worker.run(iter_callbacks(begin, self.end.wait), self.output)

    def test_missing_dependency_or_backend(self):
        with patch.dict(sys.modules, {"cv2": None}):
            self.assertEqual(worker.run(Mock(), self.output), 2)
        self.cv.videoio_registry.hasBackend.return_value = False
        self.assertEqual(worker.run(Mock(), self.output), 2)
        self.assertEqual(self.output.getvalue(), b"")
        self.cv.VideoCapture.assert_not_called()

    def test_no_permission(self):
        for byte in (b"", b"X"):
            output = io.BytesIO()
            self.assertEqual(worker.run(lambda: byte, output), 0)
            self.assertEqual(output.getvalue(), b"READY\n")
        self.cv.VideoCapture.assert_not_called()

    def test_open_failure(self):
        self.camera.isOpened.return_value = False
        self.assertEqual(self.go(), 3)
        self.camera.read.assert_not_called()
        self.camera.release.assert_called_once()

    def test_each_frame_has_its_own_header_and_packed_bgr(self):
        pixels = np.zeros((241, 321, 3), dtype=np.uint8)
        pixels[:, :, :] = [9, 18, 27]
        self.camera.read.side_effect = [(True, pixels), (True, pixels), (False, None)]
        with patch.object(
            worker.time, "time_ns", side_effect=[1234999, 5678000, 6789000]
        ):
            self.assertEqual(self.go(), 5)
        self.cv.VideoCapture.assert_called_once_with(0, 700)
        self.camera.set.assert_has_calls(
            [
                call(self.cv.CAP_PROP_FRAME_WIDTH, 1280),
                call(self.cv.CAP_PROP_FRAME_HEIGHT, 720),
                call(self.cv.CAP_PROP_FPS, 30),
            ]
        )
        self.cv.resize.assert_not_called()
        body = bytes([9, 18, 27]) * (320 * 240)
        self.assertEqual(
            self.output.getvalue(),
            b"READY\n"
            + b"".join(struct.pack("<QII", t, 320, 240) + body for t in (1234, 5678)),
        )
        self.camera.release.assert_called_once()

    def test_downscale_preserves_ratio(self):
        frame = np.zeros((1080, 1440, 3), dtype=np.uint8)
        self.cv.resize.return_value = np.zeros((720, 960, 3), dtype=np.uint8)
        self.assertTrue(worker.send_frame(self.cv, self.output, frame, 99))
        self.cv.resize.assert_called_once_with(
            frame, (960, 720), interpolation=self.cv.INTER_AREA
        )
        self.assertEqual(self.output.tell(), 16 + 960 * 720 * 3)

    def test_invalid_frames_never_reach_output(self):
        for shape in [(240, 310, 3), (240, 320), (240, 320, 4), (240, 2400, 3)]:
            image = np.zeros(shape, dtype=np.uint8)
            self.assertFalse(worker.send_frame(self.cv, self.output, image, 0))
        self.camera.read.return_value = (True, None)
        self.assertEqual(self.go(), 4)
        self.assertEqual(self.output.getvalue(), b"READY\n")
        self.camera.release.assert_called_once()

    def test_eof_and_stop_break_blocked_driver(self):
        for stop in (b"", b"S"):
            entered, unblock = threading.Event(), threading.Event()

            def blocked():
                entered.set()
                return unblock.wait(2), None

            def disconnect():
                entered.wait(2)
                return stop

            self.camera.read.side_effect = blocked
            with patch.object(
                worker.os, "_exit", side_effect=lambda code: unblock.set()
            ) as abort:
                status = worker.run(
                    iter_callbacks(lambda: b"G", disconnect), io.BytesIO()
                )
                self.assertEqual(status, 0)
                abort.assert_called_once_with(0)
        self.assertEqual(self.camera.release.call_count, 2)

    def test_deadline_also_bounds_wait_for_parent(self):
        def expire():
            seconds, callback, args = timer.call_args.args
            self.assertLessEqual(seconds + 0.3, 88)
            callback(*args)
            return b""

        with (
            patch.object(worker.threading, "Timer") as timer,
            patch.object(worker.os, "_exit") as abort,
        ):
            self.assertEqual(worker.run(expire, self.output), 5)
            timer.return_value.start.assert_called_once()
            abort.assert_called_once_with(5)
        self.cv.VideoCapture.assert_not_called()


def iter_callbacks(*callbacks):
    steps = iter(callbacks)
    return lambda: next(steps)()


if __name__ == "__main__":
    unittest.main()
