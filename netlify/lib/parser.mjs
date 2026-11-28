const MONTHS = {
  januari: 1, februari: 2, maret: 3, april: 4, mei: 5, juni: 6,
  juli: 7, agustus: 8, september: 9, oktober: 10, november: 11, desember: 12,
};

export function normalizeKa(value) {
  return value ? String(value).replace(/\s+/g, "").toUpperCase() : null;
}

// Kunci pencocokan nomor KA: GAPEKA 2026 memakai awalan "R" (R138),
// tetapi OMR/JOP/WAM bisa menulis "KA 138" atau "KA R138". Keduanya dianggap sama.
export function kaKey(value) {
  const n = normalizeKa(value);
  return n ? n.replace(/^R(?=\d)/, "") : null;
}

function isoDate(y, m, d) {
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function monthNo(name) {
  return MONTHS[String(name || "").toLowerCase()] || null;
}

export function parseDateId(text) {
  const m = String(text || "").match(/(\d{1,2})\s+(januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember)\s+(20\d{2})/i);
  if (!m) return null;
  return isoDate(Number(m[3]), monthNo(m[2]), Number(m[1]));
}

export function parseHeaderDate(text) {
  const head = String(text || "").slice(0, 900);
  const m = head.match(/(\d{2})\/(\d{2})-'?(\d{2})[\s\S]{0,80}?\b(\d{4})\b/);
  if (!m) return null;
  const [_, dd, mm, yy, hm] = m;
  const h = Number(hm.slice(0, 2));
  const min = Number(hm.slice(2));
  if (h > 23 || min > 59) return null;
  return `${2000 + Number(yy)}-${mm}-${dd}T${hm.slice(0, 2)}:${hm.slice(2)}:00+07:00`;
}

export function cleanFormation(value) {
  if (!value) return null;
  return value
    .replace(/\*/g, "")
    .trim()
    .replace(/^[.\-–\s]+|[.\-–\s]+$/g, "")
    .replace(/\s*[-–]\s*/g, "-")
    .replace(/\s+/g, " ");
}

/** Isi instruksi saja: buang kepala surat dan bagian "1. menunjuk" (rujukan) yang tanggalnya bukan tanggal berlaku. */
export function instructionBody(text) {
  const src = String(text || "");
  const ref = src.match(/(^|\n)\s*1\.\s*(?:menunjuk|merujuk|dasar|referensi)\b[\s\S]*?(?=\n\s*2\.\s)/i);
  if (ref) return src.slice(ref.index + ref[0].length);
  const two = src.search(/\n\s*2\.\s/);
  return two >= 0 ? src.slice(two) : src;
}

export function parseReferences(text) {
  const m = String(text || "").match(/1\.\s*menunjuk\s*:\s*([\s\S]*?)(?=\n\s*2\.)/i);
  if (!m) return [];
  return m[1]
    .split(/\n\s*[a-e]\.\s*/i)
    .map((v) => v.replace(/\s+/g, " ").trim().replace(/[;\s]+$/g, ""))
    .filter(Boolean);
}

function allFullDates(text) {
  const out = [];
  const re = /(\d{1,2})\s+(januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember)\s+(20\d{2})/gi;
  for (const m of String(text || "").matchAll(re)) {
    out.push({ raw: m[0], index: m.index, iso: isoDate(Number(m[3]), monthNo(m[2]), Number(m[1])) });
  }
  return out;
}

export function parseDateSpec(text) {
  const src = String(text || "").replace(/\*/g, " ");
  const monthNames = "januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember";

  let m = src.match(new RegExp(`(?:tanggal\\s+)?(\\d{1,2})\\s+(${monthNames})\\s+(20\\d{2})\\s*(?:s\\.?\\s*d\\.?|s\\/d|sd|sampai\\s+dengan|sampai)\\s*(?:tanggal\\s+)?(\\d{1,2})\\s+(${monthNames})\\s+(20\\d{2})`, "i"));
  if (m) {
    return { mode: "DATE_RANGE", start: isoDate(Number(m[3]), monthNo(m[2]), Number(m[1])), end: isoDate(Number(m[6]), monthNo(m[5]), Number(m[4])), explicitDates: [] };
  }

  m = src.match(new RegExp(`tanggal\\s+(\\d{1,2})\\s*(?:s\\.?\\s*d\\.?|s\\/d|sd|sampai\\s+dengan|sampai)\\s*(\\d{1,2})\\s+(${monthNames})\\s+(20\\d{2})`, "i"));
  if (m) {
    return { mode: "DATE_RANGE", start: isoDate(Number(m[4]), monthNo(m[3]), Number(m[1])), end: isoDate(Number(m[4]), monthNo(m[3]), Number(m[2])), explicitDates: [] };
  }

  m = src.match(new RegExp(`\\bmulai(?:\\s+tanggal)?\\s+(\\d{1,2})\\s+(${monthNames})\\s+(20\\d{2})`, "i"));
  if (m) {
    return { mode: "OPEN_ENDED", start: isoDate(Number(m[3]), monthNo(m[2]), Number(m[1])), end: null, explicitDates: [] };
  }

  m = src.match(new RegExp(`(?:tanggal\\s+)?(\\d{1,2})\\s+(${monthNames})\\s+(20\\d{2})\\s*(?:dan\\s+seterusnya|seterusnya|sampai\\s+ada\\s+perubahan|hingga\\s+ada\\s+perubahan|sampai\\s+pemberitahuan\\s+lebih\\s+lanjut)`, "i"));
  if (m) {
    return { mode: "OPEN_ENDED", start: isoDate(Number(m[3]), monthNo(m[2]), Number(m[1])), end: null, explicitDates: [] };
  }

  m = src.match(new RegExp(`tanggal\\s+((?:\\d{1,2}\\s*(?:,|dan|&)?\\s*){2,})\\s+(${monthNames})\\s+(20\\d{2})`, "i"));
  if (m) {
    const days = [...m[1].matchAll(/\d{1,2}/g)].map((x) => Number(x[0]));
    if (days.length > 1) {
      const dates = days.map((d) => isoDate(Number(m[3]), monthNo(m[2]), d));
      return { mode: "EXPLICIT_DATES", start: dates[0], end: dates[dates.length - 1], explicitDates: dates };
    }
  }

  const dates = allFullDates(src);
  if (dates.length) return { mode: "SINGLE_DATE", start: dates[0].iso, end: dates[0].iso, explicitDates: [dates[0].iso] };
  return { mode: "UNKNOWN", start: null, end: null, explicitDates: [] };
}

function parseTargetFromText(raw) {
  const m = String(raw || "").match(/\bpada\s+(?:sf\s+)?(?:(?:plb|ka)\s+)(R?[0-9]+[A-Za-z]?)\s*(?:\(([^)]+)\))?\s*(?:relasi\s+([A-Za-z0-9-]+))?/i);
  if (!m) return null;
  return {
    targetKa: normalizeKa(m[1]),
    targetTrainName: m[2]?.trim() || null,
    targetRoute: m[3]?.toUpperCase() || null,
    targetRaw: m[0],
  };
}

const OP_VERB = /\b(?:tambahkan|tambah|lepas|lepaskan)\b/i;

function operationFromSegment(segment, target) {
  let seg = segment.trim();
  if (target) seg = seg.replace(target.targetRaw, "").trim();
  const ops = [];
  const removeMatch = seg.match(/^(?:lepas|lepaskan)\b\s*(\([^)]*\))?\s*(.*)$/i);
  if (removeMatch) {
    const qualifier = removeMatch[1] || null;
    const items = removeMatch[2].split(/\s+dan\s+|\s*,\s*/i).map((x) => x.trim()).filter(Boolean);
    for (const item of items) ops.push({ action: "REMOVE", raw: item, qualifier, ...(target || {}) });
    return ops;
  }
  const addMatch = seg.match(/^(?:tambahkan|tambah)\b\s*(\([^)]*\))?\s*(.*)$/i);
  if (addMatch) {
    const qualifier = addMatch[1] || null;
    const items = addMatch[2].split(/\s+dan\s+|\s*,\s*/i).map((x) => x.trim()).filter(Boolean);
    for (const item of items) ops.push({ action: "ADD", raw: item, qualifier, ...(target || {}) });
  }
  return ops;
}

