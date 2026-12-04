#!/usr/bin/env bash
# Two arms of the DFlash2 recipe on the 5090, back to back, then the incumbent restored.
#
#   S = Jun's published config: SGLANG_SIMULATE_ACC_LEN=4.5 (forced acceptance)
#   R = the same recipe with the simulate knob UNSET: real draft acceptance
#
# Both use the same base weights, the same draft model, the same flags and the same
# probe prompt, so the only difference is whether acceptance is asserted or measured.
# SGLANG_SIMULATE_ACC_LEN is documented in SGLang's own source as a benchmark knob that
# "forces the DFlash acceptance length", so S is a ceiling, not a measurement.
set -Eeuo pipefail
LOG=/home/jun/bench/qwen4-5090-20261203
OUT="$LOG/dflash2-20261204"
mkdir -p "$OUT"
BASE=/mnt/ai/qwen4-35b-a3b-nvfp4
DRAFT=/mnt/ai/qwen4-dflash2
PORT=8005
PROBE=$LOG/probe.py

cleanup_container() { ssh ripper 'docker rm -f qwen4-dflash >/dev/null 2>&1 || true'; }

restore() {
  set +e
  cleanup_container
  for i in $(seq 20); do
    pgrep -f 'apps/serve/ingine-serve --engine' >/dev/null || break
    ssh ripper 'pkill -f "apps/serve/ingine-serve --engine"' 2>/dev/null || true
    sleep 2
  done
  ssh ripper 'systemctl --user reset-failed inkling-ingine-lane.service 2>/dev/null; systemctl --user start inkling-ingine-lane.service'
  for i in $(seq 40); do
    if ssh ripper 'curl -fsS -m 5 -o /dev/null http://127.0.0.1:8003/health'; then
      ssh ripper 'curl -fsS -m 25 -o /dev/null http://127.0.0.1:8003/v1/chat/completions -H "Content-Type: application/json" -d "{\"model\":\"inkling-2-mini-abliterated\",\"messages\":[{\"role\":\"user\",\"content\":\"Reply exactly OK\"}],\"max_tokens\":200,\"temperature\":0}"'
      printf '{"restored_inkling":true,"checked_at":"%s"}\n' "$(date -Is)" > "$LOG/dflash2-restoration.json"
      return 0
    fi
    sleep 4
  done
  printf '{"restored_inkling":false,"checked_at":"%s"}\n' "$(date -Is)" > "$LOG/dflash2-restoration.json"
  return 1
}
trap 'rc=$?; restore; rr=$?; exit $(( rc != 0 ? rc : rr ))' EXIT

free_gpu() {
  ssh ripper 'systemctl --user stop inkling-ingine-lane.service' || true
  local freed=0 used=99999
  for i in $(seq 40); do
    used=$(ssh ripper 'nvidia-smi --query-gpu=memory.used --format=csv,noheader | head -1' | tr -dc '0-9')
    if [ "${used:-99999}" -lt 600 ]; then freed=1; break; fi
    if [ "$i" -eq 12 ] || [ "$i" -eq 25 ]; then
      ssh ripper 'pkill -f "apps/serve/ingine-serve --engine"' 2>/dev/null || true
    fi
    sleep 3
  done
  [ "$freed" -eq 1 ] || { printf 'GPU never freed (last %s MiB)\n' "$used" >&2; return 11; }
  printf 'GPU free (%s MiB)\n' "$used"
}

