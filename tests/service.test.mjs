import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { MASTER_TRAINS } from "../netlify/lib/master.mjs";
import { addParsedDocument, approveDocument, buildCalendar, buildDay, listDocuments, listTrains, saveSnapshot } from "../netlify/lib/service.mjs";
import { emptyState, mutateState, readState, setStoreBackend } from "../netlify/lib/store.mjs";

function memoryBackend() {
  const data = new Map();
  let n = 0;
  return {
    data,
    async getWithMetadata(key) { const v = data.get(key); return v ? { data: structuredClone(v.value), etag: v.etag, metadata: {} } : null; },
    async setJSON(key, value, opts = {}) {
      const cur = data.get(key);
      if (opts.onlyIfNew && cur) return { modified: false };
      if (opts.onlyIfMatch && (!cur || cur.etag !== opts.onlyIfMatch)) return { modified: false };
      const etag = `e${++n}`; data.set(key, { value: structuredClone(value), etag }); return { modified: true, etag };
    },
    async set(key, value) { data.set(key, { value, etag: `e${++n}` }); return { modified: true }; },
  };
}

test("master GAPEKA 2026: 26 KA berangkat, 3 fakultatif; KA datang hanya untuk dikenali", async () => {
  const { ARRIVAL_TRAINS } = await import("../netlify/lib/master.mjs");
  assert.equal(MASTER_TRAINS.length, 26);
  assert.ok(MASTER_TRAINS.every((t) => t.direction === "BERANGKAT"));
  assert.equal(MASTER_TRAINS.filter((t) => t.service_type === "FAKULTATIF").length, 3);
  assert.equal(ARRIVAL_TRAINS.length, 26);
  assert.equal(new Set(MASTER_TRAINS.map((t) => t.ka_no)).size, 26);
});

test("state kosong: baseline 26 KA mulai 1 Des 2026; sebelum itu tetap SF GAPEKA", () => {
  const s = emptyState();
  assert.equal(s.history.length, 26);
  const d = buildDay(s, "2026-12-01");
  assert.equal(d.length, 26);
  assert.ok(d.every((t) => t.direction === "BERANGKAT"));
  assert.equal(d.filter((t) => t.status === "TIDAK_JALAN").length, 3);
  assert.equal(d.filter((t) => t.modified).length, 0);
  assert.equal(buildDay(s, "2026-11-28").find((t) => t.kaNo === "R138").plannedFormation, "8K1SS-1M1-1P");
});

test("alur penuh: JOP campuran → hanya KA DAO diterapkan, idempoten, tampil di hari & kalender", () => {
  const s = emptyState();
  const r = addParsedDocument(s, { text: `jop/1 30/11-'26 1000
2. terkait penetapan sf kami atur sebagai berikut:
   a. manager operasi daop 1 jak
      tanggal 5 desember 2026
      lepas 1k1.ss dan tambahkan (dinas) 1k1.panoramic tm f
      pada sf plb 138 (parahyangan) relasi gmr-bd
      sf semula 8k1ss-1m1-1p
      menjadi 1k1panoramic-7k1ss-1m1-1p
      tambahkan 1k1ss pada ka 7 (argo bromo anggrek) relasi gmr-sbi
   b. manajer operasi daop 2 bd
      tanggal 5 desember 2026
      atur sf plb 137 (parahyangan) relasi bd-gmr
   c. manager operasi daop 1 jak
      tanggal 6 desember 2026
      jalankan ka r80f (gajayana fakultatif) relasi gmr-ml
      jalankan ka r79f (gajayana fakultatif) relasi ml-gmr
3. demikian.` });
  assert.deepEqual(r.counts, { activeDao: 2, additionalDao: 0, additionalReview: 0, ignoredNonDao: 1, ignoredArrival: 0, external: 1 });
  assert.equal(buildDay(s, "2026-12-05").find((t) => t.kaNo === "R138").modified, false, "belum diterapkan");

  const a = approveDocument(s, r.document.id);
  assert.equal(a.approvedRules.length, 2);
  assert.equal(approveDocument(s, r.document.id).approvedRules.length, 0, "klik kedua tidak menerapkan ulang");

  const d5 = buildDay(s, "2026-12-05");
  assert.equal(d5.find((t) => t.kaNo === "R138").plannedFormation, "1k1panoramic-7k1ss-1m1-1p");
  assert.equal(d5.find((t) => t.kaNo === "R41"), undefined, "KA datang tidak ditampilkan");
  assert.equal(buildDay(s, "2026-12-06").find((t) => t.kaNo === "R138").modified, false);
  assert.equal(buildDay(s, "2026-12-06").find((t) => t.kaNo === "R80F").status, "JALAN");
  assert.equal(buildDay(s, "2026-12-07").find((t) => t.kaNo === "R80F").status, "TIDAK_JALAN");

  const cal = buildCalendar(s, "2026-12-04", 4);
  assert.deepEqual(cal.map((c) => c.temporaryModified), [0, 1, 1, 0]);
  assert.equal(listDocuments(s)[0].status, "APPROVED");
});