export function parseOperations(block) {
  const operations = [];
  for (const sourceLine of String(block || "").split(/\r?\n/)) {
    const raw = sourceLine.replace(/\*/g, "").replace(/\s+/g, " ").trim();
    if (!raw) continue;
    const target = parseTargetFromText(raw);

    if (OP_VERB.test(raw)) {
      // Satu baris bisa berisi beberapa operasi: "lepas 1k1.ss dan tambahkan (dinas) 1k1.panoramic".
      const body = raw.replace(/^.*?(?=\b(?:tambahkan|tambah|lepas|lepaskan)\b)/i, "");
      const segments = body.split(/\s+(?:dan\s+|lalu\s+|selanjutnya\s+|kemudian\s+)?(?=\b(?:tambahkan|tambah|lepas|lepaskan)\b)/i);
      for (const seg of segments) operations.push(...operationFromSegment(seg, target));
    } else if (/\b(?:dibatalkan|batal)\b/i.test(raw)) {
      operations.push({ action: "CANCEL", raw, ...(target || {}) });
    }
  }
  return operations;
}

export function splitDaopManagerBlocks(text) {
  const regex = /^\s*(?:\d+\.\s*)?([a-z])\.\s*(?:kepada\s+|kpd\.?\s+|yth\.?\s+)?(?:mana[gj]er|man\.?|mgr\.?)\s+(?:operasi|op\.?|ops\.?)\s+daop\s*(\d+)\s*[^\n]*/gim;
  const matches = [...String(text || "").matchAll(regex)];
  return matches.map((m, index) => {
    const start = m.index + m[0].length;
    let end = index + 1 < matches.length ? matches[index + 1].index : text.length;
    let block = text.slice(start, end);
    const stop = block.search(/^\s*\d+\.\s/m);
    if (stop >= 0) block = block.slice(0, stop);
    return { clauseLetter: m[1], daop: m[2], block: block.trim() };
  });
}

