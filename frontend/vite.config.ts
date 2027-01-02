import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";

/*
 * Offline mode, part 2: a service worker keeps the app's own files, so Folio opens and reloads
 * without a connection. Some files are only needed now and then: one per highlighting language
 * and theme (hundreds), Shiki's WebAssembly engine (Folio uses the JavaScript one), and the emoji
 * names in ~30 languages besides English. Those are cached the first time they load instead.
 */
const lazyFiles = new Set<string>();
const LOAD_WHEN_USED = [
  /@shikijs[\\/](langs|themes)[\\/]/,
  /@shikijs[\\/]engine-oniguruma[\\/]|shiki[\\/]dist[\\/]wasm\.mjs$/,
  /@blocknote[\\/]core[\\/]dist[\\/](?!en-)[a-z]{2}(-[a-zA-Z]{2,4})?-[\w-]{8}\.js$/,
];

/** Notes the chunks made only of files that load when used. */
function findLoadWhenUsedChunks(): Plugin {
  return {
    name: "folio:find-load-when-used-chunks",
    apply: "build",
    generateBundle(_options, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type !== "chunk") continue;
        // Bundler helpers (ids starting with a NUL byte) don't count.
        const ids = file.moduleIds.filter((id) => !id.startsWith("\0"));
        if (ids.length > 0 && ids.every((id) => LOAD_WHEN_USED.some((re) => re.test(id)))) {
          lazyFiles.add(file.fileName);
        }
      }
    },
  };
}

// "app" mode (bun run app:build) builds the web app for the mobile app: see capacitor.config.ts.
export default defineConfig(({ mode }) => ({
  plugins: [
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    findLoadWhenUsedChunks(),
    VitePWA({
      // The mobile app carries its own files, so it has no use for a service worker.
      disable: mode === "app",
      registerType: "autoUpdate",
      injectRegister: "script-defer",
      manifest: false,
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,ico,woff2}"],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        manifestTransforms: [
          async (entries) => ({ manifest: entries.filter((e) => !lazyFiles.has(e.url)), warnings: [] }),
        ],
        // Every app address opens the app; the API, live sockets and health check never do.
        navigateFallback: "index.html",
        navigateFallbackDenylist: [/^\/api\//, /^\/collab/, /^\/events/, /^\/health/],
        runtimeCaching: [
          {
            // Built files have a hash in their name, so a cached copy never goes out of date.
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith("/assets/"),
            handler: "CacheFirst",
            options: { cacheName: "folio-assets", expiration: { maxEntries: 300 } },
          },
        ],
        cleanupOutdatedCaches: true,
        // A new deploy takes over at the next load instead of waiting for every tab to close.
        skipWaiting: true,
        clientsClaim: true,
      },
    }),
  ],
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
  server: { port: 5180, strictPort: true },
}));