test("OMR 'mulai ...' menjadi SF berlaku seterusnya dan menutup baseline", () => {
  const s = emptyState();
  const r = addParsedDocument(s, { text: `omr/12 01/12-'26 0900
2. pengaturan stamformasi:
   a. manager operasi daop 1 jak
      mulai tanggal 10 desember 2026
      atur sf ka r54 (brawijaya) relasi gmr-ml
      sf semula 8k1ni-1m1-1p
      menjadi 9k1ni-1m1-1p
3. demikian.` });
  const a = approveDocument(s, r.document.id);
  assert.equal(a.persistentUpdates.length, 1);
  const train = MASTER_TRAINS.find((t) => t.ka_no === "R54");
  const rows = s.history.filter((h) => h.train_id === train.id);
  assert.equal(rows.find((h) => h.source === "BASELINE/GAPEKA2026").effective_end, "2026-12-09");
  assert.equal(buildDay(s, "2026-12-09").find((t) => t.kaNo === "R54").plannedFormation, "8K1NI-1M1-1P");
  const later = buildDay(s, "2027-01-15").find((t) => t.kaNo === "R54");
  assert.equal(later.plannedFormation, "9k1ni-1m1-1p");
  assert.deepEqual(later.omrSources, ["OMR/12 2.a"]);
  assert.equal(listTrains(s).find((t) => t.ka_no === "R54").current_realization_source, "OMR/12 2.a");
});

test("realisasi: KA DAO tersimpan (dengan/tanpa R), KA lain ditolak", () => {
  const s = emptyState();
  assert.ok(saveSnapshot(s, { date: "2026-12-05", kaNo: "138", status: "JALAN", realizedFormation: "9K1SS-1M1-1P", source: "PPKA" }).snapshot);
  saveSnapshot(s, { date: "2026-12-05", kaNo: "R138", status: "JALAN", realizedFormation: "10K1SS-1M1-1P" });
  assert.equal(s.snapshots.length, 1, "upsert per tanggal + KA");
  assert.equal(buildDay(s, "2026-12-05").find((t) => t.kaNo === "R138").realization.formation, "10K1SS-1M1-1P");
  assert.ok(saveSnapshot(s, { date: "2026-12-05", kaNo: "7", status: "JALAN" }).error);
});

test("store: mutateState menyimpan ke Blobs dan mengulang bila etag bentrok", async () => {
  const mem = memoryBackend();
  setStoreBackend(mem);
  try {
    assert.equal((await readState()).documents.length, 0);
    const text = await readFile(new URL("../samples/JOP_178_GAPEKA2025.txt", import.meta.url), "utf8");
    await mutateState((s) => addParsedDocument(s, { text }));
    let first = true;
    await mutateState(async (s) => {
      if (first) { first = false; await mem.setJSON("state-v1", { ...(await mem.getWithMetadata("state-v1")).data, poke: 1 }); }
      return addParsedDocument(s, { text });
    });
    const s = await readState();
    assert.equal(s.documents.length, 2);
    assert.equal(s.poke, 1, "perubahan admin lain tidak tertimpa");
    assert.deepEqual(s.documents.map((d) => d.id), [1, 2]);
  } finally { setStoreBackend(null); }
});

