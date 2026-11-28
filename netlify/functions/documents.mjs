import { db, json } from "../lib/db.mjs";

export default async () => {
  try {
    const { rows } = await db().query(`
      SELECT d.id, d.doc_type, d.doc_number, d.issued_at, d.filename, d.status, d.created_at,
             COUNT(r.id)::int AS rule_count,
             COUNT(r.id) FILTER (WHERE r.scope='ACTIVE_DAO_RULE')::int AS dao_rule_count,
             COUNT(r.id) FILTER (WHERE r.scope='ADDITIONAL_DAO_RULE')::int AS additional_rule_count,
             COUNT(r.id) FILTER (WHERE r.scope='REVIEW_ADDITIONAL_DAO')::int AS additional_review_count,
             COUNT(r.id) FILTER (WHERE r.scope='IGNORED_NON_DAO')::int AS ignored_non_dao_count,
             COUNT(r.id) FILTER (WHERE r.scope='EXTERNAL_DEPENDENCY')::int AS external_rule_count
      FROM documents d LEFT JOIN rules r ON r.document_id=d.id
      GROUP BY d.id ORDER BY d.created_at DESC
    `);
    return json({ documents: rows });
  } catch (error) {
    console.error(error);
    return json({ error: "Gagal membaca dokumen.", detail: error.message }, 500);
  }
};

export const config = { path: "/api/documents", method: "GET" };
