# Training abbreviations glossary at the bottom of the Progress page

**Date:** 2026-11-27
**Status:** approved by the owner; copy revised by the owner on 2026-11-27 (this document is the source of truth)
**Owner decisions:** approach A — one keyed data module reused by the glossary and a future
History hover; a general-purpose glossary, independent of the athlete's own data. The
owner supplied the full Hungarian copy and all value tables below; they supersede the
earlier IF-only draft and the earlier "no ranges for other terms" call.

## Intent and why

A short, general reference on training abbreviations at the bottom of the Progress
(Fejlődés) page, independent of the athlete's rides. Later the same definitions must drive
hover tooltips on abbreviations in the History (Előzmények) list — hence one keyed data
source rather than markup-bound text.

## Goals

- "Training abbreviations" section below the existing FTP section on Progress.
- Alphabetical list left; the selected entry shows its full name, a few sentences and its
  own value table.
- One data source keyed by abbreviation, exported for the future hover.
- English source strings are i18n keys; Hungarian values live in `lang/hu.js`.
- No new dependency, no build step.

## Non-goals

- No hover tooltips yet — only `byKey` as their hook.
- No ride-specific or personalised values.
- No changes to History, the coach or `/api/*`.

## Constraints

- Zero-build classic scripts; a root-level `glossary.js` is served by Vercel and by
  `tests/support/server.js`.
- `npm run i18n:keys` generates `lang/keys.json` from the `?i18n=keys` walk (which has a
  Progress step) plus literal `data-i18n`/`t()` strings in `index.html`. Every glossary
  string must reach `t()` at startup: render all nine panels at init and hide eight.
- Changing the language reloads the page, so one render at startup is enough.
- `#pg-body` is hidden with no rides; the glossary sits after it, inside `.wrap`.
- Phone layout must not scroll horizontally (existing e2e assertion).

## Approaches considered

- **A — keyed data module + renderer (chosen).** One exported data source, reused later by
  hover. Owner picked this.
- **B — static HTML.** Would duplicate every definition when hover arrives. Rejected.
- **C — `<details>` accordion.** Wrong layout and same duplication. Dropped.

## Data contract (`glossary.js`)

UMD like `i18n.js`: `window.PedalaGlossary` and `module.exports` expose
`{ entries, byKey, render(root) }`.

```js
Entry = {
  key: string,        // list label and future hover key
  name: string,       // English full name, i18n key
  desc: string,       // English description, i18n key
  bandTitle: string,  // "Value table", i18n key
  valueHeader: string,// "Value", i18n key (first table column)
  bandHeader: string, // "Interpretation", i18n key (second table column)
  bands: [{ value: string, label: string }]  // both English i18n keys
}
```

- **Revision:** band values are now strings, not numeric `lo`/`hi`. The owner's tables
  include `1.5–2.0 W/kg`, `Z1`, `Above +10` and `Relative to FTP`, which numbers passed to
  `tnum()` cannot express. `value` and `label` are passed through `t()` at render time and
  translated in `lang/hu.js`. `PedalaI18n.tnum` is no longer used by this module.
- `byKey` is the future hover lookup: `PedalaGlossary.byKey["FTP"]`.
- `render()` builds all nine panels at startup, wires clicks that toggle `hidden` and
  `aria-selected`, and shows the shared intro only for entries with bands (all nine).

## Terms, full names and descriptions

English text in this table is **my translation** of the owner's Hungarian and becomes the
i18n key; Hungarian is the owner's verbatim text and goes into `lang/hu.js`.

