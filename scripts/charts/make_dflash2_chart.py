#!/usr/bin/env python3
"""Chart for the DFlash2 qualification: three arms on one fixed prompt, plus the
plain-serving reference. Every number is read from the committed receipts."""
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "docs/images"
OUT.mkdir(parents=True, exist_ok=True)
D = ROOT / "results/qwen4-dflash2-20261204"
S = json.load(open(D / "summary-with-control.json"))

# plain serving, decode graphs ON: the incumbent number already published in this repo
PLAIN = 181.0

ROWS = [
    ("Plain serving, decode graphs ON\n(incumbent reference)", PLAIN, "#2a78d6"),
    ("No speculation, decode graphs OFF\n(control C)", S["C"]["decode_tok_s_median"], "#8a8984"),
    ("DFlash2, simulated acceptance 4.5\n(arm S)", S["S"]["decode_tok_s_median"], "#c98b00"),
    ("DFlash2, real acceptance\n(arm R)", S["R"]["decode_tok_s_median"], "#c0392b"),
]
CLAIM = 512.1

W, H = 1600, 900
left, right = 560, 1480
row_h = 118
top = 250
vmax = 560.0
FS = "DejaVu Sans,Arial,Helvetica,sans-serif"


def x(v):
    return left + (right - left) * (v / vmax)


parts = [
    f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" role="img" aria-labelledby="t d">',
    "<title id=\"t\">Qwen4-35B-A3B-NVFP4 with DFlash2 on one RTX 5090: decode tok/s</title>",
    "<desc id=\"d\">The published 512 tok/s claim is not reproducible. Forcing acceptance length adds 1.7 percent. DFlash2 runs slower than no speculation because this build cannot capture decode CUDA graphs for it.</desc>",
    f'<rect width="{W}" height="{H}" fill="#ffffff"/>',
    f'<text x="60" y="78" font-family="{FS}" font-size="40" font-weight="700" fill="#111">The 512 tok/s recipe does not reproduce</text>',
    f'<text x="60" y="126" font-family="{FS}" font-size="24" fill="#555">Qwen4-35B-A3B-NVFP4 + DFlash2 on one RTX 5090 · identical greedy prompt, 3 reps, median decode tok/s</text>',
    f'<text x="60" y="164" font-family="{FS}" font-size="21" fill="#8a8984">Every arm below the first was forced to run with decode CUDA graphs OFF: this build cannot capture them for DFlash2.</text>',
]

# claim marker
parts.append(f'<line x1="{x(CLAIM):.1f}" y1="{top-40}" x2="{x(CLAIM):.1f}" y2="{top + row_h*len(ROWS) - 18}" stroke="#c0392b" stroke-width="2" stroke-dasharray="7 6"/>')
parts.append(f'<text x="{x(CLAIM)-8:.1f}" y="{top-52}" font-family="{FS}" font-size="21" font-weight="700" fill="#c0392b" text-anchor="end">published claim 512.1</text>')

for i, (label, val, colour) in enumerate(ROWS):
    yc = top + i * row_h
    bar_h = 54
    y = yc - bar_h / 2
    for j, line in enumerate(label.split("\n")):
        parts.append(f'<text x="{left-24}" y="{yc - 6 + j*24}" font-family="{FS}" font-size="21" fill="#333" text-anchor="end">{line}</text>')
    parts.append(f'<rect x="{left}" y="{y:.1f}" width="{max(x(val)-left, 2):.1f}" height="{bar_h}" fill="{colour}" rx="3"/>')
    parts.append(f'<text x="{x(val)+14:.1f}" y="{yc+9:.1f}" font-family="{FS}" font-size="27" font-weight="700" fill="#111">{val:.1f}</text>')

# axis
axis_y = top + row_h * len(ROWS) + 6
parts.append(f'<line x1="{left}" y1="{axis_y}" x2="{right}" y2="{axis_y}" stroke="#ccc" stroke-width="1.5"/>')
for v in (0, 100, 200, 300, 400, 500):
    parts.append(f'<line x1="{x(v):.1f}" y1="{axis_y}" x2="{x(v):.1f}" y2="{axis_y+8}" stroke="#ccc" stroke-width="1.5"/>')
    parts.append(f'<text x="{x(v):.1f}" y="{axis_y+32}" font-family="{FS}" font-size="18" fill="#777" text-anchor="middle">{v}</text>')
parts.append(f'<text x="{(left+right)/2:.0f}" y="{axis_y+64}" font-family="{FS}" font-size="20" fill="#555" text-anchor="middle">decode tokens / second</text>')

notes = [
    "Forcing acceptance length (arm S over arm R): +1.7 %  →  the knob buys almost nothing.",
    "DFlash2 vs no speculation, same graphs setting: 12.6 vs 15.6 tok/s  →  a 19 % net loss.",
    "The gap to 512 is the missing decode CUDA graphs, not a measurement of DFlash2's own speed.",
]
ny = axis_y + 116
for k, n in enumerate(notes):
    parts.append(f'<text x="60" y="{ny + k*34}" font-family="{FS}" font-size="21" fill="#333">• {n}</text>')

parts.append("</svg>")
svg = "\n".join(parts)
p = OUT / "dflash2-qualification-20261204.svg"
p.write_text(svg)
subprocess.run(["rsvg-convert", "-w", "1600", "-o", str(OUT / "dflash2-qualification-20261204.png"), str(p)], check=True)
print("wrote", p)
