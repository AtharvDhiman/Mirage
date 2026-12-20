"""Small offline checks for the extraction boundary. No model download needed."""

import json
import unittest

if __package__:
    from .reader import HERE, parse_answer, read_card
else:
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


if __name__ == "__main__":
    unittest.main()