| key | English full name (i18n key) | Hungarian full name | English description (i18n key, drafted by lead) | Hungarian description (owner, verbatim) |
|---|---|---|---|---|
| ATL | Acute Training Load | Acute Training Load | Short-term training load: usually the weighted average TSS of the last 7 days. It indicates recent fatigue. | Rövid távú edzésterhelés, általában az elmúlt 7 nap súlyozott átlagos TSS-e. A közelmúltbeli fáradtságot jelzi. |
| CTL | Chronic Training Load | Chronic Training Load | Long-term training load: usually the weighted average TSS of the last 42 days. One measure of fitness, or of the training capacity you have built up. | Hosszú távú edzésterhelés, általában az elmúlt 42 nap súlyozott átlagos TSS-e. Az edzettségi állapot, illetve a felépített terhelési kapacitás egyik mutatója. |
| FTP | Functional Threshold Power | Functional Threshold Power | The estimated maximum power (W) you can sustain for about an hour. It is the basis for the training zones and power-based training-load calculations. | Az a becsült maximális teljesítmény (W), amit körülbelül egy órán keresztül fenn tudsz tartani. Az edzészónák és a teljesítményalapú terhelés számításának alapja. |
| HR Zone | Heart Rate Zone | Heart Rate Zone | Heart rate zones define workout intensity relative to your maximum heart rate or lactate-threshold heart rate. They help you tell whether you are working in a recovery, endurance or intense range. | Pulzuszónák, amelyek a maximális pulzushoz vagy a laktátküszöb-pulzushoz viszonyítva határozzák meg az edzés intenzitását. Segítségükkel követhető, hogy regeneráló, állóképességi vagy intenzív tartományban dolgozol. |
| IF | Intensity Factor | Intensity Factor | The intensity of a workout relative to FTP. It is calculated as NP / FTP. For example, 0.75 means the NP was 75% of FTP. | Az edzés intenzitása az FTP-hez viszonyítva. Kiszámítása: NP / FTP. Például 0,75 azt jelenti, hogy az NP az FTP 75%-a. |
| NP | Normalized Power | Normalized Power | Normalized power takes the power fluctuations during a ride into account. It reflects the physiological load of a workout better than plain average power. | Normalizált teljesítmény, amely figyelembe veszi a tekerés közbeni teljesítményingadozásokat. Jobban tükrözi az edzés élettani terhelését, mint a sima átlagteljesítmény. |
| TSB | Training Stress Balance | Training Stress Balance | The difference between CTL and ATL (CTL − ATL). It estimates how fresh or tired you are right now. A positive value usually means you are fresher, a negative value means accumulated fatigue. | A CTL és ATL különbsége (CTL − ATL). A pillanatnyi frissesség vagy fáradtság becslésére szolgál. Pozitív érték általában frissebb állapotot, negatív érték felhalmozott fáradtságot jelez. |
| TSS | Training Stress Score | Training Stress Score | The overall training-load score of a workout, taking intensity and duration into account. 100 TSS is roughly one hour of riding at FTP intensity. | Az edzés összesített terhelési pontszáma, amely az intenzitást és az időtartamot veszi figyelembe. 100 TSS nagyjából egy óra FTP-intenzitású tekerésnek felel meg. |
| VO2Max | Maximal Oxygen Uptake | Maximal Oxygen Uptake | Maximum oxygen uptake: the largest amount of oxygen your body can use per minute per kilogram of body weight. It is measured in ml/kg/min and is an important marker of aerobic capacity. | Maximális oxigénfelvétel, vagyis a szervezet által percenként és testsúlykilogrammonként felhasználható maximális oxigén mennyisége. Mértékegysége ml/kg/min, az aerob állóképesség egyik fontos mutatója. |

The list key casing is the owner's: `HR Zone`, `VO2Max`.

## Shared table text

| Field | English (i18n key) | Hungarian (owner, verbatim) |
|---|---|---|
| `bandTitle` | Value table | Értéktáblázat |
| `valueHeader` | Value | Érték |
| `bandHeader` | Interpretation | Értelmezés |
| shared intro (static `data-i18n` note) | The values below are indicative and aimed at hobby cyclists. A higher value does not automatically mean better for every metric. | Az alábbi értékek tájékoztató jellegűek, hobbi-kerékpárosok számára. Nem minden mutatónál jelent automatikusan jobbat a magasabb érték. |

## Value tables (all nine entries)

For each row: `value` (English i18n key / Hungarian translation) → `label` (English i18n key / Hungarian translation by the owner). Numbers keep the owner's decimal separator in each language.