function extractKa(block) {
  const lines = String(block || "").split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  // Prioritaskan baris identitas/aturan KA, bukan baris operasi "tambahkan ... pada KA/PLB ...".
  for (const line of lines) {
    if (OP_VERB.test(line) && /\bpada\s+(?:sf\s+)?(?:ka|plb)\s+/i.test(line)) continue;
    if (/\bsesuai\s+kedatangan\b/i.test(line)) continue;
    const m = line.match(/\b(?:ka|plb)\s+(R?[0-9]+[A-Za-z]?)\s*(?:\(([^)]+)\))?\s*(?:relasi\s+([A-Za-z0-9-]+))?/i);
    if (m) {
      return {
        kaNo: normalizeKa(m[1]),
        trainName: m[2]?.trim() || null,
        route: m[3]?.toUpperCase() || null,
      };
    }
  }

  const matches = [...String(block || "").matchAll(/\b(?:ka|plb)\s+(R?[0-9]+[A-Za-z]?)\s*(?:\(([^)]+)\))?\s*(?:relasi\s+([A-Za-z0-9-]+))?/gi)];
  if (!matches.length) return { kaNo: null, trainName: null, route: null };
  const m = matches.find((x) => x[3]) || matches[0];
  return {
    kaNo: normalizeKa(m[1]),
    trainName: m[2]?.trim() || null,
    route: m[3]?.toUpperCase() || null,
  };
}

