import { db, json } from "../lib/db.mjs";

export default async () => {
  try {
    const { rows } = await db().query(`
      SELECT t.*,
             fh.formation AS current_realized_formation,
             fh.source AS current_realization_source,
             fh.effective_start AS current_realization_from,
             fh.effective_end AS current_realization_until,
             fh.notes AS current_realization_notes
      FROM trains t
      LEFT JOIN LATERAL (
        SELECT * FROM formation_history x
        WHERE x.train_id=t.id AND x.effective_end IS NULL
        ORDER BY x.effective_start DESC, x.id DESC LIMIT 1
      ) fh ON TRUE
      WHERE t.active=TRUE AND t.stabling='DAO'
      ORDER BY t.sort_order, t.id
    `);
    return json({ trains: rows });
  } catch (error) {
    console.error(error);
    return json({ error: "Gagal membaca master KA.", detail: error.message }, 500);
  }
};

export const config = { path: "/api/trains", method: "GET" };
