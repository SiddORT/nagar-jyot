import assert from "node:assert/strict";
import { PNG } from "pngjs";
import jsQR from "jsqr";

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
    const res = await json("/admin/poles", "POST", { ...input, address: `${input.address} ${i}` });
    assert.equal(res.status, 201);
    const pole = await res.json(); created.push(pole.poleCode); return pole;
  }));
  assert.equal(new Set(poles.map((p) => p.poleCode)).size, 3);
  for (const pole of poles) assert.match(pole.poleCode, /^LP-MH-\d{4,}$/);
  pass("concurrent registration assigned distinct sequence-backed pole IDs");
  const pole = poles[0];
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
  assert.equal(Buffer.from(await zip.arrayBuffer()).subarray(0, 2).toString(), "PK");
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
    }
    if (created.length) pass("test poles archived and their permanent IDs retained");
    await request("/auth/logout", { method: "POST" });
  }
}
