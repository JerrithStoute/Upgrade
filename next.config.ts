import type { NextConfig } from "next";
import { securityHeaders } from "./src/lib/security-headers";

const nextConfig: NextConfig = {
  agentRules: false,
  // (The plan-reading AI on the server: native code and pdf.js, loaded as they are — src/lib/ai-read.)
  serverExternalPackages: ["@prisma/client", "bcryptjs", "onnxruntime-node", "@napi-rs/canvas", "pdfjs-dist"],
  // Don't announce what the server runs on.
  poweredByHeader: false,
  // Local copy only: another computer on the home network can open it at this PC's address (Plan Lab labeling).
  allowedDevOrigins: ["192.168.1.7"],
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders(process.env.NODE_ENV === "production") }];
  },
  // The lists and templates moved from Settings to the Catalog (2026-10-30): old bookmarks and links still land.
  async redirects() {
    return ["items", "doors", "windows", "member-sizes", "span-tables", "takeoff-templates", "estimate-templates", "schedule-templates"].flatMap((p) => [
      { source: `/settings/${p}`, destination: `/catalog/${p}`, permanent: false },
      { source: `/settings/${p}/:rest*`, destination: `/catalog/${p}/:rest*`, permanent: false },
    ]).concat([
      // Vendors moved to the Directory (Subs & vendors).
      { source: "/settings/vendors", destination: "/vendors", permanent: false },
      { source: "/settings/vendors/:rest*", destination: "/vendors/:rest*", permanent: false },
      { source: "/vendor/insurance", destination: "/vendor/paperwork", permanent: false },
      // Your team moved to the Directory; what was left in Settings is Security.
      { source: "/settings/team", destination: "/team", permanent: false },
    ]);
  },
  experimental: {
    // Takeoff plan sets can be up to 100 MB (other uploads stay at 25 MB, see src/lib/uploads.ts).
    serverActions: { bodySizeLimit: "110mb" },
    // The login proxy buffers request bodies; without this, uploads over 10 MB are cut off.
    proxyClientMaxBodySize: "110mb",
  },
};

export default nextConfig;
