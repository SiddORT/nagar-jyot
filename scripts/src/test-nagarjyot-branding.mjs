// No browser, sessions or stored records are needed for presentation regressions.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";

const root = new URL("../../", import.meta.url);
const read = (file) => readFileSync(new URL(file, root), "utf8");
const frontend = "artifacts/lighttrack/";
const require = createRequire(new URL(`${frontend}package.json`, root));
const { renderToStaticMarkup } = require("react-dom/server");
const { createElement } = require("react");
const compile = (source, extra = {}) => {
  const context = { exports: {}, require, ...extra };
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, context);
  return context.exports;
};

// Audit all presentation and server source, allowing only these exact legacy
// literals needed by existing clients/sessions. JSX text is never allowlisted.
const allowed = new Set([
  "lighttrack-auth", "lighttrack-auth-event", "lighttrack_session",
  "x-lighttrack-request", "X-LightTrack-Request",
]);
function audit(dir) {
  for (const entry of readdirSync(new URL(dir, root), { withFileTypes: true })) {
    const file = `${dir}/${entry.name}`;
    if (entry.isDirectory()) audit(file);
    else if (/\.(tsx?|html|svg)$/.test(file)) {
      const source = read(file);
      if (/\.tsx?$/.test(file)) {
        // Legacy login address is allowed only as migration input, never UI copy.
        const fileAllowed = new Set(allowed);
        if (file === "artifacts/api-server/src/lib/auth.ts") fileAllowed.add("admin@lighttrack.demo");
        const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
        function visit(node) {
          if (ts.isStringLiteralLike(node) || ts.isJsxText(node) || ts.isTemplateHead(node) || ts.isTemplateTail(node)) {
            if (/lighttrack/i.test(node.text)) assert.ok(fileAllowed.has(node.text), `Old visible brand in ${file}: ${node.text}`);
          }
          ts.forEachChild(node, visit);
        }
        visit(ast);
        // Catch the historical split wordmarks too, not just whole strings.
        const presentation = [...fileAllowed].reduce((text, literal) => text.replaceAll(literal, ""), source);
        assert.doesNotMatch(presentation.replace(/<[^>]*>/g, ""), /light\s*track/i, file);
      } else assert.doesNotMatch(source, /lighttrack/i, file);
    }
  }
}
audit(`${frontend}src`);
audit(`${frontend}public`);
audit("artifacts/api-server/src");
assert.doesNotMatch(read(`${frontend}index.html`), /lighttrack/i);

// Render the actual wordmark bodies so JSX composition is covered.
for (const [file, name, props] of [
  ["src/components/brand.tsx", "BrandMark", { light: true }],
  ["src/components/public/layout.tsx", "PublicBrand", {}],
  ["src/components/poles/qr-panel.tsx", "QrSticker", { code: "LP-TEST", image: "data:image/png;base64,test" }],
]) {
  const ast = ts.createSourceFile(file, read(frontend + file), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const fn = ast.statements.find((s) => ts.isFunctionDeclaration(s) && s.name?.text === name);
  assert.ok(fn, name);
  // PublicBrand's BASE_URL is the only environment-dependent expression.
  const body = `${fn.getText(ast)}`.replaceAll("import.meta.env.BASE_URL", "'/'");
  const actual = compile(`${body}\nexports.component = ${name};`, { Lightbulb: () => null }).component;
  const html = renderToStaticMarkup(createElement(actual, props));
  assert.match(html.replace(/<[^>]*>/g, ""), /Nagarjyot/);
  assert.doesNotMatch(html, /lighttrack/i);
}

// Exercise real metadata logic through public -> login -> admin transitions.
const metas = new Map();
const document = {
  title: "",
  createElement: () => ({ setAttribute(k, v) { this[k] = v; } }),
  head: {
    querySelector: (selector) => metas.get(selector),
    appendChild: (el) => metas.set(el.property ? `meta[property="${el.property}"]` : `meta[name="${el.name}"]`, el),
  },
};
const meta = compile(read(`${frontend}src/lib/page-meta.ts`), {
  require: () => ({ useEffect: (fn) => fn() }), document,
});
for (const page of ["Home", "Admin Login", "Dashboard", "Light Pole Master"]) {
  const title = `${page} · Nagarjyot`;
  const description = `${page} on Nagarjyot`;
  meta.usePageMeta(title, description);
  assert.equal(document.title, title);
  for (const key of ['meta[property="og:title"]', 'meta[name="twitter:title"]']) assert.equal(metas.get(key).content, title);
  for (const key of ['meta[name="description"]', 'meta[property="og:description"]', 'meta[name="twitter:description"]']) assert.equal(metas.get(key).content, description);
}

// Execute download/print generators without network or changing QR destinations.
const poleSource = read(`${frontend}src/lib/poles.ts`).replace(/^import .*;\n/gm, "");
let written = "", saved = "";
const qr = "data:image/png;base64,unchanged";
const helpers = compile(poleSource, {
  document: { documentElement: {}, body: { appendChild() {} }, createElement: () => ({
    set download(value) { saved = value; }, click() {}, remove() {},
  }) },
  getComputedStyle: () => ({ getPropertyValue: () => "" }),
  window: { open: () => ({ document: { write: (html) => { written = html; }, close() {} } }) },
  fetch: async (url) => { assert.equal(url, "/api/admin/poles/qr.zip?codes=LP-TEST"); return { ok: true, blob: async () => ({}) }; },
  URL: { createObjectURL: () => "blob:test", revokeObjectURL() {} }, setTimeout() {},
});
await helpers.downloadPoleQrZip(["LP-TEST"]);
assert.equal(saved, "nagarjyot-qr-1-poles.zip");
helpers.printSticker("LP-TEST", qr);
assert.match(written.replace(/<[^>]*>/g, ""), /Nagarjyot/);
assert.ok(written.includes(`src="${qr}"`));
assert.doesNotMatch(written, /lighttrack/i);
console.log("PASS brand audit, rendered wordmarks, metadata transitions, QR filename and printed sticker.");
