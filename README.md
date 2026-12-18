# Job board starter

A small job board for an insiderOne work sample. It is made up: the jobs and
companies are not real.

## Run it

You need Node 20 or newer. There are no packages to install.

```
npm start      # then open http://localhost:3000
npm test       # runs the tests in test/
```

## What is here

- `server.js`: the web server. Serves `GET /`, `GET /app.js`, `GET /api/jobs?q=`, and the saved jobs endpoints (`GET /api/saved`, `POST /api/saved`, `DELETE /api/saved/:jobId`).
- `lib/jobs.js`: reading and searching the jobs. Pure functions.
- `lib/saved.js`: loading, deduplicating, removing, and resolving saved job IDs stored in `saved.json`.
- `jobs.json`: the jobs.
- `public/`: the page and its script.
- `test/`: unit and HTTP integration tests, using Node's built-in test runner.

## Saved jobs feature

### What was built
- **Persistence (`lib/saved.js`)**: Saves bookmarked job IDs to `saved.json` on the server. Handles a missing or empty file (`[]`), deduplicates repeated entries, uses a per-file write lock with atomic temp-file renames to avoid race conditions or partial writes, and hydrates saved IDs against `jobs.json`.
- **API (`server.js`)**:
  - `GET /api/saved`: returns the saved jobs list as JSON.
  - `POST /api/saved` with `{ "jobId": "..." }`: validates the JSON object and `jobId` (`400` on invalid/empty/non-object JSON or missing/non-string `jobId`, `404` on unknown `jobId`, `413` if body exceeds 16 KB with `Connection: close`), and saves once (`201` on first save, `200` if already saved).
  - `DELETE /api/saved/:jobId`: removes a saved job (`200` when removed, `404` if not currently saved or for nested paths, `400` if the ID is empty or malformed).
- **UI (`public/index.html`, `public/app.js`)**: Adds a **Save** button on each job (labeled **Saved** and disabled once bookmarked), a **Saved jobs** section on the same page with an empty state and **Remove** buttons, error display, request-ID guards against out-of-order responses, and reload persistence.
- **Tests (`test/saved.test.js`, `test/server.test.js`)**: Unit tests for `lib/saved.js` and HTTP integration tests using isolated temporary directories and `createApp({ savedPath })`, verifying status codes, `Content-Type: application/json`, empty/missing files, deduplication, invalid inputs, removal, and restart persistence.

### How to run it and tests
Requires Node 20 or newer, with no packages to install:
```
npm start      # starts the server on http://localhost:3000
npm test       # runs all unit and integration tests with node --test
```

### One decision and why
**Storing only job IDs in `saved.json` (instead of copying full job objects) with locked, atomic writes:** Keeping only IDs keeps `jobs.json` as the single source of truth so saved entries never go stale if a job's stipend or title changes. Serializing read-modify-write cycles per path and writing via a temp file + `rename` prevents concurrent requests or mid-write failures from corrupting `saved.json`, while passing `savedPath` into `createApp` lets tests stay isolated from workspace files.

### What I would do next
- Add per-user sessions or authentication so each student has their own saved list instead of sharing one server-wide `saved.json`.
- Move storage from a local JSON file to SQLite (or Postgres) for durable multi-user concurrency.
- Add a `.gitignore` entry for `saved.json` and subtle inline loading states during requests.

### Tool disclosure
An AI coding assistant drafted and audited the implementation (`lib/saved.js`, `server.js` endpoints, `public/` UI updates, and tests in `test/`), including hardening empty-file handling, atomic writes, `Content-Type` assertions, and stale-response guards. All changes were reviewed and verified with `npm test`.
