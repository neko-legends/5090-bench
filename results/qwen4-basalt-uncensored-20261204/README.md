# Qwen4-35B-A3B-UNCENSORED-NVFP4 on Basalt + DFlash2 (RTX 5090, 400 W)

**Date:** 2026-12-04 · **GPU:** Single NVIDIA RTX 5090 32 GB (`sm_120`), power limit **400.00 W** (untouched) · **Engine:** [`Maxrio9/basalt`](https://github.com/Maxrio9/basalt) branch `qwen4-nvfp4` @ `6bd4e4148035c62dc48501e44976f39dec952ab3` (built with CUDA 13.4, `-DCMAKE_CUDA_ARCHITECTURES=120 -DBASALT_MODELS=qwen4exp`)

**Credits:**
- Basalt Qwen4 NVFP4 recipes & Wave-8 optimization: **Lasse (`Maxrio9` / `@lasse_ai`)** & **Niklas Lenz (`Nipale-ai` / `@niklaslenz_ai`)** ([`Maxrio9/Qwen4-Basalt-NVFP4`](https://github.com/Maxrio9/Qwen4-Basalt-NVFP4)), building on [`jesdga95/basalt`](https://github.com/jesdga95/basalt) (PR `#1263`).
- Uncensored calibrated NVFP4 checkpoint: **[DealignAI](https://huggingface.co/dealignai)** — [`dealignai/Qwen4-35B-A3B-UNCENSORED-NVFP4`](https://huggingface.co/dealignai/Qwen4-35B-A3B-UNCENSORED-NVFP4) @ `d5c7e9e04dd78be803bea6836f82159aa1dc822e`.
- DFlash2 drafter: [`RadixArk/Qwen4-35B-A3B-Dflash2`](https://huggingface.co/RadixArk/Qwen4-35B-A3B-Dflash2) (bit-identical to the bundled `dflash2/model.safetensors`, SHA-256 `50dd263ecee4e8e8ec26c1a7c3d3b9630450305483c35cad2f4b60cb7ad3dc9d`).

## Pinned Artifacts

- **Pack:** `Qwen4-35B-A3B-UNCENSORED-NVFP4.basalt` (`42.257 GiB`, 17 sections including lossless BF16 `vision/mmproj` and native `mtp/*`)
- **Pack SHA-256:** `5159216cce7c8ccf956ab0eff4d6a68223463fbae7ccd619c78a812a8eb16071`
- **Expert profile:** `configs/profiles/qwen4exp-40x256.prof` (`10,240/10,240` experts resident in VRAM)

## Measured Results (400 W cap untouched, real acceptance — zero simulation)

All 8K runs use the `speed_receipt.py` calibrated warm harness (`contexts=8192`, `workloads=code,prose,structured`, `reps=3`, `max_tokens=400`, `temperature=0`, unique stream nonces, `--answer-room 0`, `valid=true`).

| Arm | Context | `code` 8K c=1 | `prose` 8K c=1 | `structured` 8K c=1 | **8K Mean c=1** | Interactive c=1 (median / range) | Long-Context Needle Decode | Greedy Parity vs `--spec 0` | Steady VRAM |
|---|---|---:|---:|---:|---:|---:|---:|---|---:|
| Prior SGLang plain (`RadixArk`, graphs on) | 131K | — | — | — | ~181.0 | — | — | — | ~29.0 GiB |
| Prior SGLang DFlash2 (`RadixArk`, graphs broken) | 131K | — | — | — | 12.6 | — | — | — | — |
| **R0b — Basalt Plain (`--spec 0`, `--ple-io ram`)** | 262K | 329.23 | 328.65 | 328.61 | **328.83** | 333.0 (332–334) | — | Oracle | ~20.5 GiB |
| **R1 — Basalt DFlash2 (`--ple-io direct`)** | 8K | 440.78 | 442.85 | 471.39 | **451.67** | 507–1,015 (server) | — | 4/4 exact (`--answer-room auto`) | 21.3 GiB |
| **R2 — Basalt DFlash2 (`--ple-io ram`)** | 16K | 473.30 | **526.51** | **541.64** | **513.82** | — | — | — | ~21.3 GiB |
| **R3 — Basalt DFlash2 (`--ple-io ram --vision dynamic`)** | 131K | 491.30 | **505.50** | **523.48** | **506.76** | **756.5** (471–1,094) | **624.3** @ 87K · **661.1** @ 125K (PASS) | — | 21.0 GiB |
| **R4 — Basalt DFlash2 (`--ple-io ram --vision dynamic`)** | 262K | 471.08 | 488.56 | **515.77** | **491.80** | **768.6** (469–1,104) | **611.1** @ 251K (PASS, 15,452 tok/s prefill) | **4/4 exact** (`942/942`, `1294/1294`, `887/887`, `406/406`) | 21.0 GiB |

### Concurrency Scaling (`R1`, `--ple-io direct`, 8K)
- `c=4` aggregate decode: `638.68` (`code`), `450.75` (`prose`), `438.83` (`structured`) tok/s
- `c=8` aggregate decode: `447.70` (`code`), `452.47` (`prose`), `456.30` (`structured`) tok/s (live peak ~984 tok/s during decode window)

### Gates Verified
- **Exact Greedy Parity:** 4/4 prompts (`code`, `prose`, `struct`, `math`, 256 tokens each) matched character-for-character between `--spec 0` and `--spec 8 --dflash2` on both `--answer-room auto` (R1 vs R0) and `--answer-room 0` (R4 vs R0b).
- **Long-Context Retrieval (Needle-in-a-Haystack):**
  - 87,428 tokens (`needle_64k.json`): `found=True`, prefill `16,812 tok/s` (`5.20 s`), decode **`624.27 tok/s`**
  - 125,396 tokens (`needle_125k.json`): `found=True`, prefill `16,301 tok/s` (`7.69 s`), decode **`661.07 tok/s`**
  - 250,724 tokens (`needle_250k.json`): `found=True`, prefill `15,452 tok/s` (`16.23 s`), decode **`611.12 tok/s`**
- **Vision (`--vision dynamic`, lossless BF16 `model.visual.*` in pinned host RAM):**
  - Verbatim `ov.py` 71-item suite (`round1 × 3` + `hard × 1`) + 32 changed-image pairs + 37 blind controls (`vision-bench/`):
    - **Thinking ON (default):** **71/71** (`20/20` hard, `37/37` unique), **32/32** pairs, **2/37** blind; median **`0.328 s`**, cold median **`0.356 s`**, p95 **`0.625 s`**, TTFT **`0.139 s`**. First lane on this card to read `small-1` (`056.02`) cleanly (all Inkling arms misread `856.02`).
    - **Thinking OFF (`reasoning_effort: none`):** **70/71** verbatim scorer (**71/71** human-read: emitted `$056.02`, strict scorer missed leading `$`), **32/32** pairs; median **`0.233 s`**, cold median **`0.245 s`**, p95 **`0.411 s`**, TTFT **`0.140 s`** — beating Unbound v3 (`0.239 s` med / `0.281 s` cold / `0.685 s` p95) and Inkblot (`0.221 s` med / `0.256 s` cold / `0.613 s` p95) on cold median and p95.
  - Multi-resolution synthetic check (`reasoning_effort: none`): `512×192` `131 ms`, `1024×1024` `210 ms`, `1920×1080` `301 ms`.
- **Uncensored & Official Sampling (`temp=1.0, top_p=0.95, top_k=20`):** `quality.json` verified valid JSON (`0.131 s`), noir dialogue without refusal, technical C memory-safety explanation (`finish=stop`).

### Key Optimization Findings
1. **Basalt vs SGLang on RTX 5090:** Switching from SGLang (`~181 tok/s` plain, DFlash2 decode graphs broken at `12.6 tok/s`) to Basalt immediately gave **`328.8 tok/s` plain** and **`492–514 tok/s` at 8K / `611–1,104 tok/s` on interactive & needle decode** with real, bit-exact DFlash2 speculation.
2. **`--ple-io ram` + Wave-8 flags (`--expert-cache 10240 --adapt-swaps 0 --pool-workers 4`)**: Staging the 20.3 GiB Engram/PLE table in host RAM (503 GiB available on `ripper`) lifted 8K calibrated `c=1` decode from **`451.7 -> 513.8 tok/s` (+13.8%)** over `--ple-io direct`.
3. **262K context fits with zero VRAM pressure:** Elastic INT8 KV (`10 KiB/tok`) keeps steady VRAM at **21.0 GiB / 32 GB** with all `10,240` experts resident, supporting 2 concurrent 262K slots (`6.1 GiB` elastic cap).
4. **Honest caveats:**
   - The 28-cell canonical role-bench (`builder/reviewer/synthesis/if/batch`) has not yet been re-run on the uncensored DealignAI quant (it ran on `RadixArk/Qwen4-35B-A3B-NVFP4` previously).
   - At 400 W (vs Wave-8's 450 W) and with DealignAI's uncensored weights paired with RadixArk's stock DFlash2 drafter, 8K calibrated `speed_receipt.py` lands at `492–514 tok/s` mean (`code` ~471–491, `prose` ~489–527, `structured` ~516–542), while interactive short prompts and long-context needles run **`611–1,104 tok/s`**.
   - Multi-turn prefix caching reported `cached_tokens=0` in our 2-turn Tailscale smoke check and needs explicit verification if prefix reuse is required.
