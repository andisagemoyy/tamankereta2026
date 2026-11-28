import { db, json } from "../lib/db.mjs";

export default async (req) => {
  try {
    const id = Number(new URL(req.url).searchParams.get("id"));
    if (!id) return json({ error: "ID dokumen diperlukan." }, 400);
    const [docRes, ruleRes] = await Promise.all([
      db().query("SELECT * FROM documents WHERE id=$1", [id]),
      db().query("SELECT * FROM rules WHERE document_id=$1 ORDER BY id", [id]),
    ]);
    if (!docRes.rows[0]) return json({ error: "Dokumen tidak ditemukan." }, 404);
    return json({ document: docRes.rows[0], rules: ruleRes.rows });
  } catch (error) {
    console.error(error);
    return json({ error: "Gagal membaca detail dokumen.", detail: error.message }, 500);
  }
};

export const config = { path: "/api/document", method: "GET" };
