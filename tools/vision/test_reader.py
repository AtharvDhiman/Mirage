"""Small offline checks for the extraction boundary. No model download needed."""

from contextlib import redirect_stdout
from io import StringIO
import json
import sys
import unittest
from unittest.mock import patch

from PIL import Image

if __package__:
    from . import reader
    from .reader import HERE, parse_answer, read_card
else:
    import reader
    from reader import HERE, parse_answer, read_card


class ReaderTests(unittest.TestCase):
    def test_recorded_answers(self):
        samples = json.loads((HERE / "results.json").read_text(encoding="utf-8"))
        for key, record in samples.items():
            with self.subTest(key):
                self.assertEqual(parse_answer(record["raw"]), record)
        self.assertIsNone(samples["covered"]["net"])

    def test_other_values_and_original_answer(self):
        raw = '  {"strategy":"Harbor","net":"−$17.93","filled":"0","total":9}\n'
        self.assertEqual(
            parse_answer(raw),
            {
                "strategy": "Harbor",
                "net": "-17.93",
                "filled": 0,
                "total": 9,
                "raw": raw,
            },
        )

    def test_never_supply_an_implicit_sign(self):
        for amount in ("$6.78", "??", 15, 0.23, "-$0.3", "+$1.22 or -$3.99"):
            self.assertIsNone(parse_answer(json.dumps({"net": amount}))["net"])

    def test_invalid_payloads_need_review(self):
        for raw in (
            "bad answer",
            "null",
            "[]",
            '{"strategy":"Unknown","filled":8,"total":2}',
            '{"strategy":null,"filled":true,"total":0}',
        ):
            self.assertEqual(
                parse_answer(raw),
                dict.fromkeys(("strategy", "net", "filled", "total")) | {"raw": raw},
            )

    def test_rejects_bad_images_before_loading_weights(self):
        for data in (b"", b"not a PNG", bytes(8 * 1024 * 1024 + 1)):
            with self.assertRaises(ValueError):
                read_card(data)

    def test_hidden_rgb_and_metadata_do_not_enter_the_model_image(self):
        with Image.new("RGBA", (48, 32), (255, 0, 0, 0)) as source:
            source.info["comment"] = "unrelated text"
            source.putpixel((1, 1), (0, 255, 0, 0))
            source.putpixel((2, 2), (42, 51, 77, 255))
            image = reader.visible_image(source)
        self.assertEqual(image.mode, "RGB")
        self.assertEqual(image.info, {})
        self.assertEqual(image.getpixel((0, 0)), (18, 18, 20))
        self.assertEqual(image.getpixel((1, 1)), (18, 18, 20))
        self.assertEqual(image.getpixel((2, 2)), (42, 51, 77))

    def test_quality_flags_on_controlled_cards(self):
        expected = {
            "flash": [],
            "harbor": [],
            "covered": [],
            "reversed": [],
            "ticket": [],
            "blurred": ["blur", "low-resolution"],
            "clipped": ["edge"],
        }
        for name, flags in expected.items():
            with self.subTest(name), Image.open(HERE / "examples" / f"{name}.png") as card:
                self.assertEqual(reader.quality_flags(reader.visible_image(card)), flags)
        with Image.new("RGB", (420, 240), "#aaaaaa") as blank:
            self.assertIn("low-contrast", reader.quality_flags(blank))

    def test_cli_default_set_and_all_layouts(self):
        original = {"covered", "flash", "harbor"}
        all_cards = original | {"reversed", "ticket", "blurred", "clipped"}
        for args, names in (([], original), (["--all"], all_cards)):
            output = StringIO()
            with (
                self.subTest(args),
                patch.object(sys, "argv", ["reader.py", *args]),
                patch.object(reader, "read_card", return_value={}) as read,
                redirect_stdout(output),
            ):
                reader.main()
                self.assertEqual(set(json.loads(output.getvalue())), names)
                self.assertEqual(read.call_count, len(names))


if __name__ == "__main__":
    unittest.main()
