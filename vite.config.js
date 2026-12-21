import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

const basePath = process.env.VITE_BASE_PATH || '/livy-ui/';
const baseNoSlash = basePath.length > 1 && basePath.endsWith('/') ? basePath.slice(0, -1) : null;

const redirectBaseNoSlash = () => ({
  name: "redirect-base-no-slash",
  configureServer(server) {
    if (!baseNoSlash) return;
    server.middlewares.use((req, res, next) => {
      if (req.url === baseNoSlash || req.url?.startsWith(`${baseNoSlash}?`)) {
        const suffix = req.url.slice(baseNoSlash.length);
        res.writeHead(302, { Location: `${basePath}${suffix}` });
        res.end();
        return;
      }
      next();
    });
  },
  configurePreviewServer(server) {
    if (!baseNoSlash) return;
    server.middlewares.use((req, res, next) => {
      if (req.url === baseNoSlash || req.url?.startsWith(`${baseNoSlash}?`)) {
        const suffix = req.url.slice(baseNoSlash.length);
        res.writeHead(302, { Location: `${basePath}${suffix}` });
        res.end();
        return;
      }
      next();
    });
  },
});

export default defineConfig({
  base: basePath,
  server: {
    host: true, 
  },
  plugins: [
    redirectBaseNoSlash(),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: [
        "favicon.svg",
        "favicon-32.png",
        "livy-ui.png",
        "robots.txt",
        "sitemap.xml",
        "pwa-192.png",
        "pwa-512.png",
        "startup.m4a"
      ],
      workbox: {
        maximumFileSizeToCacheInBytes: 15 * 1024 * 1024, // 15 MB
        globIgnores: [
          "**/*.wasm",
          "assets/elk-*.js",
          "assets/cynefin-*.js",
          "assets/cytoscape*.js",
          "assets/usecaseDiagram-*.js",
          "assets/architectureDiagram-*.js",
          "assets/katex-*.js",
          "assets/xlsx-*.js",
          "assets/monaco-*.js",
          "assets/SparkSqlParser-*.js",
          "assets/HiveSqlParser-*.js",
          "assets/MySqlParser-*.js",
          "assets/PostgreSqlParser-*.js",
        ],
        runtimeCaching: [
          {
            urlPattern: /\.wasm$/i,
            handler: "CacheFirst",
            options: {
              cacheName: "duckdb-wasm-cache",
              expiration: {
                maxEntries: 6,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: /\/assets\/(elk|cynefin|cytoscape|usecaseDiagram|architectureDiagram|katex|xlsx|monaco|.*SqlParser)-.*\.js$/i,
            handler: "CacheFirst",
            options: {
              cacheName: "livy-lazy-chunks-cache",
              expiration: {
                maxEntries: 30,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
      manifest: {
        name: "Livy UI — SQL Studio & Declarative BI Dashboards",
        short_name: "Livy UI",
        description: "Browser SQL Studio & declarative BI dashboards for Apache Spark, Apache Doris, and DuckDB-Wasm.",
        theme_color: "#0f172a",
        background_color: "#0f172a",
        display: "standalone",
        orientation: "any",
        scope: basePath,
        start_url: basePath,
        categories: ["developer", "productivity", "utilities", "business"],
        icons: [
          {
            src: "pwa-192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "pwa-192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "maskable",
          },
          {
            src: "pwa-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "pwa-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
          {
            src: "favicon.svg",
            sizes: "any",
            type: "image/svg+xml",
            purpose: "any maskable",
          },
        ],
        shortcuts: [
          {
            name: "New Spark Query",
            short_name: "Spark Query",
            description: "Open a new Spark SQL editor tab",
            url: `${basePath}?engine=spark`,
            icons: [{ src: "pwa-192.png", sizes: "192x192" }],
          },
          {
            name: "New Doris Query",
            short_name: "Doris Query",
            description: "Open a new Apache Doris SQL editor tab",
            url: `${basePath}?engine=doris`,
            icons: [{ src: "pwa-192.png", sizes: "192x192" }],
          },
          {
            name: "New DuckDB Query",
            short_name: "DuckDB Query",
            description: "Open an in-browser DuckDB SQL editor tab",
            url: `${basePath}?engine=duckdb`,
            icons: [{ src: "pwa-192.png", sizes: "192x192" }],
          },
          {
            name: "AI Copilot",
            short_name: "Copilot",
            description: "Launch AI Copilot assistant",
            url: `${basePath}?chat=open`,
            icons: [{ src: "pwa-192.png", sizes: "192x192" }],
          },
        ],
      },
    }),
  ],
  build: {
    chunkSizeWarningLimit: 5000,
    rollupOptions: {
      output: {
        manualChunks: {
          "monaco": ["monaco-editor"],
        },
      },
    },
  },
});
