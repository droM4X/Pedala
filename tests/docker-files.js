// Structural checks for the Docker packaging files (no Docker daemon needed here).
// The real image is verified with docker build/run on a Docker host.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const read = name => fs.readFileSync(path.join(ROOT, name), "utf8");
const dockerfile = read("Dockerfile"), ignore = read(".dockerignore"), compose = read("docker-compose.yml");
const pkg = JSON.parse(read("package.json"));

for(const token of ["node:22-alpine", "npm ci --omit=dev", "EXPOSE 8765", 'CMD ["node", "server.js"]'])
  assert.ok(dockerfile.includes(token), `Dockerfile: ${token}`);
for(const path of ["index.html", "i18n.js", "glossary.js", "qr.js", "sw.js", "manifest.webmanifest", "remote.html", "latest.json",
  "lang/", "icons/", "lib/", "api/", "middleware.js", "server.js", "package.json", "package-lock.json"])
  assert.ok(dockerfile.includes(path), `Dockerfile copy: ${path}`);
assert.doesNotMatch(dockerfile, /\bprivileged\b|\/dev\//);

for(const entry of ["node_modules", ".git", ".env*", "tests", "docs", ".vercel", ".worktrees", "bun.lock"])
  assert.ok(ignore.split(/\r?\n/).includes(entry), `.dockerignore: ${entry}`);

for(const token of ["8765:8765", "PEDALA_PASSWORD", "BLOB_READ_WRITE_TOKEN", "healthcheck:",
  "wget --no-verbose --tries=1 --spider", "start_period: 60s", "timeout: 3s", "interval: 30s",
  "retries: 3", "HEALTHCHECK_URL"])
  assert.ok(compose.includes(token), `compose: ${token}`);
assert.doesNotMatch(compose, /privileged|devices:/);
assert.match(pkg.scripts["test:docker"], /tests\/docker-server\.js/);
assert.match(pkg.scripts["test:docker"], /tests\/docker-files\.js/);

const doc = read("docs/docker.md"), readme = read("README.md");
for(const token of ["docker build -t pedala .", "docker compose up -d", "PEDALA_PASSWORD",
  "reverse_proxy 127.0.0.1:8765", "https://", "Chrome", "#enable-web-bluetooth-new-permissions-backend",
  "/remote.html", "/__remote", "linux/arm64"])
  assert.ok(doc.includes(token), `docs/docker.md: ${token}`);
assert.match(readme, /docs\/docker\.md/);

const workflowPath = path.join(ROOT, ".github/workflows/docker-image.yml");
const workflow = fs.existsSync(workflowPath) ? fs.readFileSync(workflowPath, "utf8") : "";
for(const token of ["release:", "published", "docker/setup-qemu-action@v3", "docker/setup-buildx-action@v3",
  "docker/login-action@v3", "docker/build-push-action@v6", "registry: ghcr.io", "secrets.GITHUB_TOKEN",
  "packages: write", "platforms: linux/amd64,linux/arm64", "push: true", "ghcr.io/", "IMAGE_NAME"])
  assert.ok(workflow.includes(token), `workflow: ${token}`);
assert.ok(workflow.includes("${{ github.repository }}"), "workflow lowercases the repository name");
assert.ok(workflow.includes("[:upper:]") && workflow.includes("[:lower:]"), "workflow lowercases GHCR image name");
assert.doesNotMatch(workflow, /branches:\s*\[main\]/);
for(const token of ["workflow_dispatch", "github.event_name", "sha-", "GITHUB_OUTPUT"])
  assert.ok(workflow.includes(token), `manual dispatch: ${token}`);
// One workflow: publish latest.json first, then feed that exact file into the image build.
for(const token of ["needs: publish-latest", "actions/upload-artifact@v4", "actions/download-artifact@v4", "name: latest-json", "always()"])
  assert.ok(workflow.includes(token), `latest.json before the image build: ${token}`);
assert.equal(fs.existsSync(path.join(ROOT, ".github/workflows/latest-json.yml")), false,
  "the version publish job must live in docker-image.yml, not in a parallel workflow");

console.log("docker packaging: ok");
