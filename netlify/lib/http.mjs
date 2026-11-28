import { timingSafeEqual } from "node:crypto";

export function json(data, status = 200) {
  return Response.json(data, { status, headers: { "cache-control": "no-store, no-cache, must-revalidate, max-age=0", pragma: "no-cache", expires: "0" } });
}

export function requireAdmin(req) {
  const configured = process.env.ADMIN_KEY;
  if (!configured) return json({ error: "ADMIN_KEY belum diisi di Netlify (Site configuration → Environment variables)." }, 503);
  const supplied = req.headers.get("x-admin-key") || "";
  const a = Buffer.from(supplied);
  const b = Buffer.from(configured);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return json({ error: "Kunci admin salah." }, 401);
  return null;
}

// Tanggal hari ini menurut WIB (Asia/Jakarta), bukan UTC.
export function todayJakarta() {
  const parts = new Intl.DateTimeFormat("en", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

export const isIsoDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ""));