serve() { # $1 = arm name, $2 = extra env assignments, $3 = extra server flags
  cleanup_container
  local envargs=""
  for kv in $2; do envargs="$envargs -e $kv"; done
  ssh ripper "docker run -d --name qwen4-dflash --network host --gpus 'device=0' \
    -e PYTORCH_CUDA_ALLOC_CONF=expandable_segments:True -e HF_HUB_DISABLE_XET=1 $envargs \
    -v $BASE:/model:ro -v $DRAFT:/draft:ro lmsysorg/sglang:qwen4 \
    python3 -m sglang.launch_server \
      --model-path /model --served-model-name qwen4-35b-a3b \
      --speculative-algorithm DFLASH --speculative-draft-model-path /draft \
      --ple-offload-embedding --mem-fraction-static 0.90 --max-total-tokens 32768 \
      --trust-remote-code --attention-backend triton --kv-cache-dtype fp8_e4m3 \
      --linear-attn-decode-backend flashinfer \
      --mamba-ssm-dtype bfloat16 \
      --cuda-graph-max-bs-decode 16 $3 \
      --host 0.0.0.0 --port $PORT >/dev/null"
  local ready=0
  for i in $(seq 60); do
    if ssh ripper "curl -fsS -m 6 -o /dev/null http://127.0.0.1:$PORT/health"; then ready=1; break; fi
    if ! ssh ripper 'docker ps --format "{{.Names}}" | grep -qx qwen4-dflash'; then
      printf '%s: container died during startup\n' "$1" >&2
      ssh ripper 'docker logs --tail 60 qwen4-dflash 2>&1 | tail -40' > "$OUT/$1.startup.log" || true
      return 12
    fi
    sleep 20
  done
  [ "$ready" -eq 1 ] || { printf '%s: never healthy\n' "$1" >&2; ssh ripper 'docker logs --tail 80 qwen4-dflash 2>&1 | tail -50' > "$OUT/$1.startup.log" || true; return 13; }
  ssh ripper 'docker exec qwen4-dflash sh -c "env | grep -E \"SGLANG_SIMULATE\" | sort"' > "$OUT/$1.env.txt" 2>/dev/null || true
}

run_arm() { # $1 = arm, $2 = env, $3 = label, $4 = extra server flags
  printf '\n=== %s ===\n' "$1"
  free_gpu
  serve "$1" "$2" "${4:-}" || return $?
  python3 "$PROBE" "http://100.85.215.59:$PORT/v1" qwen4-35b-a3b --reps 3 --max-tokens 256 --label "$3" > "$OUT/$1.probe.json" 2> "$OUT/$1.probe.err" || true
  jq -c '{label,decode_tok_s_median,decode_tok_s_min,decode_tok_s_max,ttft_s_median,chars:.reps[0].chars,error:(.reps[0].error//null)}' "$OUT/$1.probe.json" 2>/dev/null || tail -3 "$OUT/$1.probe.err"
  # identical greedy prompt: if the emit differs from the other arm, acceptance was forced
  jq -r '.reps[0].text // ""' "$OUT/$1.probe.json" > "$OUT/$1.text.txt" 2>/dev/null || true
  cleanup_container
}

run_arm R "" "real DFlash acceptance, decode graphs off (the build cannot capture them)" "--cuda-graph-backend-decode=disabled"
run_arm S "SGLANG_SIMULATE_ACC_LEN=4.5 SGLANG_SIMULATE_ACC_TOKEN_MODE=real-draft-token" "simulated acc 4.5, decode graphs off" "--cuda-graph-backend-decode=disabled"

python3 - "$OUT" <<'PY'
import json, pathlib, sys, difflib
out = pathlib.Path(sys.argv[1])
rows = {}
for arm in ("S", "R"):
    p = out / f"{arm}.probe.json"
    if not p.exists():
        rows[arm] = {"error": "no probe output"}
        continue
    d = json.load(open(p))
    rows[arm] = {k: d.get(k) for k in ("label", "decode_tok_s_median", "decode_tok_s_min", "decode_tok_s_max", "ttft_s_median")}
st = (out / "S.text.txt")
rt = (out / "R.text.txt")
same = None
if st.exists() and rt.exists():
    a, b = st.read_text(), rt.read_text()
    if a.strip() and b.strip():
        same = {"identical": a == b, "similarity": round(difflib.SequenceMatcher(None, a, b).ratio(), 4), "S_chars": len(a), "R_chars": len(b)}
rows["output_comparison"] = same
print(json.dumps(rows, indent=2))
(out / "summary.json").write_text(json.dumps(rows, indent=2))
PY
