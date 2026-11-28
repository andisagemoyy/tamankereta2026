import { json, requireAdmin } from "../lib/http.mjs";
import { noticeToPush, sendToAll } from "../lib/push.mjs";
import { addManualDocument } from "../lib/service.mjs";
import { mutateState } from "../lib/store.mjs";

export default async (req) => {
  const unauthorized = requireAdmin(req);
  if (unauthorized) return unauthorized;
  try {
    const body = await req.json();
    const result = await mutateState((state) => addManualDocument(state, body));
    if (result.error) return json({ error: result.error }, result.status);
    let push = null;
    if (result.notice) {
      try {
        push = await Promise.race([sendToAll(noticeToPush(result.notice)), new Promise((r) => setTimeout(() => r({ timeout: true }), 9000))]);
      } catch (error) { push = { error: error.message }; }
    }
    return json({ ...result, push });
  } catch (error) {
    console.error(error);
    return json({ error: "Gagal menyimpan input manual.", detail: error.message }, 500);
  }
};
export const config = { path: "/api/documents/manual", method: "POST" };
