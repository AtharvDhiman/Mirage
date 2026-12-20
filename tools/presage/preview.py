"""Opt-in, local camera framing guide. No SDK, recording or network."""

from collections import deque
from math import ceil
import os
from pathlib import Path
import sys
import threading
import time


TITLE = "Mirage Pulse   |   Camera framing only"
SECONDS = 30
WIDTH, HEIGHT = 832, 468
HEADER, FOOTER = 56, 72
PPM_HEADER = f"P6\n{WIDTH} {HEIGHT + HEADER + FOOTER}\n255\n".encode("ascii")
# OpenCV colors are BGR.
INK, PAPER = (34, 30, 30), (243, 239, 241)
ICE, PEACH = (243, 220, 184), (159, 198, 244)


def cadence(times, now):
    """Time actual reads instead of trusting the driver's requested FPS."""
    times.append(now)
    while times[0] < now - 2:
        times.popleft()
    span = now - times[0]
    return (len(times) - 1) / span if span >= 1 else None


def lighting(level):
    if level < 65:
        return "Add soft light in front of you", PEACH
    if level > 208:
        return "Reduce glare on your face", PEACH
    return "Keep light even on your face", ICE


def compose(cv, frame, fps, left):
    # Keep the full field visible, including the sides of a 4:3 camera.
    h, w = frame.shape[:2]
    scale = min(WIDTH / w, HEIGHT / h)
    w, h = round(w * scale), round(h * scale)
    x, y = (WIDTH - w) // 2, (HEIGHT - h) // 2
    view = cv.resize(frame, (w, h), interpolation=cv.INTER_AREA)
    sheet = cv.copyMakeBorder(
        cv.flip(view, 1),
        HEADER + y,
        FOOTER + HEIGHT - h - y,
        x,
        WIDTH - w - x,
        cv.BORDER_CONSTANT,
        value=INK,
    )
    cx, cy = WIDTH // 2, HEADER + y + round(h * 0.38)
    radius = max(1, min(h // 5, w // 6))
    mid = radius // 2
    region = sheet[cy - mid : cy + mid, cx - mid : cx + mid]
    level = cv.mean(cv.cvtColor(region, cv.COLOR_BGR2GRAY))[0]

    def label(message, point, color=PAPER, size=0.54):
        cv.putText(
            sheet, message, point, cv.FONT_HERSHEY_SIMPLEX, size, color, 1, cv.LINE_AA
        )

    # A dark keyline keeps the positioning guide readable against light walls.
    for color, thickness in ((INK, 4), (ICE, 2)):
        cv.ellipse(
            sheet,
            (cx, cy),
            (radius, int(radius * 1.31)),
            0,
            0,
            360,
            color,
            thickness,
            cv.LINE_AA,
        )
        for side, start in ((-1, 180), (1, 270)):
            corner = (cx + side * radius, cy + 2 * radius)
            cv.ellipse(
                sheet,
                corner,
                (radius, radius // 2),
                0,
                start,
                start + 90,
                color,
                thickness,
                cv.LINE_AA,
            )
            cv.line(
                sheet,
                (corner[0], cy + 2 * radius - radius // 2),
                (cx + side * (radius // 2), cy + int(radius * 1.31)),
                color,
                thickness,
                cv.LINE_AA,
            )

    label("MIRAGE  /  PULSE", (22, 34), PEACH, 0.62)
    label("CAMERA FRAMING ONLY", (240, 34), ICE)
    label("Esc or T to finish", (549, 34))
    label(f"{ceil(left):02d}s", (772, 34), PEACH)
    bottom = HEADER + HEIGHT
    cv.line(sheet, (0, bottom), (round(WIDTH * left / SECONDS), bottom), PEACH, 2)
    label(
        "Center your face and both shoulders. Keep others out of view.",
        (22, bottom + 28),
    )
    cue, tint = lighting(level)
    label(cue, (22, bottom + 55), tint)
    rate = "Checking FPS" if fps is None else f"{fps:.1f} FPS"
    label(
        rate, (664, bottom + 28), PEACH if fps is not None and fps < 25 else ICE, 0.62
    )
    label("Target 30 FPS", (664, bottom + 55), PAPER, 0.48)
    return sheet


def acquire(cv, configure, latest, cancelled, now):
    """Keep the DirectShow handle on one thread, independent of Tk and PPM."""
    if cancelled():
        return
    cam = cv.VideoCapture(0, cv.CAP_DSHOW)
    times = deque(maxlen=512)
    try:
        if not cam.isOpened():
            raise RuntimeError("Camera unavailable")
        if not cancelled():
            configure(cv, cam, cancelled=cancelled)
        while not cancelled():
            ok, frame = cam.read()
            stamp = now()
            if cancelled():
                break
            if not ok or frame is None:
                raise RuntimeError("Camera stopped")
            latest.append((frame, cadence(times, stamp)))
    finally:
        cam.release()


def preview(cv, configure, tk, window, now=time.monotonic):
    end = now() + SECONDS
    stopped, failed = threading.Event(), threading.Event()
    # deque append/pop are thread-safe. A slow display can never queue old frames.
    latest = deque(maxlen=1)

    def cancelled():
        return stopped.is_set() or now() >= end

    def close(_event=None):
        stopped.set()

    def camera_worker():
        try:
            acquire(cv, configure, latest, cancelled, now)
        except Exception:
            if not cancelled():
                failed.set()
        finally:
            stopped.set()

    window.title(TITLE)
    window.resizable(False, False)
    window.protocol("WM_DELETE_WINDOW", close)
    for key in ("<Escape>", "<KeyPress-t>", "<KeyPress-T>"):
        window.bind(key, close)
    # Use Tk for display even when OpenCV was built without HighGUI.
    # A single in-memory PPM surface is refreshed in place on every frame.
    surface = tk.PhotoImage(master=window, format="PPM")
    panel = tk.Label(
        window,
        image=surface,
        borderwidth=0,
        width=WIDTH,
        height=HEADER + HEIGHT + FOOTER,
        bg="#1e1e22",
        fg="#b8dcf3",
        text="Checking camera speed...   Press Esc to close.",
        compound="center",
    )
    panel.pack()
    window.update()
    if cancelled():
        return 0
    worker = threading.Thread(target=camera_worker, daemon=True)
    worker.start()
    next_draw = 0
    try:
        while not cancelled():
            window.update()
            if cancelled():
                break
            stamp = now()
            if not latest or stamp < next_draw:
                stopped.wait(0.008)
                continue
            if not next_draw:
                panel.configure(text="")
            # Bound preview work independently of the measured camera rate.
            next_draw = stamp + 0.05
            frame, fps = latest.pop()
            sheet = compose(cv, frame, fps, end - stamp)
            pixels = cv.cvtColor(sheet, cv.COLOR_BGR2RGB).tobytes()
            surface.configure(data=PPM_HEADER + pixels)
    finally:
        stopped.set()
        window.withdraw()
        worker.join(timeout=0.5)
    return 3 if failed.is_set() else 0


def main():
    if sys.platform != "win32" or sys.argv[1:] != ["--preview"]:
        return 2
    try:
        import tkinter as tk
        import cv2 as cv

        sys.path.insert(0, str(Path(__file__).resolve().parent))
        from webcam import configure_camera

        if not cv.videoio_registry.hasBackend(cv.CAP_DSHOW):
            return 2
        window = tk.Tk()
    except Exception:
        return 2

    # Last resort if a native driver call never returns. Windows reclaims
    # camera handles when this dedicated, short-lived helper exits.
    guard = threading.Timer(SECONDS + 1, os._exit, (3,))
    guard.daemon = True
    guard.start()
    try:
        return preview(cv, configure_camera, tk, window)
    except Exception:
        return 3
    finally:
        window.destroy()
        guard.cancel()


if __name__ == "__main__":
    raise SystemExit(main())
