// Laporan PDF harian: KA yang jalan + stamformasi realisasi, dengan keterangan dokumen (JOP/OMR/WAM/PO).
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const C = {
  ink: rgb(0.106, 0.141, 0.133), iron: rgb(0.357, 0.408, 0.392), rule: rgb(0.79, 0.816, 0.776),
  zebra: rgb(0.965, 0.97, 0.955), mark: rgb(0.973, 0.922, 0.784), accent: rgb(0.851, 0.631, 0.165),
  stop: rgb(0.733, 0.227, 0.18), white: rgb(1, 1, 1),
};
const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

export function tanggalPanjang(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${HARI[dow]}, ${d} ${BULAN[m - 1]} ${y}`;
}

// Font standar PDF hanya mendukung WinAnsi: rapikan karakter di luar itu.
const safe = (v) => String(v ?? "").replace(/[–—]/g, "-").replace(/…/g, "...").replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
  .replace(/[^\x20-\x7E -ÿ]/g, "?");

const docsOf = (t) => [...(t.omrSources || []), ...(t.jopSources || []), ...(t.wamSources || []), ...(t.poSources || [])];

/** Satu baris laporan per KA yang jalan. */
export function reportRows(trains) {
  const running = trains.filter((t) => t.status === "JALAN");
  return running.map((t) => {
    const snap = t.realization && !t.realization.persistent ? t.realization : null;
    const sf = snap?.formation || t.plannedFormation || t.originalFormation;
    const docs = docsOf(t);
    const parts = [];
    if (t.isAdditional) parts.push("KA tambahan");
    if (t.fakultatif) parts.push("KA fakultatif dijalankan");
    const base = t.persistentFormation || t.originalFormation;
    if (t.temporaryModified && t.plannedFormation && t.plannedFormation !== base) parts.push(`SF berubah, semula ${base}`);
    else if (t.persistentModified && base !== t.originalFormation) parts.push(`SF berlaku menggantikan GAPEKA ${t.originalFormation}`);
    if (snap && snap.formation && snap.formation !== t.plannedFormation) parts.push(`realisasi${snap.source ? ` ${snap.source}` : ""}`);
    const note = docs.length ? `${docs.join(", ")}${parts.length ? `: ${parts.join("; ")}` : ""}` : parts.join("; ");
    return { ka: t.kaNo, name: t.name || "", route: t.route || "", sf, note: note || "", marked: Boolean(docs.length || t.isAdditional || t.fakultatif || (snap && snap.formation !== t.plannedFormation)) };
  });
}

function wrap(text, font, size, width) {
  const words = safe(text).split(/(\s+|-)/).filter((w) => w !== "");
  const lines = [];
  let cur = "";
  for (const w of words) {
    const next = cur + w;
    if (font.widthOfTextAtSize(next.trimEnd(), size) <= width || !cur) { cur = next; continue; }
    lines.push(cur.trimEnd());
    cur = w.trimStart();
  }
  if (cur.trim()) lines.push(cur.trimEnd());
  // Potong paksa kata yang lebih panjang dari kolom.
  return lines.flatMap((l) => {
    if (font.widthOfTextAtSize(l, size) <= width) return [l];
    const out = []; let s = "";
    for (const ch of l) { if (font.widthOfTextAtSize(s + ch, size) > width) { out.push(s); s = ch; } else s += ch; }
    if (s) out.push(s);
    return out;
  });
}

export async function buildReportPdf({ date, trains, siteUrl = "https://tamankeretadao2026.netlify.app", generatedAt = new Date() }) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Taman Kereta DAO ${date}`);
  pdf.setAuthor("Taman Kereta Jakarta Kota");
  pdf.setSubject("Realisasi stamformasi KA stabling Depo DAO");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const W = 842, H = 595, M = 28;
  const cols = [
    { key: "no", title: "No", w: 24 },
    { key: "ka", title: "KA", w: 50 },
    { key: "name", title: "Nama KA", w: 118 },
    { key: "route", title: "Relasi", w: 64 },
    { key: "sf", title: "Stamformasi (realisasi)", w: 236 },
    { key: "note", title: "Keterangan / dokumen", w: W - 2 * M - 24 - 50 - 118 - 64 - 236 },
  ];
  const size = 8, lh = 9.6, pad = 4.5;

  const rows = reportRows(trains).map((r, i) => ({ ...r, no: String(i + 1) }));
  const batal = trains.filter((t) => t.status === "BATAL");
  const off = trains.filter((t) => t.status === "TIDAK_JALAN");
  const changed = rows.filter((r) => r.marked).length;
  const stamp = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" }).format(generatedAt);

  const pages = [];
  let page, y;
  const newPage = (first) => {
    page = pdf.addPage([W, H]);
    pages.push(page);
    y = H - M;
    page.drawRectangle({ x: 0, y: H - 6, width: W, height: 6, color: C.accent });
    page.drawText("Taman Kereta Jakarta Kota", { x: M, y: y - 14, size: 15, font: bold, color: C.ink });
    page.drawText(safe(`Depo DAO, DAOP 1 Jakarta  |  GAPEKA 2026`), { x: M, y: y - 28, size: 9, font, color: C.iron });
    const right = safe(tanggalPanjang(date));
    page.drawText(right, { x: W - M - bold.widthOfTextAtSize(right, 14), y: y - 14, size: 14, font: bold, color: C.ink });
    const sub = "Realisasi stamformasi KA berangkat";
    page.drawText(sub, { x: W - M - font.widthOfTextAtSize(sub, 9), y: y - 28, size: 9, font, color: C.iron });
    y -= 40;
    if (first) {
      const parts = [`${rows.length} KA jalan`];
      if (changed) parts.push(`${changed} dengan keterangan dokumen/perubahan`);
      if (batal.length) parts.push(`${batal.length} batal`);
      if (off.length) parts.push(`${off.length} fakultatif tidak dijalankan`);
      page.drawText(safe(parts.join(", ") + "."), { x: M, y: y - 6, size: 10, font: bold, color: C.ink });
      y -= 18;
    }
    let x = M;
    page.drawRectangle({ x: M, y: y - 16, width: W - 2 * M, height: 16, color: C.ink });
    for (const c of cols) { page.drawText(c.title, { x: x + pad, y: y - 11.5, size: 8, font: bold, color: C.white }); x += c.w; }
    y -= 16;
  };
  newPage(true);

  rows.forEach((r, i) => {
    const cells = cols.map((c) => wrap(r[c.key], c.key === "ka" || c.key === "sf" ? bold : font, size, c.w - 2 * pad));
    const h = Math.max(...cells.map((l) => l.length), 1) * lh + 4.6;
    if (y - h < M + 14) newPage(false);
    page.drawRectangle({ x: M, y: y - h, width: W - 2 * M, height: h, color: r.marked ? C.mark : i % 2 ? C.zebra : C.white });
    if (r.marked) page.drawRectangle({ x: M, y: y - h, width: 3, height: h, color: C.accent });
    let x = M;
    cols.forEach((c, ci) => {
      cells[ci].forEach((line, li) => page.drawText(line, { x: x + pad, y: y - 9.6 - li * lh, size, font: c.key === "ka" || c.key === "sf" ? bold : font, color: C.ink }));
      x += c.w;
    });
    page.drawLine({ start: { x: M, y: y - h }, end: { x: W - M, y: y - h }, thickness: 0.5, color: C.rule });
    y -= h;
  });
  if (!rows.length) { page.drawText("Tidak ada KA yang jalan pada tanggal ini.", { x: M + pad, y: y - 14, size: 10, font, color: C.iron }); y -= 20; }

  const extra = [];
  if (batal.length) extra.push({ title: "KA batal", color: C.stop, text: batal.map((t) => `${t.kaNo} ${t.name}${docsOf(t).length ? ` (${docsOf(t).join(", ")})` : ""}`).join(";  ") });
  if (off.length) extra.push({ title: "KA fakultatif tidak dijalankan", color: C.iron, text: off.map((t) => `${t.kaNo} ${t.name}`).join(";  ") });
  for (const e of extra) {
    const lines = wrap(e.text, font, 9, W - 2 * M - 150);
    if (y - lines.length * 12 - 12 < M + 8) newPage(false);
    y -= 12;
    page.drawText(e.title, { x: M, y: y - 9, size: 9, font: bold, color: e.color });
    lines.forEach((l, i) => page.drawText(l, { x: M + 150, y: y - 9 - i * 12, size: 9, font, color: C.ink }));
    y -= lines.length * 12;
  }

  pages.forEach((p, i) => {
    const foot = safe(`Dibuat ${stamp} WIB dari ${siteUrl.replace(/^https?:\/\//, "")}. Baris berwarna = ada JOP/OMR/WAM/PO, KA tambahan, KA fakultatif, atau realisasi berbeda.`);
    p.drawText(foot, { x: M, y: 18, size: 7.5, font, color: C.iron });
    const pg = `Halaman ${i + 1}/${pages.length}`;
    p.drawText(pg, { x: W - M - font.widthOfTextAtSize(pg, 7.5), y: 18, size: 7.5, font, color: C.iron });
  });
  return pdf.save();
}
