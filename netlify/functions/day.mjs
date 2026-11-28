import { todayJakarta, buildDay, json } from "../lib/db.mjs";

export default async (req) => {
  try {
    const url = new URL(req.url);
    const date = url.searchParams.get("date") || todayJakarta();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return json({ error: "Format tanggal harus YYYY-MM-DD." }, 400);
    const trains = await buildDay(date);
    const summary = {
      total: trains.length,
      jalan: trains.filter((t) => t.status === "JALAN").length,
      batal: trains.filter((t) => t.status === "BATAL").length,
      modified: trains.filter((t) => t.modified).length,
    };
    return json({ date, summary, trains });
  } catch (error) {
    console.error(error);
    return json({ error: "Gagal menghitung operasi harian.", detail: error.message }, 500);
  }
};

export const config = { path: "/api/day", method: "GET" };
