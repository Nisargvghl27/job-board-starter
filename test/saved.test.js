import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadJobs } from "../lib/jobs.js";
import { addSavedId, loadSavedIds, removeSavedId, resolveSavedJobs } from "../lib/saved.js";

async function withTempSavedFile(t) {
  const dir = await mkdtemp(join(tmpdir(), "job-board-saved-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return join(dir, "saved.json");
}

test("loadSavedIds returns an empty array when the file does not exist", async (t) => {
  const savedPath = await withTempSavedFile(t);
  assert.deepEqual(await loadSavedIds(savedPath), []);
});

test("loadSavedIds returns an empty array when the file is empty or whitespace", async (t) => {
  const savedPath = await withTempSavedFile(t);
  await writeFile(savedPath, "", "utf8");
  assert.deepEqual(await loadSavedIds(savedPath), []);

  await writeFile(savedPath, "   \n\t  ", "utf8");
  assert.deepEqual(await loadSavedIds(savedPath), []);
});

test("loadSavedIds deduplicates repeated IDs and ignores non-string entries", async (t) => {
  const savedPath = await withTempSavedFile(t);
  await writeFile(savedPath, JSON.stringify(["j1", "j2", "j1", 42, null, "j2"]), "utf8");
  assert.deepEqual(await loadSavedIds(savedPath), ["j1", "j2"]);
});

test("addSavedId persists job IDs and deduplicates repeats", async (t) => {
  const savedPath = await withTempSavedFile(t);

  const first = await addSavedId("j1", savedPath);
  assert.equal(first.added, true);
  assert.deepEqual(first.ids, ["j1"]);

  const duplicate = await addSavedId("j1", savedPath);
  assert.equal(duplicate.added, false);
  assert.deepEqual(duplicate.ids, ["j1"]);

  const second = await addSavedId("j3", savedPath);
  assert.equal(second.added, true);
  assert.deepEqual(second.ids, ["j1", "j3"]);

  assert.deepEqual(await loadSavedIds(savedPath), ["j1", "j3"]);
});

test("concurrent addSavedId calls preserve all saved IDs", async (t) => {
  const savedPath = await withTempSavedFile(t);

  await Promise.all([
    addSavedId("j1", savedPath),
    addSavedId("j2", savedPath),
    addSavedId("j3", savedPath),
  ]);

  const ids = await loadSavedIds(savedPath);
  assert.deepEqual(ids.sort(), ["j1", "j2", "j3"]);

  const files = await readdir(join(savedPath, ".."));
  assert.deepEqual(files, ["saved.json"]);
});

test("removeSavedId deletes an existing ID and ignores missing IDs", async (t) => {
  const savedPath = await withTempSavedFile(t);
  await addSavedId("j1", savedPath);
  await addSavedId("j2", savedPath);

  const removed = await removeSavedId("j1", savedPath);
  assert.equal(removed.removed, true);
  assert.deepEqual(removed.ids, ["j2"]);

  const missing = await removeSavedId("j99", savedPath);
  assert.equal(missing.removed, false);
  assert.deepEqual(missing.ids, ["j2"]);

  assert.deepEqual(await loadSavedIds(savedPath), ["j2"]);
});

test("resolveSavedJobs maps saved IDs to unique jobs and skips unknown IDs", async () => {
  const jobs = await loadJobs();
  const resolved = resolveSavedJobs(jobs, ["j2", "missing", "j2", "j6"]);
  assert.deepEqual(resolved.map((j) => j.id), ["j2", "j6"]);
});

