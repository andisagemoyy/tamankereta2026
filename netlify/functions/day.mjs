import { isIsoDate, json, todayJakarta } from "../lib/http.mjs";
import { buildDay } from "../lib/service.mjs";
import { readState } from "../lib/store.mjs";

export default async (req) => {
  try {
    const date = new URL(req.url).searchParams.get("date") || todayJakarta();
    if (!isIsoDate(date)) return json({ error: "Format tanggal harus YYYY-MM-DD." }, 400);
    const trains = buildDay(await readState(), date);
    const summary = {
      total: trains.length,
      jalan: trains.filter((t) => t.status === "JALAN").length,
      batal: trains.filter((t) => t.status === "BATAL").length,
      tidakJalan: trains.filter((t) => t.status === "TIDAK_JALAN").length,
      modified: trains.filter((t) => t.modified).length,
    };
    return json({ date, summary, trains });
  } catch (error) {
    console.error(error);
    return json({ error: "Gagal menghitung operasi harian.", detail: error.message }, 500);
  }
};
export const config = { path: "/api/day", method: "GET" };
