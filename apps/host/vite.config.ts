import preact from "@preact/preset-vite";
import { defineConfig } from "vite";

// Storskjermen. Tauri åpner denne i webview (port 1420 i utvikling).
export default defineConfig({
  plugins: [preact()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    // Rom og mobilside kommer fra `pnpm --filter @salmestar/worker dev` (port 8787).
    proxy: {
      "/api": { target: "http://localhost:8787", ws: true },
      "/m": { target: "http://localhost:8787" },
    },
  },
  build: { outDir: "dist", target: "es2022" },
});
