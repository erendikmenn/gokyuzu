# Plan: paired A/B, flight model JS ↔ WASM (`?fdm=wasm`) in the browser

Status: **plan only, nothing run.** It is written before any data. The run needs a quiet window, which the coordinator
grants. The harness is `tools/perf/ab.mjs` (rule R1–R10, statistics and verdicts in `tools/perf/ab-stats.mjs`; see
docs/perf/webgpu-port.md "Paired A/B measurements"). This plan only chooses arms, poses and the primary metric, and
lists the two small harness additions the comparison needs.

## Question and expected answer

Does running the flight model on the Rust core (`?fdm=wasm`, docs/arch/rust-core.md) change the main thread's CPU
cost per drawn frame in the game, in-thread host, against the JS model?

- Node measured `step()` alone (rust-core.md "Measurements"): JS 6–10 µs, WASM 3–5 µs per 60 Hz frame (fighters
  ≈ 3×, airliners 1.4–2.4×, UH-60 1.1–1.5×). That is a few µs per frame, **two orders below** the A/A floors this
  harness has resolved so far (a few tenths of a ms per drawn frame).
- The adapter adds costs the Node step timing does not include: the publisher reads ~200 schema fields through
  getters over the state block, `getVisualState()` per frame, events built after the call, world callbacks across the
  FFI boundary (ground, water, runway, obstacles).
- So the expected verdict is a **bounded null** ("no difference larger than the A/A floor"). That is the useful
  answer: the WASM core does not cost the game a measurable amount. A **resolved** difference would mean
  adapter overhead (or a gain) at the ms level, and it would be worth profiling.
- A resolved gain of the size Node predicts is not expected and cannot be claimed from this plan.

## Arms (one plan per profile; the arms alternate their blocks as usual)

Both sides of every arm run the same commit, exported twice (copy 1 / 2). They differ only in the URL extra. A
side that asks for WASM and falls back to JS (missing .wasm, compile error) must be excluded, not counted as WASM
(harness addition 1).

| arm | A | B | role |
|---|---|---|---|
| `aa-js` | copy 2, `extra: ""` | copy 1, `extra: ""` | A/A floor (JS) |
| `fdm` | copy 2, `extra: ""` | copy 1, `extra: "&fdm=wasm"` | the comparison |
| `aa-wasm` (optional, second session) | copy 2, `&fdm=wasm` | copy 1, `&fdm=wasm` | A/A floor (WASM) |

