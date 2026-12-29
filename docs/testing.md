# Testing convention and coverage targets (client)

This file is the rule for tests in this repository. The API repository
(`../CreativeCookies.VideoHosting/docs/testing.md`) has the same core text, adapted to its stack.

## The convention

**Every function has at least one positive, one negative and two edge-case tests.**

| class | definition |
|---|---|
| **Positive** | Valid input and state; asserts the successful result or effect. |
| **Negative** | Invalid input, missing permission or forbidden state; asserts the rejection. |
| **Edge** | A boundary of the valid range or an unusual but legal input (empty, null where allowed, zero, one, maximum length, exact time boundary, duplicates, Unicode, ordering ties, concurrency). |

Counting rules:
- Invalid input replaced by a default: **Edge** when the test asserts the default, **Negative** when it asserts a rejection.
- Each data row of a parameterized test counts on its own (each row of `test.each` / `it.each`).
- A test counts toward the function its act step calls directly. A render test counts toward the top-level
  component it renders, not toward the children that component renders.

For a component, "rejection" is what the user sees when the input or state is not allowed: an error message, a
disabled control, a redirect, nothing rendered. Assert that, not the internal state.

## What counts as a function

The unit of audit, as the 2026-12-22 status audit used it: every exported function, hook and component under `src/`
(modules `src/account`, `src/branding`, `src/components` and the files at the root of `src`), found by parsing the
exports. A default-export object of getters counts as one unit.

Not units: test files, files outside `src/`, non-exported helpers (they are tested through the export that calls
them).

Excluded categories (counted, never listed as functions):

| category | example |
|---|---|
| constant | an exported string, number, array or object literal without behaviour |
| test helper | code that exists only to support tests (`src/setupTests.js`) |

An excluded item that gains logic falls under the convention.

## Targets

| target | value | how it is measured |
|---|---|---|
| **T1** line coverage | **at least 95 %** | Jest line coverage of `src/**` (every source file, tested or not) from `npm run test:coverage`, the same command the PR checks run. |
| **T2** convention | **at least 95 % of audited functions** | Audited functions that meet the convention divided by all audited functions, both repositories together, from a re-run of the function-by-function audit (status report, section 2.4). Baseline 2026-12-22: 109 of 1,410 (7.7 %). |

## Coverage exclusions

Excluded from coverage: database migrations and snapshots, and generated code. This repository has neither under
`src/` today, so nothing in `src/` is excluded beyond the test files themselves (CRA's default: `*.test.js`,
`__tests__/`, `*.d.ts`). `src/account/` is a carried copy of another repository's code, not generated; it counts.
Code outside `src/` (`islands/`, `scripts/`, `docker/`, `e2e/`) is not part of the Jest run and is not measured.

If generated code is ever added under `src/`, exclude it with `coveragePathIgnorePatterns` in `package.json` and
list it here.

## The gate

- `test-coverage-thresholds.json` holds `line.minimum` (the baseline, rounded down to a whole percent) and
  `line.target` (95).
- `npm run test:coverage` passes `line.minimum` to Jest's own `--coverageThreshold`; Jest fails the run when line
  coverage is below it. The PR checks (`.github/workflows/pr-build.yml`, also run on every push to `dev`) run that
  command.
- **The threshold is raised after each backfill batch, to the new measured value rounded down, and is never
  lowered.**
- Baseline 2026-12-23: 71.37 % lines (4,312 / 6,041), 67.52 % branches. Minimum since 2026-12-27: 72 (measured 72.98 %).

| folder | lines covered | lines total | line % | branch % |
|---|---|---|---|---|
| src/account | 899 | 913 | 98.5 | 88.0 |
| src/branding | 172 | 172 | 100.0 | 91.6 |
| src/components | 3,194 | 4,863 | 65.7 | 63.3 |
| src (root files) | 47 | 93 | 50.5 | 84.8 |
| **total** | **4,312** | **6,041** | **71.4** | **67.5** |

## Commands

```
CI=true npm run test:coverage          # whole suite with coverage and the gate; summary in coverage/coverage-summary.json
scripts/test-quiet.sh                  # whole suite without coverage
```

## Rules for writing tests

a. Every test asserts an observable result or effect. No test without an assertion.
b. Do not assert only that a mock was called, unless that call is the behaviour under test.
c. Never encode a suspected bug. If the code's behaviour looks wrong, write the test for the correct behaviour, mark
   it skipped with a one-line reason (`test.skip('… — suspected bug: …')`), and list it in the run report. Do not
   change production code to make it pass.
d. New or changed functions ship with tests that meet the convention in the same change.
