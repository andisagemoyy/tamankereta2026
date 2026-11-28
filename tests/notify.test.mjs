import test from "node:test";
import assert from "node:assert/strict";
import { addParsedDocument, approveDocument, listNotices } from "../netlify/lib/service.mjs";
import { emptyState } from "../netlify/lib/store.mjs";
import { noticeToPush, validSubscription } from "../netlify/lib/push.mjs";
import { login, requireAdmin } from "../netlify/lib/http.mjs";

test("pemberitahuan dibuat saat dokumen diterapkan, isinya hanya KA stabling DAO", () => {
  const s = emptyState();
  const r = addParsedDocument(s, { text: `jop/31 29/11-'26 1000
2. a. manager operasi daop 1 jak
      tanggal 30 november 2026
      atur sf ka r138 (parahyangan) relasi gmr-bd
      sf semula 8k1ss-1m1-1p
      menjadi 9k1ss-1m1-1p
      tambahkan 1k1ss pada ka 7 (argo bromo anggrek) relasi gmr-sbi
   b. manager operasi daop 1 jak
      tanggal 1 desember 2026
      jalankan ka r80f (gajayana fakultatif) relasi gmr-ml
3. demikian.` });
  const a = approveDocument(s, r.document.id);
  assert.ok(a.notice);
  assert.equal(a.notice.doc, "JOP/31");
  assert.deepEqual(a.notice.items.map((i) => [i.ka, i.period, i.text]), [
    ["R138", "30 Nov 2026", "SF menjadi 9k1ss-1m1-1p"],
    ["R80F", "1 Des 2026", "dijalankan"],
  ]);
  assert.equal(a.notice.firstDate, "2026-11-30");
  assert.equal(approveDocument(s, r.document.id).notice, null, "terapkan ulang tidak membuat notifikasi ganda");
  assert.equal(listNotices(s).length, 1);
  const p = noticeToPush(a.notice);
  assert.equal(p.url, "/?date=2026-11-30");
  assert.match(p.body, /KA R138 Parahyangan, 30 Nov 2026: SF menjadi/);
});

test("dokumen tanpa KA DAO tidak memicu notifikasi", () => {
  const s = emptyState();
  const r = addParsedDocument(s, { text: `jop/2 29/11-'26 1000
2. a. manager operasi daop 1 jak
      tanggal 30 november 2026
      tambahkan 1k1ss pada ka 7 (argo bromo anggrek) relasi gmr-sbi
3. demikian.` });
  assert.equal(approveDocument(s, r.document.id).notice, null);
});

test("validasi langganan push", () => {
  assert.equal(validSubscription({ endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: "a", auth: "b" } }), true);
  assert.equal(validSubscription({ endpoint: "http://evil", keys: { p256dh: "a", auth: "b" } }), false);
  assert.equal(validSubscription(null) || false, false);
});

test("login admin: username/password benar → token; salah → ditolak; token dipakai requireAdmin", () => {
  process.env.ADMIN_USERNAME = "admin";
  process.env.ADMIN_PASSWORD = "uji-password";
  delete process.env.SESSION_SECRET;
  assert.equal(login("admin", "salah").status, 401);
  assert.equal(login("bukan", "uji-password").status, 401);
  const ok = login("Admin", "uji-password");
  assert.ok(ok.token);
  const req = (h) => new Request("http://x", { headers: h });
  assert.equal(requireAdmin(req({ authorization: `Bearer ${ok.token}` })), null);
  assert.equal(requireAdmin(req({ authorization: "Bearer palsu.palsu" })).status, 401);
  assert.equal(requireAdmin(req({})).status, 401);
  const [payload] = ok.token.split(".");
  assert.equal(requireAdmin(req({ authorization: `Bearer ${payload}.xxxx` })).status, 401, "tanda tangan dipalsukan ditolak");
});
