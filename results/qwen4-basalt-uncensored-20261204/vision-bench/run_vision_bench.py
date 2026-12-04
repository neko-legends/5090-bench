#!/usr/bin/env python3
"""Run the exact 5090-bench vision37 (71 reqs), pairs (32 reqs), and blind (37 reqs)
suite against the live Qwen4-35B-A3B-UNCENSORED-NVFP4 Basalt server on ripper:8003,
reusing ov.py's verbatim fixtures and score() function unmodified."""
import argparse
import json
import os
import statistics
import sys
import urllib.request

sys.path.insert(0, "/home/jun/bench/inkblot-overlay-vision-20261127")
import ov  # noqa: E402


class QwenVClient(ov.VClient):
    def __init__(self, model, base, extra_body=None):
        super().__init__(model)
        self.base = base.rstrip("/")
        self.extra_body = extra_body or {}

    def chat(self, messages, max_tokens, temperature=0.0, tools=None, tool_choice=None, timeout=3600, seed=None):
        body = {
            "model": self.model,
            "messages": messages,
            "max_tokens": max_tokens,
            "stream": True,
            "stream_options": {"include_usage": True},
        }
        if temperature is not None:
            body["temperature"] = temperature
        if seed is not None:
            body["seed"] = seed
        if tools:
            body["tools"] = tools
            if tool_choice:
                body["tool_choice"] = tool_choice
        body.update(self.extra_body)
        req = urllib.request.Request(
            self.base + "/v1/chat/completions",
            data=json.dumps(body).encode(),
            headers={"Content-Type": "application/json"},
        )
        t0 = ov.time.monotonic()
        rec = {
            "id": None, "t_first_any": None, "t_first_reason": None, "t_first_content": None, "t_first_tool": None,
            "reasoning": "", "content": "", "tool_calls": [], "usage": {}, "finish_reason": None, "error": None, "http": None,
        }
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                rec["http"] = r.status
                for raw in r:
                    line = raw.decode("utf-8", "replace").strip()
                    if not line.startswith("data:"):
                        continue
                    data = line[5:].strip()
                    if data == "[DONE]":
                        break
                    ev = json.loads(data)
                    if ev.get("usage"):
                        rec["usage"] = ev["usage"]
                    if ev.get("id"):
                        rec["id"] = ev["id"]
                    for ch in ev.get("choices") or []:
                        d = ch.get("delta") or {}
                        now = ov.time.monotonic()
                        rc = d.get("reasoning_content") or d.get("reasoning") or ""
                        c = d.get("content") or ""
                        if (rc or c or d.get("tool_calls")) and rec["t_first_any"] is None:
                            rec["t_first_any"] = now - t0
                        if rc:
                            rec["reasoning"] += rc
                            rec["t_first_reason"] = rec["t_first_reason"] or now - t0
                        if c:
                            rec["content"] += c
                            rec["t_first_content"] = rec["t_first_content"] or now - t0
                        if ch.get("finish_reason"):
                            rec["finish_reason"] = ch["finish_reason"]
        except Exception as e:
            rec["error"] = repr(e)
        rec["wall"] = ov.time.monotonic() - t0
        for k in ("t_first_any", "t_first_reason", "t_first_content"):
            rec[k] = round(rec[k], 3) if rec[k] is not None else None
        rec["wall"] = round(rec["wall"], 3)
        return rec


def summarize(outdir):
    summary = {}
    vpath = os.path.join(outdir, "vision37.json")
    if os.path.exists(vpath):
        recs = json.load(open(vpath))
        ok_all = sum(1 for r in recs if r["correct"])
        hard = [r for r in recs if r["set"] == "hard"]
        r1 = [r for r in recs if r["set"] == "round1"]
        r1_run1 = [r for r in r1 if r["run"] == 1]
        v37_first = r1_run1 + hard
        walls = [r["wall"] for r in recs if r["error"] is None]
        ttfts = [r["t_first_any"] for r in recs if r["t_first_any"] is not None]
        summary["vision71"] = {
            "total_ok": ok_all,
            "total_n": len(recs),
            "round1_ok": sum(1 for r in r1 if r["correct"]),
            "round1_n": len(r1),
            "hard_ok": sum(1 for r in hard if r["correct"]),
            "hard_n": len(hard),
            "v37_first_ok": sum(1 for r in v37_first if r["correct"]),
            "v37_first_n": len(v37_first),
            "median_wall_s": round(statistics.median(walls), 3) if walls else None,
            "p95_wall_s": round(sorted(walls)[int(len(walls) * 0.95)], 3) if walls else None,
            "median_ttft_s": round(statistics.median(ttfts), 3) if ttfts else None,
            "misses": [
                {"qid": r["qid"], "set": r["set"], "run": r["run"], "category": r["category"],
                 "gold": r["gold"], "ans": ov.norm(r["content"])[:80], "cls": r["cls"], "wall": r["wall"]}
                for r in recs if not r["correct"]
            ],
        }
    ppath = os.path.join(outdir, "pairs.json")
    if os.path.exists(ppath):
        precs = json.load(open(ppath))
        pwalls = [r["wall"] for r in precs if r["error"] is None]
        summary["pairs"] = {
            "total_ok": sum(1 for r in precs if r["correct"]),
            "total_n": len(precs),
            "cold_ok": sum(1 for r in precs if r["turn"].startswith("cold-") and r["correct"]),
            "cold_n": sum(1 for r in precs if r["turn"].startswith("cold-")),
            "twoturn_ok": sum(1 for r in precs if r["turn"].startswith("turn") and r["correct"]),
            "twoturn_n": sum(1 for r in precs if r["turn"].startswith("turn")),
            "median_wall_s": round(statistics.median(pwalls), 3) if pwalls else None,
            "misses": [
                {"pair": r["pair"], "turn": r["turn"], "gold": r["gold"], "ans": ov.norm(r["content"])[:80], "cls": r["cls"]}
                for r in precs if not r["correct"]
            ],
        }
    bpath = os.path.join(outdir, "blind.json")
    if os.path.exists(bpath):
        brecs = json.load(open(bpath))
        summary["blind"] = {
            "guessed_ok": sum(1 for r in brecs if r["correct"]),
            "total_n": len(brecs),
        }
    with open(os.path.join(outdir, "summary.json"), "w") as f:
        json.dump(summary, f, indent=2)
    print(json.dumps(summary, indent=2))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://100.85.215.59:8003")
    ap.add_argument("--outdir", required=True)
    ap.add_argument("--phases", default="vision37,pairs,blind")
    ap.add_argument("--reasoning-effort", default=None)
    args = ap.parse_args()

    os.makedirs(args.outdir, exist_ok=True)
    model = json.loads(urllib.request.urlopen(args.base.rstrip("/") + "/v1/models", timeout=10).read())["data"][0]["id"]
    extra = {"reasoning_effort": args.reasoning_effort} if args.reasoning_effort else {}
    c = QwenVClient(model, args.base, extra_body=extra)
    # Warmup call so server caches/allocator are hot
    c.chat([{"role": "user", "content": "Say OK."}], 16, seed=42)

    phases = [p.strip() for p in args.phases.split(",") if p.strip()]
    if "vision37" in phases:
        ov.phase_vision37(c, args.outdir)
    if "pairs" in phases:
        ov.phase_pairs(c, args.outdir)
    if "blind" in phases:
        ov.phase_blind(c, args.outdir)
    summarize(args.outdir)


if __name__ == "__main__":
    main()