test("JOP: tanggal di bagian 'menunjuk' tidak dipakai; admin bisa koreksi; batalkan penerapan memulihkan semuanya", async () => {
  const { updateRuleDates, revokeDocument, listNotices } = await import("../netlify/lib/service.mjs");
  const s = emptyState();
  const text = `jakarta001 jop/163 18/11-'26 1100
1. menunjuk :
   a. nota dinas no. 12 tanggal 30 oktober 2026 perihal permohonan
2. terkait hal tersebut kami atur sebagai berikut :
   daop 1 jak
   mulai tanggal 3 desember 2026
   atur sf ka r54 (brawijaya) relasi gmr-ml
   sf semula 8k1ni-1m1-1p
   menjadi 9k1ni-1m1-1p
3. demikian.`;
  const r = addParsedDocument(s, { text });
  const rule = r.rules[0];
  assert.equal(rule.effective_start, "2026-12-03", "bukan 30 Okt dari rujukan");
  assert.equal(updateRuleDates(s, rule.id, { mode: "OPEN_ENDED", start: "2026-12-04" }).rule.effective_start, "2026-12-04");
  assert.equal(updateRuleDates(s, rule.id, { mode: "DATE_RANGE", start: "2026-12-04", end: "2026-12-01" }).status, 400);

  approveDocument(s, r.document.id);
  assert.equal(updateRuleDates(s, rule.id, { mode: "SINGLE_DATE", start: "2026-12-05" }).status, 409, "tidak bisa diubah setelah diterapkan");
  assert.equal(buildDay(s, "2026-12-10").find((t) => t.kaNo === "R54").plannedFormation, "9k1ni-1m1-1p");
  assert.equal(listNotices(s).length, 1);

  const v = revokeDocument(s, r.document.id);
  assert.equal(v.revokedRules, 1);
  const d = buildDay(s, "2026-12-10").find((t) => t.kaNo === "R54");
  assert.equal(d.plannedFormation, "8K1NI-1M1-1P");
  assert.equal(d.modified, false);
  const train = MASTER_TRAINS.find((t) => t.ka_no === "R54");
  assert.equal(s.history.filter((h) => h.train_id === train.id).length, 1);
  assert.equal(s.history.find((h) => h.train_id === train.id).effective_end, null, "baseline dibuka lagi");
  assert.equal(listNotices(s).length, 0);
  assert.equal(listDocuments(s)[0].status, "REVIEW");

  updateRuleDates(s, rule.id, { mode: "SINGLE_DATE", start: "2026-12-05" });
  approveDocument(s, r.document.id);
  assert.equal(buildDay(s, "2026-12-05").find((t) => t.kaNo === "R54").plannedFormation, "9k1ni-1m1-1p");
  assert.equal(buildDay(s, "2026-12-06").find((t) => t.kaNo === "R54").plannedFormation, "8K1NI-1M1-1P");
});

