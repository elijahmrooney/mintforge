// HTTP client for the Mintforge Python sidecar (FastAPI on 127.0.0.1:8765).
// Everything is local — no cloud endpoints, ever.

const BASE = "http://127.0.0.1:8765";

// Small fetch wrapper with a timeout so a hung sidecar doesn't freeze the UI.
async function req(path, { method = "GET", body, headers, timeoutMs = 15000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body,
      signal: ctrl.signal,
    });
    if (!res.ok) {
      let detail = "";
      try {
        detail = (await res.json()).detail || "";
      } catch {
        /* response had no JSON body */
      }
      throw new Error(`${res.status} ${res.statusText}${detail ? ` — ${detail}` : ""}`);
    }
    return res;
  } finally {
    clearTimeout(timer);
  }
}

async function json(path, opts) {
  const res = await req(path, opts);
  return res.json();
}

export const api = {
  // ---- Health ------------------------------------------------------------
  // Returns: { status, cuda_available, gpu_name, vram_gb, model_loaded, weights_present }
  async health() {
    return json("/health", { timeoutMs: 4000 });
  },

  // ---- Model weights -----------------------------------------------------
  async weightsStatus() {
    return json("/weights/status", { timeoutMs: 6000 });
  },

  async startWeightsDownload() {
    return json("/weights/download", { method: "POST" });
  },

  async weightsDownloadProgress(id) {
    return json(`/weights/download/${id}`, { timeoutMs: 6000 });
  },

  // ---- Generation --------------------------------------------------------
  // images: { front, side, top, quarter } — each a File or null.
  async generate({ images, prompt, scale }) {
    const fd = new FormData();
    if (images?.front) fd.append("front", images.front);
    if (images?.side) fd.append("side", images.side);
    if (images?.top) fd.append("top", images.top);
    if (images?.quarter) fd.append("quarter", images.quarter);
    fd.append("prompt", prompt ?? "");
    fd.append("scale", scale ?? "");
    // No explicit Content-Type — the browser sets the multipart boundary.
    return json("/generate", { method: "POST", body: fd, timeoutMs: 20000 });
  },

  async generationStatus(id) {
    return json(`/generate/${id}`, { timeoutMs: 6000 });
  },

  meshUrl(id) {
    return `${BASE}/mesh/${id}.glb`;
  },

  // ---- Editing -----------------------------------------------------------
  async addPart({ sourceJob, partId }) {
    return json("/edit/add-part", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ source_job: sourceJob, part_id: partId }),
      timeoutMs: 20000,
    });
  },

  // ---- Slicing -----------------------------------------------------------
  async slice({ sourceJob, printer, scale, resin }) {
    return json("/slice", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ source_job: sourceJob, printer, scale, resin }),
      timeoutMs: 30000,
    });
  },
};

// Poll a generation job until it reaches a terminal state.
// onProgress receives the full job object on every tick.
export async function waitForJob(jobId, onProgress, { intervalMs = 2000 } = {}) {
  // Terminal states from the sidecar contract.
  const done = new Set(["complete", "error"]);
  // eslint-disable-next-line no-constant-condition
  while (true) {
    let job;
    try {
      job = await api.generationStatus(jobId);
    } catch (e) {
      // Treat a transient poll failure as non-fatal; report and keep trying.
      onProgress?.({ state: "polling", error: String(e.message || e) });
      await sleep(intervalMs);
      continue;
    }
    onProgress?.(job);
    if (done.has(job.state)) return job;
    await sleep(intervalMs);
  }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
