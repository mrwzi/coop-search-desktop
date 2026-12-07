import { test, expect } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("public accounts keep profiles private and support the full account lifecycle", async () => {
  const directory = mkdtempSync(join(tmpdir(), "coop-auth-"));
  const port = 36000 + Math.floor(Math.random() * 10000);
  const origin = `http://127.0.0.1:${port}`;
  const spawnServer = () => Bun.spawn([process.execPath, "run", join(import.meta.dir, "server.ts")], {
    cwd: join(import.meta.dir, ".."),
    env: { ...process.env, JOB_ENGINE_PUBLIC: "1", JOB_ENGINE_PORT: String(port), JOB_ENGINE_DB_PATH: join(directory, "accounts.sqlite") },
    stdout: "ignore", stderr: "pipe",
  });
  let child = spawnServer();
  async function call(path: string, method = "GET", data?: unknown, cookie = "") {
    const response = await fetch(origin + path, {
      method,
      headers: { ...(method === "GET" ? {} : { Origin: origin, "Content-Type": "application/json" }), ...(cookie ? { Cookie: cookie } : {}) },
      ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    });
    return { status: response.status, data: await response.json(), cookie: response.headers.get("set-cookie")?.split(";")[0] || "" };
  }
  try {
    const waitUntilReady = async () => {
      for (let i = 0; i < 60; i++) {
        try { if ((await call("/api/health")).status === 200) return; } catch {}
        await Bun.sleep(100);
      }
      throw new Error("Test server did not start.");
    };
    await waitUntilReady();
    expect((await call("/api/profile")).status).toBe(401);
    const one = await call("/api/auth/signup", "POST", { email: "ONE@example.com", password: "this is a long password 1" });
    expect(one.status).toBe(201);
    expect(one.data.account.email).toBe("one@example.com");
    expect(one.data.recoveryCode).toHaveLength(48);
    expect(one.cookie).toStartWith("coop_session=");
    const two = await call("/api/auth/signup", "POST", { email: "two@example.com", password: "this is a long password 2" });
    expect(two.status).toBe(201);
    expect((await call("/api/profile", "GET", undefined, two.cookie)).data.profileRequired).toBe(true);
    const saved = await call("/api/profile", "PUT", { name: "Person One", location: "Waterloo, Ontario, Canada", targetRoles: ["operations analyst"], profileText: "Private experience" }, one.cookie);
    expect(saved.status).toBe(200);
    expect((await call("/api/profile", "GET", undefined, one.cookie)).data.name).toBe("Person One");
    expect((await call("/api/profile", "GET", undefined, two.cookie)).data.profileRequired).toBe(true);
    expect((await call("/api/match?term=bad", "POST", { profile: { targetRoles: ["spoofed"] } }, two.cookie)).data.error).toBe("Add a profile to search across your career paths, or use General jobs with a role or skill.");
    const crossOrigin = await fetch(origin + "/api/profile", { method: "PUT", headers: { Origin: "https://example.com", Cookie: one.cookie, "Content-Type": "application/json" }, body: JSON.stringify({ targetRoles: ["x"] }) });
    expect(crossOrigin.status).toBe(403);
    expect((await call("/api/auth/login", "POST", { email: "one@example.com", password: "wrong password" })).status).toBe(401);
    expect((await call("/api/auth/logout", "POST", undefined, one.cookie)).status).toBe(200);
    expect((await call("/api/profile", "GET", undefined, one.cookie)).status).toBe(401);
    const login = await call("/api/auth/login", "POST", { email: "one@example.com", password: "this is a long password 1" });
    expect(login.status).toBe(200);
    expect((await call("/api/profile", "GET", undefined, login.cookie)).data.name).toBe("Person One");
    expect((await call("/api/auth/password", "POST", { currentPassword: "this is a long password 1", newPassword: "this is a new long password" }, login.cookie)).status).toBe(200);
    expect((await call("/api/profile", "GET", undefined, login.cookie)).status).toBe(401);
    expect((await call("/api/auth/login", "POST", { email: "one@example.com", password: "this is a new long password" })).status).toBe(200);
    const recovered = await call("/api/auth/recover", "POST", { email: "one@example.com", recoveryCode: one.data.recoveryCode, newPassword: "recovered long password" });
    expect(recovered.status).toBe(200);
    expect(recovered.data.recoveryCode).not.toBe(one.data.recoveryCode);
    const afterRecovery = await call("/api/auth/login", "POST", { email: "one@example.com", password: "recovered long password" });
    expect(afterRecovery.status).toBe(200);
    expect((await call("/api/auth/account", "DELETE", { password: "recovered long password" }, afterRecovery.cookie)).status).toBe(200);
    expect((await call("/api/profile", "GET", undefined, afterRecovery.cookie)).status).toBe(401);
    expect((await call("/api/auth/login", "POST", { email: "one@example.com", password: "recovered long password" })).status).toBe(401);
    const rotated = await call("/api/auth/recovery-code", "POST", { password: "this is a long password 2" }, two.cookie);
    expect(rotated.status).toBe(200);
    expect(rotated.data.recoveryCode).not.toBe(two.data.recoveryCode);
    expect((await call("/api/profile", "PUT", { name: "Person Two", location: "Toronto, Ontario, Canada", targetRoles: ["IT support"] }, two.cookie)).status).toBe(200);
    child.kill();
    await child.exited;
    child = spawnServer();
    await waitUntilReady();
    const afterRestart = await call("/api/auth/login", "POST", { email: "two@example.com", password: "this is a long password 2" });
    expect(afterRestart.status).toBe(200);
    expect((await call("/api/profile", "GET", undefined, afterRestart.cookie)).data.name).toBe("Person Two");
  } finally {
    child.kill();
    await child.exited;
    rmSync(directory, { recursive: true, force: true });
  }
}, 30000);
