import { json } from "../lib/http.mjs";
import { getDocument } from "../lib/service.mjs";
import { readState } from "../lib/store.mjs";

export default async (req) => {
  try {
    const id = Number(new URL(req.url).searchParams.get("id"));
    if (!id) return json({ error: "ID dokumen diperlukan." }, 400);
    const found = getDocument(await readState(), id);
    return found ? json(found) : json({ error: "Dokumen tidak ditemukan." }, 404);
  } catch (error) {
    console.error(error);
    return json({ error: "Gagal membaca detail dokumen.", detail: error.message }, 500);
  }
};
export const config = { path: "/api/document", method: "GET" };
