import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";

process.env.JOB_ENGINE_LOCAL = "1";
process.env.JOB_ENGINE_HOST = "127.0.0.1";

const { version } = await Bun.file(import.meta.dir + "/local_app/package.json").json();
const instance = createHash("sha256").update(realpathSync(import.meta.dir))
  .update("\0").update(process.env.JOB_ENGINE_DB_PATH || "").digest("hex");
process.env.JOB_ENGINE_INSTANCE = instance;

const preferredPort = Number(process.env.JOB_ENGINE_PORT || 3211);
if (!Number.isInteger(preferredPort) || preferredPort < 0 || preferredPort > 65535) {
  throw new Error("Choose a valid local port.");
}
const ports = preferredPort === 0 ? [0] : Array.from(
  { length: Math.min(15, 65536 - preferredPort) }, (_, index) => preferredPort + index,
);

const running = await Promise.all(ports.filter(Boolean).map(async port => {
  const url = `http://127.0.0.1:${port}/`;
  try {
    const response = await fetch(url + "api/health", { signal: AbortSignal.timeout(750) });
    if (!response.ok) return null;
    const health = await response.json();
    return health.version === version && health.mode === "local" && health.instance === instance ? url : null;
  } catch {
    return null;
  }
}));

async function openDashboard(url: string) {
  console.log(`Co-op Search: ${url}`);
  if (process.env.JOB_ENGINE_NO_BROWSER === "1") return;
  const command = process.platform === "win32"
    ? [process.env.ComSpec || "cmd.exe", "/d", "/c", "start", "", url]
    : [process.platform === "darwin" ? "open" : "xdg-open", url];
  try {
    const opener = Bun.spawn(command, { stdout: "ignore", stderr: "ignore" });
    if (await opener.exited === 0) return;
  } catch { /* The printed address still works. */ }
  console.log("Open the address above in your browser.");
}

const existing = running.find(Boolean);
if (existing) {
  await openDashboard(existing);
} else {
  const { startServer } = await import("./local_app/server.ts");
  for (const port of new Set([...ports, 0])) {
    try {
      const server = startServer(port);
      await openDashboard(server.url.href);
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EADDRINUSE" || port === 0) throw error;
    }
  }
}
