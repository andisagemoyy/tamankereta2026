import pdfParse from "pdf-parse";
import { db, json, requireAdmin } from "../lib/db.mjs";
import { classifyRuleForDao, parseDocumentText } from "../lib/parser.mjs";
import { saveOriginalDocument } from "../lib/storage.mjs";

const MAX_FILE = 5 * 1024 * 1024;

async function getInput(req) {
  const type = req.headers.get("content-type") || "";
  if (type.includes("multipart/form-data")) {
    const form = await req.formData();
    const file = form.get("file");
    const pasted = String(form.get("text") || "").trim();
    if (file && typeof file.arrayBuffer === "function" && file.size > 0) {
      if (file.size > MAX_FILE) throw new Error("File maksimal 5 MB untuk MVP.");
      const bytes = Buffer.from(await file.arrayBuffer());
      let text;
      if ((file.type || "").includes("pdf") || String(file.name).toLowerCase().endsWith(".pdf")) {
        const parsed = await pdfParse(bytes);
        text = parsed.text;
      } else {
        text = bytes.toString("utf8");
      }
      return { text, bytes, filename: file.name || "dokumen", contentType: file.type || "application/octet-stream" };
    }
    return { text: pasted, bytes: null, filename: null, contentType: null };
  }
  const body = await req.json();
  return { text: String(body.text || ""), bytes: null, filename: body.filename || null, contentType: null };
}

export default async (req) => {
  const unauthorized = requireAdmin(req);
  if (unauthorized) return unauthorized;

  const client = db();
  try {
    const { text, bytes, filename, contentType } = await getInput(req);
    if (!text.trim()) return json({ error: "Teks dokumen kosong atau PDF tidak memiliki text layer." }, 400);

    const parsedRaw = parseDocumentText(text);
    const masterRes = await client.query("SELECT id, ka_arrival, ka_departure, name, stabling FROM trains WHERE active=TRUE AND stabling='DAO'");
    const classifiedRules = parsedRaw.rules.map((r) => classifyRuleForDao(r, masterRes.rows));
    const parsed = { ...parsedRaw, rules: classifiedRules };

    let storagePath = null;
    let storageWarning = null;
    if (bytes) {
      const stored = await saveOriginalDocument({ bytes, filename, contentType });
      storagePath = stored.path;
      storageWarning = stored.warning;
    }

    const conn = await client.connect();
    try {
      await conn.query("BEGIN");
      const docRes = await conn.query(`
        INSERT INTO documents(doc_type, doc_number, issued_at, filename, blob_key, raw_text, references_json, status)
        VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,'REVIEW') RETURNING *
      `, [parsed.docType, parsed.docNumber, parsed.issuedAt, filename, storagePath, text, JSON.stringify(parsed.references)]);
      const document = docRes.rows[0];
      const rules = [];

      for (const r of parsed.rules) {
        const rr = await conn.query(`
          INSERT INTO rules(document_id, clause, scope, daop_owner, effective_start, effective_end,
            explicit_dates_json, ka_no, train_name, route, sf_before, sf_after, operations_json,
            status_action, inherit_from_ka, notes, confidence, approved, validity_mode,
            target_kind, ignored_reason, materialized)
          VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11,$12,$13::jsonb,$14,$15,$16,$17,FALSE,$18,$19,$20,FALSE)
          RETURNING *
        `, [document.id, r.clause, r.scope, r.daopOwner, r.effectiveStart, r.effectiveEnd,
          JSON.stringify(r.explicitDates), r.kaNo, r.trainName, r.route, r.sfBefore, r.sfAfter,
          JSON.stringify(r.operations), r.statusAction, r.inheritFromKa, r.notes, r.confidence,
          r.validityMode, r.targetKind, r.ignoredReason]);
        rules.push(rr.rows[0]);
      }

      // KA tambahan otomatis tersimpan sebagai draft saat terdeteksi. Aktif setelah approval admin.
      for (const r of rules.filter((x) => ["ADDITIONAL_DAO_RULE", "REVIEW_ADDITIONAL_DAO"].includes(x.scope))) {
        await conn.query(`
          INSERT INTO additional_services(document_id, rule_id, ka_no, train_name, route, station, stabling,
            effective_start, effective_end, explicit_dates_json, validity_mode, formation, status, notes, approved, active)
          VALUES($1,$2,$3,$4,$5,$6,'DAO',$7,$8,$9::jsonb,$10,$11,$12,$13,FALSE,TRUE)
          ON CONFLICT(rule_id) DO UPDATE SET
            ka_no=EXCLUDED.ka_no, train_name=EXCLUDED.train_name, route=EXCLUDED.route,
            effective_start=EXCLUDED.effective_start, effective_end=EXCLUDED.effective_end,
            explicit_dates_json=EXCLUDED.explicit_dates_json, validity_mode=EXCLUDED.validity_mode,
            formation=EXCLUDED.formation, status=EXCLUDED.status, notes=EXCLUDED.notes
        `, [document.id, r.id, r.ka_no, r.train_name, r.route,
          r.route ? String(r.route).split("-")[0] : "GMR", r.effective_start, r.effective_end,
          JSON.stringify(r.explicit_dates_json || []), r.validity_mode || "UNKNOWN", r.sf_after,
          r.status_action || "JALAN", r.notes]);
      }

      await conn.query("COMMIT");
      const counts = {
        activeDao: rules.filter((r) => r.scope === "ACTIVE_DAO_RULE").length,
        additionalDao: rules.filter((r) => r.scope === "ADDITIONAL_DAO_RULE").length,
        additionalReview: rules.filter((r) => r.scope === "REVIEW_ADDITIONAL_DAO").length,
        ignoredNonDao: rules.filter((r) => r.scope === "IGNORED_NON_DAO").length,
        external: rules.filter((r) => r.scope === "EXTERNAL_DEPENDENCY").length,
      };
      return json({ document, rules, parsed, counts, storageWarning });
    } catch (error) {
      await conn.query("ROLLBACK");
      throw error;
    } finally {
      conn.release();
    }
  } catch (error) {
    console.error(error);
    return json({ error: "Gagal memproses dokumen.", detail: error.message }, 500);
  }
};

export const config = { path: "/api/documents/parse", method: "POST" };
