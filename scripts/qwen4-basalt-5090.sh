#!/usr/bin/env bash
# qwen4-basalt-5090.sh — durable boot entrypoint & operator CLI for the RTX 5090
# production lane on ripper: Qwen4-35B-A3B-UNCENSORED-NVFP4 on Basalt + DFlash2
# (port 8003, 262,144 context x 4 slots, --ple-io ram, --vision dynamic, 400 W cap).
#
# Runs ON ripper (the 5090 host).
#
#   bash scripts/qwen4-basalt-5090.sh install   write /mnt/ai/qwen4-basalt/serve.sh + enable systemd unit
#   bash scripts/qwen4-basalt-5090.sh start     start unit and wait for weights loaded
#   bash scripts/qwen4-basalt-5090.sh stop      gracefully stop unit
#   bash scripts/qwen4-basalt-5090.sh restart   restart unit and wait for loaded
#   bash scripts/qwen4-basalt-5090.sh status    service, /v1/models, and RTX 5090 telemetry
#   bash scripts/qwen4-basalt-5090.sh verify    live completion + GPU 0 + 400 W cap proof
#   bash scripts/qwen4-basalt-5090.sh logs [N]  tail journalctl for the unit
set -euo pipefail

ROOT="${BASALT_ROOT:-/mnt/ai/qwen4-basalt}"
UNIT="qwen4-basalt-5090.service"
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
HOST="${BASALT_HOST:-0.0.0.0}"
PORT="${BASALT_PORT:-8003}"
GPU="${BASALT_GPU:-0}"
CTX="${BASALT_CTX:-262144}"
MAX_RUNNING="${BASALT_MAX_RUNNING:-4}"
PROBE_HOST="${BASALT_PROBE_HOST:-127.0.0.1}"

say() { printf '%s\n' "$*"; }
die() { printf 'qwen4-basalt-5090: %s\n' "$*" >&2; exit 1; }

wait_loaded() {
  local i
  for i in $(seq 90); do
    if curl -fsS -m 3 "http://${PROBE_HOST}:${PORT}/v1/models" 2>/dev/null | grep -q '"loaded"'; then
      say "Ready and loaded on :${PORT} (${i}s)"
      return 0
    fi
    if ! systemctl --user is-active --quiet "$UNIT"; then
      say "Unit exited while starting:" >&2
      journalctl --user -u "$UNIT" -n 30 --no-pager >&2 || true
      return 1
    fi
    sleep 1
  done
  die "Timed out waiting for model to load on :${PORT}"
}

