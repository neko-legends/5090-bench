# Measurements: clockwork toy vs its reference sheet

Reference: `refs/turnaround.png` (2x2 sheet: top, front / side_left, back), split by `add_reference`.
Calibrated size (from the reference aspects): span 0.2231 m, height 0.2921 m, length 0.2 m.
Every number below is metres, in the object's own frame: +X its left, +Y up, +Z its front.

## Palette (means of the pixels in each band of the reference)

| what | mean rgb | hex |
|---|---|---|
| teal enamel | rgb(57,111,102) | #396f66 |
| bright brass | rgb(187,134,69) | #bb8645 |
| tarnished brass | rgb(123,83,43) | #7b532b |
| copper | rgb(159,103,61) | #9f673d |
| dark cavity | rgb(52,55,41) | #343729 |

## front

| slice at | reference | model | error (low / high) |
|---|---|---|---|
| -0.11 | -0.070 .. -0.040 | -0.070 .. -0.040 | +0.000 / +0.000 |
| -0.10 | -0.080 .. -0.020 | -0.070 .. -0.010 | +0.010 / +0.010 |
| -0.08 | -0.070 .. 0.000 | -0.030 .. -0.010 | +0.040 / -0.010 |
| -0.07 | -0.070 .. 0.010 | -0.060 .. 0.010 | +0.010 / +0.000 |
| -0.04 | -0.150 .. 0.090 | -0.150 .. 0.090 | +0.000 / +0.000 |
| -0.02 | -0.150 .. 0.100 | -0.150 .. 0.100 | +0.000 / +0.000 |
| 0.00 | -0.090 .. 0.150 | -0.090 .. 0.150 | +0.000 / +0.000 |
| 0.02 | -0.150 .. 0.100 | -0.150 .. 0.100 | +0.000 / +0.000 |
| 0.04 | -0.150 .. 0.090 | -0.150 .. 0.090 | +0.000 / +0.000 |
| 0.08 | -0.070 .. 0.000 | -0.070 .. -0.010 | +0.000 / -0.010 |
| 0.10 | -0.080 .. -0.030 | -0.070 .. -0.010 | +0.010 / +0.020 |
| 0.11 | -0.070 .. -0.050 | -0.070 .. -0.040 | +0.000 / +0.010 |

12 slices: mean absolute outline error 0.0083 m, rms 0.0141 m, worst 0.0400 m.

## side_left

| slice at | reference | model | error (low / high) |
|---|---|---|---|
| 0.08 | -0.060 .. 0.010 | -0.060 .. 0.020 | +0.000 / +0.010 |
| 0.04 | -0.150 .. 0.110 | -0.090 .. 0.100 | +0.060 / -0.010 |
| 0.02 | -0.150 .. 0.150 | -0.150 .. 0.150 | +0.000 / +0.000 |
| 0.01 | -0.150 .. 0.110 | -0.150 .. 0.100 | +0.000 / -0.010 |
| -0.04 | -0.080 .. 0.010 | -0.060 .. 0.020 | +0.020 / +0.010 |
| -0.05 | -0.030 .. -0.010 | 0.000 .. 0.000 | +0.030 / +0.010 |
| -0.06 | -0.050 .. 0.020 | -0.030 .. 0.000 | +0.020 / -0.020 |
| -0.07 | -0.060 .. 0.020 | -0.060 .. 0.020 | +0.000 / +0.000 |
| -0.08 | -0.060 .. 0.020 | -0.060 .. 0.020 | +0.000 / +0.000 |

9 slices: mean absolute outline error 0.0167 m, rms 0.0247 m, worst 0.0600 m.

## top

| slice at | reference | model | error (low / high) |
|---|---|---|---|
| -0.10 | -0.010 .. 0.010 | -0.030 .. 0.030 | -0.020 / +0.020 |
| -0.08 | -0.060 .. 0.060 | -0.030 .. 0.030 | +0.030 / -0.030 |
| -0.07 | -0.060 .. 0.060 | -0.030 .. 0.030 | +0.030 / -0.030 |
| -0.06 | -0.070 .. 0.070 | -0.010 .. 0.010 | +0.060 / -0.060 |
| -0.05 | -0.070 .. 0.070 | -0.010 .. 0.020 | +0.060 / -0.050 |
| -0.02 | -0.110 .. 0.110 | 0.080 .. 0.110 | +0.190 / +0.000 |
| -0.01 | -0.110 .. 0.110 | 0.080 .. 0.110 | +0.190 / +0.000 |
| 0.00 | -0.070 .. 0.070 | -0.110 .. 0.110 | -0.040 / +0.040 |
| 0.01 | -0.060 .. 0.060 | -0.100 .. 0.100 | -0.040 / +0.040 |
| 0.02 | -0.050 .. 0.060 | -0.080 .. 0.080 | -0.030 / +0.020 |
| 0.04 | -0.040 .. 0.040 | -0.070 .. 0.080 | -0.030 / +0.040 |
| 0.05 | -0.010 .. 0.010 | -0.070 .. 0.070 | -0.060 / +0.060 |
| 0.07 | -0.050 .. 0.050 | -0.070 .. 0.070 | -0.020 / +0.020 |
| 0.08 | -0.050 .. 0.050 | -0.060 .. 0.060 | -0.010 / +0.010 |

14 slices: mean absolute outline error 0.0586 m, rms 0.0808 m, worst 0.1900 m.

## back

