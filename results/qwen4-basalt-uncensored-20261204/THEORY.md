# Theoretical Ceilings — Qwen4-35B-A3B-UNCENSORED-NVFP4 on RTX 5090 (400 W)

- **GPU:** NVIDIA GeForce RTX 5090 32 GB (`sm_120`), power limit locked at **400.00 W**
- **Measured D2D Memory Bandwidth (400 W, from 5090-bench):** `1,525.7 GB/s`
- **Model:** `dealignai/Qwen4-35B-A3B-UNCENSORED-NVFP4` @ `d5c7e9e04dd78be803bea6836f82159aa1dc822e`
- **Architecture:** 40 layers (30 linear-attention + 10 full-attention), `hidden=2048`, `kv_heads=2`, `head_dim=256`, `256` routed experts (`top_k=8`), `vocab=248,320`
- **Pack sizes (from Basalt converter):** `dense = 0.754 GiB` (~0.81 GB), `experts = 16.875 GiB` (~18.12 GB), `dflash2` external drafter `753.7 MiB`
- **KV cache (`--kv int8`):** `10 × 2 × 2 × 256 × 1 B = 10,240 B/tok` (~10 KiB/tok; 8K = 0.08 GB, 64K = 0.67 GB, 128K = 1.34 GB, 256K = 2.68 GB, 512K = 5.37 GB)

## Decode Bandwidth Arithmetic (c=1, 8K context)

| Mode | Approx. bytes / step | Accepted tok/step | Bytes / emitted tok | Bandwidth Ceiling (1,525.7 GB/s) | Practical Target |
|---|---:|---:|---:|---:|---:|
| Plain (`--spec 0`) | ~1.9–2.4 GB | 1.0 | ~1.9–2.4 GB | ~635–800 tok/s | ~320–350 tok/s |
| DFlash2 (`--spec 8`, block verify) | ~6.5–7.2 GB | ~4.0–4.5 | ~1.5–1.8 GB | ~850–1,015 tok/s | **500–650+ tok/s** |

**Target:** `>= 500 tok/s` c=1 decode with bit-exact greedy parity (`--spec 0` vs `--spec 8 --dflash2`), real verified completions, 400 W cap untouched.
