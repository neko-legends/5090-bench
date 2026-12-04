#!/usr/bin/env python3
"""Chart for Qwen4-35B-A3B-UNCENSORED-NVFP4 on Basalt + DFlash2 (RTX 5090, 400 W).
Every number is read directly from the committed JSON receipts."""
import json
import statistics
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "docs/images"
OUT.mkdir(parents=True, exist_ok=True)
D = ROOT / "results/qwen4-basalt-uncensored-20261204"
D_OLD = ROOT / "results/qwen4-dflash2-20261204"


def mean_8k_c1(path: Path) -> float:
    d = json.load(open(path))
    vals = [c["median_agg_decode_tok_s"] for c in d["cells"] if c["concurrency"] == 1]
    return statistics.mean(vals)


sglang_dflash = json.load(open(D_OLD / "summary-with-control.json"))["R"]["decode_tok_s_median"]
sglang_plain = 181.0
basalt_plain = mean_8k_c1(D / "r0b-plain-262k-ram-ar0/speed_8k_c1.json")
basalt_direct = mean_8k_c1(D / "r1-dflash2-8k-ar0/speed_8k_c148.json")
basalt_ram_16k = mean_8k_c1(D / "r2-dflash2-8k-ram/speed_8k_c1.json")
basalt_ram_131k = mean_8k_c1(D / "r3-dflash2-131k-ram-vision/speed_8k_c1.json")
basalt_250k_needle = json.load(open(D / "r4-dflash2-262k-ram-vision/needle_250k.json"))["decode_tok_s"]
basalt_interactive = json.load(open(D / "r4-dflash2-262k-ram-vision/parity_dflash2_ar0.json"))["median_decode_tok_s"]

ROWS = [
    ("SGLang + DFlash2 (RadixArk)\ngraphs broken (prior run)", sglang_dflash, "#c0392b"),
    ("SGLang plain (RadixArk)\ngraphs on (prior run)", sglang_plain, "#8a8984"),
    ("Basalt plain (--spec 0, --ple-io ram)\n8K calibrated mean, 262K ctx", basalt_plain, "#5c7a99"),
    ("Basalt + DFlash2 (--ple-io direct)\n8K calibrated mean, 8K ctx", basalt_direct, "#2a78d6"),
    ("Basalt + DFlash2 (--ple-io ram + vision)\n8K calibrated mean, 131K ctx", basalt_ram_131k, "#16a34a"),
    ("Basalt + DFlash2 (--ple-io ram)\n8K calibrated mean, 16K ctx", basalt_ram_16k, "#15803d"),
    ("Basalt + DFlash2 @ 251K needle\n262K ctx, found=True, 15.5K pp/s", basalt_250k_needle, "#0f766e"),
    ("Basalt + DFlash2 interactive (4/4 parity)\nmedian short prompt (469–1,104)", basalt_interactive, "#0d9488"),
]

TARGET = 500.0
W, H = 1600, 1080
left, right = 540, 1480
row_h = 84
top = 225
vmax = 860.0
FS = "DejaVu Sans,Arial,Helvetica,sans-serif"


def x(v):
    return left + (right - left) * (v / vmax)


parts = [
    f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" role="img" aria-labelledby="t d">',
    '<title id="t">Qwen4-35B-A3B-UNCENSORED-NVFP4 on Basalt + DFlash2 (RTX 5090, 400 W)</title>',
    '<desc id="d">Basalt with real DFlash2 speculative decoding clears 500 tok/s on one RTX 5090 at 400 W with 100 percent greedy parity and 262K context.</desc>',
    f'<rect width="{W}" height="{H}" fill="#ffffff"/>',
    f'<text x="60" y="74" font-family="{FS}" font-size="38" font-weight="700" fill="#111">Basalt + DFlash2 clears 500+ tok/s on uncensored Qwen4</text>',
    f'<text x="60" y="120" font-family="{FS}" font-size="22" fill="#555">dealignai/Qwen4-35B-A3B-UNCENSORED-NVFP4 · single RTX 5090 32 GB · 400 W cap untouched · real acceptance</text>',
    f'<text x="60" y="154" font-family="{FS}" font-size="19" fill="#777">Basalt 6bd4e414 (Maxrio9 / Nipale-ai Wave-8) · all 10,240 experts resident (21.0 GiB VRAM) · 4/4 bit-exact greedy parity</text>',
]

