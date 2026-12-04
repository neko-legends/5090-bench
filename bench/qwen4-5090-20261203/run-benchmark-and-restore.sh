#!/usr/bin/env bash
# Isolate Qwen generation, always return the incumbent afterward, even on a
# generation failure. The service startup itself is separate: its container is
# already launched, so this driver never races a duplicate name into existence.
set -Eeuo pipefail
RESULT=${RESULT:-/home/jun/nest/scripts/model-role-bench/results/2026-12-04-qwen4-nvfp4-final}
LOG=/home/jun/bench/qwen4-5090-20261203
mkdir -p "$RESULT" "$LOG"
BENCH_STARTED=0
restore() {
  set +e
  if [ "$BENCH_STARTED" -eq 1 ]; then
    printf '%s restoring Qwen shutdown and incumbent Inkling\n' "$(date -Is)"
    ssh ripper 'docker rm -f qwen4-host >/dev/null 2>&1 || true; systemctl --user start inkling-ingine.service'
    ssh ripper 'for i in $(seq 25); do curl -fsS -m 4 http://127.0.0.1:8003/health | grep -q "400000" && exit 0; sleep 3; done; exit 1'
    ok=$?
    printf '{"restored_inkling":%s,"checked_at":"%s"}\n' "$([ "$ok" -eq 0 ] && printf true || printf false)" "$(date -Is)" > "$LOG/restoration.json"
    return "$ok"
  else
    printf '{"restored_inkling":null,"reason":"benchmark never started; driver made no GPU change"}\n' > "$LOG/restoration.json"
  fi
}
trap 'rc=$?; restore; rr=$?; exit $(( rc != 0 ? rc : rr ))' EXIT

ready=0
for i in $(seq 90); do
  if ssh ripper 'curl -fsS -m 6 -o /dev/null http://127.0.0.1:8005/health'; then ready=1; break; fi
  sleep 20
done
[ "$ready" -eq 1 ] || { printf 'Qwen did not become healthy within 30 minutes\n' >&2; exit 10; }
ssh ripper 'docker exec qwen4-host ps -eo args | grep "^python3 -m sglang.launch_server"' | tee "$LOG/serving-command.txt"
BENCH_STARTED=1
cd /home/jun/nest/scripts/model-role-bench
.venv/bin/python run_bench.py \
  --roles builder,reviewer,synthesis,if,batch \
  --models qwen4-35b-a3b \
  --candidate-base http://100.85.215.59:8005/v1 --candidate-key dummy \
  --date 2026-12-04-qwen4-nvfp4-final --runs 2 --workers 1 --budget 15 --no-allowlist
rc=$?
cp -a "$RESULT/." "$LOG/canonical-role-bench/"
exit "$rc"
