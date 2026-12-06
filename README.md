# Rubik's Cube Solver

[![make.fun bounty](https://img.shields.io/badge/make.fun-bounty-blue)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)

A Rubik's Cube solver written for the [make.fun bounty rubiks-cube-solver-01-run-20261206](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206). It solves all 10 cubes in a run in about 12 seconds, scoring **636,902 / 1,000,000** on the practice set (average 20.6 moves, all 10 solved).

## How it works

Kociemba's two-phase algorithm, implemented from scratch:

- **Geometry first.** The 54 facelet move permutations are derived from 3D coordinates (no lookup tables copied from anywhere). Cubie move tables (corners + edges, permutation and orientation) are built by simulating those facelet moves on a solved cube.
- **Phase 1** drives the cube into the subgroup `<U, D, R2, L2, F2, B2>` (twist, flip and E-slice coordinates all zero), using IDA* over all 18 moves with BFS pruning tables — including combined twist×slice and flip×slice tables.
- **Phase 2** finishes the cube with moves from that subgroup only, again IDA* with corner-perm, edge-perm and E-slice-perm pruning tables plus combined corner/edge×slice tables.
- **Search strategy.** Many phase-1 candidates are collected with per-node randomized DFS (fixed seeds, so results are deterministic), ranked by the phase-2 heuristic of their resulting position, and only the most promising few get a full phase-2 search. The shortest total (after merging consecutive same-face moves) wins.
- **Deterministic.** All budgets are fixed node counts — no clock, no randomness at run time. Two runs produce byte-identical output.

## How to run

```sh
mkdir -p out
MAKEFUN_INPUT_DIR=<input-dir> MAKEFUN_OUTPUT_DIR=out node main.ts
```

- Input: `<input-dir>/<id>/cube.txt` — a 54-letter facelet string in U, R, F, D, L, B order.
- Output: `out/<id>/solution.txt` — space-separated moves (`U`, `U2`, `U'`, ...), half-turn metric.
- Requires Node.js 22+ (`main.ts` is plain JavaScript, no TypeScript-only syntax).
- One run answers all 10 cubes in about 12 seconds on a single CPU, well inside the 60-second budget.

## License

MIT — see [LICENSE](LICENSE).
