// Operasi Taman Kereta di atas state (lihat store.mjs). Fungsi di sini murni terhadap
// objek state sehingga mudah diuji tanpa Netlify.
import { addDays, buildCalendarFromContext, buildDayFromContext, dateOnly, kaKey } from "./calendar-engine.mjs";
import { ARRIVAL_TRAINS, MASTER_TRAINS } from "./master.mjs";
import { applyFormationOperations, classifyRuleForDao, parseDocumentText } from "./parser.mjs";
import { nextId } from "./store.mjs";

const nowIso = () => new Date().toISOString();
const overlaps = (start, end, mode, from, to) => {
  const s = dateOnly(start);
  if (!s || s > to) return false;
  const e = dateOnly(end);
  return !e || e >= from || String(mode).toUpperCase() === "OPEN_ENDED";
};
const docOf = (state, id) => state.documents.find((d) => d.id === id) || {};

export function findMasterTrain(ka) {
  const key = kaKey(ka);
  return key ? MASTER_TRAINS.find((t) => t.active !== false && kaKey(t.ka_no) === key) || null : null;
}

export function contextForRange(state, from, to) {
  const rules = state.rules
    .filter((r) => r.approved && r.scope === "ACTIVE_DAO_RULE" && !r.materialized)
    .filter((r) => overlaps(r.effective_start, r.effective_end, r.validity_mode, from, to))
    .map((r) => { const d = docOf(state, r.document_id); return { ...r, doc_type: d.doc_type, doc_number: d.doc_number, issued_at: d.issued_at }; })
    .sort((a, b) => String(a.issued_at || "").localeCompare(String(b.issued_at || "")) || a.id - b.id);
  const historyRows = state.history.filter((h) => dateOnly(h.effective_start) <= to && (!h.effective_end || dateOnly(h.effective_end) >= from));
  const snapshots = state.snapshots.filter((s) => s.snapshot_date >= from && s.snapshot_date <= to);
  const additionalServices = state.additional
    .filter((s) => s.approved && s.active !== false && String(s.stabling).toUpperCase() === "DAO")
    .filter((s) => overlaps(s.effective_start, s.effective_end, s.validity_mode, from, to))
    .map((s) => { const d = docOf(state, s.document_id); return { ...s, doc_type: d.doc_type, doc_number: d.doc_number }; });
  return { trains: MASTER_TRAINS, historyRows, rules, snapshots, additionalServices };
}

export const buildDay = (state, date) => buildDayFromContext(date, contextForRange(state, date, date));
export function buildCalendar(state, from, days) {
  return buildCalendarFromContext(from, days, contextForRange(state, from, addDays(from, days - 1)));
}

export function listTrains(state) {
  return MASTER_TRAINS.map((t) => {
    const cur = state.history
      .filter((h) => h.train_id === t.id && h.effective_end == null)
      .sort((a, b) => String(b.effective_start).localeCompare(String(a.effective_start)) || b.id - a.id)[0];
    return {
      ...t,
      current_realized_formation: cur?.formation ?? null,
      current_realization_source: cur?.source ?? null,
      current_realization_from: cur?.effective_start ?? null,
      current_realization_until: cur?.effective_end ?? null,
      current_realization_notes: cur?.notes ?? null,
    };
  });
}

export function listDocuments(state) {
  return state.documents.map((d) => {
    const rs = state.rules.filter((r) => r.document_id === d.id);
    const count = (scope) => rs.filter((r) => r.scope === scope).length;
    return {
      id: d.id, doc_type: d.doc_type, doc_number: d.doc_number, issued_at: d.issued_at, filename: d.filename,
      status: d.status, created_at: d.created_at, rule_count: rs.length,
      dao_rule_count: count("ACTIVE_DAO_RULE"), additional_rule_count: count("ADDITIONAL_DAO_RULE"),
      additional_review_count: count("REVIEW_ADDITIONAL_DAO"), ignored_non_dao_count: count("IGNORED_NON_DAO") + count("IGNORED_ARRIVAL"), ignored_arrival_count: count("IGNORED_ARRIVAL"),
      external_rule_count: count("EXTERNAL_DEPENDENCY"),
    };
  }).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
}

export function getDocument(state, id) {
  const document = state.documents.find((d) => d.id === id);
  if (!document) return null;
  return { document, rules: state.rules.filter((r) => r.document_id === id) };
}

