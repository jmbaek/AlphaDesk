import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { NextConfig } from "next";

const isStaticExport = process.env.NEXT_PUBLIC_STATIC_EXPORT === "1";
const rawBasePath = (process.env.NEXT_PUBLIC_BASE_PATH || "").trim();
const basePath = rawBasePath && rawBasePath !== "/" ? rawBasePath.replace(/\/+$/, "") : "";

function localDevOrigins(): string[] {
  const origins = new Set<string>(["127.0.0.1", "localhost"]);
  try {
    for (const addresses of Object.values(os.networkInterfaces())) {
      for (const address of addresses ?? []) {
        if (String(address.family) === "IPv4" && address.address) {
          origins.add(address.address);
        }
      }
    }
  } catch {
    // launchd / restricted environments may not expose network interfaces
  }
  return [...origins];
}

function latestUniverseTraceFiles(): string[] {
  const includes = ["./data/store.json", "./data/universe/latest.json"];
  try {
    const pointerPath = path.join(process.cwd(), "data", "universe", "latest.json");
    const pointer = JSON.parse(fs.readFileSync(pointerPath, "utf8")) as { fileName?: string };
    if (pointer?.fileName) {
      includes.push(`./data/universe/${pointer.fileName}`);
    }
  } catch {
    // No bundled snapshot pointer found; runtime will fetch live
  }
  return includes;
}

const nextConfig: NextConfig = isStaticExport
  ? {
      output: "export",
      trailingSlash: true,
      ...(basePath ? { basePath } : {}),
      images: {
        unoptimized: true,
      },
    }
  : {
      serverExternalPackages: ["yahoo-finance2"],
      allowedDevOrigins: localDevOrigins(),
      // Keep Vercel serverless bundles well under the 250 MB limit by excluding
      // the 154 MB local disk cache and older daily universe snapshots.
      outputFileTracingExcludes: {
        "/*": [
          "./data/cache/**/*",
          "./data/universe/universe-*.json",
          "./public/static-data/**/*",
          "./app.log",
          "./out/**/*",
        ],
      },
      outputFileTracingIncludes: {
        "/api/**/*": latestUniverseTraceFiles(),
      },
    };

export default nextConfig;
