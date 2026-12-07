import { test, expect } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { version } from "./package.json";

test("local edition saves a profile without an account across restarts", async () => {
  const directory = mkdtempSync(join(tmpdir(), "coop-local-"));
  const port = 36000 + Math.floor(Math.random() * 10000);
  const origin = `http://127.0.0.1:${port}`;
  const spawnServer = () => Bun.spawn([process.execPath, "run", join(import.meta.dir, "server.ts")], {
    cwd: join(import.meta.dir, ".."),
    env: { ...process.env, JOB_ENGINE_LOCAL: "1", JOB_ENGINE_PUBLIC: "0", JOB_ENGINE_HOST: "127.0.0.1", JOB_ENGINE_PORT: String(port), JOB_ENGINE_DB_PATH: join(directory, "profile.sqlite") },
    stdout: "ignore", stderr: "pipe",
  });
  let child = spawnServer();
  async function call(path: string, method = "GET", data?: unknown, originHeader = origin) {
    const response = await fetch(origin + path, {
      method,
      headers: method === "GET" ? {} : { Origin: originHeader, "Content-Type": "application/json" },
      ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    });
    return { status: response.status, data: await response.json() };
  }
  const waitUntilReady = async () => {
    for (let i = 0; i < 60; i++) {
      try { if ((await call("/api/health")).status === 200) return; } catch {}
      await Bun.sleep(100);
    }
    throw new Error("Local engine did not start.");
  };
  try {
    await waitUntilReady();
    expect((await call("/api/health")).data).toMatchObject({ version, mode: "local", accounts: false });
    expect((await call("/api/auth/me")).data).toMatchObject({ localMode: true, account: { id: "local" } });
    expect((await call("/api/auth/signup", "POST", { email: "a@b.com", password: "password-password" })).status).toBe(404);
    expect((await call("/api/profile")).data.profileRequired).toBe(true);
    const profile = { name: "Local User", location: "Waterloo, Ontario, Canada", targetRoles: ["operations analyst"], skills: ["Excel"] };
    expect((await call("/api/profile", "PUT", profile)).status).toBe(200);
    expect((await call("/api/profile")).data.name).toBe("Local User");
    expect((await call("/api/match?watch=invalid", "POST", {})).status).toBe(400);
    expect((await call("/api/profile", "PUT", profile, "https://elsewhere.example")).status).toBe(403);
    child.kill();
    await child.exited;
    child = spawnServer();
    await waitUntilReady();
    expect((await call("/api/profile")).data.name).toBe("Local User");
  } finally {
    child.kill();
    await child.exited;
    rmSync(directory, { recursive: true, force: true });
  }
}, 30000);
