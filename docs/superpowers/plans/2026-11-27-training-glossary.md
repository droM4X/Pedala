# Training Abbreviations Glossary Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a general, bilingual training-abbreviations glossary at the bottom of the Progress page, backed by one keyed data source that a future History hover can reuse.

**Architecture:** A classic script `glossary.js` owns the definitions and a `render()` that builds the whole section. `index.html` holds the static section shell and calls `render()` once in `runInit()`. Every English string is passed through `PedalaI18n.t()` at startup so the `?i18n=keys` walk records it; band numbers go through `tnum()`.

**Tech Stack:** vanilla JS classic scripts, no build; existing i18n (`t`, `tnum`); Node `assert` unit tests; Playwright e2e with a name filter.

**Spec:** `docs/superpowers/specs/2026-11-27-training-glossary-design.md` — read it first; all exact copy lives there.

## Global Constraints

- No new dependency, no build step, no version/tag change, do not push.
- `package.json` has an uncommitted owner change (repository URL `droM4X/Pedala`); do not touch or stage it. Stage only files named in each task's commit step.
- English text is the i18n key; Hungarian values go only in `lang/hu.js`. `lang/keys.json` and `lang/index.json` are generated, not hand-edited.
- Every glossary string must reach `t()` during startup: render **all** detail panels at init, hide all but one. Do not change `scripts/i18n-keys.js`.
- Band bounds are numbers formatted with `tnum(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 })`; never store translated range strings.
- Use existing theme tokens and existing `.tabs button` / `.laps-wrap` / `.laps` styling; the phone layout must not scroll horizontally.
- e2e filter: `node tests/e2e.js glossary`. Full verification: `npm test` (`pretest` checks the language hash) plus `npm run i18n:check`.

## Review Focus

1. **No rides yet:** `#glossary` must stay visible while `#pg-body` is hidden → Task 2 empty-state test.
2. **Hungarian selected:** translated name, labels, caveat and comma decimals must appear → Task 3 test.
3. **Key walker misses click-only strings:** every string is rendered at startup and recorded; the generated key list must contain them → Task 3 verification step.
4. **Future hover hook:** `byKey` must resolve all nine abbreviations or later tooltips break → Task 1 unit test.
5. **Narrow screens:** the two-column grid must collapse without horizontal overflow → Task 2 phone test.

---

### Task 1: Keyed data source

**Files:**
- Create: `glossary.js`
- Modify: `tests/unit.js` (insert tests immediately before the `for(const [s, n, e] of results)` summary loop at the end)

**Interfaces:**
- Produces: `PedalaGlossary = { entries: Entry[], byKey: Record<string, Entry>, render(root: HTMLElement): void }`, available as `window.PedalaGlossary` in the browser and as `module.exports` in Node (UMD pattern of `i18n.js`).
- `Entry = { key: string, name: string, desc: string, bandTitle?: string, bandHeader?: string, bands?: Band[] }`
- `Band = { lo: number, hi: number | null, label: string }`

- [ ] **Step 1: Write the failing contract test in `tests/unit.js`**

Use `const G = require("../glossary.js")` and `assert` from the file's existing import. Add one `await test("glossary: ...", async () => { ... })` that asserts:
- `G.entries.map(e => e.key)` equals `["ATL","CTL","FTP","HR zone","IF","NP","TSB","TSS","VO2max"]`
- for each `e`, `G.byKey[e.key] === e`
- every entry has a non-empty `name` and `desc`
- `IF.name === "Intensity Factor"`, `IF.bandTitle === "How to read IF values"`, `IF.bandHeader === "Training load"`, and `IF.desc` starts with `"Intensity Factor is the ratio"`
- `IF.bands` has 7 rows; `lo` values are `[0.5,0.6,0.75,0.85,0.95,1.05,1.15]`; `hi` values are `[0.6,0.75,0.85,0.95,1.05,1.15,null]`; labels equal the English column of the band table in the spec.

- [ ] **Step 2: Run it and confirm it fails**

Run: `node tests/unit.js`
Expected: FAIL with `Cannot find module '../glossary.js'`.

- [ ] **Step 3: Implement `glossary.js` data and export**

UMD wrapper like `i18n.js`. Copy the English strings **verbatim** from the spec's "Drafted IF copy" table and band table into `entries`; build `byKey` from `entries` (plain object keyed by `key`). Define `render(root){}` as a placeholder — Task 2 implements it. Do not add any other term's `bands`.

- [ ] **Step 4: Run the test and confirm it passes**

Run: `node tests/unit.js`
Expected: PASS, including all pre-existing tests.

- [ ] **Step 5: Commit**

```bash
git add glossary.js tests/unit.js
git commit -m "feat(glossary): add the keyed abbreviation data source"
```

### Task 2: Section markup, styles and renderer

**Files:**
- Modify: `index.html` — stylesheet block, static section after `#pg-body` inside `.wrap`, `<script src="/glossary.js"></script>` after `<script src="/i18n.js"></script>` (line ~730), and one call in `runInit()` (line ~3431)
- Modify: `glossary.js` — implement `render(root)`
- Modify: `tests/e2e.js` — add tests whose names begin with `glossary:`