function parseStatus(block) {
  if (/\b(?:ka|plb)\s+r?[0-9]+[a-z]?[^\n]{0,120}\b(?:dibatalkan|batal)\b/i.test(block) || /\bperjalanan[^\n]{0,80}\b(?:dibatalkan|batal)\b/i.test(block)) return "BATAL";
  if (/\b(?:batalkan|dibatalkan)\b[^\n]{0,40}\b(?:ka|plb)\s+r?[0-9]+[a-z]?/i.test(block)) return "BATAL";
  if (/\b(?:ka|plb)\s+r?[0-9]+[a-z]?[^\n]{0,120}\b(?:dijalankan|jalan fakultatif|dijalankan fakultatif|diberangkatkan)\b/i.test(block)) return "JALAN";
  if (/\b(?:jalankan|dijalankan|operasikan|dioperasikan|berangkatkan)\b[^\n]{0,40}\b(?:ka|plb)\s+r?[0-9]+[a-z]?/i.test(block)) return "JALAN";
  return null;
}

function genericFormation(block) {
  const line = String(block || "").match(/(?:stamformasi|\bsf\b)\s*(?:(?:ka|plb)\s+r?[0-9]+[a-z]?)?\s*(?:adalah|:|menjadi)?\s*([^\n]+)/i)?.[1];
  if (!line) return null;
  if (/semula/i.test(line)) return null;
  return cleanFormation(line);
}

function isAdditionalTrain(block, docType, trainName) {
  return /\b(?:ka|kereta|perjalanan)\s+tambahan\b|\btambahan\s+(?:ka|kereta|perjalanan)\b/i.test(block)
    || /tambahan/i.test(trainName || "")
    || (docType === "WAM" && /\btambahan\b/i.test(block));
}

function hasDaoEvidence(block) {
  return /\bDAO\b|depo\s+kereta\s+jakarta\s+kota|stabling\s+(?:di\s+)?dao/i.test(String(block || ""));
}

function makeRule({ clauseLetter, daop, block, dateSpec, kaNo, trainName, route, sfBefore, sfAfter, operations, statusAction, inheritFromKa, additional, daoEvidence }) {
  let confidence = 0.30;
  if (dateSpec.start) confidence += 0.20;
  if (kaNo) confidence += 0.20;
  if (sfBefore) confidence += 0.08;
  if (sfAfter) confidence += 0.10;
  if (operations.length || inheritFromKa) confidence += 0.05;
  if (route) confidence += 0.04;
  if (additional) confidence += 0.03;

  return {
    clause: clauseLetter === "?" ? null : `2.${clauseLetter}`,
    scope: daop === "1" ? "DAOP1_CANDIDATE" : "EXTERNAL_DEPENDENCY",
    daopOwner: daop,
    validityMode: dateSpec.mode,
    effectiveStart: dateSpec.start,
    effectiveEnd: dateSpec.end,
    explicitDates: dateSpec.explicitDates,
    kaNo,
    trainName,
    route,
    sfBefore,
    sfAfter,
    operations,
    statusAction,
    inheritFromKa,
    isAdditionalTrain: additional,
    daoEvidence,
    notes: block,
    confidence: Math.min(confidence, 0.99).toFixed(2),
  };
}

/* ---------- Format "daftar KA" (mis. JOP/163) ----------
   2. ...
      a. pengaturan ka borobudur
         a.1 kamis 17 desember s/d kamis 31 desember 2026 BERJALAN
             - ka tujuh lima fakultatif (ka 75f) borobudur lintas lpn-gmr
         a.2 kamis 17 desember menghadap jumat 18 desember s/d
             kamis 31 desember menghadap jumat 1 januari 2027 BERJALAN
             - ka tujuh enam fakultatif (ka 76f) borobudur lintas gmr-lpn
   3. pengaturan rangkaian:
      a. ka 75f/76f/77f/78f : 4K1NG - 4K3SS - 1M1 - 1P
   "X menghadap Y" = satu perjalanan malam; tanggal keberangkatan = X. */
