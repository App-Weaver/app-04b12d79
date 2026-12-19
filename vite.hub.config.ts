import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

const defaultHubApiBase = "https://app-04b12d79.vercel.app";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, __dirname, "VITE_");
  const hubApiBase = (process.env.VITE_API_BASE ?? env.VITE_API_BASE ?? defaultHubApiBase)
    .trim()
    .replace(/\/+$/, "");

  return {
    root: resolve(__dirname, "src/hub"),
    base: "./",
    plugins: [react()],
    define: {
      __HUB_API_BASE__: JSON.stringify(hubApiBase),
    },
    css: {
      postcss: resolve(__dirname, "postcss.config.mjs"),
    },
    resolve: {
      alias: {
        "@": resolve(__dirname, "src"),
        "next/link": resolve(__dirname, "src/hub/next-link-shim.tsx"),
        "next/navigation": resolve(__dirname, "src/hub/next-navigation-shim.ts"),
        "@/lib/auth/client": resolve(__dirname, "src/hub/auth-client-shim.ts"),
      },
    },
    build: {
      outDir: resolve(__dirname, "dist"),
      emptyOutDir: true,
    },
  };
});