test("input manual: JOP/163 versi benar (hanya KA berangkat), SF, bisa dibatalkan", async () => {
  const { addManualDocument, revokeDocument, listNotices } = await import("../netlify/lib/service.mjs");
  const s = emptyState();
  const sfB = "4K1NG-4K3SS-1M1-1P", sfG = "2K1SSNG-6K3SSNG-1M1SSNG-1PSSNG";
  const r = addManualDocument(s, { docType: "jop", docNumber: "163", issuedDate: "2026-11-18", entries: [
    { kaNo: "76F", start: "2026-12-17", end: "2026-12-31", status: "JALAN", sfAfter: sfB },
    { kaNo: "R80F", start: "2026-12-17", end: "2026-12-31", status: "JALAN", sfAfter: "2K1SSNG - 6K3SSNG - 1M1SSNG - 1PSSNG" },
  ] });
  assert.equal(r.document.doc_type, "JOP");
  assert.equal(r.approvedRules.length, 2);
  assert.equal(r.notice.items[0].period, "17 Des 2026 s.d. 31 Des 2026");
  const d = (date, ka) => buildDay(s, date).find((t) => t.kaNo === ka);
  assert.equal(d("2026-12-16", "R76F").status, "TIDAK_JALAN");
  assert.equal(d("2026-12-17", "R76F").status, "JALAN");
  assert.equal(d("2026-12-17", "R76F").plannedFormation, sfB);
  assert.equal(d("2026-12-17", "R75F"), undefined, "KA datang tidak ditampilkan");
  assert.equal(d("2026-12-31", "R80F").plannedFormation, sfG, "spasi di SF dirapikan");
  assert.equal(d("2027-01-01", "R80F").status, "TIDAK_JALAN");
  assert.equal(d("2026-12-20", "R54").modified, false);

  assert.match(addManualDocument(s, { docType: "JOP", docNumber: "1", entries: [{ kaNo: "R75F", start: "2026-12-01", status: "JALAN" }] }).error, /KA datang \(ganjil\).*R76F/);
  assert.match(addManualDocument(s, { docType: "JOP", docNumber: "1", entries: [{ kaNo: "7", start: "2026-12-01", status: "JALAN" }] }).error, /bukan KA stabling DAO/);
  assert.match(addManualDocument(s, { docType: "JOP", docNumber: "1", entries: [{ kaNo: "R54", start: "2026-12-05", end: "2026-12-01", status: "BATAL" }] }).error, /sebelum/);
  assert.match(addManualDocument(s, { docType: "JOP", docNumber: "1", entries: [{ kaNo: "R54", start: "2026-12-05" }] }).error, /status/);

  const b = addManualDocument(s, { docType: "PO", docNumber: "4", entries: [
    { kaNo: "R54", start: "2026-12-24", status: "BATAL" },
    { kaNo: "R16", start: "2026-12-20", openEnded: true, sfAfter: "3K1LUX26-6K1SS(NG)-1M1SS(NG)-1PSS(NG)" },
  ] });
  assert.equal(d("2026-12-24", "R54").status, "BATAL");
  assert.equal(d("2026-12-25", "R54").status, "JALAN");
  assert.equal(d("2027-03-01", "R16").plannedFormation, "3K1LUX26-6K1SS(NG)-1M1SS(NG)-1PSS(NG)", "seterusnya");
  assert.equal(b.persistentUpdates.length, 1);
  revokeDocument(s, r.document.id);
  assert.equal(d("2026-12-17", "R76F").status, "TIDAK_JALAN");
  assert.equal(listNotices(s).length, 1);
});

test("data lama: rule tersimpan untuk KA datang tidak berpengaruh dan KA datang tidak tampil", () => {
  const s = emptyState();
  s.documents.push({ id: 1, doc_type: "JOP", doc_number: "163", status: "APPROVED" });
  s.rules.push({ id: 1, document_id: 1, scope: "ACTIVE_DAO_RULE", approved: true, materialized: false, ka_no: "75F", validity_mode: "SINGLE_DATE", effective_start: "2026-12-05", effective_end: "2026-12-05", status_action: "JALAN", operations_json: [] });
  const day = buildDay(s, "2026-12-05");
  assert.equal(day.find((t) => t.kaNo === "R75F"), undefined);
  assert.equal(day.find((t) => t.kaNo === "R76F").status, "TIDAK_JALAN");
  assert.equal(day.filter((t) => t.modified).length, 0);
});



