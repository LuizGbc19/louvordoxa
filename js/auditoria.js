
// ============================================================================
// DOXA v6.1.0 — PAINEL DE AUDITORIA DO CATÁLOGO + BACKUP / RESTAURAÇÃO 1 CLIQUE
// ============================================================================
let auditActiveFilter = "NO_TXT";

function ensureAuditModalExists() {
  if (document.getElementById("doxa-audit-modal")) return;
  const m = document.createElement("div");
  m.id = "doxa-audit-modal";
  m.className = "fixed inset-0 bg-black/85 z-50 hidden items-center justify-center p-3";
  m.innerHTML = `
    <div class="bg-slate-900 border border-amber-500/40 rounded-2xl max-w-4xl w-full p-5 space-y-4 max-h-[90vh] flex flex-col shadow-2xl">
      <div class="flex items-center justify-between border-b border-slate-800 pb-3 shrink-0">
        <div>
          <h3 class="text-base font-black text-white"><i class="fa-solid fa-magnifying-glass-chart text-amber-400 mr-2"></i>Auditoria do Catálogo DOXA</h3>
          <p class="text-xs text-slate-400">Identifique pendências de Cifra .TXT, Tom, BPM, YouTube ou Versículo Proposto e corrija em 1 clique</p>
        </div>
        <button type="button" onclick="closeCatalogAuditModal()" class="text-slate-400 hover:text-white"><i class="fa-solid fa-xmark"></i></button>
      </div>

      <div id="audit-summary-chips" class="flex flex-wrap gap-2 shrink-0"></div>
      <div id="audit-results-list" class="flex-1 overflow-y-auto custom-scroll space-y-2 pr-1"></div>
    </div>`;
  document.body.appendChild(m);
}

function openCatalogAuditModal() {
  ensureAuditModalExists();
  const m = document.getElementById("doxa-audit-modal");
  m.classList.remove("hidden");
  m.classList.add("flex");
  renderCatalogAuditList();
}

function closeCatalogAuditModal() {
  const m = document.getElementById("doxa-audit-modal");
  if (m) { m.classList.add("hidden"); m.classList.remove("flex"); }
}

function renderCatalogAuditList() {
  const chipsEl = document.getElementById("audit-summary-chips");
  const listEl = document.getElementById("audit-results-list");
  if (!chipsEl || !listEl) return;

  const missingTxt = [], missingTom = [], missingBpm = [], missingYt = [], missingRef = [];
  songs.forEach(s => {
    const info = getResolvedSongDetails(s);
    const hasTxt = offlineSavedChordKeys.has("chordText_v2_" + normalizeSongKey(info.musica)) || info.hasFile;
    if (!hasTxt) missingTxt.push(s);
    if (!info.tom || info.tom === "-") missingTom.push(s);
    if (!extractNumericBpm(info.tempo)) missingBpm.push(s);
    if (!info.audio) missingYt.push(s);
    if (!info.ref || info.ref === "-") missingRef.push(s);
  });

  const filters = [
    { key: "NO_TXT", label: "Sem Cifra .TXT", list: missingTxt },
    { key: "NO_TOM", label: "Sem Tom", list: missingTom },
    { key: "NO_BPM", label: "Sem BPM", list: missingBpm },
    { key: "NO_YT",  label: "Sem YouTube", list: missingYt },
    { key: "NO_REF", label: "Sem Versículo", list: missingRef }
  ];

  chipsEl.innerHTML = filters.map(f => `
    <button type="button" onclick="auditActiveFilter='${f.key}';renderCatalogAuditList();" class="doxa-chip ${auditActiveFilter === f.key ? 'active' : ''}">
      <span>${f.label}</span>
      <span class="px-1.5 py-0.5 rounded-full bg-black/30 text-[10px] font-black">${f.list.length}</span>
    </button>`).join("");

  const activeObj = filters.find(f => f.key === auditActiveFilter) || filters[0];
  const items = activeObj.list;

  if (!items.length) {
    listEl.innerHTML = `<div class="p-8 text-center text-xs text-amber-300 font-bold bg-black rounded-xl border border-amber-500/30">✓ Nenhuma pendência encontrada em "${activeObj.label}"!</div>`;
    return;
  }

  listEl.innerHTML = items.map(s => `
    <div class="bg-black border border-slate-800 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
      <div class="min-w-0">
        <strong class="text-white block truncate">${s.musica}</strong>
        <span class="text-[11px] text-slate-400">${s.autor || "DOXA"} • Tom: ${s.tom || "-"} • BPM: ${s.tempo || "-"}</span>
      </div>
      <button type="button" onclick="fixAuditSongNow(${s.id})" class="px-3 py-1.5 rounded-lg bg-amber-500 text-black text-[11px] font-black shrink-0">
        <i class="fa-solid fa-pen mr-1"></i>Corrigir
      </button>
    </div>`).join("");
}

