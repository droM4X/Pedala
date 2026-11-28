# Docker deployment design

Date: 2026-11-28

## Intent and why

Ship a self-hostable Docker image of Pedala for a home server, while the existing Vercel deployment keeps working unchanged. The practical reason to add Docker: the phone gear remote (`/__remote` + `gear.html`) works on a self-hosted Node server but is explicitly unavailable on Vercel (README line 67), and a LAN instance can stay private without a public deploy. The image must include the login, the API functions, the static app and the SSE relay as one runnable unit.

## Goals

- One image that runs the current app without any build step: static files, `api/*.js`, login, phone remote.
- Reuse the existing server-side code as the single source of truth. No copy of the login logic.
- Same environment variables as Vercel (`PEDALA_PASSWORD`, profiles, `YOUTUBE_API_KEY`, `BLOB_READ_WRITE_TOKEN`, `INTERVALS_API_KEY`, `OPENROUTER_API_KEY`).
- An API key supplied as an environment variable (Docker **or** Vercel) is primary for YouTube, OpenRouter and intervals.icu: the Settings input is hidden/disabled for that key, no value is shown, only a "set at system level" status. Without an env key the current behavior stays: visible input, value stored on the device.
- Document the client-side Bluetooth permission requirements, since those are the ones that actually matter.

## Non-goals / anti-goals

- No browser or Chrome inside the image; no Bluetooth hardware passthrough, no privileged container, no `/dev` mounts.
- No change to Vercel routing or to the login middleware. The API and UI files may change only in the additive ways needed for env-primary keys (status endpoint, key precedence, neutral wording); the Vercel deploy must keep working exactly as before for everyone who has no env keys.
- No replacement of Vercel Blob, no new storage backend.
- No self-signed certificate bundled into the image.
- An env key is never displayed in the page or sent back to the browser; only its presence is reported.

## Constraints

- Web Bluetooth lives in the browser (`navigator.bluetooth` calls in `index.html`). The container only serves bytes. What is required is a **secure context** on the client: HTTPS or localhost. The session cookies in `middleware.js` are `Secure`, so they also need HTTPS.
- `middleware.js` is ESM (`export default`) and uses Web Crypto/`Request`/`Response`; the `api/*.js` functions and `lib/*.js` are CommonJS with a Node-style `(req, res)` interface. The production server has to bridge the two.
- Node >= 20 (`package.json` engines). Only runtime dependency is `@vercel/blob` (`package-lock.json` v3), pure JavaScript, so the image can run on arm64 as well as amd64.
- The image must run on **arm64 (Raspberry Pi)**. `node:22-alpine` publishes an arm64 variant; build natively on the Pi or use `docker buildx build --platform linux/arm64`. There is no Docker on the development machine and the owner does not want one, so image verification happens on the Pi.
- Decided with the owner: the browser runs on a **separate device** (phone/tablet/PC) on the network, and **HTTPS is terminated by an existing reverse proxy on the host**. The container serves plain HTTP on port 8765 and binds `0.0.0.0` so the proxy can reach it.

## Approaches considered

- **A (chosen): host reverse proxy terminates TLS.** Container stays plain HTTP on 8765; Caddy/Traefik/nginx on the host supplies the trusted certificate. Smallest image, no certificate management inside the container, and the owner already has a host. Cost: one host-side proxy config snippet in the docs.
- **B: Caddy inside the image with a local CA.** Fully self-contained on a LAN, but the CA must be installed and trusted on every riding device, and Chrome can still reject locally issued certs. Rejected: extra per-device work for the very devices that need Bluetooth.
- **C: Caddy inside the image with a public domain and Let's Encrypt.** No client-side certificate setup, but needs public DNS and ports 80/443 exposed on the host. Rejected: this deployment is LAN-first and the owner chose the host proxy.

## The design (decided)

