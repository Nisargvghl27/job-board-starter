import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../server.js";

async function startTestServer(t, savedPath) {
  const server = createApp({ savedPath });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const { port } = server.address();
  return `http://127.0.0.1:${port}`;
}

async function createTempSavedPath(t) {
  const dir = await mkdtemp(join(tmpdir(), "job-board-server-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return join(dir, "saved.json");
}

function assertJsonResponse(res) {
  assert.match(res.headers.get("content-type") ?? "", /^application\/json\b/i);
}

test("GET /api/saved returns an empty list initially", async (t) => {
  const savedPath = await createTempSavedPath(t);
  const baseUrl = await startTestServer(t, savedPath);

  const res = await fetch(`${baseUrl}/api/saved`);
  assert.equal(res.status, 200);
  assertJsonResponse(res);
  assert.deepEqual(await res.json(), []);
});

test("GET /api/saved handles an empty JSON file gracefully and allows saving afterward", async (t) => {
  const savedPath = await createTempSavedPath(t);
  await writeFile(savedPath, "", "utf8");
  const baseUrl = await startTestServer(t, savedPath);

  const emptyRes = await fetch(`${baseUrl}/api/saved`);
  assert.equal(emptyRes.status, 200);
  assertJsonResponse(emptyRes);
  assert.deepEqual(await emptyRes.json(), []);

  await writeFile(savedPath, "   \n", "utf8");
  const wsRes = await fetch(`${baseUrl}/api/saved`);
  assert.equal(wsRes.status, 200);
  assertJsonResponse(wsRes);
  assert.deepEqual(await wsRes.json(), []);

  const saveRes = await fetch(`${baseUrl}/api/saved`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jobId: "j3" }),
  });
  assert.equal(saveRes.status, 201);
  assertJsonResponse(saveRes);

  const afterRes = await fetch(`${baseUrl}/api/saved`);
  assert.deepEqual((await afterRes.json()).map((j) => j.id), ["j3"]);
});

test("POST /api/saved saves a job, keeps one copy on repeat, and GET /api/saved lists it", async (t) => {
  const savedPath = await createTempSavedPath(t);
  const baseUrl = await startTestServer(t, savedPath);

  const createRes = await fetch(`${baseUrl}/api/saved`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jobId: "j2" }),
  });
  assert.equal(createRes.status, 201);
  assertJsonResponse(createRes);
  const created = await createRes.json();
  assert.equal(created.id, "j2");
  assert.equal(created.company, "Kite Learning");

  const dupRes = await fetch(`${baseUrl}/api/saved`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jobId: "j2" }),
  });
  assert.equal(dupRes.status, 200);
  assertJsonResponse(dupRes);

  const listRes = await fetch(`${baseUrl}/api/saved`);
  assert.equal(listRes.status, 200);
  assertJsonResponse(listRes);
  const saved = await listRes.json();
  assert.deepEqual(saved.map((j) => j.id), ["j2"]);
});

test("POST /api/saved returns clear errors for unknown or invalid jobId and bad JSON", async (t) => {
  const savedPath = await createTempSavedPath(t);
  const baseUrl = await startTestServer(t, savedPath);

  const unknownRes = await fetch(`${baseUrl}/api/saved`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jobId: "does-not-exist" }),
  });
  assert.equal(unknownRes.status, 404);
  assertJsonResponse(unknownRes);
  assert.match((await unknownRes.json()).error, /unknown job id/i);

  for (const invalidBody of [
    {},
    { jobId: "" },
    { jobId: "   " },
    { jobId: 123 },
    { jobId: null },
    ["j1"],
  ]) {
    const res = await fetch(`${baseUrl}/api/saved`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(invalidBody),
    });
    assert.equal(res.status, 400);
    assertJsonResponse(res);
    assert.ok((await res.json()).error);
  }

  for (const rawBody of ["{not json", ""]) {
    const res = await fetch(`${baseUrl}/api/saved`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: rawBody,
    });
    assert.equal(res.status, 400);
    assertJsonResponse(res);
    assert.ok((await res.json()).error);
  }

  const healthRes = await fetch(`${baseUrl}/api/saved`);
  assert.equal(healthRes.status, 200);
  assertJsonResponse(healthRes);
  assert.deepEqual(await healthRes.json(), []);
});

test("DELETE /api/saved/:jobId removes a saved job and errors cleanly when absent", async (t) => {
  const savedPath = await createTempSavedPath(t);
  const baseUrl = await startTestServer(t, savedPath);

  await fetch(`${baseUrl}/api/saved`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jobId: "j1" }),
  });
  await fetch(`${baseUrl}/api/saved`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jobId: "j4" }),
  });

  const delRes = await fetch(`${baseUrl}/api/saved/j1`, { method: "DELETE" });
  assert.equal(delRes.status, 200);
  assertJsonResponse(delRes);
  assert.deepEqual(await delRes.json(), { removed: "j1" });

  const listRes = await fetch(`${baseUrl}/api/saved`);
  assertJsonResponse(listRes);
  const saved = await listRes.json();
  assert.deepEqual(saved.map((j) => j.id), ["j4"]);

  const missingRes = await fetch(`${baseUrl}/api/saved/j1`, { method: "DELETE" });
  assert.equal(missingRes.status, 404);
  assertJsonResponse(missingRes);
  assert.match((await missingRes.json()).error, /not found/i);

  const emptyIdRes = await fetch(`${baseUrl}/api/saved/`, { method: "DELETE" });
  assert.equal(emptyIdRes.status, 400);
  assertJsonResponse(emptyIdRes);

  const nestedRes = await fetch(`${baseUrl}/api/saved/j4/extra`, { method: "DELETE" });
  assert.equal(nestedRes.status, 404);
  assertJsonResponse(nestedRes);
});

test("saved jobs persist across new server instances", async (t) => {
  const savedPath = await createTempSavedPath(t);

  const serverA = createApp({ savedPath });
  await new Promise((resolve) => serverA.listen(0, "127.0.0.1", resolve));
  try {
    const urlA = `http://127.0.0.1:${serverA.address().port}`;
    const postRes = await fetch(`${urlA}/api/saved`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId: "j6" }),
    });
    assert.equal(postRes.status, 201);
    assertJsonResponse(postRes);
  } finally {
    await new Promise((resolve) => serverA.close(resolve));
  }

  const urlB = await startTestServer(t, savedPath);
  const res = await fetch(`${urlB}/api/saved`);
  assert.equal(res.status, 200);
  assertJsonResponse(res);
  const saved = await res.json();
  assert.deepEqual(saved.map((j) => j.id), ["j6"]);
});

