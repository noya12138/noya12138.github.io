# Precision-preserving parallel architecture

This build prioritizes numerical and visual fidelity over frame rate. No 1 m
control volume, physical step, state field, species, tissue, leaf, branch, grass
blade, shadow resolution or physical mechanism is removed. No runtime use of
Float32 for the authoritative physical ledger is introduced.

## Architecture

- The simulation coordinator holds one authoritative Float64 ledger. Independent
  forcing, soil/groundwater and cloud-physics proposals are partitioned into
  contiguous blocks and processed by independent module Workers. No worker may
  advance an independent copy of the world or mutate the ledger.
- The coordinator applies results using canonical cell/face order and the same
  donor limiter and batch checks. A proposal-only worker transport failure can
  be retried by the coordinator without partially applying a reaction.
- Transferable owned arrays work on ordinary GitHub Pages without cross-origin
  isolation. The authoritative buffers are never detached. Existing rendering
  snapshots retain their original Float32 presentation arrays; those values never
  feed back into physics. The snapshot's top-level arrays are transferred rather
  than cloned. Immutable snapshots can safely be retained for exact comparison.
- GPU rendering batches identical building components, preserves all wildlife
  instances and vegetation geometry, and culls objects only when conservative
  bounds exclude them from the relevant main, shadow, or reflection pass.
  Unchanged buffers/shadows are reused only when their complete inputs match.
  Dynamic water, grass, buildings, foliage and optics still respond to each
  verified physical step. Local turf geometry dependencies use the actual
  reconstructed terrain corner values.
- The station UI updates existing rows rather than recreating them and skips
  hidden records until the station is opened. Water diagnostics from the exact
  snapshot are reused. The compensated sum and independent gravity audit retain
  their previous arithmetic order and outputs while avoiding iterator and
  per-cell object allocation.

## Measured visual baseline and candidate

Identical initial physical scene, 1200×820 hardware-accelerated Edge D3D11,
same camera and population, 6 s measurement per view:

| View | Baseline FPS | Optimized FPS | Draws before/after | Submitted triangles before/after |
| --- | ---: | ---: | ---: | ---: |
| Overview | 22.33 | 35.05 | 5679 / 2702 | 245599842 / 149567830 |
| Tree | 100.09 | 100.06 | 170 / 129 | 22042782 / 4968256 |

The reduced submitted triangle counts are conservative visibility rejection
and reuse, not reduced mesh inventories. Both screenshots differ by at most
one 8-bit channel level, at one overview pixel and two near-tree pixels.
Initial counts stayed 524 live trees, 1,108,695 broad leaves, 16,738,380 needles,
205,888 root/branch segments and 4,377,284 grass blades. Paused-scene results
are separate from ongoing physical advancement; they are not a guaranteed
real-time simulation rate.

## Acceptance

The prior revision (5f17e96) is the immutable baseline for state comparison.
Same initial seed, forcing, physical time, and arithmetic: compare full
checkpoint bytes, typed render fields, detailed diagnostics, and audits
rather than accepting merely similar aggregate statistics.


## CPU and snapshot measurements

On the same Xeon Silver 4210R desktop (40 logical processors; Node v26.14.0), the full 10 s default-weather interval measured 18.058 s before revision and 15.519 s after (-14.1% wall time). Exact snapshot construction measured 2.839 s before and 1.099 s after (-61.3%). Combined measured advance and snapshot time decreased from 20.897 to 16.618 s (-20.5%). The 16-worker warm proposal microbenchmark for the four initially extracted kernels (three warm repetitions) measured 523.4 / 218.3 / 181.8 / 144.9 ms at 0 / 4 / 8 / 16 workers. A whole-world speedup is necessarily smaller, because canonical donor limiting, ledger commits, biological and mechanical coupling remain sequential. For strong storm, all 7 proposal stages dispatch with 16 workers; the tested 10 s follow-on accepted 15.019 kg precipitation and passed conservation.

Before incrementing the version cache key and save namespace, the complete default-weather checkpoint SHA-256 exactly matched the frozen 0.0.2.1 baseline: `dbc0566245e091ae009688a17d2c165ee6aea82e68629e950afaddf96e607a6e`. The concatenated named typed render fields also exactly matched: `8bb1134af02720f1fba2c76b81e9ac96fe30508c9de0ddfc86a9e528d4641d75`. Comparison uses exact bytes, not a relaxed tolerance. Version metadata intentionally changes after the version increment.

## Final integrated verification, 0.0.3.0

- All 153 tests passed (46.9 s wall time) with 2 concurrent test files.
- Hardware browser: 16 actual workers, no fallback, 7 proposal stages per interval, 5 dispatched during ordinary weather, 7 during storm. The first 6 s while the solver was active rendered 32.58 FPS (95th percentile frame interval 40.10 ms) in overview. This measures display throughput while the initial verified state is rendered, not a claim of fully real-time physical advancement.
- Default-weather intervals at 10, 20, 30, 40, 50 and 60 physical seconds all passed. The subsequent 70 s storm physical state also passed. The first combined test's cloud assertion sampled the preceding displayed frame at 60 s instead of the verified 70 s state; the independent visual check waited for presentation time to equal the verified time, then passed with 407 cloud tiles, 3,256 puffs and 108 rain streaks, in the near-tree and overview cameras. No runtime exceptions.
- UI panel reopened with the current verified physical time and worker diagnostics. Ordinary snapshots transfer 13,353,558 bytes of presentation arrays using ownership transfer, and browser snapshot construction was about 0.91–1.26 s. Main-thread scene update still costs approximately 195–347 ms at interval boundaries; this is a remaining performance target, not grounds to delete details.
- Browser test hardware and source were the same as the paused benchmarks. Whole simulation is still slower than physical real time, which can cause motion playback lag. It does not skip unverified physics.
