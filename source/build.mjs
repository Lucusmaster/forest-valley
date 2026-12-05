import { build } from "esbuild";
import { cp, mkdir, copyFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL(".", import.meta.url)));
await mkdir("../world/assets", { recursive: true });
await cp("public", "../world/assets", { recursive: true });
await Promise.all(
  ["index.html", "embed-test.html"].map((f) => copyFile(f, "../world/" + f)),
);
await copyFile("style.css", "../world/assets/style.css");
await build({
  absWorkingDir: process.cwd(),
  entryPoints: { world: "app.js" },
  bundle: true,
  loader: { ".webp": "file", ".glb": "file" },
  assetNames: "media/[name]-[hash]",
  chunkNames: "chunks/[name]-[hash]",
  minify: true,
  format: "esm",
  splitting: true,
  target: "es2020",
  outdir: "../world/assets",
  legalComments: "eof",
});
