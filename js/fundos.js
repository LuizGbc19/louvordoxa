// ============================================================================
// DOXA v6.5.0 — ABA "FUNDOS (DRIVE)" — GALERIA NA NUVEM PARA O TELÃO
// ============================================================================
let doxaDriveFundosList = [];
let doxaDriveFundosFolderUrl = "";

async function syncDoxaDriveFundos(showFeedback = false) {
  const grid = document.getElementById("fundos-drive-grid");
  const icon = document.getElementById("fundos-sync-icon");
  const folderBtn = document.getElementById("fundos-open-drive-btn");
  if (icon) icon.classList.add("fa-spin");

  try {
    const cached = await dbGet("catalog", "doxaDriveFundos_v1");
    if (cached && Array.isArray(cached) && cached.length && !showFeedback) {
      doxaDriveFundosList = cached;
      renderDoxaDriveFundosGrid();
    }
    if (!scriptUrl || !navigator.onLine) return;
    const res = await fetch(`${scriptUrl}?action=listarFundosProjecao&t=${Date.now()}`);
    const data = await res.json();
    if (data && Array.isArray(data.songs) && data.fundos === undefined) {
      if (grid) {
        grid.innerHTML = `<div class="col-span-full p-5 rounded-2xl bg-amber-500/15 border border-amber-500/40 text-xs text-amber-200">
          <strong>⚠️ Atualize o Código.gs no Google Apps Script:</strong> publique a nova versão do <code>Codigo.gs.js</code> (que inclui a pasta <code>Fundos</code>) para sincronizar os fundos na nuvem.
        </div>`;
      }
      return;
    }
    if (data && data.status === "ok" && Array.isArray(data.fundos)) {
      doxaDriveFundosList = data.fundos;
      doxaDriveFundosFolderUrl = data.folderUrl || "";
      await dbPut("catalog", "doxaDriveFundos_v1", doxaDriveFundosList);
      if (folderBtn && doxaDriveFundosFolderUrl) {
        folderBtn.href = doxaDriveFundosFolderUrl;
        folderBtn.classList.remove("hidden");
        folderBtn.classList.add("inline-flex");
      }
      renderDoxaDriveFundosGrid();
    }
  } catch (e) {
    if (showFeedback) alert("Erro ao sincronizar pasta Fundos: " + (e.message || e));
  } finally {
    if (icon) icon.classList.remove("fa-spin");
  }
}

