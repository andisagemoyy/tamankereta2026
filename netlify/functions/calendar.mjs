import { todayJakarta, buildCalendar, json } from "../lib/db.mjs";

export default async (req) => {
  try {
    const url = new URL(req.url);
    const from = url.searchParams.get("from") || todayJakarta();
    const days = Math.min(Math.max(Number(url.searchParams.get("days") || 31), 1), 62);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) return json({ error: "Format from harus YYYY-MM-DD." }, 400);
    const calendar = await buildCalendar(from, days);
    return json({ from, days, calendar });
  } catch (error) {
    console.error(error);
    return json({ error: "Gagal membuat kalender.", detail: error.message }, 500);
  }
};

export const config = { path: "/api/calendar", method: "GET" };
