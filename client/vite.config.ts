import { defineConfig } from "vite";

export default defineConfig({
  server: {
    port: 5173,
    host: true,
    fs: {
      allow: [".."],
    },
  },
  preview: {
    port: 4173,
    host: true,
  },
  build: {
    outDir: "dist",
  },
});
