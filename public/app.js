const $ = (q) => document.querySelector(q);
const $$ = (q) => [...document.querySelectorAll(q)];
function loadSession() {
  try {
    const s = JSON.parse(localStorage.getItem("tk26_session") || "null");
    return s && new Date(s.expiresAt) > new Date() ? s : null;
  } catch { return null; }
}
const state = { session: loadSession(), lastReview: null, dayFilter: "ALL", dayData: null, notices: [] };

const api = async (path, options = {}) => {
  const headers = new Headers(options.headers || {});
  if (state.session?.token) headers.set("authorization", `Bearer ${state.session.token}`);
  const res = await fetch(path, { ...options, headers, cache: "no-store" });
  let body;
  try { body = await res.json(); } catch { body = { error: `HTTP ${res.status}` }; }
  if (res.status === 401 && state.session && !path.includes("/api/login")) { setSession(null); openLogin(); }
  if (!res.ok) throw new Error(body.detail || body.error || `HTTP ${res.status}`);
  return body;
};

const esc = (v = "") => String(v ?? "").replace(/[&<>'"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[c]));
const fmt = (value, opts) => value ? new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", ...opts }).format(new Date(`${String(value).slice(0, 10)}T00:00:00+07:00`)) : "—";
const fmtDate = (v) => fmt(v, { day: "numeric", month: "short", year: "numeric" });
function today() {
  const parts = new Intl.DateTimeFormat("en", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const m = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${m.year}-${m.month}-${m.day}`;
}
const msg = (kind, text) => `<div class="msg ${kind}">${esc(text)}</div>`;

/* ---------- Stamformasi (teks) ---------- */
function sfHTML(formation, { compareTo = null, before = false } = {}) {
  if (!formation) return '<span class="muted">—</span>';
  return `<span class="sf${before ? " before" : ""}${compareTo && compareTo !== formation ? " changed" : ""}">${esc(formation)}</span>`;
}
function sfChange(from, to) {
  if (!from || from === to) return sfHTML(to);
  return `<div class="sf-change"><span class="muted">Semula</span>${sfHTML(from, { before: true })}<span class="muted">Menjadi</span>${sfHTML(to, { compareTo: from })}</div>`;
}

/* ---------- Status ---------- */
function signal(t) {
  if (t.status === "BATAL") return '<span class="signal batal">Batal</span>';
  if (t.status === "TIDAK_JALAN") return '<span class="signal off">Tidak jalan</span>';
  if (t.fakultatif && t.status === "JALAN") return '<span class="signal ubah">Dijalankan</span>';
  if (t.modified) return '<span class="signal ubah">Jalan, SF berubah</span>';
  return '<span class="signal">Jalan</span>';
}
const allSources = (t) => [...(t.omrSources || []), ...(t.jopSources || []), ...(t.wamSources || []), ...(t.poSources || [])];

/* ---------- Navigasi ---------- */
function setView(name) {
  $$(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${name}`));
  $$(".tabs button").forEach((b) => b.classList.toggle("active", b.dataset.view === name));
  if (name === "trains") loadTrains();
  if (name === "documents") { loadDocuments(); if (state.session && !$("#manualRows").children.length) addManualRow().catch(() => {}); }
  if (name === "calendar") loadCalendar();
  window.scrollTo({ top: 0 });
}
$$(".tabs button").forEach((b) => b.addEventListener("click", () => setView(b.dataset.view)));

async function health() {
  const el = $("#apiStatus");
  try {
    const d = await api("/api/health");
    el.textContent = `Tersambung, ${d.trains} KA master`;
    el.className = "conn ok";
  } catch {
    el.textContent = "Server belum bisa dihubungi";
    el.className = "conn err";
  }
}

/* ---------- Hari ini ---------- */
async function loadDay() {
  const date = $("#dayDate").value;
  $("#shareDay").dataset.shareDate = date;
  $("#viewPdf").href = `/api/report?date=${encodeURIComponent(date)}`;
  $("#dayWeekday").textContent = fmt(date, { weekday: "long" });
  $("#dayDateText").textContent = fmt(date, { day: "numeric", month: "long", year: "numeric" });
  $("#daySummary").textContent = "Memuat program operasi…";
  $("#dayTable").innerHTML = '<div class="loading">Memuat rangkaian…</div>';
  $("#changeList").innerHTML = "";
  try {
    const d = await api(`/api/day?date=${encodeURIComponent(date)}`);
    state.dayData = d;
    const ts = d.trains;
    const jalan = ts.filter((t) => t.status === "JALAN").length;
    const batal = ts.filter((t) => t.status === "BATAL").length;
    const off = ts.filter((t) => t.status === "TIDAK_JALAN").length;
    const changed = ts.filter(isNotable);
    const parts = [`<b>${jalan}</b> dari ${ts.length} KA jalan`];
    if (changed.length) parts.push(`<b>${changed.length}</b> ada perubahan`);
    if (batal) parts.push(`<b>${batal}</b> batal`);
    if (off) parts.push(`${off} KA fakultatif tidak dijalankan`);
    $("#daySummary").innerHTML = parts.join(", ") + ".";
    renderChanges(changed);
    renderDayTable();
  } catch (e) {
    $("#daySummary").textContent = "Program operasi tidak dapat dimuat.";
    $("#dayTable").innerHTML = msg("err", e.message);
  }
}
const isNotable = (t) => t.temporaryModified || t.persistentStartedToday || t.isAdditional || t.status === "BATAL" || (t.fakultatif && t.status === "JALAN");

function renderChanges(list) {
  const box = $("#changeList");
  if (!list.length) {
    box.innerHTML = '<p class="calm">Tidak ada JOP, OMR, WAM, atau PO yang berlaku pada tanggal ini. Semua KA reguler memakai stamformasi berlaku.</p>';
    return;
  }
  box.innerHTML = list.map((t) => {
    const before = t.persistentFormation && t.persistentFormation !== t.plannedFormation && t.status !== "TIDAK_JALAN";
    const why = [allSources(t).join(", "), t.keterangan].filter(Boolean).join(". ");
    return `<article class="change">
      <div class="change-top"><span class="ka">${esc(t.kaNo)}</span><span class="leg-name">${esc(t.name)}</span><span class="muted">${esc(t.route || "")}${t.isAdditional ? " (KA tambahan)" : ""}</span>${signal(t)}</div>
      <p class="change-why">${esc(why || "Perubahan stamformasi")}</p>
      ${before ? sfChange(t.persistentFormation, t.plannedFormation) : sfHTML(t.plannedFormation)}
    </article>`;
  }).join("");
}

function legHTML(t) {
  const real = t.realization;
  const facts = [
    ["SF GAPEKA", esc(t.originalFormation)],
    ["SF berlaku", `${esc(t.persistentFormation || t.originalFormation)}${real?.persistent && real.validFrom ? ` <span class="muted">sejak ${fmtDate(real.validFrom)}${real.source && !/^BASELINE/.test(real.source) ? `, ${esc(real.source)}` : ""}</span>` : ""}`],
    ["Dokumen", allSources(t).length ? allSources(t).map((s) => `<span class="src">${esc(s)}</span>`).join("") : '<span class="muted">Tidak ada</span>'],
    ["Realisasi", real && !real.persistent ? `${esc(real.status)}, ${esc(real.formation || "—")} <span class="muted">${esc(real.source || "")}</span>` : '<span class="muted">Belum dicatat</span>'],
    ["Keterangan", esc(t.keterangan || "—")],
  ];
  return `<div class="leg${t.status === "TIDAK_JALAN" || t.status === "BATAL" ? " off" : ""}">
${t.isAdditional ? '    <div class="leg-dir">KA tambahan</div>\n' : ""}    <div class="leg-id"><span class="ka">${esc(t.kaNo)}</span>${t.fakultatif ? '<span class="tag">Fakultatif</span>' : ""}${signal(t)}</div>
    <div class="leg-name">${esc(t.name)}</div>
    <div class="leg-route">${esc(t.route || "")}</div>
    <div class="leg-sf">${sfHTML(t.plannedFormation, { compareTo: t.temporaryModified ? t.persistentFormation : null })}</div>
    <details><summary>Detail</summary><dl class="facts">${facts.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl></details>
  </div>`;
}

function renderDayTable() {
  const d = state.dayData;
  if (!d) return;
  const f = state.dayFilter;
  const rows = d.trains.filter((t) => f === "ALL" || (f === "FAKULTATIF" ? t.fakultatif : f === "CHANGED" ? isNotable(t) || t.modified : true));
  $("#dayTable").innerHTML = rows.length
    ? rows.map((t) => `<article class="pair single">${legHTML(t)}</article>`).join("")
    : '<div class="empty">Tidak ada KA untuk pilihan ini.</div>';
}
$$("#dayFilter button").forEach((b) => b.addEventListener("click", () => {
  state.dayFilter = b.dataset.f;
  $$("#dayFilter button").forEach((x) => x.classList.toggle("active", x === b));
  renderDayTable();
}));

/* ---------- 31 hari ---------- */
async function loadCalendar() {
  const from = $("#calendarStart").value;
  const grid = $("#calendarGrid");
  const table = $("#calendarChangesTable");
  grid.innerHTML = '<div class="loading">Memuat 31 hari…</div>';
  table.innerHTML = "";
  try {
    const d = await api(`/api/calendar?from=${encodeURIComponent(from)}&days=31&_=${Date.now()}`);
    const now = today();
    grid.innerHTML = d.calendar.map((x) => {
      const rules = x.temporaryModified + x.additional;
      const marks = [
        rules ? `<span class="m-change">${rules} perubahan</span>` : "",
        x.fakultatifJalan ? `<span class="m-fak">${x.fakultatifJalan} fakultatif jalan</span>` : "",
        x.batal ? `<span class="m-stop">${x.batal} batal</span>` : "",
      ].join("");
      return `<button type="button" class="cal-day${marks ? " has-change" : ""}${x.date === now ? " today" : ""}" data-date="${x.date}" aria-label="${fmt(x.date, { weekday: "long", day: "numeric", month: "long" })}">
        <span class="d">${fmt(x.date, { day: "numeric" })}</span><span class="w">${fmt(x.date, { weekday: "long" })}${fmt(x.date, { day: "numeric" }) === "1" ? `, ${fmt(x.date, { month: "long" })}` : ""}</span>
        <span class="marks">${marks}</span></button>`;
    }).join("");
    $$(".cal-day").forEach((el) => el.addEventListener("click", () => { $("#dayDate").value = el.dataset.date; setView("dashboard"); loadDay(); }));
    const rows = d.calendar.flatMap((day) => (day.changes || []).map((c) => ({ date: day.date, ...c })));
    table.innerHTML = rows.length ? `<div class="table-wrap"><table><thead><tr><th>Tanggal</th><th>KA</th><th>Nama dan relasi</th><th>Status</th><th>Stamformasi</th><th>Dokumen</th></tr></thead><tbody>${rows.map((r) => `<tr>
      <td>${fmtDate(r.date)}</td>
      <td><span class="ka">${esc(r.ka)}</span>${r.isAdditional ? '<div class="muted">KA tambahan</div>' : ""}</td>
      <td>${esc(r.name || "—")}<div class="muted">${esc(r.route || "")}</div></td>
      <td>${signal({ ...r, modified: r.temporary })}</td>
      <td>${r.status === "TIDAK_JALAN" ? "—" : sfChange(r.persistentFormation, r.formation)}</td>
      <td>${(r.sources || []).map((s) => `<span class="src">${esc(s)}</span>`).join("") || (r.isAdditional ? "KA tambahan" : "—")}</td>
    </tr>`).join("")}</tbody></table></div>` : '<div class="empty">Tidak ada perubahan dalam 31 hari ini. Semua KA memakai stamformasi berlaku.</div>';
  } catch (e) {
    grid.innerHTML = msg("err", e.message);
  }
}

/* ---------- Master ---------- */
async function loadTrains() {
  const target = $("#trainTable");
  target.innerHTML = '<div class="loading">Memuat master…</div>';
  try {
    const d = await api("/api/trains");
    const n = d.trains.length;
    $("#trainCount").textContent = `${n} KA berangkat`;
    target.innerHTML = `<div class="table-wrap"><table><thead><tr><th>KA</th><th>Nama dan relasi</th><th>Jenis</th><th>Stamformasi berlaku</th><th>Sumber</th></tr></thead><tbody>${d.trains.map((t) => {
      const sf = t.current_realized_formation || t.original_formation;
      const src = t.current_realization_source && !/^BASELINE/.test(t.current_realization_source) ? t.current_realization_source : "GAPEKA 2026";
      return `<tr>
        <td><span class="ka">${esc(t.ka_no)}</span></td>
        <td>${esc(t.name)}<div class="muted">${esc(t.route || "")}</div></td>
        <td>${t.service_type === "FAKULTATIF" ? "Fakultatif" : "Reguler"}</td>
        <td>${sfHTML(sf, { compareTo: t.original_formation })}${sf !== t.original_formation ? `<div class="muted">GAPEKA: ${esc(t.original_formation)}</div>` : ""}</td>
        <td>${esc(src)}<div class="muted">${t.current_realization_from ? `sejak ${fmtDate(t.current_realization_from)}` : ""}</div></td>
      </tr>`;
    }).join("")}</tbody></table></div>`;
  } catch (e) { target.innerHTML = msg("err", e.message); }
}

/* ---------- Dokumen ---------- */
const scopeText = {
  ACTIVE_DAO_RULE: "Diterapkan ke KA stabling DAO",
  ADDITIONAL_DAO_RULE: "KA tambahan stabling DAO",
  REVIEW_ADDITIONAL_DAO: "KA tambahan, perlu konfirmasi",
  IGNORED_NON_DAO: "Diabaikan, bukan KA stabling DAO",
  IGNORED_ARRIVAL: "Diabaikan, bukan KA berangkat",
  EXTERNAL_DEPENDENCY: "Diabaikan, instruksi DAOP lain",
};
const statusDoc = { REVIEW: "Menunggu diterapkan", APPROVED: "Sudah diterapkan" };

async function loadDocuments() {
  const target = $("#documentsTable");
  target.innerHTML = '<div class="loading">Memuat riwayat…</div>';
  try {
    const d = await api("/api/documents");
    target.innerHTML = d.documents.length ? `<div class="table-wrap"><table><thead><tr><th>Dokumen</th><th>Tanggal terbit</th><th>Status</th><th>Diterapkan</th><th>Diabaikan</th></tr></thead><tbody>${d.documents.map((x) => `<tr>
      <td><b>${esc(x.doc_type)}/${esc(x.doc_number || "?")}</b><div class="muted">${esc(x.filename || "Teks ditempel")}</div>${state.session ? `<button type="button" class="link-btn" data-open-doc="${x.id}">Buka / koreksi</button>` : ""}</td>
      <td>${x.issued_at ? new Date(x.issued_at).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" }) : "—"}</td>
      <td>${esc(statusDoc[x.status] || x.status)}</td>
      <td>${x.dao_rule_count + x.additional_rule_count} KA${x.additional_review_count ? `, ${x.additional_review_count} perlu konfirmasi` : ""}</td>
      <td>${x.ignored_non_dao_count + x.external_rule_count}</td>
    </tr>`).join("")}</tbody></table></div>` : '<div class="empty">Belum ada dokumen. Masukkan JOP, OMR, WAM, atau PO pertama di atas.</div>';
    $$("[data-open-doc]").forEach((b) => b.addEventListener("click", () => openDocument(Number(b.dataset.openDoc)).catch((e) => alert(e.message))));
  } catch (e) { target.innerHTML = msg("err", e.message); }
}

const modeText = { SINGLE_DATE: "Satu tanggal", DATE_RANGE: "Rentang tanggal", OPEN_ENDED: "Mulai tanggal, seterusnya", EXPLICIT_DATES: "Beberapa tanggal", UNKNOWN: "Tanggal tidak terbaca" };
const isoOf = (v) => (v ? String(v).slice(0, 10) : "");

function renderReview(payload) {
  state.lastReview = payload;
  $("#reviewEmpty").style.display = "none";
  const doc = payload.document;
  const rules = payload.rules || [];
  const applied = doc.status === "APPROVED";
  const used = (r) => ["ACTIVE_DAO_RULE", "ADDITIONAL_DAO_RULE", "REVIEW_ADDITIONAL_DAO"].includes(r.scope);
  const nUse = rules.filter((r) => ["ACTIVE_DAO_RULE", "ADDITIONAL_DAO_RULE"].includes(r.scope)).length;
  const nSkip = rules.filter((r) => ["IGNORED_NON_DAO", "IGNORED_ARRIVAL", "EXTERNAL_DEPENDENCY"].includes(r.scope)).length;
  const period = (r) => `${fmtDate(r.effective_start)}${r.validity_mode === "OPEN_ENDED" ? " dan seterusnya" : r.effective_end && isoOf(r.effective_end) !== isoOf(r.effective_start) ? ` sampai ${fmtDate(r.effective_end)}` : ""}`;
  const dateEditor = (r) => `<form class="date-edit" data-rule="${r.id}">
      <label class="field">Berlaku<select name="mode">${["SINGLE_DATE", "DATE_RANGE", "OPEN_ENDED"].map((m) => `<option value="${m}"${(r.validity_mode === m || (m === "SINGLE_DATE" && !["DATE_RANGE", "OPEN_ENDED"].includes(r.validity_mode))) ? " selected" : ""}>${modeText[m]}</option>`).join("")}</select></label>
      <label class="field">Mulai<input type="date" name="start" value="${esc(isoOf(r.effective_start))}" required /></label>
      <label class="field end-field">Sampai<input type="date" name="end" value="${esc(isoOf(r.effective_end))}" /></label>
      <button type="submit" class="btn-ghost dark">Simpan tanggal</button>
    </form>`;
  $("#reviewContent").innerHTML = `${payload.storageWarning ? msg("err", payload.storageWarning) : ""}
    <div class="doc-meta"><b>${esc(doc.doc_type)}/${esc(doc.doc_number || "?")}</b>
      <span>Terbit: ${doc.issued_at ? new Date(doc.issued_at).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" }) : "tidak terbaca"}</span>
      <span>${nUse} instruksi untuk KA stabling DAO, ${nSkip} diabaikan</span>
      <span>${applied ? "Status: sudah diterapkan" : "Status: belum diterapkan"}</span></div>
    <p class="hint">Tanggal terbit adalah tanggal dokumen dikeluarkan. Yang menentukan kapan perubahan berlaku adalah <b>tanggal berlaku</b> di setiap instruksi. Periksa dan koreksi sebelum menekan Terapkan.</p>
    ${[...rules.filter(used), ...rules.filter((r) => !used(r))].map((r, i, arr) => `${!used(r) && (i === 0 || used(arr[i - 1])) ? `<details class="skipped"><summary>${arr.filter((x) => !used(x)).length} KA lain diabaikan (bukan KA stabling DAO, KA datang, atau DAOP lain)</summary>` : ""}<div class="rule${used(r) ? "" : " skip"}">
        <div class="rule-head"><span><span class="ka">${esc(r.ka_no || "KA ?")}</span> <span style="text-transform:capitalize">${esc(r.train_name || "")}</span></span><span class="${used(r) ? "signal ubah" : "signal off"}">${esc(scopeText[r.scope] || r.scope)}</span></div>
        <div class="berlaku${r.validity_mode === "UNKNOWN" || !r.effective_start ? " warn" : ""}">Berlaku: <b>${r.effective_start ? period(r) : "tanggal tidak terbaca"}</b>${r.dates_corrected ? ' <span class="muted">(dikoreksi admin)</span>' : ""}<span class="muted">, butir ${esc(r.clause || "—")}, DAOP ${esc(r.daop_owner || "?")}${r.status_action ? `, KA ${r.status_action === "BATAL" ? "dibatalkan" : "dijalankan"}` : ""}</span></div>
        ${used(r) && !applied ? dateEditor(r) : ""}
        ${used(r) && r.sf_after ? `<div style="margin-top:10px">${sfChange(r.sf_before, r.sf_after)}</div>` : ""}
        ${used(r) && Array.isArray(r.operations_json) && r.operations_json.length ? `<ul>${r.operations_json.map((op) => `<li>${op.action === "ADD" ? "Tambah" : op.action === "REMOVE" ? "Lepas" : "Batal"} ${esc(op.raw)}</li>`).join("")}</ul>` : ""}
        ${r.scope === "REVIEW_ADDITIONAL_DAO" && !applied ? `<label class="confirm"><input type="checkbox" class="promote-additional" value="${r.id}" /> KA tambahan ini memang stabling DAO</label>` : ""}
      </div>${!used(r) && i === arr.length - 1 ? "</details>" : ""}`).join("")}
    <div class="approve">${applied
      ? `<span class="muted">Salah tanggal atau salah baca? Batalkan penerapan, koreksi, lalu terapkan ulang.</span><button id="revokeDoc" class="btn-ghost dark" type="button">Batalkan penerapan</button>`
      : `<span class="muted">Hanya instruksi untuk KA stabling DAO yang diterapkan.</span><button id="approveDoc" class="btn" type="button">Terapkan</button>`}</div>`;
  $("#approveDoc")?.addEventListener("click", approveLastDocument);
  $("#revokeDoc")?.addEventListener("click", revokeLastDocument);
  $$(".date-edit").forEach((f) => {
    const sync = () => { f.querySelector(".end-field").hidden = f.mode.value !== "DATE_RANGE"; };
    sync();
    f.mode.addEventListener("change", sync);
    f.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      try {
        await api("/api/rules/update", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ruleId: Number(f.dataset.rule), mode: f.mode.value, start: f.start.value, end: f.end.value }) });
        await openDocument(doc.id, "Tanggal berlaku disimpan. Periksa lagi, lalu tekan Terapkan.");
      } catch (e) { f.insertAdjacentHTML("afterend", msg("err", e.message)); }
    });
  });
}