1. **`server.js`** (new, CommonJS, root) — production Node HTTP server:
   - load `middleware.js` with dynamic `import()` and call it for every request; adapt Node `req` to a Web `Request` (method, URL, headers incl. cookie/accept/content-type, body) and the returned Web `Response` to Node `res` (status, all headers including repeated `set-cookie` via `getSetCookie()`, body). `undefined` means continue.
   - route `/api/<name>` to the existing `api/<name>.js` functions using the same `(req, res)` adapter as `tests/support/server.js` (JSON/raw body, `res.status`/`res.json` helpers).
   - mount `createRemote()` from `lib/remote.js` for `/__remote/*` — this is the piece Vercel cannot provide.
   - serve static files from the image root with the same path-containment check as the dev server; fall back to `index.html` for the app shell.
   - listen on `PORT` (default 8765), bind `0.0.0.0`, no test fakes and no login bypass.
2. **`Dockerfile`** — `node:22-alpine`, `WORKDIR /app`, `npm ci --omit=dev`, copy only runtime files (`index.html`, `i18n.js`, `glossary.js`, `qr.js`, `sw.js`, `manifest.webmanifest`, `gear.html`, `lang/`, `icons/`, `lib/`, `api/`, `middleware.js`, `server.js`), run as a non-root user, `EXPOSE 8765`, `CMD ["node", "server.js"]`. Keep Vercel untouched.
3. **`.dockerignore`** — exclude `node_modules`, `.git`, `.vercel`, `.env*`, `.worktrees`, `tests`, `docs`, `.superpowers`.
4. **`docker-compose.yml`** — port 8765 publish, `restart: unless-stopped`, environment keys passed through, no Bluetooth devices section.
5. **`docs/docker.md`** — build/run instructions, env var table, a Caddy reverse-proxy example that terminates TLS and forwards to `127.0.0.1:8765`, and the client-side Bluetooth checklist: HTTPS, Chrome/Edge (not Safari/iOS), per-device permission granted by a click in the device chooser, Android Bluetooth permission for Chrome, the `#enable-web-bluetooth-new-permissions-backend` flag for automatic reconnection, and that the phone remote is reachable over LAN from Docker.
6. **Env-primary API keys** — implemented in the shared code so Docker and Vercel behave identically:
   - `api/youtube.js`: `GET /api/youtube` without parameters reports `{ serverKey: !!process.env.YOUTUBE_API_KEY }`; with a server key, searches keep going through the function.
   - `api/coach.js` / `api/models.js`: swap key precedence to `process.env.OPENROUTER_API_KEY || b.orKey` so the env key wins even when a device key is stored.
   - `index.html`: add `ytServer` from the new endpoint; when any of the three server keys is present, hide/disable that key's input (and Save button), leave the field empty, and show a "set at system level" status. When `coachServer`/`ytServer` is true, stop sending or using the stored device key. Rename the Vercel-specific status strings to neutral "at system level" wording.
   - `lang/hu.js` translations follow the renamed English keys; regenerate `lang/keys.json` and run `npm run i18n:check`.
7. **GitHub Actions / GHCR** — a workflow builds the multi-arch image (amd64 + arm64 with QEMU/Buildx) and pushes it to GHCR **only when a release is published** (no build on ordinary pushes). The image name is lowercased because the repository is `droM4X/Pedala` and GHCR requires lowercase. Tags: `latest` and the release tag. The docs tell Pi users to `docker pull ghcr.io/drom4x/pedala:latest`; local build stays the fallback.
8. **Verification** — `npm test` plus the new env tests pass; build the image; run with `PEDALA_PASSWORD` set; check that `/` redirects to `/__login`, login works, `/api/sync` responds, `/__remote/events` establishes an SSE stream, and the Vercel routing and login files have no diff.

## Left to the builder

- Exact runtime file list and whether a multi-stage Dockerfile is worth it (with one runtime dependency it is probably not).
- `lib/remote.js` `lanLinks()` currently hardcodes `http://` for the phone-remote QR; behind the host proxy it may need to emit `https://`. Keep any fix additive and verify it does not break the existing unit tests.
- Whether to document `docker run` as the primary path or compose (compose is clearer for the env var list; include both).
