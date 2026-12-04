# Qwen4-35B-A3B-NVFP4 + DFlash2 on one RTX 5090 — the published 512 tok/s recipe does not reproduce

**Date:** 2026-12-04 · **GPU:** RTX 5090 32 GB, power limit 400 W (untouched) · **Stack:** `lmsysorg/sglang:qwen4`
**Model:** `RadixArk/Qwen4-35B-A3B-NVFP4` @ `7d83fac3` · **Draft:** `RadixArk/Qwen4-35B-A3B-Dflash2` @ `cb9d9b21`

The question was simple: a published recipe claims **512.1 tok/s**. Is that real draft
acceptance, or asserted acceptance length (`SGLANG_SIMULATE_ACC_LEN`)?

Answer: **neither.** The recipe cannot boot as written, and once it is made to boot, forcing
acceptance buys **+1.7 %** — while the whole speculative configuration runs **~19 % slower
than no speculation at all** and **~12× slower** than plain serving of the same model.
So 512.1 tok/s did not come from this configuration on this stack.

## The measurements

Identical greedy prompt, `temperature 0`, `max_tokens 256`, 3 reps each, one fixed server
config except for the one variable named. Every decode figure is a median of 3.

| Arm | Variable | decode tok/s | TTFT |
|---|---|---|---|
| **C — control** | no speculative algorithm, decode graphs **off** | **15.56** | 0.111 s |
| **R — real acceptance** | DFlash2, decode graphs **off** | **12.59** | 0.127 s |
| **S — simulated acceptance** | DFlash2 + `SGLANG_SIMULATE_ACC_LEN=4.5`, graphs **off** | **12.80** | 0.127 s |
| *reference* | no speculation, decode graphs **on** (earlier role bench) | *~181* | — |

- **Forcing acceptance length bought +1.7 %** (12.80 vs 12.59). That is the entire effect of
  the knob the published number depends on.
- **DFlash2 is a net loss here:** 12.59 vs the 15.56 control, i.e. **−19 %**. The draft model's
  verification costs more than it saves once CUDA graphs are out of the picture.
- **Graphs are everything.** Plain serving with decode graphs *on* ran ~181 tok/s in the
  role bench; every arm above is stuck at 13–16 tok/s because DFlash2 cannot capture decode
  graphs on this build. That handicap, not the draft model's quality, is what dominates.

S-vs-R emitted text differs (similarity **0.586**) on an identical greedy prompt: forcing
acceptance changes the trajectory, not just the timing. A tok/s measured that way is a
ceiling, not a measurement of the model.

## Why it cannot run as published — four defects, each from a real traceback, plus my own harness bug

1. **Missing `--mamba-ssm-dtype bfloat16`.** `--linear-attn-decode-backend flashinfer` on
   SM100+ refuses to start without it:
   `ValueError: --linear-attn-decode-backend flashinfer on SM100+ requires --mamba-ssm-dtype bfloat16, got None`
2. **Decode CUDA-graph capture fails on an unpinned CPU tensor** — and it reproduces with the
   simulate knob *unset*, so it is the DFlash verify path, not the sampler:
   `Exception: Capture cuda graph failed: Cannot copy between CPU and CUDA tensors during CUDA graph capture unless the CPU tensor is pinned.`
   Worked around here with `--cuda-graph-backend-decode=disabled`, which is why every arm is slow.
3. **`SGLANG_SIMULATE_ACC_LEN=4.5` does not measure anything real.** With the default
   `SGLANG_SIMULATE_ACC_METHOD=match-expected` it samples only floor/ceil (4 or 5 accepted
   tokens per step). Acceptance length is *asserted*, so any tok/s carrying this knob is a
   designed ceiling. Upstream's own comment says so — see **The source, quoted** below.
4. **The FP4 KV cache cannot take DFlash's fused prefix append:**
   `RuntimeError: copy_() does not support casting Float4_e2m1fn_x2 to different types. Source dtype is BFloat16 target dtype is Float4_e2m1fn_x2`
   The checkpoint resolves to `kv_cache_dtype: fp4_e4m3_block16`; the fused append is required
   at startup, so this is fatal for the whole speculative path. Booting at all required
   widening the KV cache to `--kv-cache-dtype fp8_e4m3`, which is itself a deviation from the
   published recipe.