async function openDocument(id, note) {
  const d = await api(`/api/document?id=${id}`);
  renderReview(d);
  if (note) $("#reviewContent").insertAdjacentHTML("afterbegin", msg("ok", note));
  $("#reviewPanel").scrollIntoView({ behavior: "smooth", block: "start" });
}

async function revokeLastDocument() {
  const doc = state.lastReview?.document;
  if (!doc || !confirm(`Batalkan penerapan ${doc.doc_type}/${doc.doc_number || "?"}? Stamformasi kembali seperti sebelum dokumen ini diterapkan.`)) return;
  try {
    await api("/api/documents/revoke", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ documentId: doc.id }) });
    await openDocument(doc.id, "Penerapan dibatalkan. Koreksi tanggal berlaku bila perlu, lalu tekan Terapkan lagi.");
    await Promise.all([loadDocuments(), loadDay(), loadNotices()]);
  } catch (e) { $("#reviewContent").insertAdjacentHTML("afterbegin", msg("err", e.message)); }
}

$("#docForm").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  if (!state.session) return openLogin();
  const form = new FormData();
  const file = $("#docFile").files[0];
  if (file) form.append("file", file);
  form.append("text", $("#docText").value);
  $("#reviewEmpty").style.display = "none";
  $("#reviewContent").innerHTML = '<div class="loading">Membaca dokumen dan menyaring KA stabling DAO…</div>';
  try {
    renderReview(await api("/api/documents/parse", { method: "POST", body: form }));
    loadDocuments();
  } catch (e) { $("#reviewContent").innerHTML = msg("err", e.message); }
});

