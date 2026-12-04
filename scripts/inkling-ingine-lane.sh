#!/usr/bin/env bash
# inkling-ingine-lane.sh — the durable boot entrypoint for the pinned ripper lane
# (RTX 5090, port 8003, Inkling-2-Mini abliterated on ingine, 400,000 context).
#
# Why this exists (2026-11-28): `ingine start` creates a TRANSIENT
# `inkling-ingine.service` through `systemd-run --unit=inkling-ingine`. Nothing
# enables it, so after a reboot or `systemctl --user stop` the lane is simply
# gone — and the box has no other start path (checked: no default.target.wants
# entry, no cron, no installer step; `systemctl --user is-enabled` says
# `transient`). Worse, a PERSISTENT unit of that same name cannot be installed:
# `systemd-run --unit=inkling-ingine` then fails with "Unit ... was already
# loaded or has a fragment file", which breaks `ingine start` itself.
#
# So this uses a different, static unit name and calls the same `ingine start`
# script the operator uses. `ingine start` is idempotent: it probes /health
# first and returns "already running" without touching the running server, so a
# login, a reboot, and a manual start converge on one engine.
#
# Runs ON ripper (the 5090 host), not on the nest box.
#
#   bash scripts/inkling-ingine-lane.sh start      start (or confirm) the lane
#   bash scripts/inkling-ingine-lane.sh stop       stop it
#   bash scripts/inkling-ingine-lane.sh status     one-screen state; exit 0 only when healthy
#   bash scripts/inkling-ingine-lane.sh verify     stop -> unit start -> window/pin/inference proof
#   bash scripts/inkling-ingine-lane.sh install    install + enable the systemd user unit
#   bash scripts/inkling-ingine-lane.sh uninstall  remove the unit, leave the engine alone
#   bash scripts/inkling-ingine-lane.sh --check    drift report only; exit 1 on drift
#
# Hard pins: 400 W power cap (the vendor unit owns it, this never touches it),
# FP8 dense weights + FP8 KV + speculative decoding from the installer's
# profile, INGINE_CTX=400000 from ~/.config/ingine/env.
set -uo pipefail

INGINE_ROOT="${INKLING_INGINE_ROOT:-/mnt/ai/inkling-2-mini-abliterated-ingine}"
INGINE="$INGINE_ROOT/scripts/ingine"
ENV_FILE="${INGINE_ENV_FILE:-$HOME/.config/ingine/env}"
UNIT="inkling-ingine-lane.service"
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
# The transient unit `ingine start` creates. Named here so the clash is explicit.
TRANSIENT_UNIT="inkling-ingine"
HOST_EXPECT="${INKLING_INGINE_HOST:-100.85.215.59}"
PORT_EXPECT="${INKLING_INGINE_PORT:-8003}"
CTX_EXPECT="${INKLING_INGINE_CTX:-400000}"
MODEL_EXPECT="${INKLING_INGINE_MODEL:-inkling-2-mini-abliterated}"
# The 5090 is index 0 on ripper (00000000:01:00.0); the 3090 is index 1.
EXPECT_GPU="${INKLING_INGINE_GPU_INDEX:-0}"

PYTHON="${INKLING_INGINE_PYTHON:-/usr/bin/python3}"

say() { printf '%s\n' "$*"; }
die() { printf 'inkling-ingine-lane: %s\n' "$*" >&2; exit 1; }

[[ -x "$INGINE" ]] || die "no ingine launcher at $INGINE (set INKLING_INGINE_ROOT)"
[[ -x "$PYTHON" ]] || die "no python3 at $PYTHON"

env_ctx() { sed -n 's/^INGINE_CTX=//p' "$ENV_FILE" 2>/dev/null | tail -1; }
env_value() { sed -n "s/^$1=//p" "$ENV_FILE" 2>/dev/null | tail -1; }

