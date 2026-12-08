import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// package.json is the single version number for the project (see CLAUDE.md), so
// the footer reads it from here rather than keeping a second copy in the UI.
const { version } = JSON.parse(readFileSync("./package.json", "utf8"));

export default defineConfig({
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  build: { outDir: "dist", sourcemap: false },
  server: {
    port: 5173,
    // `npm start` (server.js) serves /api on 3000. Run it in a second terminal
    // if you want the AI report to work against `npm run dev`.
    proxy: {
      "/api": { target: "http://localhost:3000", changeOrigin: true },
    },
  },
});
