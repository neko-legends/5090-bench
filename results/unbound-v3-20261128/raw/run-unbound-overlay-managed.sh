#!/usr/bin/env bash
set -Eeuo pipefail
cd /home/jun/bench/inkblot-overlay-vision-20261127
remote() { ssh -o BatchMode=yes -o ConnectTimeout=6 ripper "$@"; }
tunnel=''
restore() {
    local rc=$?
    trap - EXIT
    if [[ -n "$tunnel" ]]; then kill "$tunnel"; fi
    if ! remote 'D=/mnt/ai/unbound-v3-14d5c3e/run; if [[ -s "$D/pid-unbound-ov" ]]; then p=$(<"$D/pid-unbound-ov"); if [[ -r /proc/$p/cmdline ]] && grep -zqFx unbound-v3-abliterated /proc/$p/cmdline; then "$D/srv.sh" stop unbound-ov || exit; fi; fi; ~/.local/bin/ingine start'; then rc=1; fi
    exit "$rc"
}
remote 'curl -fsS --max-time 4 http://100.85.215.59:8003/health'
trap restore EXIT
trap 'exit 143' TERM INT
remote '~/.local/bin/ingine stop'
ssh -o BatchMode=yes -o ExitOnForwardFailure=yes -o ServerAliveInterval=10 -N -L 18013:127.0.0.1:8013 ripper &
tunnel=$!
python3 -u ov.py arm unbound-ov