base_url() {
    local host
    host="$(env_value HOST)"; host="${host:-127.0.0.1}"
    [[ "$host" == "0.0.0.0" ]] && host=127.0.0.1
    printf 'http://%s:%s' "$host" "$(env_value PORT || echo 8003)"
}

health() { curl -fsS --max-time 5 "$(base_url)/health" 2>/dev/null; }

# The engine's context and the card it actually runs on, from evidence rather
# than configuration: --max-ctx from its own cmdline, and the GPU index the
# driver attributes its compute context to (nvidia-smi). `ingine-serve` is
# started without CUDA_VISIBLE_DEVICES, so the card is whatever the runtime
# picked — asserting the driver's answer is the only honest check.
engine_facts() {
    local pid ctx gpu
    for pid in /proc/[0-9]*; do
        [[ -r "$pid/cmdline" ]] || continue
        tr '\0' '\n' < "$pid/cmdline" 2>/dev/null | grep -q 'ingine-serve' || continue
        ctx="$(tr '\0' '\n' < "$pid/cmdline" 2>/dev/null | awk '/^--max-ctx$/{getline; print}')"
        gpu="$(nvidia-smi --query-compute-apps=pid,gpu_uuid --format=csv,noheader 2>/dev/null \
               | awk -F', ' -v want="${pid##*/}" '$1==want{print $2}' | head -1)"
        local gpu_index=""
        if [[ -n "$gpu" ]]; then
            gpu_index="$(nvidia-smi --query-gpu=index,uuid --format=csv,noheader 2>/dev/null \
                         | awk -F', ' -v want="$gpu" '$2==want{print $1}' | head -1)"
        fi
        printf 'pid=%s max_ctx=%s gpu_index=%s\n' "${pid##*/}" "${ctx:-unset}" "${gpu_index:-unattributed}"
        return 0
    done
    return 1
}

cmd_start() {
    [[ -f "$ENV_FILE" ]] || die "no ingine env at $ENV_FILE"
    local ctx
    ctx="$(env_ctx)"
    [[ "$ctx" == "$CTX_EXPECT" ]] || die "INGINE_CTX is '${ctx:-unset}' in $ENV_FILE, expected $CTX_EXPECT"
    # `ingine start` probes /health first and prints "Already running" without
    # touching the server, so this is safe to run on every login.
    "$INGINE" start
}

cmd_stop() { "$INGINE" stop; }

cmd_status() {
    local rc=0 h facts
    say "root:     $INGINE_ROOT"
    say "env:      $ENV_FILE (INGINE_CTX=$(env_ctx), HOST=$(env_value HOST || echo 127.0.0.1), PORT=$(env_value PORT || echo 8003))"
    local unit_state
    unit_state="$(systemctl --user is-enabled "$UNIT" 2>/dev/null || true)"
    say "unit:     $UNIT (${unit_state:-not-installed})"
    if facts="$(engine_facts)"; then
        say "engine:   $facts"
        case "$facts" in
            *"max_ctx=unset"*) say "engine:   no --max-ctx on the command line" >&2; rc=1 ;;
            *"max_ctx=$CTX_EXPECT"*) : ;;
            *) say "engine:   max_ctx is not $CTX_EXPECT" >&2; rc=1 ;;
        esac
        case "$facts" in
            *"gpu_index=$EXPECT_GPU"*) : ;;
            *) say "engine:   runs on GPU $facts, expected the 5090 at index $EXPECT_GPU" >&2; rc=1 ;;
        esac
    else
        say "engine:   not running"; rc=1
    fi
    if h="$(health)"; then
        say "health:   $h"
    else
        say "health:   not answering at $(base_url)"; rc=1
    fi
    local window
    window="$(curl -fsS --max-time 5 "$(base_url)/v1/models" 2>/dev/null | "$PYTHON" -c 'import json,sys; d=json.load(sys.stdin); print((d.get("data") or [{}])[0].get("max_model_len"))' 2>/dev/null)"
    if [[ "$window" == "$CTX_EXPECT" ]]; then
        say "window:   $window (as pinned)"
    else
        say "window:   served ${window:-unknown}, expected $CTX_EXPECT" >&2
        rc=1
    fi
    local power
    power="$(nvidia-smi --query-gpu=index,name,power.limit --format=csv,noheader 2>/dev/null | head -2)"
    [[ -n "$power" ]] && say "gpus:     $power"
    return $rc
}

