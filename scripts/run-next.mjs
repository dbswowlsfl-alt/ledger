import { spawn } from "node:child_process";

const mode = process.argv[2] ?? "dev";
const env = { ...process.env };
delete env.DATABASE_URL;

env.LEDGER_DATA_DIR = env.LEDGER_DATA_DIR || ".data/pglite";
if (mode.startsWith("desktop")) {
  env.LEDGER_DESKTOP = "1";
}

const nextArgs =
  mode === "start" || mode === "desktop-start"
    ? ["start", "-H", "127.0.0.1", "-p", "3851"]
    : ["dev", "-H", "127.0.0.1", "-p", "3851"];

if (mode === "dev" || mode === "start") {
  nextArgs[2] = "localhost";
}

const child = spawn("npx", ["next", ...nextArgs], {
  stdio: "inherit",
  env,
  shell: true,
});

child.on("exit", (code) => {
  process.exit(code ?? 0);
});
