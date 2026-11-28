import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { applyFormationOperations, classifyRuleForDao, parseDateSpec, parseDocumentText } from "../netlify/lib/parser.mjs";

const master = [
  { id: 9, ka_no: "31", direction: "DATANG", stabling: "DAO" },
  { id: 10, ka_no: "138B", direction: "BERANGKAT", stabling: "DAO" },
  { id: 1, ka_no: "25", direction: "DATANG", stabling: "DAO" },
  { id: 2, ka_no: "26", direction: "BERANGKAT", stabling: "DAO" },
  { id: 7, ka_no: "3B", direction: "DATANG", stabling: "DAO" },
  { id: 8, ka_no: "2B", direction: "BERANGKAT", stabling: "DAO" },
];

test("JOP/92: DAOP 1 KA 138B lolos filter DAO, DAOP 2 tetap external", async () => {
  const text = await readFile(new URL("../samples/JOP_92.txt", import.meta.url), "utf8");
  const parsed = parseDocumentText(text);
  assert.equal(parsed.docType, "JOP");
  assert.equal(parsed.docNumber, "92");
  assert.equal(parsed.rules.length, 2);

  const rawDaop1 = parsed.rules.find((r) => r.daopOwner === "1");
  const daop1 = classifyRuleForDao(rawDaop1, master);
  assert.equal(daop1.scope, "ACTIVE_DAO_RULE");
  assert.equal(daop1.kaNo, "138B");
  assert.equal(daop1.effectiveStart, "2026-09-11");
  assert.equal(daop1.validityMode, "SINGLE_DATE");
  assert.equal(daop1.sfAfter, "2k1.Panoramic-7k1ss-1m1-1p");
  assert.equal(daop1.operations.filter((o) => o.action === "REMOVE").length, 2);
  assert.equal(daop1.operations.filter((o) => o.action === "ADD").length, 1);

  const rawExt = parsed.rules.find((r) => r.daopOwner === "2");
  const ext = classifyRuleForDao(rawExt, master);
  assert.equal(ext.scope, "EXTERNAL_DEPENDENCY");
  assert.equal(ext.kaNo, "137B");
});

test("DAOP 1 tetapi bukan master stabling DAO langsung diabaikan", () => {
  const rule = { daopOwner: "1", kaNo: "999", isAdditionalTrain: false };
  const got = classifyRuleForDao(rule, master);
  assert.equal(got.scope, "IGNORED_NON_DAO");
});

test("WAM KA tambahan dengan stabling DAO dan rentang tanggal menjadi ADDITIONAL_DAO_RULE", () => {
  const text = `jakarta001 wam/77 10/09-'26 1200\n2. pengaturan:\n a. manager operasi daop 1 jak\n tanggal 12 september 2026 s.d. 20 september 2026\n jalankan ka 7010a (argo tambahan) relasi gmr-slo\n stabling DAO\n stamformasi 8K1SS-1M1-1P\n3. demikian.`;
  const parsed = parseDocumentText(text);
  assert.equal(parsed.docType, "WAM");
  const rule = classifyRuleForDao(parsed.rules[0], master);
  assert.equal(rule.isAdditionalTrain, true);
  assert.equal(rule.scope, "ADDITIONAL_DAO_RULE");
  assert.equal(rule.validityMode, "DATE_RANGE");
  assert.equal(rule.effectiveStart, "2026-09-12");
  assert.equal(rule.effectiveEnd, "2026-09-20");
});

test("Mulai tanggal tanpa tanggal akhir dibaca OPEN_ENDED", () => {
  const got = parseDateSpec("mulai tanggal 15 september 2026 sampai ada perubahan");
  assert.equal(got.mode, "OPEN_ENDED");
  assert.equal(got.start, "2026-09-15");
  assert.equal(got.end, null);
});