cmd_verify() {
    local stamp log
    stamp="$(date +%Y%m%dT%H%M%S)"
    mkdir -p "$HOME/inkling-400k-lane-logs"
    log="$HOME/inkling-400k-lane-logs/verify-$stamp.log"
    {
        say "== verify $stamp (boot-equivalent: the unit's own ExecStart, from stopped)"
        say "-- stopping"
        cmd_stop || die "stop failed"
        for _ in $(seq 60); do health >/dev/null || break; sleep 1; done
        health >/dev/null && die "still answering after stop"
        say "-- starting via the installed unit"
        local t0 t1 waited=0
        t0=$(date +%s)
        systemctl --user start "$UNIT" || die "systemctl --user start $UNIT failed"
        t1=$(date +%s); say "unit start returned after $((t1 - t0)) s"
        until health >/dev/null; do
            (( waited >= 900 )) && die "not healthy after ${waited}s"
            sleep 5; waited=$((waited + 5))
        done
        say "healthy after ${waited}s extra"
        say "-- status"
        cmd_status || die "status reported drift after a cold start"
        say "-- inference"
        "$PYTHON" - "$(base_url)" <<'PY'
import json, sys, urllib.request
base = sys.argv[1].rstrip("/")
body = json.dumps({"model": "inkling-2-mini-abliterated",
                   "messages": [{"role": "user", "content": "Reply with exactly: LANE-OK"}],
                   "max_tokens": 2048, "temperature": 0}).encode()
req = urllib.request.Request(base + "/v1/chat/completions", body, {"Content-Type": "application/json"})
try:
    with urllib.request.urlopen(req, timeout=900) as r:
        payload = json.load(r)
except Exception as exc:
    print(f"INFERENCE FAILED: {exc}")
    sys.exit(1)
choice = (payload.get("choices") or [{}])[0]
content = (choice.get("message") or {}).get("content") or ""
usage = payload.get("usage") or {}
print(f"content={content!r} prompt_tokens={usage.get('prompt_tokens')} completion_tokens={usage.get('completion_tokens')}")
sys.exit(0 if "LANE-OK" in content else 1)
PY
        say "RESULT: PASS"
    } 2>&1 | tee "$log"
    local rc=${PIPESTATUS[0]}
    [[ $rc -eq 0 ]] || die "verify FAILED (log: $log)"
    say "log: $log"
}

unit_text() {
    cat <<UNIT
# Installed by 5090-bench/scripts/inkling-ingine-lane.sh install (2026-11-28).
# Durable boot entrypoint for the ripper Inkling lane.
#
# The unit name is NOT $TRANSIENT_UNIT: \`ingine start\` creates a transient
# service by that name through systemd-run, and a persistent unit of the same
# name makes systemd-run fail ("Unit ... was already loaded or has a fragment
# file"), which would break \`ingine start\` itself.
[Unit]
Description=Inkling-2-Mini abliterated (ingine) lane on $HOST_EXPECT:$PORT_EXPECT, ${CTX_EXPECT} context
Documentation=file:///mnt/ai/inkling-2-mini-abliterated-ingine/scripts/ingine
After=default.target
ConditionPathExists=$INGINE

[Service]
Type=oneshot
# NOT RemainAfterExit=yes: with it the unit stays "active (exited)", so a later
# \`systemctl --user start\` is a silent no-op and a lane that died could never be
# restarted by the unit. Without it the unit goes inactive when start returns,
# which is correct: the engine is owned by ingine's own transient unit, and every
# start probes /health before doing anything.
# Loading ~20 GB of weights; ingine's own INGINE_START_TIMEOUT is 300 s.
TimeoutStartSec=1800
ExecStart=/usr/bin/env bash $INGINE start
# No ExecStop, on purpose. Without RemainAfterExit a oneshot unit deactivates the
# moment ExecStart returns, and systemd then runs ExecStop -- measured: the engine
# was killed 0 s after a successful start ("Ready after 4 s" then "Stopped.").
# Stopping belongs to \`bash inkling-ingine-lane.sh stop\` / \`ingine stop\`, which
# drain the server properly; \`systemctl --user stop\` here only clears unit state.
Nice=5

[Install]
WantedBy=default.target
UNIT
}

