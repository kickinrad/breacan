// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// A local npm registry for trying the packages before they are on npm. It runs Verdaccio on localhost with no
// account, publishes every workspace package to it from its packed tarball, and proxies every other package to npm
// for reading. It never publishes to npm: the packages are published to this registry's URL only.
//
//   bun scripts/local-registry.mjs   starts one, prints the environment that points bun at it, and runs until Ctrl-C.
//
// A test imports `startRegistry` for the same flow. A package that is still a stub, with no entry point yet, is
// published with an addon that has no parts, so a project can install and wire it, though it builds nothing.
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dir, "..");

// What each stub can't build until its task lands.
export const STUBS = {
  "@breacan/studio": "the studio command and its page",
  "@breacan/design-md": "DESIGN.md",
  "@breacan/tailwind": "the Tailwind stylesheet",
};

/** The registry a `bun publish --dry-run` reports it would publish to. */
export const destinationOf = (output) => output.match(/^Registry: (\S+)/m)?.[1];

/** Refuses any destination but this machine: localhost or 127.0.0.1. */
export const assertLocal = (destination) => {
  let host;
  try { host = new URL(destination).hostname; } catch { /* a missing or unreadable destination is refused below */ }
  if (host !== "127.0.0.1" && host !== "localhost") throw new Error(`refusing to publish to ${destination ?? "an unknown registry"}; only http://localhost or http://127.0.0.1 is allowed`);
};

// The environment a bun process runs in here: no inherited registry, scope, token or config. Only this registry is
// known, through the explicit HOME and the bunfig.toml in it.
const isolated = (home, url) => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(bun_config_|npm_config_|node_auth_token|npm_token)/i.test(key)));
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, ".config"), BUN_CONFIG_REGISTRY: url };
};

const run = (cmd, options) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync(cmd, options);
  if (exitCode !== 0) throw new Error(`${cmd.join(" ")} failed:\n${stdout}${stderr}`.trimEnd());
};

const freePort = () => {
  const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response() });
  const { port } = server;
  server.stop(true);
  return port;
};

/** Starts the registry and publishes the workspace packages to it. Returns its URL, the environment for a process that installs from it, and `stop`. */
export const startRegistry = async () => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-registry-"));
  const port = freePort();
  const url = `http://127.0.0.1:${port}/`;
  writeFileSync(join(dir, "config.yaml"), `storage: ${dir}/storage
auth:
  htpasswd:
    file: ${dir}/htpasswd
    max_users: 10
uplinks:
  npmjs:
    url: https://registry.npmjs.org/
packages:
  breacan:
    access: $all
    publish: $authenticated
  '@breacan/*':
    access: $all
    publish: $authenticated
  '**':
    access: $all
    proxy: npmjs
log: { type: stdout, format: pretty, level: warn }
`);
  const home = join(dir, "home");
  mkdirSync(home);
  const log = join(dir, "verdaccio.log");
  const server = Bun.spawn(["bunx", "--bun", "verdaccio", "--config", join(dir, "config.yaml"), "--listen", `127.0.0.1:${port}`], { cwd: dir, stdout: Bun.file(log), stderr: Bun.file(log) });
  const stop = () => { server.kill(); rmSync(dir, { recursive: true, force: true }); };
  try {
    // The first run downloads Verdaccio.
    for (let waited = 0; ; waited++) {
      if (await fetch(`${url}-/ping`).then((response) => response.ok, () => false)) break;
      if (server.exitCode !== null || waited > 120) throw new Error(`the registry did not start; see ${log}`);
      await Bun.sleep(1000);
    }
    const created = await fetch(`${url}-/user/org.couchdb.user:local`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "local", password: "local-password", email: "local@localhost", type: "user" }),
    });
    const { token } = await created.json();
    // Bun reads this before any other config, so the @breacan scope is this registry and no other.
    writeFileSync(join(home, ".bunfig.toml"), `[install]\nregistry = "${url}"\n\n[install.scopes]\n"@breacan" = { url = "${url}", token = "${token}" }\n`);
    const env = isolated(home, url);

    for (const folder of readdirSync(join(root, "packages"))) {
      const tarballs = join(dir, "tarballs", folder);
      mkdirSync(tarballs, { recursive: true });
      run(["bun", "pm", "pack", "--destination", tarballs, "--quiet"], { cwd: join(root, "packages", folder) });
      const [tarball] = readdirSync(tarballs);
      const pack = join(dir, "packages", folder);
      mkdirSync(pack, { recursive: true });
      run(["tar", "-xzf", join(tarballs, tarball), "-C", pack, "--strip-components=1"]);
      // Published to this registry: not private, and without the provenance statement bun can't make.
      const file = join(pack, "package.json");
      const manifest = await Bun.file(file).json();
      delete manifest.private;
      delete manifest.publishConfig?.provenance;
      if (!manifest.exports && !manifest.main) {
        writeFileSync(join(pack, "index.mjs"), `export default { name: ${JSON.stringify(manifest.name)}, contract: 1, parts: [] };\n`);
        manifest.exports = "./index.mjs";
      }
      writeFileSync(file, JSON.stringify(manifest, null, 2));
      writeFileSync(join(pack, ".npmrc"), `//127.0.0.1:${port}/:_authToken=${token}\n`);
      writeFileSync(join(pack, "bunfig.toml"), `[install]\nregistry = "${url}"\n\n[install.scopes]\n"@breacan" = { url = "${url}", token = "${token}" }\n`);
      const dry = Bun.spawnSync(["bun", "publish", "--dry-run"], { cwd: pack, env });
      assertLocal(destinationOf(`${dry.stdout}${dry.stderr}`));
      run(["bun", "publish"], { cwd: pack, env });
    }
  } catch (error) {
    stop();
    throw error;
  }
  // The cache is the registry's own, so a package republished at the same version is not served stale from bun's.
  return { url, env: { ...isolated(home, url), BUN_INSTALL_CACHE_DIR: join(dir, "cache") }, stop };
};

if (import.meta.main) {
  const { url, env, stop } = await startRegistry();
  console.log(`registry: ${url}`);
  console.log(`stubs, published with no parts: ${Object.entries(STUBS).map(([name, builds]) => `${name} (cannot build ${builds})`).join(", ")}`);
  for (const [key, value] of Object.entries(env)) console.log(`export ${key}=${value}`);
  console.log("running until Ctrl-C");
  process.on("SIGINT", () => { stop(); process.exit(0); });
  await new Promise(() => {});
}
