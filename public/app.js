const $ = (q) => document.querySelector(q);
const $$ = (q) => [...document.querySelectorAll(q)];
const state = { adminKey: sessionStorage.getItem("tkjk_admin_key") || "", lastReview: null, dayFilter: "ALL", dayData: null };
const statusLabel = (s) => String(s || "").replace(/_/g, " ");
const dirBadge = (d) => d === "DATANG" ? '<span class="badge datang">DATANG</span>' : d === "BERANGKAT" ? '<span class="badge berangkat">BERANGKAT</span>' : '<span class="badge mod">TAMBAHAN</span>';

const api = async (path, options = {}) => {
  const headers = new Headers(options.headers || {});
  if (state.adminKey) headers.set("x-admin-key", state.adminKey);
  const res = await fetch(path, { ...options, headers, cache: "no-store" });
  let body;
  try { body = await res.json(); } catch { body = { error: `HTTP ${res.status}` }; }
  if (!res.ok) throw new Error(body.detail || body.error || `HTTP ${res.status}`);
  return body;
};

function formatDateId(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("id-ID", { day:"2-digit", month:"short", year:"numeric" }).format(new Date(`${String(value).slice(0,10)}T00:00:00`));
}
function escapeHtml(value = "") { return String(value).replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c])); }
function today() {
  const parts = new Intl.DateTimeFormat("en", { timeZone: "Asia/Jakarta", year:"numeric", month:"2-digit", day:"2-digit" }).formatToParts(new Date());
  const map = Object.fromEntries(parts.map(p => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

function setView(name) {
  $$(".view").forEach(v => v.classList.toggle("active", v.id === `view-${name}`));
  $$(".topnav button").forEach(b => b.classList.toggle("active", b.dataset.view === name));
  if (name === "trains") loadTrains();
  if (name === "documents") loadDocuments();
  if (name === "calendar") loadCalendar();
}
$$(".topnav button").forEach(b => b.addEventListener("click", () => setView(b.dataset.view)));

async function health() {
  const el = $("#apiStatus");
  try {
    const d = await api("/api/health");
    el.textContent = `Online · ${d.trains} KA master`;
    el.className = "status-dot ok";
  } catch (e) {
    el.textContent = "Database belum aktif";
    el.className = "status-dot err";
  }
}

async function loadDay() {
  const date = $("#dayDate").value;
  $("#dayLoading").style.display = "block";
  $("#dayTable").innerHTML = "";
  const human = new Intl.DateTimeFormat("id-ID", { timeZone:"Asia/Jakarta", weekday:"long", day:"2-digit", month:"long", year:"numeric" }).format(new Date(`${date}T00:00:00+07:00`));
  $("#dayHuman").textContent = `Program ${human}`;
  try {
    const d = await api(`/api/day?date=${encodeURIComponent(date)}`);
    state.dayData = d;
    const ts = d.trains;
    $("#summaryCards").innerHTML = [
      ["Total KA", ts.length], ["Jalan", ts.filter(t => t.status === "JALAN").length], ["Batal", ts.filter(t => t.status === "BATAL").length],
      ["Fakultatif tdk jalan", ts.filter(t => t.status === "TIDAK_JALAN").length], ["Perubahan", ts.filter(t => t.modified).length]
    ].map(([label,val]) => `<div class="card"><div class="metric">${val}</div><div class="label">${label}</div></div>`).join("");
    const stations = [...new Set(ts.filter(t => t.direction === "BERANGKAT").map(t => t.station))];
    $("#stationNote").innerHTML = stations.length ? `KA berangkat dari <b>${stations.map(escapeHtml).join(", ")}</b>.` : "";
    renderDayTable();
  } catch (e) {
    $("#summaryCards").innerHTML = "";
    $("#dayTable").innerHTML = `<div class="message err">${escapeHtml(e.message)}</div>`;
  } finally { $("#dayLoading").style.display = "none"; }
}

function renderDayTable() {
  const d = state.dayData;
  if (!d) return;
  const f = state.dayFilter;
  const rows = d.trains.filter(t => f === "ALL" || (f === "FAKULTATIF" ? t.fakultatif : f === "CHANGED" ? t.modified || (t.fakultatif && t.status === "JALAN") : t.direction === f));
  const src = (list, cls) => list?.length ? list.map(x => `<span class="badge ${cls}">${escapeHtml(x)}</span>`).join("") : '<span class="tiny">—</span>';
  $("#dayTable").innerHTML = rows.length ? `<table><thead><tr><th>KA</th><th>Arah</th><th>Nama / Relasi</th><th>Status</th><th>SF Asli</th><th>Realisasi Berlaku</th><th>SF Berlaku / Rencana</th><th>Realisasi Harian</th><th>OMR</th><th>JOP</th><th>WAM / PO</th><th>Keterangan</th></tr></thead><tbody>${rows.map(t => `
      <tr class="${t.status === "TIDAK_JALAN" ? "row-off" : ""}">
        <td><b>${escapeHtml(t.kaNo)}</b>${t.fakultatif ? '<div><span class="badge fakultatif">FAKULTATIF</span></div>' : ''}</td>
        <td>${dirBadge(t.direction)}${t.pairKa ? `<div class="tiny">pasangan ${escapeHtml(t.pairKa)}</div>` : ""}</td>
        <td><b>${escapeHtml(t.name)}</b><div class="tiny">${escapeHtml(t.route || "")}</div></td>
        <td><span class="badge ${String(t.status).toLowerCase()}">${escapeHtml(statusLabel(t.status))}</span>${t.modified ? ' <span class="badge mod">MODIFIKASI</span>' : ''}</td>
        <td class="mono">${escapeHtml(t.originalFormation)}</td>
        <td>${t.realization && t.realization.persistent ? `<span class="badge berlaku">BERLAKU</span><div class="mono tiny">${escapeHtml(t.realization.formation || "—")}</div><div class="tiny">${escapeHtml(t.realization.source || "")}${t.realization.validFrom ? ` · mulai ${formatDateId(t.realization.validFrom)}` : ''}</div>` : `<div class="mono tiny">${escapeHtml(t.persistentFormation || t.originalFormation || "—")}</div>`}</td>
        <td class="mono ${t.modified ? 'formation-changed':''}">${t.status === "TIDAK_JALAN" ? '<span class="tiny">—</span>' : escapeHtml(t.plannedFormation)}</td>
        <td>${t.realization && !t.realization.persistent ? `<span class="badge ${String(t.realization.status).toLowerCase()}">${escapeHtml(t.realization.status)}</span><div class="mono tiny">${escapeHtml(t.realization.formation || "—")}</div><div class="tiny">${escapeHtml(t.realization.source || "")}</div>` : '<span class="tiny">Belum ada input harian</span>'}</td>
        <td><div class="source-list">${src(t.omrSources, "daop1")}</div></td>
        <td><div class="source-list">${src(t.jopSources, "daop1")}</div></td>
        <td><div class="source-list">${src([...(t.wamSources || []), ...(t.poSources || [])], "mod")}</div></td>
        <td><div>${escapeHtml(t.keterangan || "Normal / master")}</div>${t.realization?.notes ? `<div class="tiny">Realisasi: ${escapeHtml(t.realization.notes)}</div>` : ""}</td>
      </tr>`).join("")}</tbody></table>` : '<div class="empty">Tidak ada KA untuk filter ini.</div>';
}

$$("#dayFilter button").forEach(b => b.addEventListener("click", () => {
  state.dayFilter = b.dataset.f;
  $$("#dayFilter button").forEach(x => x.classList.toggle("active", x === b));
  renderDayTable();
}));

async function loadCalendar() {
  const from = $("#calendarStart").value;
  const grid = $("#calendarGrid");
  const table = $("#calendarChangesTable");
  grid.innerHTML = '<div class="loading">Memuat program 31 hari…</div>';
  if (table) table.innerHTML = '';
  try {
    const d = await api(`/api/calendar?from=${encodeURIComponent(from)}&days=31&_=${Date.now()}`);
    grid.innerHTML = d.calendar.map(x => {
      const dt = new Date(`${x.date}T00:00:00+07:00`);
      const dayName = new Intl.DateTimeFormat("id-ID", { weekday:"short", timeZone:"Asia/Jakarta" }).format(dt);
      const dateNum = new Intl.DateTimeFormat("id-ID", { day:"numeric", month:"short", timeZone:"Asia/Jakarta" }).format(dt);
      const highlights = (x.changes || []).slice(0, 3).map(c => `
        <div class="cal-change-line">
          <b>${escapeHtml(c.ka)}</b> <span class="tiny">${c.direction === "DATANG" ? "dtg" : c.direction === "BERANGKAT" ? "brk" : "tmb"}</span> ${escapeHtml(c.name || "")}
          <span class="mono">${escapeHtml(c.formation || "—")}</span>
          <span class="tiny">${escapeHtml((c.sources || []).join(", ") || c.keterangan || "")}</span>
        </div>`).join("");
      const more = (x.changes || []).length > 3 ? `<div class="tiny more">+${x.changes.length - 3} perubahan lain</div>` : "";
      return `<article class="cal-day ${x.temporaryModified || x.batal || x.additional ? 'changed':''}" data-date="${x.date}">
        <div class="cal-date">${dateNum}</div><div class="cal-meta">${dayName}</div>
        <div class="cal-stats">
          <span>Jalan <b>${x.jalan}</b></span>
          <span>Batal <b>${x.batal}</b></span>
          <span>Fakultatif jalan <b>${x.fakultatifJalan}</b></span>
          <span>SF berlaku <b>${x.persistentModified}</b></span>
          <span>Rule tanggal ini <b>${x.temporaryModified}</b></span>
          <span>Tambahan <b>${x.additional}</b></span>
        </div>
        ${highlights ? `<div class="cal-change-list">${highlights}${more}</div>` : '<div class="tiny cal-normal">Tidak ada rule temporer baru pada tanggal ini.</div>'}
      </article>`;
    }).join("");

    const rows = d.calendar.flatMap(day => (day.changes || []).map(c => ({date:day.date, ...c})));
    if (table) {
      table.innerHTML = rows.length ? `<table><thead><tr><th>Tanggal</th><th>KA</th><th>Arah</th><th>Nama / Relasi</th><th>Status</th><th>SF Berlaku</th><th>Sumber</th><th>Jenis</th></tr></thead><tbody>${rows.map(r => `<tr>
        <td><b>${formatDateId(r.date)}</b></td>
        <td><b>${escapeHtml(r.ka)}</b>${r.fakultatif ? ' <span class="badge fakultatif">F</span>' : ''}</td>
        <td>${dirBadge(r.direction)}</td>
        <td>${escapeHtml(r.name || "—")}<div class="tiny">${escapeHtml(r.route || "")}</div></td>
        <td><span class="badge ${String(r.status || 'JALAN').toLowerCase()}">${escapeHtml(statusLabel(r.status || "JALAN"))}</span></td>
        <td class="mono formation-changed">${escapeHtml(r.formation || "—")}</td>
        <td>${(r.sources || []).map(x=>`<span class="badge daop1">${escapeHtml(x)}</span>`).join(" ") || "—"}</td>
        <td>${r.isAdditional ? '<span class="badge mod">KA TAMBAHAN</span>' : r.fakultatif && r.status === "JALAN" ? '<span class="badge fakultatif">FAKULTATIF JALAN</span>' : r.temporary ? '<span class="badge mod">RULE TANGGAL</span>' : '<span class="badge berlaku">MULAI BERLAKU</span>'}</td>
      </tr>`).join("")}</tbody></table>` : '<div class="empty">Tidak ada rule temporer / awal perubahan persistent pada rentang 31 hari ini. Formasi persistent tetap dihitung setiap hari.</div>';
    }
    $$(".cal-day").forEach(el => el.addEventListener("click", () => { $("#dayDate").value = el.dataset.date; setView("dashboard"); loadDay(); }));
  } catch (e) {
    grid.innerHTML = `<div class="message err">${escapeHtml(e.message)}</div>`;
    if (table) table.innerHTML = '';
  }
}

async function loadTrains() {
  const target = $("#trainTable");
  target.innerHTML = '<div class="loading">Memuat master…</div>';
  try {
    const d = await api("/api/trains");
    const n = d.trains.length;
    $("#trainCount").textContent = `${n} KA · ${d.trains.filter(t => t.direction === "DATANG").length} datang · ${d.trains.filter(t => t.direction === "BERANGKAT").length} berangkat`;
    target.innerHTML = `<table><thead><tr><th>#</th><th>KA</th><th>Arah</th><th>Pasangan</th><th>Nama</th><th>Relasi</th><th>Jenis</th><th>Stamformasi Asli</th><th>Realisasi Berlaku</th><th>Sumber / Berlaku Sejak</th></tr></thead><tbody>${d.trains.map((t,i)=>`<tr><td>${i+1}</td><td><b>${escapeHtml(t.ka_no)}</b></td><td>${dirBadge(t.direction)}</td><td>${escapeHtml(t.pair_ka||"—")}</td><td>${escapeHtml(t.name)}</td><td>${escapeHtml(t.route||"—")}</td><td>${t.service_type === "FAKULTATIF" ? '<span class="badge fakultatif">FAKULTATIF</span>' : '<span class="badge jalan">REGULER</span>'}</td><td class="mono">${escapeHtml(t.original_formation)}</td><td class="mono formation-changed">${escapeHtml(t.current_realized_formation || t.original_formation)}</td><td>${escapeHtml(t.current_realization_source || "Master")}<div class="tiny">${t.current_realization_from ? `Mulai ${formatDateId(t.current_realization_from)}` : ""}${t.current_realization_until ? ` s.d. ${formatDateId(t.current_realization_until)}` : t.current_realized_formation ? " · sampai ada perubahan" : ""}</div></td></tr>`).join("")}</tbody></table>`;
  } catch(e){ target.innerHTML=`<div class="message err">${escapeHtml(e.message)}</div>`; }
}

async function loadDocuments() {
  const target = $("#documentsTable");
  target.innerHTML = '<div class="loading">Memuat dokumen…</div>';
  try {
    const d = await api("/api/documents");
    target.innerHTML = d.documents.length ? `<table><thead><tr><th>Dokumen</th><th>Terbit</th><th>File</th><th>Status</th><th>Rule DAO</th><th>KA Tambahan</th><th>Review Tambahan</th><th>Diabaikan non-DAO</th><th>External</th></tr></thead><tbody>${d.documents.map(x=>`<tr><td><b>${escapeHtml(x.doc_type)}/${escapeHtml(x.doc_number||"?")}</b></td><td>${x.issued_at ? new Date(x.issued_at).toLocaleString("id-ID",{timeZone:"Asia/Jakarta"}) : "—"}</td><td>${escapeHtml(x.filename||"Teks ditempel")}</td><td><span class="badge ${String(x.status).toLowerCase()}">${escapeHtml(x.status)}</span></td><td>${x.dao_rule_count}</td><td>${x.additional_rule_count}</td><td>${x.additional_review_count}</td><td>${x.ignored_non_dao_count}</td><td>${x.external_rule_count}</td></tr>`).join("")}</tbody></table>` : '<div class="empty">Belum ada OMR/JOP/WAM/PO yang di-upload.</div>';
  } catch(e){ target.innerHTML=`<div class="message err">${escapeHtml(e.message)}</div>`; }
}

function renderReview(payload) {
  state.lastReview = payload;
  $("#reviewEmpty").style.display = "none";
  const doc = payload.document;
  const rules = payload.rules || [];
  const counts = payload.counts || {};
  const storageWarning = payload.storageWarning ? `<div class="message err">${escapeHtml(payload.storageWarning)}</div>` : "";
  const scopeLabel = (r) => ({
    ACTIVE_DAO_RULE: ["DAO AKTIF", "daop1"],
    ADDITIONAL_DAO_RULE: ["KA TAMBAHAN DAO", "daop1"],
    REVIEW_ADDITIONAL_DAO: ["KONFIRMASI DAO", "mod"],
    IGNORED_NON_DAO: ["DIABAIKAN NON-DAO", "external"],
    EXTERNAL_DEPENDENCY: ["DAOP LAIN", "external"],
  }[r.scope] || [r.scope, "external"]);
  $("#reviewContent").innerHTML = `${storageWarning}
    <div class="message ok">Filter: <b>${counts.activeDao||0}</b> KA stabling DAO · <b>${counts.additionalDao||0}</b> KA tambahan DAO · <b>${counts.ignoredNonDao||0}</b> KA lain diabaikan · <b>${counts.external||0}</b> DAOP lain.</div>
    <div class="kv"><div class="k">Dokumen</div><div><b>${escapeHtml(doc.doc_type)}/${escapeHtml(doc.doc_number||"?")}</b></div><div class="k">Tanggal terbit</div><div>${doc.issued_at ? new Date(doc.issued_at).toLocaleString("id-ID",{timeZone:"Asia/Jakarta"}) : "Tidak terdeteksi"}</div><div class="k">Jumlah hasil parser</div><div>${rules.length}</div></div>
    ${rules.map(r => { const [label, cls] = scopeLabel(r); const review = r.scope === 'REVIEW_ADDITIONAL_DAO'; return `<article class="rule-card ${['ACTIVE_DAO_RULE','ADDITIONAL_DAO_RULE'].includes(r.scope) ? 'active':'external'}"><div class="rule-head"><h4>${escapeHtml(r.ka_no||"KA ?")} ${r.train_name ? '· '+escapeHtml(r.train_name):''}</h4><span class="badge ${cls}">${label}</span></div><div class="kv"><div class="k">Butir</div><div>${escapeHtml(r.clause||"—")}</div><div class="k">Berlaku</div><div>${escapeHtml(r.validity_mode||"—")} · ${formatDateId(r.effective_start)}${r.effective_end && String(r.effective_end).slice(0,10)!==String(r.effective_start).slice(0,10) ? ` s.d. ${formatDateId(r.effective_end)}` : r.validity_mode==='OPEN_ENDED' ? ' → sampai ada perubahan' : ''}</div><div class="k">Relasi</div><div>${escapeHtml(r.route||"—")}</div><div class="k">SF semula</div><div class="mono">${escapeHtml(r.sf_before||"—")}</div><div class="k">SF menjadi</div><div class="mono formation-changed">${escapeHtml(r.sf_after||"—")}</div><div class="k">Ikuti KA</div><div>${escapeHtml(r.inherit_from_ka||"—")}</div><div class="k">Confidence</div><div>${Math.round(Number(r.confidence)*100)}%</div></div>${r.ignored_reason ? `<div class="message err">${escapeHtml(r.ignored_reason)}</div>` : ''}${review ? `<label class="confirm-additional"><input type="checkbox" class="promote-additional" value="${r.id}" /> Konfirmasi: KA tambahan ini stabling DAO</label>` : ''}${Array.isArray(r.operations_json)&&r.operations_json.length?`<ul class="ops">${r.operations_json.map(op=>`<li><b>${escapeHtml(op.action)}</b> ${escapeHtml(op.raw)}</li>`).join("")}</ul>`:""}</article>`; }).join("")}
    <div class="approve-row"><span class="tiny">Yang diterapkan hanya master DAO + KA tambahan DAO yang lolos filter/konfirmasi.</span><button id="approveDoc" class="primary">Setujui & Terapkan DAO</button></div>`;
  $("#approveDoc").addEventListener("click", approveLastDocument);
}

$("#docForm").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  if (!state.adminKey) return openAdmin("Masukkan ADMIN_KEY sebelum upload.");
  const form = new FormData();
  const file = $("#docFile").files[0];
  if (file) form.append("file", file);
  form.append("text", $("#docText").value);
  $("#reviewEmpty").style.display = "none";
  $("#reviewContent").innerHTML = '<div class="loading">Membaca dokumen → filter DAOP 1 → filter master stabling DAO…</div>';
  try {
    const d = await api("/api/documents/parse", { method:"POST", body:form });
    renderReview(d);
    loadDocuments();
  } catch(e){ $("#reviewContent").innerHTML=`<div class="message err">${escapeHtml(e.message)}</div>`; }
});

async function approveLastDocument() {
  if (!state.lastReview) return;
  const btn = $("#approveDoc");
  if (btn?.disabled) return;
  if (btn) { btn.disabled = true; btn.textContent = "Menerapkan…"; }
  try {
    const promoteAdditionalRuleIds = $$(".promote-additional:checked").map(x => Number(x.value));
    const d = await api("/api/documents/approve", { method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify({documentId:state.lastReview.document.id, promoteAdditionalRuleIds}) });
    const applied = d.approvedRules?.length || 0;
    const persistent = d.persistentUpdates?.length || 0;
    const msg = applied
      ? `${applied} rule DAO diterapkan. ${persistent} perubahan open-ended disimpan sebagai realisasi persistent. Kalender 31 hari dihitung ulang.`
      : `Dokumen ini sudah pernah diterapkan. Kalender 31 hari tetap dihitung dari rule yang tersimpan.`;
    $("#reviewContent").insertAdjacentHTML("afterbegin", `<div class="message ok">${msg}</div>`);
    await Promise.all([loadDocuments(), loadDay(), loadTrains(), loadCalendar()]);
    if (btn) btn.textContent = "Sudah diterapkan";
  } catch(e){
    $("#reviewContent").insertAdjacentHTML("afterbegin", `<div class="message err">${escapeHtml(e.message)}</div>`);
    if (btn) { btn.disabled = false; btn.textContent = "Setujui & Terapkan DAO"; }
  }
}

$("#snapshotForm").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  if (!state.adminKey) return openAdmin("Masukkan ADMIN_KEY sebelum menyimpan realisasi.");
  try {
    await api("/api/snapshot", { method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify({
      date:$("#snapDate").value, kaNo:$("#snapKa").value, status:$("#snapStatus").value,
      realizedFormation:$("#snapFormation").value, source:$("#snapSource").value, notes:$("#snapNotes").value
    })});
    $("#snapMessage").innerHTML='<div class="message ok">Realisasi tersimpan.</div>';
    if ($("#snapDate").value === $("#dayDate").value) loadDay();
  } catch(e){ $("#snapMessage").innerHTML=`<div class="message err">${escapeHtml(e.message)}</div>`; }
});

