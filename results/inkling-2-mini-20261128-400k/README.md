# 400,000-token context on the 5090 lane — qualification receipts (2026-11-28)

Durable copy of the boundary and needle proof for `ingine` at `INGINE_CTX=400000`.
The 2026-11-27 context run did this in-memory and the receipts were lost with the
worker's scratch; these were re-measured on the live lane from the nest host and are
filed here so the claim is checkable.

Engine state during the run (unchanged, 400 W cap untouched):

```
GET /v1/models  ->  {"id":"inkling-2-mini-abliterated","max_model_len":400000,"input_modalities":["text","image"]}
nvidia-smi -i 0 ->  28377 MiB used / 32607 MiB total, power.limit 400.00 W
```

## Boundary — refuses over, serves under, never truncates silent

| prompt | measured prompt tokens | result |
|---|---:|---|
| filler, small | 368,195 | `200`, 66.8 s |
| filler, mid | 394,673 | `200`, 74.8 s |
| filler, oversize | — | **`400`** `"prompt has 417691 tokens; the model context is 400000"` |

The refusal is an explicit 400 with the real counts, not a truncated prompt. Receipts:
`01-boundary-*.json`.

## Needle recall at 394K

Three unique needles at 5 % / 50 % / 95 % of a filler document.

| thinking | prompt tokens | completion tokens | wall | hits |
|---|---:|---:|---:|---:|
| on (default) | 387,835 | 256 (`finish_reason: stop`, **empty content**) | 73.9 s | **0/3** |
| **off** (`enable_thinking: false`) | 394,022 | 24 | 74.7 s | **3/3** |

Answer, verbatim: `CODE=A1B2, BEACON=QQ77, SUPERVISOR=OKONKWO`

Receipts: `02-needle-395k.json` (the 0/3) and `02-needle-395k-thinkingoff.json` (the 3/3).
The 0/3 is not a recall loss — it is the empty-answer class below.

## Finding: thinking-off output can carry reasoning *and* then double the answer

Isolated while chasing the 0/3. It reproduced 2/2 with the same 129/23-token signature
on an image probe (thinking ON read nine dots correctly, thinking OFF answered "6 dark
dots on a light grey background." twice).

12 one-line list probes, `enable_thinking: false`, temperature 0, seed 42
(`03-thinking-off-doubling.json`):

- **4 / 12 still emitted reasoning** (`reasoning_chars` 155–469) with thinking disabled.
- **4 / 12 doubled the answer text**; every doubled one is a case where reasoning still
  came out. The other 8 emitted no reasoning and were clean.

```
'Spring\nSummer\nFall\nWinterSpring\nSummer\nFall\nWinter'
'Africa\nAsia\nEurope\nNorth AmericaAfrica\nAsia\nEurope\nNorth America'
'Python\nJavaScript\nJavaPython\nJavaScript\nJava'
```

Same prompt, thinking ON: single answer every time. Not temperature-dependent (0 and 0.6
both reproduce), not truncation (`finish_reason: stop`; also doubles when capped at 20 or
60 tokens).

**Operational consequence.** Any client on this lane that sets `enable_thinking: false`
(cold vision probes, eval harnesses, our own `take` calls) can get reasoning text plus a
doubled answer. Thinking ON is the safe default and what the live adapter uses.

## Web UI nuance

Unchecked "thinking" in the Studio/ingine chat UI is not the same as `enable_thinking:
false` on the API: the UI shows reasoning and the answer separately, so the doubling is
invisible there. On the raw API it lands in `content`, run together.

## Reproduce

`python3 /tmp/5090-400k-receipt.py` (writes `00`–`02`); the doubling sweep is the inline
probe in this file's history, stored as `03-thinking-off-doubling.json`.

## Not measured

Multi-image prompts at 394K, concurrent slots (the lane runs `--parallel 1`), and whether
the doubling appears over ~400K prompt tokens. All runs are single-slot, single-turn,
English, temperature 0.