test("JOP/59: satu butir banyak KA dipecah per target lalu difilter DAO", () => {
  const text = `bandung0010 jop/59 06/09-'26 1555
2. terkait pengaturan stamformasi:
 a. manager operasi daop 1 jak
 tanggal 06 september 2026
 atur sf ka 204 (tegal bahari) relasi pse-tg
 sf semula 1t-8k1.ssng-1m-1p menjadi 1t-9k1.ssng-1m-1p
 tambahkan 1k1.ssng pada plb 2b (anggrek) relasi gmr-sbi
 tambahkan 2k3.ssng pada ka 204 (tegal bahari) relasi pse-tg
 tambahkan 2k3.ssng pada plb 164a (gumarang) relasi pse-sbi
 tambahkan 2k3.ssng pada ka 203 (tegal bahari) relasi tg-pse
3. demikian.`;
  const parsed = parseDocumentText(text);
  assert.equal(parsed.docType, "JOP");
  assert.equal(parsed.docNumber, "59");
  assert.equal(parsed.rules.length, 4);

  const byKa = new Map(parsed.rules.map((r) => [r.kaNo, classifyRuleForDao(r, master)]));
  assert.equal(byKa.get("2B").scope, "ACTIVE_DAO_RULE");
  assert.equal(byKa.get("2B").trainName.toLowerCase(), "anggrek");
  assert.equal(byKa.get("2B").route, "GMR-SBI");
  assert.equal(byKa.get("2B").operations.length, 1);
  assert.equal(byKa.get("2B").operations[0].action, "ADD");
  assert.equal(byKa.get("2B").operations[0].raw.toLowerCase(), "1k1.ssng");

  assert.equal(byKa.get("204").scope, "IGNORED_NON_DAO");
  assert.equal(byKa.get("204").sfBefore, "1t-8k1.ssng-1m-1p");
  assert.equal(byKa.get("204").sfAfter, "1t-9k1.ssng-1m-1p");
  assert.equal(byKa.get("164A").scope, "IGNORED_NON_DAO");
  assert.equal(byKa.get("203").scope, "IGNORED_NON_DAO");
});

test("Operasi ADD 1K1SSNG mengubah baseline Anggrek 2B menjadi 9K1SS(NG)", () => {
  const got = applyFormationOperations(
    "1T-8K1SS(NG)-1M1SS(NG)-1PSS(NG)",
    [{ action: "ADD", raw: "1k1.ssng" }],
  );
  assert.equal(got, "1T-9K1SS(NG)-1M1SS(NG)-1PSS(NG)");
});

import { buildCalendarFromContext, buildDayFromContext, isRuleActiveOn } from "../netlify/lib/calendar-engine.mjs";

test("calendar engine: JOP/92 SINGLE_DATE mengubah KA 138B tepat 11 Sep 2026", () => {
  const context = {
    trains: [{
      id: 10, ka_no: "138B", direction: "BERANGKAT", name: "Parahyangan",
      station: "GMR", stabling: "DAO", route: "GMR-BD",
      original_formation: "8K1SS-1M1-1P", active: true,
    }],
    historyRows: [{
      id: 1, train_id: 10, effective_start: "2026-09-10", effective_end: null,
      formation: "1K1WIS Priority-8K1SS-1M1-1P", source: "OMR/34", notes: "OMR/34",
    }],
    rules: [{
      id: 92, approved: true, materialized: false, scope: "ACTIVE_DAO_RULE",
      validity_mode: "SINGLE_DATE", effective_start: "2026-09-11", effective_end: "2026-09-11",
      explicit_dates_json: ["2026-09-11"], ka_no: "138B",
      sf_after: "2K1.Panoramic-7K1SS-1M1-1P", operations_json: [],
      status_action: null, inherit_from_ka: null, doc_type: "JOP", doc_number: "92", clause: "2.a",
    }],
    snapshots: [], additionalServices: [],
  };
  const sep11 = buildDayFromContext("2026-09-11", context)[0];
  assert.equal(sep11.plannedFormation, "2K1.Panoramic-7K1SS-1M1-1P");
  assert.equal(sep11.temporaryModified, true);
  assert.ok(sep11.jopSources.some((x) => x.startsWith("JOP/92")));

  const sep12 = buildDayFromContext("2026-09-12", context)[0];
  assert.equal(sep12.plannedFormation, "1K1WIS Priority-8K1SS-1M1-1P");
  assert.equal(sep12.temporaryModified, false);
});