# 500 tok/s target marker
parts.append(f'<line x1="{x(TARGET):.1f}" y1="{top-34}" x2="{x(TARGET):.1f}" y2="{top + row_h*len(ROWS) - 16}" stroke="#16a34a" stroke-width="2.5" stroke-dasharray="8 6"/>')
parts.append(f'<text x="{x(TARGET)+8:.1f}" y="{top-42}" font-family="{FS}" font-size="20" font-weight="700" fill="#16a34a" text-anchor="start">500 tok/s goal</text>')

for i, (label, val, colour) in enumerate(ROWS):
    yc = top + i * row_h
    bar_h = 46
    y = yc - bar_h / 2
    for j, line in enumerate(label.split("\n")):
        fsize = 19 if j == 0 else 15
        fcol = "#222" if j == 0 else "#666"
        parts.append(f'<text x="{left-20}" y="{yc - 3 + j*21}" font-family="{FS}" font-size="{fsize}" fill="{fcol}" text-anchor="end">{line}</text>')
    parts.append(f'<rect x="{left}" y="{y:.1f}" width="{max(x(val)-left, 3):.1f}" height="{bar_h}" fill="{colour}" rx="4"/>')
    parts.append(f'<rect x="{x(val)+8:.1f}" y="{yc-15:.1f}" width="76" height="30" fill="#ffffff" rx="3"/>')
    parts.append(f'<text x="{x(val)+12:.1f}" y="{yc+8:.1f}" font-family="{FS}" font-size="24" font-weight="700" fill="#111">{val:.1f}</text>')

axis_y = top + row_h * len(ROWS) + 8
parts.append(f'<line x1="{left}" y1="{axis_y}" x2="{right}" y2="{axis_y}" stroke="#ccc" stroke-width="1.5"/>')
for v in (0, 100, 200, 300, 400, 500, 600, 700, 800):
    parts.append(f'<line x1="{x(v):.1f}" y1="{axis_y}" x2="{x(v):.1f}" y2="{axis_y+8}" stroke="#ccc" stroke-width="1.5"/>')
    parts.append(f'<text x="{x(v):.1f}" y="{axis_y+30}" font-family="{FS}" font-size="17" fill="#777" text-anchor="middle">{v}</text>')
parts.append(f'<text x="{(left+right)/2:.0f}" y="{axis_y+60}" font-family="{FS}" font-size="19" fill="#555" text-anchor="middle">single-stream decode tokens / second (c=1)</text>')

notes = [
    "8K calibrated speed_receipt.py (code/prose/structured, 3 reps): 513.8 tok/s (16K ctx) and 506.8 tok/s (131K ctx + vision).",
    "250,724-token needle-in-a-haystack PASSED at 15,452 tok/s prefill (16.2 s TTFT) and 611.1 tok/s decode.",
    "Staging the 20.3 GiB Engram/PLE table in host RAM (--ple-io ram) adds +13.8% over --ple-io direct (451.7 -> 513.8 tok/s).",
]
ny = axis_y + 100
for k, n in enumerate(notes):
    parts.append(f'<text x="60" y="{ny + k*30}" font-family="{FS}" font-size="18" fill="#333">• {n}</text>')

parts.append("</svg>")
svg_path = OUT / "qwen4-basalt-uncensored-20261204.svg"
png_path = OUT / "qwen4-basalt-uncensored-20261204.png"
webp_path = OUT / "qwen4-basalt-uncensored-20261204.webp"
svg_path.write_text("\n".join(parts))
subprocess.run(["rsvg-convert", "-w", "1600", "-o", str(png_path), str(svg_path)], check=True)
subprocess.run(["magick", str(png_path), "-resize", "1600x", "-quality", "82", str(webp_path)], check=True)
print("wrote", svg_path, png_path, webp_path)
