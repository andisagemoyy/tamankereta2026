import { json, requireAdmin } from "../lib/http.mjs";
import { approveDocument } from "../lib/service.mjs";
import { mutateState } from "../lib/store.mjs";
import { noticeToPush, sendToAll } from "../lib/push.mjs";

export default async (req) => {
  const unauthorized = requireAdmin(req);
  if (unauthorized) return unauthorized;
  try {
    const body = await req.json();
    const id = Number(body.documentId);
    const promote = Array.isArray(body.promoteAdditionalRuleIds) ? body.promoteAdditionalRuleIds.map(Number).filter(Boolean) : [];
    if (!id) return json({ error: "documentId diperlukan." }, 400);
    const result = await mutateState((state) => approveDocument(state, id, promote));
    if (!result) return json({ error: "Dokumen tidak ditemukan." }, 404);
    // Kirim notifikasi HP; kegagalan push tidak membatalkan penerapan dokumen.
    let push = null;
    if (result.notice) {
      try {
        push = await Promise.race([sendToAll(noticeToPush(result.notice)), new Promise((r) => setTimeout(() => r({ timeout: true }), 9000))]);
      } catch (error) {
        push = { error: error.message };
      }
    }
    return json({ ...result, push });
  } catch (error) {
    console.error(error);
    return json({ error: "Gagal menerapkan dokumen.", detail: error.message }, 500);
  }
};
export const config = { path: "/api/documents/approve", method: "POST" };
