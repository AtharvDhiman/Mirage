"""Serve Mirage Lens and its local, one-image VisionPsy2 reader on loopback."""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
import json
from pathlib import Path
import re
from threading import Lock
import warnings

from PIL import Image

if __package__:
    from .reader import read_card
else:
    from reader import read_card


ADDRESS = ("127.0.0.1", 4189)
HOST = f"{ADDRESS[0]}:{ADDRESS[1]}"
ORIGIN = f"http://{HOST}"
DIST = Path(__file__).resolve().parents[2] / "dist"
MAX_BYTES = 4 * 1024 * 1024
MAX_PIXELS = 8_000_000
FORMATS = {"image/png": "PNG", "image/jpeg": "JPEG"}
READING = Lock()

PUBLIC = {
    "/index.html": "text/html; charset=utf-8",
    "/mirage.svg": "image/svg+xml",
    "/Inter-LICENSE.txt": "text/plain; charset=utf-8",
    "/Manrope-LICENSE.txt": "text/plain; charset=utf-8",
    "/NOTICES.md": "text/plain; charset=utf-8",
}
ASSETS = {
    "js": "text/javascript; charset=utf-8",
    "css": "text/css; charset=utf-8",
    "woff2": "font/woff2",
    "png": "image/png",
}


def public_file(path):
    """Match the Vite output names directly, without decoding a URL into a path."""
    if path == "/":
        path = "/index.html"
    mime = PUBLIC.get(path)
    if not mime:
        match = re.fullmatch(r"/assets/[a-zA-Z0-9_-]{1,150}-[a-zA-Z0-9_-]{8}\.([a-z0-9]+)", path)
        if not match or match[1] not in ASSETS:
            return None
        mime = ASSETS[match[1]]
    file = DIST / path[1:]
    # Even a filename in the allowlist may point through a link or junction.
    if file.resolve() != file:
        return None
    return file, mime


def validate_image(data, expected):
    """Enforce the transport's stricter limits before handing bytes to the model."""
    with warnings.catch_warnings():
        warnings.simplefilter("error", Image.DecompressionBombWarning)
        try:
            with Image.open(BytesIO(data), formats=(expected,)) as image:
                if image.width * image.height > MAX_PIXELS:
                    return 413
                if image.format != expected or getattr(image, "is_animated", False):
                    return 415
                image.verify()
            # JPEG verify() alone can accept a partial stream. Check decoding, too.
            with Image.open(BytesIO(data), formats=(expected,)) as image:
                image.load()
        except (Image.DecompressionBombError, Image.DecompressionBombWarning):
            return 413
        except (OSError, ValueError, SyntaxError):
            return 415
    return None


class Server(ThreadingHTTPServer):
    def handle_error(self, request, client_address):
        # Neither client disconnects nor exceptions should print request details.
        pass


class Handler(BaseHTTPRequestHandler):
    timeout = 15

    def log_message(self, *args):
        pass

    def respond(self, status, body, mime="application/json; charset=utf-8"):
        self.close_connection = True
        if not isinstance(body, bytes):
            body = json.dumps(body, allow_nan=False).encode("utf-8")
        self.send_response_only(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Connection", "close")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def send_error(self, code, message=None, explain=None):
        # Never reflect raw URLs, filenames, model exceptions or invalid headers.
        self.respond(code, {"error": self.responses.get(code, ("Request failed",))[0]})

    def parse_request(self):
        if not super().parse_request():
            return False
        if self.headers.get_all("Host") != [HOST]:
            self.send_error(403)
            return False
        if self.requestline.split()[1] != self.path:
            self.send_error(400)
            return False
        return True

    def do_GET(self):
        try:
            resource = public_file(self.path)
            if not resource:
                return self.send_error(404)
            file, mime = resource
            body = file.read_bytes()
        except (OSError, RuntimeError):
            return self.send_error(404)
        self.respond(200, body, mime)

    do_HEAD = do_GET

    def do_POST(self):
        if self.path != "/read":
            return self.send_error(404)
        if (self.headers.get_all("Origin") != [ORIGIN]
                or self.headers.get_all("X-Mirage-Lens") != ["1"]):
            return self.send_error(403)
        if "Transfer-Encoding" in self.headers or "Content-Encoding" in self.headers:
            return self.send_error(400)
        types = self.headers.get_all("Content-Type", [])
        if len(types) != 1 or types[0] not in FORMATS:
            return self.send_error(415)
        sizes = self.headers.get_all("Content-Length", [])
        if not sizes:
            return self.send_error(411)
        if len(sizes) != 1 or not re.fullmatch(r"[0-9]+", sizes[0]):
            return self.send_error(400)
        if len(sizes[0]) > 7 or int(sizes[0]) > MAX_BYTES:
            return self.send_error(413)
        size = int(sizes[0])
        if not size:
            return self.send_error(400)
        # Reject simultaneous work before reading, decoding or queuing any images.
        if not READING.acquire(blocking=False):
            return self.send_error(429)
        try:
            data = self.rfile.read(size)
            if len(data) != size:
                return self.send_error(400)
            problem = validate_image(data, FORMATS[types[0]])
            if problem:
                return self.send_error(problem)
            result = read_card(data)
        except TimeoutError:
            return self.send_error(408)
        except ValueError:
            return self.send_error(422)
        except Exception:
            return self.send_error(503)
        finally:
            READING.release()
        self.respond(200, result)


if __name__ == "__main__":
    import argparse
    import webbrowser

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--open", action="store_true", help="Open Lens in the default browser.")
    args = parser.parse_args()
    if not (DIST / "index.html").is_file():
        raise SystemExit("Build the site with npm run build before starting Mirage Lens.")
    with Server(ADDRESS, Handler) as server:
        print(f"Mirage Lens on {ORIGIN}/  |  Ctrl+C to stop", flush=True)
        if args.open:
            webbrowser.open(ORIGIN + "/#/lens")
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
