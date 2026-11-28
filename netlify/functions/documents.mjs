import { json } from "../lib/http.mjs";
import { listDocuments } from "../lib/service.mjs";
import { readState } from "../lib/store.mjs";

export default async () => {
  try {
    return json({ documents: listDocuments(await readState()) });
  } catch (error) {
    console.error(error);
    return json({ error: "Gagal membaca dokumen.", detail: error.message }, 500);
  }
};
export const config = { path: "/api/documents", method: "GET" };