function renderDoxaDriveFundosGrid() {
  const grid = document.getElementById("fundos-drive-grid");
  if (!grid) return;
  if (!doxaDriveFundosList.length) {
    grid.innerHTML = `<div class="col-span-full p-8 text-center bg-black border border-slate-800 rounded-2xl text-xs text-slate-400">
      Nenhum fundo salvo na pasta <code>Fundos</code> do Google Drive ainda. Envie uma imagem ou vídeo acima!
    </div>`;
    return;
  }
  grid.innerHTML = doxaDriveFundosList.map(f => {
    const safeUrl = String(f.url || "").replace(/'/g, "\\'");
    const safeNome = String(f.nome || "Fundo").replace(/</g, "&lt;");
    return `
      <div class="bg-black border border-slate-800 hover:border-amber-500/50 rounded-2xl overflow-hidden flex flex-col justify-between shadow-lg">
        <div class="relative aspect-video bg-zinc-950 overflow-hidden">
          <img src="${f.thumbUrl || f.url}" class="w-full h-full object-cover" alt="${safeNome}" loading="lazy" />
          <span class="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-black/80 text-[10px] font-black text-amber-300 uppercase">${f.tipo === "video" ? "🎬 Vídeo" : "🖼️ Imagem"}</span>
        </div>
        <div class="p-3 space-y-2">
          <p class="text-xs font-bold text-white truncate" title="${safeNome}">${safeNome}</p>
          <div class="flex gap-1.5">
            <button type="button" onclick="sendDriveFundoToTelao('${safeUrl}','${f.tipo}')" class="flex-1 py-1.5 px-2.5 rounded-xl bg-amber-500 text-black text-[11px] font-black">📺 Enviar ao Telão</button>
            <a href="${f.url}" target="_blank" class="py-1.5 px-2.5 rounded-xl bg-slate-800 border border-slate-700 text-amber-300 text-[11px] font-bold" title="Abrir arquivo">↗</a>
          </div>
        </div>
      </div>`;
  }).join("");
}

function sendDriveFundoToTelao(url, tipo) {
  const payload = {
    mode: "logo",
    themeId: "ouro_liquido",
    customBgUrl: url,
    customBgType: tipo || "image",
    logoText: "DOXA • LOUVOR E ADORAÇÃO"
  };
  try {
    const prev = JSON.parse(localStorage.getItem("doxa_proj_state_v1") || "null");
    if (prev && typeof prev === "object") Object.assign(prev, { customBgUrl: url, customBgType: tipo || "image" });
    localStorage.setItem("doxa_proj_state_v1", JSON.stringify(prev || payload));
    const ch = ("BroadcastChannel" in window) ? new BroadcastChannel("doxa_projecao_v1") : null;
    if (ch) { ch.postMessage({ type: "STATE", payload: prev || payload }); ch.close(); }
  } catch (e) {}
  const toast = document.getElementById("single-download-toast");
  const icon = document.getElementById("single-download-icon");
  const text = document.getElementById("single-download-text");
  if (toast) {
    toast.classList.remove("hidden");
    if (icon) icon.className = "fa-solid fa-image text-amber-400 text-base";
    if (text) text.textContent = "Fundo enviado para o Telão!";
    setTimeout(() => toast.classList.add("hidden"), 2000);
  }
}

function uploadFundoToGoogleDrive(input) {
  if (!input.files || !input.files[0]) return;
  const f = input.files[0];
  if (f.size > 15 * 1024 * 1024) {
    alert("Para envio direto pelo aplicativo, use arquivos de até 15 MB. Vídeos maiores podem ser colocados diretamente na pasta 'Fundos' no Google Drive.");
    input.value = "";
    return;
  }
  const st = document.getElementById("fundos-upload-status");
  if (st) {
    st.classList.remove("hidden");
    st.innerHTML = `<i class="fa-solid fa-spinner fa-spin mr-1.5 text-amber-400"></i>Enviando <strong>${f.name}</strong> para a pasta <code>Fundos</code> do Google Drive...`;
  }
  const reader = new FileReader();
  reader.onload = async (ev) => {
    try {
      await fetch(scriptUrl, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "uploadFundoProjecao",
          fileName: f.name,
          mimeType: f.type || "image/png",
          base64: ev.target.result
        })
      });
      if (st) st.innerHTML = `<span class="text-emerald-400 font-bold">✓ "${f.name}" salvo na pasta Fundos do Google Drive! Atualizando galeria...</span>`;
      setTimeout(() => syncDoxaDriveFundos(true), 2000);
    } catch (e) {
      if (st) st.innerHTML = `<span class="text-rose-400">Erro ao enviar: ${e.message || e}</span>`;
    }
  };
  reader.readAsDataURL(f);
  input.value = "";
}

function ensureFundosDomAndNav() {
  // Fundos agora está integrado diretamente como sub-aba dentro de "Painéis" (Projeção).
  // Remove qualquer botão/seção isolada legada se existir.
  document.getElementById("drawer-tab-fundos")?.remove();
  document.getElementById("tab-fundos")?.remove();
  document.getElementById("view-fundos")?.remove();
}

const _prevSwitchTabBeforeFundos = switchTab;
switchTab = function(tab) {
  ensureFundosDomAndNav();
  if (tab === "fundos") {
    _prevSwitchTabBeforeFundos("paineis");
    if (typeof switchPaineisSubTab === "function") switchPaineisSubTab("fundos");
    return;
  }
  _prevSwitchTabBeforeFundos(tab);
};

ensureFundosDomAndNav();
