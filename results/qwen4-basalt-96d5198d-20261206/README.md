# Basalt `6bd4e414` → `96d5198d` (`qwen4-nvfp4-rtx5090`) Upgrade on RTX 5090

**Date:** 2026-12-06 · **Card:** Single NVIDIA RTX 5090 (`32,607 MiB`, Blackwell `sm_120`, **400 W cap untouched**) · **Port:** `:8003` (`qwen4-basalt-5090.service`)

## What Changed (`6bd4e414..96d5198d`)

Built from [`Maxrio9/basalt`](https://github.com/Maxrio9/basalt) branch `qwen4-nvfp4-rtx5090` @ `96d5198d` (CUDA 13.4, `-DCMAKE_CUDA_ARCHITECTURES=120 -DBASALT_MODELS=qwen4exp`), serving the exact same [`dealignai/Qwen4-35B-A3B-UNCENSORED-NVFP4`](https://huggingface.co/dealignai/Qwen4-35B-A3B-UNCENSORED-NVFP4) pack (`d5c7e9e04dd7`, `42.26 GiB`) + [`RadixArk/Qwen4-35B-A3B-Dflash2`](https://huggingface.co/RadixArk/Qwen4-35B-A3B-Dflash2).

Key engine improvements in the 30 commits between `6bd4e414` and `96d5198d`:
- `11875920`: `sm_120 c=1` decode fusion, async PLE staging, `k_mid T<=8`, and fused DFlash2 commit+draft graph
- `3e617cbf`: lossless `q80p_center_seed` + `batch_vhead_screen` (default ON)
- `250fdaa9`: default DFlash2 `c=4` cap to 16 rows on wide `sm_120` cards (`>= 160` SMs; RTX 5090 has 170 SMs)
- `4cec02b5`: reuse `Q8_0` head weight fragments across wide decode windows
- `c5762045`: QSA prompt attention, two int8 blocks per SM
- `96d5198d`: align `dense_tc` and `mid_chain` reduction order across SM counts
- Service config: bumped `--max-running` from `2` to `4` in [`scripts/qwen4-basalt-5090.sh`](../../scripts/qwen4-basalt-5090.sh) to unlock the `c=4` fast path (`262K` `int8` KV, `22,068 / 32,607 MiB` steady VRAM = `10.1 GiB` free).

## Chart

![Basalt 96d5198d Upgrade on RTX 5090 (400 W)](../../docs/images/qwen4-basalt-96d5198d-upgrade-20261206.svg)

## Apples-to-Apples Before vs. After (Same Card, Same Pack, Same Harness)

Measured back-to-back on `:8003` with [`bench_qwen4.py`](bench_qwen4.py) (`temperature=0`, `enable_thinking=False`, `400 W` cap untouched):

| Workload | Before (`6bd4e414`, `max-running=2`) | After (`96d5198d`, `max-running=4`) | Delta |
|---|---:|---:|---:|
| Prose decode (`256 tok`) | `449.3 tok/s` (`410.1` E2E) | **`485.5 tok/s`** (`442.1` E2E) | **+8.1%** |
| Code generation (`320 tok`, Python LRU) | `754.0 tok/s` (`660.3` E2E) | **`792.7 tok/s`** (`698.4` E2E) | **+5.1%** |
| Structured JSON (`320 tok`) | `813.2 tok/s` (`698.7` E2E) | **`846.1 tok/s`** (`728.5` E2E) | **+4.0%** |
| Real-file edit (`2,070 tok` script rewrite) | `1,195.5 tok/s` (`958.3` E2E) | **`1,283.2 tok/s`** (**`1,037.0` E2E**, `1.996 s`) | **+7.3%** |
| Cold prefill (`5,660 tok`) | `11,915.8 tok/s` (`538.8` dec) | **`12,017.0 tok/s`** (`567.9` dec) | **+5.4% dec** |
| 4-way prose batch (`c=4`, `1,024 tok`) | `650.2 tok/s` agg (`1.575 s`) | **`805.3 tok/s` agg** (`1.272 s`) | **+23.9%** |
| 4-way code batch (`c=4`, `1,280 tok`) | — | **`1,052.7 tok/s` agg** (`315.2/stream`, `1.216 s`) | **>1K E2E** |
| Vision (`512×512` PNG) | — | **`0.416 s` wall (`513.0 tok/s`)** | verified ✓ |

## Rollback

Prior binary and `serve.sh` are preserved side-by-side on the host as `basalt.6bd4e414.bak` and `serve.sh.6bd4e414.bak`.