The worker host (`&sim=worker`) is not in the plan. The FDM then runs in the worker, and the harness measures the
main thread (rAF callbacks, CDP task time). Its worker loop is a fixed calibration loop, not the simulation's cost.
Measuring the worker side would need a new metric (the worker's step time per result), and it is left out.

## Pose, aircraft, metric

- **Pose: `fly-sfo` only.** `setPose` freezes the flight step (`hold: 'step'`), so a frozen pose would not run the
  model at all. `fly-sfo` is airborne over SFO on the autopilot (flyWarmS 10 s warm-up, flyMs 20 s window). Fly
  exclusions apply as in the harness (crash, AP off, end position > 300 m off).
- **Aircraft: `f16`** (plan field `aircraft`), the case with the largest Node gain (≈ 3×). An `a320neo` plan is
  optional, for a second session.
- **Primary: `cpu`**, ms of rAF callbacks per drawn frame. It includes the sim step, publish and visual read, which
  is where the model's cost shows. CDP task time per drawn frame (`taskPerDrawn`) is reported descriptively, not judged. `render` is not
  the question.
- `gpu: false`, `world: "pooled"`, `drawsCheck: true` (the scene is the same on both sides, so draws must match:
  R8), `pacingSteadyS: 0` (fly pose).

## Profiles and size

1. `phone-cpu4` (CDP CPU 4×): if the model's cost matters anywhere, it is on a throttled CPU.
2. `desktop-high`: the reference.

Each plan has `blocks: 4` (ABBA / BAAB, seed 1) and `extraBlocks: 2`. Per arm that is 4 blocks × 4 runs = 16
runs, so 8 pairs, up to 24 runs with the extra blocks. For two arms it is 32–48 runs per profile. At about 1.5 min
a run (fresh browser, 20 s warm-up, the fly pose, quiet waits) a profile takes about 50–75 min. Both profiles
together take about 2–2.5 h of quiet machine.

## Harness additions (before the run; Fable review, then commit, then a dry run)

1. **The FDM that actually ran.** Add a side field `fdm` (`"js"` / `"wasm"`, like `api`). Record `__game.fdm` in
   `rec.info`. In ab-stats.mjs `runReasons`, add `R1 fdm <got> != <expected>`. A WASM side that fell back to JS is
   then excluded under R1 (a machine-state reason). The rule's other numbers do not move, so this is not a change
   of the pre-registered rule, only one more R1 cause.
2. **The .wasm in an exported root.** `git archive` leaves out `rust/target/` (ignored), so every WASM side would
   fall back (and addition 1 would exclude it). When a plan has a side with `fdm: "wasm"`, the export step builds the
   core inside the export once:
   `cargo build --profile wasm --target wasm32-unknown-unknown -p gokyuzu-wasm --features host-math` in
   `<root>/rust`. This is about a minute, and it runs before the first run, outside every measured window.
   - The build uses the exported commit's own `rust/`, so the core always matches the commit.
   - The step keys on the `.wasm` file, not on the export's `.ab-root` marker: `sideRoot()` reuses an existing export,
     and one made before this addition has no core.
   - It builds once per sha and copies the file into the other copy of that sha. This avoids relying on two separate
     builds being byte-identical. Record its sha256 in `<tag>.meta.json`.
   - In the base plan only copy 1 (side B of `fdm`) needs the core.

Alternative to addition 2: `"root"` sides, which are existing directories, such as this worktree. They are not used,
because the harness's A/A design wants two separate exports of one sha.

## Plan files (written at run time into $PERF_OUT; the commit `<sha>` is the one that carries the additions)

```json
{ "tag": "fdm-phone", "profile": "phone-cpu4", "poses": ["fly-sfo"], "aircraft": "f16",
  "blocks": 4, "seed": 1, "extraBlocks": 2, "primary": "cpu", "world": "pooled", "drawsCheck": true,
  "gpu": false, "isolate": false, "minWarmS": 20, "flyWarmS": 10, "flyMs": 20000, "caffeinate": true,
  "arms": [
    { "name": "aa-js", "aa": true, "A": { "commit": "<sha>", "copy": 2, "fdm": "js" },
                                  "B": { "commit": "<sha>", "copy": 1, "fdm": "js" } },
    { "name": "fdm", "A": { "commit": "<sha>", "copy": 2, "fdm": "js" },
                     "B": { "commit": "<sha>", "copy": 1, "extra": "&fdm=wasm", "fdm": "wasm" } } ] }
```

`fdm-desk` is the same with `"tag": "fdm-desk", "profile": "desktop-high"`.

## Reading the result

- The verdicts are as in ab-stats.mjs: resolved, bounded null, or inconclusive.
- The `fdm` arm is judged against the `aa-js` floor of the same session.
- The report states the bound in ms per drawn frame and puts the Node figure next to it (a few µs per frame). A
  bounded null therefore reads as "the WASM core costs the game less than X ms per frame", not as "no gain".
- If the `fdm` arm resolves, follow up with a profile (CDP trace of one fly window per side) before any conclusion.

## Order and the window

1. Make the harness additions, have Fable review them, commit, run `--dry`, then do a smoke run with 1 block on
   `desktop-high` (discarded).
2. Ask the coordinator for a quiet window of about 2.5 h. Then run `fdm-phone`, then `fdm-desk`.
3. Write `ab-report.mjs` output and the verdicts into this file.
4. The optional `aa-wasm` and `a320neo` plans come only if the first session is inconclusive.
