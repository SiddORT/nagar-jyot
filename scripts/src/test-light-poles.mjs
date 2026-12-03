import assert from "node:assert/strict";
import { PNG } from "pngjs";
import jsQR from "jsqr";
import { inflateRawSync } from "node:zlib";

// Integration checks create and archive only their own clearly named test poles.
const base = "http://localhost:80";
let cookie = "";
const created = [];
async function request(path, options = {}, auth = true) {
  const res = await fetch(`${base}/api${path}`, {
    ...options,
    headers: { ...(auth && cookie ? { cookie } : {}), ...options.headers },
  });
  return res;
}
async function json(path, method, data) {
  return request(path, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
}
const pass = (text) => console.log(`PASS ${text}`);
try {
  for (const path of ["/admin/poles", "/admin/poles/options", "/admin/poles/LP-MH-0001/qr"]) {
    assert.equal((await request(path, {}, false)).status, 401);
  }
  assert.equal((await request("/admin/poles", { method: "POST" }, false)).status, 401);
  pass("unauthenticated pole administration blocked");
  const login = await json("/auth/login", "POST", { email: "admin@lighttrack.demo", password: "Admin@123", rememberMe: false });
  assert.equal(login.status, 200);
  cookie = login.headers.getSetCookie().findLast((s) => /^lighttrack_session=[a-f0-9]/.test(s)).split(";")[0];
  const opts = await (await request("/admin/poles/options")).json();
  assert.equal(opts.wards.length, 4);
  const inventory = await (await request("/admin/poles?pageSize=100")).json();
  assert.ok(inventory.items.filter((p) => p.isDemo).length >= 25);
  assert.equal(new Set(inventory.items.map((p) => p.poleCode)).size, inventory.items.length);
  pass("fictional demo inventory and unique IDs loaded");
  const marker = `Integration ${Date.now()}`;
  const input = {
    zone: opts.wards[0].zone, ward: opts.wards[0].name, street: marker,
    address: "Fictional integration test address", latitude: 18.9345, longitude: 72.8355,
    installationDate: "2025-01-10", operationalStatus: "Active", remarks: "Automated integration test",
  };
  for (const bad of [
    { ...input, latitude: 91 }, { ...input, latitude: "" }, { ...input, longitude: -181 },
    { ...input, street: "  " }, { ...input, installationDate: "2025-02-30" },
    { ...input, ward: "Unrecognized ward" }, { ...input, operationalStatus: "broken" },
  ]) {
    assert.equal((await json("/admin/poles", "POST", bad)).status, 400);
  }
  pass("invalid fields, coordinates, ward, status, and calendar dates rejected");
  const poles = await Promise.all([0, 1, 2].map(async (i) => {
    const initialStatus = ["Active", "Inactive", "Under Maintenance"][i];
    const res = await json("/admin/poles", "POST", {
      ...input, operationalStatus: initialStatus, address: `${input.address} ${i}`,
      statusChangeReason: "Registration must not record a status change", statusChangedAt: "2020-01-01T00:00:00Z",
    });
    assert.equal(res.status, 201);
    const pole = await res.json();
    created.push(pole.poleCode);
    assert.equal(pole.operationalStatus, initialStatus);
    assert.equal(pole.statusChangeReason, null);
    assert.equal(pole.statusChangedAt, null);
    return pole;
  }));
  assert.equal(new Set(poles.map((p) => p.poleCode)).size, 3);
  for (const pole of poles) assert.match(pole.poleCode, /^LP-MH-\d{4,}$/);
  pass("concurrent registration assigned distinct sequence-backed pole IDs");
  const pole = poles[0];
  const statusPath = `/admin/poles/${pole.poleCode}/status`;
  const detailPath = `/admin/poles/${pole.poleCode}`;
  const readPole = async () => (await request(detailPath)).json();
  assert.equal(pole.statusChangeReason, null);
  assert.equal(pole.statusChangedAt, null);
  const baseline = await (await request("/admin/poles?pageSize=100")).json();
  const sumCounts = (data) => Object.values(data.statusCounts).reduce((a, b) => a + b, 0);
  assert.equal(sumCounts(baseline), baseline.totalRegistered);
  for (const query of [
    `search=${encodeURIComponent(marker)}&pageSize=1&page=2`,
    "search=does-not-exist-status-test&pageSize=1",
    `zone=${encodeURIComponent(input.zone)}&ward=${encodeURIComponent(input.ward)}&status=Inactive&pageSize=1`,
  ]) {
    const filtered = await (await request(`/admin/poles?${query}`)).json();
    assert.deepEqual(filtered.statusCounts, baseline.statusCounts);
    assert.equal(filtered.totalRegistered, baseline.totalRegistered);
  }
  assert.deepEqual(Object.keys(baseline.statusCounts).sort(), ["active", "inactive", "underMaintenance"]);
  pass("global status counts include all statuses and ignore filters and pagination");
  const statusBody = { operationalStatus: "Inactive", statusChangeReason: "Valid reason" };
  assert.equal((await request(statusPath, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(statusBody),
  }, false)).status, 401);
  for (const headers of [{ origin: "https://untrusted.example" }, { "sec-fetch-site": "cross-site" }]) {
    for (const [path, method, body] of [[statusPath, "POST", statusBody], [detailPath, "PUT", { ...input, ...statusBody }]]) {
      assert.equal((await request(path, {
        method, headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body),
      })).status, 403);
    }
  }
  const beforeInvalid = await readPole();
  for (const bad of [
    { operationalStatus: "Broken", statusChangeReason: "Reason" },
    { operationalStatus: "Active", statusChangeReason: "No actual transition" },
    { operationalStatus: "Inactive" },
    { operationalStatus: "Inactive", statusChangeReason: "" },
    { operationalStatus: "Inactive", statusChangeReason: " \n\t " },
    { operationalStatus: "Inactive", statusChangeReason: "x".repeat(1001) },
    { operationalStatus: "Inactive", statusChangeReason: 123 },
  ]) assert.equal((await json(statusPath, "POST", bad)).status, 400);
  for (const statusChangeReason of [undefined, "  ", "x".repeat(1001)]) {
    assert.equal((await json(detailPath, "PUT", { ...input, operationalStatus: "Inactive", statusChangeReason })).status, 400);
  }
  assert.deepEqual(await readPole(), beforeInvalid);
  pass("authentication, origin protection, unchanged statuses and invalid reasons cannot alter inventory");
  // This sequence covers all six directed transitions between the three statuses.
  let previous = pole;
  for (const nextStatus of ["Inactive", "Under Maintenance", "Active", "Under Maintenance", "Inactive", "Active"]) {
    const reason = `Moved from ${previous.operationalStatus} to ${nextStatus}`;
    const response = await json(statusPath, "POST", { operationalStatus: nextStatus, statusChangeReason: `  ${reason} \n` });
    assert.equal(response.status, 200);
    const saved = await response.json();
    assert.equal(saved.operationalStatus, nextStatus);
    assert.equal(saved.statusChangeReason, reason);
    assert.ok(Number.isFinite(Date.parse(saved.statusChangedAt)));
    assert.equal(saved.remarks, input.remarks);
    assert.equal(saved.qrUrl, pole.qrUrl);
    assert.equal(saved.poleCode, pole.poleCode);
    assert.deepEqual(await readPole(), saved);
    const global = await (await request("/admin/poles?pageSize=1&status=Inactive")).json();
    const expected = { ...baseline.statusCounts };
    const key = { Active: "active", Inactive: "inactive", "Under Maintenance": "underMaintenance" };
    expected.active--;
    expected[key[nextStatus]]++;
    assert.deepEqual(global.statusCounts, expected);
    const publicPole = await (await request(`/poles/${pole.poleCode}`, {}, false)).json();
    assert.equal(publicPole.operationalStatus, nextStatus);
    for (const field of ["statusChangeReason", "statusChangedAt", "remarks"]) assert.equal(field in publicPole, false);
    previous = saved;
  }
  const editTransition = await json(detailPath, "PUT", {
    ...input, operationalStatus: "Inactive", statusChangeReason: "x".repeat(1000),
  });
  assert.equal(editTransition.status, 200);
  const editContext = await editTransition.json();
  assert.equal(editContext.statusChangeReason.length, 1000);
  assert.equal((await json(detailPath, "PUT", { ...input, operationalStatus: "Inactive", address: "Unrelated edit" })).status, 200);
  const unrelated = await readPole();
  assert.equal(unrelated.statusChangeReason, editContext.statusChangeReason);
  assert.equal(unrelated.statusChangedAt, editContext.statusChangedAt);
  assert.equal((await json(detailPath, "PUT", {
    ...input, operationalStatus: "Inactive", statusChangeReason: "Not a status transition",
    statusChangedAt: "2020-01-01T00:00:00Z",
  })).status, 200);
  assert.equal((await readPole()).statusChangeReason, editContext.statusChangeReason);
  assert.equal((await readPole()).statusChangedAt, editContext.statusChangedAt);
  assert.equal((await json(statusPath, "POST", { operationalStatus: "Active", statusChangeReason: "Restore integration initial status" })).status, 200);
  pass("all status transitions persisted trimmed reasons, global totals, private context and immutable QR associations");
  const found = await (await request(`/admin/poles?search=${encodeURIComponent(marker)}`)).json();
  assert.equal(found.total, 3);
  assert.equal((await (await request("/admin/poles?pageSize=2&page=2")).json()).items.length, 2);
  pass("created poles persisted in searchable paginated inventory");
  const qr = await (await request(`/admin/poles/${pole.poleCode}/qr`)).json();
  const image = PNG.sync.read(Buffer.from(qr.imageDataUrl.split(",")[1], "base64"));
  const decoded = jsQR(new Uint8ClampedArray(image.data), image.width, image.height);
  assert.equal(decoded?.data, qr.url);
  assert.ok(qr.url.endsWith(`/pole/${pole.poleCode}`));
  const png = await request(`/admin/poles/${pole.poleCode}/qr.png`);
  assert.equal(png.status, 200);
  assert.match(png.headers.get("content-disposition"), /attachment/);
  assert.equal(Buffer.from(await png.arrayBuffer()).readUInt32BE(0), 0x89504e47);
  const zip = await request(`/admin/poles/qr.zip?codes=${created.join(",")}`);
  assert.equal(zip.status, 200);
  assert.match(zip.headers.get("content-disposition"), /Nagarjyot-QR-codes\.zip/);
  const zipBytes = Buffer.from(await zip.arrayBuffer());
  assert.equal(zipBytes.subarray(0, 2).toString(), "PK");
  // Read the central directory: streaming ZIP entries use data descriptors,
  // so compressed sizes must not be taken from local headers.
  const end = zipBytes.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert.ok(end >= 0);
  let offset = zipBytes.readUInt32LE(end + 16);
  let readme;
  for (let i = 0; i < zipBytes.readUInt16LE(end + 10); i++) {
    assert.equal(zipBytes.readUInt32LE(offset), 0x02014b50);
    const nameLength = zipBytes.readUInt16LE(offset + 28);
    const name = zipBytes.subarray(offset + 46, offset + 46 + nameLength).toString();
    if (name === "README.txt") {
      const local = zipBytes.readUInt32LE(offset + 42);
      const start = local + 30 + zipBytes.readUInt16LE(local + 26) + zipBytes.readUInt16LE(local + 28);
      const compressed = zipBytes.subarray(start, start + zipBytes.readUInt32LE(offset + 20));
      readme = (zipBytes.readUInt16LE(offset + 10) === 8 ? inflateRawSync(compressed) : compressed).toString();
    }
    offset += 46 + nameLength + zipBytes.readUInt16LE(offset + 30) + zipBytes.readUInt16LE(offset + 32);
  }
  assert.match(readme, /^Nagarjyot QR codes\./);
  assert.doesNotMatch(readme, /lighttrack/i);
  pass("QR decodes to the correct working pole URL; PNG and bulk ZIP downloads valid");
  const changed = await json(`/admin/poles/${pole.poleCode}`, "PUT", { ...input, address: "Edited integration address" });
  assert.equal(changed.status, 200);
  const edited = await changed.json();
  assert.equal(edited.qrUrl, pole.qrUrl);
  assert.equal(edited.poleCode, pole.poleCode);
  const afterQr = await (await request(`/admin/poles/${pole.poleCode}/qr`)).json();
  assert.equal(afterQr.url, qr.url);
  assert.equal(afterQr.imageDataUrl, qr.imageDataUrl);
  const pub = await request(`/poles/${pole.poleCode}`, {}, false);
  assert.equal(pub.status, 200);
  const publicData = await pub.json();
  assert.equal(publicData.poleCode, pole.poleCode);
  assert.equal("remarks" in publicData, false);
  assert.equal("demoKey" in publicData, false);
  assert.equal((await fetch(`${base}${pole.qrUrl}`)).status, 200);
  pass("address editing preserved exact QR; public pole page accessible without admin data");
} finally {
  if (cookie) {
    for (const code of created) {
      assert.equal((await request(`/admin/poles/${code}`, { method: "DELETE" })).status, 200);
      assert.equal((await request(`/poles/${code}`, {}, false)).status, 410);
      assert.equal((await json(`/admin/poles/${code}/status`, "POST", {
        operationalStatus: "Inactive", statusChangeReason: "Must not change archived pole",
      })).status, 410);
      assert.equal((await json(`/admin/poles/${code}`, "PUT", {
        zone: "South Mumbai – East", ward: "Ward 10 – Fort", street: "Archived test",
        address: "Must not update", latitude: 18.9, longitude: 72.8, installationDate: "2025-01-10",
        operationalStatus: "Inactive", statusChangeReason: "Must not change archived pole",
      })).status, 410);
    }
    if (created.length) pass("test poles archived and their permanent IDs retained");
    await request("/auth/logout", { method: "POST" });
  }
}