async function approveLastDocument() {
  if (!state.lastReview) return;
  const btn = $("#approveDoc");
  if (btn.disabled) return;
  btn.disabled = true; btn.textContent = "Menerapkan…";
  try {
    const promoteAdditionalRuleIds = $$(".promote-additional:checked").map((x) => Number(x.value));
    const d = await api("/api/documents/approve", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ documentId: state.lastReview.document.id, promoteAdditionalRuleIds }) });
    const n = (d.approvedRules || []).length;
    const pushText = d.push?.configured === false ? "" : d.push?.sent != null ? ` Notifikasi terkirim ke ${d.push.sent} HP.` : "";
    $("#reviewContent").insertAdjacentHTML("afterbegin", msg("ok", n ? `${n} instruksi diterapkan.${(d.persistentUpdates || []).length ? ` ${(d.persistentUpdates || []).length} menjadi stamformasi berlaku seterusnya.` : ""}${pushText}` : "Tidak ada instruksi baru untuk diterapkan."));
    if (d.notice) $("#reviewContent").insertAdjacentHTML("afterbegin", `<div class="share-row"><span>Sebarkan ke grup:</span>${waButton(d.notice)}</div>`);
    await Promise.all([loadDocuments(), loadDay(), loadNotices()]);
    btn.textContent = "Diterapkan";
  } catch (e) {
    $("#reviewContent").insertAdjacentHTML("afterbegin", msg("err", e.message));
    btn.disabled = false; btn.textContent = "Terapkan";
  }
}

