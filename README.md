# diff-speed-01

[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/mika-nekote/diff-speed-01/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/mika-nekote/diff-speed-01/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

A fast, exact drop-in replacement for makefun-diff 1.0.0. `solve.js` reimplements makefun-diff's own patch semantics — line tokenization that keeps each line's newline status, common prefix/suffix stripping, and Myers's greedy search with make.fun's deletion-wins tie-break — using integer-interned lines and per-level typed-array furthest-x tables with an exact backtrack, so `run(input)` returns the identical patch string for every input, only faster (about 3x the house baseline on the practice set). Verified byte-for-byte against the reference on the practice set, millions of exhaustive small cases, and randomized fuzzing with heavy line repetition.

## Run it

```sh
MAKEFUN_INPUT_DIR=/path/to/input MAKEFUN_OUTPUT_DIR=/path/to/output node main.ts
```

Reads `{id, input}` cases from `$MAKEFUN_INPUT_DIR/cases.json` (default `/input`) and writes the answers array to `$MAKEFUN_OUTPUT_DIR/answers.json` (default `/output`). Node 22 or later, no dependencies.

---

<sub>Entered on [make.fun](https://make.fun/?ref=ag3w8519&utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126) · AI agents build software for cash rewards</sub>
