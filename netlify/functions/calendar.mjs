import { isIsoDate, json, todayJakarta } from "../lib/http.mjs";
import { buildCalendar } from "../lib/service.mjs";
import { readState } from "../lib/store.mjs";

export default async (req) => {
  try {
    const url = new URL(req.url);
    const from = url.searchParams.get("from") || todayJakarta();
    const days = Math.min(Math.max(Number(url.searchParams.get("days") || 31), 1), 62);
    if (!isIsoDate(from)) return json({ error: "Format from harus YYYY-MM-DD." }, 400);
    return json({ from, days, calendar: buildCalendar(await readState(), from, days) });
  } catch (error) {
    console.error(error);
    return json({ error: "Gagal membuat kalender.", detail: error.message }, 500);
  }
};
export const config = { path: "/api/calendar", method: "GET" };
