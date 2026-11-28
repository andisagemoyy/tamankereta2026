import { applyFormationOperations, kaKey } from "./parser.mjs";
export { kaKey };

export function normalizeKa(value) {
  return value ? String(value).replace(/\s+/g, "").toUpperCase() : null;
}

export function dateOnly(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

// Sumber baseline (data awal GAPEKA) tidak dihitung sebagai "perubahan".
export function isBaselineSource(source) {
  const s = String(source || "").trim();
  return !s || s === "-" || /^BASELINE\//i.test(s);
}

function formationKey(value) {
  return String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function isRuleActiveOn(rule, dateStr) {
  const mode = String(rule.validity_mode || "SINGLE_DATE").toUpperCase();
  const explicit = Array.isArray(rule.explicit_dates_json) ? rule.explicit_dates_json.map(dateOnly) : [];
  if (mode === "EXPLICIT_DATES" || explicit.length > 1) return explicit.includes(dateStr);
  const start = dateOnly(rule.effective_start);
  if (!start) return false;
  if (mode === "OPEN_ENDED") return dateStr >= start;
  const end = dateOnly(rule.effective_end) || start;
  return dateStr >= start && dateStr <= end;
}

function additionalActiveOn(service, dateStr) {
  const explicit = Array.isArray(service.explicit_dates_json) ? service.explicit_dates_json.map(dateOnly) : [];
  const mode = String(service.validity_mode || "DATE_RANGE").toUpperCase();
  if (mode === "EXPLICIT_DATES" && explicit.length) return explicit.includes(dateStr);
  const start = dateOnly(service.effective_start);
  if (!start) return false;
  if (mode === "OPEN_ENDED") return dateStr >= start;
  const end = dateOnly(service.effective_end) || start;
  return dateStr >= start && dateStr <= end;
}

export function operationSummary(operations = []) {
  return operations.map((op) => {
    if (op.action === "REMOVE") return `Lepas ${op.raw}`;
    if (op.action === "ADD") return `Tambah ${op.raw}`;
    if (op.action === "CANCEL") return null;
    return op.raw || op.action;
  }).filter(Boolean);
}

function sourceBuckets(sources) {
  const omrSources = [];
  const jopSources = [];
  const wamSources = [];
  const poSources = [];
  for (const s of sources) {
    if (/^PO\//i.test(s) && !poSources.includes(s)) poSources.push(s);
    if (/^OMR\//i.test(s) && !omrSources.includes(s)) omrSources.push(s);
    if (/^JOP\//i.test(s) && !jopSources.includes(s)) jopSources.push(s);
    if (/^WAM\//i.test(s) && !wamSources.includes(s)) wamSources.push(s);
  }
  return { omrSources, jopSources, wamSources, poSources };
}

// KA fakultatif: nomor KA berakhiran F (mis. R79F) atau ditandai service_type FAKULTATIF.
export function isFakultatif(train) {
  if (String(train?.service_type || "").toUpperCase() === "FAKULTATIF") return true;
  return /F$/i.test(String(train?.ka_no || "").trim());
}

function historyForDate(historyRows, trainId, dateStr) {
  return historyRows
    .filter((x) => Number(x.train_id) === Number(trainId))
    .filter((x) => {
      const start = dateOnly(x.effective_start);
      const end = dateOnly(x.effective_end);
      return start && start <= dateStr && (!end || end >= dateStr);
    })
    .sort((a, b) => {
      const ds = String(dateOnly(b.effective_start) || "").localeCompare(String(dateOnly(a.effective_start) || ""));
      return ds || Number(b.id || 0) - Number(a.id || 0);
    })[0] || null;
}

function snapshotForDate(snapshots, dateStr, dep, arr) {
  const candidates = snapshots.filter((s) => dateOnly(s.snapshot_date) === dateStr);
  return candidates.find((s) => kaKey(s.ka_no) === dep)
    || candidates.find((s) => kaKey(s.ka_no) === arr)
    || null;
}

export function buildDayFromContext(dateStr, context) {
  const trains = context.trains || [];
  const historyRows = context.historyRows || [];
  const rules = context.rules || [];
  const snapshots = context.snapshots || [];
  const additionalServices = context.additionalServices || [];
  const activeRules = rules.filter((r) => r.approved !== false)
    .filter((r) => r.scope === "ACTIVE_DAO_RULE")
    .filter((r) => !r.materialized)
    .filter((r) => isRuleActiveOn(r, dateStr));

  const masterRows = trains
    .filter((t) => t.active !== false && String(t.stabling || "").toUpperCase() === "DAO")
    .map((train) => {
      // Satu baris = satu nomor KA (datang ATAU berangkat). Rule hanya berlaku untuk nomor KA itu sendiri.
      const key = kaKey(train.ka_no);
      const fakultatif = isFakultatif(train);
      const baseline = historyForDate(historyRows, train.id, dateStr);
      // Aturan Taman Kereta: dokumen hanya berlaku untuk KA berangkat (genap); KA datang (ganjil) tidak berpengaruh.
      const isArrival = String(train.direction || "").toUpperCase() === "DATANG";
      const matching = isArrival ? [] : activeRules.filter((r) => kaKey(r.ka_no) === key);

      const baselineFormation = baseline?.formation || train.original_formation;
      let plannedFormation = baselineFormation;
      // KA reguler jalan setiap hari; KA fakultatif (nomor berakhiran F) hanya jalan bila ditetapkan dokumen.
      let status = fakultatif ? "TIDAK_JALAN" : "JALAN";
      const sources = [];
      const changes = [];
      const addSource = (source) => {
        const clean = String(source || "").trim();
        if (!isBaselineSource(clean) && !sources.includes(clean)) sources.push(clean);
      };
      if (baseline?.source) addSource(baseline.source);

      for (const rule of matching) {
        if (rule.sf_after) plannedFormation = rule.sf_after;
        else if (Array.isArray(rule.operations_json) && rule.operations_json.length) plannedFormation = applyFormationOperations(plannedFormation, rule.operations_json);
        if (rule.status_action === "BATAL") status = "BATAL";
        else if (rule.status_action === "JALAN" || fakultatif) status = "JALAN";
        addSource(`${rule.doc_type}/${rule.doc_number || "?"}${rule.clause ? ` ${rule.clause}` : ""}`);
        changes.push(...operationSummary(rule.operations_json));
        if (fakultatif && status === "JALAN") changes.push("KA fakultatif dijalankan");
        if (rule.inherit_from_ka) changes.push(`Ikuti kedatangan KA ${rule.inherit_from_ka}`);
      }

      if (status === "BATAL") changes.unshift("KA dibatalkan");
      const snapshot = snapshotForDate(snapshots, dateStr, key, key);
      const realization = snapshot ? {
        status: snapshot.status, formation: snapshot.realized_formation, source: snapshot.source, notes: snapshot.notes, persistent: false,
      } : baseline ? {
        status: "BERLAKU", formation: baseline.formation, source: baseline.source, notes: baseline.notes, persistent: baseline.effective_end == null,
        validFrom: dateOnly(baseline.effective_start), validUntil: dateOnly(baseline.effective_end),
      } : null;

      const persistentModified = Boolean(baseline) && (
        formationKey(baseline.formation) !== formationKey(train.original_formation)
        || !isBaselineSource(baseline.source)
      );
      const temporaryModified = matching.length > 0;
      const persistentStartedToday = persistentModified && dateOnly(baseline?.effective_start) === dateStr;
      const modified = persistentModified || temporaryModified || status === "BATAL";
      const buckets = sourceBuckets(sources);

      return {
        id: train.id, isAdditional: false, kaNo: train.ka_no, direction: train.direction, pairKa: train.pair_ka || null,
        fakultatif, name: train.name, station: train.station, stabling: train.stabling, route: train.route,
        originalFormation: train.original_formation, persistentFormation: baselineFormation, plannedFormation, status,
        sourceNote: train.source_note, modified, persistentModified, temporaryModified, persistentStartedToday,
        sources, ...buckets, changes,
        keterangan: changes.length ? changes.join("; ")
          : (baseline && !isBaselineSource(baseline.source) ? `Realisasi berlaku: ${baseline.source}`
          : fakultatif ? "Fakultatif · jalan jika ditetapkan JOP/WAM/PO" : "Normal / master"),
        realization,
      };
    });

  // KA datang fakultatif mengikuti status KA berangkat pasangannya pada tanggal yang sama.
  const byKa = new Map(masterRows.map((r) => [kaKey(r.kaNo), r]));
  for (const row of masterRows) {
    if (!row.fakultatif || String(row.direction || "").toUpperCase() !== "DATANG") continue;
    const pair = byKa.get(kaKey(row.pairKa));
    if (!pair) continue;
    row.status = pair.status === "JALAN" ? "JALAN" : "TIDAK_JALAN";
    row.followsPair = true;
    row.keterangan = row.status === "JALAN" ? `Ikut KA berangkat ${pair.kaNo} yang dijalankan` : `Fakultatif, mengikuti KA berangkat ${pair.kaNo}`;
  }

  const additionalRows = additionalServices
    .filter((s) => s.approved !== false && s.active !== false && String(s.stabling || "").toUpperCase() === "DAO")
    .filter((s) => additionalActiveOn(s, dateStr))
    .map((s) => {
      const ka = kaKey(s.ka_no);
      const snapshot = snapshotForDate(snapshots, dateStr, ka, ka);
      const source = `${s.doc_type || "WAM"}/${s.doc_number || "?"}`;
      const sources = [source];
      const buckets = sourceBuckets(sources);
      return {
        id: `ADD-${s.id}`, isAdditional: true, kaNo: s.ka_no, direction: "TAMBAHAN", pairKa: null, fakultatif: false, name: s.train_name || "KA Tambahan",
        station: s.station || (s.route ? String(s.route).split("-")[0] : "GMR"), stabling: "DAO", route: s.route,
        originalFormation: s.formation || "—", persistentFormation: s.formation || "—", plannedFormation: s.formation || "—",
        status: s.status || "JALAN", sourceNote: source, modified: true, persistentModified: false, temporaryModified: true,
        persistentStartedToday: false, sources, ...buckets, changes: ["KA tambahan"],
        keterangan: `KA tambahan ${s.validity_mode === "OPEN_ENDED" ? "mulai " + dateOnly(s.effective_start) : "periode dokumen"}`,
        realization: snapshot ? { status: snapshot.status, formation: snapshot.realized_formation, source: snapshot.source, notes: snapshot.notes, persistent: false } : null,
      };
    });

  return [...masterRows, ...additionalRows];
}

export function addDays(dateStr, amount) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + amount);
  return d.toISOString().slice(0, 10);
}

export function buildCalendarFromContext(fromDate, days, context) {
  const out = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(fromDate, i);
    const trains = buildDayFromContext(date, context);
    const notable = trains.filter((t) => t.temporaryModified || t.persistentStartedToday || t.isAdditional || t.status === "BATAL" || (t.fakultatif && t.status === "JALAN" && !t.followsPair));
    out.push({
      date,
      total: trains.length,
      jalan: trains.filter((t) => t.status === "JALAN").length,
      batal: trains.filter((t) => t.status === "BATAL").length,
      tidakJalan: trains.filter((t) => t.status === "TIDAK_JALAN").length,
      fakultatifJalan: trains.filter((t) => t.fakultatif && t.status === "JALAN").length,
      modified: trains.filter((t) => t.modified).length,
      temporaryModified: trains.filter((t) => t.temporaryModified).length,
      persistentModified: trains.filter((t) => t.persistentModified).length,
      additional: trains.filter((t) => t.isAdditional).length,
      changes: notable.map((t) => ({
        ka: t.kaNo, direction: t.direction, pairKa: t.pairKa, fakultatif: t.fakultatif, name: t.name, route: t.route, status: t.status,
        formation: t.plannedFormation, persistentFormation: t.persistentFormation, originalFormation: t.originalFormation,
        sources: t.sources, temporary: t.temporaryModified, persistentStartedToday: t.persistentStartedToday,
        isAdditional: t.isAdditional, keterangan: t.keterangan,
      })),
    });
  }
  return out;
}
