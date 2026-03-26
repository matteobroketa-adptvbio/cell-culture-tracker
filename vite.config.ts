import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig(async () => ({
  plugins: [react()],
  clearScreen: false,
  server: {
    port: 5173,
    strictPort: false,
  },
  envPrefix: ["VITE_", "TAURI_"],
  build: {
    target: ["es2021", "chrome100"],
    minify: !process.env.TAURI_DEBUG && "esbuild",
    sourcemap: !!process.env.TAURI_DEBUG,
    outDir: "../dist",
  },
}));
