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
  const history = MASTER_TRAINS.map((t, i) => ({
    id: i + 1, train_id: t.id, effective_start: GAPEKA_START, effective_end: null,
    formation: t.original_formation, source: BASELINE_SOURCE, document_id: null, rule_id: null, notes: null,
  }));
  return {
    version: 1,
    seq: { document: 0, rule: 0, history: history.length, snapshot: 0, additional: 0 },
    documents: [], rules: [], history, snapshots: [], additional: [],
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

export async function saveBlob(key, data, metadata = {}) {
  await store().set(key, data, { metadata });
}
