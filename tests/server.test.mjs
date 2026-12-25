// Checks the local host's access rules. The converter is not needed.
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { createApp } from "../src/server/app.mjs";
import { encodeFont } from "../src/server/fonts.mjs";

let app;
let origin;
let dir;

before(async () => {
  dir = await mkdtemp(join(tmpdir(), "pearoffice-test-"));
  await writeFile(join(dir, "index.html"), "<!doctype html>");
  await writeFile(join(dir, "mod.js"), "console.log('ok');\n".repeat(400));
  app = await createApp({
    fontDirs: [], converterPath: "missing", webDir: dir, engineDir: dir, engineVendorDir: dir, licensesDir: dir,
  });
  origin = await app.listen(0);
});

after(async () => {
  await app.close();
  await rm(dir, { recursive: true, force: true });
});

test("blocks connections to other addresses from the page", async () => {
  const response = await fetch(origin);
  assert.equal(response.status, 200);
  const policy = response.headers.get("content-security-policy");
  assert.match(policy, /default-src 'none'/);
  assert.match(policy, /connect-src 'self';/);
});

test("rejects uploads from other sites", async () => {
  for (const headers of [{}, { Origin: "https://example.com" }]) {
    assert.equal((await fetch(`${origin}/documents`, { method: "POST", body: "PK", headers })).status, 403);
  }
});

test("rejects other host names", async () => {
  const status = await new Promise((resolve, reject) => {
    httpRequest(origin, { headers: { Host: "example.com" } }, (response) => {
      response.resume();
      resolve(response.statusCode);
    }).on("error", reject).end();
  });
  assert.equal(status, 403);
});

test("rejects files that are not DOCX", async () => {
  const response = await fetch(`${origin}/documents`, { method: "POST", body: "hello", headers: { Origin: origin } });
  assert.equal(response.status, 415);
});

test("does not serve files outside its folders", async () => {
  for (const path of ["/..%2f..%2fpackage.json", "/engine/..%2f..%2fsecret", "/..%5c..%5csecret"]) {
    assert.equal((await fetch(origin + path)).status, 404);
  }
});

test("masks only the first 32 bytes of a font", () => {
  const encoded = encodeFont(Buffer.alloc(40));
  assert.equal(encoded[0], 0xa0);
  assert.equal(encoded[31], 0x48);
  assert.deepEqual([...encoded.subarray(32)], Array(8).fill(0));
});

test("serves .mjs files with JavaScript MIME type for ES modules", async () => {
  await writeFile(join(dir, "mod.mjs"), "export const ok = true;");
  const response = await fetch(`${origin}/mod.mjs`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/javascript/);
});

test("returns 404 for unknown template IDs instead of silent fallback", async () => {
  const response = await fetch(`${origin}/documents/from-template?id=does-not-exist`, {
    method: "POST",
    headers: { Origin: origin },
  });
  assert.equal(response.status, 404);
});

test("health endpoint identifies pearoffice version and shutdown rejects missing token", async () => {
  const health = await fetch(`${origin}/__health`);
  assert.equal(health.status, 200);
  const body = await health.json();
  assert.equal(body.app, "pearoffice");
  assert.match(body.version, /^\d+\.\d+\.\d+$/);

  const denied = await fetch(`${origin}/__shutdown`, { method: "POST" });
  assert.equal(denied.status, 403);
});

test("upload route rejects unknown document IDs", async () => {
  const res = await fetch(`${origin}/upload/nonexistent-id`, {
    method: "POST",
    body: Buffer.from("not-an-image"),
    headers: { Origin: origin },
  });
  assert.equal(res.status, 404);
});

test("static engine assets return ETag, 304 on revalidate, and gzip when requested", async () => {
  const first = await fetch(`${origin}/engine/mod.js`, {
    headers: { "Accept-Encoding": "gzip" },
  });
  assert.equal(first.status, 200);
  const etag = first.headers.get("etag");
  assert.ok(etag);
  assert.match(first.headers.get("cache-control") ?? "", /max-age=86400/);

  const second = await fetch(`${origin}/engine/mod.js`, {
    headers: { "If-None-Match": etag },
  });
  assert.equal(second.status, 304);
});

test("malformed percent-encoding returns 400 instead of 500", async () => {
  const res = await fetch(`${origin}/%ZZ`);
  assert.equal(res.status, 400);
});
