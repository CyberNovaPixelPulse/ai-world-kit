import fs from "node:fs";
import { build } from "./scenery.mjs";
import { buildSync } from "esbuild";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
const dir = process.argv[2],
  raw = fs.readFileSync(dir + "/scene.json", "utf8"),
  data = JSON.parse(raw);
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend?.();
  }
};
const glb = await new GLTFExporter().parseAsync(build(data), { binary: true });
fs.writeFileSync(dir + "/zone.glb", new Uint8Array(glb));
const js = buildSync({
  entryPoints: ["explore.mjs"],
  bundle: true,
  minify: true,
  write: false,
  legalComments: "inline",
}).outputFiles[0].text;
const html = fs
  .readFileSync("explore.html", "utf8")
  .replace("/*DATA*/", () => raw.replaceAll("<", "\\u003c"))
  .replace("/*APP*/", () => js.replace(/<\/script/gi, "<\\/script"));
fs.writeFileSync(
  dir + "/index.html",
  html + "<!--" + fs.readFileSync("node_modules/three/LICENSE", "utf8") + "-->",
);
console.log(JSON.stringify({ bytes: glb.byteLength, html: html.length }));