const dlg = $("#adminDialog");
function openAdmin(note){ if(note) $("#adminKey").placeholder = note; $("#adminKey").value=state.adminKey; dlg.showModal(); }
$("#adminButton").addEventListener("click", () => openAdmin());
$("#saveAdmin").addEventListener("click", (ev) => { ev.preventDefault(); state.adminKey=$("#adminKey").value.trim(); if(state.adminKey) sessionStorage.setItem("tkjk_admin_key",state.adminKey); else sessionStorage.removeItem("tkjk_admin_key"); dlg.close(); });

function shiftDay(delta) {
  const current = $("#dayDate").value || today();
  const d = new Date(`${current}T12:00:00+07:00`);
  d.setDate(d.getDate() + delta);
  const parts = new Intl.DateTimeFormat("en", { timeZone:"Asia/Jakarta", year:"numeric", month:"2-digit", day:"2-digit" }).formatToParts(d);
  const map = Object.fromEntries(parts.map(p => [p.type, p.value]));
  $("#dayDate").value = `${map.year}-${map.month}-${map.day}`;
  loadDay();
}
$("#prevDay").addEventListener("click", () => shiftDay(-1));
$("#nextDay").addEventListener("click", () => shiftDay(1));
$("#todayDay").addEventListener("click", () => { $("#dayDate").value = today(); loadDay(); });

$("#dayDate").addEventListener("change", loadDay);
$("#calendarStart").addEventListener("change", loadCalendar);

const now = today();
$("#dayDate").value = now; $("#calendarStart").value = now; $("#snapDate").value = now;
health(); loadDay();