test("calendar engine: realisasi OMR persistent tetap ditandai dan berlaku di hari berikutnya", () => {
  const context = {
    trains: [{ id: 5, ka_no: "20A", direction: "BERANGKAT", name:"Argo Muria", station:"GMR", stabling:"DAO", route:"GMR-SMT", original_formation:"9K1NI-1M1-1P", active:true }],
    historyRows: [{ id: 5, train_id:5, effective_start:"2025-06-15", effective_end:null, formation:"9K1(SSNG)-1M1-1P", source:"OMR/33", notes:"OMR/33" }],
    rules: [], snapshots: [], additionalServices: [],
  };
  const row = buildDayFromContext("2026-10-01", context)[0];
  assert.equal(row.plannedFormation, "9K1(SSNG)-1M1-1P");
  assert.equal(row.persistentModified, true);
  assert.equal(row.modified, true);
  assert.deepEqual(row.omrSources, ["OMR/33"]);
});

test("isRuleActiveOn tidak membuat SINGLE_DATE bocor ke tanggal berikutnya", () => {
  const rule = { validity_mode:"SINGLE_DATE", effective_start:"2026-09-11", effective_end:"2026-09-11", explicit_dates_json:["2026-09-11"] };
  assert.equal(isRuleActiveOn(rule, "2026-09-11"), true);
  assert.equal(isRuleActiveOn(rule, "2026-09-12"), false);
});


test("31 hari memunculkan JOP/92 sebagai perubahan tanggal 11 Sep", () => {
  const context = {
    trains: [{ id:10, ka_no: "138B", direction: "BERANGKAT", name:"Parahyangan", station:"GMR", stabling:"DAO", route:"GMR-BD", original_formation:"8K1SS-1M1-1P", active:true }],
    historyRows: [{ id:1, train_id:10, effective_start:"2026-09-10", effective_end:null, formation:"1K1WIS Priority-8K1SS-1M1-1P", source:"OMR/34" }],
    rules: [{ id:92, approved:true, materialized:false, scope:"ACTIVE_DAO_RULE", validity_mode:"SINGLE_DATE", effective_start:"2026-09-11", effective_end:"2026-09-11", explicit_dates_json:["2026-09-11"], ka_no:"138B", sf_after:"2K1.Panoramic-7K1SS-1M1-1P", operations_json:[], doc_type:"JOP", doc_number:"92", clause:"2.a" }],
    snapshots: [], additionalServices: [],
  };
  const cal = buildCalendarFromContext("2026-09-10", 3, context);
  assert.equal(cal[0].temporaryModified, 0);
  assert.equal(cal[1].temporaryModified, 1);
  assert.equal(cal[1].changes[0].ka, "138B");
  assert.equal(cal[1].changes[0].formation, "2K1.Panoramic-7K1SS-1M1-1P");
  assert.equal(cal[2].temporaryModified, 0);
});

test("GAPEKA 2026: sumber BASELINE/* tidak dihitung sebagai perubahan", async () => {
  const { buildDayFromContext, isBaselineSource } = await import("../netlify/lib/calendar-engine.mjs");
  assert.equal(isBaselineSource("BASELINE/GAPEKA2026"), true);
  assert.equal(isBaselineSource("-"), true);
  assert.equal(isBaselineSource("OMR/12"), false);
  const day = buildDayFromContext("2026-12-15", {
    trains: [{ id: 1, ka_no: "2", direction: "BERANGKAT", name: "Uji", station: "GMR", stabling: "DAO", original_formation: "8K1-1M1-1P", active: true }],
    historyRows: [{ id: 1, train_id: 1, effective_start: "2026-12-01", effective_end: null, formation: "8K1-1M1-1P", source: "BASELINE/GAPEKA2026" }],
  });
  assert.equal(day[0].modified, false);
  assert.deepEqual(day[0].sources, []);
  assert.equal(day[0].keterangan, "Normal / master");
});

