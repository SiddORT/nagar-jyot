import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

// Exercise the page's actual summary JSX without bypassing admin authentication.
const source = readFileSync(new URL('../src/pages/light-poles.tsx', import.meta.url), 'utf8');
const start = source.lastIndexOf('<div', source.indexOf('aria-label="Pole summary"'));
const end = source.indexOf('{data && list.isError && (', start);
assert.ok(start >= 0 && end > start, 'Summary section must exist');
const compiled = ts.transpileModule(`const summary = (${source.slice(start, end)}); summary;`, {
  compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
}).outputText;

const sample = { totalRegistered: 25, total: 5, statusCounts: { active: 17, inactive: 3, underMaintenance: 5 } };

function render({ data = sample, status = '', filtered = false, isError = false } = {}) {
  const actions = [];
  const tree = vm.runInNewContext(compiled, {
    React: { createElement: (type, props, ...children) => ({
      type, props: props ?? {}, children: children.flat(Infinity).filter((v) => v != null && v !== false),
    }) },
    Lightbulb: 'Lightbulb', Skeleton: 'Skeleton',
    STATUS_STYLES: {
      Active: { dot: 'active-color' }, Inactive: { dot: 'inactive-color' },
      'Under Maintenance': { dot: 'maintenance-color' },
    },
    data, status, filtered, list: { isError },
    update: (patch) => {
      actions.push(['status', patch.status ?? '']);
      if ('page' in patch) actions.push(['page', patch.page === null ? 1 : Number(patch.page)]);
    },
  });
  return { tree, actions };
}

function descendants(node) {
  return typeof node === 'object' ? [node, ...node.children.flatMap(descendants)] : [];
}
function byId(tree, id) {
  return descendants(tree).find((node) => node.props['data-testid'] === id);
}
function text(node) {
  return typeof node === 'object' ? node.children.map(text).join('') : String(node);
}

test('four cards share a stretching responsive grid in the original order', () => {
  const { tree } = render();
  for (const token of ['grid-cols-1', 'sm:grid-cols-2', 'lg:grid-cols-4', 'gap-3', 'items-stretch']) {
    assert.ok(tree.props.className.split(' ').includes(token));
  }
  assert.equal(tree.children.length, 4);
  assert.match(text(tree.children[0]), /Total registered poles25/);
  assert.deepEqual(tree.children.slice(1).map((node) => node.props['data-testid']), [
    'card-status-active', 'card-status-inactive', 'card-status-underMaintenance',
  ]);
  for (const card of tree.children) {
    assert.match(card.props.className, /min-h-28 min-w-0/);
    assert.ok(descendants(card).some((node) => node.props.className?.includes('break-words')));
  }
  assert.match(tree.children[0].props.className, /bg-card/);
  for (const [key, count] of Object.entries(sample.statusCounts)) {
    assert.equal(text(byId(tree, `text-count-${key}`)), String(count));
  }
});

test('each status card still selects and clears its filter and resets pagination', () => {
  for (const [label, key] of [['Active', 'active'], ['Inactive', 'inactive'], ['Under Maintenance', 'underMaintenance']]) {
    const unselected = render();
    byId(unselected.tree, `card-status-${key}`).props.onClick();
    assert.deepEqual(unselected.actions, [['status', label], ['page', 1]]);
    const selected = render({ status: label, filtered: true });
    const card = byId(selected.tree, `card-status-${key}`);
    assert.equal(card.props['aria-pressed'], true);
    assert.match(text(card), /Filtered/);
    assert.match(card.props.className, /ring-2/);
    assert.equal(text(byId(selected.tree, 'text-filtered-total')), '5 matching filters');
    card.props.onClick();
    assert.deepEqual(selected.actions, [['status', ''], ['page', 1]]);
  }
});

test('loading and unavailable states keep all four cards', () => {
  const loading = render({ data: null }).tree;
  assert.equal(loading.children.length, 4);
  assert.equal(descendants(loading).filter((node) => node.type === 'Skeleton').length, 4);
  const failed = render({ data: null, isError: true }).tree;
  assert.equal(failed.children.length, 4);
  assert.equal(text(failed).match(/Unavailable/g)?.length, 4);
  assert.equal(byId(failed, 'text-filtered-total'), undefined);
});

test('cached counts and zero totals remain readable when refresh fails', () => {
  const { tree } = render({ data: { ...sample, total: 0 }, filtered: true, isError: true });
  assert.equal(text(byId(tree, 'text-total-registered')), '25');
  assert.equal(text(byId(tree, 'text-filtered-total')), '0 matching filters');
  assert.doesNotMatch(text(tree), /Unavailable/);
});
