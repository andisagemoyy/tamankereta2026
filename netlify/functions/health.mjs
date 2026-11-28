import { json } from "../lib/http.mjs";
import { GAPEKA_NAME, MASTER_TRAINS } from "../lib/master.mjs";
import { readState } from "../lib/store.mjs";

export default async () => {
  try {
    const state = await readState();
    return json({ ok: true, storage: "Netlify Blobs", gapeka: GAPEKA_NAME, trains: MASTER_TRAINS.length, documents: state.documents.length });
  } catch (error) {
    return json({ ok: false, storage: "Netlify Blobs", error: error.message }, 500);
  }
};
export const config = { path: "/api/health", method: "GET" };