test("upload JOP/163 → terapkan: R76F & R80F jalan 17–31 Des dengan SF baru", async () => {
  const s = emptyState();
  const text = await readFile(new URL("../samples/JOP_163_KA_FAKULTATIF_DES2026.txt", import.meta.url), "utf8");
  const r = addParsedDocument(s, { text });
  assert.equal(r.counts.activeDao, 2);
  assert.equal(r.counts.additionalReview, 3);
  const a = approveDocument(s, r.document.id);
  assert.deepEqual(a.notice.items.map((i) => `${i.ka} ${i.period}: ${i.text}`), [
    "R76F 17 Des 2026 s.d. 31 Des 2026: dijalankan, SF menjadi 4K1NG-4K3SS-1M1-1P",
    "R80F 17 Des 2026 s.d. 31 Des 2026: dijalankan, SF menjadi 2K1SSNG-6K3SSNG-1M1SSNG-1PSSNG",
  ]);
  const d = (date, ka) => buildDay(s, date).find((t) => t.kaNo === ka);
  assert.equal(d("2026-12-16", "R76F").status, "TIDAK_JALAN");
  assert.equal(d("2026-12-17", "R76F").status, "JALAN");
  assert.equal(d("2026-12-17", "R76F").plannedFormation, "4K1NG-4K3SS-1M1-1P");
  assert.equal(d("2026-12-31", "R80F").status, "JALAN");
  assert.equal(d("2027-01-01", "R80F").status, "TIDAK_JALAN");
  assert.equal(d("2026-12-20", "R64F").status, "TIDAK_JALAN", "Purwojaya tidak disebut");
  assert.equal(buildDay(s, "2026-12-20").filter((t) => t.isAdditional).length, 0, "KA tambahan belum dikonfirmasi admin");
});

test("laporan PDF: hanya KA jalan, SF realisasi, keterangan nomor dokumen", async () => {
  const { reportRows, buildReportPdf } = await import("../netlify/lib/report.mjs");
  const { addManualDocument } = await import("../netlify/lib/service.mjs");
  const s = emptyState();
  const text = await readFile(new URL("../samples/JOP_163_KA_FAKULTATIF_DES2026.txt", import.meta.url), "utf8");
  approveDocument(s, addParsedDocument(s, { text }).document.id);
  addManualDocument(s, { docType: "PO", docNumber: "12", entries: [{ kaNo: "R26", start: "2026-12-20", status: "BATAL" }, { kaNo: "R138", start: "2026-12-20", sfAfter: "9K1SS-1M1-1P" }] });
  saveSnapshot(s, { date: "2026-12-20", kaNo: "R54", status: "JALAN", realizedFormation: "9K1NI-1M1-1P", source: "Pantauan PPKA" });
  const trains = buildDay(s, "2026-12-20");
  const rows = reportRows(trains);
  assert.equal(rows.length, 24, "26 - 1 batal - 1 fakultatif tidak jalan");
  const by = Object.fromEntries(rows.map((r) => [r.ka, r]));
  assert.equal(by.R26, undefined);
  assert.equal(by.R64F, undefined);
  assert.equal(by.R76F.sf, "4K1NG-4K3SS-1M1-1P");
  assert.match(by.R76F.note, /^JOP\/163 2\.a\.2: KA fakultatif dijalankan; SF berubah/);
  assert.equal(by.R138.note, "PO/12: SF berubah, semula 8K1SS-1M1-1P");
  assert.equal(by.R54.sf, "9K1NI-1M1-1P", "realisasi dipakai");
  assert.equal(by.R54.note, "realisasi Pantauan PPKA");
  assert.equal(by.R130.marked, false);
  const bytes = await buildReportPdf({ date: "2026-12-20", trains, generatedAt: new Date("2026-12-19T10:00:00Z") });
  assert.equal(Buffer.from(bytes.slice(0, 5)).toString(), "%PDF-");
  const { PDFDocument } = await import("pdf-lib");
  assert.equal((await PDFDocument.load(bytes)).getPageCount(), 1, "26 KA muat satu halaman");
});
