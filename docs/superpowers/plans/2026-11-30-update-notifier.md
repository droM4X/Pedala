# Update értesítő Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Visszafogott frissítési értesítés a Pedala fejlécében: a telepített verzió a saját `/latest.json`-ból jön (`"dev"` fallback), az upstream `latest.json`-mal való összehasonlítás pedig piros szegélyű chipet és egy mondatos dialógust jelenít meg.

**Architecture:** Egyetlen `latest.json` a repo gyökerében szolgál mind a telepített verzió (saját origin), mind az upstream (fix `raw.githubusercontent.com` URL) forrásaként; egy GitHub workflow írja release-kor a release eseményből. A kliens az `index.html`-ben két csendes fetchcel dolgozza fel, és az e2e tesztek Playwright route-tal helyettesítik a hálózatot.

**Tech Stack:** `index.html` (inline CSS/JS, nincs build lépés), GitHub Actions (`jq`, `git`), meglévő `PedalaI18n`, `tests/e2e.js` (Playwright), `tests/support/server.js` (statikus fájlok).

**Spec:** `docs/superpowers/specs/2026-11-30-update-notifier-design.md`

## Global Constraints

- Nincs `APP_VERSION` konstans az `index.html`-ben; a verzió kizárólag `/latest.json`-ból jön, `"dev"` fallbackgel.
- Fix upstream URL: `https://raw.githubusercontent.com/droM4X/Pedala/main/latest.json` (CORS: `Access-Control-Allow-Origin: *`). Repo: `https://github.com/droM4X/Pedala`.
- Nincs GitHub API-hívás, nincs `/releases/latest/download/...` használata (nincs CORS), nincs szerveroldali változás.
- Az értesítés kikapcsolható: `UPDATE_URL = ""`.
- A chip megegyezik a többi `.chip`-pel, kizárólag piros kerete van (`--z6` = `#e5484d`); nincs toast, banner, animáció. A chip mobilon is látszik.
- Egy mondat + link a releases oldalra; a bezárt verzió a `store` localStorage kulcsában (`updateDismissed`) marad.
- Minden hiba csendes: hálózat, CORS, rossz JSON, hiányzó/érvénytelen verzió → nincs chip, nincs page error. Ismeretlen saját verzió (`dev`) → szintén nincs chip.
- i18n: angol szöveg a kulcs; `lang/hu.js` fordítás; `lang/index.json` hash-ét `npm run langs` állítja elő; `pretest` ellenőrzi.

## Review Focus

- **Saját `/latest.json` hiányzik/csonkolt** → About `dev`, nincs chip: Task 2 tesztje a `/latest.json` abortolására.
- **Upstream CORS nélkül érkezik** (pl. release-assets host) → csendes kimaradás, nincs page error: Task 3 teszte `access-control-allow-origin` fejléc nélküli route-ra.
- **`v` prefix, whitespace, `9.9.9`-szerű, de nem numerikus verzió** → helyes összehasonlítás, ill. chip helyett csend: Task 3 `update: "not-a-version"` és Task 2 `9.9.9` tesztje.
- **Régi taget futtató deployment (saját 0.6.2, upstream 0.7.0)** → chip, helyes verziószám a mondatban, link, bezárás után reloadnál nincs chip: Task 3 tesztje.
- **Mobil fejléc** → chip látható, nem tűnik el, mint `#chip-remote`, és nem tör fel a sor: Task 3 mobil tesztje.

---

### Task 1: `latest.json` és a publikáló workflow

**Files:**
- Create: `latest.json`
- Create: `.github/workflows/latest-json.yml`

**Interfaces:**
- Consumes: semmi.
- Produces: `latest.json` a repo gyökerében `{ "version": "0.6.2", "notes": "", "date": "2026-11-29" }`; ugyanez a fájl elérhető `/latest.json`-ként a dev és teszt szerveren, és `https://raw.githubusercontent.com/droM4X/Pedala/main/latest.json`-ként az upstreamen, ha a workflow egy release-kor frissíti.

- [ ] **Step 1: Hozd létre a seed `latest.json`-t a jelenlegi verzióval**

```json
{
  "version": "0.6.2",
  "notes": "",
  "date": "2026-11-29"
}
```

