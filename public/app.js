const list = document.getElementById("jobs");
const savedCount = document.getElementById("saved-count");
const savedList = document.getElementById("saved");
const savedEmpty = document.getElementById("saved-empty");
const errorBox = document.getElementById("error");
const search = document.getElementById("search");

let currentJobs = [];
let savedJobs = [];
let searchRequestId = 0;
let savedRequestId = 0;

function showError(message) {
  errorBox.textContent = message;
}

function clearError() {
  errorBox.textContent = "";
}

async function requestJson(url, options) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error ?? `Request failed (${res.status})`);
  }
  return data;
}

function formatJob(job) {
  return `${job.title} at ${job.company}, ${job.location}. Rs ${job.stipend.toLocaleString("en-IN")} a month.`;
}

function createJobItem(job, { label, disabled = false, onClick }) {
  const li = document.createElement("li");
  const text = document.createElement("span");
  text.textContent = formatJob(job);

  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.disabled = disabled;
  button.addEventListener("click", async () => {
    button.disabled = true;
    try {
      await onClick();
      clearError();
    } catch (err) {
      showError(err.message);
      button.disabled = disabled;
    }
  });

  li.append(text, button);
  return li;
}

function renderJobs() {
  const savedIds = new Set(savedJobs.map((job) => job.id));
  list.innerHTML = "";
  for (const job of currentJobs) {
    const isSaved = savedIds.has(job.id);
    list.append(
      createJobItem(job, {
        label: isSaved ? "Saved" : "Save",
        disabled: isSaved,
        onClick: () => saveJob(job.id),
      })
    );
  }
}

function renderSaved() {
  savedCount.textContent = `(${savedJobs.length})`;
  savedList.innerHTML = "";
  savedEmpty.hidden = savedJobs.length > 0;
  for (const job of savedJobs) {
    savedList.append(
      createJobItem(job, {
        label: "Remove",
        onClick: () => removeJob(job.id),
      })
    );
  }
}

async function loadSaved() {
  const reqId = ++savedRequestId;
  const data = await requestJson("/api/saved");
  if (reqId !== savedRequestId) return;
  savedJobs = data;
  renderSaved();
  renderJobs();
}

async function show(query = "") {
  const reqId = ++searchRequestId;
  try {
    const jobs = await requestJson(`/api/jobs?q=${encodeURIComponent(query)}`);
    if (reqId !== searchRequestId) return;
    currentJobs = jobs;
    renderJobs();
    clearError();
  } catch (err) {
    if (reqId !== searchRequestId) return;
    showError(err.message);
  }
}

async function saveJob(jobId) {
  await requestJson("/api/saved", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jobId }),
  });
  await loadSaved();
}

async function removeJob(jobId) {
  await requestJson(`/api/saved/${encodeURIComponent(jobId)}`, {
    method: "DELETE",
  });
  await loadSaved();
}

async function init() {
  const jobsReqId = ++searchRequestId;
  const savedReqId = ++savedRequestId;
  try {
    const [jobs, saved] = await Promise.all([
      requestJson("/api/jobs?q="),
      requestJson("/api/saved"),
    ]);
    if (jobsReqId === searchRequestId) currentJobs = jobs;
    if (savedReqId === savedRequestId) savedJobs = saved;
    renderSaved();
    renderJobs();
    clearError();
  } catch (err) {
    showError(err.message);
  }
}

search.addEventListener("input", () => show(search.value));
init();
