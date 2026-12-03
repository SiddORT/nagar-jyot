// Colour and print regressions only; no server, records or browser state needed.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";

const root = fileURLToPath(new URL("../../artifacts/lighttrack/", import.meta.url));
const read = (file) => readFileSync(path.join(root, file), "utf8");
const css = read("src/index.css");
const palette = {
  silver: "#AEB4BA", "light-silver": "#DDE1E4", black: "#17191C",
  orange: "#E99A45", "off-white": "#F3F4F5", white: "#FFFFFF",
  text: "#25282B", "text-secondary": "#647078",
};
for (const [name, hex] of Object.entries(palette)) {
  assert.match(css, new RegExp(`--lt-${name}:\\s*${hex}\\s*;`, "i"));
}
assert.match(css, /:root,\s*\.dark\s*\{/);
for (const [semantic, token] of Object.entries({
  background: "off-white", card: "white", secondary: "light-silver",
  border: "silver", input: "silver", primary: "orange", sidebar: "black",
  foreground: "text", "muted-foreground": "text-secondary",
})) {
  assert.match(css, new RegExp(`--${semantic}:\\s*var\\(--lt-${token}\\)`));
}
function* files(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* files(file);
    else if (/\.(tsx?|css|svg|html)$/.test(file)) yield file;
  }
}
for (const file of [...files(path.join(root, "src")), ...files(path.join(root, "public"))]) {
  const text = readFileSync(file, "utf8");
  assert.doesNotMatch(text, /#(?:164e50|123f41|f3a65a|f4f7f5|64716d)\b|182 57%|rgba?\(22,\s*78,\s*80|(?:bg|text|border|ring)-teal-/i, file);
  assert.doesNotMatch(text, /hsl\(var\(--/, `Old HSL wrappers invalidate hex tokens: ${file}`);
}

// Exercise the actual isolated-window HTML generator without importing auth
// hooks or depending on a running API. Only its pure print section is compiled.
const printSource = read("src/lib/poles.ts").split("const esc = ")[1];
assert.ok(printSource, "print section exists");
const compiled = ts.transpileModule(`const esc = ${printSource}`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
let written = "";
let closed = false;
let blocked = false;
let injected = false;
const context = {
  exports: {},
  document: { documentElement: {} },
  getComputedStyle: () => ({
    getPropertyValue: (name) => injected ? "</style><script>bad()</script>" : ({
      "--lt-white": palette.white, "--lt-black": palette.black,
      "--lt-orange": palette.orange, "--lt-text": palette.text,
      "--lt-brand-text": palette.black,
    }[name] ?? ""),
  }),
  window: { open: () => blocked ? null : ({
    document: { write: (html) => { written = html; }, close: () => { closed = true; } },
  }) },
};
vm.runInNewContext(compiled, context);
const qr = "data:image/png;base64,unchanged-black-white-qr";
assert.equal(context.exports.printSticker('LP-<"&', qr), true);
assert.ok(closed);
assert.ok(written.includes(`src="${qr}"`), "QR bytes remain untouched");
assert.ok(written.includes("LP-&lt;&quot;&amp;"), "pole labels remain escaped");
assert.ok(written.includes("--lt-orange:#E99A45"));
assert.ok(written.includes("background:var(--lt-white)"));
assert.ok(written.includes("window.print()"), "print-on-image-load retained");
injected = true;
context.exports.printSticker("LP-TEST", qr);
assert.ok(!written.includes("bad()"), "untrusted CSS is not copied");
assert.ok(written.includes("--lt-black:#17191C"), "safe palette fallback retained");
blocked = true;
assert.equal(context.exports.printSticker("LP-TEST", qr), false);
console.log("PASS official palette, semantic aliases, dark defaults, legacy-colour audit and isolated QR print generation.");
