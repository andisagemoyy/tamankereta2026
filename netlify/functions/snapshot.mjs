import { isIsoDate, json, requireAdmin } from "../lib/http.mjs";
import { normalizeKa } from "../lib/parser.mjs";
import { saveSnapshot } from "../lib/service.mjs";
import { mutateState } from "../lib/store.mjs";

export default async (req) => {
  const unauthorized = requireAdmin(req);
  if (unauthorized) return unauthorized;
  try {
    const body = await req.json();
    const date = String(body.date || "");
    const kaNo = normalizeKa(body.kaNo);
    const status = String(body.status || "JALAN").toUpperCase();
    if (!isIsoDate(date) || !kaNo) return json({ error: "Tanggal dan nomor KA wajib diisi." }, 400);
    if (!["JALAN", "BATAL"].includes(status)) return json({ error: "Status harus JALAN atau BATAL." }, 400);
    const result = await mutateState((state) => saveSnapshot(state, { date, kaNo, status, realizedFormation: body.realizedFormation, source: body.source, notes: body.notes }));
    return result.error ? json(result, 400) : json(result);
  } catch (error) {
    console.error(error);
    return json({ error: "Gagal menyimpan realisasi.", detail: error.message }, 500);
  }
};
export const config = { path: "/api/snapshot", method: "POST" };
