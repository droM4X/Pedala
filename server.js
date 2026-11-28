// Production server for the Docker image. It reuses the Vercel middleware for login and the api/*.js
// functions untouched; the container speaks plain HTTP and TLS is terminated by the host's proxy.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { createRemote } = require("./lib/remote.js");
const API = {
  intervals: require("./api/intervals.js"), youtube: require("./api/youtube.js"), sync: require("./api/sync.js"),
  coach: require("./api/coach.js"), models: require("./api/models.js")
};

const ROOT = __dirname;
const TYPES = { ".png": "image/png", ".js": "text/javascript", ".json": "application/json",
  ".webmanifest": "application/manifest+json", ".html": "text/html; charset=utf-8" };
const PUBLIC_FILES = new Set(["index.html", "manifest.webmanifest", "sw.js", "gear.html", "i18n.js", "glossary.js", "qr.js"]);
const PUBLIC_DIRS = ["icons/", "lang/"];

function createServer({ root = ROOT, mw } = {}){
  const remote = createRemote();
  const server = http.createServer(async (req, res) => {
    res.status = c => { res.statusCode = c; return res; };
    res.json = o => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(o)); return res; };
    const u = new URL(req.url, "http://x");
    const pathname = u.pathname;

    // The relay reads its own request body, so hand it the untouched stream before buffering anything.
    if(/^\/__remote(\/|$)/.test(pathname) && remote.route(req, res)) return;

    const chunks = []; for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks).toString();

    // The phone page has no login session; everything else goes through the Vercel middleware.
    if(mw && !/^\/gear\.html$/.test(pathname)){
      const headers = {};
      for(const [k, v] of Object.entries(req.headers)) if(v !== undefined) headers[k] = Array.isArray(v) ? v.join(", ") : v;
      const init = { method: req.method, headers };
      if(!["GET", "HEAD"].includes(req.method)) init.body = raw;
      const out = await mw(new Request(u, init));
      if(out){
        res.statusCode = out.status;
        for(const [k, v] of out.headers) if(k.toLowerCase() !== "set-cookie") res.setHeader(k, v);
        for(const c of out.headers.getSetCookie()) res.appendHeader("set-cookie", c);
        res.end(Buffer.from(await out.arrayBuffer()));
        return;
      }
    }

    const apiName = pathname.match(/^\/api\/(\w+)/)?.[1];
    if(apiName){
      if(!API[apiName]){ res.statusCode = 404; return res.end("not found"); }
      if((req.headers["content-type"] || "").includes("json") && raw){
        try{ req.body = JSON.parse(raw); }
        catch{ res.statusCode = 400; return res.json({ error: "Invalid JSON" }); }
      }else req.body = raw;
      return API[apiName](req, res);
    }

    // Only the app's own assets are public: a client may normalize %2e%2e before it reaches us,
    // so an allowlist is the reliable way to keep configuration files out of the image's responses.
    let decoded = null;
    try{ decoded = decodeURIComponent(req.url.split("?")[0]); }catch{}
    const rel = decoded ? decoded.replace(/^\//, "") : "";
    const allowed = rel && !rel.split("/").includes("..") &&
      (PUBLIC_FILES.has(rel) || PUBLIC_DIRS.some(d => rel.startsWith(d)));
    const file = allowed ? path.join(root, rel) : path.join(root, "index.html");
    if(file.startsWith(root + path.sep) && !file.includes("node_modules") && fs.existsSync(file) && fs.statSync(file).isFile()){
      res.setHeader("content-type", TYPES[path.extname(file)] || "application/octet-stream");
      res.end(fs.readFileSync(file)); return;
    }
    res.setHeader("content-type", TYPES[".html"]);
    res.end(fs.readFileSync(path.join(root, "index.html")));
  });
  const close = server.close.bind(server);
  server.close = cb => { remote.close(); return close(cb); };
  return server;
}

async function start(port = Number(process.env.PORT) || 8765){
  const { default: mw } = await import("./middleware.js");
  const server = createServer({ mw });
  await new Promise(resolve => server.listen(port, "0.0.0.0", resolve));
  const bound = server.address().port;
  return { url: "http://localhost:" + bound, port: bound, close: () => new Promise(resolve => server.close(resolve)) };
}

if(require.main === module) start().then(s => console.log("Pedala on " + s.url + " (HTTP; TLS terminates at the reverse proxy)"));

module.exports = { createServer, start };
