# Unbound v3 (`14d5c3e`) vs. the incumbent: Inkling-2-Mini-Unbound, with and without our overlay

**Status:** ✅ **live since 2026-11-28** — promoted as the *`unbound-ov`* arm (Unbound v3 + the existing 11-tensor ablation overlay). 400K context re-qualified after the cutover, rollback file kept at `~/.config/ingine/env.pre-unbound-1128`.
**Candidate checkpoint:** [`nokeepai/Inkling-2-Mini-Unbound` @ `14d5c3e1ced6`](https://huggingface.co/nokeepai/Inkling-2-Mini-Unbound) — safetensors sha256 `88e78b0126722a99…`, byte-verified against the HF blobs API before use.
**Base model:** [`thinkingmachines/Inkling-2-Mini`](https://huggingface.co/thinkingmachines/Inkling-2-Mini)
**Engine & overlay:** [`satellitedown/inkling-2-mini-abliterated-ingine` @ `556acc7`](https://github.com/satellitedown/inkling-2-mini-abliterated-ingine/tree/556acc7) + lossless patch [`0001`](../../models/inkling-2-mini/patches/0001-prefill-accept-prefill_chunk-6144-kAttnMaxTiles-112-.patch) (`prefill_chunk=6144 / kAttnMaxTiles=112`), ablation overlay [`satellitedown/Inkling-2-Mini-abliterated-ingine`](https://huggingface.co/satellitedown/Inkling-2-Mini-abliterated-ingine)
**Hardware:** Single NVIDIA GeForce RTX 5090 (32 GB, Blackwell `sm_120a`), **400 W power cap** (untouched)

---

## Why this candidate exists

Unbound v3 attacks a different weakness than Inkblot did. Inkblot edited 327 loop-control tensors to raise reasoning; Unbound v3 is abliteration + SFT + DPO + a rank-32 RL "Prime" LoRA merged into attention, aimed at removing hedging and **overthinking**.

Overthinking is exactly the incumbent's sharpest failure: it burns the whole output budget in reasoning and returns an empty answer on the 40K synthesis task. So Unbound v3 was tested on its own (bare) **and** with our overlay (`unbound-ov`), against the incumbent, on the same binary and the same suite.

## Result

**Bare Unbound v3 fails the same way the incumbent does. Unbound v3 + our overlay fixes it.**

| Arm | Vision (hard) | 40K synthesis | `T3_ops` | `csv2json` | Math (hard) | Decode c1 |
|---|---|---|---|---|---|---|
| **incumbent** (Inkling + overlay) | 70/71 (19/20) | **0.84** — 21/25, capped | pass, 1,337 tok | **19/19** | 76/80 | **410.2 tok/s** |
| `unbound` (bare) | 70/71 (19/20) | **0.00** — empty at 16K *and* 65,536 | fail — blank overflow | 18/19 | 78/80 | 388.4 tok/s |
| **`unbound-ov`** (live) | 70/71 (19/20) | **1.00** — 25/25, clean `stop`, 2,428 tok | pass, 5,826 tok | 18/19 | 74/80 | 389.1 tok/s |

Everything else ties: changed-image pairs **32/32** on all three arms, adapter **4/4 with zero fallback calls**, tool calling **6/6**, benign **20/20**, `rate_limiter` 13/13, `lru_cache` 15/15, `diff1`–`diff3` all detected, `items` 50/50 at 1.0 accuracy.

**Cost of the win:** −5.1% decode (410.2 → 389.1 tok/s), −2 hard-math solves (76/80 → 74/80), and one `csv2json` case (`test_blank_lines_ignored`) that the incumbent passes. Prefill is unchanged (11,131 vs 11,188 tok/s @ 4K; 10,786 vs 10,796 @ 32K).

**We took the trade**: a model that finishes a 40K synthesis job beats one that is 5% faster and returns an empty string.

## 400K context, re-qualified after the cutover

The suite above ran at 262,144 to match the incumbent baseline, so the promoted checkpoint was re-proved at the live window: a 395,687-token prompt recalled **3/3** placed facts in **74.5 s** at `max_context 400000` (receipt `raw/400k-needle.json`). The cutover script rolls back automatically on failure; it did not fire.

## Controls

- Same tuned binary (`ingine-serve-cap6144`), same flags, 3 recurrence passes, one isolated server per arm on `127.0.0.1:8013` through an SSH tunnel.
- Greedy everywhere (`temperature 0`, `seed 42`), fixed fixture set.
- The overlay loader is proved live, not assumed: inotify shows the engine opening the overlay file on every arm that loads it (11 events for `unbound-ov`).
- Vision questions are scored by the same `score()` used in the 2026-11-22 three-way benchmark; synthesis recall is our own deterministic atom-substring check (≥70%), not a judge model.
- Peak VRAM 27,974 MiB of 32,607 MiB — the same as the incumbent (27,986 MiB), so the win costs no headroom.

## What this does not prove

- **Not a general intelligence claim.** One model, one suite, one GPU, one day.
- **Two runs per worker task.** The synthesis result is 2/2 clean, and the failure it fixes reproduces at both 16K and 65,536 on the bare arm, but this is not a statistical study.
- **No adversarial refusal comparison** between Unbound v3 and the incumbent (the `benign` phase checks guessing-without-image, not refusals).
- **Unbound's own family also works on Radeon only via GGUF.** Strata cannot import safetensors, so the R9700 lane is a `llama.cpp` build against the published GGUF, tracked separately.

## Reproduce

```bash
python3 ov.py arm unbound unbound-ov        # both arms, restores the incumbent afterwards
```

`raw/<arm>/` holds every record for each phase; `raw/ledger-arms.jsonl` holds the speed cells; `raw/run-unbound-overlay-managed.sh` and `raw/promote-unbound.sh` are the harness wrappers used.
