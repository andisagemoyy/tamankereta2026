import { json } from "../lib/http.mjs";
import { listNotices } from "../lib/service.mjs";
import { readState } from "../lib/store.mjs";

export default async () => {
  try {
    return json({ notices: listNotices(await readState()) });
  } catch (error) {
    console.error(error);
    return json({ error: "Gagal membaca pemberitahuan.", detail: error.message }, 500);
  }
};
export const config = { path: "/api/updates", method: "GET" };
