import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { cp, mkdir } from "node:fs/promises";
import path from "node:path";
export default defineConfig({
  plugins: [react(), {
    name: "copy-runtime-assets",
    apply: "build",
    async closeBundle() {
      const source=path.resolve("public"),destination=path.resolve("dist");
      await mkdir(destination,{recursive:true});
      await cp(source,destination,{recursive:true,filter:(file)=>
        !path.relative(source,file).split(path.sep).includes("packs")});
    },
  }],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: "127.0.0.1",
    watch: { ignored: ["**/src-tauri/**", "**/tests/**", "**/release/**"] },
  },
  build: { target: "es2022", copyPublicDir: false },
});
