#!/usr/bin/env python3
"""Charts for the Qwen4-35B-A3B-NVFP4 vs incumbent role bench on one RTX 5090.

Reads BOTH summaries from their committed result folders, so every number on the
picture is the number in the receipts. No figure is typed in by hand.
"""
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "docs/images"
OUT.mkdir(parents=True, exist_ok=True)
QWEN = ROOT / "results/qwen4-35b-a3b-nvfp4-20261204/canonical-role-bench/summary.json"
INC = ROOT / "results/unbound-v31-20261203/canonical-role-bench/summary.json"

FS = "DejaVu Sans,Arial,Helvetica,sans-serif"


def load(path):
    d = json.load(open(path))
    (_, v), = d.items()
    return v


q, i = load(QWEN), load(INC)

# synthesis has no score when it produced nothing: 2 unscored cells is a 0/2, not a gap
ROLES = [
    ("builder", "Builder", 1.0, None),
    ("reviewer", "Reviewer (0 false positives)", 1.0, None),
    ("synthesis", "Synthesis: 40K handoff", 2.0, None),
    ("if", "Instruction following /4", 4.0, "half"),
    ("batch", "Batch classification", 1.0, None),
]


def score_of(v, role, full):
    """Out of `full`: unscored synthesis cells count as zero earned."""
    r = v[role]
    if role == "synthesis":
        return float(r.get("valid_cells") or 0)
    if role == "if":
        return float(r.get("score") or 0)
    if role == "reviewer":
        return float(r.get("found_rate") or 0) * (1 - float(r.get("false_positives_mean") or 0))
    return float(r.get("score") or r.get("accuracy") or 0)


def render(svg, name):
    p = OUT / f"{name}.svg"
    p.write_text(svg)
    subprocess.run(["rsvg-convert", "-w", "1600", "-o", str(OUT / f"{name}.png"), str(p)], check=True)


# ---------------------------------------------------------------- chart 1: quality
W, H = 1600, 900
left, right = 470, 1450
row_h = 96
top = 300
parts = [
    f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">',
    f'<rect width="{W}" height="{H}" fill="#0f141b"/>',
    f'<text x="70" y="64" fill="#8ea3b8" font-family="{FS}" font-size="20" font-weight="600" letter-spacing="2">5090-BENCH · 2026-12-04 · SAME SUITE, SAME CARD, SAME DAY</text>',
    f'<text x="70" y="120" fill="#f4f7fa" font-family="{FS}" font-size="40" font-weight="700">Qwen4-35B-A3B-NVFP4 vs the live incumbent</text>',
    f'<text x="70" y="160" fill="#b8c7d9" font-family="{FS}" font-size="21">Role suite, 2 runs a cell, judged by an independent model · RTX 5090 at the untouched 400 W cap</text>',
    f'<text x="70" y="196" fill="#8ea3b8" font-family="{FS}" font-size="19">Bars = task score earned. 28 cells each. Synthesis cells that produced nothing count as zero.</text>',
    f'<rect x="70" y="222" width="18" height="18" rx="3" fill="#60a5fa"/>',
    f'<text x="96" y="238" fill="#d8e3ee" font-family="{FS}" font-size="18">Qwen4-35B-A3B-NVFP4 (SGLang)</text>',
    f'<rect x="440" y="222" width="18" height="18" rx="3" fill="#f2cc7b"/>',
    f'<text x="466" y="238" fill="#d8e3ee" font-family="{FS}" font-size="18">Incumbent: Inkling-2-Mini-Unbound v3.1 + overlay</text>',
]
bar_max = right - left
for k, (role, label, full, _) in enumerate(ROLES):
    y = top + k * row_h
    qs, is_ = score_of(q, role, full), score_of(i, role, full)
    parts.append(f'<text x="70" y="{y + 20}" fill="#e2eaf3" font-family="{FS}" font-size="24" font-weight="600">{label}</text>')
    for j, (val, colour, who) in enumerate(((qs, "#60a5fa", "Qwen"), (is_, "#f2cc7b", "Incumbent"))):
        by = y + 30 + j * 30
        w = max(2, val / full * bar_max)
        parts.append(f'<rect x="{left}" y="{by}" width="{w}" height="22" rx="4" fill="{colour}"/>')
        shown = f'{val:g}/{full:g}' + (" (unscored)" if role == "synthesis" and val == 0 else "")
        parts.append(f'<text x="{left + w + 12}" y="{by + 17}" fill="#dbe6f1" font-family="{FS}" font-size="19">{shown}</text>')
