#!/usr/bin/env python3
"""Verify Basalt --vision dynamic end-to-end with a synthetic text PNG."""
import base64
import io
import json
import sys
import time
import urllib.request
from PIL import Image, ImageDraw, ImageFont


def make_png_b64(text: str) -> str:
    img = Image.new("RGB", (512, 192), color=(255, 255, 255))
    draw = ImageDraw.Draw(img)
    try:
        font = ImageFont.truetype("/usr/share/fonts/TTF/DejaVuSans-Bold.ttf", 56)
    except Exception:
        try:
            font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 56)
        except Exception:
            font = ImageFont.load_default()
    draw.rectangle([16, 16, 496, 176], outline=(20, 60, 180), width=6)
    draw.text((48, 64), text, fill=(10, 10, 10), font=font)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return base64.b64encode(buf.getvalue()).decode("ascii")


def main():
    base_url = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8005/v1"
    with urllib.request.urlopen(f"{base_url.rstrip('/')}/models", timeout=15) as r:
        model = json.loads(r.read().decode("utf-8"))["data"][0]["id"]
    b64 = make_png_b64("CODE: 8429")
    payload = {
        "model": model,
        "temperature": 0.0,
        "max_tokens": 256,
        "messages": [
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": "Read the exact text inside the blue box in this image. Reply with only the text."},
                    {"type": "image_url", "image_url": {"url": f"data:image/png;base64,{b64}"}},
                ],
            }
        ],
    }
    req = urllib.request.Request(
        f"{base_url.rstrip('/')}/chat/completions",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    t0 = time.perf_counter()
    with urllib.request.urlopen(req, timeout=120) as r:
        data = json.loads(r.read().decode("utf-8"))
    dt = time.perf_counter() - t0
    msg = data["choices"][0]["message"]
    content = msg.get("content") or ""
    reasoning = msg.get("reasoning_content") or msg.get("reasoning") or ""
    ok = "8429" in (content + " " + reasoning)
    out = {"ok": ok, "elapsed_s": round(dt, 3), "usage": data.get("usage"), "content": content, "reasoning": reasoning[:300]}
    print(json.dumps(out, indent=2))
    if len(sys.argv) > 2:
        with open(sys.argv[2], "w") as f:
            json.dump(out, f, indent=2)
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
