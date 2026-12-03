import { resolve } from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  publicDir: "public",
  build: {
    target: "chrome138",
    outDir: "extension",
    emptyOutDir: true,
    sourcemap: false,
    lib: {
      entry: resolve(import.meta.dirname, "src/content.ts"),
      name: "WhatsAppLocalTranslator",
      formats: ["iife"],
      fileName: () => "content.js"
    },
    rollupOptions: {
      output: {
        entryFileNames: "content.js"
      }
    }
  }
});