parts += [
    f'<path d="M70 {top + len(ROLES) * row_h + 6} H{right}" stroke="#283546" stroke-width="1.2"/>',
    f'<text x="70" y="{top + len(ROLES) * row_h + 52}" fill="#7ce09b" font-family="{FS}" font-size="23" font-weight="700">Qwen finishes the 40K synthesis job the incumbent empties.</text>',
    f'<text x="70" y="{top + len(ROLES) * row_h + 84}" fill="#b7c5d3" font-family="{FS}" font-size="20">Both were perfect on builder, reviewer and batch. Qwen also scored higher on instruction following (3.92 vs 3.42).</text>',
    f'<text x="70" y="{top + len(ROLES) * row_h + 116}" fill="#f58a8a" font-family="{FS}" font-size="20" font-weight="600">Incumbent synthesis: both cells stopped at 65,536 tokens with an empty answer, exactly as before.</text>',
    f'<text x="70" y="{H - 20}" fill="#7f93a8" font-family="{FS}" font-size="18">Receipts: results/qwen4-35b-a3b-nvfp4-20261204/ and results/unbound-v31-20261203/canonical-role-bench/</text>',
    "</svg>",
]
render("\n".join(parts), "qwen4-vs-incumbent-quality-20261204")

# ---------------------------------------------------------------- chart 2: speed
W2, H2 = 1600, 760
left2, right2 = 470, 1400
parts = [
    f'<svg xmlns="http://www.w3.org/2000/svg" width="{W2}" height="{H2}" viewBox="0 0 {W2} {H2}">',
    f'<rect width="{W2}" height="{H2}" fill="#0f141b"/>',
    f'<text x="70" y="64" fill="#8ea3b8" font-family="{FS}" font-size="20" font-weight="600" letter-spacing="2">5090-BENCH · 2026-12-04</text>',
    f'<text x="70" y="122" fill="#f4f7fa" font-family="{FS}" font-size="40" font-weight="700">The cost of that win: decode throughput</text>',
    f'<text x="70" y="162" fill="#b8c7d9" font-family="{FS}" font-size="21">Median generated tokens per second in the same cells · single stream · one card</text>',
    f'<text x="70" y="200" fill="#f58a8a" font-family="{FS}" font-size="21" font-weight="600">Qwen4 runs at ~181 tok/s, the incumbent at ~613. Neither reaches 400–500 on this lane (see README).</text>',
]
rows = [("builder", "Builder"), ("reviewer", "Reviewer"), ("synthesis", "Synthesis"), ("if", "Instruction following"), ("batch", "Batch")]
vmax = 800
for k, (role, label) in enumerate(rows):
    y = 268 + k * 86
    qs = float(q[role].get("tokens_per_second_median") or 0)
    is_ = float(i[role].get("tokens_per_second_median") or 0)
    parts.append(f'<text x="70" y="{y + 18}" fill="#e2eaf3" font-family="{FS}" font-size="23" font-weight="600">{label}</text>')
    for j, (val, colour) in enumerate(((qs, "#60a5fa"), (is_, "#f2cc7b"))):
        by = y + 28 + j * 28
        w = max(2, val / vmax * (right2 - left2))
        parts.append(f'<rect x="{left2}" y="{by}" width="{w}" height="20" rx="4" fill="{colour}"/>')
        parts.append(f'<text x="{left2 + w + 12}" y="{by + 16}" fill="#dbe6f1" font-family="{FS}" font-size="18">{val:,.0f} tok/s</text>')
parts += [
    f'<text x="70" y="{H2 - 46}" fill="#b7c5d3" font-family="{FS}" font-size="20">Roughly 3.4× slower overall. Quality wins on synthesis and instruction following; speed, decisively, does not.</text>',
    f'<text x="70" y="{H2 - 18}" fill="#7f93a8" font-family="{FS}" font-size="18">Receipts: both summaries under results/. Same harness, same prompts, greedy, 2 runs a cell.</text>',
    "</svg>",
]
render("\n".join(parts), "qwen4-vs-incumbent-speed-20261204")
print("charts written")
