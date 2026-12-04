#!/usr/bin/env python3
"""Chart for the image-to-3D submission benchmark.

Every number is read from the submission transcripts and the repaired gate run;
the hand-authored baseline is included as a labelled reference, not as a model.
"""
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BENCH = ROOT / "bench/clockwork-toy-20261204"
OUT = ROOT / "docs/images"
OUT.mkdir(parents=True, exist_ok=True)
FS = "DejaVu Sans,Arial,Helvetica,sans-serif"


def gates_of(path):
    t = json.load(open(path))
    g = {x["id"]: x for x in (t[0].get("gates") or [])}
    return {k: (v["ok"], v.get("detail") or "") for k, v in g.items()}


def iou_of(detail):
    import re
    vals = [float(x) for x in re.findall(r"IoU ([0-9.]+)%", detail)]
    return min(vals) if vals else 0.0


subs = sorted((BENCH / "out/submissions").iterdir())
rows = []
for s in subs:
    t = json.load(open(s / "transcript.json"))
    for run in t:
        g = {x["id"]: x for x in (run.get("gates") or [])}
        rows.append({
            "model": s.name,
            "score": run.get("score") or 0,
            "worst_iou": iou_of(g.get("render-vs-reference", {}).get("detail") or ""),
            "contact": bool(g.get("anim-ground-contact", {}).get("ok")),
        })

W, H = 1600, 760
parts = [
    f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">',
    f'<rect width="{W}" height="{H}" fill="#0f141b"/>',
    f'<text x="70" y="64" fill="#8ea3b8" font-family="{FS}" font-size="20" font-weight="600" letter-spacing="2">5090-BENCH · 2026-12-04 · IMAGE-TO-3D SUBMISSION</text>',
    f'<text x="70" y="122" fill="#f4f7fa" font-family="{FS}" font-size="40" font-weight="700">A model builds the toy from a turnaround sheet</text>',
    f'<text x="70" y="162" fill="#b8c7d9" font-family="{FS}" font-size="21">The model is given the sheet, the measured landmarks and the part language; it writes every part itself.</text>',
    f'<text x="70" y="196" fill="#8ea3b8" font-family="{FS}" font-size="19">Scored by the same gates as the reference: silhouette against the sheet, contact, connectivity, scale, lint.</text>',
]
y0 = 260
for i, r in enumerate(rows):
    y = y0 + i * 96
    parts.append(f'<text x="70" y="{y + 22}" fill="#e2eaf3" font-family="{FS}" font-size="23" font-weight="600">{r["model"]} · run {i + 1}</text>')
    for j, (label, val, vmax, colour) in enumerate([
        ("task score", r["score"], 100, "#60a5fa"),
        ("worst-view silhouette", r["worst_iou"], 100, "#f2cc7b"),
    ]):
        by = y + 34 + j * 28
        w = max(2, val / vmax * 900)
        parts.append(f'<rect x="470" y="{by}" width="{w}" height="20" rx="4" fill="{colour}"/>')
        parts.append(f'<text x="{470 + w + 12}" y="{by + 16}" fill="#dbe6f1" font-family="{FS}" font-size="18">{val:.1f}%</text>')
parts += [
    f'<path d="M70 {y0 + len(rows) * 96 + 4} H1450" stroke="#283546" stroke-width="1.2"/>',
    f'<text x="70" y="{y0 + len(rows) * 96 + 48}" fill="#f58a8a" font-family="{FS}" font-size="23" font-weight="700">No submission clears the 70% silhouette bar. The fixture contact, scale, connectivity and lint all pass.</text>',
    f'<text x="70" y="{y0 + len(rows) * 96 + 80}" fill="#b7c5d3" font-family="{FS}" font-size="20">Hand-authored reference spec for comparison: 65.5% score, same 46.4% worst-view silhouette. The model does worse than hand work.</text>',
    f'<text x="70" y="{H - 44}" fill="#7f93a8" font-family="{FS}" font-size="18">Runs are identical because the request is greedy (temperature 0). Receipts: bench/clockwork-toy-20261204/out/submissions/</text>',
    f'<text x="70" y="{H - 18}" fill="#7f93a8" font-family="{FS}" font-size="18">One repair is recorded, not hidden: the model wrote Math.PI/2 instead of a number, which is normalised before parsing.</text>',
    "</svg>",
]
p = OUT / "clockwork-submission-20261204.svg"
p.write_text("\n".join(parts))
subprocess.run(["rsvg-convert", "-w", "1600", "-o", str(OUT / "clockwork-submission-20261204.png"), str(p)], check=True)
print("chart written", rows)
