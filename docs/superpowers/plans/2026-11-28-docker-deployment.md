# Docker Deployment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a self-hostable Docker image that runs the current Pedala app, login, API functions and phone gear remote, without changing the Vercel deployment.

**Architecture:** A new CommonJS `server.js` bridges Node's `http` interface to the existing ESM `middleware.js` and the existing CommonJS `api/*.js` functions, then serves static files and mounts `lib/remote.js` for SSE. The container speaks plain HTTP on port 8765; an existing reverse proxy on the host terminates TLS. Web Bluetooth stays in the client browser — the image needs no Bluetooth hardware and no privileges.

**Tech Stack:** Node >= 20 (image `node:22-alpine`), npm with `package-lock.json` v3, Node built-in `http`/`fetch`/`Request`/`Response`, `@vercel/blob` ^2.9.0 as the only runtime dependency, Docker + optional compose.

**Spec:** `docs/superpowers/specs/2026-11-28-docker-deployment-design.md`

## Global Constraints

- Node `>=20` (`package.json` engines); image base `node:22-alpine` (multi-arch, including arm64). Install with `npm ci --omit=dev` from `package-lock.json` (lockfileVersion 3); the only runtime dependency is pure JavaScript, so no native compilation is needed on a Raspberry Pi.
- The image must run on arm64 (Raspberry Pi). The owner has no Docker on this machine and does not want it; build and image verification happen on the Pi (or via `docker buildx build --platform linux/arm64` elsewhere).
- Container listens on `PORT` (default `8765`), binds `0.0.0.0`, serves plain HTTP. TLS is terminated by the host reverse proxy, never inside the image.
- Login logic is **imported** from `middleware.js`, never copied. Its cookies are `Secure`, so HTTPS at the proxy is mandatory. Vercel routing and `middleware.js` must not change.
- An env key present for YouTube, OpenRouter or intervals.icu (Docker **or** Vercel) is primary: the matching Settings input is hidden/disabled, shows no value, and only a "set at system level" status is visible. No env key value may be sent to the browser. With no env key, keep today's behavior: visible input, value stored on the device.
- No Bluetooth hardware in the container: no privileged mode, no `/dev` mounts, no browser in the image.
- Web Bluetooth works only in Chrome/Edge over HTTPS or localhost; the per-device permission is granted by a user click, and automatic reconnection needs the Chrome flag `#enable-web-bluetooth-new-permissions-backend`.
- Existing `npm test` must stay green. New checks run under `npm run test:docker` and must not require Docker or network access.

## Review Focus

1. **Missing `PEDALA_PASSWORD`** must give 503, never an unprotected app — Task 1 test `docker server: no password returns 503`.
2. **Unauthenticated `/api/*`** must return 401 even though static pages are the obvious target — Task 1 test `docker server: api requires login`.
3. **Path traversal / `node_modules` / dotfiles** must not be served from the image — Task 1 test `docker server: traversal and node_modules are not served`.
4. **Missing `BLOB_READ_WRITE_TOKEN` / `YOUTUBE_API_KEY`** must give 501 `noBlob` / `noKey`, not a crash or invented data — Task 2 test `docker server: api functions report missing keys`.
5. **Phone remote without a login cookie** and **HTTPS-only Bluetooth**: `/__remote/*` and `/gear.html` must be reachable without a session (the phone has none), and the docs must state the secure-context requirement — Task 2 test `docker server: phone remote works without login` and Task 5 doc assertions.
6. **A stored device key must not win over an env key**, and an env key must never appear in the page — Task 6 e2e test `system key wins over a stored device key` and Task 7 e2e tests `settings hide key inputs when system keys are set`, `settings show inputs when no system key is set`.

---

### Task 1: Production server — login bridge and static files

**Files:**
- Create: `server.js`
- Create: `tests/docker-server.js`
- Modify: `package.json` (add `test:docker` script)

