import os from "node:os";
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
    };

export default nextConfig;