/* ---------- Input manual ---------- */
let masterCache = null;
async function masterTrains() {
  if (!masterCache) masterCache = (await api("/api/trains")).trains;
  return masterCache;
}
function rowHTML(trains, n) {
  const opts = trains.map((t) => `<option value="${esc(t.ka_no)}">${esc(t.ka_no)} ${esc(t.name)} (${esc(t.route || "")})</option>`).join("");
  const today0 = $("#dayDate").value || today();
  return `<fieldset class="mrow" data-n="${n}">
    <legend>KA ${n}</legend>
    <label class="field ka-field">KA<select name="ka" required><option value="">Pilih KA…</option>${opts}</select></label>
    <label class="field">Dari tanggal<input type="date" name="start" value="${today0}" required /></label>
    <label class="field end-f">Sampai tanggal<input type="date" name="end" value="${today0}" /></label>
    <label class="check"><input type="checkbox" name="open" /> Seterusnya</label>
    <label class="field">Status<select name="status"><option value="">Tidak berubah</option><option value="JALAN">Jalan</option><option value="BATAL">Batal</option></select></label>
    <label class="field sf-f">Stamformasi baru <small class="sf-now">kosongkan jika tidak berubah</small><input name="sf" placeholder="contoh 4K1NG-4K3SS-1M1-1P" autocapitalize="characters" spellcheck="false" /></label>
    <button type="button" class="link-btn remove-row">Hapus baris</button>
  </fieldset>`;
}
async function addManualRow() {
  const trains = await masterTrains();
  const box = $("#manualRows");
  const n = box.children.length + 1;
  box.insertAdjacentHTML("beforeend", rowHTML(trains, n));
  const row = box.lastElementChild;
  const sync = () => {
    const t = trains.find((x) => x.ka_no === row.elements.ka.value);
    row.querySelector(".sf-now").textContent = t ? `sekarang ${t.current_realized_formation || t.original_formation}` : "kosongkan jika tidak berubah";
    row.querySelector(".end-f").hidden = row.elements.open.checked;
    if (row.elements.end.value < row.elements.start.value) row.elements.end.value = row.elements.start.value;
  };
  ["change", "input"].forEach((ev) => row.addEventListener(ev, sync));
  row.querySelector(".remove-row").addEventListener("click", () => { row.remove(); $$("#manualRows .mrow legend").forEach((l, i) => { l.textContent = `KA ${i + 1}`; }); });
  sync();
}
$("#addRow").addEventListener("click", addManualRow);
$("#manualForm").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  if (!state.session) return openLogin();
  const entries = [];
  for (const row of $$("#manualRows .mrow")) {
    const base = { start: row.elements.start.value, end: row.elements.open.checked ? null : row.elements.end.value, openEnded: row.elements.open.checked, status: row.elements.status.value, sfAfter: row.elements.sf.value };
    entries.push({ kaNo: row.elements.ka.value, ...base });
  }
  const btn = $("#manualSubmit");
  btn.disabled = true; btn.textContent = "Menyimpan…";
  try {
    const d = await api("/api/documents/manual", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ docType: $("#mDocType").value, docNumber: $("#mDocNumber").value, issuedDate: $("#mIssued").value, entries }) });
    const pushText = d.push?.sent != null ? ` Notifikasi terkirim ke ${d.push.sent} HP.` : "";
    $("#manualMsg").innerHTML = msg("ok", `${d.document.doc_type}/${d.document.doc_number} diterapkan untuk ${d.approvedRules.length} KA.${pushText}`) + (d.notice ? `<div class="share-row"><span>Sebarkan ke grup:</span>${waButton(d.notice)}</div>` : "");
    $("#manualRows").innerHTML = ""; $("#mDocNumber").value = ""; $("#mIssued").value = "";
    masterCache = null;
    await addManualRow();
    await Promise.all([loadDocuments(), loadDay(), loadNotices()]);
  } catch (e) {
    $("#manualMsg").innerHTML = msg("err", e.message);
  } finally { btn.disabled = false; btn.textContent = "Simpan & terapkan"; }
});

