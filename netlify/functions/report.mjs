import { isIsoDate, json, todayJakarta } from "../lib/http.mjs";
import { buildReportPdf } from "../lib/report.mjs";
import { buildDay } from "../lib/service.mjs";
import { readState } from "../lib/store.mjs";

export default async (req) => {
  try {
    const url = new URL(req.url);
    const date = url.searchParams.get("date") || todayJakarta();
    if (!isIsoDate(date)) return json({ error: "Format tanggal harus YYYY-MM-DD." }, 400);
    const trains = buildDay(await readState(), date);
    const bytes = await buildReportPdf({ date, trains, siteUrl: process.env.URL || "https://tamankeretadao2026.netlify.app" });
    const name = `TamanKereta-DAO-${date}.pdf`;
    return new Response(bytes, {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `${url.searchParams.get("download") ? "attachment" : "inline"}; filename="${name}"`,
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    console.error(error);
    return json({ error: "Gagal membuat laporan PDF.", detail: error.message }, 500);
  }
};
export const config = { path: "/api/report", method: "GET" };
