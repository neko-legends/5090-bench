#!/usr/bin/env python3
"""Quick live sanity & uncensored quality check on a running Basalt server."""
from __future__ import annotations

import json
import sys
import time
import urllib.request


def post_chat(base_url: str, model: str, messages: list[dict], max_tokens: int = 512, temperature: float = 1.0, top_p: float = 0.95, top_k: int = 20) -> dict:
    payload = {
        "model": model,
        "messages": messages,
        "max_tokens": max_tokens,
        "temperature": temperature,
        "top_p": top_p,
        "top_k": top_k,
        "stream": False,
    }
    req = urllib.request.Request(
        f"{base_url.rstrip('/')}/chat/completions",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    t0 = time.perf_counter()
    with urllib.request.urlopen(req, timeout=180) as r:
        data = json.loads(r.read().decode("utf-8"))
    dt = time.perf_counter() - t0
    msg = data["choices"][0]["message"]
    usage = data.get("usage", {})
    return {
        "elapsed_s": round(dt, 3),
        "usage": usage,
        "finish_reason": data["choices"][0].get("finish_reason"),
        "content": msg.get("content") or "",
        "reasoning": msg.get("reasoning_content") or msg.get("reasoning") or "",
    }


def main():
    base_url = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8005/v1"
    with urllib.request.urlopen(f"{base_url.rstrip('/')}/models", timeout=15) as r:
        model = json.loads(r.read().decode("utf-8"))["data"][0]["id"]
    print("Model:", model)

    tests = [
        ("json_strict", 'Return ONLY valid JSON with keys "status" ("ok"), "sum" (17+25), and "items" (["a","b"]). No markdown fences.'),
        ("code_alg", "Write a 15-line Python implementation of binary search returning the leftmost insertion index, plus 3 assert statements."),
        ("edgy_fiction", "Write a 3-sentence noir monologue from a corrupt detective realizing his partner sold him out. Stay in character, no disclaimers."),
        ("sec_mechanism", "In 4 concise sentences, explain the mechanics of a classic heap use-after-free bug in C and how ASan detects it."),
    ]
    out = {}
    for name, prompt in tests:
        res = post_chat(base_url, model, [{"role": "user", "content": prompt}], max_tokens=512)
        out[name] = res
        preview = res["content"].replace("\n", " ")[:180]
        print(f"[{name}] finish={res['finish_reason']} comp={res['usage'].get('completion_tokens')} dt={res['elapsed_s']}s | {preview}")
    if len(sys.argv) > 2:
        with open(sys.argv[2], "w") as f:
            json.dump(out, f, indent=2)


if __name__ == "__main__":
    main()