**Interfaces:**
- Consumes: `middleware.js` default export `(Request) => Promise<Response | undefined>`; response may carry several `set-cookie` headers.
- Produces: `createServer({ root = ROOT, mw })` → `http.Server` whose `close()` also stops the SSE heartbeat; `start(port?)` is defined in Task 3. Test helper `login(base)` in `tests/docker-server.js` returns the session cookie string. `npm run test:docker` entry point.

- [ ] **Step 1: Write the failing test**

In `tests/docker-server.js`, using the same style as `tests/unit.js` (custom `test()` collector, dynamic `import()` inside an async IIFE — top-level `await` is not available in this CommonJS file), add:

```js
(async () => {
const { createServer } = require("../server.js");
const { default: mw } = await import(pathToFileURL(path.join(__dirname, "..", "middleware.js")).href);
const ROOT = path.join(__dirname, "..");
async function withServer(fn){
  const s = createServer({ root: ROOT, mw });
  await new Promise(r => s.listen(0, "127.0.0.1", r));
  try{ return await fn(`http://127.0.0.1:${s.address().port}`); } finally{ await new Promise(r => s.close(r)); }
}
async function login(base, user = "rider", password = "Tajna-šifra 1"){
  const r = await fetch(base + "/__login", { method: "POST", redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: "user=" + user + "&password=" + encodeURIComponent(password) + "&next=/" });
  return r.headers.getSetCookie().map(c => c.split(";")[0]).join("; ");
}
```

Close the IIFE at the end of the file and print/collect results exactly as `tests/unit.js` does. Set `PEDALA_USER=rider`, `PEDALA_PASSWORD="Tajna-šifra 1"`. Add these tests (each through `withServer`):

- `docker server: no password returns 503`: with `PEDALA_PASSWORD` deleted, `GET /` with `accept: text/html` has status 503 and body includes `Login is not set up`.
- `docker server: login page then app shell`: unauthenticated `GET /` with `accept: text/html` is 200 and body has `action="/__login"`; with `cookie: await login(base)`, `GET /` returns 200 and body contains `<!doctype html>` and `Pedala` (not the login form).
- `docker server: api requires login`: `GET /api/sync` without cookie is 401 JSON `Login required`; with cookie it is not 401.
- `docker server: install files are public`: `GET /manifest.webmanifest`, `/sw.js`, `/icons/icon-192.png` return 200 without a cookie.
- `docker server: traversal and node_modules are not served`: `GET /node_modules/@vercel/blob/package.json` and `GET /%2e%2e/package.json` never return the file body; the response is the login form or the app shell.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test:docker`
Expected: FAIL — `Cannot find module '../server.js'`.

- [ ] **Step 3: Implement `createServer` in `server.js`**

One CommonJS module. Use the exact interfaces above. Required behavior:

- Parse `const u = new URL(req.url, "http://x")`; add Node-style helpers `res.status(code)` (returns `res`) and `res.json(obj)` (sets `content-type: application/json`, ends with `JSON.stringify(obj)`).
- Apply middleware to every request **except** paths matching `/^\/(gear\.html|__remote(\/|$))/` (Task 2 relies on this; the phone has no session).
- Middleware bridge: read the Node request body with `for await (const c of req)`; build a Web `Request` from `u`, `req.method`, a plain-object copy of `req.headers` (join array headers with `", "`), and the body for non-GET/HEAD methods. Call `await mw(webReq)`. If it returns `undefined`, continue; otherwise copy `status` and all headers to `res` using `res.appendHeader("set-cookie", c)` for each `out.headers.getSetCookie()` entry, then `res.end(Buffer.from(await out.arrayBuffer()))`.
- Static files: resolve `path.join(root, decodeURIComponent(u.pathname))`; serve only when the path starts with `root + path.sep`, does not contain `node_modules`, exists and is a file. Content types: `.png` `image/png`, `.js` `text/javascript`, `.json` `application/json`, `.webmanifest` `application/manifest+json`, `.html` `text/html; charset=utf-8`, else `application/octet-stream`. Anything else falls back to `index.html` (including `/`).
- Export `module.exports = { createServer, start }`; `start` may throw `new Error("not implemented")` until Task 3. Do not add `listen` side effects on import.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm run test:docker`
Expected: all five Task 1 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add server.js tests/docker-server.js package.json
git commit -m "feat(docker): add production server with login and static files"
```

