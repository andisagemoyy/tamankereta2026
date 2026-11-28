import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export function json(data, status = 200) {
  return Response.json(data, { status, headers: { "cache-control": "no-store, no-cache, must-revalidate, max-age=0", pragma: "no-cache", expires: "0" } });
}

const SESSION_HOURS = 12;
const adminUser = () => process.env.ADMIN_USERNAME || "admin";
const adminPassword = () => process.env.ADMIN_PASSWORD || process.env.ADMIN_KEY || "";
const sessionSecret = () => process.env.SESSION_SECRET || createHash("sha256").update(`tk2026:${adminUser()}:${adminPassword()}`).digest("hex");

function safeEqual(a, b) {
  const x = createHash("sha256").update(String(a)).digest();
  const y = createHash("sha256").update(String(b)).digest();
  return timingSafeEqual(x, y);
}
const sign = (payload) => createHmac("sha256", sessionSecret()).update(payload).digest("base64url");

/** Cek username + password admin. Mengembalikan token sesi (berlaku 12 jam) atau null. */
export function login(username, password) {
  if (!adminPassword()) return { error: "Password admin belum diatur di Netlify (ADMIN_PASSWORD).", status: 503 };
  const ok = safeEqual(String(username || "").trim().toLowerCase(), adminUser().toLowerCase()) & safeEqual(String(password || ""), adminPassword());
  if (!ok) return { error: "Username atau password salah.", status: 401 };
  const exp = Date.now() + SESSION_HOURS * 3600 * 1000;
  const payload = Buffer.from(JSON.stringify({ u: adminUser(), exp })).toString("base64url");
  return { token: `${payload}.${sign(payload)}`, expiresAt: new Date(exp).toISOString(), username: adminUser() };
}

function validToken(token) {
  const [payload, sig] = String(token || "").split(".");
  if (!payload || !sig || !safeEqual(sig, sign(payload))) return false;
  try { return JSON.parse(Buffer.from(payload, "base64url").toString()).exp > Date.now(); } catch { return false; }
}

/** Untuk endpoint yang mengubah data: wajib login admin. */
export function requireAdmin(req) {
  if (!adminPassword()) return json({ error: "Password admin belum diatur di Netlify (ADMIN_PASSWORD)." }, 503);
  const auth = req.headers.get("authorization") || "";
  if (auth.startsWith("Bearer ") && validToken(auth.slice(7))) return null;
  return json({ error: "Sesi admin berakhir atau belum masuk. Masuk sebagai admin dulu." }, 401);
}

// Tanggal hari ini menurut WIB (Asia/Jakarta), bukan UTC.
export function todayJakarta() {
  const parts = new Intl.DateTimeFormat("en", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

export const isIsoDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ""));
