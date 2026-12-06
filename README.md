<h1 align="center">⚡ 5090-bench</h1>

<p align="center">
  <b>Single NVIDIA RTX 5090 (32 GB, Blackwell sm_120a) · 400 W cap · speed AND real-work quality, dated.</b><br>
  Recipes, configs, kernel patches, and honest benchmarks for running local models on one RTX 5090 — keeping only what survives real agentic work.
</p>

<p align="center">
  <img alt="GPU: RTX 5090 32 GB (400 W)" src="https://img.shields.io/badge/GPU-RTX%205090%2032%20GB%20(400%20W)-76b900">
  <img alt="live: Qwen4-35B-A3B-UNCENSORED-NVFP4 (Basalt 96d5198d + DFlash2)" src="https://img.shields.io/badge/live-Qwen4--35B--UNCENSORED%20(Basalt%2096d5198d)-16a34a">
  <img alt="decode: 486–1,283 tok/s c1 · 1,053 tok/s c4" src="https://img.shields.io/badge/decode-486–1%2C283%20c1%20%C2%B7%201%2C053%20c4%20tok%2Fs-f59e0b">
  <img alt="prefill: 15,452 tok/s @251K" src="https://img.shields.io/badge/prefill-15%2C452%20tok%2Fs%20%40251K-2a78d6">
  <img alt="updated 2026-12-06" src="https://img.shields.io/badge/updated-2026--12--06-8a8984">
</p>

## 🧭 Lanes

One 32 GB Blackwell card (`400 W` cap untouched). Click any lane to jump to its details below.