5. **My own harness killed five runs before they could boot.** Every `eva-job.sh` run inherits
   `TimeoutStartUSec=1min 30s`, but an SGLang boot here takes ~12 minutes (autotune plus graph
   capture). systemd killed the launcher mid-boot and the driver's EXIT trap then removed the
   container, which is what the repeated `container died during startup` line actually meant.
   The log line `kill_process_tree called: parent_pid=1` is systemd, **not** an OOM. Fixed by
   launching with `systemd-run --property=TimeoutStartSec=0`. Anyone re-running this on a
   similar harness should set that first, or they will chase the model for an environment bug
   exactly as I did.

## What this does and does not establish

- **Established:** on this SGLang build + these weights, the published recipe cannot boot;
  with the minimum changes to make it boot, DFlash2 is slower than no speculation and forcing
  acceptance adds ~2 %; 512.1 tok/s is therefore not a property of this configuration here.
- **Not established:** that DFlash2 is intrinsically slow. Every arm above runs with decode
  graphs disabled, which is a large handicap. A run with graphs enabled requires fixing
  defect 2 or 4 upstream. **Until that is fixed, no tok/s number from this folder should be
  quoted as DFlash2's capability** — only as "this build cannot run it properly".
- The 512 figure may well be genuine on a different build or harness. Nothing here proves the
  publisher lied; it proves their number is not reproducible from their recipe on this stack.

## Files

- `run-dflash2-arms.sh` — the R and S arms, in that order
- `run-dflash2-control.sh` — the C control (no speculation), added because without it the
  graphs-off penalty would have been misread as DFlash's own cost
- `probe.py` — streaming TTFT / decode tok/s probe, one fixed prompt
- `summary.json` (R, S) · `summary-with-control.json` (all three + text similarity)
- `R|S|C.probe.json`, `R|S|C.text.txt` — raw per-rep results and the emitted text used for the
  similarity comparison
- `S.env.txt` — proof the simulate knob was actually in force inside the container
- `restoration.json` — the restore receipt. Note: the driver's own trap wrote `restored_inkling:false`
  because it health-polled while the engine was still starting. Inkling was restored by hand and
  verified serving with a real completion (`RESTORE_OK`, finish `stop`) before this file was corrected.
  Trust `restoration.json` over the trap's last write.

## The source, quoted

Verbatim from `lmsysorg/sglang:qwen4`, `python/sglang/srt/speculative/spec_utils.py:624-644`:

```python
    elif simulate_acc_method == "match-expected":
        # multinomial sampling does not match the expected length
        # we keep it for the sake of compatibility of existing tests
        # but it's better to use "match-expected" for the cases that need to
        # match the expected length, One caveat is that this will only sample
        # either round down or round up of the expected length
        simulate_acc_len = max(1.0, min(max_len, simulate_acc_len))
        lower = int(simulate_acc_len // 1)
        upper = lower + 1 if lower < max_len else lower
        if lower == upper:
            simulate_acc_len = lower
        else:
            weight_upper = simulate_acc_len - lower
            weight_lower = 1.0 - weight_upper
            probs = torch.tensor([weight_lower, weight_upper], device="cpu")
            sampled_index = torch.multinomial(probs, num_samples=1, generator=generator)
            simulate_acc_len = lower if sampled_index == 0 else upper
```

And the default, from `python/sglang/srt/environ.py:572`:

```python
    SGLANG_SIMULATE_ACC_LEN = EnvStr(...)   # 4.5 in this test
    SGLANG_SIMULATE_ACC_METHOD = EnvStr("match-expected")
```

Three things fall out of this directly, none of them inference:

1. **The upstream comment admits the defect:** *"One caveat is that this will only sample either round down or round up of the expected length."* With 4.5 set, acceptance is drawn from exactly {4, 5}, weighted 50/50. It is a designed value, not a measured one.
2. **`device="cpu"` is in the sampler.** That is a CPU tensor built per step, and it is one of the unpinned tensors that make decode-graph capture fail. `multinomial` also runs there.
3. `match-expected` is only the default, so a published recipe that sets `SGLANG_SIMULATE_ACC_LEN` without setting `SGLANG_SIMULATE_ACC_METHOD` gets this path — which is what happened here.