- [ ] **Step 2: Ellenőrizd a seed fájlt**

Run: `jq -e '.version == "0.6.2" and (.notes | type == "string") and (.date | type == "string")' latest.json`
Expected: `true`

- [ ] **Step 3: Hozd létre a `.github/workflows/latest-json.yml` fájlt**

Pontos értékek: `on: release: types: [published]`; `permissions: contents: write`; `actions/checkout@v4` **with `ref: main`** (a release esemény alapértelmezése a tag would volna); egy `bash` lépés `env`-vel: `VERSION: ${{ github.event.release.tag_name }}`, `NOTES: ${{ github.event.release.body }}`, `DATE: ${{ github.event.release.published_at }}`; `jq -n --arg version "${VERSION#v}" --arg notes "$NOTES" --arg date "$DATE" '{version:$version, notes:$notes, date:$date}' > latest.json`; `git config user.name "github-actions[bot]"`, `git config user.email "41898282+github-actions[bot]@users.noreply.github.com"`, `git pull --rebase origin main`, `git add latest.json`, `git commit -m "chore: publish latest.json ${VERSION}"`, `git push origin main`. A commit üzenetbe ne kerüljön `[skip ci]` — a Vercel új deploya ártalmatlan.

- [ ] **Step 4: Ellenőrizd a workflow tartalmát**

Run: `grep -nE 'types: \[published\]|contents: write|ref: main|jq -n|git push origin main' .github/workflows/latest-json.yml`
Expected: mind az öt sor megvan. Ha `actionlint` telepítve van, futtasd: `actionlint .github/workflows/latest-json.yml` → nincs hiba.

- [ ] **Step 5: Commit**

```bash
git add latest.json .github/workflows/latest-json.yml
git commit -m "feat: publish latest.json on release"
```

---

### Task 2: Verzió a saját `/latest.json`-ból, `dev` fallback

**Files:**
- Modify: `index.html` (a `const APP_VERSION` sora, kb. 795.; a `$("#app-version").textContent = APP_VERSION;` sora, kb. 3091.)
- Test: `tests/e2e.js` (az `open()` helperben, kb. 18–38. sor)

**Interfaces:**
- Consumes: Task 1 `/latest.json` fájlja; a meglévő `$()` és `store`.
- Produces: `readVersion(url, ms = 5000) -> Promise<string|null>` (csak `^\d+(\.\d+)*$` formátumot enged, `v` prefixet levág); `cmpVer(a, b) -> number` (numerikus szegmensek, hiányzó = 0, `-1/0/1`); `initVersion() -> Promise<void>` (Task 3 bővíti az upstream résszel). `#app-version` szövege = telepített verzió vagy `"dev"`.

- [ ] **Step 1: Írd meg a bukó e2e teszteket és bővítsd az `open()` helpert**

Az `open()` opciói közé add hozzá: `update = "0.6.2"`; a `p.goto(...)` **előtt** regisztrálj route-ot:

```js
await p.route("https://raw.githubusercontent.com/droM4X/Pedala/main/latest.json", r => r.fulfill({
  contentType: "application/json",
  headers: { "access-control-allow-origin": "*" },
  body: JSON.stringify({ version: update, notes: "", date: "2026-11-30" })
}));
```

Új tesztek (nevekben `version from latest.json`, hogy a filter megtalálja őket):
- route: `p.route(`${B}/latest.json`, r => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: "9.9.9" }) }))` → `await p.reload()` → `#app-version` = `9.9.9`.
- route: `p.route(`${B}/latest.json`, r => r.abort())` → `await p.reload()` → `#app-version` = `dev`, `pageErrors` nem nőtt.

- [ ] **Step 2: Futtasd, hogy bukjon**

Run: `node tests/e2e.js "version from latest.json"`
Expected: FAIL (`#app-version` még `0.6.2`, a `dev` teszt is FAIL).

- [ ] **Step 3: Konstansok és segédfüggvények az `index.html`-ben**

A `const APP_VERSION = "0.6.2";` sort cseréld le:

```js
const UPDATE_URL = "https://raw.githubusercontent.com/droM4X/Pedala/main/latest.json"; // "" disables the notice (forks)
const UPDATE_REPO = "https://github.com/droM4X/Pedala/releases";
const LOCAL_VERSION_URL = "/latest.json";
```

