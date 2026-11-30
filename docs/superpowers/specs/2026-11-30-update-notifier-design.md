# Update értesítő — terv

Dátum: 2026-11-30

## Cél és miért

A Pedalát sokan saját deploymentre teszik fel (Vercel „Deploy your own”, Docker). Ezek a felhasználók nem értesülnek róla, ha új release jelenik meg. A cél: egy **visszafogott** jelzés a felületen, ami új verzió esetén a repo felé irányítja őket — toast, banner vagy automatikus frissítés nélkül.

## Célok

- Indítás/belépés után (egyszer, `index.html` betöltésekor) két kis JSON lekérése: a **saját deployment** `/latest.json`-je és az **upstream** fix URL-je.
- A Settings → Aboutban a *telepített* verzió jelenik meg a saját `/latest.json`-ból; ha az nem érhető el vagy nem dolgozható fel, `"dev"` jelenik meg. A verziószám nincs beégetve az `index.html`-be.
- Ha az upstream `version` nagyobb, mint a telepített példány `version`je, megjelenik egy chip a jobb felső pill-sorban.
- A chip **kinézete megegyezik** a többi chipével; egyetlen különbség: **piros (`.chip.update`, `--z6`) keret**. Nincs háttérszín, nincs hangos animáció, nincs pontszín-változtatás.
- Kattintásra a QR kódhoz hasonló `<dialog>` nyílik: egy mondat (új verzió elérhető, javasolt a frissítés) + link a repo releases oldalára.
- A bezárt értesítés nem jön elő újra ugyanahhoz a verzióhoz; egy újabb verzió újra megjeleníti.
- Hálózati hiba, rossz JSON, hiányzó/invalid verzió: csendben nem jelenítünk meg semmit, nem dobunk hibát. Ha a *saját* verzió nem ismert (`"dev"`), akkor sem jelenítünk meg chipet, mert nincs mihez hasonlítani.
- Magyar fordítás a meglévő i18n rendszerben; a chip mobilon is látszik (ellentétben `#chip-remote`-mal).
- Egyetlen konstansszal kikapcsolható (`UPDATE_URL = ""`), hogy egy fork gazdája ne kapjon félrevezető értesítést.

## Nem célok

- Nincs auto-update, letöltés/install gomb, release notes megjelenítés, időzített polling, toast vagy banner.
- Nincs GitHub API-hívás, nincs release-asset letöltési URL használata.
- Nincs szerveroldali változás (`server.js`, `middleware.js`, `api/` érintetlenek).

## Kényszerek és megvizsgált tények

- A verzió jelenleg egyetlen konstansként él: `APP_VERSION = "0.6.2"` (`index.html` 795. sor), git taggel együtt bumpolják; a Settings → About jeleníti meg. Ez a konstans **eltűnik**: a verzió forrása a deployment saját `/latest.json`-je lesz, `"dev"` fallbackgel. A `package.json` private, nincs `version` mező, ezért nem lehet onnan venni.
- A repo: `https://github.com/droM4X/Pedala`; a `docker-image.yml` **published release**-re fut.
- A pill-ek: `<button class="chip">` elemek a `.top` headerben; van `[hidden]{display:none!important}` szabály, tehát a `hidden` tulajdonság működik rajtuk.
- A QR modal mintája: `<dialog id="dlg-remote">` + `showModal()` + `[data-close]` gombok.
- **CORS (ellenőrizve curl-lel):** a Readest-féle `https://github.com/<repo>/releases/latest/download/latest.json` átirányít a release-assets hostra, ahol **nincs** `Access-Control-Allow-Origin` — böngészőből a `fetch()` blokkolt lenne. A `raw.githubusercontent.com` és a `*.github.io` viszont küld `ACAO: *`. Readest ezért működik: natív Tauri frissítőjük nem köt CORS-t.
- i18n: az angol eredeti szöveg a kulcs; `lang/hu.js` tartalmazza a fordításokat; a `lang/index.json` hash-ét `npm run langs` frissíti, és a `pretest` ellenőrzi.

## Megoldási módok (és a választás)

1. **GitHub releases API** (`/releases/latest`) — elvetve: a felhasználó nem akar API-hívást; 60 kérés/óra/IP korlát.
2. **`latest.json` release assetként**, fix `/releases/latest/download/` URL-lel (Readest) — elvetve: nincs CORS, ezért webalkalmazásból olvashatatlan.
3. **`latest.json` a repo gyökerében**, `https://raw.githubusercontent.com/droM4X/Pedala/main/latest.json` címen — **választott**. Fix URL, CORS engedélyezett, API nélkül, egyetlen kis fájl; a workflow tartja karban release-kor.
   - Alternatívák, amelyeket megvizsgáltunk és elvetettünk: külön `latest` branch (extra branch), GitHub Pages (extra repo-beállítás). A felhasználó kifejezetten a gyökérben lévő fájlt kérte.

## Implementáció

### 1. `latest.json` a repo gyökerében

Kezdeti tartalom a jelenlegi verzióval, hogy a fix URL azonnal működjön:

```json
{
  "version": "0.6.2",
  "notes": "",
  "date": "2026-11-29"
}
```

A kliens csak a `version` mezőt használja; a `notes` és `date` a kért séma része, későbbi használatra.

### 2. A `latest.json` publikálása a Docker workflowban

