# Tidal Observatory — procedural 3D v1

A real-work complement to the **Neko Studio image-to-3D tool-use** lane. That lane asks whether the model can use a modeler to build from visual input. This lane gives the model **only a text brief** and asks whether its own geometry, spatial reasoning, animation and art direction survive execution. Blender is the common evaluation runtime, not a tool the model can call.

![The lagoon variant of the Tidal Observatory at blue hour, with an elevated spiral walkway and a brass armillary over dark water](reference-lagoon.png)

*Hand-authored calibration render, not a model result or an image supplied to the model.*

## Frozen trial

- One unassisted text answer to [`prompt.md`](prompt.md), temperature 0, 16,000 completion tokens, no tools, no image and no repair. Record engine/checkpoint/quantization and thinking mode with the run. `ask` leaves thinking at the endpoint default; document the actual default. Compare like-for-like or label the configuration difference. Generation failures/truncations remain failures, not repairs.
- Run the **identical** script on both [`cases.json`](cases.json) parameter sets. The candidate reads the current set at build time and doesn't receive the other case in its prompt. These are public replay cases, not a held-out generalization claim. No handing the reference or scorer to the model.
- The same Blender 5.2 build, sample count and time budgets apply to both models. Preserve prompt/request/response, completion status and token usage, exact script, cases, `.blend` files, logs, images, hashes and separate times. For comparisons run three independent requests per model and disclose each trial even if outputs repeat. Compare generation latency separately from Blender build and grading time; do not label CPU render time as model speed.

## Objective geometry and motion — pass/fail, not an aesthetics score

| Check | Evidence | Acceptance |
|---|---|---|
| Swept deck | World-space deck strip; 129 ordered cross-sections, 128 connected quads, no bow-ties; five timeline probes | Every edge point within 1 cm of the specified swept section |
| Lantern rhythm | Origins of actual named lantern meshes, against integration of the 3D centerline; five timeline probes | Exact lantern count, each within 3 cm of its arc-length placement |
| Moving carriage | World-space position of actual named mesh at all 241 integer and 240 half frames | Within 3 cm of the specified constant-speed out-and-back, with correct timeline |

Tolerances are scene-scale fabrication/placement tolerances, not fit to observed model outputs. The math lane passes only with **all three checks on both cases**. Reference fixtures calibrate the checker, not model performance. Python/Blender infrastructure failures are reported separately from math checks. This is a targeted applied-math test, not proof of general math ability. It checks the submitted base strip and sampled transforms, not all evaluated faces under arbitrary modifiers; the blind audit below must flag hidden/proxy meshes, broken surfaces and other visible mismatches.

## Blind art direction — report separately

Judge model-anonymous renders. Compare full-size 960×640 beauty shots, then both fixed clay views (`reverse`, `overhead`, different timeline frames), then inspect lantern, carriage and deck-edge crops at 200% within the beauty or fixed view, as visible. Keep judging conditions and rubric fixed across models. Save one reason and image/crop location for each axis; get a second independent judge before presenting a close call as a win. Do not let technical pass/fail inform the art score.

Score each axis **0** missing/unreadable, **1** recognizable blockout, **2** convincing with visible compromises, **3** intentional and convincing across views:

1. **Composition:** silhouette, focal hierarchy and foreground/mid/background separation. Does the promenade lead the eye to the instrument?
2. **Materials and light:** wet/dry separation, warm vs. cool contrast, and plausible lighting/reflections in a blue-hour scene. Is the site readable without flattening the mood?
3. **Craft and spatial coherence:** architecture and fixtures look designed up close; supports, railings, moon, lanterns and carriage make sense outside the beauty camera. Does the carriage read as part of this place?

Missing/corrupt render = `unjudged`, not zero; report why. Camera tricks, hidden checked geometry or a 2D stand-in = nonconforming, even if the numerical metric passed. A pretty failure and an ugly technical pass are worth reporting as such. Do not average beauty into the geometry gate or into a composite with tokens/sec.

## Run

From the repository root, on Linux with Python 3.11+, Blender 5.2, a working software renderer and `bwrap` with user namespaces and `--size` support:

```sh
P=benchmarks/procedural-3d
# Optional uncredentialed OpenAI-compatible endpoint; URL must end in /v1.
python3 "$P/run.py" ask --base-url http://127.0.0.1:8000/v1 --model MODEL_ID \
  --out /tmp/tidal-generation
python3 "$P/run.py" score --submission /tmp/tidal-generation/submission.py \
  --blender /path/to/blender --out /tmp/tidal-scored
# Positive and contradictory controls use the real build/save/reopen path.
python3 "$P/selftest.py" --blender /path/to/blender
```

`score` also accepts a manually collected `.py`. Output directories must be new. The build runs in a network-isolated Linux namespace without your home or working directory, using a bounded temporary output mount. Grading reopens the `.blend` in a separate sandbox with auto-run disabled. This is defense in depth, not a promise that arbitrary hostile code or project files are safe. Keep the benchmark on a dedicated runner; don't open unknown `.blend` files on a workstation. Renders are CPU Cycles (16 samples, denoised) and software Workbench; the runner disables candidate compositing and the video sequencer for comparable evidence. Check `summary.json` for individual geometry checks, render failures and timings. A zero exit means the requested automated checks passed; it says nothing about the blind art review. The build gets 90 seconds per case and grading/rendering gets 300 seconds per case, on four CPU threads.
