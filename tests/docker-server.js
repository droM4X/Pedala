// Tests for the production server used by the Docker image: login bridge, static files, api and remote.
// Run: npm run test:docker
const assert = require("node:assert/strict");
const path = require("path");
const { pathToFileURL } = require("url");

const results = [];
async function test(name, fn){ try{ await fn(); results.push(["ok", name]); }catch(e){ results.push(["FAIL", name, e]); } }

(async () => {
const { createServer, start } = require("../server.js");
const { default: mw } = await import(pathToFileURL(path.join(__dirname, "..", "middleware.js")).href);
const ROOT = path.join(__dirname, "..");
async function withServer(fn){
  const s = createServer({ root: ROOT, mw });
  await new Promise(r => s.listen(0, "127.0.0.1", r));
  try{ return await fn(`http://127.0.0.1:${s.address().port}`); } finally{ await new Promise(r => s.close(r)); }
}
async function login(base, user = "rider", password = "Secret-pass 1"){
  const r = await fetch(base + "/__login", { method: "POST", redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: "user=" + user + "&password=" + encodeURIComponent(password) + "&next=/" });
  return r.headers.getSetCookie().map(c => c.split(";")[0]).join("; ");
}

process.env.PEDALA_USER = "rider"; process.env.PEDALA_PASSWORD = "Secret-pass 1";

await test("docker server: no password returns 503", () => withServer(async base => {
  const saved = process.env.PEDALA_PASSWORD; delete process.env.PEDALA_PASSWORD;
  try{
    const r = await fetch(base + "/", { headers: { accept: "text/html" } });
    assert.equal(r.status, 503); assert.match(await r.text(), /Login is not set up/);
  } finally{ process.env.PEDALA_PASSWORD = saved; }
}));

await test("docker server: login page then app shell", () => withServer(async base => {
  const page = await fetch(base + "/", { headers: { accept: "text/html" } });
  assert.equal(page.status, 200); assert.match(await page.text(), /action="\/__login"/);
  const cookie = await login(base);
  const app = await fetch(base + "/", { headers: { cookie, accept: "text/html" } });
  assert.equal(app.status, 200); const html = await app.text();
  assert.match(html, /<!doctype html>/i); assert.match(html, /Pedala/); assert.doesNotMatch(html, /action="\/__login"/);
}));

await test("docker server: api requires login", () => withServer(async base => {
  const no = await fetch(base + "/api/sync");
  assert.equal(no.status, 401); assert.match((await no.text()).toLowerCase(), /login required/);
  const yes = await fetch(base + "/api/sync", { headers: { cookie: await login(base) } });
  assert.notEqual(yes.status, 401);
}));

await test("docker server: install files are public", () => withServer(async base => {
  for(const p of ["/manifest.webmanifest", "/sw.js", "/icons/icon-192.png"])
    assert.equal((await fetch(base + p)).status, 200, p);
}));

await test("docker server: latest.json is served as JSON", () => withServer(async base => {
  const r = await fetch(base + "/latest.json", { headers: { cookie: await login(base) } });
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-type"), /application\/json/);
  assert.deepEqual(await r.json(), { version: "0.6.2", notes: "", date: "2026-11-29" });
}));

await test("docker server: traversal and node_modules are not served", () => withServer(async base => {
  const cookie = await login(base);
  for(const p of ["/node_modules/@vercel/blob/package.json", "/%2e%2e/package.json"]){
    const r = await fetch(base + p, { headers: { cookie } }); const body = await r.text();
    assert.doesNotMatch(body, /"name"\s*:\s*"@vercel\/blob"/, p);
    assert.doesNotMatch(body, /"name"\s*:\s*"pedala"/, p);
    assert.match(body, /<!doctype html>/i, p);
  }
}));

await test("docker server: api functions report missing keys", () => withServer(async base => {
  const saved = { yt: process.env.YOUTUBE_API_KEY, blob: process.env.BLOB_READ_WRITE_TOKEN };
  delete process.env.YOUTUBE_API_KEY; delete process.env.BLOB_READ_WRITE_TOKEN;
  try{
    const cookie = await login(base);
    const yt = await fetch(base + "/api/youtube?q=ride", { headers: { cookie } });
    assert.equal(yt.status, 501); assert.deepEqual(await yt.json(), { error: "noKey" });
    const sync = await fetch(base + "/api/sync", { headers: { cookie } });
    assert.equal(sync.status, 501); assert.deepEqual(await sync.json(), { error: "noBlob" });
  } finally{
    if(saved.yt === undefined) delete process.env.YOUTUBE_API_KEY; else process.env.YOUTUBE_API_KEY = saved.yt;
    if(saved.blob === undefined) delete process.env.BLOB_READ_WRITE_TOKEN; else process.env.BLOB_READ_WRITE_TOKEN = saved.blob;
  }
}));

await test("docker server: remote SSE works", () => withServer(async base => {
  const r = await fetch(base + "/__remote/events?role=ride");
  assert.equal(r.status, 200); assert.match(r.headers.get("content-type"), /text\/event-stream/);
  assert.equal(r.headers.get("x-accel-buffering"), "no", "a proxy must not buffer the stream");
  const reader = r.body.getReader();
  try{
    const { value } = await reader.read();
    const first = Buffer.from(value || "").toString();
    assert.match(first, /^retry: 2000\n\nevent: hello\n/); assert.match(first, /"links":\[/);
  } finally{ await reader.cancel(); }
  const shift = await fetch(base + "/__remote/shift", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ d: 1 }) });
  assert.equal(shift.status, 204);
}));