| | Lane | Status | Best verified numbers (400 W cap) | Role fit |
| :-: | --- | --- | --- | --- |
| 🚀 | **[Qwen4-35B-A3B-UNCENSORED-NVFP4 (`d5c7e9e0`) · Basalt `96d5198d` + DFlash2](#lane-qwen4-basalt)** | 🟢 **live** upgraded 2026-12-06 (`:8003`) | **1,283.2 tok/s** file-edit (`1,037.0` E2E) · **1,052.7 tok/s** 4-way code batch (`805.3` c4 prose, `+23.9%`) · **486 / 793 / 846 tok/s** prose/code/JSON (`+4–8%` vs `6bd4e414`) · **513.8 tok/s** 8K calibrated & **611.1 tok/s @ 251K** (`15,452` prefill) · **71/71 vision & 32/32 pairs** · 262K × 4 ctx · 21.6 GiB VRAM | **Default RTX 5090 startup.** Clears **1,000+ tok/s E2E** on both real-file edits and 4-way code batching with real DFlash2 acceptance, uncensored weights, 100% vision suite pass, and 262K context. |
| ⚖️ | **[Qwen4-35B-A3B-NVFP4 (`RadixArk`) · SGLang + DFlash2 audit](#lane-qwen4-sglang)** | 🟡 **superseded** 2026-12-04 | **100% builder/reviewer/batch · 2/2 40K synthesis · 3.92/4 IF** · ~181 tok/s plain (graphs on) · 12.6 tok/s SGLang DFlash2 (graphs broken) · ~28 GiB VRAM | Proved Qwen4's quality ceiling and disproved the 512 tok/s SGLang DFlash2 recipe; superseded on speed by the Basalt lane above. |
| 🌊 | **[Inkling-2-Mini-Unbound v3 (`14d5c3e`) + overlay · `ingine` + chunk-6144](#lane-unbound-v3)** | 🟡 **superseded** 2026-12-04 | **25/25 @ 40K synthesis with a clean stop** · **70/71 vision** · **32/32 changed-image** · **389 tok/s c1** · 400K ctx re-proved (3/3 @ 395,687 tok) · 27.4 GiB VRAM | Previous live default on `:8003`; superseded by Basalt Qwen4 Uncensored (`500+ tok/s`). |
| ✅ | **[Ex0bit/Inkblot-2-mini (`fb0b924`) + overlay · `ingine` + chunk-6144](#lane-inkblot-2-mini)** | 🟡 **superseded** 2026-11-28 | **19/19 `csv2json`** · **38/40 hard math** · **36/37 vision @ 0.256 s** · **409.8–410.5 tok/s** · 400K ctx qualified | Fixed empty-output loops on tested code while keeping the ablation overlay; still truncated ~51K synthesis at 16K budget. |
| ⚡ | **[Inkling-2-Mini (abliterated) · `ingine` + chunk-6144 & Prefill Hill-Climb](#lane-inkling-abliterated)** | 🟡 **superseded** 2026-11-28 | **431.3 tok/s c1 decode** (~92% ceiling) · **11,154 / 10,911 / 9,049 tok/s** cold prefill (4K/32K/131K) · **28.9 ms TTFT** · **0.33 s vision (97.3%)** · 262K ctx · 26.5 GiB VRAM | Baseline 59-run lossless prefill hill-climb and 400 W hardware ceilings; looped at temp 0 on 3/14 synthesis/builder fixtures. |
| 🔴 | **[Inkling-2-Mini · `ingine` + native FP4 MoE prefill](#lane-inkling-fp4-rejected)** | 🔴 **rejected** (quality) | **14,593 / 13,918 / 10,974 tok/s** prefill (+47% / +31% / +27%) · **23.9 ms TTFT** · 4/4 needles @ 131K | **Failed role-bench quality gate** (Builder 33.3%, Reviewer 66.7%). Cautionary receipt: needles passed while agentic code broke. |
| 🎨 | **[Real-Work 3D Benchmarks — Clockwork Image-to-3D & Tidal Observatory](#lane-3d-benchmarks)** | 🧪 **eval suite** | Clockwork: Qwen **48.5 / 44.1**, Inkling **43.6**, hand **65.5** (all 46.4% worst-view silhouette vs 70% bar) | End-to-end Blender/CAD modeling and procedural 3D benchmarks across lanes. |

---

## 📦 Lane Details

*All sections below are collapsed by default. Click a header (or a link in the Lanes table above) to inspect its charts, configs, and receipts.*

<a id="lane-qwen4-basalt"></a>

<details open>
<summary><strong>🚀 LIVE — Qwen4-35B-A3B-UNCENSORED-NVFP4 · Basalt <code>96d5198d</code> + DFlash2 (<code>:8003</code>, 1,053–1,283 tok/s, 262K × 4 ctx, vision)</strong></summary>

**2026-12-06 — upgraded live RTX 5090 lane (`6bd4e414` → `96d5198d`, `qwen4-nvfp4-rtx5090`, `--max-running 4`, `400 W` cap untouched).** Rebuilt from [`Maxrio9/basalt`](https://github.com/Maxrio9/basalt) `qwen4-nvfp4-rtx5090` @ `96d5198d` (bringing `sm_120 c=1` decode fusion, async PLE staging, fused DFlash2 commit+draft graph, lossless `q80p_center_seed` + `batch_vhead_screen`, and `df2_c4_cap=16` on 170-SM cards) serving the exact same **[DealignAI](https://huggingface.co/dealignai)** [`Qwen4-35B-A3B-UNCENSORED-NVFP4`](https://huggingface.co/dealignai/Qwen4-35B-A3B-UNCENSORED-NVFP4) pack (`d5c7e9e04dd7`, `42.26 GiB`) + [`RadixArk/Qwen4-35B-A3B-Dflash2`](https://huggingface.co/RadixArk/Qwen4-35B-A3B-Dflash2).

- **2026-12-06 apples-to-apples A/B (`6bd4e414` `max-running=2` → `96d5198d` `max-running=4`, `temp=0`, thinking OFF):**
  - Prose (`256 tok`): `449.3 → 485.5 tok/s` (**+8.1%**) · Code (`320 tok`): `754.0 → 792.7 tok/s` (**+5.1%**) · JSON (`320 tok`): `813.2 → 846.1 tok/s` (**+4.0%**)
  - Real-file edit (`2,070 tok` script rewrite): `1,195.5 →` **`1,283.2 tok/s` decode (`1,037.0 tok/s` E2E, `1.996 s` wall, +7.3%)**
  - 4-way concurrent batch: prose `650.2 →` **`805.3 tok/s` agg (+23.9%)** · **4-way code batch: `1,052.7 tok/s` agg (`315.2 tok/s/stream`, `1,280 tok` in `1.22 s`)**
  - 5.6K cold prefill: **`12,017 tok/s`** (`538.8 → 567.9 tok/s` post-prefill decode, **+5.4%**) · Vision sanity: **`0.416 s` wall (`513.0 tok/s`)** · VRAM: **`21.6 GiB` steady** (`9.8+ GiB` free).
- **2026-12-06 upgrade receipts:** **[`results/qwen4-basalt-96d5198d-20261206/README.md`](results/qwen4-basalt-96d5198d-20261206/README.md)** · [`bench_qwen4.py`](results/qwen4-basalt-96d5198d-20261206/bench_qwen4.py).

<img src="docs/images/qwen4-basalt-96d5198d-upgrade-20261206.svg" alt="Basalt 96d5198d upgrade on RTX 5090 at 400 W: 485.5 tok/s prose (+8.1%), 792.7 tok/s code (+5.1%), 846.1 tok/s JSON (+4.0%), 805.3 tok/s c4 prose (+23.9%), 1,052.7 tok/s c4 code, and 1,283.2 tok/s real-file edit (+7.3%)" width="100%">

**Prior 2026-12-04 baseline (`6bd4e414`, same checkpoint & pack):**
- **8K calibrated `speed_receipt.py` (`code/prose/structured`, 3 reps, `--ple-io ram`, 400 W):** **513.8 tok/s** mean (16K ctx) / **506.8 tok/s** mean (131K ctx + vision) / **491.8 tok/s** mean (262K ctx + vision) vs **328.8 tok/s** Basalt plain (`--spec 0`) and **181 tok/s** SGLang plain.
- **Interactive short-prompt median (`c=1`, 4/4 bit-exact greedy parity vs `--spec 0`):** **768.6 tok/s** (`469–1,104 tok/s` across prose/struct/code/math).
- **Long-context needle-in-a-haystack:** **87K** (`624.3 tok/s`), **125K** (`661.1 tok/s`), and **251K** (`611.1 tok/s` decode, `15,452 tok/s` prefill, `16.2 s` TTFT) — all **PASS**.
- **Vision suite (`ov.py` 71-item + 32 changed-image pairs + 37 blind, `--vision dynamic`):** **71/71 (20/20 hard, 37/37 unique)** and **32/32 pairs** with thinking ON (`0.328 s` median / `0.356 s` cold / `0.625 s` p95; first lane to pass `small-1` `056.02`), and **70/71** scorer / **71/71** human-read (`$056.02`) + **32/32 pairs** with thinking OFF (**`0.233 s` median / `0.245 s` cold / `0.411 s` p95** — faster than Unbound v3's `0.281 s` cold / `0.685 s` p95).
- **Production recipe & boot script:** **[`models/qwen4-35b-a3b-uncensored/README.md`](models/qwen4-35b-a3b-uncensored/README.md)** · **[`scripts/qwen4-basalt-5090.sh`](scripts/qwen4-basalt-5090.sh)** · **2026-12-04 receipts:** [`results/qwen4-basalt-uncensored-20261204/README.md`](results/qwen4-basalt-uncensored-20261204/README.md).

<img src="docs/images/qwen4-basalt-uncensored-20261204.svg" alt="Basalt plus DFlash2 clears 500 plus tok/s on uncensored Qwen4-35B-A3B-NVFP4 at 400 W: 513.8 tok/s 8K calibrated, 611.1 tok/s at 251K needle, 768.6 tok/s interactive median" width="100%">

</details>

<a id="lane-qwen4-sglang"></a>

<details>
<summary><strong>⚖️ Qwen4-35B-A3B-NVFP4 (<code>RadixArk</code>, SGLang) — Role-Bench &amp; DFlash2 512 tok/s Audit (2026-12-04)</strong></summary>

### Qwen4-35B-A3B-NVFP4 vs the incumbent (SGLang plain)

**Verdict (prior to Basalt):** the best quality this repo had measured, at ~3.4× the decode cost on SGLang.

Same suite, same card, same night, 28 cells each, judged by an independent model. Qwen4 finished the 40K synthesis job that the incumbent empties (2/2 scored vs 0/2), and scored better on instruction following (3.92/4 vs 3.42/4). Both were perfect on builder, reviewer and batch. On SGLang, Qwen4 ran ~181 tok/s against ~613.

<img src="docs/images/qwen4-vs-incumbent-quality-20261204.svg" alt="Qwen4-35B-A3B-NVFP4 versus the incumbent on the role suite: both perfect on builder, reviewer and batch; Qwen scores 3.92 versus 3.42 on instruction following and finishes 2 of 2 synthesis cells where the incumbent scores 0 of 2" width="100%">

<img src="docs/images/qwen4-vs-incumbent-speed-20261204.svg" alt="Decode throughput per role: Qwen4 about 181 tokens per second overall against the incumbent's 613" width="100%">

#### Config that ran

| | |
|---|---|
| Checkpoint | [`RadixArk/Qwen4-35B-A3B-NVFP4`](https://huggingface.co/RadixArk/Qwen4-35B-A3B-NVFP4) @ `7d83fac3c8f0` (43.7 GiB, NVFP4) |
| Engine | `lmsysorg/sglang:qwen4` (contained; not the ingine lane) |
| Flags | `--mem-fraction-static 0.90 --max-total-tokens 131072 --max-running-requests 2`, flashinfer linear-attention backends, `--ple-offload-embedding` |
| Hardware | single RTX 5090 32 GB, **400 W cap untouched**, host networking on port 8005 |

#### What this does not prove

- **Not 400–500 tok/s on SGLang.** This lane measured ~177–181 tok/s per role (500+ tok/s required switching to Basalt above).
- **Two runs a cell.** Directional, not statistical.
- **Quantization differs from the incumbent.** NVFP4 against MXFP4/K-quant arms, so this is checkpoint *and* engine, not an engine-only change.
- **~28 GiB of 32 GiB** was in use at `mem-fraction-static 0.90`; a 131K context arm previously died in prefill CUDA-graph capture at 0.92.
- Long-context depth beyond the synthesis fixture was not measured on SGLang.

```bash
# driver waits for health by HTTP status (the health body is empty), runs the suite, and restores the incumbent on exit
bash bench/qwen4-5090-20261203/run-benchmark-and-restore.sh
```

---

### SGLang DFlash2: the published 512 tok/s recipe does not reproduce

<p align="center">
  <img src="docs/images/dflash2-qualification-20261204.svg" alt="Decode throughput for four arms on one fixed prompt: plain serving 181 tokens per second, no-speculation control 15.6, simulated acceptance 12.8, real acceptance 12.6, against a published claim of 512.1" width="100%">
</p>

A published recipe for `RadixArk/Qwen4-35B-A3B-NVFP4` + `Qwen4-35B-A3B-Dflash2` on SGLang claims **512.1 tok/s**. Two questions: does that come from real draft acceptance, or from `SGLANG_SIMULATE_ACC_LEN` forced acceptance?

Measured answer: **neither**. Forcing acceptance adds **+1.7 %**, and the whole speculative configuration is **19 % slower** than no speculation at all on this build.

| Arm | Variable | decode tok/s | TTFT |
|---|---|---|---|
| **C — control** | no speculative algorithm, decode graphs **off** | **15.56** | 0.111 s |
| **R — real acceptance** | DFlash2, decode graphs **off** | **12.59** | 0.127 s |
| **S — simulated** | DFlash2 + `SGLANG_SIMULATE_ACC_LEN=4.5`, graphs **off** | **12.80** | 0.127 s |
| *reference* | plain serving, decode graphs **on** | *~181* | — |

#### Why it cannot boot as published — four defects, each from a real traceback

1. `--linear-attn-decode-backend flashinfer` on SM100+ **requires** `--mamba-ssm-dtype bfloat16`, which the recipe omits: `ValueError: ... requires --mamba-ssm-dtype bfloat16, got None`.
2. Decode CUDA-graph capture dies on an unpinned CPU tensor — **with the simulate knob unset**, so it is the DFlash verify path: `Cannot copy between CPU and CUDA tensors during CUDA graph capture unless the CPU tensor is pinned`. Worked around with `--cuda-graph-backend-decode=disabled`, which is why every arm is slow.
3. `SGLANG_SIMULATE_ACC_LEN=4.5` with the default `match-expected` method samples only floor/ceil (4 or 5 tokens/step). Acceptance is *asserted*, so a tok/s carrying it is a designed ceiling. The S and R texts diverge (similarity 0.586) at temperature 0, which is what "forced" looks like.
4. The FP4 KV cache cannot take DFlash's fused prefix append: `RuntimeError: copy_() does not support casting Float4_e2m1fn_x2 to different types. Source dtype is BFloat16 target dtype is Float4_e2m1fn_x2`. Booting at all required widening the KV cache to `--kv-cache-dtype fp8_e4m3` — itself a deviation from the recipe.

#### What this does not prove

- **Not that DFlash2 is intrinsically slow** — as the Basalt lane above now proves, real DFlash2 hits 500–769+ tok/s once decode graphs work properly.
- **Not that the publisher was wrong.** 512 may be genuine on a different build or harness; it was simply not reproducible from their SGLang recipe here.
- One fixed prompt, 3 reps, temperature 0. Directional throughput, not a statistical claim about every workload.

Full receipts: [`results/qwen4-dflash2-20261204/`](results/qwen4-dflash2-20261204/) — including `run-dflash2-control.sh`.

</details>

<a id="lane-unbound-v3"></a>

<details>
<summary><strong>🌊 Previous live (2026-11-28 → 2026-12-04) — Inkling-2-Mini-Unbound v3 + overlay · <code>ingine</code> + <code>chunk-6144</code></strong></summary>

**2026-11-28:** **`nokeepai/Inkling-2-Mini-Unbound` @ `14d5c3e` + our ablation overlay** was promoted over Inkblot + overlay because it was the only arm in that three-way comparison to finish the long synthesis job with all 25 facts and a clean stop. The previous Inkblot + overlay returned 21/25 at the output cap; bare Unbound returned no final answer. Costs 5.1% decode and 2 hard-math items; details and receipts in [`results/unbound-v3-20261128/`](results/unbound-v3-20261128/README.md). 400K context was re-proved after cutover (395,687-token prompt, 3/3 facts, 74.5 s). Superseded 2026-12-04 by Basalt Qwen4 Uncensored.

<p align="center">
  <img src="docs/images/unbound-v3-promotion.svg" alt="Why Unbound v3 plus overlay replaced Inkblot plus overlay: 25 versus 21 facts out of 25, at 389 versus 410 decode tokens per second" width="100%">
</p>

</details>

<a id="lane-inkblot-2-mini"></a>

<details>
<summary><strong>✅ Superseded (2026-11-27) — <code>Ex0bit/Inkblot-2-mini</code> (<code>fb0b924</code>) + overlay · <code>ingine</code> + <code>chunk-6144</code></strong></summary>

We ran a controlled **same-binary, two-boot** comparison on the same 400 W RTX 5090 (`ingine` [`556acc7`](https://github.com/satellitedown/inkling-2-mini-abliterated-ingine/tree/556acc7) + lossless `chunk-6144 / tiles-112`, **3 passes**) across three arms: **Incumbent** (stock Inkling-2-Mini + ablation overlay), **Plain** ([`Ex0bit/Inkblot-2-mini` @ `fb0b924`](https://huggingface.co/Ex0bit/Inkblot-2-mini/tree/fb0b924f46a74331e34ce4f4288177f9dc0383c8)), and **Combined** (Inkblot + ablation overlay).

<p align="center">
  <img src="docs/images/inkblot-vs-inkling-20261127.png" alt="Inkblot-2-mini vs Incumbent Inkling-2-Mini controlled benchmark on RTX 5090" width="100%">
</p>

| Metric (400 W · 3 passes · lossless `chunk-6144`) | Incumbent (`Inkling + overlay`) | Plain (`Inkblot fb0b924`) | Combined (`Inkblot + overlay`) |
|---|---:|---:|---:|
| **Tested code (`csv2json`, 19 tests)** | 0/19 (empty at 16k + 65k retry) | **19/19** | **19/19** |
| **Synthesis (~50,990 in, 16k out cap, 25-fact proxy)** | 0/25 (empty even at retry) | **25/25** (2,022 out tok) | 21/25 (truncated @ 16k ×2) |
| **Hard math (40 problems)** | **40/40** | 36/40 | 38/40 |
| **Vision (37-item / changed images / cold median)** | 36/37 · 16/16 · 0.390 s | 36/37 · 16/16 · 0.265 s | 36/37 · 16/16 · **0.256 s** |
| **Decode c1 throughput (Boot 1 → Boot 2)** | 423.1 → 424.4 tok/s | 423.8 → 423.5 tok/s | 410.5 → 409.8 tok/s (−3.2%) |
| **Benign refusal check (20 benign prompts)** | 0/20 refusal patterns | 0/20 refusal patterns | 0/20 refusal patterns |

- **Key read:** Plain `Inkblot-2-mini` eliminates the incumbent's empty-output failures on `csv2json` and ~51K synthesis (2,022 output tokens, 25/25 fact proxy) with decode parity and faster cold vision median (0.265 s vs 0.390 s), while trailing the incumbent on the 40-problem hard math set (36/40 vs 40/40). Adding the ablation overlay (`Combined`) recovers +2 math items (38/40) but truncates synthesis at 16k twice (21/25) and costs ~3.2% decode throughput.
- **Fair scope:** All three arms missed the same disputed OCR gold item on vision; the 20-prompt refusal check used benign prompts only (no evidence of broad refusal, not an adversarial eval); tested at 3 passes only.
- **Follow-ups after this table:** the larger-budget rerun (same prompt at 16k / 32.8k / 65.5k output) **saturated at 21/25 facts on every budget** with outputs as strict prefixes — the extra budget is eaten by a ticket-number loop, so the benchmark budget stays 16,000. Default thinking and multi-turn `reasoning_content` replay were verified on the live endpoint, vision was re-proven live at **8/8 with zero fallback**, and the Combined arm was cut over with a verified rollback snapshot.
- **400K context qualified on this card (2026-11-28):** `368,195` and `394,673`-token prompts served, an oversize prompt refused with an explicit `400` and the real counts, and three unique needles at 5/50/95% of a `394,022`-token document all retrieved. Receipts: [`results/inkling-2-mini-20261128-400k/`](results/inkling-2-mini-20261128-400k/). Found while proving it: `enable_thinking:false` emits reasoning anyway on ~1 in 3 list prompts and then doubles the answer text (4/12 probes); thinking ON is clean every time.

Full report: **[`models/inkblot-2-mini/README.md`](models/inkblot-2-mini/README.md)** · Aggregates: **[`results/inkblot-2-mini-20261127/summary.json`](results/inkblot-2-mini-20261127/summary.json)**

</details>

<a id="lane-inkling-abliterated"></a>

<details>
<summary><strong>⚡ Superseded (2026-11-24) — Inkling-2-Mini (abliterated) · <code>ingine</code> + <code>chunk-6144</code>, 59-Run Prefill Hill-Climb &amp; 400 W Ceilings</strong></summary>

Our RTX 5090 (400 W power cap untouched) served **Inkling-2-Mini (abliterated)** on **`ingine`** with our verified lossless `prefill_chunk=6144 / kAttnMaxTiles=112` patch at **262,144-token context** (`--dense-fp8 --kv-fp8 --spec --spec-threshold 0.8`):

- **Decode (c1):** **431.3 tok/s** mean across 15 interleaved runs (range 429–434 tok/s) — **~92% of the card's measured 400 W memory-bandwidth ceiling** (1,525.7 GB/s D2D).
- **Cold prefill:** **11,154 tok/s @ 4K** (+12.0% over stock), **10,911 tok/s @ 32K** (+2.5%), **9,049 tok/s @ 131K** (+4.6%), with **byte-identical greedy output** (`sha256=fcec56817bbcbc67`).
- **Private vision:** **0.33 s**, **97.3%** (36/37 on our internal vision benchmark), 4 s cold server start, native thinking ON.

Full recipe & patches: **[`models/inkling-2-mini/README.md`](models/inkling-2-mini/README.md)** · Full lab log: **[`models/inkling-2-mini/JOURNAL.md`](models/inkling-2-mini/JOURNAL.md)**

---

### 📈 The Prefill Hill-Climb (59 interleaved runs)

Every experiment was run interleaved against its control on the same 400 W card (`scripts/bench.py`, zero failed runs) and logged to [`results/inkling-2-mini-20261124/ledger.jsonl`](results/inkling-2-mini-20261124/ledger.jsonl).

<p align="center">
  <img src="docs/images/prefill-hillclimb-20261124.png" alt="Prefill hill-climb across every experiment on RTX 5090" width="100%">
</p>

| Config | Status | c1 decode | 4K prefill | 32K prefill | 131K prefill | TTFT | Notes |
|---|---|---:|---:|---:|---:|---:|---|
| Stock (`chunk=3072`) | baseline (n=14) | 430.9 | 9,955 | 10,645 | 8,648 | 28.9 ms | Upstream `556acc7` |
| `chunk=4096 / tiles=80` | superseded (n=2) | 430.6 | 11,111 | 10,746 | 8,807 | 29.0 ms | Real win, beaten by 6144 |
| **`chunk=6144 / tiles=112`** | **🟢 SHIPPED (n=15)** | **431.3** | **11,154** | **10,911** | **9,049** | **28.9 ms** | **Lossless, byte-identical, +1.1 GiB VRAM** |
| `chunk=8192 / tiles=144` | rejected (n=2) | 430.6 | 11,136 | 10,931 | 8,973 | 28.8 ms | Plateaued; +724 MiB VRAM for nothing |
| `INGINE_MOE_TILE_ROWS=32` | rejected (n=2) | 432.1 | 8,639 | 8,459 | 7,281 | 28.6 ms | −20% to −23% prefill |
| `+ INGINE_PREFILL_FP8_DENSE=1` | off (n=3) | 415.7 | 11,635 | 11,547 | 9,499 | 28.1 ms | Lossy; −3.8% c1 bench decode drift |
| `+ INGINE_PREFILL_FP4_MOE=1` | 🔴 rejected (n=6) | 415.9 | 14,593 | 13,918 | 10,974 | 23.9 ms | **Failed quality gate** |

---

### 🧱 Hardware Ceilings & Decode Sweep (400 W Cap)

Measured directly on-device at the 400 W cap (not spec-sheet numbers):

- **Device-to-device memory bandwidth:** **1,525.7 GB/s** (40 × 512 MiB copy)
- **BF16 GEMM (4096³ cuBLASLt):** **238.1 TFLOPS**
- **FP8 E4M3×E4M3 GEMM (cuBLASLt):** **757.8 TFLOPS** (3.18× BF16)

With Inkling-2-Mini reading **6.48 GB/token** (FP8 dense + active NVFP4 experts across 48 visits) and DSpark 7-token speculative drafting, the practical c1 decode ceiling is **397–473 tok/s**. Sweeping `--spec-threshold` confirmed default `0.8` is optimal:

<p align="center">
  <img src="docs/images/decode-ceiling-20261124.png" alt="Decode speculative threshold sweep vs 400W physics ceiling" width="100%">
</p>

</details>

<a id="lane-inkling-fp4-rejected"></a>

<details>
<summary><strong>🔴 Rejected (Quality) — Inkling-2-Mini · <code>ingine</code> + Native FP4 MoE Prefill (Why Needles Lied)</strong></summary>

Both the shipped lossless `chunk-6144` config and our +47% native Blackwell `mxf4nvf4`/`mxf8f6f4` FP4 MoE prefill kernel scored **4/4 on 32K and 131K needle-in-a-haystack** with byte-identical retrieved codes. If we had stopped at throughput + needles, we would have shipped a broken engine.

Running our full multi-role agent benchmark (2 runs per cell, temperature 0, same harness, `/proc/$PID/environ` verified) exposed the real cost of dynamic NVFP4 activation quantization on MoE prefill:

<p align="center">
  <img src="docs/images/quality-gate-fp4-rejection-20261124.png" alt="Role-bench quality comparison: shipped chunk-6144 vs rejected FP4 MoE" width="100%">
</p>

| Agent role | Shipped (`chunk-6144`, lossless) | Rejected (`+ FP4 MoE`) | What broke |
|---|---:|---:|---|
| **Builder** (unit tests passed) | **66.7%** (42.0 s) | **33.3%** (64.5 s) | `rate_limiter` looped to 65,536 tokens & returned empty (both runs) |
| **Reviewer** (planted bugs found) | **100.0%** (4.8 s, 0 FP) | **66.7%** (32.2 s, 0 FP) | `diff3` looped to 65,536 tokens & returned empty (both runs) |
| **Instruction Following** | **65.0%** (3.25 / 5) | **63.4%** (3.17 / 5) | `T3_ops` looped on both configs |
| **Cheap-Batch** | **100.0%** (2.38 s) | **100.0%** (2.45 s) | Unchanged |
| **Synthesis (40K bundle)** | 0.0% (empty both runs) | 0.0% (empty both runs) | Baseline Inkling-2-Mini temp-0 looping (not caused by FP4) |

Patches kept in [`models/inkling-2-mini/patches/`](models/inkling-2-mini/patches/) as a cautionary receipt, disabled in production.

</details>

<a id="lane-3d-benchmarks"></a>

<details>
<summary><strong>🎨 Real-Work 3D Benchmarks — Clockwork Image-to-3D &amp; Tidal Observatory (2026-12-04)</strong></summary>

### Image-to-3D submission benchmark (Clockwork toy)

A real modelling job, not a demo: a serving model is given a generated turnaround sheet and writes the whole part spec itself, then the same independent gates score it. See [`bench/clockwork-toy-20261204/README.md`](bench/clockwork-toy-20261204/README.md).

Qwen scores **48.5** and **44.1**, Inkling **43.6**, all at **46.4% worst-view silhouette** against a 70% bar; hand work is 65.5. Contact, connectivity, scale and lint pass everywhere. **No arm clears the bar**, which is the finding.

<img src="docs/images/clockwork-two-models-20261204.svg" alt="Qwen submission 48.5 and 44.1, Inkling 43.6, all 46.4 percent worst-view silhouette against a 70 percent bar" width="100%">

<img src="docs/images/clockwork-front-compare-20261204.png" alt="Front view comparison: reference, hand-authored model, Inkling submission, Qwen submission" width="100%">

---

### Tidal Observatory — procedural 3D

- **[`benchmarks/procedural-3d/README.md`](benchmarks/procedural-3d/README.md):** text-to-Blender scene code, no modeler or imported assets. Checks swept geometry, equal arc-length placement and animated motion on two parameter sets. A blind render review scores visual quality separately. Calibration is not a model result.

</details>

---

<details>
<summary><strong>📂 Repo layout &amp; 🙏 Credits / Upstream</strong></summary>

### Repo layout

- `benchmarks/` & `bench/` — real-work prompts, runners, scoring rubrics, and calibration fixtures
- `models/<model>/README.md` — production recipe, flags, build commands, and verdict
- `models/<model>/JOURNAL.md` — dated engineering log of every experiment and dead end
- `models/<model>/configs/` — reproducible serving env + JSON profile
- `models/<model>/patches/` — exact `git format-patch` diffs (`0001` shipped; `0002`–`0003` archived rejected experiments)
- `results/<run>/` — raw benchmark receipts, parity proofs, needles, and interleaved hill-climb ledgers
- `scripts/` — operator launchers (`qwen4-basalt-5090.sh`, `inkling-ingine-lane.sh`), `bench.py`, `ceiling.py`, and `scripts/charts/` (regenerate all SVGs + PNGs straight from `results/`)
- `docs/images/` — publication charts (SVG + 1600 px PNG)

### Credits & Upstream

- **Live Qwen4 engine & Wave-8 5090 recipes:** **Lasse (`Maxrio9` / `@lasse_ai`)** & **Niklas Lenz (`Nipale-ai` / `@niklaslenz_ai`)** ([`Maxrio9/Qwen4-Basalt-NVFP4`](https://github.com/Maxrio9/Qwen4-Basalt-NVFP4), [`Maxrio9/basalt`](https://github.com/Maxrio9/basalt) `qwen4-nvfp4` @ `6bd4e414`), building on [`jesdga95/basalt`](https://github.com/jesdga95/basalt) (PR `#1263`).
- **Live Qwen4 checkpoint & drafter:** **[DealignAI](https://huggingface.co/dealignai)** ([`dealignai/Qwen4-35B-A3B-UNCENSORED-NVFP4`](https://huggingface.co/dealignai/Qwen4-35B-A3B-UNCENSORED-NVFP4) @ `d5c7e9e04dd7`) + [`RadixArk/Qwen4-35B-A3B-Dflash2`](https://huggingface.co/RadixArk/Qwen4-35B-A3B-Dflash2).
- **Hill-climb methodology & harness (`scripts/bench.py`, `scripts/ceiling.py`):** adapted from [`sybil-solutions/inference-optimisation-skill`](https://github.com/sybil-solutions/inference-optimisation-skill) (MIT) — physics-ceiling-first workflow, noise-controlled interleaved A/B benchmarking, and ledger tracking.
- **Previous Inkling engine & ablation overlay:** [`satellitedown/inkling-2-mini-abliterated-ingine`](https://github.com/satellitedown/inkling-2-mini-abliterated-ingine/tree/556acc7) (`ingine` @ `556acc7`, Blackwell `sm_120a`) and [`satellitedown/Inkling-2-Mini-abliterated-ingine`](https://huggingface.co/satellitedown/Inkling-2-Mini-abliterated-ingine).
- **Previous Inkling checkpoints:** [`nokeepai/Inkling-2-Mini-Unbound` @ `14d5c3e`](https://huggingface.co/nokeepai/Inkling-2-Mini-Unbound) + ablation overlay; [`Ex0bit/Inkblot-2-mini` @ `fb0b924`](https://huggingface.co/Ex0bit/Inkblot-2-mini/tree/fb0b924f46a74331e34ce4f4288177f9dc0383c8) built with [`eelbaz/Recursive-Self-Improving-Loopers`](https://github.com/eelbaz/Recursive-Self-Improving-Loopers) (`rse_looper`, Eric E., Tensorbend.ai Research); base [`thinkingmachines/Inkling-2-Mini`](https://huggingface.co/thinkingmachines/Inkling-2-Mini).

</details>