Add hozzá `readVersion(url, ms = 5000)` és `cmpVer(a, b)` implementációt: `AbortController` + `setTimeout`, `fetch(url, { cache: "no-store", signal })`, `r.ok`, `await r.json()`, `String(info.version).trim().replace(/^v/, "")`, `^\d+(\.\d+)*$` ellenőrzés, minden hiba `null`; `cmpVer` a szegmenseket `Number`-re váltja és `-1/0/1`-et ad.

- [ ] **Step 4: Kösd be az About megjelenítést**

A régi `$("#app-version").textContent = APP_VERSION;` sor helyett: `$("#app-version").textContent = "dev"; initVersion();`, ahol `initVersion()` `readVersion(LOCAL_VERSION_URL)`-ből sikeresen beolvassa és beírja a verziót, hiba esetén `dev` marad.

- [ ] **Step 5: Futtasd újra**

Run: `node tests/e2e.js "version from latest.json"`
Expected: PASS (mindkét teszt).

- [ ] **Step 6: Teljes e2e regresszió**

Run: `node tests/e2e.js`
Expected: PASS, `pageErrors` üres.

- [ ] **Step 7: Commit**

```bash
git add index.html tests/e2e.js
git commit -m "feat: read app version from latest.json with dev fallback"
```

---

### Task 3: Frissítési chip, dialógus, összehasonlítás és elutasítás

**Files:**
- Modify: `index.html` (CSS kb. 45–49.; header kb. 421.; dialógusok kb. 746.; JS a Task 2 konstansai és `initVersion()` körül)
- Test: `tests/e2e.js`

**Interfaces:**
- Consumes: `readVersion`, `cmpVer`, `initVersion`, `UPDATE_URL`, `UPDATE_REPO` (Task 2); `setChip(id, cls, text)`, `store` (meglévő).
- Produces: `#chip-update` (hidden alapból), `#dlg-update`, `updateDismissed` localStorage kulcs, `updateVersion` modulváltozó; `initVersion()` most már az upstream összehasonlítást is végzi.

- [ ] **Step 1: Írd meg a bukó e2e teszteket (nevekben `update notice`)**

Az `open()` helper `update` opciója adja az upstream verziót (Task 2). Tesztek:
- `open({ update: "0.7.0" })` → `#chip-update` látható; `getComputedStyle(...).borderTopColor` = `rgb(229, 72, 77)`; kattintás → `#dlg-update.open === true`; `#update-msg` tartalmazza a `0.7.0`-t és az `Updating is recommended` szöveget; `#update-link` `href` a `/releases` végén; a dialógus bezárása → chip rejtett; `p.reload()` után is rejtett (`updateDismissed` miatt).
- `open({ update: "0.6.2" })` (egyenlő) → chip rejtett.
- `open({ update: "not-a-version" })` → chip rejtett, `pageErrors` nem nőtt.
- CORS: `open({ update: "0.7.0" })` után új route ugyanarra az URL-re `r.fulfill({ contentType: "application/json", headers: {}, body: JSON.stringify({ version: "0.7.0" }) })`, majd `p.reload()` → chip rejtett, `pageErrors` nem nőtt.
- Mobil: `open({ mobile: true, update: "0.7.0" })` → `#chip-update` látható; `document.documentElement.scrollWidth <= innerWidth`; `pageErrors` nem nőtt.

- [ ] **Step 2: Futtasd, hogy bukjon**

Run: `node tests/e2e.js "update notice"`
Expected: FAIL (`#chip-update` még nem létezik).

- [ ] **Step 3: CSS, chip és dialógus az `index.html`-ben**

- CSS a `.chip` szabályok után: `.chip.update{border-color:var(--z6)}` — semmilyen más dekoráció.
- Header a `#chip-remote` után: `<button class="chip" id="chip-update" hidden><span class="dot"></span><span data-i18n="Update">Update</span></button>` (a mobilos `#chip-remote{display:none}` szabály rá **ne** vonatkozzon).
- Dialógus a `#dlg-remote` mellé, azzal azonos stílusban: `<dialog id="dlg-update">` benne `<button class="x" type="button" data-close aria-label="Close">✕</button>`, `<h2 data-i18n="New version available">New version available</h2>`, `<p id="update-msg"></p>`, `<p class="remote-link"><a id="update-link" href="https://github.com/droM4X/Pedala/releases" target="_blank" rel="noopener">https://github.com/droM4X/Pedala/releases</a></p>`, `<div class="dlg-acts"><button class="btn" data-close data-i18n="Close">Close</button></div>`.