test("GAPEKA 2026: 'KA 138' dan 'KA R138' sama-sama cocok dengan master R138", () => {
  const master2026 = [{ id: 7, ka_no: "R41", direction: "DATANG", stabling: "DAO" }, { id: 8, ka_no: "R138", direction: "BERANGKAT", stabling: "DAO" }];
  for (const nomor of ["138", "r138", "R138"]) {
    const parsed = parseDocumentText(`jop/12 05/12-'26 1000
2. pengaturan stamformasi:
   a. manager operasi daop 1 jak
      tanggal 10 desember 2026
      atur sf ka ${nomor} (parahyangan) relasi gmr-bd
      sf semula 8k1ss-1m1-1p
      menjadi 9k1ss-1m1-1p
3. demikian.`);
    const rule = classifyRuleForDao(parsed.rules[0], master2026);
    assert.equal(rule.scope, "ACTIVE_DAO_RULE", `KA ${nomor}`);
    assert.equal(rule.masterTrainId, 8);
  }
});

test("GAPEKA 2026: operasi 'pada KA R41' ikut terfilter DAO; KA non-master diabaikan", () => {
  const master2026 = [{ id: 7, ka_no: "R41", direction: "DATANG", stabling: "DAO" }, { id: 8, ka_no: "R138", direction: "BERANGKAT", stabling: "DAO" }];
  const parsed = parseDocumentText(`omr/5 02/12-'26 0900
2. a. manager operasi daop 1 jak
      mulai tanggal 3 desember 2026
      tambahkan 1k1ss pada ka r41 (pandalungan) relasi jr-gmr
      tambahkan 1k1ss pada ka 999 (uji) relasi gmr-bd
3. demikian.`);
  const scopes = Object.fromEntries(parsed.rules.map((r) => [r.kaNo, classifyRuleForDao(r, master2026).scope]));
  assert.equal(scopes.R41, "IGNORED_ARRIVAL", "KA datang (ganjil) tidak berpengaruh");
  assert.equal(scopes["999"], "IGNORED_NON_DAO");
  assert.equal(parsed.rules.find((r) => r.kaNo === "R41").validityMode, "OPEN_ENDED");
  assert.equal(classifyRuleForDao({ daopOwner: "1", kaNo: "138" }, master2026).scope, "ACTIVE_DAO_RULE", "KA berangkat (genap) diterapkan");
});

test("GAPEKA 2026: rule & snapshot tanpa R hanya mengubah KA itu sendiri (datang/berangkat terpisah)", async () => {
  const ctx = {
    trains: [
      { id: 7, ka_no: "R41", direction: "DATANG", pair_ka: "R138", name: "Pandalungan", station: "GMR", stabling: "DAO", original_formation: "8K1SS-1M1-1P-1B/BP", active: true },
      { id: 8, ka_no: "R138", direction: "BERANGKAT", pair_ka: "R41", name: "Parahyangan", station: "GMR", stabling: "DAO", original_formation: "8K1SS-1M1-1P", active: true },
    ],
    historyRows: [
      { id: 1, train_id: 7, effective_start: "2026-12-01", effective_end: null, formation: "8K1SS-1M1-1P-1B/BP", source: "BASELINE/GAPEKA2026" },
      { id: 2, train_id: 8, effective_start: "2026-12-01", effective_end: null, formation: "8K1SS-1M1-1P", source: "BASELINE/GAPEKA2026" },
    ],
    rules: [{ id: 1, scope: "ACTIVE_DAO_RULE", approved: true, materialized: false, ka_no: "138", validity_mode: "SINGLE_DATE",
      effective_start: "2026-12-10", effective_end: "2026-12-10", sf_after: "9K1SS-1M1-1P", operations_json: [], doc_type: "JOP", doc_number: "12", clause: "2.a" }],
    snapshots: [{ snapshot_date: "2026-12-10", ka_no: "138", status: "JALAN", realized_formation: "9K1SS-1M1-1P", source: "Pantauan" }],
  };
  const [dtg, brk] = buildDayFromContext("2026-12-10", ctx);
  assert.equal(brk.kaNo, "R138");
  assert.equal(brk.plannedFormation, "9K1SS-1M1-1P");
  assert.equal(brk.realization.source, "Pantauan");
  assert.equal(dtg.kaNo, "R41");
  assert.equal(dtg.plannedFormation, "8K1SS-1M1-1P-1B/BP");
  assert.equal(dtg.modified, false);
  const brk11 = buildDayFromContext("2026-12-11", ctx)[1];
  assert.equal(brk11.plannedFormation, "8K1SS-1M1-1P");
  assert.equal(brk11.modified, false);
});

