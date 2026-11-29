#!/usr/bin/env bash
set -Eeuo pipefail
ssh_r() { ssh -o BatchMode=yes -o ConnectTimeout=8 ripper "$@"; }
ssh_r 'cd ~/.config/ingine && grep -qx "INGINE_MODEL_DIR=/mnt/ai/inkblot-2-mini-fb0b924/Inkblot-2-mini" env && grep -qx INGINE_CTX=400000 env && cp -p --no-clobber env env.pre-unbound-1128 && cmp env env.pre-unbound-1128'
rollback() { rc=$?; trap - EXIT; if (( rc )); then ssh_r '~/.local/bin/ingine stop; cd ~/.config/ingine && cp -p env.pre-unbound-1128 env && ~/.local/bin/ingine start'; fi; exit "$rc"; }
trap rollback EXIT
trap 'exit 143' TERM INT
ssh_r 'set -e; ~/.local/bin/ingine stop; cd ~/.config/ingine; sed -i "s|^INGINE_MODEL_DIR=.*|INGINE_MODEL_DIR=/mnt/ai/unbound-v3-14d5c3e|" env; ~/.local/bin/ingine start'
ssh_r 'pid=$(systemctl --user show inkling-ingine -p MainPID --value); tr "\0" "\n" < /proc/$pid/cmdline | grep -Fx /mnt/ai/unbound-v3-14d5c3e'
python3 -u - <<'PY'
import runpy,json,urllib.request
r=runpy.run_path('/tmp/5090-400k-receipt.py'); ask,doc=r['ask'],r['doc']
with urllib.request.urlopen(r['BASE']+'/v1/models',timeout=10) as f:
    assert any(m['id']==r['MODEL'] and m['max_model_len']==400000 for m in json.load(f)['data'])
cal=ask(doc(500),mt=1,timeout=30); assert cal['ok'],cal
prompt=doc(int(403000/(cal['prompt_tokens']/500)),((.05,'CODE=A1B2'),(.5,'BEACON=QQ77'),(.95,'SUPERVISOR=OKONKWO')))
result=ask(prompt+'\n\nExtract CODE, BEACON and SUPERVISOR. Reply with exactly three lines.',mt=1024,timeout=240,extra={'chat_template_kwargs':{'enable_thinking':False}})
result['hits']=sum(s in (result.get('content') or '') for s in ['A1B2','QQ77','OKONKWO']); print(json.dumps(result)); assert result['ok'] and 388000<=result['prompt_tokens']<400000 and result['hits']==3
PY
