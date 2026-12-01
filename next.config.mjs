/** @type {import('next').NextConfig} */
const nextConfig = {
  // Native/Node-only packages stay external to the server bundle.
  // shell-bson-parser starts a worker thread from its own file, so it must not be bundled.
  serverExternalPackages: ["mongodb", "mongodb-query-parser", "mongodb-schema", "@mongodb-js/shell-bson-parser"],
  poweredByHeader: false,
  // Hide the dev-mode "N" badge; it overlaps the sidebar footer.
  devIndicators: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
