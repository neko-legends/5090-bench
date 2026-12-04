# Qwen4-35B-A3B-UNCENSORED-NVFP4 on Basalt + DFlash2 (RTX 5090) — Production Recipe

**Status:** 🟢 **live** since 2026-12-04 (default boot startup on `ripper`, RTX 5090 GPU 0, port `8003`)  
**Engine:** [`Maxrio9/basalt`](https://github.com/Maxrio9/basalt) branch `qwen4-nvfp4` @ `6bd4e4148035c62dc48501e44976f39dec952ab3` (CUDA 13.4, `sm_120`)  
**Checkpoint:** [`dealignai/Qwen4-35B-A3B-UNCENSORED-NVFP4`](https://huggingface.co/dealignai/Qwen4-35B-A3B-UNCENSORED-NVFP4) @ `d5c7e9e04dd78be803bea6836f82159aa1dc822e`  
**Pack SHA-256:** `5159216cce7c8ccf956ab0eff4d6a68223463fbae7ccd619c78a812a8eb16071` (`42.257 GiB`, 17 sections incl. lossless BF16 `vision/mmproj` + native `mtp/*`)  
**Drafter:** [`RadixArk/Qwen4-35B-A3B-Dflash2`](https://huggingface.co/RadixArk/Qwen4-35B-A3B-Dflash2) (bit-identical to bundled `dflash2/model.safetensors`, SHA-256 `50dd263ecee4e8e8ec26c1a7c3d3b9630450305483c35cad2f4b60cb7ad3dc9d`)  
**Hardware:** Single NVIDIA GeForce RTX 5090 32 GB (`sm_120`), **400.00 W power cap untouched**

## Headline numbers (400 W cap, real DFlash2 acceptance — zero simulation)

| Metric | Prior SGLang | Basalt Plain (`--spec 0`) | **Basalt + DFlash2 (`--ple-io ram`)** | Notes |
|---|---:|---:|---:|---|
| **8K `c=1` decode** (`speed_receipt.py`, mean of code/prose/structured) | ~181.0 *(plain)* · 12.6 *(DFlash2 broken)* | 328.83 tok/s | **513.82 tok/s** *(16K ctx)* · **506.76 tok/s** *(131K + vision)* · **491.80 tok/s** *(262K + vision)* | Calibrated 8192 tok, 3 reps, `--answer-room 0`, `valid=true` |
| **Interactive short-prompt `c=1` decode** | — | 333.0 tok/s | **768.6 tok/s median** (`469–1,104 tok/s`) | `verify_basalt.py` (prose 469, struct 585, code 952, math 1,104) |
| **Long-context needle retrieval & decode** | — | — | **624.3** @ 87K · **661.1** @ 125K · **611.1 tok/s** @ 251K (`15,452 tok/s` prefill, 16.2 s TTFT) | All 3/3 `found=True` |
| **Greedy parity (`--spec 8` vs `--spec 0`)** | — | Oracle | **4/4 exact** (`942/942`, `1294/1294`, `887/887`, `406/406` chars) | Matched `--answer-room 0`, 262K ctx |
| **Vision (`--vision dynamic`, `ov.py` 71-item + 32 pairs)** | — | — | **71/71 (20/20 hard) & 32/32 pairs** (`0.328 s` med think ON · **`0.233 s` med / `0.245 s` cold / `0.411 s` p95** think OFF) | First lane to clear `small-1` (`056.02`); zero steady VRAM overhead |
| **Steady VRAM** | ~29.0 GiB | ~20.5 GiB | **21.4 GiB** (`21,923 MiB / 32,607 MiB`) | All `10,240/10,240` experts resident; elastic INT8 KV up to `2 × 262K` |

## `/mnt/ai/qwen4-basalt/` Layout on `ripper`

```text
/mnt/ai/qwen4-basalt/
├── basalt/                  # Maxrio9/basalt @ 6bd4e414 (bin/basalt + serve/ + .venv)
├── configs/
│   └── qwen4exp-40x256.prof # Expert routing profile from Maxrio9/Qwen4-Basalt-NVFP4
├── models/
│   ├── Qwen4-35B-A3B-UNCENSORED-NVFP4.basalt  # 43 GiB converted single-file pack
│   └── dflash2/                               # 754 MiB RadixArk DFlash2 drafter
└── serve.sh                 # Single-source-of-truth launcher invoked by systemd
```

## Build & Convert from Scratch

```bash
# 1. Build Basalt for Blackwell sm_120 (requires CUDA 13.0+, CMake 3.24+, Ninja)
git clone -b qwen4-nvfp4 https://github.com/Maxrio9/basalt.git /mnt/ai/qwen4-basalt/basalt
cd /mnt/ai/qwen4-basalt/basalt
git checkout 6bd4e4148035c62dc48501e44976f39dec952ab3
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt huggingface_hub safetensors
cmake -S . -B build -G Ninja \
  -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_CUDA_ARCHITECTURES=120 \
  -DBASALT_MODELS=qwen4exp \
  -DCMAKE_CUDA_COMPILER=/opt/cuda/bin/nvcc
cmake --build build --target basalt basalt-probe basalt-plan -j "$(nproc --ignore=2)"

# 2. Download uncensored NVFP4 checkpoint and convert to .basalt pack
HF_HUB_DISABLE_XET=1 hf download dealignai/Qwen4-35B-A3B-UNCENSORED-NVFP4 \
  --revision d5c7e9e04dd78be803bea6836f82159aa1dc822e \
  --local-dir /home/jun/models/qwen4-35b-a3b-uncensored-nvfp4

.venv/bin/python tools/convert/convert.py \
  --checkpoint /home/jun/models/qwen4-35b-a3b-uncensored-nvfp4 \
  --out /mnt/ai/qwen4-basalt/models/Qwen4-35B-A3B-UNCENSORED-NVFP4.basalt \
  --workers 64 --force

rsync -a /home/jun/models/qwen4-35b-a3b-uncensored-nvfp4/dflash2/ /mnt/ai/qwen4-basalt/models/dflash2/
```

## Live Serving & Boot Startup (`systemd --user`)

Installed and managed via [`scripts/qwen4-basalt-5090.sh`](../../scripts/qwen4-basalt-5090.sh) as `~/.config/systemd/user/qwen4-basalt-5090.service` (replaces `inkling-ingine-lane.service` on port `8003`, leaving RTX 3090 `inkling-3090.service` on `:8004` untouched):

```bash
CUDA_DEVICE_ORDER=PCI_BUS_ID CUDA_VISIBLE_DEVICES=0 \
/mnt/ai/qwen4-basalt/basalt/bin/basalt serve \
  --model /mnt/ai/qwen4-basalt/models/Qwen4-35B-A3B-UNCENSORED-NVFP4.basalt \
  --host 0.0.0.0 --port 8003 --gpu 0 \
  --kv int8 --ple-io ram --vision dynamic \
  --resident-experts --expert-cache 10240 \
  --adapt-swaps 0 --peer-adapt-swaps 0 \
  --pool-workers 4 --prefill-cpu-share 0 \
  --ram-reserve-mib 4096 --vram-reserve-mib 1024 \
  --max-context 262144 --max-running 2 \
  --expert-profile /mnt/ai/qwen4-basalt/configs/qwen4exp-40x256.prof \
  --spec 8 --dflash2 /mnt/ai/qwen4-basalt/models/dflash2 \
  --exp df2_max_t=40,df2_solo_policy=0,q80p_2048=1
```

**Why `--ple-io ram`:** `ripper` has 503 GiB host RAM; staging the 20.3 GiB FP8 Engram/PLE table in RAM instead of random SSD reads (`--ple-io direct`) lifted 8K calibrated `c=1` decode from **451.7 → 513.8 tok/s (+13.8%)**.

**Recommended sampling parameters (Qwen4 official):** `temperature=1.0`, `top_p=0.95`, `top_k=20`.

## Credits

- **Basalt Qwen4 NVFP4 recipes & Wave-8 optimization:** **Lasse (`Maxrio9` / `@lasse_ai`)** & **Niklas Lenz (`Nipale-ai` / `@niklaslenz_ai`)** ([`Maxrio9/Qwen4-Basalt-NVFP4`](https://github.com/Maxrio9/Qwen4-Basalt-NVFP4)), building on [`jesdga95/basalt`](https://github.com/jesdga95/basalt) (PR `#1263`).
- **Uncensored calibrated NVFP4 checkpoint:** **[DealignAI](https://huggingface.co/dealignai)** ([`dealignai/Qwen4-35B-A3B-UNCENSORED-NVFP4`](https://huggingface.co/dealignai/Qwen4-35B-A3B-UNCENSORED-NVFP4)).
- **DFlash2 drafter:** [`RadixArk/Qwen4-35B-A3B-Dflash2`](https://huggingface.co/RadixArk/Qwen4-35B-A3B-Dflash2).

Full raw JSON receipts & caveats: [`results/qwen4-basalt-uncensored-20261204/README.md`](../../results/qwen4-basalt-uncensored-20261204/README.md).