/** Parse teks dokumen, saring DAO, simpan sebagai draft (status REVIEW). */
export function addParsedDocument(state, { text, filename = null, blobKey = null }) {
  const parsedRaw = parseDocumentText(text);
  const classified = parsedRaw.rules.map((r) => classifyRuleForDao(r, [...MASTER_TRAINS, ...ARRIVAL_TRAINS]));
  const created = nowIso();
  const document = {
    id: nextId(state, "document"), doc_type: parsedRaw.docType, doc_number: parsedRaw.docNumber, issued_at: parsedRaw.issuedAt,
    filename, blob_key: blobKey, text_key: null, references_json: parsedRaw.references, status: "REVIEW", created_at: created,
  };
  document.text_key = `doc-text/${document.id}`;
  state.documents.push(document);

  const rules = classified.map((r) => ({
    id: nextId(state, "rule"), document_id: document.id, clause: r.clause, scope: r.scope, daop_owner: r.daopOwner,
    validity_mode: r.validityMode, effective_start: r.effectiveStart, effective_end: r.effectiveEnd,
    explicit_dates_json: r.explicitDates || [], ka_no: (r.scope === "ACTIVE_DAO_RULE" && findMasterTrain(r.kaNo)?.ka_no) || r.kaNo,
    train_name: (r.scope === "ACTIVE_DAO_RULE" && findMasterTrain(r.kaNo)?.name) || r.trainName, route: r.route,
    sf_before: r.sfBefore, sf_after: r.sfAfter, operations_json: r.operations || [], status_action: r.statusAction,
    inherit_from_ka: r.inheritFromKa, notes: r.notes, confidence: Number(r.confidence), target_kind: r.targetKind,
    ignored_reason: r.ignoredReason, approved: false, materialized: false, created_at: created,
  }));
  state.rules.push(...rules);

  // KA tambahan tersimpan sebagai draft; aktif setelah admin menerapkan dokumen.
  for (const r of rules.filter((x) => ["ADDITIONAL_DAO_RULE", "REVIEW_ADDITIONAL_DAO"].includes(x.scope))) {
    state.additional.push({
      id: nextId(state, "additional"), document_id: document.id, rule_id: r.id, ka_no: r.ka_no, train_name: r.train_name,
      route: r.route, station: r.route ? String(r.route).split("-")[0] : "GMR", stabling: "DAO",
      effective_start: r.effective_start, effective_end: r.effective_end, explicit_dates_json: r.explicit_dates_json,
      validity_mode: r.validity_mode || "UNKNOWN", formation: r.sf_after, status: r.status_action || "JALAN",
      notes: r.notes, approved: false, active: true, created_at: created,
    });
  }

  const count = (scope) => rules.filter((r) => r.scope === scope).length;
  return {
    document, rules, parsed: { ...parsedRaw, rules: classified },
    counts: { activeDao: count("ACTIVE_DAO_RULE"), additionalDao: count("ADDITIONAL_DAO_RULE"), additionalReview: count("REVIEW_ADDITIONAL_DAO"), ignoredNonDao: count("IGNORED_NON_DAO"), ignoredArrival: count("IGNORED_ARRIVAL"), external: count("EXTERNAL_DEPENDENCY") },
  };
}

const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
export function tanggalPendek(iso) {
  const [y, m, d] = String(iso || "").slice(0, 10).split("-").map(Number);
  return y ? `${d} ${BULAN[m - 1]} ${y}` : "";
}
function periodeRule(r) {
  const s = dateOnly(r.effective_start);
  const e = dateOnly(r.effective_end);
  if (String(r.validity_mode).toUpperCase() === "OPEN_ENDED") return `mulai ${tanggalPendek(s)}`;
  if (Array.isArray(r.explicit_dates_json) && r.explicit_dates_json.length > 1) return `tanggal ${r.explicit_dates_json.map(tanggalPendek).join(", ")}`;
  return e && e !== s ? `${tanggalPendek(s)} s.d. ${tanggalPendek(e)}` : tanggalPendek(s);
}
function isiPerubahan(r, train) {
  const ops = (r.operations_json || []).filter((o) => o.action !== "CANCEL").map((o) => `${o.action === "ADD" ? "tambah" : "lepas"} ${o.raw}`);
  if (r.status_action === "BATAL") return "dibatalkan";
  const parts = [];
  if (r.scope === "ADDITIONAL_DAO_RULE") parts.push("KA tambahan stabling DAO");
  else if (r.status_action === "JALAN" || (train && train.service_type === "FAKULTATIF")) parts.push("dijalankan");
  if (r.sf_after) parts.push(`SF menjadi ${r.sf_after}`);
  else if (ops.length) parts.push(ops.join(", "));
  return parts.join(", ") || "ada perubahan";
}