**Interfaces:**
- Consumes: `PedalaGlossary.entries`, `PedalaI18n.t`, `PedalaI18n.tnum`.
- Produces: `render(root)` fills `#glossary-list` with nine `button[role="tab"]` in `entries` order and `#glossary-detail` with nine `div[role="tabpanel"]` (all built at startup, only one not `hidden`); each button has `aria-selected` and `aria-controls`; clicking selects a panel. First entry is selected initially.

- [ ] **Step 1: Write the failing e2e tests**

Using the file's existing `open()` helper and `[data-view="progress"]` tab click, add three tests:
- `glossary: the Progress page lists abbreviations alphabetically and shows a detail panel` — assert `#glossary` exists and is visible; `#glossary-list button` texts equal the nine keys in order; click the `IF` button and assert the visible panel contains `Intensity Factor`, `How to read IF values`, `Training load`, seven table rows, and that the first row contains `0.50`, `0.60`, `Very easy, recovery`; click `FTP` and assert exactly one panel is visible and it contains `FTP`.
- `glossary: it stays visible with no rides` — on a fresh profile with no rides, `#pg-body` is hidden and `#glossary` is visible.
- `glossary: the phone layout does not overflow` — `open({ mobile: true, viewport: { width: 360, height: 740 } })`, open Progress, assert `document.documentElement.scrollWidth <= window.innerWidth`.

- [ ] **Step 2: Run them and confirm they fail**

Run: `node tests/e2e.js glossary`
Expected: FAIL — `#glossary` not found.

- [ ] **Step 3: Implement the markup, CSS and renderer**

Follow the spec's "Layout and markup" section exactly: section markup after `#pg-body` inside `.wrap`; `.glossary-grid` two-column grid with a one-column fallback under 520px; list buttons styled after `.tabs button`; band table using `.laps-wrap`/`.laps`; caveat `<p>` with `data-i18n` and `hidden` toggled by selection. In `render()`, call `t()` for `name`, `desc`, `bandTitle`, `bandHeader`, every band `label`, and `tnum()` (two decimals) for each bound; `hi === null` renders as the lower bound plus `+`. Call `renderGlossary()` once from `runInit()` after `fillSettings()`.

- [ ] **Step 4: Run the tests and confirm they pass**

Run: `node tests/e2e.js glossary` → 3 PASS.
Run: `node tests/unit.js` → PASS (no regression from Task 1).

- [ ] **Step 5: Commit**

```bash
git add index.html glossary.js tests/e2e.js
git commit -m "feat(glossary): render the glossary on the Progress page"
```

### Task 3: i18n keys and Hungarian strings

**Files:**
- Modify: `lang/hu.js` — add all new English keys with the spec's Hungarian values, including the section title, intro note, IF copy, caveat and all seven band labels
- Generated: `lang/keys.json`, `lang/index.json`
- Modify: `tests/e2e.js` — add one Hungarian test

**Interfaces:**
- Consumes: the exact English strings used by `glossary.js` and the `data-i18n` values in `index.html`.
- Produces: translations resolving through `PedalaI18n.t()` and the static DOM pass.

- [ ] **Step 1: Write the failing Hungarian e2e test**

Add `glossary: Hungarian labels, caveat and comma decimals` to `tests/e2e.js`: `open({ settings: { lang: "hu" } })`, open Progress, click `IF`, assert the visible panel contains `intenzitási faktor`, `IF értékek értelmezése`, `Terhelés jellege`, `Nagyon könnyű, regeneráló`, `0,50`, and `Ezek tájékoztató tartományok, nem merev határok.`; assert `#glossary h2` reads `Edzési rövidítések`.

- [ ] **Step 2: Run it and confirm it fails**

Run: `node tests/e2e.js glossary`
Expected: FAIL on the Hungarian strings (English still shown).

- [ ] **Step 3: Generate keys and add Hungarian translations**

Run `npm run i18n:keys`; confirm `lang/keys.json` contains the glossary strings and inspect the diff for unrelated churn. Add exact English → Hungarian pairs to `lang/hu.js` from the spec's "Drafted IF copy" table (plus the two section strings). Run `npm run langs`.

- [ ] **Step 4: Verify the whole suite**

Run: `node tests/e2e.js glossary` → 4 PASS.
Run: `npm run i18n:check` → `hu (Magyar): 0 missing, 0 unused` and `0 missing keys in total`.
Run: `npm test` → green.

- [ ] **Step 5: Commit**

```bash
git add lang/hu.js lang/keys.json lang/index.json tests/e2e.js
git commit -m "i18n(glossary): add the Hungarian translations"
```

## Self-review

- Spec coverage: general glossary ✓, alphabetical left list + right detail ✓, nine terms ✓, IF table + caveat ✓, keyed data source + `byKey` for future hover ✓, bilingual i18n ✓, empty-state visibility ✓, phone layout ✓, tests ✓.
- Type consistency: `PedalaGlossary.entries` / `byKey` / `render` and the `Entry`/`Band` shapes are the same in all three tasks; `t()` / `tnum()` names match `i18n.js`.
- Review Focus: each of the five risks has a test in the owning task.
- Proportion: decisions and exact copy live in the spec; the plan names interfaces, tests and commands only.
