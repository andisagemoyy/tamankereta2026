import { createClient } from "@supabase/supabase-js";

let client;

export function storageClient() {
  const url = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) return null;
  if (!client) {
    client = createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return client;
}

export async function saveOriginalDocument({ bytes, filename, contentType }) {
  const supabase = storageClient();
  if (!supabase) {
    return { path: null, warning: "SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY belum diatur; file asli tidak disimpan, tetapi teks tetap diproses." };
  }

  const safeName = String(filename || "dokumen").replace(/[^a-zA-Z0-9._-]/g, "_");
  const path = `${new Date().toISOString().slice(0, 10)}/${Date.now()}-${crypto.randomUUID()}-${safeName}`;
  const { error } = await supabase.storage
    .from("omr-jop-documents")
    .upload(path, bytes, {
      contentType: contentType || "application/octet-stream",
      upsert: false,
    });
  if (error) throw new Error(`Gagal menyimpan file asli ke Supabase Storage: ${error.message}`);
  return { path, warning: null };
}