await test("docker server: phone remote is behind the login, like every other page", () => withServer(async base => {
  const guest = await fetch(base + "/remote.html", { headers: { accept: "text/html" } });
  assert.equal(guest.status, 200); assert.match(await guest.text(), /<title>Pedala · login<\/title>/);
  const r = await fetch(base + "/remote.html", { headers: { accept: "text/html", cookie: await login(base) } });
  const html = await r.text();
  assert.equal(r.status, 200); assert.match(html, /Pedala remote|__remote\/events/);
}));

await test("docker server: profile from cookie reaches api", () => withServer(async base => {
  process.env.PEDALA_USER2 = "ana"; process.env.PEDALA_PASSWORD2 = "second";
  const savedBlob = process.env.BLOB_READ_WRITE_TOKEN; delete process.env.BLOB_READ_WRITE_TOKEN;
  try{
    const r = await fetch(base + "/api/sync", { headers: { cookie: await login(base, "ana", "second") } });
    assert.equal(r.status, 501); assert.deepEqual(await r.json(), { error: "noBlob" });
  } finally{
    delete process.env.PEDALA_USER2; delete process.env.PEDALA_PASSWORD2;
    if(savedBlob === undefined) delete process.env.BLOB_READ_WRITE_TOKEN; else process.env.BLOB_READ_WRITE_TOKEN = savedBlob;
  }
}));

await test("docker server: malformed JSON returns 400 and keeps serving", () => withServer(async base => {
  const cookie = await login(base);
  const r = await fetch(base + "/api/sync", { method: "POST", headers: { cookie, "content-type": "application/json" }, body: "{" });
  assert.equal(r.status, 400); assert.deepEqual(await r.json(), { error: "Invalid JSON" });
  assert.equal((await fetch(base + "/manifest.webmanifest")).status, 200);
}));

await test("docker server: api youtube reports system key status", () => withServer(async base => {
  const saved = process.env.YOUTUBE_API_KEY;
  try{
    const cookie = await login(base);
    process.env.YOUTUBE_API_KEY = "AIzaSERVER";
    const on = await fetch(base + "/api/youtube", { headers: { cookie } });
    assert.equal(on.status, 200); const body = await on.text();
    assert.deepEqual(JSON.parse(body), { serverKey: true }); assert.doesNotMatch(body, /AIzaSERVER/);
    delete process.env.YOUTUBE_API_KEY;
    const off = await fetch(base + "/api/youtube", { headers: { cookie } });
    assert.equal(off.status, 200); assert.deepEqual(await off.json(), { serverKey: false });
  } finally{ if(saved === undefined) delete process.env.YOUTUBE_API_KEY; else process.env.YOUTUBE_API_KEY = saved; }
}));

await test("docker server: start binds 0.0.0.0 and honors PORT", async () => {
  const saved = process.env.PORT; process.env.PORT = "0";
  let s;
  try{
    s = await start();
    assert.ok(s.port > 0); assert.equal(s.url, "http://localhost:" + s.port);
    assert.equal((await fetch(s.url + "/manifest.webmanifest")).status, 200);
  } finally{ if(s) await s.close(); if(saved === undefined) delete process.env.PORT; else process.env.PORT = saved; }
});

for(const [s, n, e] of results) console.log(`${s === "ok" ? "✓" : "✗"} ${n}${e ? "\n    " + e.message : ""}`);
const failed = results.filter(r => r[0] !== "ok").length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
})();