test("JOP/178 (format asli): plb, manajer daop 2, lepas+tambahkan satu baris, filter DAO", async () => {
  const text = await readFile(new URL("../samples/JOP_178_GAPEKA2025.txt", import.meta.url), "utf8");
  const parsed = parseDocumentText(text);
  assert.equal(parsed.docType, "JOP");
  assert.equal(parsed.docNumber, "178");
  assert.equal(parsed.rules.length, 2);
  const [a, b] = parsed.rules;
  assert.equal(a.kaNo, "138B");
  assert.equal(a.daopOwner, "1");
  assert.equal(a.effectiveStart, "2026-11-21");
  assert.equal(a.sfAfter, "1k1.panoramic-1k1.priority-7k1ss-1m1-1p");
  assert.deepEqual(a.operations.map((o) => `${o.action}:${o.raw}`), ["REMOVE:1k1.ss", "ADD:1k1.panoramic tm f"]);
  assert.equal(classifyRuleForDao(a, master).scope, "ACTIVE_DAO_RULE");
  assert.equal(b.kaNo, "137B");
  assert.equal(b.daopOwner, "2");
  assert.equal(b.inheritFromKa, "138B");
  assert.equal(classifyRuleForDao(b, master).scope, "EXTERNAL_DEPENDENCY");
  // Dengan master GAPEKA 2026 (R138 dst.), 138B bukan KA stabling DAO → diabaikan.
  assert.equal(classifyRuleForDao(a, [{ id: 8, ka_no: "R138", direction: "BERANGKAT", stabling: "DAO" }]).scope, "IGNORED_NON_DAO");
});

test("Operasi 'tm f' (pakai spasi) tetap terbaca saat menghitung SF", () => {
  assert.equal(applyFormationOperations("1K1.PRIORITY-8K1SS-1M1-1P", [{ action: "REMOVE", raw: "1k1.ss" }, { action: "ADD", raw: "1k1.panoramic tm f" }]),
    "1K1.PRIORITY-7K1SS-1k1.panoramic-1M1-1P");
});

test("KA fakultatif (F): tidak jalan tanpa dokumen, jalan hanya pada tanggal JOP", () => {
  const parsed = parseDocumentText(`jop/20 05/12-'26 1000
2. a. manager operasi daop 1 jak
      tanggal 24 desember 2026
      jalankan ka r80f (gajayana fakultatif) relasi gmr-ml
      stamformasi 8k1(ng)-1m1-1p
3. demikian.`);
  assert.equal(parsed.rules[0].kaNo, "R80F");
  assert.equal(parsed.rules[0].statusAction, "JALAN");
  const ctx = {
    trains: [
      { id: 1, ka_no: "R80F", direction: "BERANGKAT", name: "Gajayana Fakultatif", station: "GMR", stabling: "DAO", service_type: "FAKULTATIF", original_formation: "8K1(NG)-1M1-1P", active: true },
      { id: 2, ka_no: "R54", direction: "BERANGKAT", name: "Brawijaya", station: "GMR", stabling: "DAO", original_formation: "8K1NI-1M1-1P", active: true },
    ],
    rules: [{ id: 1, scope: "ACTIVE_DAO_RULE", approved: true, materialized: false, ka_no: "80F", validity_mode: "SINGLE_DATE",
      effective_start: "2026-12-24", effective_end: "2026-12-24", status_action: "JALAN", operations_json: [], doc_type: "JOP", doc_number: "20", clause: "2.a" }],
  };
  const d23 = buildDayFromContext("2026-12-23", ctx);
  assert.equal(d23[0].status, "TIDAK_JALAN");
  assert.equal(d23[1].status, "JALAN");
  const d24 = buildDayFromContext("2026-12-24", ctx);
  assert.equal(d24[0].status, "JALAN");
  assert.ok(d24[0].jopSources[0].startsWith("JOP/20"));
  const cal = buildCalendarFromContext("2026-12-23", 3, ctx);
  assert.deepEqual(cal.map((c) => c.fakultatifJalan), [0, 1, 0]);
  assert.equal(cal[1].changes[0].ka, "R80F");
});

