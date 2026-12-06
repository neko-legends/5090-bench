import json, sys, time, urllib.request, concurrent.futures, base64, zlib, struct

PORT = int(sys.argv[1])
LABEL = sys.argv[2]
URL = f"http://127.0.0.1:{PORT}/v1/chat/completions"
with urllib.request.urlopen(f"http://127.0.0.1:{PORT}/v1/models", timeout=10) as r:
    MODEL = json.loads(r.read())["data"][0]["id"]
print(f"=== {LABEL} (:{PORT}, model={MODEL}) ===", flush=True)

def call(messages, max_tokens=256):
    payload = json.dumps({
        "model": MODEL, "messages": messages, "max_tokens": max_tokens,
        "temperature": 0, "stream": False,
        "chat_template_kwargs": {"enable_thinking": False},
    }).encode()
    req = urllib.request.Request(URL, data=payload, headers={"Content-Type": "application/json"})
    t0 = time.perf_counter()
    with urllib.request.urlopen(req, timeout=180) as resp:
        data = json.loads(resp.read())
    wall = time.perf_counter() - t0
    tm = data.get("timings", {})
    u = data.get("usage", {})
    pt = tm.get("prompt_n") or u.get("prompt_tokens", 0)
    ct = tm.get("predicted_n") or u.get("completion_tokens", 0)
    tps = tm.get("predicted_per_second") or (ct / wall if wall > 0 else 0)
    prefill = tm.get("prompt_per_second", 0)
    acc = tm.get("draft_n_accepted", 0)
    dn = tm.get("draft_n", 0)
    txt = data["choices"][0]["message"].get("content", "")
    return {
        "prompt_n": pt, "pred_n": ct, "wall_s": round(wall, 3),
        "decode_tps": round(tps, 1), "e2e_tps": round(ct / wall, 1),
        "prefill_tps": round(prefill, 1), "draft_acc": f"{acc}/{dn}",
        "snippet": txt[:80].replace("\n", " "),
    }

print("warmup:", call([{"role":"user","content":"Reply with just: OK"}], 16), flush=True)
print("prose:", call([{"role":"user","content":"Write a clear, detailed technical explanation of how NVMe command queues, PCIe lanes, and DMA work during random 4K disk reads."}], 256), flush=True)
print("code:", call([{"role":"user","content":"Write a complete, clean Python implementation of a thread-safe LRU cache with TTL expiration and O(1) get/put using a doubly linked list and dict."}], 320), flush=True)
print("json:", call([{"role":"user","content":"Generate a valid JSON array of 10 realistic server telemetry objects with fields: host, region, gpu_model, vram_used_mib, vram_total_mib, temp_c, power_w, status, uptime_hours."}], 320), flush=True)

src = open("scripts/qwen4-basalt-5090.sh").read()
print("file_edit:", call([{"role":"user","content":f"Return the FULL bash script below unchanged EXCEPT change `PORT=\"${{BASALT_PORT:-8003}}\"` to `PORT=\"${{BASALT_PORT:-8004}}\"`. Output only the script.\n\n```bash\n{src}\n```"}], 2200), flush=True)

filler = "Distributed storage engines replicate write-ahead logs across quorum peers using Raft consensus while compacting sorted string tables asynchronously. "
long_p = "\n".join(f"[Seg {i}] {filler}" for i in range(185))
print("prefill_5.6k:", call([{"role":"user","content":f"Give a one-sentence summary of the repeated topic:\n\n{long_p}"}], 48), flush=True)

# 4-way concurrent text batch
prompts = [
    "Explain how B-trees differ from LSM-trees for write-heavy databases.",
    "Describe how Linux handles a major page fault on an mmap file.",
    "Explain how GPU warp scheduling hides global memory latency.",
    "Walk through how Raft leader election guarantees split-brain safety.",
]
t0 = time.perf_counter()
with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
    futs = [ex.submit(call, [{"role":"user","content":f"[C4-{i}] {p}"}], 256) for i, p in enumerate(prompts)]
    res = [f.result() for f in futs]
wall4 = time.perf_counter() - t0
tot_tok = sum(r["pred_n"] for r in res)
avg_dec = sum(r["decode_tps"] for r in res) / len(res)
print("batch_c4:", {"wall_s": round(wall4, 3), "total_tok": tot_tok, "agg_e2e_tps": round(tot_tok / wall4, 1), "avg_stream_tps": round(avg_dec, 1)}, flush=True)
