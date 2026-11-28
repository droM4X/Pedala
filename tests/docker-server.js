// Tests for the production server used by the Docker image: login bridge, static files, api and remote.
// Run: npm run test:docker
const assert = require("node:assert/strict");
const path = require("path");
const { pathToFileURL } = require("url");

const results = [];
async function test(name, fn){ try{ await fn(); results.push(["ok", name]); }catch(e){ results.push(["FAIL", name, e]); } }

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

process.env.PEDALA_USER = "rider"; process.env.PEDALA_PASSWORD = "Tajna-šifra 1";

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

await test("docker server: traversal and node_modules are not served", () => withServer(async base => {
  const cookie = await login(base);
  for(const p of ["/node_modules/@vercel/blob/package.json", "/%2e%2e/package.json"]){
    const r = await fetch(base + p, { headers: { cookie } }); const body = await r.text();
    assert.doesNotMatch(body, /"name"\s*:\s*"@vercel\/blob"/, p);
    assert.doesNotMatch(body, /"name"\s*:\s*"pedala"/, p);
    assert.match(body, /<!doctype html>/i, p);
  }
}));

for(const [s, n, e] of results) console.log(`${s === "ok" ? "✓" : "✗"} ${n}${e ? "\n    " + e.message : ""}`);
const failed = results.filter(r => r[0] !== "ok").length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
})();
