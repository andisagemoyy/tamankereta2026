import pg from "pg";
import { addDays, buildCalendarFromContext, buildDayFromContext, normalizeKa } from "./calendar-engine.mjs";
export { buildDayFromContext, normalizeKa, kaKey } from "./calendar-engine.mjs";

// Ekspresi SQL kunci nomor KA (awalan R diabaikan), padanan kaKey() di JavaScript.
export const sqlKaKey = (col) => `regexp_replace(UPPER(REPLACE(${col},' ','')), '^R([0-9])', '\\1')`;

// Kolom DATE dikembalikan sebagai string "YYYY-MM-DD" apa adanya,
// supaya tidak bergeser sehari akibat konversi zona waktu server.
pg.types.setTypeParser(1082, (value) => value);

let pool;

// Tanggal hari ini menurut WIB (Asia/Jakarta), bukan UTC.
export function todayJakarta() {
  const parts = new Intl.DateTimeFormat("en", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

export function db() {
  const connectionString = process.env.SUPABASE_DATABASE_URL;
  if (!connectionString) throw new Error("SUPABASE_DATABASE_URL belum dikonfigurasi di Netlify Environment Variables.");
  if (!pool) {
    pool = new pg.Pool({ connectionString, max: 2, idleTimeoutMillis: 20_000, connectionTimeoutMillis: 10_000, allowExitOnIdle: true, ssl: { rejectUnauthorized: false } });
  }
  return pool;
}

export function requireAdmin(req) {
  const configured = process.env.ADMIN_KEY;
  if (!configured) return new Response(JSON.stringify({ error: "ADMIN_KEY belum dikonfigurasi di Netlify Environment Variables." }), { status: 503, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  const supplied = req.headers.get("x-admin-key");
  if (!supplied || supplied !== configured) return new Response(JSON.stringify({ error: "Kunci admin tidak valid." }), { status: 401, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  return null;
}

export function json(data, status = 200) {
  return Response.json(data, { status, headers: { "cache-control": "no-store, no-cache, must-revalidate, max-age=0", pragma: "no-cache", expires: "0" } });
}

async function loadContext(fromDate, toDate) {
  const client = db();
  const [trainsRes, historyRes, rulesRes, snapsRes, additionalRes] = await Promise.all([
    client.query("SELECT * FROM trains WHERE active = TRUE AND stabling = 'DAO' ORDER BY sort_order, id"),
    client.query(`SELECT * FROM formation_history WHERE effective_start <= $2::date AND (effective_end IS NULL OR effective_end >= $1::date) ORDER BY train_id, effective_start, id`, [fromDate, toDate]),
    client.query(`SELECT r.*, d.doc_type, d.doc_number, d.issued_at FROM rules r JOIN documents d ON d.id = r.document_id WHERE r.approved = TRUE AND r.scope = 'ACTIVE_DAO_RULE' AND COALESCE(r.materialized, FALSE) = FALSE AND r.effective_start IS NOT NULL AND r.effective_start <= $2::date AND (r.effective_end IS NULL OR r.effective_end >= $1::date OR r.validity_mode='OPEN_ENDED') ORDER BY d.issued_at NULLS FIRST, r.id`, [fromDate, toDate]),
    client.query(`SELECT * FROM daily_snapshots WHERE snapshot_date BETWEEN $1::date AND $2::date`, [fromDate, toDate]),
    client.query(`SELECT s.*, d.doc_type, d.doc_number FROM additional_services s JOIN documents d ON d.id = s.document_id WHERE s.approved = TRUE AND s.active = TRUE AND s.stabling = 'DAO' AND s.effective_start IS NOT NULL AND s.effective_start <= $2::date AND (s.effective_end IS NULL OR s.effective_end >= $1::date OR s.validity_mode='OPEN_ENDED') ORDER BY s.id`, [fromDate, toDate]),
  ]);
  return { trains: trainsRes.rows, historyRows: historyRes.rows, rules: rulesRes.rows, snapshots: snapsRes.rows, additionalServices: additionalRes.rows };
}

export async function buildDay(dateStr) {
  const context = await loadContext(dateStr, dateStr);
  return buildDayFromContext(dateStr, context);
}

export async function buildCalendar(fromDate, days = 31) {
  const lastDate = addDays(fromDate, days - 1);
  const context = await loadContext(fromDate, lastDate);
  return buildCalendarFromContext(fromDate, days, context);
}
