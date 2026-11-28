import { db, json, kaKey, normalizeKa, requireAdmin, sqlKaKey } from "../lib/db.mjs";

export default async (req) => {
  const unauthorized = requireAdmin(req);
  if (unauthorized) return unauthorized;
  try {
    const body = await req.json();
    const date = String(body.date || "");
    const kaNo = normalizeKa(body.kaNo);
    const status = String(body.status || "JALAN").toUpperCase();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !kaNo) return json({ error: "Tanggal dan KA wajib." }, 400);
    if (!["JALAN", "BATAL"].includes(status)) return json({ error: "Status harus JALAN atau BATAL." }, 400);

    // Realisasi hanya boleh untuk KA yang termasuk Taman Kereta DAO atau KA tambahan DAO aktif.
    const key = kaKey(kaNo);
    const allowed = await db().query(`
      SELECT 1 FROM trains
      WHERE active=TRUE AND stabling='DAO'
        AND (${sqlKaKey("ka_arrival")}=$1 OR ${sqlKaKey("ka_departure")}=$1)
      UNION ALL
      SELECT 1 FROM additional_services
      WHERE approved=TRUE AND active=TRUE AND stabling='DAO' AND ${sqlKaKey("ka_no")}=$1
      LIMIT 1
    `, [key]);
    if (!allowed.rows.length) return json({ error: "KA ini bukan rangkaian stabling DAO dan tidak boleh masuk realisasi Taman Kereta Jakarta Kota." }, 400);

    const { rows } = await db().query(`
      INSERT INTO daily_snapshots(snapshot_date, ka_no, status, realized_formation, source, notes)
      VALUES($1,$2,$3,$4,$5,$6)
      ON CONFLICT(snapshot_date,ka_no) DO UPDATE SET
        status=EXCLUDED.status, realized_formation=EXCLUDED.realized_formation,
        source=EXCLUDED.source, notes=EXCLUDED.notes, updated_at=NOW()
      RETURNING *
    `, [date, kaNo, status, body.realizedFormation || null, body.source || null, body.notes || null]);
    return json({ snapshot: rows[0] });
  } catch (error) {
    console.error(error);
    return json({ error: "Gagal menyimpan realisasi.", detail: error.message }, 500);
  }
};

export const config = { path: "/api/snapshot", method: "POST" };