**ATL** — 0–30 / Alacsony terhelés → Low load; 30–60 / Mérsékelt → Moderate; 60–100 / Magas → High; 100+ / Nagyon magas → Very high.

**CTL** — 0–30 / Alacsony edzettségi terhelés → Low fitness load; 30–60 / Közepes → Moderate; 60–100 / Magas → High; 100+ / Nagyon magas → Very high.

**FTP** — 1.5–2.0 W/kg / 1,5–2,0 W/kg / Alap hobbi szint → Basic hobby level; 2.0–2.5 W/kg / 2,0–2,5 W/kg / Rendszeresen tekerő → Regular rider; 2.5–3.0 W/kg / 2,5–3,0 W/kg / Jó amatőr → Good amateur; 3.0–3.5 W/kg / 3,0–3,5 W/kg / Edzett amatőr → Trained amateur.

**HR Zone** — Z1 / Regeneráció → Recovery; Z2 / Állóképesség → Endurance; Z3 / Tempó → Tempo; Z4 / Küszöb → Threshold; Z5 / VO2Max → VO2max.

**IF** — 0.50–0.60 / 0,50–0,60 / Nagyon könnyű → Very easy; 0.60–0.75 / 0,60–0,75 / Könnyű → Easy; 0.75–0.85 / 0,75–0,85 / Közepes → Moderate; 0.85–0.95 / 0,85–0,95 / Nehéz → Hard; 0.95–1.05 / 0,95–1,05 / Küszöb körüli → Around threshold; 1.05+ / 1,05+ / Nagyon intenzív → Very intense. **Six rows** — this replaces the earlier seven-row table.

**NP** — Relative to FTP / FTP-hez viszonyítva → Representative power for the workout's intensity / Az edzés intenzitásának reprezentatív teljesítménye. **One row.**

**TSB** — Above +10 / +10 felett → Fresh, rested / Friss, kipihent; 0 to +10 / 0 – +10 → Fresh / Friss; 0 to -10 / 0 – -10 → Slight fatigue / Enyhe fáradtság; -10 to -30 / -10 – -30 → Significant fatigue / Jelentős fáradtság; Below -30 / -30 alatt → High load / Nagy terhelés.

**TSS** — 0–50 / Könnyű edzés → Easy workout; 50–100 / Mérsékelt → Moderate; 100–150 / Jelentős → Significant; 150–200 / Nagy → High; 200+ / Nagyon nagy → Very high.

**VO2Max** — 30–40 / Átlagos → Average; 40–50 / Jó → Good; 50–60 / Nagyon jó → Very good; 60+ / Kiemelkedő → Outstanding.

## Layout and markup

The section shell in `index.html` (after `#pg-body`, inside `.wrap`) is unchanged except the static note text, which becomes the shared intro above. Each detail panel shows the full name, the description, the "Value table" heading and a two-column table whose headers are `valueHeader` and `bandHeader` (the earlier first-column header `entry.key` is dropped). Reuse `.laps-wrap`/`.laps`, `.tabs button` styling and theme tokens; `.glossary-grid` collapses to one column under 520px. First entry is selected initially.

## i18n workflow

1. Implement data + renderer; run `node tests/e2e.js glossary`.
2. Run `npm run i18n:keys` to regenerate `lang/keys.json`; confirm all new strings are present.
3. Add exact English → Hungarian pairs to `lang/hu.js`; run `npm run langs`.
4. Run `npm run i18n:check` → 0 missing, 0 unused, and full `npm test`.

## Files touched

`glossary.js`, `index.html`, `lang/hu.js`, generated `lang/keys.json`/`lang/index.json`, `tests/unit.js`, `tests/e2e.js`.

## Acceptance criteria

- All nine descriptions and value tables match the owner's Hungarian text verbatim, with the drafted English source strings.
- IF has six rows, NP one; no other entry loses rows.
- The future hover hook `PedalaGlossary.byKey` still resolves all nine keys.
- `i18n:check` clean, `npm test` green, no dependency/version change, nothing pushed.
