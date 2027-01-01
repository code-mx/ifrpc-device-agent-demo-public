import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  root: ".",
  server: {
    port: 5173,
    host: "127.0.0.1"
  },
  preview: {
    port: 4173,
    host: "127.0.0.1"
  },
  build: {
    outDir: "dist",
    sourcemap: true,
    chunkSizeWarningLimit: 1800,
    rollupOptions: {
      output: {
        manualChunks: {
          visual: ["reactflow", "echarts", "echarts-for-react", "framer-motion"],
          langgraph: ["@langchain/langgraph"]
        }
      }
    }
  },
  test: {
    environment: "node"
  }
});
