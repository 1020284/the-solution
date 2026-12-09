import { defineConfig } from "vite";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { viteStaticCopy } from "vite-plugin-static-copy";
import { scramjetPath } from "@mercuryworkshop/scramjet/path";
import { controllerPath } from "@mercuryworkshop/scramjet-controller/path";

const epoxyWasm = resolve(
  dirname(fileURLToPath(import.meta.resolve("@mercuryworkshop/epoxy-tls"))),
  "epoxy.wasm",
);
const libcurlTransport = resolve(
  dirname(fileURLToPath(import.meta.resolve("@mercuryworkshop/libcurl-transport"))),
  "index.js",
);
const epoxyTransport = resolve(
  dirname(fileURLToPath(import.meta.resolve("@mercuryworkshop/epoxy-transport"))),
  "index.js",
);
const base =
  process.env.GITHUB_REPOSITORY?.split("/").at(-1)
    ? `/${process.env.GITHUB_REPOSITORY.split("/").at(-1)}/`
    : "/";
export default defineConfig({
  base,
  plugins: [
    react(),
    tailwindcss(),
    viteStaticCopy({
      structured: false,
      targets: [
        {
          src: `${scramjetPath}/scramjet.js`,
          dest: "scramjet",
        },
        {
          src: `${scramjetPath}/scramjet.wasm`,
          dest: "scramjet",
        },
        {
          src: `${controllerPath}/controller.api.js`,
          dest: "controller",
        },
        {
          src: `${controllerPath}/controller.inject.js`,
          dest: "controller",
        },
        {
          src: `${controllerPath}/controller.sw.js`,
          dest: ".",
        },
        {
          src: epoxyWasm,
          dest: "assets",
        },
        {
          src: libcurlTransport,
          dest: "transports/libcurl",
        },
        {
          src: epoxyTransport,
          dest: "transports/epoxy",
        },
      ],
    }),
  ],
  server: {
    headers: {
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "require-corp",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
    proxy: {
      "/wisp/": {
        target: "ws://localhost:3000",
        ws: true,
      },
    },
  },
  build: {
    outDir: "../dist",
    emptyOutDir: true,
  },
  preview: {
    headers: {
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "require-corp",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  },
});