- Ugyanaz a `.github/workflows/docker-image.yml` fájl, trigger: `on: release: types: [published]` + `workflow_dispatch`. A `publish-latest` job csak release-kor fut (a `build` `needs: publish-latest`).
- `permissions: contents: write` és `packages: write`.
- A `publish-latest` job `jq`-vel ír a release esemény payloadjából (API nélkül):
  - `version` = `${TAG#v}` (`v0.6.3` → `0.6.3`)
  - `notes` = a release body első sora/mondata
  - `date` = `github.event.release.published_at`
- Commit github-actions bot identitással a `main`-re, `git pull --rebase` a push előtt (párhuzamos commitok ellen), majd az elkészült fájlt artifactként adja át a `build` jobnak. A build a release tagjéből néz ki, ahol a `latest.json` még régi — ezért az artifact felülírja a build kontextusban lévő fájlt, így a container mindig az új verziót tartalmazza, függetlenül a workflowk időzítésétől.
- A commit a mainre új Vercel deploy-ot indíthat; ez ártalmatlan, mert a tartalmi változás csak a `latest.json`.

### 3. `index.html`

- Konstansok: `UPDATE_URL` (upstream fix raw URL; `""` = kikapcsolva), `UPDATE_REPO` (releases link), `LOCAL_VERSION_URL = "/latest.json"`. Az `APP_VERSION` konstans megszűnik.
- CSS: `.chip.update{border-color:var(--z6)}` — kizárólag a keret.
- Header: `<button class="chip" id="chip-update" hidden>` a pill-sor végén, dot + felirat span; a felirat `PedalaI18n.t("Update")`.
- `<dialog id="dlg-update">`: `[data-close]` X gomb + cím + `<p id="update-msg">` + link a `UPDATE_REPO`-ra + Close gomb — ugyanazzal a stílussal, mint `#dlg-remote`.
- `readVersion(url)`: `fetch(url, { cache: "no-store", signal })` 5 mp-es `AbortController`-ral; `r.ok` + JSON.parse; a `version` mezőt `v` prefixtől és whitespace-től megtisztítja, `^\d+(\.\d+)*$` formátumot engedélyez; minden más `null`.
- `cmpVer(a, b)`: numerikus szegmensek összehasonlítása (`0.6.10 > 0.6.2`), hiányzó szegmens = 0.
- `initVersion()`: a saját `/latest.json`-ból beolvassa a verziót; `$("#app-version").textContent` alapértelmezésben `"dev"`, sikeres olvasásnál a valódi verzió. Ugyanaz a `Promise.all`-ban kért upstream verzióval összehasonlít: ha `cmpVer(latest, local) > 0`, `local` ismert és a legutóbbi bezárt verzió nem egyezik, megjeleníti a chipet. Minden hiba csendes (`catch{}`). Egy-egy kérés betöltésenként, időzítés nincs.
- A chip `onclick`: beírja az egy mondatot `PedalaI18n.t`-vel (az upstream verziószámmal), beállítja a linket, `showModal()`.
- A dialog `close` eseménye: `store.set("updateDismissed", verzió)` + chip elrejtése (Esc és X is erre megy).
- Hívás: közvetlenül a régi `$("#app-version").textContent = APP_VERSION;` sor helyén, `initVersion();` (fire-and-forget). A middleware egész oldalt véd, tehát ez gyakorlatilag belépés után történik.
- Példa a viselkedésre: egy Docker példány `:0.6.2` taggel, miközben a main `/latest.json`-e már `0.6.3` → chip jelenik meg; ha a felhasználó a main HEAD-ről frissített, a két verzió megegyezik → nincs chip.

### 4. i18n

- Új kulcsok `lang/hu.js`-ban: `"Update"`, `"New version available"`, `"Version {version} is available. Updating is recommended."` (a `"Close"` már létezik).
- `data-i18n` a statikus szövegeken; a dinamikus mondat `PedalaI18n.t(key, { version })` hívással.
- `npm run langs` futtatása a `lang/index.json` frissítéséhez.

### 5. Tesztek

- `tests/e2e.js` `open()` függvénye alapból interceptálja az upstream raw URL-t (jelenlegi verziót ad vissza); a saját `/latest.json` a teszt szerveren jön, úgyhogy a verzió ott is elérhető kell legyen (a seed fájl révén).
- Új e2e esetek: (a) magasabb upstream verzió → chip látható, piros keret, modal szöveg + link, bezárás után nem jön elő újra; (b) egyenlő/alacsonyabb verzió → nincs chip; (c) upstream hálózati hiba / rossz JSON → nincs chip, nincs page error; (d) a saját `/latest.json` nem elérhető → Aboutban `dev`, nincs chip.
- `npm test` (unit + e2e) és `npm run i18n:check` lefuttatása.

## Ellenőrzés

- `curl http://localhost:8765/latest.json`: a seed fájl elérhető a saját deploymentről; `curl -I` az upstream fix URL-re: `ACAO: *` fejléc.
- A workflow szintaxisának ellenőrzése (pl. `actionlint`, ha elérhető).
- `npm test`, `npm run i18n:check`.
- Kézi próba: `npm run dev`, a saját `/latest.json` alacsonyabb verzióval, az upstream URL pedig magasabbal (teszt route-tal vagy ideiglenes fájllal) → chip → modal → bezárás → reload.

## A builderre bízott részletek

- A `notes` első mondatának levágása (regex vs. `split("\n")[0]`) és a pontos commit-üzenet.
- A dialog pontos szövegezése a fentiek alapján, a meglévő dialógusok hangnemében.
- A teszt route pontos mintája a Playwright `p.route`-ben.
