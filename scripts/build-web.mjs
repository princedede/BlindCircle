import { mkdir, cp } from "node:fs/promises";
import { resolve } from "node:path";
import * as esbuild from "esbuild";

const outDir = resolve("public/vendor");
await mkdir(outDir, { recursive: true });

// Stub Node-only dynamic branch inside @fhevm/sdk/wasm/wasmBaseUrl.js for browser bundles.
const browserNodeStubPlugin = {
  name: "browser-node-stub",
  setup(build) {
    build.onResolve({ filter: /^node:url$/ }, () => ({
      path: "node:url",
      namespace: "browser-node-stub",
    }));
    build.onLoad({ filter: /.*/, namespace: "browser-node-stub" }, () => ({
      contents: "export function pathToFileURL(p) { return { href: String(p) }; }",
      loader: "js",
    }));
  },
};

await esbuild.build({
  entryPoints: [resolve("src/chain-client.js")],
  bundle: true,
  format: "esm",
  platform: "browser",
  target: ["es2022"],
  minify: true,
  splitting: true,
  outdir: outDir,
  entryNames: "chain-client",
  chunkNames: "chunks/[name]-[hash]",
  plugins: [browserNodeStubPlugin],
  logLevel: "info",
});

// Copy the Zama SDK encrypt worker so static hosting can serve it same-origin.
await cp(
  resolve("node_modules/@zama-fhe/sdk/dist/esm/encrypt.worker.js"),
  resolve(outDir, "encrypt.worker.js"),
);

console.log("Built public/vendor/chain-client.js");
