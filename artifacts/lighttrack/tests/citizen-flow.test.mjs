// Run: node --test artifacts/lighttrack/tests/citizen-flow.test.mjs
// Execute the actual page code with lightweight hook/API doubles; never write user records.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const require = createRequire(new URL('../package.json', import.meta.url));
const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');
const registration = read('pages/complaint-register.tsx');
const detail = read('pages/public-pole.tsx');
const pole = {
  poleCode: 'LP-TEST-7', operationalStatus: 'Active', zone: 'Test Zone', ward: 'Test Ward',
  street: 'Test Street', address: 'Fictional address', latitude: 19, longitude: 73,
};
const values = {
  category: 'Light Not Working', priority: 'Medium', remarks: ' A dark streetlight ',
  citizenName: ' Test Citizen ', mobile: '98765 43210',
};
const node = (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat(Infinity).filter((v) => v != null && v !== false) });
const descendants = (tree) => tree && typeof tree === 'object' ? [tree, ...tree.children.flatMap(descendants)] : [];
const find = (tree, id) => descendants(tree).find((v) => v.props['data-testid'] === id);
const names = new Proxy({}, { get: (_, key) => key === '__esModule' ? true : String(key) });

function harness({ source = registration, api = {}, params = {}, query = { data: pole }, submit = async () => ({ reference: 'CMP-2026-12345' }) } = {}) {
  let cursor = 0;
  const states = [];
  let formConfig;
  const errors = [];
  const exports = {};
  const dependencies = {
    react: {
      createElement: node,
      useEffect() {},
      useMemo: (fn) => fn(),
      useRef: (current) => ({ current }),
      useState: (initial) => {
        const index = cursor++;
        if (!(index in states)) states[index] = initial;
        return [states[index], (value) => { states[index] = value; }];
      },
    },
    wouter: { Link: 'Link', useParams: () => params, useSearch: () => '' },
    'react-hook-form': { useForm: (config) => {
      formConfig = config;
      return {
        register: (name) => ({ name }), watch: (name) => config.defaultValues[name],
        handleSubmit: (valid) => valid, setError: (...args) => errors.push(args), formState: { errors: {} },
      };
    } },
    '@hookform/resolvers/zod': require('@hookform/resolvers/zod'),
    zod: require('zod'),
    '@workspace/api-client-react': {
      ComplaintInputCategory: { dark: values.category }, ComplaintInputPriority: { medium: 'Medium' },
      useGetComplaintPole: () => query, getGetComplaintPoleQueryKey: () => [],
      useGetPublicPole: () => query, getGetPublicPoleQueryKey: () => [],
      submitComplaint: submit, ...api,
    },
    '@/lib/auth': { errorStatus: (err) => err?.status ?? null },
    '@/lib/poles': { coord: String, formatDateTime: String, apiMessage: () => 'Please retry.' },
    '@/components/public/layout': { ...names, PublicLayout: 'PublicLayout', PageHeading: 'PageHeading', usePageMeta() {} },
  };
  const testExports = source === registration ? '\nexport { ComplaintForm, schema };' : '';
  const compiled = ts.transpileModule(source + testExports,
  { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(compiled, {
    exports, require: (name) => dependencies[name] ?? names,
    React: dependencies.react, crypto: { randomUUID: () => 'test-retry-key' },
    URLSearchParams, Object, setTimeout, clearTimeout,
  });
  return {
    exports, errors, config: () => formConfig,
    render: (fn, props) => { cursor = 0; return fn(props); },
  };
}

test('both registration routes omit email and retain responsive name/mobile fields', async () => {
  assert.doesNotMatch(registration, /\bemail\b/i);
  for (const fixedPole of [null, pole]) {
    const h = harness();
    const tree = h.render(h.exports.ComplaintForm, { fixedPole, picked: null, onPick() {}, onDone() {} });
    assert.equal(find(tree, 'input-email'), undefined);
    assert.equal(find(tree, 'input-name').props.autoComplete, 'name');
    assert.equal(find(tree, 'input-mobile').props.type, 'tel');
    const grid = descendants(tree).find((v) => v.children.some((child) => child?.children?.some((input) => input?.props?.id === 'citizenName')));
    assert.match(grid.props.className, /grid gap-5 sm:grid-cols-2/);
    assert.equal('email' in h.config().defaultValues, false);
    const result = await h.config().resolver({ ...h.config().defaultValues, citizenName: 'Test' }, {}, { criteriaMode: 'all', fields: {} });
    assert.ok(result.errors.mobile);
    assert.ok(result.errors.category);
    assert.ok(result.errors.remarks);
    assert.equal(result.errors.citizenName, undefined);
    assert.equal(result.errors.email, undefined);
    assert.equal(h.exports.schema.safeParse(values).success, true);
    assert.equal(h.exports.schema.safeParse({ ...values, mobile: '123' }).success, false);
    assert.equal(h.exports.schema.safeParse({ ...values, citizenName: ' ' }).success, false);
    assert.equal(h.exports.schema.safeParse({ ...values, citizenName: 'a'.repeat(121) }).success, false);
  }
});

test('general and fixed-pole submissions omit email and show confirmation; uncertain retries reuse payload and key', async () => {
  for (const fixedPole of [null, pole]) {
    const calls = [];
    let confirmed;
    const h = harness({ submit: async (...args) => {
      calls.push(args);
      if (calls.length === 1) throw { status: 503 };
      return { reference: 'CMP-2026-12345', poleCode: pole.poleCode };
    } });
    const props = { fixedPole, picked: fixedPole ? null : pole, onPick() {}, onDone: (c) => { confirmed = c; } };
    let tree = h.render(h.exports.ComplaintForm, props);
    tree.props.onSubmit(values);
    await new Promise(setImmediate);
    tree = h.render(h.exports.ComplaintForm, props);
    assert.ok(find(tree, 'status-submit-uncertain'));
    await find(tree, 'button-retry-submit').props.onClick();
    await new Promise(setImmediate);
    assert.equal(calls.length, 2);
    assert.equal(calls[0][0], calls[1][0]);
    assert.equal(calls[0][1].headers['Idempotency-Key'], calls[1][1].headers['Idempotency-Key']);
    assert.equal('email' in calls[0][0], false);
    assert.equal(calls[0][0].mobile, '9876543210');
    assert.equal(calls[0][0].poleCode, pole.poleCode);
    assert.equal(confirmed.reference, 'CMP-2026-12345');
  }
});

test('scan page keeps location and pole-specific action but never renders QR tools', () => {
  assert.doesNotMatch(detail, /QrBlock|public-poles|Download|Printer|AlertDialog/);
  for (const status of ['Active', 'Inactive', 'Under Maintenance']) {
    const h = harness({ source: detail, params: { code: pole.poleCode }, query: { data: { ...pole, operationalStatus: status } } });
    const tree = h.render(h.exports.default);
    assert.ok(descendants(tree).some((v) => v.type === 'PoleLocationMap'));
    assert.ok(find(tree, 'text-public-pole-code'));
    const action = find(tree, 'link-report-issue');
    if (status === 'Active') assert.equal(action.props.href, `/complaint/${pole.poleCode}`);
    else {
      assert.equal(action, undefined);
      assert.ok(find(tree, 'status-complaint-unavailable'));
    }
  }
  for (const [status, expected] of [[404, 'status-pole-missing'], [410, 'status-pole-archived']]) {
    const h = harness({ source: detail, params: { code: pole.poleCode }, query: { isError: true, error: { status } } });
    const tree = h.render(h.exports.default);
    assert.ok(descendants(tree).some((v) => v.props.testId === expected));
    assert.equal(find(tree, 'link-report-issue'), undefined);
  }
});

test('fixed-pole registration still blocks unavailable and missing poles', () => {
  for (const [status, expected] of [
    [400, 'status-pole-missing'], [404, 'status-pole-missing'],
    [409, 'status-pole-unavailable'], [410, 'status-pole-unavailable'], [422, 'status-pole-unavailable'],
  ]) {
    const h = harness({ params: { poleId: pole.poleCode }, query: { isError: true, error: { status } } });
    const tree = h.render(h.exports.default);
    assert.ok(descendants(tree).some((v) => v.props.testId === expected));
    assert.equal(find(tree, 'form-complaint'), undefined);
  }
});

test('rejected contact fields remain editable without restoring email error handling', async () => {
  const h = harness({ submit: async () => {
    throw { status: 400, data: { fields: { mobile: ['Check mobile'], citizenName: ['Check name'] } } };
  } });
  const props = { fixedPole: pole, picked: null, onPick() {}, onDone() { assert.fail('Submission was rejected'); } };
  h.render(h.exports.ComplaintForm, props).props.onSubmit(values);
  await new Promise(setImmediate);
  const tree = h.render(h.exports.ComplaintForm, props);
  assert.ok(find(tree, 'status-submit-error'));
  assert.equal(find(tree, 'status-submit-uncertain'), undefined);
  assert.ok(descendants(tree).filter((v) => v.type === 'fieldset').every((v) => !v.props.disabled));
  assert.deepEqual(h.errors.map(([key]) => key).sort(), ['citizenName', 'mobile']);
});

test('gallery/admin sticker controls and login email remain present', () => {
  const gallery = read('pages/public-poles.tsx');
  const qr = read('components/public/pole-qr.tsx');
  assert.match(gallery, /<CardQr pole=\{p\}/);
  assert.match(qr, /button-download-qr-/);
  assert.match(qr, /button-print-qr-/);
  assert.match(qr, /<AlertPrimitive.Root open=\{confirm\}/);
  const admin = read('components/poles/qr-panel.tsx');
  assert.match(admin, /button-download-qr/);
  assert.match(admin, /button-print-sticker/);
  assert.match(read('pages/login.tsx'), /type="email"/);
});
