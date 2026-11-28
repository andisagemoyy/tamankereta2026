import { db, json, kaKey, requireAdmin, sqlKaKey } from "../lib/db.mjs";
import { applyFormationOperations } from "../lib/parser.mjs";

export default async (req) => {
  const unauthorized = requireAdmin(req);
  if (unauthorized) return unauthorized;
  try {
    const body = await req.json();
    const id = Number(body.documentId);
    const promoteAdditionalRuleIds = Array.isArray(body.promoteAdditionalRuleIds)
      ? body.promoteAdditionalRuleIds.map(Number).filter(Boolean)
      : [];
    if (!id) return json({ error: "documentId diperlukan." }, 400);

    const conn = await db().connect();
    try {
      await conn.query("BEGIN");
      const doc = await conn.query("SELECT * FROM documents WHERE id=$1 FOR UPDATE", [id]);
      if (!doc.rows[0]) {
        await conn.query("ROLLBACK");
        return json({ error: "Dokumen tidak ditemukan." }, 404);
      }
      const document = doc.rows[0];

      if (promoteAdditionalRuleIds.length) {
        await conn.query(`
          UPDATE rules SET scope='ADDITIONAL_DAO_RULE', ignored_reason=NULL
          WHERE document_id=$1 AND scope='REVIEW_ADDITIONAL_DAO' AND id = ANY($2::bigint[])
        `, [id, promoteAdditionalRuleIds]);
      }

      const approved = await conn.query(`
        UPDATE rules SET approved=TRUE
        WHERE document_id=$1 AND scope IN ('ACTIVE_DAO_RULE','ADDITIONAL_DAO_RULE') AND approved=FALSE
        RETURNING *
      `, [id]);

      const materialized = [];
      for (const rule of approved.rows) {
        if (rule.scope !== "ACTIVE_DAO_RULE") continue;
        if (String(rule.validity_mode || "").toUpperCase() !== "OPEN_ENDED") continue;
        if ((!rule.sf_after && !(Array.isArray(rule.operations_json) && rule.operations_json.length)) || rule.status_action) continue;
        if (!rule.effective_start) continue;

        const ka = kaKey(rule.ka_no);
        const trainRes = await conn.query(`
          SELECT * FROM trains
          WHERE active=TRUE AND stabling='DAO'
            AND (${sqlKaKey("ka_arrival")}=$1 OR ${sqlKaKey("ka_departure")}=$1)
          LIMIT 1
        `, [ka]);
        const train = trainRes.rows[0];
        if (!train) continue;

        const baselineRes = await conn.query(`
          SELECT formation FROM formation_history
          WHERE train_id=$1
            AND effective_start <= $2::date
            AND (effective_end IS NULL OR effective_end >= $2::date)
          ORDER BY effective_start DESC, id DESC
          LIMIT 1
        `, [train.id, rule.effective_start]);
        const baselineFormation = baselineRes.rows[0]?.formation || train.original_formation;
        const materializedFormation = rule.sf_after || applyFormationOperations(baselineFormation, rule.operations_json || []);

        // Tutup realisasi persistent sebelumnya tepat sebelum perubahan baru berlaku.
        await conn.query(`
          UPDATE formation_history
          SET effective_end = CASE
                WHEN effective_start < $2::date THEN ($2::date - INTERVAL '1 day')::date
                ELSE effective_start
              END,
              updated_at=NOW()
          WHERE train_id=$1
            AND effective_start <= $2::date
            AND (effective_end IS NULL OR effective_end >= $2::date)
        `, [train.id, rule.effective_start]);

        const source = `${document.doc_type}/${document.doc_number || "?"}${rule.clause ? ` ${rule.clause}` : ""}`;
        const hist = await conn.query(`
          INSERT INTO formation_history(train_id, effective_start, effective_end, formation, source, document_id, rule_id, notes, observed_as_of)
          VALUES($1,$2,NULL,$3,$4,$5,$6,$7,CURRENT_DATE)
          ON CONFLICT (rule_id) DO UPDATE SET
            formation=EXCLUDED.formation, source=EXCLUDED.source, notes=EXCLUDED.notes, effective_start=EXCLUDED.effective_start, effective_end=NULL, updated_at=NOW()
          RETURNING *
        `, [train.id, rule.effective_start, materializedFormation, source, document.id, rule.id, rule.notes]);
        materialized.push(hist.rows[0]);
        await conn.query("UPDATE rules SET materialized=TRUE WHERE id=$1", [rule.id]);
      }

      // KA tambahan yang sudah lolos filter DAO menjadi aktif sesuai rentang tanggal WAM/JOP.
      await conn.query(`
        UPDATE additional_services s
        SET approved=TRUE, updated_at=NOW()
        FROM rules r
        WHERE s.rule_id=r.id AND r.document_id=$1 AND r.approved=TRUE AND r.scope='ADDITIONAL_DAO_RULE'
      `, [id]);

      const ignoredRes = await conn.query(`
        SELECT id, ka_no, scope, ignored_reason FROM rules
        WHERE document_id=$1 AND scope IN ('IGNORED_NON_DAO','EXTERNAL_DEPENDENCY','REVIEW_ADDITIONAL_DAO')
        ORDER BY id
      `, [id]);

      await conn.query("UPDATE documents SET status='APPROVED' WHERE id=$1", [id]);
      await conn.query("COMMIT");
      return json({
        ok: true,
        approvedRules: approved.rows,
        persistentUpdates: materialized,
        ignoredRules: ignoredRes.rows,
      });
    } catch (error) {
      await conn.query("ROLLBACK");
      throw error;
    } finally {
      conn.release();
    }
  } catch (error) {
    console.error(error);
    return json({ error: "Gagal menyetujui dokumen.", detail: error.message }, 500);
  }
};

export const config = { path: "/api/documents/approve", method: "POST" };
