#!/usr/bin/env bash
# Control arm C for the DFlash2 qualification: identical server config to the R/S arms
# (same model, same kv/cache flags, decode CUDA graphs DISABLED) but with NO speculative
# algorithm at all. This is the only way to separate the cost of graphs-off from DFlash's
# own contribution, so that 12.59 tok/s is never attributed to DFlash by guesswork.
set -uo pipefail

BASE=/mnt/ai/qwen4-35b-a3b-nvfp4
PORT=8005
OUT=/home/jun/bench/qwen4-5090-20261203/dflash2-20261204
PROBE=/home/jun/bench/qwen4-5090-20261203/probe.py
mkdir -p "$OUT"

restore_inkling() {
  ssh ripper 'systemctl --user reset-failed inkling-ingine-lane.service >/dev/null 2>&1; systemctl --user start inkling-ingine-lane.service >/dev/null 2>&1' || true
  for i in $(seq 45); do
    if curl -fsS -m 6 -o /dev/null http://100.85.215.59:8003/health; then
      printf '{"restored_inkling":true,"checked_at":"%s"}\n' "$(date -Iseconds)" > /home/jun/bench/qwen4-5090-20261203/dflash2-restoration.json
      echo "inkling restored and healthy"
      return 0
    fi
    sleep 4
  done
  printf '{"restored_inkling":false,"checked_at":"%s"}\n' "$(date -Iseconds)" > /home/jun/bench/qwen4-5090-20261203/dflash2-restoration.json
  echo "WARNING: inkling did not come back healthy" >&2
  return 1
}
trap 'ssh ripper 'docker rm -f qwen4-dflash-control >/dev/null 2>&1 || true'; restore_inkling' EXIT

ssh ripper 'docker rm -f qwen4-dflash-control >/dev/null 2>&1 || true; systemctl --user stop inkling-ingine-lane.service >/dev/null 2>&1 || true; pkill -f "apps/serve/ingine-serve --engine" >/dev/null 2>&1 || true; sleep 3; pkill -9 -f "apps/serve/ingine-serve --engine" >/dev/null 2>&1 || true; sleep 2' || true

free=$(ssh ripper 'nvidia-smi --query-gpu=memory.used --format=csv,noheader|head -1')
echo "GPU after free: $free"

ssh ripper "docker run -d --name qwen4-dflash-control --network host --gpus 'device=0' \
  -e PYTORCH_CUDA_ALLOC_CONF=expandable_segments:True -e HF_HUB_DISABLE_XET=1 \
  -v $BASE:/model:ro lmsysorg/sglang:qwen4 \
  python3 -m sglang.launch_server \
    --model-path /model --served-model-name qwen4-35b-a3b \
    --ple-offload-embedding --mem-fraction-static 0.90 --max-total-tokens 32768 \
    --trust-remote-code --attention-backend triton --kv-cache-dtype fp8_e4m3 \
    --linear-attn-decode-backend flashinfer --mamba-ssm-dtype bfloat16 \
    --cuda-graph-max-bs-decode 16 --cuda-graph-backend-decode=disabled \
    --host 0.0.0.0 --port $PORT >/dev/null"

ready=0
for i in $(seq 60); do
  if ssh ripper "curl -fsS -m 6 -o /dev/null http://127.0.0.1:$PORT/health"; then ready=1; break; fi
  if ! ssh ripper 'docker ps --format "{{.Names}}" | grep -qx qwen4-dflash-control'; then
    echo "C: container died during startup" >&2
    ssh ripper 'docker logs --tail 80 qwen4-dflash-control 2>&1 | tail -50' > "$OUT/C.startup.log" || true
    exit 12
  fi
  sleep 20
done
[ "$ready" -eq 1 ] || { echo "C: never healthy" >&2; ssh ripper 'docker logs --tail 100 qwen4-dflash-control 2>&1 | tail -60' > "$OUT/C.startup.log" || true; exit 13; }

python3 "$PROBE" "http://100.85.215.59:$PORT/v1" qwen4-35b-a3b --reps 3 --max-tokens 256 \
  --label "no speculation, decode graphs off (control for the DFlash arms)" \
  > "$OUT/C.probe.json" 2> "$OUT/C.probe.err" || true
jq -c '{label,decode_tok_s_median,decode_tok_s_min,decode_tok_s_max,ttft_s_median,chars:.reps[0].chars,error:(.reps[0].error//null)}' "$OUT/C.probe.json" 2>/dev/null || tail -3 "$OUT/C.probe.err"
jq -r '.reps[0].text // ""' "$OUT/C.probe.json" > "$OUT/C.text.txt" 2>/dev/null || true

python3 - "$OUT" <<'PY'
import json, sys, pathlib
out = pathlib.Path(sys.argv[1])
def load(n):
    p = out / f"{n}.probe.json"
    try: return json.loads(p.read_text())
    except Exception: return None
c, r, s = load("C"), load("R"), load("S")
def sim(a, b):
    if not a or not b: return None
    import difflib; return round(difflib.SequenceMatcher(None, a, b).ratio(), 3)
txt = {}
for n in ("C", "R", "S"):
    p = out / f"{n}.text.txt"
    txt[n] = p.read_text() if p.exists() else ""
summary = {}
for n, d in (("C", c), ("R", r), ("S", s)):
    if d:
        summary[n] = {k: d.get(k) for k in ("label", "decode_tok_s_median", "decode_tok_s_min", "decode_tok_s_max", "ttft_s_median")}
summary["output_comparison"] = {
    "S_vs_R_similarity": sim(txt["S"], txt["R"]),
    "C_vs_R_similarity": sim(txt["C"], txt["R"]),
    "C_vs_S_similarity": sim(txt["C"], txt["S"]),
}
(out / "summary-with-control.json").write_text(json.dumps(summary, indent=2))
print(json.dumps(summary, indent=2))
PY
