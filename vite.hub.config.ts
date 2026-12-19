import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  root: resolve(__dirname, "src/hub"),
  base: "./",
  plugins: [react()],
  css: {
    postcss: resolve(__dirname, "postcss.config.mjs"),
  },
  resolve: {
    alias: {
      "@/lib/auth/client": resolve(__dirname, "src/hub/auth-client-shim.ts"),
      "@": resolve(__dirname, "src"),
      "next/link": resolve(__dirname, "src/hub/next-link-shim.tsx"),
      "next/navigation": resolve(__dirname, "src/hub/next-navigation-shim.ts"),
    },
  },
  build: {
    outDir: resolve(__dirname, "dist"),
    emptyOutDir: true,
  },
});
