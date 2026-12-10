import { build } from "esbuild";
import { cp, mkdir, copyFile, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { valleyShadowDepthPlugin } from "./shadow-depth-build.mjs";
process.chdir(fileURLToPath(new URL(".", import.meta.url)));
await mkdir("../world/assets", { recursive: true });
await cp("public", "../world/assets", { recursive: true });
await Promise.all(
  ["index.html", "embed-test.html"].map((f) => copyFile(f, "../world/" + f)),
);
await copyFile("style.css", "../world/assets/style.css");
// Preserve directive lines for Three.js shader includes and GLSL preprocessing.
const compactShader = shader => shader
  .split("\n")
  .map(line => line.replace(/\/\/.*$/, "").trim())
  .filter(Boolean)
  .map(line => /^(?:#|\$\{)/.test(line) ? "\n" + line + "\n" : line + " ")
  .join("")
  .replace(/ +\n/g, "\n")
  .trim();

await build({
  plugins: [valleyShadowDepthPlugin, {
    name: "compact-procedural-shaders",
    setup(build) {
      build.onLoad({ filter: /(?:surface-kit|camp-models|ravine|valley-weather-fx|valley-ibl|valley-sky)\.js$/ }, async ({ path }) => {
        const source = await readFile(path, "utf8");
        const contents = source.replace(
          /((?:vertexShader|fragmentShader): `)([^`]+)(`)/g,
          (_, start, shader, end) => start + compactShader(shader) + end,
        );
        return { contents, loader: "js" };
      });
    },
  }],
  absWorkingDir: process.cwd(),
  entryPoints: { world: "app.js" },
  bundle: true,
  loader: { ".webp": "file", ".glb": "file" },
  assetNames: "media/[name]-[hash]",
  chunkNames: "chunks/[name]-[hash]",
  minify: true,
  charset: "utf8",
  format: "esm",
  splitting: true,
  target: "es2020",
  outdir: "../world/assets",
  legalComments: "eof",
});
