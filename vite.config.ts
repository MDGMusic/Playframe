import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { cp, mkdir } from "node:fs/promises";
import path from "node:path";
import { writePwaAssets } from "./scripts/pwa-assets.mjs";
export default defineConfig(({ mode }) => {
  let outputDirectory = path.resolve("dist"),
    publicBase = "/";
  return {
    plugins: [
      react(),
      {
        name: "copy-runtime-assets",
        apply: "build",
        configResolved(config) {
          outputDirectory = path.resolve(config.build.outDir);
          publicBase = config.base;
        },
        async closeBundle() {
          const source = path.resolve("public"),
            destination = outputDirectory;
          await mkdir(destination, { recursive: true });
          await cp(source, destination, {
            recursive: true,
            filter: (file) =>
              !path.relative(source, file).split(path.sep).includes("packs"),
          });
          if (mode === "chrome") await writePwaAssets(destination, publicBase);
        },
        transformIndexHtml() {
          if (mode !== "chrome") return [];
          return [
            {
              tag: "link",
              attrs: { rel: "manifest", href: "./manifest.webmanifest" },
              injectTo: "head",
            },
            {
              tag: "meta",
              attrs: { name: "theme-color", content: "#0a1020" },
              injectTo: "head",
            },
            {
              tag: "meta",
              attrs: {
                name: "description",
                content:
                  "Playframe for ChromeOS. Install your web game and ROM dashboard, with local saves and offline emulation.",
              },
              injectTo: "head",
            },
          ];
        },
      },
    ],
    clearScreen: false,
    server: {
      port: 1420,
      strictPort: true,
      host: "127.0.0.1",
      watch: { ignored: ["**/src-tauri/**", "**/tests/**", "**/release/**"] },
    },
    build: { target: "es2022", copyPublicDir: false },
  };
});
