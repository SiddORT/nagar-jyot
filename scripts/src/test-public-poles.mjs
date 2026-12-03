import assert from "node:assert/strict";
import { PNG } from "pngjs";
import jsQR from "jsqr";

const base = "http://localhost:80/api";
const pass = (message) => console.log(`PASS ${message}`);
const get = (path, headers) => fetch(`${base}${path}`, { headers });
const listResponse = await get("/poles");
assert.equal(listResponse.status, 200);
const poles = await listResponse.json();
assert.ok(Array.isArray(poles));
assert.equal(new Set(poles.map((p) => p.poleCode)).size, poles.length);
for (const pole of poles) {
  assert.equal(pole.operationalStatus, "Active");
  assert.equal(typeof pole.address, "string");
  for (const privateField of ["id", "remarks", "demoKey", "passwordHash", "deletedAt"]) {
    assert.equal(privateField in pole, false);
  }
}
pass("public gallery contains unique Active poles and no private fields");

const urls = new Set();
for (const pole of poles.slice(0, 3)) {
  const [detailsResponse, qrResponse] = await Promise.all([
    get(`/poles/${pole.poleCode}`), get(`/poles/${pole.poleCode}/qr`),
  ]);
  assert.equal(detailsResponse.status, 200);
  assert.equal(qrResponse.status, 200);
  const details = await detailsResponse.json();
  const qr = await qrResponse.json();
  assert.deepEqual(details, pole);
  const png = PNG.sync.read(Buffer.from(qr.imageDataUrl.split(",")[1], "base64"));
  const decoded = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  assert.equal(decoded?.data, qr.url);
  // The server image must keep a white quiet zone on every edge.
  for (let i = 0; i < png.width; i++) {
    for (const offset of [i * 4, ((png.height - 1) * png.width + i) * 4, i * png.width * 4, (i * png.width + png.width - 1) * 4]) {
      assert.deepEqual([...png.data.subarray(offset, offset + 4)], [255, 255, 255, 255]);
    }
  }
  assert.equal(new URL(qr.url).pathname, `/pole/${pole.poleCode}`);
  assert.equal(qr.isPreview, true);
  const download = await get(`/poles/${pole.poleCode}/qr.png`);
  assert.equal(download.status, 200);
  const downloadPng = PNG.sync.read(Buffer.from(await download.arrayBuffer()));
  assert.equal(jsQR(new Uint8ClampedArray(downloadPng.data), downloadPng.width, downloadPng.height)?.data, qr.url);
  const complaintPole = await get(`/complaint-poles/${pole.poleCode}`);
  assert.equal(complaintPole.status, 200);
  assert.equal((await complaintPole.json()).poleCode, pole.poleCode);
  urls.add(qr.url);
}
assert.equal(urls.size, Math.min(3, poles.length));
pass("public pole details match database records and QR images encode distinct correct URLs");
if (poles.length) {
  const png = await get(`/poles/${poles[0].poleCode}/qr.png`);
  assert.equal(png.status, 200);
  assert.match(png.headers.get("content-disposition"), /attachment/);
  assert.equal(Buffer.from(await png.arrayBuffer()).readUInt32BE(0), 0x89504e47);
}
pass("public QR download returns a valid downloadable PNG");
for (const code of ["INVALID", "LP-MH-999999999"]) {
  for (const suffix of ["", "/qr", "/qr.png"]) {
    assert.equal((await get(`/poles/${code}${suffix}`)).status, 404);
  }
}
assert.equal((await get("/admin/poles")).status, 401);
assert.equal((await get("/auth/me")).status, 401);
pass("invalid pole IDs are rejected and admin APIs remain protected");

const login = await fetch(`${base}/auth/login`, {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ email: "admin@lighttrack.demo", password: "Admin@123", rememberMe: false }),
});
assert.equal(login.status, 200);
const cookie = login.headers.getSetCookie().findLast((s) => /^lighttrack_session=[a-f0-9]/.test(s)).split(";")[0];
try {
  const headers = { cookie };
  assert.equal((await get("/auth/me", headers)).status, 200);
  const adminResponse = await get("/admin/poles?pageSize=100", headers);
  assert.equal(adminResponse.status, 200);
  const admin = await adminResponse.json();
  if (admin.total <= 100) {
    assert.equal(poles.length, admin.items.filter((p) => p.operationalStatus === "Active").length);
  }
  pass("existing admin login and pole inventory still work; public list reuses their actual records");
} finally {
  await fetch(`${base}/auth/logout`, { method: "POST", headers: { cookie } });
}
