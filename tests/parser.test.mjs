import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { applyFormationOperations, classifyRuleForDao, parseDateSpec, parseDocumentText } from "../netlify/lib/parser.mjs";

const master = [
  { id: 10, ka_arrival: "31", ka_departure: "138B", stabling: "DAO" },
  { id: 2, ka_arrival: "25", ka_departure: "26", stabling: "DAO" },
  { id: 8, ka_arrival: "3B", ka_departure: "2B", stabling: "DAO" },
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
      id: 10, ka_arrival: "31", ka_departure: "138B", name: "Parahyangan",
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
    trains: [{ id: 5, ka_arrival:"19", ka_departure:"20A", name:"Argo Muria", station:"GMR", stabling:"DAO", route:"GMR-SMT", original_formation:"9K1NI-1M1-1P", active:true }],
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
    trains: [{ id:10, ka_arrival:"31", ka_departure:"138B", name:"Parahyangan", station:"GMR", stabling:"DAO", route:"GMR-BD", original_formation:"8K1SS-1M1-1P", active:true }],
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
    trains: [{ id: 1, ka_arrival: "1", ka_departure: "2", name: "Uji", station: "GMR", stabling: "DAO", original_formation: "8K1-1M1-1P", active: true }],
    historyRows: [{ id: 1, train_id: 1, effective_start: "2026-12-01", effective_end: null, formation: "8K1-1M1-1P", source: "BASELINE/GAPEKA2026" }],
  });
  assert.equal(day[0].modified, false);
  assert.deepEqual(day[0].sources, []);
  assert.equal(day[0].keterangan, "Normal / master");
});

test("GAPEKA 2026: 'KA 138' dan 'KA R138' sama-sama cocok dengan master R138", () => {
  const master2026 = [{ id: 8, ka_arrival: "R41", ka_departure: "R138", stabling: "DAO" }];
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
  const master2026 = [{ id: 8, ka_arrival: "R41", ka_departure: "R138", stabling: "DAO" }];
  const parsed = parseDocumentText(`omr/5 02/12-'26 0900
2. a. manager operasi daop 1 jak
      mulai tanggal 3 desember 2026
      tambahkan 1k1ss pada ka r41 (pandalungan) relasi jr-gmr
      tambahkan 1k1ss pada ka 999 (uji) relasi gmr-bd
3. demikian.`);
  const scopes = Object.fromEntries(parsed.rules.map((r) => [r.kaNo, classifyRuleForDao(r, master2026).scope]));
  assert.equal(scopes.R41, "ACTIVE_DAO_RULE");
  assert.equal(scopes["999"], "IGNORED_NON_DAO");
  assert.equal(parsed.rules.find((r) => r.kaNo === "R41").validityMode, "OPEN_ENDED");
});

test("GAPEKA 2026: rule & snapshot tanpa R diterapkan ke master ber-R", async () => {
  const { buildDayFromContext } = await import("../netlify/lib/calendar-engine.mjs");
  const ctx = {
    trains: [{ id: 8, ka_arrival: "R41", ka_departure: "R138", name: "Parahyangan", arrival_name: "Pandalungan", station: "GMR", stabling: "DAO",
      arrival_formation: "8K1SS-1M1-1P-1B/BP", original_formation: "8K1SS-1M1-1P", active: true }],
    historyRows: [{ id: 1, train_id: 8, effective_start: "2026-12-01", effective_end: null, formation: "8K1SS-1M1-1P", source: "BASELINE/GAPEKA2026" }],
    rules: [{ id: 1, scope: "ACTIVE_DAO_RULE", approved: true, materialized: false, ka_no: "138", validity_mode: "SINGLE_DATE",
      effective_start: "2026-12-10", effective_end: "2026-12-10", sf_after: "9K1SS-1M1-1P", operations_json: [], doc_type: "JOP", doc_number: "12", clause: "2.a" }],
    snapshots: [{ snapshot_date: "2026-12-10", ka_no: "138", status: "JALAN", realized_formation: "9K1SS-1M1-1P", source: "Pantauan" }],
  };
  const d10 = buildDayFromContext("2026-12-10", ctx)[0];
  assert.equal(d10.plannedFormation, "9K1SS-1M1-1P");
  assert.equal(d10.realization.source, "Pantauan");
  assert.equal(d10.arrivalFormation, "8K1SS-1M1-1P-1B/BP");
  const d11 = buildDayFromContext("2026-12-11", ctx)[0];
  assert.equal(d11.plannedFormation, "8K1SS-1M1-1P");
  assert.equal(d11.modified, false);
});
