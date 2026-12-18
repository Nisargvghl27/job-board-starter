// Reading and updating saved job IDs in a JSON file.
import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const DEFAULT_SAVED_PATH = new URL("../saved.json", import.meta.url);

const writeQueues = new Map();

function normalizePathKey(path) {
  return path instanceof URL ? fileURLToPath(path) : resolve(String(path));
}

/** Serialize read-modify-write operations targeting the same file path. */
function withFileLock(path, task) {
  const key = normalizePathKey(path);
  const previous = writeQueues.get(key) ?? Promise.resolve();
  const next = previous.catch(() => {}).then(task);
  const cleanup = next.finally(() => {
    if (writeQueues.get(key) === cleanup) {
      writeQueues.delete(key);
    }
  });
  writeQueues.set(key, cleanup);
  return next;
}

/** Load saved job IDs from disk, returning [] if the file is missing or empty. */
export async function loadSavedIds(path = DEFAULT_SAVED_PATH) {
  try {
    const raw = await readFile(path, "utf8");
    if (!raw.trim()) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      throw new Error("Saved jobs file must contain a JSON array");
    }
    return [...new Set(parsed.filter((id) => typeof id === "string"))];
  } catch (err) {
    if (err.code === "ENOENT") return [];
    throw err;
  }
}

async function writeSavedIds(ids, path) {
  const filePath = normalizePathKey(path);
  await mkdir(dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
  try {
    await writeFile(tempPath, `${JSON.stringify(ids, null, 2)}\n`, "utf8");
    await rename(tempPath, filePath);
  } catch (err) {
    await unlink(tempPath).catch(() => {});
    throw err;
  }
}

/** Save a job ID once; duplicates are ignored while preserving existing order. */
export function addSavedId(jobId, path = DEFAULT_SAVED_PATH) {
  return withFileLock(path, async () => {
    const ids = await loadSavedIds(path);
    if (ids.includes(jobId)) {
      return { ids, added: false };
    }
    const nextIds = [...ids, jobId];
    await writeSavedIds(nextIds, path);
    return { ids: nextIds, added: true };
  });
}

/** Remove a job ID from disk if present. */
export function removeSavedId(jobId, path = DEFAULT_SAVED_PATH) {
  return withFileLock(path, async () => {
    const ids = await loadSavedIds(path);
    const nextIds = ids.filter((id) => id !== jobId);
    if (nextIds.length === ids.length) {
      return { ids, removed: false };
    }
    await writeSavedIds(nextIds, path);
    return { ids: nextIds, removed: true };
  });
}

/** Map unique saved job IDs to full job objects, skipping any IDs not in the catalog. */
export function resolveSavedJobs(jobs, savedIds) {
  const byId = new Map(jobs.map((job) => [job.id, job]));
  const seen = new Set();
  const resolved = [];
  for (const id of savedIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    const job = byId.get(id);
    if (job) resolved.push(job);
  }
  return resolved;
}

