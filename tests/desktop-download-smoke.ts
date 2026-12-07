import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

const [, , bundle, version] = process.argv;
const temporary = await mkdtemp(join(tmpdir(), "coop-desktop-"));
const windows = process.platform === "win32";
const command = process.env.ComSpec || "cmd.exe";
const env = {
  ...process.env,
  PATH: windows ? join(process.env.SystemRoot!, "System32") : "/usr/bin:/bin",
  JOB_ENGINE_NO_BROWSER: "1",
  JOB_ENGINE_DB_PATH: join(temporary, "profile.sqlite"),
};
const launcher = windows ? [command, "/d", "/c", "Start Co-op Search.cmd"] : ["/bin/bash", "Start Co-op Search.sh"];
const older = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch: () => Response.json({ version: "old", mode: "local" }),
});
Object.assign(env, { JOB_ENGINE_PORT: String(older.port) });
let app: ReturnType<typeof Bun.spawn> | undefined;
try {
  assert.equal(Bun.which("bun", { PATH: env.PATH }), null);
  if (process.platform === "linux") {
    Object.assign(env, { XDG_DATA_HOME: join(temporary, "user data"), XDG_BIN_HOME: join(temporary, "user bin") });
    const install = Bun.spawnSync(["/bin/bash", "install-linux.sh"], { cwd: join(bundle, "App"), env });
    assert.equal(install.exitCode, 0, install.stderr.toString());
    const entry = await readFile(join(env.XDG_DATA_HOME, "applications", "coop-search.desktop"), "utf8");
    assert.ok(entry.includes(join(env.XDG_BIN_HOME, "coop-search")));
    assert.match(entry, /^Name=Co-op Search$/m);
    launcher.splice(0, launcher.length, join(env.XDG_BIN_HOME, "coop-search"));
  }

  app = Bun.spawn(launcher, { cwd: bundle, env, stdout: "pipe", stderr: "inherit" });
  let url = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    await Bun.sleep(100);
    assert.equal(app.exitCode, null, "Launcher exited before starting the app");
    for (let port = older.port + 1; port <= Math.min(older.port + 14, 65535); port++) {
      const base = `http://127.0.0.1:${port}`;
      const health = await fetch(base + "/api/health", { signal: AbortSignal.timeout(100) })
        .then(response => response.json()).catch(() => null);
      if (health?.version === version && health.mode === "local" && health.accounts === false) {
        url = base;
        break;
      }
    }
    if (url) break;
  }
  assert.ok(url, "Extracted launcher should start with its bundled Bun while an old app occupies the preferred port");
  assert.match(await fetch(url).then(response => response.text()), /Co-op Search/);
  const second = Bun.spawnSync(launcher, { cwd: bundle, env, timeout: 7000 });
  assert.equal(second.exitCode, 0, second.stderr.toString());
  assert.ok(second.stdout.toString().includes(url));
  console.log("Extracted launcher served the dashboard without system Bun, skipped an old instance, and reused its own address.");
} finally {
  if (app) {
    if (windows) Bun.spawnSync(["taskkill.exe", "/PID", String(app.pid), "/T", "/F"]);
    else app.kill();
    await app.exited;
  }
  older.stop(true);
  for (let retries = 8; ; retries--) {
    try {
      await rm(temporary, { recursive: true, force: true });
      break;
    } catch (error) {
      if (!retries || !["EBUSY", "EPERM", "ENOTEMPTY"].includes((error as NodeJS.ErrnoException).code || "")) throw error;
      await Bun.sleep(250);
    }
  }
}
