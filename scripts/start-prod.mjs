import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");
const serverEntry = path.join(projectRoot, "server.ts");

const require = createRequire(import.meta.url);
const tsxCliPath = require.resolve("tsx/cli");

const childEnv = {
  ...process.env,
  NODE_ENV: "production",
};

const extraArgs = process.argv.slice(2);
const child = spawn(process.execPath, [tsxCliPath, serverEntry, ...extraArgs], {
  cwd: projectRoot,
  env: childEnv,
  stdio: "inherit",
  shell: false,
});

const forwardSignal = (signal) => {
  if (!child.killed) {
    try {
      child.kill(signal);
    } catch {
      // Child already exited
    }
  }
};

process.once("SIGINT", () => forwardSignal("SIGINT"));
process.once("SIGTERM", () => forwardSignal("SIGTERM"));

child.on("error", (err) => {
  console.error("Failed to launch production server:", err instanceof Error ? err.message : err);
  process.exit(1);
});

child.on("exit", (code, signal) => {
  if (signal) {
    process.exit(1);
  }
  process.exit(typeof code === "number" ? code : 0);
});
