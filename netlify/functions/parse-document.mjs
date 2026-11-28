import pdfParse from "pdf-parse/lib/pdf-parse.js";
import { json, requireAdmin } from "../lib/http.mjs";
import { addParsedDocument } from "../lib/service.mjs";
import { mutateState, saveBlob } from "../lib/store.mjs";

const MAX_FILE = 5 * 1024 * 1024;

async function getInput(req) {
  const type = req.headers.get("content-type") || "";
  if (type.includes("multipart/form-data")) {
    const form = await req.formData();
    const file = form.get("file");
    const pasted = String(form.get("text") || "").trim();
    if (file && typeof file.arrayBuffer === "function" && file.size > 0) {
      if (file.size > MAX_FILE) throw new Error("Ukuran file maksimal 5 MB.");
      const bytes = Buffer.from(await file.arrayBuffer());
      const isPdf = (file.type || "").includes("pdf") || String(file.name).toLowerCase().endsWith(".pdf");
      const text = isPdf ? (await pdfParse(bytes)).text : bytes.toString("utf8");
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
  try {
    const { text, bytes, filename, contentType } = await getInput(req);
    if (!text.trim()) return json({ error: "Isi dokumen kosong. Jika PDF, pastikan PDF berisi teks (bukan hasil scan)." }, 400);

    const result = await mutateState((state) => addParsedDocument(state, { text, filename }));
    const id = result.document.id;
    let storageWarning = null;
    try {
      await saveBlob(`doc-text/${id}`, text, { docType: result.document.doc_type, docNumber: result.document.doc_number || "" });
      if (bytes) await saveBlob(`doc-file/${id}`, bytes, { filename: filename || "", contentType: contentType || "" });
    } catch (error) {
      storageWarning = `Hasil baca tersimpan, tetapi file asli gagal disimpan: ${error.message}`;
    }
    return json({ ...result, storageWarning });
  } catch (error) {
    console.error(error);
    return json({ error: "Gagal membaca dokumen.", detail: error.message }, 500);
  }
};
export const config = { path: "/api/documents/parse", method: "POST" };