cmd_install() {
    local target="$UNIT_DIR/$UNIT"
    # Guard the exact failure this design exists to avoid.
    if [[ -f "$UNIT_DIR/$TRANSIENT_UNIT.service" ]]; then
        die "$UNIT_DIR/$TRANSIENT_UNIT.service exists; it would break 'ingine start'. Remove it first."
    fi
    mkdir -p "$UNIT_DIR"
    if [[ -f "$target" ]] && cmp -s <(unit_text) "$target"; then
        say "unit already installed and identical: $target"
    else
        [[ -f "$target" ]] && cp -a "$target" "$target.bak-$(date +%Y%m%dT%H%M%S)"
        unit_text > "$target"
        say "installed: $target"
    fi
    systemctl --user daemon-reload
    # A unit that was "active (exited)" under the old RemainAfterExit=yes keeps that
    # state through daemon-reload; without this stop the next start is a no-op.
    systemctl --user stop "$UNIT" >/dev/null 2>&1 || true
    systemctl --user reset-failed "$UNIT" >/dev/null 2>&1 || true
    systemctl --user enable "$UNIT" >/dev/null 2>&1 || die "could not enable $UNIT"
    say "enabled: $UNIT"
    say "NOTE: ripper has Linger=$(loginctl show-user "$USER" -p Linger --value 2>/dev/null), so this starts at the next graphical login, not at boot before login."
}

cmd_uninstall() {
    local target="$UNIT_DIR/$UNIT"
    systemctl --user disable --now "$UNIT" >/dev/null 2>&1 || true
    [[ -f "$target" ]] && rm -f "$target" && say "removed: $target"
    systemctl --user daemon-reload
    say "the engine was left as it is; stop it with: $INGINE stop"
}

cmd_check() {
    local rc=0 ctx
    ctx="$(env_ctx)"
    [[ "$ctx" == "$CTX_EXPECT" ]] || { say "drift: INGINE_CTX is '${ctx:-unset}', expected $CTX_EXPECT"; rc=1; }
    if [[ -f "$UNIT_DIR/$UNIT" ]]; then
        cmp -s <(unit_text) "$UNIT_DIR/$UNIT" || { say "drift: $UNIT differs from this script"; rc=1; }
        systemctl --user is-enabled "$UNIT" >/dev/null 2>&1 || { say "drift: $UNIT is not enabled"; rc=1; }
    else
        say "drift: $UNIT is not installed (durable boot missing)"; rc=1
    fi
    [[ -f "$UNIT_DIR/$TRANSIENT_UNIT.service" ]] && { say "drift: a persistent $TRANSIENT_UNIT.service would break ingine start"; rc=1; }
    [[ $rc -eq 0 ]] && say "inkling ingine lane: in sync (ctx $CTX_EXPECT, unit enabled)"
    return $rc
}

case "${1:-status}" in
    start) cmd_start ;;
    stop) cmd_stop ;;
    status) cmd_status ;;
    verify) cmd_verify ;;
    install) cmd_install ;;
    uninstall) cmd_uninstall ;;
    --check|check) cmd_check ;;
    -h|--help|help) sed -n '2,40p' "$0" | sed 's/^# \{0,1\}//' ;;
    *) die "unknown command '$1' (start|stop|status|verify|install|uninstall|--check)" ;;
esac
