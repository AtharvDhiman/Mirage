"""Read one fictional Mirage scoreboard locally with the public QVAC checkpoint."""

import argparse
import io
import json
import os
from functools import lru_cache
from pathlib import Path
import re
from threading import Lock

MODEL_ID = "qvac/VisionPsy2-850M"
REVISION = "f394118eec4441c9a3f3e282402778f550ca8241"
HERE = Path(__file__).resolve().parent
MODEL_DIR = HERE.parents[1] / ".tmp" / "vision-model" / REVISION
PROMPT = (
    "Transcribe the scoreboard. Return only a JSON object with keys "
    "strategy (name), net (signed dollar amount including the sign), "
    "filled (integer), total (total followers as an integer). "
    "Use null for any hidden or unreadable value. Do not guess."
)
LOCK = Lock()


def _amount(value):
    if not isinstance(value, str):
        return None
    compact = value.strip().replace("−", "-")
    m = re.fullmatch(r"([+-]) *\$? *([0-9]{1,10}\.[0-9]{2})", compact)
    if m is None:
        return None
    return m[1] + m[2]


def _count(value):
    if type(value) in (str, int) and re.fullmatch(r"[0-9]{1,5}", str(value)):
        number = int(value)
        return number if number <= 10_000 else None
    return None


def parse_answer(raw: str) -> dict:
    """Preserve the decoded answer even if it contains no usable fields."""
    text = raw.strip()
    fenced = re.fullmatch(r"```(?:json)?\s*(.*?)\s*```", text, re.S | re.I)
    try:
        record = json.loads(fenced[1] if fenced else text)
    except (ValueError, RecursionError):
        record = {}
    if not isinstance(record, dict):
        record = {}
    name = record.get("strategy")
    total = _count(record.get("total")) or None
    filled = _count(record.get("filled"))
    if total and filled is not None and filled > total:
        filled, total = None, None
    return {
        "strategy": name if name in ("Flash", "Harbor") else None,
        "net": _amount(record.get("net")),
        "filled": filled,
        "total": total,
        "raw": raw,
    }


@lru_cache(maxsize=1)
def _engine():
    if not (MODEL_DIR / "model.safetensors").is_file():
        raise FileNotFoundError(
            "Run reader.py --download to install the pinned QVAC checkpoint."
        )
    os.environ["HF_HUB_OFFLINE"] = "1"
    os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
    os.environ["HF_HUB_DISABLE_PROGRESS_BARS"] = "1"
    import torch
    from transformers import AutoModelForImageTextToText, AutoProcessor

    device = "cuda" if torch.cuda.is_available() else "cpu"
    dtype = torch.float32
    if device == "cuda":
        dtype = (
            torch.bfloat16
            if torch.cuda.is_bf16_supported(including_emulation=False)
            else torch.float16
        )
    else:
        torch.set_num_threads(min(torch.get_num_threads(), 4))
    processor = AutoProcessor.from_pretrained(MODEL_DIR, local_files_only=True)
    model = (
        AutoModelForImageTextToText.from_pretrained(
            MODEL_DIR, local_files_only=True, dtype=dtype, use_safetensors=True
        )
        .to(device)
        .eval()
    )
    return torch, processor, model


def visible_image(source):
    """Flatten the same background as the browser. Discard hidden RGB and metadata."""
    from PIL import Image, ImageOps

    layer = ImageOps.exif_transpose(source).convert("RGBA")
    image = Image.new("RGB", layer.size, "#121214")
    image.paste(layer, mask=layer.getchannel("A"))
    image.thumbnail((960, 960), Image.Resampling.LANCZOS)
    return image


def quality_flags(image):
    """Review cues only. Avoid interpreting a sharp border as a readable value."""
    import numpy as np

    g = np.asarray(image.convert("L"), dtype=np.int32)
    detail = (4 * g[1:-1, 1:-1] - g[1:-1, 2:] - g[1:-1, :-2]
              - g[2:, 1:-1] - g[:-2, 1:-1])
    strips = [g[1, 10:-10], g[-2, 10:-10], g[10:-10, 1], g[10:-10, -2]]
    edge = sum(np.count_nonzero(abs(line[2:] - line[:-2]) > 40) for line in strips)
    issues = []
    if np.mean(detail ** 2) < 65:
        issues.append("blur")
    if image.width < 400 or image.height < 200:
        issues.append("low-resolution")
    if edge >= 3:
        issues.append("edge")
    if np.ptp(g) < 65:
        issues.append("low-contrast")
    return issues


def read_card(image_bytes: bytes) -> dict:
    """Accept one limited-size still image. No paths, URLs or metadata enter the prompt."""
    from PIL import Image

    if not image_bytes or len(image_bytes) > 8 * 1024 * 1024:
        raise ValueError("Choose a single image up to 8 MiB.")
    try:
        with Image.open(
            io.BytesIO(image_bytes), formats=("PNG", "JPEG", "WEBP")
        ) as source:
            if (
                source.width * source.height > 12_000_000
                or min(source.size) < 24
                or max(source.size) > min(source.size) * 10
                or getattr(source, "is_animated", False)
            ):
                raise ValueError("Choose a single, tightly cropped scoreboard.")
            image = visible_image(source)
    except (OSError, Image.DecompressionBombError) as exc:
        raise ValueError("Choose a valid PNG, JPEG or WebP image.") from exc
    quality = quality_flags(image)
    with LOCK:
        torch, processor, model = _engine()
        messages = [
            {
                "role": "user",
                "content": [
                    {"type": "image", "image": image},
                    {"type": "text", "text": PROMPT},
                ],
            }
        ]
        with torch.inference_mode():
            inputs = processor.apply_chat_template(
                messages,
                add_generation_prompt=True,
                tokenize=True,
                return_dict=True,
                return_tensors="pt",
                enable_thinking=False,
            ).to(model.device)
            answer = model.generate(**inputs, max_new_tokens=96, do_sample=False)
            raw = processor.decode(
                answer[0, inputs["input_ids"].shape[1] :],
                skip_special_tokens=True,
                clean_up_tokenization_spaces=False,
            )
        result = parse_answer(raw)
        if quality:
            result["quality"] = quality
        return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--download", action="store_true", help="Only fetch pinned model files."
    )
    parser.add_argument("--all", action="store_true", help="Read all example layouts.")
    parser.add_argument("paths", nargs="*", type=Path)
    args = parser.parse_args()
    if args.download:
        from huggingface_hub import snapshot_download

        snapshot_download(
            repo_id=MODEL_ID,
            revision=REVISION,
            local_dir=MODEL_DIR,
            token=False,
            allow_patterns=["*.json", "*.jinja", "model.safetensors"],
            max_workers=2,
        )
        return
    directory = HERE / "examples"
    cards = args.paths or (sorted(directory.glob("*.png")) if args.all else
                           [directory / (n + ".png") for n in ("covered", "flash", "harbor")])
    results = {card.stem: read_card(card.read_bytes()) for card in cards}
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
