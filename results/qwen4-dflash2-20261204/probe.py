#!/usr/bin/env python3
"""Decode-speed probe: one fixed prompt, streaming, TTFT and decode tok/s.

Decode tok/s = (completion_tokens - 1) / (wall - ttft), the same definition the
canonical role bench uses, so the number is comparable with our other lanes.

  probe.py <base-url> <model> [--reps 3] [--max-tokens 256] [--label name]

Writes JSON to stdout: per-rep numbers, median, and the exact reply text so a
simulated-acceptance arm can be checked for real output rather than assumed.
"""
import json
import statistics
import sys
import time
import urllib.request

base, model = sys.argv[1], sys.argv[2]


def arg(name, default):
    return type(default)(sys.argv[sys.argv.index(name) + 1]) if name in sys.argv else default


reps = arg("--reps", 3)
max_tokens = arg("--max-tokens", 256)
label = sys.argv[sys.argv.index("--label") + 1] if "--label" in sys.argv else model

# a deterministic, non-trivial prompt: long enough to be a real prefill, short
# enough that decode dominates the measurement
PROMPT = (
    "Write a short technical note about why speculative decoding helps large language models. "
    "Explain the draft model, the verification step, and what acceptance length means. "
    "Use plain prose, no lists, roughly two hundred words."
)


def once():
    body = {
        "model": model,
        "messages": [{"role": "user", "content": PROMPT}],
        "max_tokens": max_tokens,
        "temperature": 0,
        "stream": True,
    }
    req = urllib.request.Request(
        f"{base}/chat/completions",
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json"},
    )
    start = time.time()
    ttft = None
    text = []
    usage = {}
    with urllib.request.urlopen(req, timeout=600) as r:
        for raw in r:
            line = raw.decode("utf-8", "replace").strip()
            if not line.startswith("data:"):
                continue
            payload = line[5:].strip()
            if payload == "[DONE]":
                break
            try:
                chunk = json.loads(payload)
            except json.JSONDecodeError:
                continue
            if chunk.get("usage"):
                usage = chunk["usage"]
            for choice in chunk.get("choices") or []:
                delta = choice.get("delta") or {}
                piece = delta.get("content") or ""
                if piece:
                    if ttft is None:
                        ttft = time.time() - start
                    text.append(piece)
    wall = time.time() - start
    out = {
        "ttft_s": round(ttft, 4) if ttft else None,
        "wall_s": round(wall, 4),
        "completion_tokens": usage.get("completion_tokens"),
        "prompt_tokens": usage.get("prompt_tokens"),
    }
    # fall back to streamed length when a server omits usage
    n = out["completion_tokens"] or len(text)
    if ttft and wall > ttft and n and n > 1:
        out["decode_tok_s"] = round((n - 1) / (wall - ttft), 2)
    else:
        out["decode_tok_s"] = None
    out["text"] = "".join(text)[:400]
    out["chars"] = len("".join(text))
    return out


rows = []
for i in range(reps):
    try:
        rows.append(once())
    except Exception as e:  # a failed request is a result, not a crash
        rows.append({"error": f"{type(e).__name__}: {e}"})
    time.sleep(1)

ok = [r["decode_tok_s"] for r in rows if r.get("decode_tok_s")]
print(json.dumps({
    "label": label,
    "base": base,
    "model": model,
    "max_tokens": max_tokens,
    "reps": rows,
    "decode_tok_s_median": statistics.median(ok) if ok else None,
    "decode_tok_s_min": min(ok) if ok else None,
    "decode_tok_s_max": max(ok) if ok else None,
    "ttft_s_median": statistics.median([r["ttft_s"] for r in rows if r.get("ttft_s")]) if ok else None,
}, indent=2))