/* ---------- Realisasi ---------- */
$("#snapshotForm").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  if (!state.session) return openLogin();
  try {
    await api("/api/snapshot", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({
      date: $("#snapDate").value, kaNo: $("#snapKa").value, status: $("#snapStatus").value,
      realizedFormation: $("#snapFormation").value, source: $("#snapSource").value, notes: $("#snapNotes").value,
    }) });
    $("#snapMessage").innerHTML = msg("ok", "Realisasi tersimpan.");
    if ($("#snapDate").value === $("#dayDate").value) loadDay();
  } catch (e) { $("#snapMessage").innerHTML = msg("err", e.message); }
});

/* ---------- Admin ---------- */
const dlg = $("#adminDialog");
function setSession(session) {
  state.session = session;
  if (session) localStorage.setItem("tk26_session", JSON.stringify(session)); else localStorage.removeItem("tk26_session");
  document.body.classList.toggle("is-admin", Boolean(session));
  $("#adminButton").textContent = session ? "Keluar admin" : "Masuk admin";
  if ($("#view-documents").classList.contains("active")) { loadDocuments(); if (session && !$("#manualRows").children.length) addManualRow().catch(() => {}); }
}
function openLogin() {
  $("#loginMsg").innerHTML = "";
  $("#adminPass").value = "";
  if (!dlg.open) dlg.showModal();
  $("#adminUser").focus();
}
$("#adminButton").addEventListener("click", () => {
  if (state.session) { setSession(null); return; }
  openLogin();
});
$$("[data-login]").forEach((b) => b.addEventListener("click", openLogin));
$("#loginCancel").addEventListener("click", () => dlg.close());
$("#adminForm").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const btn = $("#loginSubmit");
  btn.disabled = true; btn.textContent = "Memeriksa…";
  try {
    const d = await api("/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: $("#adminUser").value, password: $("#adminPass").value }) });
    setSession({ token: d.token, expiresAt: d.expiresAt, username: d.username });
    dlg.close();
  } catch (e) {
    $("#loginMsg").innerHTML = msg("err", e.message);
  } finally { btn.disabled = false; btn.textContent = "Masuk"; }
});

