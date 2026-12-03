// Execute the actual gallery and QR component functions with hook/API doubles.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const read = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
const gallery = read('pages/public-poles.tsx');
const qrSource = read('components/public/pole-qr.tsx');
const pole = { poleCode: 'LP-TEST-1', operationalStatus: 'Active', zone: 'East', ward: 'One', street: 'Market Street', address: 'Near library', isDemo: true };
const poles = [pole, { ...pole, poleCode: 'LP-TEST-2', ward: 'Two', street: 'Park Road' }, { ...pole, poleCode: 'LP-TEST-3', zone: 'West', ward: 'Three' }];
const node = (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat(Infinity).filter((x) => x != null && x !== false) });
const nodes = (tree) => tree && typeof tree === 'object' ? [tree, ...tree.children.flatMap(nodes)] : [];
const find = (tree, id) => nodes(tree).find((n) => n.props['data-testid'] === id);
const text = (tree) => tree && typeof tree === 'object' ? tree.children.map(text).join('') : String(tree ?? '');
const names = new Proxy({}, { get: (_, key) => String(key) });
const qrData = { imageDataUrl: 'data:image/png;base64,real-server-image', url: 'https://preview.replit.dev/pole/LP-TEST-1', isPreview: true };

function harness({ source = gallery, query = { data: poles }, qr = { data: qrData }, inView = false } = {}) {
  let cursor = 0;
  const state = [], refs = [], effects = [], calls = [], toasts = [], downloads = [], prints = [];
  let refCursor = 0, observer;
  const react = {
    createElement: node, useMemo: (f) => f(),
    useState: (initial) => {
      const i = cursor++;
      if (!(i in state)) state[i] = typeof initial === 'function' ? initial() : initial;
      return [state[i], (v) => { state[i] = typeof v === 'function' ? v(state[i]) : v; }];
    },
    useRef: (initial) => { const i = refCursor++; return refs[i] ??= { current: initial }; },
    useEffect: (f) => effects.push(f),
  };
  const exports = {};
  const api = {
    useListPublicPoles: () => query, getListPublicPolesQueryKey: () => ['list'],
    useGetPublicPoleQr: (code, options) => { calls.push({ code, ...options.query }); return qr; },
    getGetPublicPoleQrQueryKey: (code) => ['qr', code],
    downloadPublicPoleQr: async (code) => { downloads.push(code); return {}; },
  };
  const deps = {
    react, wouter: { Link: 'Link' }, '@workspace/api-client-react': api,
    '@/components/public/layout': { ...names, usePageMeta() {} },
    '@/components/public/pole-qr': { CardQr: 'CardQr', useInView: () => [{ current: null }, inView] },
    '@/hooks/use-toast': { useToast: () => ({ toast: (t) => toasts.push(t) }) },
    '@/lib/poles': { apiMessage: () => 'Please retry.', printSticker: (...args) => { prints.push(args); return true; } },
  };
  const compiled = ts.transpileModule(source + (source === gallery ? '\nexport { PoleCard };' : ''), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(compiled, {
    exports, React: react, require: (name) => deps[name] ?? names,
    IntersectionObserver: class {
      constructor(cb, options) { observer = { cb, options, disconnected: false }; }
      observe() {} disconnect() { observer.disconnected = true; }
    },
    URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} },
    document: { createElement: () => ({ click() {}, remove() {} }), body: { appendChild() {} } },
    setTimeout: (f) => f(),
  });
  return {
    exports, refs, effects, calls, toasts, downloads, prints, observer: () => observer,
    render: (fn = exports.default, props) => { cursor = 0; refCursor = 0; return fn(props); },
  };
}
const cards = (tree) => nodes(tree).filter((n) => typeof n.type === 'function' && n.type.name === 'PoleCard');
const change = (tree, id, value) => find(tree, id).props.onChange({ target: { value } });

test('search, zone and ward intersect; changing zone clears ward; reset clears everything', () => {
  const h = harness();
  let tree = h.render();
  change(tree, 'select-zone', 'East'); tree = h.render();
  const options = find(tree, 'select-ward').children.map((n) => n.props.value);
  assert.deepEqual(options, ['', 'One', 'Two']);
  change(tree, 'select-ward', 'One'); tree = h.render();
  change(tree, 'input-search-poles', '  LIBRARY  '); tree = h.render();
  assert.deepEqual(cards(tree).map((c) => c.props.p.poleCode), ['LP-TEST-1']);
  assert.match(text(find(tree, 'text-pole-count')), /Showing 1 of 3 active poles/);
  change(tree, 'input-search-poles', 'no-match'); tree = h.render();
  assert.ok(find(tree, 'status-poles-nomatch'));
  assert.match(text(find(tree, 'text-pole-count')), /Showing 0 of 3/);
  change(tree, 'select-zone', 'West'); tree = h.render();
  assert.equal(find(tree, 'select-ward').props.value, '');
  find(tree, 'button-reset-nomatch').props.onClick(); tree = h.render();
  for (const id of ['select-zone', 'select-ward', 'input-search-poles']) assert.equal(find(tree, id).props.value, '');
  assert.equal(cards(tree).length, 3);
});

