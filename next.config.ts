import os from "node:os";
import type { NextConfig } from "next";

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

const nextConfig: NextConfig = {
  serverExternalPackages: ["yahoo-finance2"],
  allowedDevOrigins: localDevOrigins(),
};

export default nextConfig;
