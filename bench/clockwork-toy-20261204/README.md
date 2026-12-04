# Image-to-3D clockwork toy — submission benchmark (2026-12-04)

**Verdict: the benchmark works end to end, and neither model clears the bar. Qwen leads on both runs (48.5, 44.1) against Inkling's 43.6; all fail silhouette at 46.4% against a 70% bar, and hand work is still ahead at 65.5.**

<img src="../../docs/images/clockwork-two-models-20261204.svg" alt="Inkling submission scored 43.6 percent with 46.4 percent worst-view silhouette, failing the 70 percent bar; contact, connectivity, scale and lint all pass" width="100%">

## What it asks

A model is given the orthographic turnaround sheet, the calibrated size, measured landmarks, the part language and its field names, then writes every part of the model itself as JSON. Its submission is applied through the real `neko3d` CLI and scored by the same independent gates the reference is scored by:

| Gate | What it measures |
|---|---|
| `render-vs-reference` | silhouette overlap against the **generated sheet's** cells, per view — the bar is 70% |
| `anim-ground-contact` | world-space lowest vertex against the tabletop, ±4 mm, over every key |
| `glb-connectivity` | one attached body: 2 mm surface proximity, or a part enclosed by another's closed shell |
| `glb-scale-sane` | size against the sheet's calibrated metres |
| `anim-lint-recorded` | a successful real `animation-lint` invocation over the scene's whole cast |

Nothing partial passes: empty frame sets fail, a steadily floating object fails, and lint evidence in a comment does not count.

## Results

| Arm | Score | Worst-view silhouette | Contact | Connectivity | Scale | Lint |
|---|---|---|---|---|---|---|
| hand-authored reference spec | 65.5 | 46.4% | pass | pass | pass | pass |
| Inkling-2-Mini-Unbound v3.1 (2 runs, identical) | 43.6 | 46.4% | pass | pass | pass | pass |
| **Qwen4-35B-A3B-NVFP4, reasoning effort low (2 runs)** | **48.5 / 44.1** | 46.4% | pass | pass | pass | pass |

Every arm is mechanically sound and every arm fails on looks. That is the finding: the gates that are easy to automate pass, and shape fidelity is what this model cannot yet do. Two runs are identical because requests are greedy.

### What it looks like

Front and side, left to right: the reference cell, the hand-authored spec, Inkling's submission, Qwen's submission.

<img src="../../docs/images/clockwork-front-compare-20261204.png" alt="Front view: reference, hand-authored model, model submission" width="100%">

<img src="../../docs/images/clockwork-side-compare-20261204.png" alt="Side view: reference, hand-authored model, model submission" width="100%">

## What this does not prove

- **Not a ranking.** One subject, two models, two runs each; the spread between Qwen's own runs (48.5 vs 44.1) is bigger than the gap between the models.
- **Qwen needed a bigger token cap.** At 12,000 tokens it spent the whole budget reasoning and returned truncated JSON on every attempt; 32,000 lets it finish (7,262–7,581 tokens). That is a serving-config finding, not a score.
- **A 70% silhouette bar is strict** for a subject with a bare key on its back and thin feet; neither arm reaches it.
- **The sheet contradicts itself.** Its top view puts the head 55 mm further back than the side view, which agrees with the front. The reference spec follows front and side; the model is not told this, and may lose points for following the top view.
- **One recorded repair.** Inkling wrote `Math.PI/2` instead of a number; that is normalised before parsing and is flagged in the transcript. Everything else is the model's.

## Reproduce

```bash
node bench/clockwork-toy-20261204/run.mjs                      # the reference arm, then the gates
node bench/clockwork-toy-20261204/submit.mjs <model> <base-url> --runs 2
node bench/clockwork-toy-20261204/gates.mjs                    # any candidate folder
```

`out/submissions/<model>/transcript.json` keeps every request, reply, CLI result and gate verdict.