const MONTH_RE = "januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember";

function dateTokens(text, fallbackYear) {
  const toks = [...String(text).matchAll(new RegExp(`(\\d{1,2})\\s+(${MONTH_RE})(?:\\s+(20\\d{2}))?`, "gi"))]
    .map((m) => ({ d: Number(m[1]), m: monthNo(m[2]), y: m[3] ? Number(m[3]) : null, index: m.index, end: m.index + m[0].length }));
  // Lengkapi tahun yang tidak ditulis dari tanggal sesudahnya (31 desember … 1 januari 2027 → 2026).
  let next = null;
  for (let i = toks.length - 1; i >= 0; i--) {
    if (toks[i].y) { next = toks[i]; continue; }
    toks[i].y = next ? (toks[i].m > next.m ? next.y - 1 : next.y) : fallbackYear;
    next = toks[i];
  }
  return toks.map((t) => ({ ...t, iso: isoDate(t.y, t.m, t.d) }));
}

export function parseTravelDates(text, fallbackYear) {
  const src = String(text || "").replace(/\s+/g, " ");
  const toks = dateTokens(src, fallbackYear);
  if (!toks.length) return null;
  // Buang tanggal kedua dari setiap pasangan "X menghadap Y".
  const departures = toks.filter((t, i) => !(i > 0 && /\bmenghadap\s*(?:senin|selasa|rabu|kamis|jumat|jum'at|sabtu|minggu)?\s*$/i.test(src.slice(toks[i - 1].end, t.index))));
  const isRange = /\bs\.?\s*\/?\s*d\b|\bsampai\b|\bhingga\b/i.test(src);
  if (isRange && departures.length >= 2) {
    return { mode: "DATE_RANGE", start: departures[0].iso, end: departures[departures.length - 1].iso, explicitDates: [] };
  }
  if (departures.length > 1) return { mode: "EXPLICIT_DATES", start: departures[0].iso, end: departures[departures.length - 1].iso, explicitDates: departures.map((t) => t.iso) };
  if (/\bmulai\b/i.test(src)) return { mode: "OPEN_ENDED", start: departures[0].iso, end: null, explicitDates: [] };
  return { mode: "SINGLE_DATE", start: departures[0].iso, end: departures[0].iso, explicitDates: [departures[0].iso] };
}

/** Bagian "pengaturan rangkaian": nomor KA → stamformasi. */
export function parseFormationTable(body) {
  const map = new Map();
  const sec = String(body).match(/\n\s*\d+\.\s*pengaturan\s+(?:rangkaian|stamformasi|sf)\b[^\n]*\n([\s\S]*?)(?=\n\s*\d+\.\s|$)/i);
  if (!sec) return map;
  for (const line of sec[1].split("\n")) {
    const m = line.match(/^\s*(?:[a-z](?:\.\d+)?\.\s*)?((?:ka|plb)\b[^:]+):\s*(.+)$/i);
    if (!m) continue;
    const sf = cleanFormation(m[2].replace(/\(\d+\)/g, "").replace(/\s+/g, " "));
    for (const n of m[1].replace(/\b(?:ka|plb)\b/gi, " ").matchAll(/\b(R?\d+[A-Za-z]?)\b/gi)) map.set(kaKey(n[1]), sf.replace(/\s+/g, ""));
  }
  return map;
}

export function parseListStyle(body, fallbackYear) {
  const formations = parseFormationTable(body);
  const main = String(body).split(/\n\s*\d+\.\s*pengaturan\s+(?:rangkaian|stamformasi|sf)\b/i)[0];
  const lines = main.split("\n");
  const rules = [];
  let clause = null;
  let dateBuf = "";
  let dateSpec = null;
  let status = null;
  for (const raw of lines) {
    const line = raw.replace(/\*/g, "").trim();
    if (!line) continue;
    const kaLine = line.match(/^[-•]\s*(.*)$/);
    if (kaLine) {
      if (dateBuf) { dateSpec = parseTravelDates(dateBuf, fallbackYear); dateBuf = ""; }
      const body2 = kaLine[1];
      const num = body2.match(/\(\s*(?:ka|plb)\s+(R?\d+[A-Za-z]?)\s*\)/i) || body2.match(/\b(?:ka|plb)\s+(R?\d+[A-Za-z]?)\b/i);
      if (!num || !dateSpec) continue;
      const kaNo = normalizeKa(num[1]);
      const after = body2.slice(body2.indexOf(num[0]) + num[0].length);
      const name = after.replace(/\b(?:lintas|relasi)\b.*$/i, "").trim() || null;
      const route = after.match(/\b(?:lintas|relasi)\s+([a-z0-9-]+)/i)?.[1]?.toUpperCase() || null;
      const sfAfter = formations.get(kaKey(kaNo)) || null;
      const additional = /\btambahan\b/i.test(body2) || /^plb$/i.test(num[0].match(/(ka|plb)/i)?.[1] || "");
      rules.push(makeRule({
        clauseLetter: clause || "?", daop: "1", block: `${clause ? clause + " " : ""}${line}`, dateSpec, kaNo, trainName: name, route,
        sfBefore: null, sfAfter, operations: [], statusAction: status, inheritFromKa: null, additional, daoEvidence: false,
      }));
      continue;
    }
    const head = line.match(/^([a-z])(?:\.(\d+))?\.?\s+(.*)$/i);
    const text = head ? head[3] : line;
    if (head) clause = head[2] ? `${head[1]}.${head[2]}` : head[1];
    if (new RegExp(`\\d{1,2}\\s+(?:${MONTH_RE})`, "i").test(text) || /^(?:senin|selasa|rabu|kamis|jumat|sabtu|minggu)\b/i.test(text) || (dateBuf && /menghadap|s\/d|desember|januari/i.test(text))) {
      if (!dateBuf || head) { dateBuf = ""; dateSpec = null; }
      dateBuf += ` ${text}`;
      status = /\b(?:dibatalkan|batal|tidak\s+berjalan|tidak\s+dijalankan)\b/i.test(dateBuf) ? "BATAL" : /\b(?:berjalan|dijalankan|jalan)\b/i.test(dateBuf) ? "JALAN" : null;
    }
  }
  return rules;
}

export function parseDocumentText(input) {
  const text = String(input || "").replace(/\r\n/g, "\n");
  const headerMatch = text.match(/\b(OMR|JOP|WAM|PO)\s*\/\s*([0-9A-Za-z.-]+)\b/i);
  const docType = headerMatch?.[1]?.toUpperCase() || "UNKNOWN";
  const docNumber = headerMatch?.[2] || null;
  const issuedAt = parseHeaderDate(text);
  const references = parseReferences(text);
  const body = instructionBody(text);
  let blocks = splitDaopManagerBlocks(body);

  if (!blocks.length) {
    // Format daftar KA per sub-butir (tanpa butir "manager operasi daop").
    const headerYear = issuedAt ? Number(issuedAt.slice(0, 4)) : new Date().getFullYear();
    const listRules = parseListStyle(body, headerYear);
    if (listRules.length) return { docType, docNumber, issuedAt, references, rules: listRules };
  }
  if (!blocks.length && /daop\s*1\s*(?:jak|jakarta)?/i.test(text)) {
    blocks = [{ clauseLetter: "?", daop: "1", block: body }];
  }

  const rules = [];
  for (const { clauseLetter, daop, block } of blocks) {
    const dateSpec = parseDateSpec(block);
    const primary = extractKa(block);
    const sfBefore = cleanFormation(block.match(/sf\s+semula\s+([^\n]*?)(?=\s+menjadi\b|$)/im)?.[1] || null);
    const sfAfterExplicit = cleanFormation(block.match(/\bmenjadi\s+([^\n]+)/i)?.[1] || null);
    const inheritFromKa = normalizeKa(block.match(/sesuai\s+kedatangan\s+(?:ka|plb)\s+(R?[0-9]+[A-Za-z]?)/i)?.[1] || null);
    const allOperations = parseOperations(block);
    const statusAction = parseStatus(block);
    const additional = isAdditionalTrain(block, docType, primary.trainName);
    const daoEvidence = hasDaoEvidence(block) || hasDaoEvidence(text);
    const sfAfter = sfAfterExplicit || (additional ? genericFormation(block) : null);

    const targetGroups = new Map();
    const untargetedOps = [];
    for (const op of allOperations) {
      if (!op.targetKa) {
        untargetedOps.push(op);
        continue;
      }
      const key = kaKey(op.targetKa);
      if (!targetGroups.has(key)) targetGroups.set(key, []);
      targetGroups.get(key).push(op);
    }

    const primaryKey = kaKey(primary.kaNo);
    const primaryTargetedOps = primaryKey && targetGroups.has(primaryKey) ? targetGroups.get(primaryKey) : [];
    if (primaryKey) targetGroups.delete(primaryKey);
    const primaryOperations = [...untargetedOps, ...primaryTargetedOps].map(({ targetKa, targetTrainName, targetRoute, targetRaw, ...op }) => op);

    if (primary.kaNo || sfBefore || sfAfter || primaryOperations.length || inheritFromKa || statusAction || additional) {
      rules.push(makeRule({
        clauseLetter, daop, block, dateSpec,
        kaNo: primary.kaNo,
        trainName: primary.trainName,
        route: primary.route,
        sfBefore,
        sfAfter,
        operations: primaryOperations,
        statusAction,
        inheritFromKa,
        additional,
        daoEvidence,
      }));
    }

    // Satu butir DAOP dapat menyebut banyak KA. Setiap operasi "... pada KA/PLB X"
    // harus menjadi rule tersendiri agar filter DAO diterapkan per nomor KA, bukan per paragraf.
    for (const [targetKa, ops] of targetGroups.entries()) {
      const first = ops[0];
      const cleanedOps = ops.map(({ targetKa: _a, targetTrainName: _b, targetRoute: _c, targetRaw: _d, ...op }) => op);
      const targetBlock = ops.map((o) => o.raw).join("; ");
      const targetAdditional = isAdditionalTrain(targetBlock, docType, first.targetTrainName);
      rules.push(makeRule({
        clauseLetter, daop, block, dateSpec,
        kaNo: targetKa,
        trainName: first.targetTrainName || null,
        route: first.targetRoute || null,
        sfBefore: null,
        sfAfter: null,
        operations: cleanedOps,
        statusAction: null,
        inheritFromKa: null,
        additional: targetAdditional,
        daoEvidence,
      }));
    }
  }

  return { docType, docNumber, issuedAt, references, rules };
}

export function classifyRuleForDao(rule, masterRows = []) {
  if (String(rule.daopOwner) !== "1") {
    return { ...rule, scope: "EXTERNAL_DEPENDENCY", targetKind: "EXTERNAL", ignoredReason: "Instruksi milik DAOP selain DAOP 1 Jakarta." };
  }

  const k = kaKey(rule.kaNo);
  const master = masterRows.find((t) => k && kaKey(t.ka_no ?? t.kaNo) === k && String(t.stabling || "").toUpperCase() === "DAO");

  if (master && String(master.direction || "").toUpperCase() === "DATANG") {
    return {
      ...rule, scope: "IGNORED_ARRIVAL", targetKind: "MASTER_DAO_ARRIVAL", masterTrainId: master.id, masterDirection: "DATANG",
      ignoredReason: "KA datang (ganjil) tidak berpengaruh. Di Taman Kereta, JOP/OMR/WAM/PO hanya diterapkan ke KA berangkat (genap).",
    };
  }
  if (master) {
    return { ...rule, scope: "ACTIVE_DAO_RULE", targetKind: "MASTER_DAO", masterTrainId: master.id, masterDirection: master.direction || null, ignoredReason: null };
  }

  if (rule.isAdditionalTrain && rule.route && !/^(?:GMR|JAKK|JAKARTAKOTA)\b/i.test(String(rule.route).replace(/\s+/g, ""))) {
    return {
      ...rule, scope: "IGNORED_NON_DAO", targetKind: "ADDITIONAL_NOT_FROM_GMR", masterTrainId: null,
      ignoredReason: "KA tambahan ini tidak berangkat dari GMR/Jakarta Kota, jadi bukan rangkaian stabling DAO.",
    };
  }
  if (rule.isAdditionalTrain) {
    if (rule.daoEvidence) {
      return { ...rule, scope: "ADDITIONAL_DAO_RULE", targetKind: "ADDITIONAL_TRAIN", masterTrainId: null, ignoredReason: null };
    }
    return {
      ...rule,
      scope: "REVIEW_ADDITIONAL_DAO",
      targetKind: "ADDITIONAL_TRAIN",
      masterTrainId: null,
      ignoredReason: "KA tambahan DAOP 1 terdeteksi, tetapi dokumen tidak menyebut stabling DAO secara tegas. Perlu konfirmasi admin.",
    };
  }

  return {
    ...rule,
    scope: "IGNORED_NON_DAO",
    targetKind: "NON_DAO",
    masterTrainId: null,
    ignoredReason: "KA ini bukan salah satu dari KA stabling DAO (master datang/berangkat GAPEKA 2026), sehingga diabaikan.",
  };
}

function canonicalCarType(value) {
  return String(value || "")
    .toUpperCase()
    .replace(/\bSS\s*\(\s*NG\s*\)/g, "SSNG")
    .replace(/[.()\s_]/g, "")
    .replace(/[^A-Z0-9]/g, "");
}

function parseFormationToken(token) {
  const m = String(token || "").trim().match(/^(\d+)\s*(.+)$/);
  if (!m) return null;
  return { count: Number(m[1]), label: m[2].trim(), canonical: canonicalCarType(m[2]) };
}

function parseOperationItem(raw) {
  const cleaned = cleanFormation(raw)?.replace(/\s+(?:tm\.?\s*f|ld)\b.*$/i, "").replace(/\((?:ld|dinas|luar dinas)\)/ig, "").trim();
  const m = String(cleaned || "").match(/^(\d+)\s*(.+)$/);
  if (!m) return null;
  return { count: Number(m[1]), label: m[2].trim(), canonical: canonicalCarType(m[2]) };
}

export function applyFormationOperations(formation, operations = []) {
  if (!formation || !Array.isArray(operations) || !operations.length) return formation;
  const tokens = String(formation).split("-").map((x) => x.trim()).filter(Boolean);

  for (const op of operations) {
    if (!['ADD', 'REMOVE'].includes(op.action)) continue;
    const item = parseOperationItem(op.raw);
    if (!item) continue;
    const idx = tokens.findIndex((t) => parseFormationToken(t)?.canonical === item.canonical);

    if (idx >= 0) {
      const tok = parseFormationToken(tokens[idx]);
      const next = op.action === 'ADD' ? tok.count + item.count : tok.count - item.count;
      if (next > 0) tokens[idx] = `${next}${tok.label}`;
      else tokens.splice(idx, 1);
      continue;
    }

    if (op.action === 'ADD') {
      // Jika jenis sarana belum ada, sisipkan sebelum kereta makan/pembangkit/bagasi bila memungkinkan.
      const serviceIdx = tokens.findIndex((t) => /^(?:\d+)?(?:M|MP|P|B|BP|KMP|KP)/i.test(t));
      const newToken = `${item.count}${item.label}`;
      if (serviceIdx >= 0) tokens.splice(serviceIdx, 0, newToken);
      else tokens.push(newToken);
    }
  }

  return tokens.join("-");
}
