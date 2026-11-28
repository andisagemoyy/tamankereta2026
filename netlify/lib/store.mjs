// Penyimpanan data di Netlify Blobs (bawaan Netlify, tanpa database terpisah).
// Seluruh data operasional (dokumen, rule, riwayat stamformasi, realisasi, KA tambahan)
// disimpan dalam satu blob JSON "state". Penulisan memakai etag (onlyIfMatch) agar dua
// admin yang menyimpan bersamaan tidak saling menimpa.
import { getStore } from "@netlify/blobs";
import { BASELINE_SOURCE, GAPEKA_START, MASTER_TRAINS } from "./master.mjs";

const STORE_NAME = "tamankereta2026";
const STATE_KEY = "state-v1";

let testBackend = null;
/** Untuk test: ganti backend dengan objek yang punya getWithMetadata/setJSON/set. */
export function setStoreBackend(backend) { testBackend = backend; }

function store() {
  return testBackend || getStore({ name: STORE_NAME, consistency: "strong" });
}

export function emptyState() {
  const history = MASTER_TRAINS.map((t) => ({
    id: t.id, train_id: t.id, effective_start: GAPEKA_START, effective_end: null,
    formation: t.original_formation, source: BASELINE_SOURCE, document_id: null, rule_id: null, notes: null,
  }));
  return {
    version: 1,
    seq: { document: 0, rule: 0, history: Math.max(...MASTER_TRAINS.map((t) => t.id)), snapshot: 0, additional: 0, notice: 0 },
    documents: [], rules: [], history, snapshots: [], additional: [], notices: [],
  };
}

export function nextId(state, kind) {
  state.seq[kind] = (state.seq[kind] || 0) + 1;
  return state.seq[kind];
}

export async function readState() {
  const res = await store().getWithMetadata(STATE_KEY, { type: "json" });
  return res?.data ?? emptyState();
}

/** Baca state, jalankan fn (boleh mengubah state), simpan dengan pengecekan etag. */
export async function mutateState(fn) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await store().getWithMetadata(STATE_KEY, { type: "json" });
    const state = res?.data ?? emptyState();
    const result = await fn(state);
    const options = res ? (res.etag ? { onlyIfMatch: res.etag } : {}) : { onlyIfNew: true };
    const written = await store().setJSON(STATE_KEY, state, options);
    if (written?.modified !== false) return result;
  }
  throw new Error("Data sedang diubah admin lain. Coba simpan sekali lagi.");
}

/** JSON umum dengan etag (dipakai untuk daftar langganan notifikasi). */
export async function readJSON(key, fallback) {
  const res = await store().getWithMetadata(key, { type: "json" });
  return res?.data ?? fallback;
}
export async function mutateJSON(key, fallback, fn) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await store().getWithMetadata(key, { type: "json" });
    const value = res?.data ?? structuredClone(fallback);
    const result = await fn(value);
    const options = res ? (res.etag ? { onlyIfMatch: res.etag } : {}) : { onlyIfNew: true };
    const written = await store().setJSON(key, value, options);
    if (written?.modified !== false) return result;
  }
  throw new Error("Data sedang diubah. Coba lagi.");
}

export async function saveBlob(key, data, metadata = {}) {
  await store().set(key, data, { metadata });
}
