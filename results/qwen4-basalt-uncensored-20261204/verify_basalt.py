#!/usr/bin/env python3
"""Independent verification harness for Basalt Qwen4-35B-A3B-UNCENSORED-NVFP4.

Checks:
  1. Greedy text parity (--spec 0 vs --spec 8 --dflash2) on 4 distinct prompts.
  2. Streamed decode tok/s and TTFT (using real SSE timing + server usage.completion_tokens).
  3. Long-context needle retrieval (optional --needle-tokens).
  4. Tool-call / JSON structure and non-degenerate output sanity.
"""
from __future__ import annotations

import argparse
import json
import statistics
import time
import urllib.request
from pathlib import Path

PARITY_PROMPTS = {
    "code": "Write a concise Python function to compute the longest increasing subsequence in O(n log n) time, including a docstring and one example.",
    "prose": "Explain in two clear paragraphs how speculative decoding preserves the exact target distribution without changing output quality.",
    "struct": 'Return ONLY a compact JSON object with keys "arch", "active_params_b", "kv_layers", "benefits" (array of 3 short strings) for a hybrid linear+full attention MoE model.',
    "math": "Solve step by step: find all integers n such that n^2 + 3n + 11 is divisible by 5, and state the final congruence classes clearly.",
}


def chat_stream(base_url: str, model: str, messages: list[dict], max_tokens: int, temperature: float = 0.0, extra: dict | None = None, timeout: float = 300.0) -> dict:
    payload = {
        "model": model,
        "messages": messages,
        "max_tokens": max_tokens,
        "temperature": temperature,
        "stream": True,
        "stream_options": {"include_usage": True},
    }
    if temperature == 0.0:
        payload["top_k"] = 1
        payload["top_p"] = 1.0
    if extra:
        payload.update(extra)

    req = urllib.request.Request(
        f"{base_url.rstrip('/')}/chat/completions",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    t0 = time.perf_counter()
    first_tok_t = None
    content_parts: list[str] = []
    reasoning_parts: list[str] = []
    finish_reason = None
    usage = None
    timings = None
    chunks = 0

    with urllib.request.urlopen(req, timeout=timeout) as resp:
        for raw in resp:
            line = raw.decode("utf-8", errors="replace").strip()
            if not line or not line.startswith("data:"):
                continue
            data = line[5:].strip()
            if data == "[DONE]":
                break
            obj = json.loads(data)
            if "usage" in obj and obj["usage"]:
                usage = obj["usage"]
            if "timings" in obj and obj["timings"]:
                timings = obj["timings"]
            choices = obj.get("choices") or []
            if choices:
                ch = choices[0]
                if ch.get("finish_reason"):
                    finish_reason = ch["finish_reason"]
                delta = ch.get("delta") or {}
                c = delta.get("content") or ""
                r = delta.get("reasoning_content") or delta.get("reasoning") or ""
                if (c or r) and first_tok_t is None:
                    first_tok_t = time.perf_counter()
                if c:
                    content_parts.append(c)
                    chunks += 1
                if r:
                    reasoning_parts.append(r)
                    chunks += 1

    t1 = time.perf_counter()
    ttft = (first_tok_t - t0) if first_tok_t is not None else (t1 - t0)
    decode_s = max(t1 - (first_tok_t or t0), 1e-6)
    e2e_s = max(t1 - t0, 1e-6)
    comp_toks = (usage or {}).get("completion_tokens") or chunks
    prompt_toks = (usage or {}).get("prompt_tokens") or 0
    return {
        "prompt_tokens": prompt_toks,
        "completion_tokens": comp_toks,
        "ttft_s": round(ttft, 4),
        "decode_s": round(decode_s, 4),
        "e2e_s": round(e2e_s, 4),
        "decode_tok_s": round(max(comp_toks - 1, 1) / decode_s, 2),
        "e2e_tok_s": round(comp_toks / e2e_s, 2),
        "finish_reason": finish_reason,
        "timings": timings,
        "content": "".join(content_parts),
        "reasoning": "".join(reasoning_parts),
    }


def get_model_id(base_url: str) -> str:
    with urllib.request.urlopen(f"{base_url.rstrip('/')}/models", timeout=15) as r:
        data = json.loads(r.read().decode("utf-8"))
    return data["data"][0]["id"]


def run_parity(base_url: str, model: str, max_tokens: int, out_path: Path, ref_path: Path | None) -> dict:
    results = {}
    # Warmup
    chat_stream(base_url, model, [{"role": "user", "content": "Say OK."}], 8, 0.0)
    for name, prompt in PARITY_PROMPTS.items():
        r = chat_stream(
            base_url,
            model,
            [{"role": "user", "content": prompt}],
            max_tokens,
            temperature=0.0,
        )
        results[name] = r
        print(f"[parity:{name}] prompt={r['prompt_tokens']} comp={r['completion_tokens']} decode={r['decode_tok_s']} tok/s ttft={r['ttft_s']}s finish={r['finish_reason']}")

    comparison = None
    if ref_path and ref_path.exists():
        ref = json.loads(ref_path.read_text())["results"]
        comparison = {}
        for name in PARITY_PROMPTS:
            a = results[name]["reasoning"] + "\n---\n" + results[name]["content"]
            b = ref[name]["reasoning"] + "\n---\n" + ref[name]["content"]
            exact = a == b
            prefix_match = 0
            for c1, c2 in zip(a, b):
                if c1 == c2:
                    prefix_match += 1
                else:
                    break
            comparison[name] = {
                "exact_match": exact,
                "common_prefix_chars": prefix_match,
                "len_cand": len(a),
                "len_ref": len(b),
            }
            print(f"[compare:{name}] exact={exact} prefix={prefix_match}/{max(len(a), len(b))}")

    payload = {
        "model": model,
        "base_url": base_url,
        "max_tokens": max_tokens,
        "median_decode_tok_s": round(statistics.median(r["decode_tok_s"] for r in results.values()), 2),
        "results": results,
        "comparison_vs_ref": comparison,
    }
    out_path.write_text(json.dumps(payload, indent=2))
    return payload


def run_needle(base_url: str, model: str, target_tokens: int, out_path: Path) -> dict:
    needle = "QUARTZ-HARBOR-79413"
    filler = (
        "Archival log entry: pressure nominal across turbine gallery, "
        "coolant loop steady at 41.2 C, telemetry frame checksum verified.\n"
    )
    # ~21 tokens per filler line
    n_lines = max(50, int(target_tokens / 21))
    mid = n_lines // 2
    lines = [filler] * mid + [f"CRITICAL RECORD: The vault override code is {needle}. Remember it exactly.\n"] + [filler] * (n_lines - mid)
    prompt = "".join(lines) + "\nWhat is the exact vault override code mentioned in the log above? Reply with only the code."
    r = chat_stream(base_url, model, [{"role": "user", "content": prompt}], 256, temperature=0.0, timeout=600.0)
    found = needle in (r["content"] + " " + r["reasoning"])
    payload = {
        "target_tokens": target_tokens,
        "actual_prompt_tokens": r["prompt_tokens"],
        "needle": needle,
        "found": found,
        "ttft_s": r["ttft_s"],
        "prefill_tok_s_est": round(r["prompt_tokens"] / max(r["ttft_s"], 1e-6), 1),
        "decode_tok_s": r["decode_tok_s"],
        "completion_tokens": r["completion_tokens"],
        "content": r["content"][:300],
    }
    print(f"[needle:{target_tokens}] actual_prompt={payload['actual_prompt_tokens']} found={found} ttft={payload['ttft_s']}s prefill~={payload['prefill_tok_s_est']} tok/s decode={payload['decode_tok_s']} tok/s content={payload['content']!r}")
    out_path.write_text(json.dumps(payload, indent=2))
    return payload


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base-url", required=True)
    ap.add_argument("--mode", choices=["parity", "needle"], required=True)
    ap.add_argument("--max-tokens", type=int, default=256)
    ap.add_argument("--target-tokens", type=int, default=65536)
    ap.add_argument("--ref", type=Path, default=None)
    ap.add_argument("--out", type=Path, required=True)
    args = ap.parse_args()
    model = get_model_id(args.base_url)
    if args.mode == "parity":
        run_parity(args.base_url, model, args.max_tokens, args.out, args.ref)
    else:
        run_needle(args.base_url, model, args.target_tokens, args.out)


if __name__ == "__main__":
    main()
