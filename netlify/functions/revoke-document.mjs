import { json, requireAdmin } from "../lib/http.mjs";
import { revokeDocument } from "../lib/service.mjs";
import { mutateState } from "../lib/store.mjs";

export default async (req) => {
  const unauthorized = requireAdmin(req);
  if (unauthorized) return unauthorized;
  try {
    const body = await req.json();
    const result = await mutateState((state) => revokeDocument(state, Number(body.documentId)));
    return result ? json(result) : json({ error: "Dokumen tidak ditemukan." }, 404);
  } catch (error) {
    console.error(error);
    return json({ error: "Gagal membatalkan penerapan.", detail: error.message }, 500);
  }
};
export const config = { path: "/api/documents/revoke", method: "POST" };