test("Dokumen PO dikenali", () => {
  const parsed = parseDocumentText(`po/7 01/12-'26 0800
2. a. manager operasi daop 1 jak
      tanggal 2 desember 2026
      ka r54 (brawijaya) relasi gmr-ml dibatalkan
3. demikian.`);
  assert.equal(parsed.docType, "PO");
  assert.equal(parsed.rules[0].kaNo, "R54");
  assert.equal(parsed.rules[0].statusAction, "BATAL");
});

test("JOP/163 (format daftar KA): menghadap, s/d, pengaturan rangkaian, filter DAO & KA tambahan", async () => {
  const { MASTER_TRAINS, ARRIVAL_TRAINS } = await import("../netlify/lib/master.mjs");
  const all = [...MASTER_TRAINS, ...ARRIVAL_TRAINS];
  const text = await readFile(new URL("../samples/JOP_163_KA_FAKULTATIF_DES2026.txt", import.meta.url), "utf8");
  const parsed = parseDocumentText(text);
  assert.equal(parsed.docType, "JOP");
  assert.equal(parsed.docNumber, "163");
  const by = Object.fromEntries(parsed.rules.map((r) => [r.kaNo, { ...r, scope: classifyRuleForDao(r, all).scope }]));
  assert.deepEqual([by["76F"].effectiveStart, by["76F"].effectiveEnd, by["76F"].statusAction, by["76F"].sfAfter, by["76F"].scope],
    ["2026-12-17", "2026-12-31", "JALAN", "4K1NG-4K3SS-1M1-1P", "ACTIVE_DAO_RULE"], "17 menghadap 18 s/d 31 menghadap 1 Jan → berangkat 17–31 Des");
  assert.deepEqual([by["80F"].effectiveStart, by["80F"].effectiveEnd, by["80F"].sfAfter, by["80F"].scope],
    ["2026-12-17", "2026-12-31", "2K1SSNG-6K3SSNG-1M1SSNG-1PSSNG", "ACTIVE_DAO_RULE"]);
  assert.equal(by["75F"].scope, "IGNORED_ARRIVAL");
  assert.equal(by["79F"].scope, "IGNORED_ARRIVAL");
  assert.equal(by["77F"].scope, "IGNORED_NON_DAO");
  assert.equal(by["142F"].scope, "IGNORED_NON_DAO");
  assert.equal(by["7002"].scope, "REVIEW_ADDITIONAL_DAO", "KA tambahan berangkat GMR perlu konfirmasi admin");
  assert.equal(by["7001"].scope, "IGNORED_NON_DAO", "KA tambahan menuju GMR bukan KA berangkat");
  assert.equal(by["7007"].scope, "IGNORED_NON_DAO");
  assert.equal(parsed.rules.filter((r) => classifyRuleForDao(r, all).scope === "ACTIVE_DAO_RULE").length, 2);
});

test("parseTravelDates: menghadap, tahun di akhir, nama hari", async () => {
  const { parseTravelDates } = await import("../netlify/lib/parser.mjs");
  assert.deepEqual(parseTravelDates("kamis 17 desember menghadap jumat 18 desember s/d kamis 31 desember menghadap jumat 1 januari 2027 BERJALAN", 2026),
    { mode: "DATE_RANGE", start: "2026-12-17", end: "2026-12-31", explicitDates: [] });
  assert.deepEqual(parseTravelDates("kamis 17 desember s/d kamis 31 desember 2026 BERJALAN", 2026),
    { mode: "DATE_RANGE", start: "2026-12-17", end: "2026-12-31", explicitDates: [] });
  assert.equal(parseTravelDates("sabtu 2 januari 2027", 2026).start, "2027-01-02");
});