| slice at | reference | model | error (low / high) |
|---|---|---|---|
| 0.11 | -0.070 .. -0.040 | -0.070 .. -0.040 | +0.000 / +0.000 |
| 0.10 | -0.080 .. -0.020 | -0.070 .. -0.010 | +0.010 / +0.010 |
| 0.08 | -0.060 .. 0.000 | -0.030 .. -0.010 | +0.030 / -0.010 |
| 0.04 | -0.150 .. 0.090 | -0.150 .. 0.090 | +0.000 / +0.000 |
| 0.02 | -0.150 .. 0.100 | -0.150 .. 0.100 | +0.000 / +0.000 |
| 0.00 | -0.100 .. 0.150 | -0.090 .. 0.150 | +0.010 / +0.000 |
| -0.02 | -0.150 .. 0.100 | -0.150 .. 0.100 | +0.000 / +0.000 |
| -0.04 | -0.150 .. 0.090 | -0.150 .. 0.090 | +0.000 / +0.000 |
| -0.08 | -0.060 .. 0.000 | -0.070 .. -0.010 | -0.010 / -0.010 |
| -0.10 | -0.070 .. -0.020 | -0.070 .. -0.010 | +0.000 / +0.010 |
| -0.11 | -0.070 .. -0.050 | -0.070 .. -0.040 | +0.000 / +0.010 |

11 slices: mean absolute outline error 0.0073 m, rms 0.0113 m, worst 0.0300 m.

## Score

```
SCORE 65.5 / 100  (outline 80.3; 41 parts, 59868 tris)
  view        score  outline  colors  panel-edges (found / extra)
  top           46.5    59.7    31.4    18.9  (13% of ref seams / 67% stray)   w 1
  front         74.8    90.1    52.6    50.6  (40% of ref seams / 30% stray)   w 0.6
  side_left     72.6    89.6    48.3    44.8  (34% of ref seams / 34% stray)   w 1
  back          76.0    89.4    56.2    55.3  (47% of ref seams / 33% stray)   w 0.6
DETAIL: the model shows few of the reference's panel seams in top, side_left. Run inspect on that view to see where, then add layered plates or shell armor there.
PART ISSUES (percent of reference area, weighted across views):
  tin: extra 5.11%, missing 2.46%
      top: extra 13.3% toward +Z, missing 6.2% toward -Z
      front: extra 1.6% toward +Y, missing 0.7% toward -Y
      side_left: extra 1.3% toward +Y +Z, missing 0.9% toward -Y +Z
      back: extra 1.3% toward +Y, missing 0.6% toward -Y
  head: extra 3.12%, missing 0.12%
      top: extra 7.3% toward +Z
      front: extra 0.9% toward -X +Y
      side_left: extra 1.4% toward -Y +Z
      back: extra 1.2% toward +X
  key_bow: extra 0.39%, missing 2.8%
      top: extra 0.8% toward -Z, missing 7.2% toward +Z
      side_left: extra 0.5% toward -Z, missing 1.8% toward +Y +Z
  waist_band: extra 0.73%, missing 1.33%
      top: extra 1.7% toward +Z, missing 3.9% toward -Z
      side_left: extra 0.7% toward +Z
      back: missing 0.3% toward +X +Y
  skirt: extra 0.35%, missing 0.66%
      front: extra 0.6% toward -X +Y, missing 0.8% toward -Y
      side_left: missing 1.1% toward -Y
      back: extra 0.7% toward +X, missing 0.9% toward -Y
  hand_l: extra 0.18%, missing 0.64%
      top: extra 0.3% toward +X +Z, missing 1.6% toward -X -Z
      front: missing 0.3% toward +X -Y
  hand_r: extra 0.18%, missing 0.6%
      top: extra 0.4% toward -X +Z, missing 1.6% toward +X -Z
      front: missing 0.4% toward -Y
  arm_l: extra 0.55%, missing 0.04%
      top: extra 1.0% toward +X +Z
      front: extra 0.7% toward +Y
      back: extra 0.5% toward +X +Y
  arm_r: extra 0.55%, missing 0.04%
      top: extra 1.0% toward -X +Z
      front: extra 0.7% toward +Y
      back: extra 0.5% toward -X +Y
  shoulder_l: extra 0.51%, missing 0.07%
      top: extra 1.5% toward +Z
  shoulder_r: extra 0.51%, missing 0.07%
      top: extra 1.5% toward +Z
  antenna: extra 0.23%, missing 0.27%
      side_left: extra 0.4% toward +Y +Z, missing 0.5% toward -Z
UNCOVERED REGIONS (reference has shape the model lacks):
  top: 0.9% of view at x -0.07..-0.05, z -0.09..-0.06, ~0.01 x 0.03 m
  top: 0.8% of view at x 0.05..0.07, z -0.09..-0.06, ~0.01 x 0.02 m
Diff colors: grey = match, red = extra (model sticks out), blue = missing (reference not covered).
NEXT STEPS:
  1. AUTOFIT parts ["tin","head","key_bow"] (largest errors). 
(diff image: /home/jun/git/neko-studio-worktrees/bench-clockwork-20261204/bench/clockwork-toy-20261204/out/last_score.png)
```

Worst single slice: top @ -0.02 at 0.190 m.

## Summary (outline error per view)

| view | slices | mean err (m) | rms (m) |
|---|---|---|---|
| front | 12 | 0.0083 | 0.0141 |
| side_left | 9 | 0.0167 | 0.0247 |
| top | 14 | 0.0586 | 0.0808 |
| back | 11 | 0.0073 | 0.0113 |