- [ ] **Step 4: Implementáld a JS viselkedést**

Bővítsd `initVersion()`-t: `Promise.all([readVersion(LOCAL_VERSION_URL), UPDATE_URL ? readVersion(UPDATE_URL) : null])`. A lokális verzió az Aboutba kerül (Task 2); ha mindkettő ismert, `cmpVer(upstream, local) > 0`, és `store.get("updateDismissed", "") !== upstream`, akkor `updateVersion = upstream; setChip("#chip-update", "update", PedalaI18n.t("Update")); $("#chip-update").hidden = false;`. A chip `onclick`: `#update-msg` = `PedalaI18n.t("Version {version} is available. Updating is recommended.", { version: updateVersion })`, `#update-link`.href = `UPDATE_REPO`, `#dlg-update.showModal()`. A `#dlg-update` `close` eseménye: `store.set("updateDismissed", updateVersion)` és chip elrejtése (Esc/X is ide megy). A `data-close` gombokat a meglévő `document.querySelectorAll("[data-close]")` kötés már kezeli.

- [ ] **Step 5: Futtasd újra**

Run: `node tests/e2e.js "update notice"`
Expected: PASS (mind az öt teszt).

- [ ] **Step 6: Teljes regresszió**

Run: `npm test`
Expected: PASS (i18n + unit + e2e).

- [ ] **Step 7: Commit**

```bash
git add index.html tests/e2e.js
git commit -m "feat: show update chip and dialog"
```

---

### Task 4: Magyar fordítás és i18n manifest

**Files:**
- Modify: `lang/hu.js` (a `strings` objektum, a `"Close"` közelében, kb. 189.)
- Modify: `lang/index.json` (csak a `npm run langs` által írt hash)
- Test: `tests/e2e.js`

**Interfaces:**
- Consumes: a Task 3 `-i18n` kulcsai: `Update`, `New version available`, `Version {version} is available. Updating is recommended.`
- Produces: magyar szövegek ugyanezeken a kulcsokon.

- [ ] **Step 1: Írd meg a bukó e2e tesztet**

Teszt neve `update notice is translated to Hungarian`: `open({ settings: { lang: "hu" }, locale: "hu-HU", update: "0.7.0" })` → chip szövege `Frissítés`; kattintás → `#dlg-update h2` = `Új verzió érhető el`; `#update-msg` tartalmazza a `Frissítés javasolt` részt és a `0.7.0`-t. (A teszt pontos mondata a Task 3 kulcshoz tartozó fordítást követi.)

- [ ] **Step 2: Futtasd, hogy bukjon**

Run: `node tests/e2e.js "update notice is translated"`
Expected: FAIL (angol szöveg jelenik meg).

- [ ] **Step 3: Add hozzá a fordításokat és frissítsd a manifestet**

`lang/hu.js` `strings` objektumába:
- `"Update": "Frissítés"`
- `"New version available": "Új verzió érhető el"`
- `"Version {version} is available. Updating is recommended.": "{version} verzió érhető el. Javasolt a frissítés."`

Run: `npm run langs`
Expected: `lang/index.json` frissül (a `hu` hash megváltozik).

- [ ] **Step 4: Futtasd újra és ellenőrizd az i18n-t**

Run: `node tests/e2e.js "update notice is translated" && npm run i18n:check`
Expected: PASS; az i18n ellenőrzés nem jelez hiányzó/stale manifestet.

- [ ] **Step 5: Teljes regresszió**

Run: `npm test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add lang/hu.js lang/index.json tests/e2e.js
git commit -m "feat: Hungarian strings for the update notice"
```

---

## Végső ellenőrzés (minden task után)

- `curl -s http://localhost:8765/latest.json` a `npm run dev` futása közben → a seed JSON.
- `npm test` → PASS.
- `git status` → tiszta.