function fixAuditSongNow(songId) {
  if (!isAdmin) {
    closeCatalogAuditModal();
    handleAdminButtonClick();
    return;
  }
  closeCatalogAuditModal();
  openSongModal(songId);
}

// ============================================================================
// BACKUP & RESTAURAÇÃO EM 1 CLIQUE (.JSON DE CONFIGURAÇÕES LOCAIS)
// ============================================================================
async function exportDoxaLocalBackupJson() {
  const localPrefs = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith("doxa_")) {
        localPrefs[k] = localStorage.getItem(k);
      }
    }
  } catch (e) {}

  const backupObj = {
    app: "DOXA",
    version: "6.1.0",
    exportedAt: new Date().toISOString(),
    localStorage: localPrefs,
    ensaioNotesStore: (typeof ensaioNotesStore !== "undefined") ? ensaioNotesStore : {},
    teamMembersList: (typeof teamMembersList !== "undefined") ? teamMembersList : [],
    teamUnavailabilityList: (typeof teamUnavailabilityList !== "undefined") ? teamUnavailabilityList : [],
    rosterDirectory: (typeof rosterDirectory !== "undefined") ? rosterDirectory : {}
  };

  const blob = new Blob([JSON.stringify(backupObj, null, 2)], { type: "application/json;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `DOXA_Backup_${formatDatePtBr(new Date()).replace(/\//g, "-")}.json`;
  a.click();
}

function triggerDoxaBackupRestoreFile() {
  let inp = document.getElementById("doxa-backup-restore-input");
  if (!inp) {
    inp = document.createElement("input");
    inp.type = "file";
    inp.id = "doxa-backup-restore-input";
    inp.accept = ".json,application/json";
    inp.className = "hidden";
    inp.onchange = handleDoxaBackupRestore;
    document.body.appendChild(inp);
  }
  inp.value = "";
  inp.click();
}

async function handleDoxaBackupRestore(e) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    if (!data || data.app !== "DOXA") throw new Error("Arquivo de backup inválido.");

    if (data.localStorage && typeof data.localStorage === "object") {
      Object.entries(data.localStorage).forEach(([k, v]) => {
        try { localStorage.setItem(k, v); } catch (err) {}
      });
    }
    if (data.ensaioNotesStore) {
      ensaioNotesStore = data.ensaioNotesStore;
      await dbPut("catalog", "doxaEnsaioNotes_v1", ensaioNotesStore);
    }
    if (Array.isArray(data.teamMembersList)) {
      teamMembersList = data.teamMembersList;
      await dbPut("catalog", "doxaTeamMembers_v1", teamMembersList);
    }
    if (Array.isArray(data.teamUnavailabilityList)) {
      teamUnavailabilityList = data.teamUnavailabilityList;
      await dbPut("catalog", "doxaTeamUnavailability_v1", teamUnavailabilityList);
    }
    if (data.rosterDirectory) {
      rosterDirectory = data.rosterDirectory;
      await dbPut("catalog", "doxaTeamRoster_v1", rosterDirectory);
    }

    alert("✅ Backup restaurado com sucesso! Recarregando para aplicar todas as preferências...");
    window.location.reload();
  } catch (err) {
    alert("Erro ao restaurar backup: " + (err.message || err));
  }
}

// Injeta botões de Auditoria e Backup/Restauração no Menu Lateral (Admin) e no modal Memória Offline
function injectAuditAndBackupButtons() {
  const adminBox = document.getElementById("drawer-admin-only-box");
  if (adminBox && !document.getElementById("btn-drawer-audit")) {
    const bAud = document.createElement("button");
    bAud.id = "btn-drawer-audit";
    bAud.type = "button";
    bAud.onclick = () => { closeSideDrawer(); openCatalogAuditModal(); };
    bAud.className = "w-full px-3.5 py-2 rounded-xl bg-amber-500/15 border border-amber-500/30 text-xs font-bold text-amber-300 flex items-center justify-center gap-2";
    bAud.innerHTML = `<i class="fa-solid fa-magnifying-glass-chart"></i><span>Auditoria do Catálogo</span>`;
    adminBox.prepend(bAud);

    const bRow = document.createElement("div");
    bRow.className = "grid grid-cols-2 gap-1.5";
    bRow.innerHTML = `
      <button type="button" onclick="exportDoxaLocalBackupJson()" class="px-2 py-2 rounded-xl bg-slate-800 border border-slate-700 text-[11px] font-bold text-amber-300 flex items-center justify-center gap-1"><i class="fa-solid fa-download"></i><span>Backup</span></button>
      <button type="button" onclick="triggerDoxaBackupRestoreFile()" class="px-2 py-2 rounded-xl bg-slate-800 border border-slate-700 text-[11px] font-bold text-slate-200 flex items-center justify-center gap-1"><i class="fa-solid fa-upload"></i><span>Restaurar</span></button>`;
    adminBox.appendChild(bRow);
  }
}

injectAuditAndBackupButtons();
