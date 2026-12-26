import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const ROOT = process.cwd();
const API_DIR = path.join(ROOT, "src", "app", "api");
const API_BACKUP = path.join(ROOT, ".next-pages-api-backup");
const OUT_DIR = path.join(ROOT, "out");
const skipData = process.argv.includes("--skip-data");
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "/Alpha_Desk";

function run(cmd, env = {}) {
  execSync(cmd, {
    cwd: ROOT,
    stdio: "inherit",
    env: { ...process.env, ...env },
  });
}

if (!skipData) {
  console.log("Step 1/3: Generating static market data snapshots...");
  try {
    run("npx tsx scripts/generate-static-data.ts");
  } catch (err) {
    console.warn("Warning: Static data refresh exited with error, continuing with existing snapshots.");
  }
}

let movedApi = false;
try {
  // Clean previous .next types/cache so removed API routes don't linger in generated type stubs
  fs.rmSync(path.join(ROOT, ".next"), { recursive: true, force: true });
  fs.rmSync(OUT_DIR, { recursive: true, force: true });

  if (fs.existsSync(API_BACKUP)) {
    fs.rmSync(API_BACKUP, { recursive: true, force: true });
  }
  if (fs.existsSync(API_DIR)) {
    console.log("Step 2/3: Temporarily excluding server-only src/app/api for static export...");
    fs.renameSync(API_DIR, API_BACKUP);
    movedApi = true;
  }

  console.log(`Step 3/3: Running static Next.js export (basePath="${basePath}")...`);
  run("npx next build", {
    NEXT_PUBLIC_STATIC_EXPORT: "1",
    NEXT_PUBLIC_BASE_PATH: basePath,
  });

  // Add .nojekyll so GitHub Pages serves _next/ static assets
  fs.writeFileSync(path.join(OUT_DIR, ".nojekyll"), "", "utf8");
  console.log("GitHub Pages static bundle ready in ./out");
} finally {
  if (movedApi && fs.existsSync(API_BACKUP)) {
    fs.renameSync(API_BACKUP, API_DIR);
    console.log("Restored src/app/api.");
  }
}