/* ---------- Pemberitahuan ---------- */
const seenKey = "tk26_seen_notice";
const lastSeen = () => Number(localStorage.getItem(seenKey) || 0);
/* ---------- Laporan PDF ke WhatsApp ---------- */
// Tombol bagikan: di HP mengirim file PDF lewat menu bagikan (pilih WhatsApp);
// di laptop mengunduh PDF lalu membuka WhatsApp dengan pesan singkat + link PDF.
function waButton(n) {
  if (!n.firstDate) return "";
  return `<button type="button" class="btn wa" data-share-date="${esc(n.firstDate)}" data-share-label="${esc(`${n.doc}: perubahan ${n.items.length} KA`)}">Bagikan PDF ke WhatsApp</button>`;
}
const pendingShare = new Map();
async function sharePdf(btn) {
  const date = btn.dataset.shareDate;
  const label = btn.dataset.shareLabel || "";
  const pdfUrl = `/api/report?date=${encodeURIComponent(date)}`;
  const text = `Taman Kereta Jakarta Kota, Depo DAO\nRealisasi stamformasi ${fmt(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}${label ? `\n${label}` : ""}`;
  const original = btn.textContent;
  try {
    let file = pendingShare.get(btn);
    if (!file) {
      btn.disabled = true; btn.textContent = "Menyiapkan PDF…";
      const res = await fetch(pdfUrl, { cache: "no-store" });
      if (!res.ok) throw new Error("PDF gagal dibuat. Coba lagi.");
      file = new File([await res.blob()], `TamanKereta-DAO-${date}.pdf`, { type: "application/pdf" });
    }
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: file.name, text });
        pendingShare.delete(btn);
        btn.textContent = original;
      } catch (e) {
        if (e.name === "NotAllowedError") { pendingShare.set(btn, file); btn.textContent = "PDF siap, ketuk untuk kirim"; }
        else btn.textContent = original;
      }
    } else {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(file); a.download = file.name; document.body.append(a); a.click(); a.remove();
      window.open(`https://wa.me/?text=${encodeURIComponent(`${text}\nPDF: ${location.origin}${pdfUrl}`)}`, "_blank", "noopener");
      btn.textContent = original;
    }
  } catch (e) {
    alert(e.message);
    btn.textContent = original;
  } finally { btn.disabled = false; }
}
document.addEventListener("click", (ev) => {
  const btn = ev.target.closest("[data-share-date]");
  if (btn) { ev.preventDefault(); sharePdf(btn); }
});

