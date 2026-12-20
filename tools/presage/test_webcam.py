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
        self.speed = self.enterContext(
            patch.object(worker, "measure_fps", return_value=30)
        )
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

    def test_slow_real_reads_retry_same_size_with_mjpg(self):
        self.camera.get.return_value = 30.0
        self.speed.side_effect = (15, 30)
        worker.configure_camera(self.cv, self.camera)
        self.cv.VideoWriter_fourcc.assert_called_once_with("M", "J", "P", "G")
        self.camera.set.assert_any_call(
            self.cv.CAP_PROP_FOURCC, self.cv.VideoWriter_fourcc.return_value
        )
        self.assertEqual(self.camera.set.call_count, 7)
        self.camera.get.assert_not_called()

    def test_480p_only_if_hd_slow_and_actual_cadence_recovers(self):
        self.speed.side_effect = (15, 18, 29)
        worker.configure_camera(self.cv, self.camera)
        self.camera.set.assert_called_with(self.cv.CAP_PROP_FRAME_HEIGHT, 480)
        self.assertEqual(self.speed.call_count, 3)

    def test_slow_everywhere_restores_better_hd_mode(self):
        self.speed.side_effect = (15, 19, 15)
        worker.configure_camera(self.cv, self.camera)
        self.camera.set.assert_called_with(self.cv.CAP_PROP_FRAME_HEIGHT, 720)
        self.assertEqual(self.camera.set.call_count, 14)

    def test_unsupported_codec_does_not_end_capture(self):
        def settings(prop, value):
            if prop == self.cv.CAP_PROP_FOURCC:
                raise self.cv.error()
            return True

        self.camera.set.side_effect = settings
        self.speed.side_effect = (15, 30)
        worker.configure_camera(self.cv, self.camera)
        self.camera.set.assert_called_with(self.cv.CAP_PROP_FRAME_HEIGHT, 480)

    def test_cancellation_during_probing_stops_negotiation(self):
        self.speed.side_effect = lambda cam, cancelled: self.end.set() or 0
        worker.configure_camera(self.cv, self.camera, self.end.is_set)
        self.assertEqual(self.camera.set.call_count, 3)

    def test_normal_rate_keeps_camera_format(self):
        worker.configure_camera(self.cv, self.camera)
        self.assertEqual(self.camera.set.call_count, 3)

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
                call(self.cv.CAP_PROP_FPS, 30),
                call(self.cv.CAP_PROP_FRAME_WIDTH, 1280),
                call(self.cv.CAP_PROP_FRAME_HEIGHT, 720),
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


class CadenceTests(unittest.TestCase):
    def test_actual_cadence_with_slow_startup(self):
        for rate in (15, 25, 30):
            camera = Mock()
            camera.read.return_value = (True, object())
            times = iter(n / rate for n in range(60))
            self.assertAlmostEqual(
                worker.measure_fps(camera, lambda: False, times.__next__), rate
            )
            self.assertLess(camera.read.call_count, 40)

    def test_probe_respects_stop_and_read_failure(self):
        camera = Mock()
        self.assertEqual(worker.measure_fps(camera, lambda: True), 0)
        camera.read.assert_not_called()
        camera.read.return_value = (False, None)
        self.assertEqual(worker.measure_fps(camera, lambda: False), 0)
        camera.read.assert_called_once()


def iter_callbacks(*callbacks):
    steps = iter(callbacks)
    return lambda: next(steps)()


if __name__ == "__main__":
    unittest.main()