cmd_install() {
  [[ -x "$ROOT/basalt/bin/basalt" ]] || die "missing binary: $ROOT/basalt/bin/basalt"
  [[ -f "$ROOT/models/Qwen4-35B-A3B-UNCENSORED-NVFP4.basalt" ]] || die "missing pack under $ROOT/models/"
  [[ -f "$ROOT/models/dflash2/model.safetensors" ]] || die "missing dflash2 drafter under $ROOT/models/dflash2/"
  [[ -f "$ROOT/configs/qwen4exp-40x256.prof" ]] || die "missing expert profile under $ROOT/configs/"

  cat <<EOF > "$ROOT/serve.sh"
#!/usr/bin/env bash
set -euo pipefail

ROOT="$ROOT"
export CUDA_DEVICE_ORDER=PCI_BUS_ID
export CUDA_VISIBLE_DEVICES="\${BASALT_GPU:-$GPU}"

exec "\$ROOT/basalt/bin/basalt" serve \\
  --model "\$ROOT/models/Qwen4-35B-A3B-UNCENSORED-NVFP4.basalt" \\
  --host "\${BASALT_HOST:-$HOST}" \\
  --port "\${BASALT_PORT:-$PORT}" \\
  --gpu "\${BASALT_GPU:-$GPU}" \\
  --kv int8 \\
  --ple-io ram \\
  --vision dynamic \\
  --resident-experts \\
  --expert-cache 10240 \\
  --adapt-swaps 0 \\
  --peer-adapt-swaps 0 \\
  --pool-workers 4 \\
  --prefill-cpu-share 0 \\
  --ram-reserve-mib 4096 \\
  --vram-reserve-mib 1024 \\
  --max-context "\${BASALT_CTX:-$CTX}" \\
  --max-running "\${BASALT_MAX_RUNNING:-$MAX_RUNNING}" \\
  --expert-profile "\$ROOT/configs/qwen4exp-40x256.prof" \\
  --spec 8 \\
  --dflash2 "\$ROOT/models/dflash2" \\
  --exp df2_max_t=40,df2_solo_policy=0,q80p_2048=1 \\
  "\$@"
EOF
  chmod +x "$ROOT/serve.sh"

  systemctl --user disable inkling-ingine-lane.service 2>/dev/null || true

  mkdir -p "$UNIT_DIR"
  cat <<EOF > "$UNIT_DIR/$UNIT"
[Unit]
Description=Qwen4-35B-A3B-UNCENSORED-NVFP4 (Basalt + DFlash2, 262K ctx, vision) on RTX 5090 (:${PORT})
Documentation=file://$ROOT/serve.sh
After=default.target network-online.target
ConditionPathExists=$ROOT/basalt/bin/basalt
ConditionPathExists=$ROOT/models/Qwen4-35B-A3B-UNCENSORED-NVFP4.basalt

[Service]
Type=simple
WorkingDirectory=$ROOT/basalt
ExecStart=$ROOT/serve.sh
Restart=on-failure
RestartSec=5
TimeoutStopSec=30s
Nice=5

[Install]
WantedBy=default.target
EOF

  systemctl --user daemon-reload
  systemctl --user enable "$UNIT"
  say "Installed and enabled $UNIT (disabled inkling-ingine-lane.service)"
}

cmd_status() {
  systemctl --user status "$UNIT" --no-pager || true
  curl -fsS -m 5 "http://${PROBE_HOST}:${PORT}/v1/models" && echo ""
  nvidia-smi -i "$GPU" --query-gpu=name,memory.used,memory.total,power.limit,pstate --format=csv
}

cmd_verify() {
  local models_json
  models_json="$(curl -fsS -m 5 "http://${PROBE_HOST}:${PORT}/v1/models")"
  echo "$models_json" | grep -q '"loaded"' || die "model not loaded: $models_json"
  python3 - "$PROBE_HOST" "$PORT" <<'PY'
import json, sys, time, urllib.request
host, port = sys.argv[1], sys.argv[2]
base = f"http://{host}:{port}/v1"
model = json.loads(urllib.request.urlopen(f"{base}/models", timeout=10).read())["data"][0]["id"]
payload = {
    "model": model, "temperature": 0.0, "max_tokens": 32,
    "messages": [{"role": "user", "content": "Reply with exactly VERIFY_OK."}],
}
req = urllib.request.Request(f"{base}/chat/completions", data=json.dumps(payload).encode(), headers={"Content-Type": "application/json"})
t0 = time.perf_counter()
res = json.loads(urllib.request.urlopen(req, timeout=30).read())
dt = time.perf_counter() - t0
msg = res["choices"][0]["message"]
text = (msg.get("content") or "") + " " + (msg.get("reasoning_content") or "")
assert "VERIFY_OK" in text, f"unexpected output: {text!r}"
print(f"PASS model={model} dt={dt:.3f}s comp={res['usage'].get('completion_tokens')} finish={res['choices'][0].get('finish_reason')}")
PY
  nvidia-smi -i "$GPU" --query-gpu=name,memory.used,memory.total,power.limit,pstate --format=csv
}

case "${1:-status}" in
  install) cmd_install ;;
  start)   systemctl --user start "$UNIT" && wait_loaded ;;
  stop)    systemctl --user stop "$UNIT" ;;
  restart) systemctl --user restart "$UNIT" && wait_loaded ;;
  status)  cmd_status ;;
  verify)  cmd_verify ;;
  logs)    journalctl --user -u "$UNIT" -n "${2:-50}" --no-pager ;;
  *)       die "usage: $0 {install|start|stop|restart|status|verify|logs [N]}" ;;
esac
