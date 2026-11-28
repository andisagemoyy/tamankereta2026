import { json } from "../lib/http.mjs";
import { addSubscription, pushConfigured, pushPublicKey, removeSubscription, validSubscription } from "../lib/push.mjs";

export default async (req) => {
  const path = new URL(req.url).pathname;
  try {
    if (req.method === "GET") {
      return pushConfigured() ? json({ publicKey: pushPublicKey() }) : json({ error: "Notifikasi HP belum diaktifkan di server." }, 503);
    }
    const body = await req.json().catch(() => ({}));
    if (path.endsWith("/subscribe")) {
      if (!validSubscription(body.subscription)) return json({ error: "Data langganan tidak valid." }, 400);
      await addSubscription(body.subscription);
      return json({ ok: true });
    }
    if (path.endsWith("/unsubscribe")) {
      if (typeof body.endpoint !== "string") return json({ error: "endpoint diperlukan." }, 400);
      await removeSubscription(body.endpoint);
      return json({ ok: true });
    }
    return json({ error: "Tidak ditemukan." }, 404);
  } catch (error) {
    console.error(error);
    return json({ error: "Gagal memproses langganan notifikasi.", detail: error.message }, 500);
  }
};
export const config = { path: ["/api/push/key", "/api/push/subscribe", "/api/push/unsubscribe"] };
