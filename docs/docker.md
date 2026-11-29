# Running Pedala in Docker

The Docker image runs the same app, login and API functions as the Vercel deploy, plus the phone gear
remote. Vercel stays unchanged: you can run both. The container speaks plain HTTP on port 8765;
a reverse proxy on the host terminates HTTPS.

## Build and run

```bash
export PEDALA_PASSWORD='a-long-password'
docker build -t pedala .
docker compose up -d
```

Open `https://<your-host>/` in Chrome and log in. To run without Docker, use `npm start` (port 8765
by default, override with `PORT`; use Node 22 or newer, because login uses an ESM middleware file).

Compose probes the public `/manifest.webmanifest` endpoint every 30 seconds with
`wget --spider`; Alpine's BusyBox wget already supports that flag, so no extra package is needed.
Override `HEALTHCHECK_URL` if you want to probe a different URL.

The official image is built by GitHub Actions when a release is published and pushed to GHCR, for
both amd64 and arm64. On the Raspberry Pi you can skip building and just
`docker pull ghcr.io/drom4x/pedala:latest` (or use the release tag, e.g. `:v0.6.2`). Building locally
with the commands above stays the fallback. The workflow can also be started by hand from GitHub's
Actions tab; a manual run is tagged `sha-<commit>` only and never moves `:latest`.

## Environment

The variables are the same as on Vercel. Compose reads them from your shell; none of them are baked
into the image.

| Variable | What for |
|---|---|
| `PEDALA_PASSWORD` | Required. Login password; without it the app answers 503. |
| `PEDALA_USER` | Login name (default `admin`). |
| `PEDALA_USER2`, `PEDALA_PASSWORD2` … up to 5 | More profiles, each with their own data. |
| `YOUTUBE_API_KEY` | YouTube Data API v3 key for video search. |
| `BLOB_READ_WRITE_TOKEN` | Vercel Blob token for sync between devices; the same token as on Vercel works here. |
| `INTERVALS_API_KEY` (`INTERVALS_API_KEY2` …) | intervals.icu key per profile. |
| `OPENROUTER_API_KEY` | Virtual coach key. |

A key set here (or as a Vercel environment variable) is primary for YouTube, OpenRouter and
intervals.icu: Settings hides that input, shows only that the key is set at system level, and never
displays its value. If no such variable is set, the Settings input works as before and stores the key
on that device. Blob sync can keep using your Vercel Blob token; the Vercel deployment is unaffected.

## HTTPS at the reverse proxy

Web Bluetooth and the `Secure` session cookies require HTTPS. Terminate TLS on the host, for example
with Caddy:

```caddyfile
ride.example.com {
  reverse_proxy 127.0.0.1:8765 {
    header_up X-Forwarded-Proto https
  }
}
```

With nginx, start from [`docs/nginx.conf`](nginx.conf). Two things there are not optional for the
phone remote: forward the public origin (`Host`, `X-Forwarded-Proto`) and do not buffer the SSE
stream (`proxy_buffering off`). Without them the phone's `/__remote/events` connection either gets
an `http://` QR link on an `https://` page or stays silent, because nginx holds the events in its
buffer. The app also sends `X-Accel-Buffering: no` on that response, so nginx disables buffering for
it even if the directive is missing; keep both as a guard. No WebSocket `Upgrade`/`Connection`
mapping is needed — the relay uses Server-Sent Events, which are plain HTTP.

The container itself only serves HTTP on 8765. Do not publish it directly to the internet without
TLS in front of it.

## Bluetooth permissions

The Bluetooth connection happens in the **browser**, not in the container. The image needs no
Bluetooth adapter, no privileged mode and no `/dev` mounts. What the rider needs:

1. Open the app over `https://` (or `localhost`) — otherwise `navigator.bluetooth` is missing entirely.
2. Use Chrome or Edge. Safari and iOS do not support Web Bluetooth.
3. Click *Connect trainer*, *Connect HR* or *Connect Click* and approve the device in Chrome's
   chooser. Permission is per device and per site.
4. On Android, allow Chrome's Bluetooth permission when the system asks.
5. For automatic reconnection, enable
   `chrome://flags/#enable-web-bluetooth-new-permissions-backend`, restart Chrome and connect each
   device once by hand. *Settings → Automatic connection* shows the state.

## Phone remote

Open `/remote.html` on a phone and point it at Pedala. Over plain LAN, open
`http://<the host's LAN address>:8765/remote.html`, or scan the QR code from the Remote chip. Behind a
TLS reverse proxy, open the same `https://` address the ride page uses (the QR and the copy button
show it automatically, because the relay reports the forwarded origin); the phone page must be on
`https://` there, since browsers block an `http://` EventSource/fetch from an `https://` page.
`/remote.html` is behind the same login as the rest of Pedala, on Docker and on Vercel: log in once on
the phone. The year-long session cookie is `Secure`, so keep the phone on the `https://` address behind
the TLS proxy — over plain HTTP the browser will not keep the cookie and will ask again. The
`/__remote` relay itself stays open because it has no session of its own and carries only gear/control
state. The remote works from a Docker deployment but not from Vercel (Vercel has no `/__remote`
relay). If the proxy forwards the container address instead of the public host, the QR falls back to
the LAN `http://` addresses, which is why `docs/nginx.conf` forwards `Host $http_host`.

## ARM64 / Raspberry Pi

The image runs on arm64 as well as amd64: `node:22-alpine` ships an arm64 variant and the only runtime
dependency is pure JavaScript, so nothing is compiled during the build. Build **on the Pi** with the
commands above (`docker build -t pedala .` / `docker compose up -d`) to get a native arm64 image. From
an amd64 machine, build for the Pi explicitly:

```bash
docker buildx build --platform linux/arm64 -t pedala --load .
```

Copy the image to the Pi (or push it to a registry and pull there), then run it the same way. This
workspace has no Docker, so the image itself must be verified on the Pi.