const timeAgo = (iso) => {
  const m = Math.round((Date.now() - new Date(iso)) / 60000);
  if (m < 1) return "baru saja";
  if (m < 60) return `${m} menit lalu`;
  if (m < 1440) return `${Math.round(m / 60)} jam lalu`;
  return new Date(iso).toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", year: "numeric" });
};
function renderNotices() {
  const list = state.notices;
  const unread = list.filter((n) => n.id > lastSeen()).length;
  const badge = $("#bellBadge");
  badge.hidden = !unread;
  badge.textContent = unread > 9 ? "9+" : String(unread);
  $("#bellButton").setAttribute("aria-label", unread ? `Pemberitahuan, ${unread} baru` : "Pemberitahuan");
  const banner = $("#newsBanner");
  const newest = list[0];
  if (newest && newest.id > lastSeen()) {
    banner.innerHTML = `<span><b>Perubahan baru.</b> ${esc(newest.title)}</span><button type="button" class="btn-ghost dark" id="newsOpen">Lihat</button><button type="button" class="info-close" id="newsClose" aria-label="Tutup">×</button>`;
    banner.hidden = false;
    $("#newsOpen").addEventListener("click", openNotices);
    $("#newsClose").addEventListener("click", markSeen);
  } else banner.hidden = true;
  $("#noticeList").innerHTML = list.length ? list.map((n) => `<article class="notice${n.id > lastSeen() ? " unread" : ""}">
      <div class="notice-top"><b>${esc(n.doc)}</b><span class="muted">${timeAgo(n.created_at)}</span></div>
      <ul>${n.items.map((i) => `<li><b>KA ${esc(i.ka)}</b> ${esc(i.name)}, ${esc(i.period)}: ${esc(i.text)}</li>`).join("")}</ul>
      <div class="notice-actions">${n.firstDate ? `<button type="button" class="btn-ghost dark" data-goto="${esc(n.firstDate)}">Buka tanggal</button>` : ""}${waButton(n)}</div>
    </article>`).join("") : '<div class="empty">Belum ada pemberitahuan. Pemberitahuan muncul setiap kali admin menerapkan JOP, OMR, WAM, atau PO.</div>';
  $$("#noticeList [data-goto]").forEach((b) => b.addEventListener("click", () => { $("#dayDate").value = b.dataset.goto; $("#noticeDialog").close(); setView("dashboard"); loadDay(); }));
}
function markSeen() {
  if (state.notices[0]) localStorage.setItem(seenKey, String(state.notices[0].id));
  renderNotices();
}
async function loadNotices() {
  try {
    const before = state.notices[0]?.id || 0;
    state.notices = (await api("/api/updates")).notices || [];
    renderNotices();
    if (before && state.notices[0]?.id > before && document.visibilityState === "visible") loadDay();
  } catch { /* pemberitahuan opsional */ }
}
function openNotices() {
  $("#noticeDialog").showModal();
  renderPushBox();
  markSeen();
}
$("#bellButton").addEventListener("click", openNotices);
$("#noticeClose").addEventListener("click", () => $("#noticeDialog").close());
setInterval(() => { if (document.visibilityState === "visible") loadNotices(); }, 120000);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") loadNotices(); });

