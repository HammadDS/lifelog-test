import type { NextConfig } from "next";

const production = process.env.NODE_ENV === "production";

// Security headers on every response. Next.js still inlines some scripts, hence 'unsafe-inline' for scripts
// (a nonce-based CSP is the upgrade); dev mode also needs 'unsafe-eval' for fast refresh.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${production ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=(), payment=()" },
  ...(production ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }] : []),
];

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  output: "standalone", // the Docker image ships only what the server needs
  // Photos go through a Server Action; the browser shrinks them first, this leaves room for big ones.
  experimental: { serverActions: { bodySizeLimit: "9mb" } },
  poweredByHeader: false,
  // Dev only: your phone on Tailscale may load the dev server. Next blocks other hosts' dev requests (live reload).
  allowedDevOrigins: process.env.DEV_ORIGIN ? [process.env.DEV_ORIGIN] : [],
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
