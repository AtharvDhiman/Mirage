"""Loopback integration checks. All inference calls use a fake reader."""

from concurrent.futures import ThreadPoolExecutor
from contextlib import redirect_stderr, redirect_stdout
from http.client import HTTPConnection
from io import BytesIO, StringIO
import json
from pathlib import Path
from threading import Event, Thread
import unittest
from unittest.mock import patch

from PIL import Image

if __package__:
    from . import serve
else:
    import serve


ANSWER = {"strategy": "Flash", "net": "-2.00", "filled": None, "total": 100, "raw": "Unclear"}
HEADERS = {
    "Host": "127.0.0.1:4189",
    "Origin": "http://127.0.0.1:4189",
    "X-Mirage-Lens": "1",
    "Content-Type": "image/png",
}


def image(kind="PNG", size=(96, 48)):
    stream = BytesIO()
    with Image.new("L", size, color=95) as img:
        img.save(stream, format=kind)
    return stream.getvalue()


PNG = image()
JPEG = image("JPEG")


class ServerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # A random port keeps a developer's running reader completely separate.
        cls.app = serve.Server(("127.0.0.1", 0), serve.Handler)
        cls.thread = Thread(target=cls.app.serve_forever, kwargs={"poll_interval": 0.05})
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.app.shutdown()
        cls.thread.join()
        cls.app.server_close()

    def setUp(self):
        stub = patch.object(serve, "read_card", return_value=ANSWER)
        self.fake = stub.start()
        self.addCleanup(stub.stop)

    def request(self, method="POST", path="/read", data=PNG, headers=None):
        connection = HTTPConnection(*self.app.server_address, timeout=5)
        if headers is None:
            headers = HEADERS
        try:
            connection.putrequest(method, path, skip_host=True)
            for name, value in headers.items():
                for item in (value if isinstance(value, list) else [value]):
                    if item is not None:
                        connection.putheader(name, item)
            if data is not None and "Content-Length" not in headers:
                connection.putheader("Content-Length", len(data))
            connection.endheaders(data)
            response = connection.getresponse()
            content = response.read()
            self.assertEqual(response.getheader("Cache-Control"), "no-store")
            self.assertIsNone(response.getheader("Access-Control-Allow-Origin"))
            self.assertEqual(response.getheader("X-Content-Type-Options"), "nosniff")
            return response.status, content, response.getheader("Content-Type")
        finally:
            connection.close()

    def test_static_files_allow_only_public_build_paths(self):
        # No build or real file reads are needed for these routing checks.
        with patch.object(Path, "read_bytes", return_value=b"fixture") as load:
            for path, kind in [
                ("/", "text/html"),
                ("/index.html", "text/html"),
                ("/mirage.svg", "image/svg+xml"),
                ("/assets/index-ab_CD123.js", "text/javascript"),
                ("/assets/index-Aaa5555_.css", "text/css"),
                ("/assets/flash-12-12345678.png", "image/png"),
                ("/assets/exo-2-latin-wght-normal-CQ1lLIdm.woff2", "font/woff2"),
            ]:
                with self.subTest(path=path):
                    status, body, mime = self.request("GET", path, None, {"Host": serve.HOST})
                    self.assertEqual((status, body), (200, b"fixture"))
                    self.assertTrue(mime.startswith(kind))
            load.reset_mock()
            for path in [
                "/read", "/Mirage.html", "/.env", "/assets/index.js", "/assets/../index.html",
                "/assets/%2e%2e/index.html", "/assets/x-abcdefgh.js.map", "/assets/a/b-12345678.js",
                "/assets/card-12345678.html", "/assets/card-12345678.png:stream", "/reader.py",
            ]:
                with self.subTest(path=path):
                    self.assertEqual(self.request("GET", path, None)[0], 404)
            load.assert_not_called()
        self.fake.assert_not_called()

    def test_canonical_host_and_same_origin_token(self):
        for name, value in [
            ("Host", None), ("Host", "localhost:4189"), ("Host", [serve.HOST, serve.HOST]),
            ("Origin", None), ("Origin", "null"), ("Origin", "http://127.0.0.1:4190"),
            ("Origin", [serve.ORIGIN, serve.ORIGIN]), ("X-Mirage-Lens", None),
            ("X-Mirage-Lens", "0"), ("X-Mirage-Lens", ["1", "1"]),
        ]:
            with self.subTest(name=name, value=value):
                self.assertEqual(self.request(headers={**HEADERS, name: value})[0], 403)
        self.assertEqual(self.request("GET", "/", None, {"Host": "localhost:4189"})[0], 403)
        self.assertEqual(self.request(path="/read?name=file")[0], 404)
        self.assertGreaterEqual(self.request("OPTIONS", "/read", None)[0], 400)
        self.fake.assert_not_called()

    def test_framing_and_type_limits(self):
        for name, value, code in [
            ("Content-Type", None, 415),
            ("Content-Type", "multipart/form-data", 415),
            ("Content-Type", ["image/png", "image/jpeg"], 415),
            ("Transfer-Encoding", "chunked", 400),
            ("Content-Encoding", "gzip", 400),
            ("Content-Length", None, 411),
            ("Content-Length", ["10", "10"], 400),
            ("Content-Length", "0", 400),
            ("Content-Length", "-1", 400),
            ("Content-Length", str(4 * 1024 * 1024 + 1), 413),
        ]:
            with self.subTest(name=name, value=value):
                self.assertEqual(self.request(headers={**HEADERS, name: value})[0], code)
        self.fake.assert_not_called()

    def test_image_bytes_decoded_before_inference(self):
        for data, mime in [(b"bad image", "image/png"), (JPEG, "image/png"),
                           (PNG, "image/jpeg"), (JPEG[:-20], "image/jpeg"), (PNG[:30], "image/png")]:
            with self.subTest(mime=mime, size=len(data)):
                status, _, _ = self.request(data=data, headers={**HEADERS, "Content-Type": mime})
                self.assertEqual(status, 415)
        self.assertEqual(self.request(data=image(size=(4000, 2001)))[0], 413)
        self.fake.assert_not_called()

    def test_both_formats_preserve_null_fields(self):
        for data, mime in [(JPEG, "image/jpeg"), (PNG, "image/png")]:
            with self.subTest(mime=mime):
                status, content, content_type = self.request(
                    data=data, headers={**HEADERS, "Content-Type": mime}
                )
                self.assertEqual(status, 200)
                self.assertTrue(content_type.startswith("application/json"))
                self.assertEqual(json.loads(content), ANSWER)
                self.fake.assert_called_with(data)

    def test_errors_are_private_and_release_the_lock(self):
        out = StringIO()
        with redirect_stderr(out), redirect_stdout(out):
            for failure, expected in [(ValueError, 422), (FileNotFoundError, 503), (RuntimeError, 503)]:
                self.fake.side_effect = failure("private diagnostic")
                status, content, _ = self.request()
                self.assertEqual(status, expected)
                self.assertNotIn(b"private diagnostic", content)
            self.fake.side_effect = None
            self.assertEqual(self.request()[0], 200)
        self.assertEqual(out.getvalue(), "")

    def test_busy_reader_rejects_instead_of_queuing_uploads(self):
        started, release = Event(), Event()

        def hold(_):
            started.set()
            release.wait(4)
            return ANSWER

        self.fake.side_effect = hold
        with ThreadPoolExecutor(max_workers=1) as pool:
            pending = pool.submit(self.request)
            try:
                self.assertTrue(started.wait(2))
                self.assertEqual(self.request()[0], 429)
                self.fake.assert_called_once_with(PNG)
            finally:
                release.set()
            self.assertEqual(pending.result()[0], 200)


if __name__ == "__main__":
    unittest.main()