test('only active records render; rendering is bounded and filtering resets load-more', () => {
  const active = Array.from({ length: 30 }, (_, i) => ({ ...pole, poleCode: `LP-${i}` }));
  const h = harness({ query: { data: [...active, { ...pole, operationalStatus: 'Inactive' }, { ...pole, operationalStatus: 'Under Maintenance' }] } });
  let tree = h.render();
  assert.equal(cards(tree).length, 12);
  assert.match(text(find(tree, 'text-pole-count')), /of 30 active/);
  find(tree, 'button-load-more').props.onClick(); tree = h.render();
  assert.equal(cards(tree).length, 24);
  find(tree, 'button-load-more').props.onClick(); tree = h.render();
  assert.equal(cards(tree).length, 30);
  assert.equal(find(tree, 'button-load-more'), undefined);
  change(tree, 'input-search-poles', 'Market'); tree = h.render();
  assert.equal(cards(tree).length, 12);
  const card = h.render(h.exports.PoleCard, { p: pole });
  assert.equal(find(card, `link-complaint-${pole.poleCode}`).props.href, `/complaint/${pole.poleCode}`);
  assert.equal(find(card, `link-pole-${pole.poleCode}`).props.href, `/pole/${pole.poleCode}`);
  assert.equal(nodes(card).find((n) => n.type === 'CardQr').props.enabled, false);
});

test('loading, list failure, no active records and no matches remain distinct', () => {
  assert.ok(find(harness({ query: { isLoading: true } }).render(), 'status-poles-loading'));
  const failed = harness({ query: { isError: true, refetch() {} } }).render();
  assert.ok(nodes(failed).some((n) => n.props.title === "Couldn't load light poles"));
  assert.equal(find(failed, 'status-poles-empty'), undefined);
  assert.ok(find(harness({ query: { data: [{ ...pole, operationalStatus: 'Inactive' }] } }).render(), 'status-poles-empty'));
});

test('QR loading is intersection-driven, cached by pole, and independently retryable', () => {
  const h = harness({ source: qrSource });
  const [ref, seen] = h.render(h.exports.useInView);
  assert.equal(seen, false); ref.current = {};
  h.effects[0]();
  assert.equal(h.observer().options.rootMargin, '200px');
  h.observer().cb([{ isIntersecting: true }]);
  assert.equal(h.render(h.exports.useInView)[1], true);
  assert.equal(h.observer().disconnected, true);
  const lazy = h.render(h.exports.CardQr, { pole, enabled: false });
  assert.equal(h.calls.at(-1).enabled, false);
  assert.ok(find(lazy, `status-qr-loading-${pole.poleCode}`));
  h.render(h.exports.CardQr, { pole, enabled: true });
  assert.equal(h.calls.at(-1).staleTime, 300000);
  const key = h.calls.at(-1).queryKey;
  h.render(h.exports.QrBlock, { code: pole.poleCode });
  assert.deepEqual(h.calls.at(-1).queryKey, key);
  let retries = 0;
  const failed = harness({ source: qrSource, qr: { isError: true, refetch: () => retries++ } });
  const tree = failed.render(failed.exports.CardQr, { pole, enabled: true });
  find(tree, `button-retry-qr-${pole.poleCode}`).props.onClick();
  assert.equal(retries, 1);
  assert.equal(find(tree, `button-enlarge-qr-${pole.poleCode}`), undefined);
});

test('QR dialog opens, restores trigger focus and keeps preview/download/print behavior', async () => {
  const h = harness({ source: qrSource });
  let tree = h.render(h.exports.CardQr, { pole, enabled: true });
  assert.equal(find(tree, `img-qr-${pole.poleCode}`).props.src, qrData.imageDataUrl);
  find(tree, `button-enlarge-qr-${pole.poleCode}`).props.onClick();
  tree = h.render(h.exports.CardQr, { pole, enabled: true });
  const dialog = nodes(tree).find((n) => typeof n.type === 'function' && n.type.name === 'QrDialog');
  assert.equal(dialog.props.open, true);
  let focused = false, prevented = false;
  h.refs[0].current = { focus: () => { focused = true; } };
  dialog.props.onCloseAutoFocus({ preventDefault: () => { prevented = true; } });
  assert.ok(focused && prevented);
  const content = h.render(h.exports.QrDialog, dialog.props);
  assert.match(find(content, `dialog-qr-${pole.poleCode}`).props.className, /z-\[1100\]/);
  assert.match(text(content), /Near library/);
  const tools = harness({ source: qrSource });
  let block = tools.render(tools.exports.QrBlock, { code: pole.poleCode, size: 'lg' });
  assert.ok(find(block, `status-qr-preview-large-${pole.poleCode}`));
  await find(block, `button-download-qr-${pole.poleCode}`).props.onClick();
  assert.deepEqual(tools.downloads, [pole.poleCode]);
  find(block, `button-print-qr-${pole.poleCode}`).props.onClick();
  block = tools.render(tools.exports.QrBlock, { code: pole.poleCode, size: 'lg' });
  assert.match(text(block), /printed stickers will need replacing/);
  assert.equal(tools.prints.length, 0);
  find(block, 'button-print-confirm').props.onClick();
  assert.deepEqual(tools.prints, [[pole.poleCode, qrData.imageDataUrl]]);
});
