"""Local DirectShow frame pipe. The parent grants access with one G byte."""

import os
import struct
import threading
import time


def measure_fps(camera, cancelled, now=time.monotonic):
    """Discard startup frames and time actual reads. No probe image is forwarded."""
    start = None
    for index in range(64):
        if cancelled():
            return 0
        ok, frame = camera.read()
        if not ok or frame is None:
            return 0
        if index < 3:
            continue
        stamp = now()
        if start is None:
            start = stamp
        elif stamp - start >= 0.85:
            return (index - 3) / (stamp - start)
    return 0


def configure_camera(cv, camera, cancelled=lambda: False):
    """Choose one mode before the first packet, using the same probe in preview."""
    # DirectShow can report 30 FPS while delivering only 15 in the current
    # format. Never switch size mid-round or duplicate slow frames.
    hd = (1280, 720, None)
    best, fastest = hd, 0

    def apply(mode):
        width, height, codec = mode
        camera.set(cv.CAP_PROP_FPS, 30)
        if codec is not None and not camera.set(cv.CAP_PROP_FOURCC, codec):
            return False
        camera.set(cv.CAP_PROP_FRAME_WIDTH, width)
        camera.set(cv.CAP_PROP_FRAME_HEIGHT, height)
        return True

    for mode in (hd, (1280, 720, cv.VideoWriter_fourcc(*"MJPG")), (640, 480, None)):
        if cancelled():
            return
        try:
            if not apply(mode):
                continue
            rate = measure_fps(camera, cancelled)
        except cv.error:
            continue
        if rate >= 24.5 or cancelled():
            return
        if mode[1] == 720 and rate > fastest:
            best, fastest = mode, rate
    # If every mode is slow, keep the better HD mode for the lighting guide.
    if not cancelled():
        apply(best)


def send_frame(cv, output, image, captured):
    if (
        image is None
        or image.ndim != 3
        or image.shape[2] != 3
        or image.dtype != "uint8"
    ):
        return False
    h, w = image.shape[:2]
    if w < 320 or h < 240:
        return False
    scale = min(1, 1280 / w, 720 / h)
    width = min(w // 2, round(w * scale / 2)) * 2
    height = min(h // 2, round(h * scale / 2)) * 2
    if width < 320 or height < 240:
        return False
    if scale < 1:
        image = cv.resize(image, (width, height), interpolation=cv.INTER_AREA)
    else:
        image = image[:height, :width]
    if not image.flags.c_contiguous:
        image = image.copy()
    output.write(struct.pack("<QII", captured, width, height))
    output.write(memoryview(image).cast("B"))
    output.flush()
    return True


def capture(cv, output, stop):
    code = 3
    camera = None
    try:
        if stop.is_set():
            return 0
        camera = cv.VideoCapture(0, cv.CAP_DSHOW)
        if not camera.isOpened():
            return 3
        configure_camera(cv, camera, cancelled=stop.is_set)
        while not stop.is_set():
            code = 5
            ok, image = camera.read()
            captured = time.time_ns() // 1000
            if stop.is_set():
                break
            if not ok:
                return 5
            code = 4
            if not send_frame(cv, output, image, captured):
                return 4
        return 0
    except cv.error:
        return code
    finally:
        if camera is not None:
            camera.release()


def run(read_byte, output):
    stop = threading.Event()
    done = threading.Event()
    end_code = 0

    def halt(code):
        nonlocal end_code
        end_code = max(code, end_code)
        stop.set()
        # Keep release on the capture thread. If native I/O hangs, terminate
        # this worker so Windows reclaims the handle without a second reader.
        if not done.wait(0.3):
            os._exit(code)

    def watch_parent():
        try:
            read_byte()  # Any byte or EOF after G ends capture.
        except OSError:
            pass  # A broken parent pipe ends capture too.
        halt(0)

    deadline = threading.Timer(87.6, halt, (5,))
    deadline.daemon = True
    deadline.start()
    try:
        try:
            import cv2 as cv

            registry = cv.videoio_registry
            if (
                cv.CAP_DSHOW not in registry.getCameraBackends()
                or not registry.hasBackend(cv.CAP_DSHOW)
            ):
                return 2
        except Exception:
            # An unavailable backend can raise a native cv2.error during discovery.
            return 2
        if stop.is_set():
            return end_code
        output.write(b"READY\n")
        output.flush()
        if read_byte() != b"G" or stop.is_set():
            return end_code
        threading.Thread(target=watch_parent, daemon=True).start()
        return capture(cv, output, stop) or end_code
    except OSError:
        return 5
    finally:
        deadline.cancel()
        done.set()


if __name__ == "__main__":
    import msvcrt

    # Reserve a binary descriptor for packets before loading native libraries.
    channel = os.dup(1)
    os.dup2(2, 1)
    for fd in (0, channel):
        msvcrt.setmode(fd, os.O_BINARY)
    with os.fdopen(channel, "wb") as sink:
        raise SystemExit(run(lambda: os.read(0, 1), sink))
