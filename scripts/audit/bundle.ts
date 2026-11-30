import { readdirSync, statSync, readFileSync } from "node:fs";
import { gzipSync, brotliCompressSync } from "node:zlib";
import { build } from "vite";
import { write, stamp, resolve, root, sha } from "./common";
const start = performance.now(),
  r = await build({ logLevel: "silent", build: { write: false } });
if (Array.isArray(r) || !("output" in r))
  throw Error("Unexpected Vite build output");
const chunks = r.output
  .filter((i) => i.type === "chunk")
  .map((i) => ({
    file: i.fileName,
    isEntry: i.isEntry,
    dynamicEntry: i.isDynamicEntry,
    rawBytes: Buffer.byteLength(i.code),
    gzipBytes: gzipSync(i.code).length,
    brotliBytes: brotliCompressSync(i.code).length,
    imports: i.imports,
    dynamicImports: i.dynamicImports,
    modules: Object.entries(i.modules).map(([path, m]) => ({
      path: path.replaceAll(root + "/", ""),
      renderedLength: m.renderedLength,
    })),
  }));
const assets = r.output
  .filter((i) => i.type === "asset")
  .map((i) => {
    const content =
      typeof i.source === "string"
        ? Buffer.from(i.source)
        : Buffer.from(i.source);
    return {
      file: i.fileName,
      rawBytes: content.length,
      gzipBytes: gzipSync(content).length,
      brotliBytes: brotliCompressSync(content).length,
    };
  });
// Worker build is a separate Vite pipeline. Record the actual emitted production worker from the successful baseline build.
const workers = readdirSync(resolve(root, "dist/assets"))
  .filter((p) => /^generation\.worker-.*\.js$/.test(p))
  .map((p) => {
    const bytes = readFileSync(resolve(root, "dist/assets", p));
    return {
      file: "assets/" + p,
      rawBytes: statSync(resolve(root, "dist/assets", p)).size,
      gzipBytes: gzipSync(bytes).length,
      brotliBytes: brotliCompressSync(bytes).length,
      sha256: sha(bytes),
      source: "on-disk npm run build artifact; separate worker pipeline",
    };
  });
write("bundle.json", {
  ...stamp(),
  source: "current working tree Vite build and on-disk production Worker artifact; product diff verified separately",
  elapsedMs: performance.now() - start,
  chunks,
  assets,
  workers,
  totals: {
    javascriptRaw: chunks.reduce((n, c) => n + c.rawBytes, 0),
    javascriptGzip: chunks.reduce((n, c) => n + c.gzipBytes, 0),
    cssRaw: assets
      .filter((a) => a.file.endsWith(".css"))
      .reduce((n, a) => n + a.rawBytes, 0),
    cssGzip: assets
      .filter((a) => a.file.endsWith(".css"))
      .reduce((n, a) => n + a.gzipBytes, 0),
  },
  limitations: [
    "sum of compressed chunk sizes is not actual HTTP transfer for any particular screen",
    "module renderedLength values are bundler-reported lengths before final minification, not package gzip bytes",
    "main and Worker sizes are separate; compression time is included in this audit command, not the quality build timing",
  ],
});