/** Ringkasan untuk notifikasi: satu pemberitahuan per dokumen yang diterapkan. */
export function buildNotice(state, document, rules) {
  const items = rules.map((r) => {
    const train = findMasterTrain(r.ka_no);
    return {
      ka: train?.ka_no || r.ka_no, name: train?.name || r.train_name || "",
      direction: train?.direction || (r.scope === "ADDITIONAL_DAO_RULE" ? "TAMBAHAN" : null),
      date: dateOnly(r.effective_start), period: periodeRule(r), text: isiPerubahan(r, train),
    };
  });
  const dates = items.map((i) => i.date).filter(Boolean).sort();
  return {
    id: nextId(state, "notice"), document_id: document.id,
    doc: `${document.doc_type}/${document.doc_number || "?"}`,
    title: `${document.doc_type}/${document.doc_number || "?"}: ${items.length} perubahan KA stabling DAO`,
    items, firstDate: dates[0] || null, created_at: nowIso(),
  };
}

export function listNotices(state, limit = 30) {
  return [...(state.notices || [])].sort((a, b) => b.id - a.id).slice(0, limit);
}

/** Terapkan dokumen. Aman diklik berulang: rule yang sudah approved tidak diproses ulang. */
export function approveDocument(state, documentId, promoteAdditionalRuleIds = []) {
  const document = state.documents.find((d) => d.id === documentId);
  if (!document) return null;
  const docRules = state.rules.filter((r) => r.document_id === documentId);

  for (const r of docRules) {
    if (r.scope === "REVIEW_ADDITIONAL_DAO" && promoteAdditionalRuleIds.includes(r.id)) {
      r.scope = "ADDITIONAL_DAO_RULE";
      r.ignored_reason = null;
    }
  }
  const approved = docRules.filter((r) => ["ACTIVE_DAO_RULE", "ADDITIONAL_DAO_RULE"].includes(r.scope) && !r.approved);
  approved.forEach((r) => { r.approved = true; });

  const persistentUpdates = [];
  for (const rule of approved) {
    if (rule.scope !== "ACTIVE_DAO_RULE") continue;
    if (String(rule.validity_mode || "").toUpperCase() !== "OPEN_ENDED") continue;
    if ((!rule.sf_after && !(rule.operations_json || []).length) || rule.status_action || !rule.effective_start) continue;
    const train = findMasterTrain(rule.ka_no);
    if (!train || train.direction === "DATANG") continue;
    const start = dateOnly(rule.effective_start);
    const covering = state.history.filter((h) => h.train_id === train.id && dateOnly(h.effective_start) <= start && (!h.effective_end || dateOnly(h.effective_end) >= start));
    const latest = [...covering].sort((a, b) => String(b.effective_start).localeCompare(String(a.effective_start)) || b.id - a.id)[0];
    const formation = rule.sf_after || applyFormationOperations(latest?.formation || train.original_formation, rule.operations_json || []);

    // Tutup realisasi berlaku sebelumnya sehari sebelum perubahan baru berlaku (dicatat agar bisa dibatalkan).
    rule.closed_history = covering.map((h) => ({ id: h.id, prev_end: h.effective_end ?? null }));
    for (const h of covering) h.effective_end = dateOnly(h.effective_start) < start ? addDays(start, -1) : dateOnly(h.effective_start);

    const source = `${document.doc_type}/${document.doc_number || "?"}${rule.clause ? ` ${rule.clause}` : ""}`;
    let row = state.history.find((h) => h.rule_id === rule.id);
    if (row) Object.assign(row, { formation, source, notes: rule.notes, effective_start: start, effective_end: null });
    else {
      row = { id: nextId(state, "history"), train_id: train.id, effective_start: start, effective_end: null, formation, source, document_id: document.id, rule_id: rule.id, notes: rule.notes };
      state.history.push(row);
    }
    persistentUpdates.push(row);
    rule.materialized = true;
  }

  for (const s of state.additional) {
    const r = state.rules.find((x) => x.id === s.rule_id);
    if (r && r.document_id === documentId && r.approved && r.scope === "ADDITIONAL_DAO_RULE") s.approved = true;
  }
  document.status = "APPROVED";
  document.approved_at = nowIso();
  let notice = null;
  if (approved.length) {
    state.notices ||= [];
    notice = buildNotice(state, document, approved);
    state.notices.push(notice);
    if (state.notices.length > 200) state.notices.splice(0, state.notices.length - 200);
  }
  return {
    ok: true, approvedRules: approved, persistentUpdates, notice,
    ignoredRules: docRules.filter((r) => ["IGNORED_NON_DAO", "IGNORED_ARRIVAL", "EXTERNAL_DEPENDENCY", "REVIEW_ADDITIONAL_DAO"].includes(r.scope)).map(({ id, ka_no, scope, ignored_reason }) => ({ id, ka_no, scope, ignored_reason })),
  };
}

