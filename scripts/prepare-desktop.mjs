/**
 * Copy Next standalone output into Electron extraResources (app-server).
 */
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const standalone = path.join(root, ".next", "standalone");
const out = path.join(root, "desktop-dist");

if (!existsSync(path.join(standalone, "server.js"))) {
  console.error("prepare-desktop: .next/standalone/server.js 없음. 먼저 next build 하세요.");
  process.exit(1);
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(standalone, out, { recursive: true });

const staticSrc = path.join(root, ".next", "static");
const staticDest = path.join(out, ".next", "static");
mkdirSync(path.dirname(staticDest), { recursive: true });
cpSync(staticSrc, staticDest, { recursive: true });

cpSync(path.join(root, "public"), path.join(out, "public"), { recursive: true });
cpSync(path.join(root, "migrations"), path.join(out, "migrations"), {
  recursive: true,
});

console.log("prepare-desktop: desktop-dist ready");
