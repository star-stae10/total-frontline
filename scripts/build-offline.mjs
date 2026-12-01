import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const root = new URL("../", import.meta.url);
const result = await build({
  root: fileURLToPath(root),
  base: "./",
  build: { write: false, modulePreload: false },
});

const output = result.output;
const html = output.find((file) => file.fileName === "index.html");
const script = output.find((file) => file.type === "chunk" && file.isEntry);
const css = output.find((file) => file.fileName.endsWith(".css"));

if (
  output.length !== 3 ||
  !html ||
  !script ||
  !css ||
  script.imports.length ||
  script.dynamicImports.length
) {
  throw new Error("Expected a self-contained Vite entry and stylesheet.");
}

const scriptTag = /<script\b[^>]*\bsrc="\.\/([^"]+)"[^>]*><\/script>/;
const styleTag =
  /<link\b[^>]*\brel="stylesheet"[^>]*\bhref="\.\/([^"]+)"[^>]*>/;
if (
  scriptTag.exec(html.source)?.[1] !== script.fileName ||
  styleTag.exec(html.source)?.[1] !== css.fileName ||
  /\brel="modulepreload"/.test(html.source) ||
  /<\/script|<!--/i.test(script.code) ||
  /<\/style/i.test(css.source)
) {
  throw new Error("Vite output cannot be embedded safely in one HTML file.");
}

const license = await readFile(
  new URL("node_modules/three/LICENSE", root),
  "utf8",
);
const standalone = html.source
  .replace(scriptTag, () => `<script type="module">\n${script.code}\n</script>`)
  .replace(styleTag, () => `<style>\n${css.source}\n</style>`)
  .replace(
    "</head>",
    () => `<!-- Three.js license\n${license.trim()}\n-->\n  </head>`,
  );
const destination = "Total-Frontline.html";
await writeFile(new URL(destination, root), standalone, "utf8");
console.log(`${destination} (${Buffer.byteLength(standalone)} bytes)`);