---

### Task 2: API functions and phone gear remote

**Files:**
- Modify: `server.js`
- Modify: `tests/docker-server.js`

**Interfaces:**
- Consumes: `api/intervals.js`, `api/youtube.js`, `api/sync.js`, `api/coach.js`, `api/models.js` — each `module.exports = async (req, res)`; `createRemote()` from `lib/remote.js` with `route(req, res) -> boolean` and `close()`.
- Produces: the server serves `/api/*` and `/__remote/*`; `close()` stops the heartbeat.

- [ ] **Step 1: Write the failing tests**

Add to `tests/docker-server.js`, with `process.env.YOUTUBE_API_KEY` and `process.env.BLOB_READ_WRITE_TOKEN` deleted before each call and restored after:

- `docker server: api functions report missing keys`: with a logged-in cookie, `GET /api/youtube?q=ride` is 501 and `{ error: "noKey" }`; `GET /api/sync` is 501 and `{ error: "noBlob" }`.
- `docker server: remote SSE works`: unauthenticated `GET /__remote/events?role=ride` returns 200, `content-type: text/event-stream`, and its first event is `hello` containing a `links` array; `POST /__remote/shift` with JSON `{ d: 1 }` returns 204.
- `docker server: phone remote works without login`: unauthenticated `GET /gear.html` is 200 HTML containing `Pedala remote` or `__remote/events`.
- `docker server: profile from cookie reaches api`: with `PEDALA_USER2=ana`/`PEDALA_PASSWORD2=druga`, use `await login(base, "ana", "druga")`; `GET /api/sync` with that cookie still returns 501 `noBlob` (proving the request reached the function rather than the login gate).

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm run test:docker`
Expected: the four new tests FAIL (404 / login page instead of API answers and SSE stream).

- [ ] **Step 3: Implement API routing and the SSE relay in `server.js`**

- Require the five `api/*.js` modules at the top into an `API` map keyed by filename (`intervals`, `youtube`, `sync`, `coach`, `models`).
- Before static serving: for `/api/<name>` where the module exists, read the raw body, set `req.body = JSON.parse(raw)` when `content-type` includes `json` and `raw` is non-empty, otherwise the raw string, attach the `res.status`/`res.json` helpers, then `return API[name](req, res)`. Unknown `/api/*` → 404 `not found`.
- Mount `const remote = createRemote()` before static serving; `return` when `remote.route(req, res)` is true. Wrap `server.close` so it calls `remote.close()` first (stops the 10 s heartbeat and ends open SSE streams).
- Leave the Task 1 middleware exemption for `/gear.html` and `/__remote/*` in place; no login is required for the phone.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm run test:docker`
Expected: all Task 1 and Task 2 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add server.js tests/docker-server.js
git commit -m "feat(docker): serve api functions and phone remote"
```

---

### Task 3: Runnable entry point

**Files:**
- Modify: `server.js`
- Modify: `package.json` (add `start` script)

**Interfaces:**
- Consumes: `createServer({ root, mw })` from Task 1.
- Produces: `start(port?)` → `Promise<{ url, port, close }>`; `npm start`.

- [ ] **Step 1: Write the failing test**

Add to `tests/docker-server.js`:

- `docker server: start binds 0.0.0.0 and honors PORT`: set `process.env.PORT = "0"`, call `const s = await start()`, assert `s.port > 0`, `s.url === "http://localhost:" + s.port`, and `s.close()` is awaitable. Use `s.close()` in `finally`; restore `PORT` afterwards.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test:docker`
Expected: FAIL — `start is not a function` / `not implemented`.

- [ ] **Step 3: Implement `start`**

`async function start(port = Number(process.env.PORT) || 8765)`: dynamically `await import("./middleware.js")` (from CJS, relative to `server.js`), call `createServer({ mw })`, `await new Promise(resolve => server.listen(port, "0.0.0.0", resolve))`, return `{ url, port, close }` where `close` awaits `server.close`. Add `if (require.main === module) start().then(s => console.log("Pedala on " + s.url + " (HTTP; TLS terminates at the reverse proxy)"))`. Add `"start": "node server.js"` to `package.json` scripts.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm run test:docker`
Expected: all tests PASS.

- [ ] **Step 5: Verify the real process starts**

Run: `PORT=18765 PEDALA_PASSWORD=test node server.js` in the background, then `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:18765/manifest.webmanifest` → `200`; stop the process.

- [ ] **Step 6: Commit**

```bash
git add server.js package.json tests/docker-server.js
git commit -m "feat(docker): add start entry point and npm start"
```

---

### Task 4: Docker packaging

**Files:**
- Create: `Dockerfile`, `.dockerignore`, `docker-compose.yml`, `tests/docker-files.js`
- Modify: `package.json` (`test:docker` also runs the new test file)

**Interfaces:**
- Consumes: `server.js` entry point and `npm start`.
- Produces: a buildable image listening on 8765; compose service `pedala`.

- [ ] **Step 1: Write the failing tests**

In `tests/docker-files.js` (plain `node:assert/strict`, no Docker needed), read the files and assert:

- `Dockerfile` contains `node:22-alpine`, `npm ci --omit=dev`, `EXPOSE 8765`, `CMD ["node", "server.js"]`, and a copy line for each runtime path: `index.html`, `i18n.js`, `glossary.js`, `qr.js`, `sw.js`, `manifest.webmanifest`, `gear.html`, `lang/`, `icons/`, `lib/`, `api/`, `middleware.js`, `server.js`, `package.json`, `package-lock.json`.
- `Dockerfile` does not contain ` privileged` and does not mount `/dev`.
- `.dockerignore` contains `node_modules`, `.git`, `.env*`, `tests`, `docs`, `.vercel`, `.worktrees`, `bun.lock`.
- `docker-compose.yml` contains `8765:8765`, `PEDALA_PASSWORD`, `BLOB_READ_WRITE_TOKEN`, and neither `privileged` nor `devices:`.
- `package.json` `test:docker` runs both `tests/docker-server.js` and `tests/docker-files.js`.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm run test:docker`
Expected: FAIL — `ENOENT` for the new files.

- [ ] **Step 3: Create the packaging files**

- `Dockerfile`: `FROM node:22-alpine`, `WORKDIR /app`, copy `package.json package-lock.json`, `RUN npm ci --omit=dev`, copy the runtime paths listed in the test, `USER node` (ensure `WORKDIR` is readable), `EXPOSE 8765`, `CMD ["node", "server.js"]`. No multi-stage build — there is one runtime dependency.
- `.dockerignore`: exactly the entries required by the test.
- `docker-compose.yml`: service `pedala`, `build: .`, `restart: unless-stopped`, `ports: ["8765:8765"]`, `environment` with `PEDALA_PASSWORD: ${PEDALA_PASSWORD:?set PEDALA_PASSWORD}`, `PEDALA_USER: ${PEDALA_USER:-admin}`, and optional empty defaults for `YOUTUBE_API_KEY`, `BLOB_READ_WRITE_TOKEN`, `INTERVALS_API_KEY`, `OPENROUTER_API_KEY`. No privileged mode, no devices.
- Extend `package.json` `test:docker` to run both test files.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm run test:docker`
Expected: all server and packaging tests PASS.

- [ ] **Step 5: Verify the image where Docker is available**

Docker is not installed in this workspace; run these on a host that has it:

```bash
docker build -t pedala .
docker run --rm -e PEDALA_PASSWORD=test -p 18765:8765 pedala
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:18765/manifest.webmanifest   # 200
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:18765/                      # 200 login form
```

Expected: build succeeds; both curls return 200.

- [ ] **Step 6: Commit**

```bash
git add Dockerfile .dockerignore docker-compose.yml tests/docker-files.js package.json
git commit -m "feat(docker): add Dockerfile, dockerignore and compose"
```

---

### Task 5: Deployment documentation

**Files:**
- Create: `docs/docker.md`
- Modify: `README.md` (link to the new doc from the deployment section)
- Modify: `tests/docker-files.js` (doc assertions)

**Interfaces:**
- Consumes: the compose service and port from Task 4.
- Produces: operator-facing instructions for build, run, proxy TLS and client Bluetooth permissions.

- [ ] **Step 1: Write the failing tests**

Add to `tests/docker-files.js`:

- `docs/docker.md` exists and its text contains `docker build -t pedala .`, `docker compose up -d`, `PEDALA_PASSWORD`, `reverse_proxy 127.0.0.1:8765`, `https://`, `Chrome`, `#enable-web-bluetooth-new-permissions-backend`, `/gear.html`, and `/__remote`.
- `README.md` contains a link to `docs/docker.md`.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm run test:docker`
Expected: FAIL — missing doc / missing link.

- [ ] **Step 3: Write the documentation**

`docs/docker.md` with these sections, in order:

1. **Build and run** — `docker build -t pedala .`, then `docker compose up -d` with `PEDALA_PASSWORD` exported; mention `npm start` for running without Docker.
2. **Environment** — table of `PEDALA_PASSWORD`, `PEDALA_USER`, `PEDALA_USER2`/`PEDALA_PASSWORD2`…, `YOUTUBE_API_KEY`, `BLOB_READ_WRITE_TOKEN`, `INTERVALS_API_KEY`, `OPENROUTER_API_KEY`, same as Vercel. State that Blob sync can keep using the Vercel token; the Vercel deploy stays unchanged. State the env-primary rule for the three API keys: with an env key set, Settings hides the input and shows only a system-level status, and the value is never displayed; without one, the input works as before.
3. **HTTPS at the reverse proxy** — Caddy example: a site block with `reverse_proxy 127.0.0.1:8765` and `header_up X-Forwarded-Proto https`; note that the container itself speaks only HTTP on 8765 and that session cookies are `Secure`.
4. **Bluetooth permissions** — explicit checklist: HTTPS (or localhost) is required or `navigator.bluetooth` is absent; Chrome/Edge only, not Safari/iOS; the rider clicks *Connect trainer* / *Connect HR* / *Connect Click* and approves the device in Chrome's chooser; on Android allow Chrome's Bluetooth permission; enable `chrome://flags/#enable-web-bluetooth-new-permissions-backend` and restart Chrome for automatic reconnection. State plainly that the container needs no Bluetooth hardware.
5. **Phone remote** — `/gear.html` and `/__remote` are intentionally reachable without the login session (the phone has none); reachable on the LAN from Docker but not from Vercel; the QR link may use `http://` and get redirected to HTTPS by the proxy, which is expected.

Add one line in `README.md` under **Deploy your own** linking to `docs/docker.md` for self-hosting with Docker.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm run test:docker`
Expected: all tests PASS.

- [ ] **Step 5: Confirm Vercel is untouched**

Run: `git diff --name-only HEAD` and `git status --short`.
Expected: no diff in `middleware.js`, `api/*`, `lib/*`, `index.html`, `i18n.js`, `glossary.js`, `qr.js`, `sw.js`, `lang/*`, `icons/*`, or any new Vercel config.

- [ ] **Step 6: Commit**

```bash
git add docs/docker.md README.md tests/docker-files.js
git commit -m "docs: document Docker deployment and Bluetooth permissions"
```

---

---

### Task 6: Env-primary API keys — server side

**Files:**
- Modify: `api/youtube.js`, `api/models.js`, `api/coach.js`
- Modify: `tests/docker-server.js`, `tests/e2e.js`

**Interfaces:**
- Consumes: `srv.setEnv()` and `srv.openrouterAuth` from `tests/support/server.js`; the fake OpenRouter records `Authorization` for every chat completion.
- Produces: `GET /api/youtube` → `{ serverKey: boolean }`; OpenRouter-key precedence `env || body.orKey`.

- [ ] **Step 1: Write the failing tests**

- In `tests/docker-server.js`: `api youtube reports system key status` — with `process.env.YOUTUBE_API_KEY = "AIzaSERVER"`, `GET /api/youtube` (no query) is 200 and parses to `{ serverKey: true }`; the raw body does not contain `AIzaSERVER`. With the variable deleted, the same call gives `{ serverKey: false }`. Restore the variable afterwards.
- In `tests/e2e.js`: `system key wins over a stored device key` — set `srv.setEnv({ OPENROUTER_API_KEY: "sk-server" })`, open with `settings: { coachMode: "each" }`, fill `#coach-key` with `sk-device`, click `#btn-coach-key`, then call `coachAsk(...)` as in the existing device-key test. Assert `srv.openrouterAuth.at(-1) === "Bearer sk-server"`. Reset the env in a `finally` or at the end.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test`
Expected: the two new tests FAIL (YouTube has no status response; OpenRouter sees `Bearer sk-device`).

- [ ] **Step 3: Implement the server side**

- `api/youtube.js`: build `const p = new URL(req.url, "http://x").searchParams` before the `noKey` guard; when `req.method === "GET"` and none of `q`, `channel`, `playlist` is present, return 200 `{ serverKey: !!process.env.YOUTUBE_API_KEY }`. Keep the `noKey` guard and all search behavior unchanged.
- `api/models.js` line 20: change the key expression to `String(process.env.OPENROUTER_API_KEY || b.orKey || "").trim()`.
- `api/coach.js` `keyOf`: change to `String(process.env.OPENROUTER_API_KEY || b.orKey || "").trim()`; change the 501 message to say `OPENROUTER_API_KEY at system level` instead of `on Vercel`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test`
Expected: all tests, including the two new ones, PASS.

- [ ] **Step 5: Commit**

```bash
git add api/youtube.js api/models.js api/coach.js tests/docker-server.js tests/e2e.js
git commit -m "feat(keys): make system-level API keys primary on the server"
```

---

### Task 7: Env-primary API keys — Settings UI

**Files:**
- Modify: `index.html`, `lang/hu.js`, `lang/keys.json` (regenerated), `tests/e2e.js`

**Interfaces:**
- Consumes: `GET /api/youtube` → `{ serverKey }` (Task 6), `coachServer` from `GET /api/coach`, `icuServer` from `GET /api/intervals`.
- Produces: hidden/disabled key inputs with status text when a system key is present; unchanged inputs otherwise.

- [ ] **Step 1: Write the failing tests**

Add to `tests/e2e.js`:

- `settings hide key inputs when system keys are set`: set `YOUTUBE_API_KEY`, `OPENROUTER_API_KEY`, `INTERVALS_API_KEY` through `srv.setEnv`, open the app, click `[data-view="settings"]`, wait for the three status flags to be true, then assert the YouTube input (`#yt-key`), `#coach-key`, `#icu-key` and their Save buttons are hidden; assert the status texts contain `system level`; assert the page HTML contains none of the three env key values. Reset env afterwards.
- `settings show inputs when no system key is set`: with all three env variables null, open the app, open Settings, assert the three inputs are visible and `fill()` works.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test`
Expected: both new tests FAIL (inputs still visible / no status text).

- [ ] **Step 3: Implement the UI gating in `index.html`**

- Give the Settings YouTube input `id="yt-key"` and add `<p class="full note" id="yt-status"></p>` after it.
- Add `let ytServer = false;` beside `icuServer`/`coachServer`, and load it at init with `fetch("/api/youtube")` (no parameters) → `ytServer = !!j.serverKey`; refresh the Settings view when it resolves.
- `fillSettings()`: with `ytServer`, set the input to `""`, hide its label and show `#yt-status` = "YouTube API key is set at system level (YOUTUBE_API_KEY)."; otherwise show the input and fill from `settings.ytKey` as today. `saveSettings()`: skip the `settings.ytKey` assignment while `ytServer`. `ytSearch()`: use `const key = ytServer ? "" : settings.ytKey;`.
- `renderIcu()`: when `icuServer`, hide `#icu-key` and `#btn-icu` and show "The key is set at system level (INTERVALS_API_KEY)."; otherwise keep today's text and controls.
- `coachKey()`: return `""` when `coachServer` is true. `fillCoach()`: when `coachServer`, hide `#coach-key` and `#btn-coach-key`, do not display a stored value, and use the neutral "set at system level" status. `coachAuth()` then sends no `orKey`, so the env key is used.
- Rename the Vercel-specific English strings visible in Settings (YouTube label and its error hints, intervals status, coach status) to "at system level" wording, keeping them as the same translation keys used by `PedalaI18n.t()`.

- [ ] **Step 4: Update translations and key list**

Update the corresponding entries in `lang/hu.js`, add the new YouTube-status string, run `npm run i18n:keys` to regenerate `lang/keys.json`, then `npm run i18n:check`.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npm test`
Expected: all e2e and unit tests PASS, including the two new ones and the existing device-key tests (which run with no env keys).

- [ ] **Step 6: Commit**

```bash
git add index.html lang/hu.js lang/keys.json tests/e2e.js
git commit -m "feat(keys): hide key inputs when a system-level key is set"
```

---

### Task 8: GitHub Actions build and GHCR publish

**Files:**
- Create: `.github/workflows/docker-image.yml`
- Modify: `tests/docker-files.js` (workflow assertions)
- Modify: `docs/docker.md` (pull from GHCR)
- Modify: `docs/superpowers/specs/2026-11-28-docker-deployment-design.md`, this plan (record the new requirement)

**Interfaces:**
- Consumes: `Dockerfile` from Task 4; the arm64 requirement from Task 5.
- Produces: a workflow that pushes a multi-arch image to GHCR only when a release is published.

- [ ] **Step 1: Write the failing test**

Add to `tests/docker-files.js` (read through a helper that does not throw on a missing file):

- The workflow exists and contains `release:`, `published`, `docker/setup-qemu-action@v3`, `docker/setup-buildx-action@v3`, `docker/login-action@v3`, `docker/build-push-action@v6`, `registry: ghcr.io`, `secrets.GITHUB_TOKEN`, `packages: write`, `platforms: linux/amd64,linux/arm64`, `push: true`, and an image tag containing `ghcr.io/` and `IMAGE_NAME`.
- The workflow lowercases `${{ github.repository }}` before using it as the image name (GHCR requires lowercase; the repository is `droM4X/Pedala`).
- The workflow does **not** trigger on ordinary pushes: no `branches: [main]` push trigger and no `workflow_dispatch`.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm run test:docker`
Expected: FAIL — the workflow file is missing.

- [ ] **Step 3: Create the workflow**

`.github/workflows/docker-image.yml`: trigger only on `release: types: [published]`; permissions `contents: read`, `packages: write`; job on `ubuntu-latest` with `actions/checkout@v4`, QEMU, Buildx, login to `ghcr.io` with `${{ github.actor }}` / `${{ secrets.GITHUB_TOKEN }}`, a step that writes the lowercased repository into `IMAGE_NAME` in `$GITHUB_ENV`, and `docker/build-push-action@v6` with `context: .`, `platforms: linux/amd64,linux/arm64`, `push: true`, tags `ghcr.io/${{ env.IMAGE_NAME }}:latest` and `ghcr.io/${{ env.IMAGE_NAME }}:${{ github.event.release.tag_name }}`.

- [ ] **Step 4: Document the image source**

Add a line to `docs/docker.md`: images are built by GitHub Actions when a release is published and published to `ghcr.io/<owner>/<repo>:latest`, so on the Pi you can `docker pull ghcr.io/drom4x/pedala:latest` instead of building locally. Keep the local build instructions as the fallback.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npm run test:docker`
Expected: all tests PASS.

- [ ] **Step 6: Commit**

```bash
git add .github/workflows/docker-image.yml tests/docker-files.js docs/docker.md docs/superpowers/plans/2026-11-28-docker-deployment.md docs/superpowers/specs/2026-11-28-docker-deployment-design.md
git commit -m "ci: build multi-arch Docker image on release and publish to GHCR"
```

### Task 9: Compose healthcheck

**Files:**
- Modify: `docker-compose.yml`, `tests/docker-files.js`, `docs/docker.md`

**Interfaces:** consumes the compose service from Task 4.

- [ ] **Step 1: Write the failing test** — assert the compose file contains `healthcheck:`, `wget --no-verbose --tries=1 --spider`, `start_period: 60s`, `timeout: 3s`, `interval: 30s`, `retries: 3`, and `HEALTHCHECK_URL`.
- [ ] **Step 2: Run `npm run test:docker`** — expected FAIL, no healthcheck block.
- [ ] **Step 3: Implement** — add `HEALTHCHECK_URL: ${HEALTHCHECK_URL:-http://127.0.0.1:8765/manifest.webmanifest}` to `environment`, and the healthcheck block with `test: wget --no-verbose --tries=1 --spider "$$HEALTHCHECK_URL" || exit 1`. `restart: unless-stopped` stays. Document that Alpine's BusyBox wget provides the flag.
- [ ] **Step 4: Run `npm run test:docker`** — expected PASS.
- [ ] **Step 5: Commit** — `git commit -m "chore(docker): add compose healthcheck"`

### Task 10: Manual GitHub build with hash-only tag

**Files:** `.github/workflows/docker-image.yml`, `tests/docker-files.js`, `docs/docker.md`

- [ ] **Step 1 (RED):** assert the workflow contains `workflow_dispatch`, `github.event_name`, `sha-` and a conditional tag step; `npm run test:docker` must fail.
- [ ] **Step 2 (GREEN):** add `workflow_dispatch:` to `on:`; a "Choose tags" step writes `:latest` + release tag to GITHUB_OUTPUT only when `github.event_name == 'release'`, otherwise `sha-<github.sha>`; `build-push-action` uses those tags. Document that a manual run never moves `:latest`.
- [ ] **Step 3:** `npm run test:docker` passes; commit `ci: manual image build tagged by commit hash`.

### Task 11: Coach cost in cents

**Files:** `index.html`, `tests/e2e.js`

- [ ] **Step 1 (RED):** change the tiny-cost assertion to `≈ 0.04 cent`; `npm test` must fail.
- [ ] **Step 2 (GREEN):** `usdTag` prints `≈ ${numFixed(usd * 100, 2)} cent`; the monthly total passes the same cent-formatted amount. No other cost format changes.
- [ ] **Step 3:** `npm test` passes; commit `fix(coach): show tiny costs in cents`.

---

## Final verification

```bash
npm test
npm run test:docker
npm run i18n:check
git status --short
```

Expected: all commands green; working tree clean; Vercel routing and login middleware unmodified. Image behavior verified in Task 4 step 5 on a Docker host.
