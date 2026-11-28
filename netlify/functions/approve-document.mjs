import { json, requireAdmin } from "../lib/http.mjs";
import { approveDocument } from "../lib/service.mjs";
import { mutateState } from "../lib/store.mjs";

export default async (req) => {
  const unauthorized = requireAdmin(req);
  if (unauthorized) return unauthorized;
  try {
    const body = await req.json();
    const id = Number(body.documentId);
    const promote = Array.isArray(body.promoteAdditionalRuleIds) ? body.promoteAdditionalRuleIds.map(Number).filter(Boolean) : [];
    if (!id) return json({ error: "documentId diperlukan." }, 400);
    const result = await mutateState((state) => approveDocument(state, id, promote));
    return result ? json(result) : json({ error: "Dokumen tidak ditemukan." }, 404);
  } catch (error) {
    console.error(error);
    return json({ error: "Gagal menerapkan dokumen.", detail: error.message }, 500);
  }
};
export const config = { path: "/api/documents/approve", method: "POST" };