/** Simpan realisasi harian; hanya untuk KA stabling DAO atau KA tambahan DAO aktif. */
export function saveSnapshot(state, { date, kaNo, status, realizedFormation, source, notes }) {
  const key = kaKey(kaNo);
  const allowed = findMasterTrain(kaNo) || state.additional.some((s) => s.approved && s.active !== false && kaKey(s.ka_no) === key);
  if (!allowed) return { error: "KA ini bukan rangkaian stabling DAO, jadi realisasinya tidak dicatat di Taman Kereta Jakarta Kota." };
  const now = nowIso();
  let row = state.snapshots.find((s) => s.snapshot_date === date && kaKey(s.ka_no) === key);
  if (row) Object.assign(row, { status, realized_formation: realizedFormation || null, source: source || null, notes: notes || null, updated_at: now });
  else {
    row = { id: nextId(state, "snapshot"), snapshot_date: date, ka_no: kaNo, status, realized_formation: realizedFormation || null, source: source || null, notes: notes || null, created_at: now, updated_at: now };
    state.snapshots.push(row);
  }
  return { snapshot: row };
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const MODES = ["SINGLE_DATE", "DATE_RANGE", "OPEN_ENDED"];

/** Koreksi tanggal berlaku oleh admin (hanya sebelum diterapkan). */
export function updateRuleDates(state, ruleId, { mode, start, end }) {
  const rule = state.rules.find((r) => r.id === ruleId);
  if (!rule) return { error: "Instruksi tidak ditemukan.", status: 404 };
  if (rule.approved) return { error: "Instruksi sudah diterapkan. Batalkan penerapan dokumen dulu, lalu koreksi tanggalnya.", status: 409 };
  if (!MODES.includes(mode)) return { error: "Jenis berlaku tidak dikenal.", status: 400 };
  if (!ISO.test(start || "")) return { error: "Tanggal mulai wajib diisi.", status: 400 };
  if (mode === "DATE_RANGE" && (!ISO.test(end || "") || end < start)) return { error: "Tanggal akhir wajib diisi dan tidak boleh sebelum tanggal mulai.", status: 400 };
  rule.validity_mode = mode;
  rule.effective_start = start;
  rule.effective_end = mode === "DATE_RANGE" ? end : mode === "SINGLE_DATE" ? start : null;
  rule.explicit_dates_json = mode === "SINGLE_DATE" ? [start] : [];
  rule.dates_corrected = true;
  for (const a of state.additional.filter((x) => x.rule_id === rule.id)) {
    Object.assign(a, { validity_mode: rule.validity_mode, effective_start: rule.effective_start, effective_end: rule.effective_end, explicit_dates_json: rule.explicit_dates_json });
  }
  return { rule };
}

/** Batalkan penerapan dokumen: kembalikan stamformasi, KA tambahan, dan hapus pemberitahuannya. */
export function revokeDocument(state, documentId) {
  const document = state.documents.find((d) => d.id === documentId);
  if (!document) return null;
  const rules = state.rules.filter((r) => r.document_id === documentId && r.approved);
  for (const rule of rules) {
    if (rule.materialized) {
      state.history = state.history.filter((h) => h.rule_id !== rule.id);
      for (const c of rule.closed_history || []) {
        const h = state.history.find((x) => x.id === c.id);
        if (h) h.effective_end = c.prev_end;
      }
      rule.materialized = false;
      rule.closed_history = [];
    }
    rule.approved = false;
  }
  for (const a of state.additional.filter((x) => x.document_id === documentId)) a.approved = false;
  state.notices = (state.notices || []).filter((n) => n.document_id !== documentId);
  document.status = "REVIEW";
  document.revoked_at = nowIso();
  return { ok: true, revokedRules: rules.length };
}

/**
 * Input manual oleh admin: buat dokumen + instruksi untuk KA master, lalu langsung terapkan.
 * entries: [{ kaNo, start, end, openEnded, status: "JALAN"|"BATAL"|"", sfAfter }]
 */
export function addManualDocument(state, { docType, docNumber, issuedDate, entries }) {
  const types = ["JOP", "OMR", "WAM", "PO"];
  if (!types.includes(String(docType).toUpperCase())) return { error: "Pilih jenis dokumen: JOP, OMR, WAM, atau PO.", status: 400 };
  if (!String(docNumber || "").trim()) return { error: "Nomor dokumen wajib diisi.", status: 400 };
  if (!Array.isArray(entries) || !entries.length) return { error: "Tambahkan minimal satu KA.", status: 400 };
  if (issuedDate && !ISO.test(issuedDate)) return { error: "Tanggal terbit tidak valid.", status: 400 };

  const cleaned = [];
  for (const [i, e] of entries.entries()) {
    const n = i + 1;
    const train = findMasterTrain(e.kaNo);
    if (!train) {
      const arr = ARRIVAL_TRAINS.find((t) => kaKey(t.ka_no) === kaKey(e.kaNo));
      return { error: arr ? `Baris ${n}: ${arr.ka_no} adalah KA datang (ganjil) dan tidak dipakai. Gunakan KA berangkat ${arr.pair_ka}.` : `Baris ${n}: KA ${e.kaNo || "?"} bukan KA stabling DAO.`, status: 400 };
    }
    if (!ISO.test(e.start || "")) return { error: `Baris ${n}: tanggal mulai wajib diisi.`, status: 400 };
    const open = Boolean(e.openEnded);
    const end = open ? null : (e.end || e.start);
    if (!open && (!ISO.test(end) || end < e.start)) return { error: `Baris ${n}: tanggal sampai tidak boleh sebelum tanggal mulai.`, status: 400 };
    const status = ["JALAN", "BATAL"].includes(String(e.status || "").toUpperCase()) ? String(e.status).toUpperCase() : null;
    const sfAfter = String(e.sfAfter || "").trim().replace(/\s*[-–]\s*/g, "-").replace(/\s+/g, " ") || null;
    if (!status && !sfAfter) return { error: `Baris ${n}: isi status (jalan/batal) atau stamformasi baru.`, status: 400 };
    if (open && status === "BATAL") return { error: `Baris ${n}: KA batal harus punya tanggal sampai.`, status: 400 };
    cleaned.push({ train, start: e.start, end, open, status, sfAfter });
  }

  const created = nowIso();
  const document = {
    id: nextId(state, "document"), doc_type: String(docType).toUpperCase(), doc_number: String(docNumber).trim(),
    issued_at: issuedDate ? `${issuedDate}T00:00:00+07:00` : null, filename: null, blob_key: null, text_key: null,
    references_json: [], status: "REVIEW", created_at: created, manual: true,
  };
  state.documents.push(document);
  for (const [i, c] of cleaned.entries()) {
    const current = state.history
      .filter((h) => h.train_id === c.train.id && dateOnly(h.effective_start) <= c.start && (!h.effective_end || dateOnly(h.effective_end) >= c.start))
      .sort((a, b) => String(b.effective_start).localeCompare(String(a.effective_start)) || b.id - a.id)[0];
    state.rules.push({
      id: nextId(state, "rule"), document_id: document.id, clause: `baris ${i + 1}`, scope: "ACTIVE_DAO_RULE", daop_owner: "1",
      validity_mode: c.open ? "OPEN_ENDED" : c.end === c.start ? "SINGLE_DATE" : "DATE_RANGE",
      effective_start: c.start, effective_end: c.end, explicit_dates_json: !c.open && c.end === c.start ? [c.start] : [],
      ka_no: c.train.ka_no, train_name: c.train.name, route: c.train.route,
      sf_before: c.sfAfter ? (current?.formation || c.train.original_formation) : null, sf_after: c.sfAfter,
      operations_json: [], status_action: c.status, inherit_from_ka: null, notes: "Input manual admin",
      confidence: 1, target_kind: "MASTER_DAO", ignored_reason: null, approved: false, materialized: false, created_at: created,
    });
  }
  const applied = approveDocument(state, document.id);
  return { document, rules: state.rules.filter((r) => r.document_id === document.id), ...applied };
}
