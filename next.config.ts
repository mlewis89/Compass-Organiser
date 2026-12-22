import path from "node:path";
import { createRequire } from "node:module";
import type { NextConfig } from "next";

const require = createRequire(path.join(process.cwd(), "package.json"));
const refFindNodePolyfill = path.join(
  process.cwd(),
  "lib/polyfills/RefFindNode.js",
);
const reactDomShim = path.join(process.cwd(), "lib/polyfills/react-dom-client.ts");

// Report-only until Clerk and Next inline scripts are confirmed in production.
// Group logos are arbitrary https URLs. Fonts are self-hosted (@fontsource/lato);
// https: covers any remaining font hosts. Clerk and the PWA service worker need
// the script, frame, connect, and worker sources below.
const contentSecurityPolicyReportOnly = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data: https:",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self' 'unsafe-inline' https://*.clerk.accounts.dev https://*.clerk.com https://challenges.cloudflare.com",
  "connect-src 'self' https://*.clerk.accounts.dev https://*.clerk.com https://clerk-telemetry.com",
  "frame-src 'self' https://*.clerk.accounts.dev https://*.clerk.com https://challenges.cloudflare.com",
  "worker-src 'self' blob:",
].join("; ");

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
  {
    key: "Content-Security-Policy-Report-Only",
    value: contentSecurityPolicyReportOnly,
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {
    // Tree-shake the big UI/GraphQL barrels so each page ships less JS.
    optimizePackageImports: ["semantic-ui-react", "@apollo/client"],
  },
  transpilePackages: ["semantic-ui-react", "semantic-ui-css"],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        source: "/icons/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=604800" }],
      },
    ];
  },
  webpack: (config, { isServer, webpack }) => {
    config.module.rules.push({
      test: /semantic-ui-css[\\/]semantic\.min\.css$/,
      enforce: "pre",
      use: [{ loader: path.join(process.cwd(), "lib/build/strip-css-import-loader.js") }],
    });
    if (!isServer) {
      config.resolve.alias = {
        ...config.resolve.alias,
        // Must resolve to the real package path, not the "react-dom" alias (avoids a circular import).
        "react-dom-original": require.resolve("react-dom"),
        "react-dom$": reactDomShim,
      };

      config.plugins.push(
        new webpack.NormalModuleReplacementPlugin(
          /@fluentui\/react-component-ref\/dist\/es\/RefFindNode\.js$/,
          refFindNodePolyfill,
        ),
      );
    }
    return config;
  },
  async rewrites() {
    return [{ source: "/graphql", destination: "/api/graphql" }];
  },
};

export default nextConfig;
