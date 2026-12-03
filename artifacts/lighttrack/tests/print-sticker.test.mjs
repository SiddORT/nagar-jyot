import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const source = readFileSync(new URL('../src/lib/poles.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function setup(blocked = false) {
  let html = '';
  let closed = false;
  const exports = {};
  vm.runInNewContext(compiled, {
    exports,
    require: () => ({}),
    window: { open: () => blocked ? null : { document: {
      write: (value) => { html = value; },
      close: () => { closed = true; },
    } } },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    document: { documentElement: {} },
  });
  return { print: exports.printSticker, html: () => html, closed: () => closed };
}

test('printing uses the exact server QR image in a white, correctly sized sticker', () => {
  const h = setup();
  const image = 'data:image/png;base64,c2VydmVyLWltYWdl';
  assert.equal(h.print('LP-TEST-7', image), true);
  assert.ok(h.closed());
  assert.ok(h.html().includes(`src="${image}"`));
  assert.match(h.html(), /POLE ID: LP-TEST-7/);
  assert.match(h.html(), /size:80mm 110mm/);
  assert.match(h.html(), /--lt-white:#FFFFFF/);
  assert.match(h.html(), /i\.onload=p/);
  assert.match(h.html(), /window\.print\(\)/);
});

test('printing reports a blocked popup and escapes the pole identity', () => {
  assert.equal(setup(true).print('LP-TEST-7', 'data:image/png;base64,eA=='), false);
  const h = setup();
  h.print('<unsafe>&"', 'data:image/png;base64,eA==');
  assert.doesNotMatch(h.html(), /<unsafe>/);
  assert.match(h.html(), /&lt;unsafe&gt;&amp;&quot;/);
});
