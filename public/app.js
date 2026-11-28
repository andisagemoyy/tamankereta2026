const $ = (q) => document.querySelector(q);
const $$ = (q) => [...document.querySelectorAll(q)];
const state = { adminKey: sessionStorage.getItem("tkjk_admin_key") || "", lastReview: null, dayFilter: "ALL", dayData: null };

const api = async (path, options = {}) => {
  const headers = new Headers(options.headers || {});
  if (state.adminKey) headers.set("x-admin-key", state.adminKey);
  const res = await fetch(path, { ...options, headers, cache: "no-store" });
  let body;
  try { body = await res.json(); } catch { body = { error: `HTTP ${res.status}` }; }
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
  if (name === "documents") loadDocuments();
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
    updateDepot(ts);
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
      <div class="change-top"><span class="ka">${esc(t.kaNo)}</span><span class="leg-name">${esc(t.name)}</span><span class="muted">${esc(dirText(t))} ${esc(t.route || "")}</span>${signal(t)}</div>
      <p class="change-why">${esc(why || "Perubahan stamformasi")}</p>
      ${before ? sfChange(t.persistentFormation, t.plannedFormation) : sfHTML(t.plannedFormation)}
    </article>`;
  }).join("");
}
const dirText = (t) => t.direction === "DATANG" ? "Datang" : t.direction === "BERANGKAT" ? "Berangkat" : "KA tambahan";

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
    <div class="leg-dir">${esc(dirText(t))}</div>
    <div class="leg-id"><span class="ka">${esc(t.kaNo)}</span>${t.fakultatif ? '<span class="tag">Fakultatif</span>' : ""}${signal(t)}</div>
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
  const ts = d.trains;
  let html = "";
  if (f === "ALL") {
    const byKa = new Map(ts.map((t) => [t.kaNo, t]));
    const used = new Set();
    for (const t of ts) {
      if (used.has(t.kaNo)) continue;
      const partner = t.pairKa ? byKa.get(t.pairKa) : null;
      if (partner && !used.has(partner.kaNo)) {
        const [a, b] = t.direction === "DATANG" ? [t, partner] : [partner, t];
        used.add(a.kaNo); used.add(b.kaNo);
        html += `<article class="pair">${legHTML(a)}${legHTML(b)}</article>`;
      } else {
        used.add(t.kaNo);
        html += `<article class="pair single">${legHTML(t)}</article>`;
      }
    }
  } else {
    const rows = ts.filter((t) => f === "FAKULTATIF" ? t.fakultatif : t.direction === f);
    html = rows.map((t) => `<article class="pair single">${legHTML(t)}</article>`).join("");
  }
  $("#dayTable").innerHTML = html || '<div class="empty">Tidak ada KA untuk pilihan ini.</div>';
}
$$("#dayFilter button").forEach((b) => b.addEventListener("click", () => {
  state.dayFilter = b.dataset.f;
  $$("#dayFilter button").forEach((x) => x.classList.toggle("active", x === b));
  renderDayTable();
}));

/* ---------- Portal 3D ---------- */
let depot = null;
let depotLoading = null;
async function updateDepot(trains) {
  const section = $("#depotSection");
  try {
    if (!depot) {
      depotLoading ||= import("/depot3d.js").then((mod) => {
        if (!mod.webglAvailable()) throw new Error("WebGL tidak tersedia");
        return mod.createDepot($("#depot"), { onSelect: showDepotInfo });
      });
      depot = await depotLoading;
    }
    depot.update(trains);
    $("#depotInfo").hidden = true;
  } catch (e) {
    console.warn("Portal 3D tidak dimuat:", e.message);
    section.hidden = true;
  }
}
function showDepotInfo(pair) {
  const box = $("#depotInfo");
  if (!pair) { box.hidden = true; return; }
  const leg = (t, label) => t ? `<div class="info-leg"><div class="leg-dir">${label}</div><div class="leg-id"><span class="ka">${esc(t.kaNo)}</span>${t.fakultatif ? '<span class="tag">Fakultatif</span>' : ""}${signal(t)}</div><div class="leg-name">${esc(t.name)} <span class="muted">${esc(t.route || "")}</span></div><div class="leg-sf">${t.status === "TIDAK_JALAN" ? '<span class="muted">Tidak dijalankan pada tanggal ini</span>' : sfChange(t.temporaryModified ? t.persistentFormation : null, t.plannedFormation)}</div>${allSources(t).length ? `<div class="muted">Dokumen: ${allSources(t).map(esc).join(", ")}</div>` : ""}</div>` : "";
  box.innerHTML = `<button type="button" class="info-close" aria-label="Tutup detail">×</button>${leg(pair.arr, "Datang")}${leg(pair.dep, pair.dep?.direction === "BERANGKAT" ? "Berangkat" : "KA tambahan")}`;
  box.hidden = false;
  box.querySelector(".info-close").addEventListener("click", () => depot?.select(-1));
}
$("#depotReset").addEventListener("click", () => { depot?.resetView(); $("#depotInfo").hidden = true; });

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
      <td><span class="ka">${esc(r.ka)}</span><div class="muted">${esc(dirText(r))}</div></td>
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
    $("#trainCount").textContent = `${n} KA: ${d.trains.filter((t) => t.direction === "DATANG").length} datang, ${d.trains.filter((t) => t.direction === "BERANGKAT").length} berangkat`;
    target.innerHTML = `<div class="table-wrap"><table><thead><tr><th>KA</th><th>Arah</th><th>Nama dan relasi</th><th>Pasangan</th><th>Stamformasi berlaku</th><th>Sumber</th></tr></thead><tbody>${d.trains.map((t) => {
      const sf = t.current_realized_formation || t.original_formation;
      const src = t.current_realization_source && !/^BASELINE/.test(t.current_realization_source) ? t.current_realization_source : "GAPEKA 2026";
      return `<tr>
        <td><span class="ka">${esc(t.ka_no)}</span>${t.service_type === "FAKULTATIF" ? '<div><span class="tag">Fakultatif</span></div>' : ""}</td>
        <td>${t.direction === "DATANG" ? "Datang" : "Berangkat"}</td>
        <td>${esc(t.name)}<div class="muted">${esc(t.route || "")}</div></td>
        <td>${esc(t.pair_ka || "—")}</td>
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
  EXTERNAL_DEPENDENCY: "Diabaikan, instruksi DAOP lain",
};
const statusDoc = { REVIEW: "Menunggu diterapkan", APPROVED: "Sudah diterapkan" };

async function loadDocuments() {
  const target = $("#documentsTable");
  target.innerHTML = '<div class="loading">Memuat riwayat…</div>';
  try {
    const d = await api("/api/documents");
    target.innerHTML = d.documents.length ? `<div class="table-wrap"><table><thead><tr><th>Dokumen</th><th>Terbit</th><th>Status</th><th>Diterapkan</th><th>Diabaikan</th></tr></thead><tbody>${d.documents.map((x) => `<tr>
      <td><b>${esc(x.doc_type)}/${esc(x.doc_number || "?")}</b><div class="muted">${esc(x.filename || "Teks ditempel")}</div></td>
      <td>${x.issued_at ? new Date(x.issued_at).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" }) : "—"}</td>
      <td>${esc(statusDoc[x.status] || x.status)}</td>
      <td>${x.dao_rule_count + x.additional_rule_count} KA${x.additional_review_count ? `, ${x.additional_review_count} perlu konfirmasi` : ""}</td>
      <td>${x.ignored_non_dao_count + x.external_rule_count}</td>
    </tr>`).join("")}</tbody></table></div>` : '<div class="empty">Belum ada dokumen. Masukkan JOP, OMR, WAM, atau PO pertama di atas.</div>';
  } catch (e) { target.innerHTML = msg("err", e.message); }
}

function renderReview(payload) {
  state.lastReview = payload;
  $("#reviewEmpty").style.display = "none";
  const doc = payload.document;
  const rules = payload.rules || [];
  const applied = rules.filter((r) => ["ACTIVE_DAO_RULE", "ADDITIONAL_DAO_RULE"].includes(r.scope)).length;
  const skipped = rules.filter((r) => ["IGNORED_NON_DAO", "EXTERNAL_DEPENDENCY"].includes(r.scope)).length;
  const period = (r) => `${fmtDate(r.effective_start)}${r.validity_mode === "OPEN_ENDED" ? " dan seterusnya" : r.effective_end && String(r.effective_end).slice(0, 10) !== String(r.effective_start).slice(0, 10) ? ` sampai ${fmtDate(r.effective_end)}` : ""}`;
  $("#reviewContent").innerHTML = `${payload.storageWarning ? msg("err", payload.storageWarning) : ""}
    <p><b>${esc(doc.doc_type)}/${esc(doc.doc_number || "?")}</b>${doc.issued_at ? `, terbit ${new Date(doc.issued_at).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" })}` : ""}. ${applied} instruksi untuk KA stabling DAO, ${skipped} diabaikan.</p>
    ${rules.map((r) => {
      const use = ["ACTIVE_DAO_RULE", "ADDITIONAL_DAO_RULE", "REVIEW_ADDITIONAL_DAO"].includes(r.scope);
      return `<div class="rule${use ? "" : " skip"}">
        <div class="rule-head"><span><span class="ka">${esc(r.ka_no || "KA ?")}</span> <span style="text-transform:capitalize">${esc(r.train_name || "")}</span></span><span class="${use ? "signal ubah" : "signal off"}">${esc(scopeText[r.scope] || r.scope)}</span></div>
        <div class="muted">Butir ${esc(r.clause || "—")}, DAOP ${esc(r.daop_owner || "?")}, ${period(r)}${r.status_action ? `, KA ${r.status_action === "BATAL" ? "dibatalkan" : "dijalankan"}` : ""}</div>
        ${use && r.sf_after ? `<div style="margin-top:10px">${sfChange(r.sf_before, r.sf_after)}</div>` : ""}
        ${use && Array.isArray(r.operations_json) && r.operations_json.length ? `<ul>${r.operations_json.map((op) => `<li>${op.action === "ADD" ? "Tambah" : op.action === "REMOVE" ? "Lepas" : "Batal"} ${esc(op.raw)}</li>`).join("")}</ul>` : ""}
        ${r.scope === "REVIEW_ADDITIONAL_DAO" ? `<label class="confirm"><input type="checkbox" class="promote-additional" value="${r.id}" /> KA tambahan ini memang stabling DAO</label>` : ""}
      </div>`;
    }).join("")}
    <div class="approve"><span class="muted">Hanya instruksi untuk KA stabling DAO yang diterapkan.</span><button id="approveDoc" class="btn" type="button">Terapkan</button></div>`;
  $("#approveDoc").addEventListener("click", approveLastDocument);
}

$("#docForm").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  if (!state.adminKey) return openAdmin();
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
    $("#reviewContent").insertAdjacentHTML("afterbegin", msg("ok", n ? `${n} instruksi diterapkan.${(d.persistentUpdates || []).length ? ` ${(d.persistentUpdates || []).length} menjadi stamformasi berlaku seterusnya.` : ""}` : "Tidak ada instruksi baru untuk diterapkan."));
    await Promise.all([loadDocuments(), loadDay()]);
    btn.textContent = "Diterapkan";
  } catch (e) {
    $("#reviewContent").insertAdjacentHTML("afterbegin", msg("err", e.message));
    btn.disabled = false; btn.textContent = "Terapkan";
  }
}

/* ---------- Realisasi ---------- */
$("#snapshotForm").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  if (!state.adminKey) return openAdmin();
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
function syncAdminButton() { $("#adminButton").textContent = state.adminKey ? "Admin aktif" : "Masuk admin"; }
function openAdmin() { $("#adminKey").value = state.adminKey; dlg.showModal(); }
$("#adminButton").addEventListener("click", openAdmin);
$("#saveAdmin").addEventListener("click", (ev) => {
  ev.preventDefault();
  state.adminKey = $("#adminKey").value.trim();
  if (state.adminKey) sessionStorage.setItem("tkjk_admin_key", state.adminKey); else sessionStorage.removeItem("tkjk_admin_key");
  syncAdminButton();
  dlg.close();
});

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
$("#dayDate").value = now; $("#calendarStart").value = now; $("#snapDate").value = now;
syncAdminButton();
health(); loadDay();