/* ---------- Notifikasi HP (Web Push) ---------- */
const pushSupported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
const standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone;
let swReg = null;
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").then((r) => { swReg = r; }).catch(() => {});
const b64ToBytes = (b64) => { const p = "=".repeat((4 - (b64.length % 4)) % 4); const raw = atob((b64 + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(raw, (c) => c.charCodeAt(0)); };

async function renderPushBox() {
  const box = $("#pushBox");
  if (isIOS && !standalone) {
    box.innerHTML = '<p class="hint">Di iPhone, notifikasi baru bisa aktif setelah web ini dipasang: ketuk tombol Bagikan di Safari, pilih <b>Tambahkan ke Layar Utama</b>, lalu buka dari ikon itu.</p>';
    return;
  }
  if (!pushSupported) { box.innerHTML = '<p class="hint">Browser ini belum mendukung notifikasi HP. Pemberitahuan tetap muncul di lonceng saat web dibuka.</p>'; return; }
  const reg = swReg || await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (Notification.permission === "denied") { box.innerHTML = '<p class="hint">Notifikasi diblokir di browser ini. Izinkan lewat pengaturan situs browser untuk menyalakannya.</p>'; return; }
  box.innerHTML = sub
    ? '<div class="push-row"><span><b>Notifikasi HP aktif.</b> Kamu akan diberi tahu setiap ada perubahan stamformasi.</span><button type="button" class="btn-ghost dark" id="pushOff">Matikan</button></div>'
    : '<div class="push-row"><span>Dapatkan notifikasi di HP ini setiap admin menerapkan JOP, OMR, WAM, atau PO.</span><button type="button" class="btn" id="pushOn">Nyalakan notifikasi</button></div>';
  $("#pushOn")?.addEventListener("click", subscribePush);
  $("#pushOff")?.addEventListener("click", async () => {
    await api("/api/push/unsubscribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
    await sub.unsubscribe();
    renderPushBox();
  });
}
async function subscribePush() {
  const box = $("#pushBox");
  try {
    if (await Notification.requestPermission() !== "granted") return renderPushBox();
    const { publicKey } = await api("/api/push/key");
    const reg = swReg || await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey) });
    await api("/api/push/subscribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ subscription: sub.toJSON() }) });
    renderPushBox();
  } catch (e) {
    box.insertAdjacentHTML("beforeend", msg("err", `Notifikasi belum bisa dinyalakan: ${e.message}`));
  }
}

/* ---------- Tanggal ---------- */
function shiftDay(delta) {
  const d = new Date(`${$("#dayDate").value || today()}T12:00:00+07:00`);
  d.setDate(d.getDate() + delta);
  $("#dayDate").value = d.toISOString().slice(0, 10);
  loadDay();
}
$("#prevDay").addEventListener("click", () => shiftDay(-1));
$("#nextDay").addEventListener("click", () => shiftDay(1));
$("#todayDay").addEventListener("click", () => { $("#dayDate").value = today(); loadDay(); });
$("#dayDate").addEventListener("change", loadDay);
$("#calendarStart").addEventListener("change", loadCalendar);

const now = today();
const linkedDate = new URLSearchParams(location.search).get("date");
$("#dayDate").value = /^\d{4}-\d{2}-\d{2}$/.test(linkedDate || "") ? linkedDate : now;
$("#calendarStart").value = now; $("#snapDate").value = now;
setSession(state.session);
health(); loadDay(); loadNotices();
