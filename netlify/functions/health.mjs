import { db, json } from "../lib/db.mjs";
export default async () => {
  try {
    const { rows } = await db().query("SELECT NOW() AS now, COUNT(*)::int AS trains FROM trains WHERE active=TRUE");
    return json({ ok: true, database: true, provider: "Supabase PostgreSQL", ...rows[0] });
  } catch (error) {
    return json({ ok: false, database: false, provider: "Supabase PostgreSQL", error: error.message }, 500);
  }
};
export const config = { path: "/api/health", method: "GET" };
