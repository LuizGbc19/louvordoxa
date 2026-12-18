// ============================================================================
// DOXA v6.5.0 — ABA UNIFICADA "PAINÉIS" (TELÃO, REMOTE, RETORNO, OBS + ROTEADORES)
// Substitui as abas separadas REAPER Remote e Projeção que sofriam bloqueio HTTPS->HTTP.
// ============================================================================
let doxaRouterPresets = [
  { id: "localhost", nome: "Este Notebook (Localhost)", url: "http://127.0.0.1:8080" },
  { id: "igreja",    nome: "Roteador Igreja",           url: "http://192.168.15.97:8080" },
  { id: "casa",      nome: "Roteador Casa / Ensaio",    url: "http://192.168.0.100:8080" }
];
let doxaActiveRouterUrl = "http://127.0.0.1:8080";

function loadDoxaRouterPrefs() {
  try {
    const savedList = JSON.parse(localStorage.getItem("doxa_router_presets_v1") || "null");
    if (Array.isArray(savedList) && savedList.length > 0) doxaRouterPresets = savedList;
    const savedActive = localStorage.getItem("doxa_reaper_remote_url") || "http://127.0.0.1:8080";
    doxaActiveRouterUrl = savedActive.replace(/\/+$/, "").replace(/\/doxa_.*$/i, "");
  } catch (e) {}
}

function saveDoxaRouterPrefs() {
  try {
    localStorage.setItem("doxa_router_presets_v1", JSON.stringify(doxaRouterPresets));
    localStorage.setItem("doxa_reaper_remote_url", doxaActiveRouterUrl);
  } catch (e) {}
}

function normalizeRouterBaseUrl(raw) {
  let u = String(raw || "").trim().replace(/\/+$/, "");
  if (!u) return "http://127.0.0.1:8080";
  if (!/^https?:\/\//i.test(u)) u = "http://" + u;
  u = u.replace(/\/doxa_.*$/i, "");
  if (!/:\d+$/.test(u)) u += ":8080";
  return u;
}

function selectDoxaRouterPreset(url) {
  doxaActiveRouterUrl = normalizeRouterBaseUrl(url);
  saveDoxaRouterPrefs();
  const inp = document.getElementById("paineis-custom-ip");
  if (inp) inp.value = doxaActiveRouterUrl;
  renderPaineisView();
}

function applyCustomDoxaRouterIp() {
  const inp = document.getElementById("paineis-custom-ip");
  if (!inp) return;
  doxaActiveRouterUrl = normalizeRouterBaseUrl(inp.value);
  inp.value = doxaActiveRouterUrl;
  saveDoxaRouterPrefs();
  renderPaineisView();
}

function saveNewDoxaRouterPreset() {
  const inp = document.getElementById("paineis-custom-ip");
  const url = normalizeRouterBaseUrl(inp ? inp.value : doxaActiveRouterUrl);
  const nome = prompt("Nome deste roteador / perfil (ex: Igreja Principal, Roteador 4G):", "Novo Roteador");
  if (!nome || !nome.trim()) return;
  const existing = doxaRouterPresets.find(p => p.nome.toLowerCase() === nome.trim().toLowerCase());
  if (existing) existing.url = url;
  else doxaRouterPresets.push({ id: "r_" + Date.now(), nome: nome.trim(), url });
  doxaActiveRouterUrl = url;
  saveDoxaRouterPrefs();
  renderPaineisView();
}

function deleteDoxaRouterPreset(id) {
  if (id === "localhost") return;
  doxaRouterPresets = doxaRouterPresets.filter(p => p.id !== id);
  saveDoxaRouterPrefs();
  renderPaineisView();
}

function openExternalDoxaPanel(path, winName) {
  const fullUrl = doxaActiveRouterUrl + path;
  window.open(fullUrl, winName || "_blank");
}

async function downloadLocalReaperAsset(relPath, downloadName) {
  try {
    const res = await fetch(relPath);
    if (!res.ok) throw new Error("Arquivo não encontrado no servidor.");
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = downloadName;
    a.click();
  } catch (e) {
    alert("Erro ao baixar " + downloadName + ": " + (e.message || e));
  }
}

function renderPaineisView() {
  const presetsBox = document.getElementById("paineis-routers-list");
  const cardsBox = document.getElementById("paineis-cards-grid");
  const inp = document.getElementById("paineis-custom-ip");
  if (inp) inp.value = doxaActiveRouterUrl;

  if (presetsBox) {
    presetsBox.innerHTML = doxaRouterPresets.map(p => {
      const active = (normalizeRouterBaseUrl(p.url) === doxaActiveRouterUrl);
      return `
        <div class="inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs ${active ? 'bg-amber-500 text-black border-white font-black' : 'bg-black border-slate-700 text-slate-200 font-bold'}">
          <button type="button" onclick="selectDoxaRouterPreset('${p.url.replace(/'/g, "\\'")}')" class="flex items-center gap-1.5">
            <i class="fa-solid fa-wifi text-[10px]"></i>
            <span>${p.nome}</span>
            <span class="opacity-75 font-mono text-[10px]">(${p.url.replace(/^https?:\/\//, "")})</span>
          </button>
          ${p.id !== "localhost" ? `<button type="button" onclick="deleteDoxaRouterPreset('${p.id}')" class="ml-1 opacity-60 hover:opacity-100 text-[10px]" title="Remover perfil">✕</button>` : ""}
        </div>`;
    }).join("");
  }

  if (cardsBox) {
    const panels = [
      {
        title: "DOXA Painel Meia Tela (Notebook + Monitor Tempo)",
        desc: "Painel unificado em 1 tela para quem toca, opera a mesa e projeta: Prévia Ao Vivo da TV + REAPER (Play, Fade 5s + Logo automático, Loop na Região, Só Voz, Abas, Regiões e Mixer Rápido) + Slides, Bíblia NBV, Timer, Pix, Temas e Cores.",
        icon: "fa-gauge-high",
        path: "/doxa_cockpit.html",
        win: "DOXA_COCKPIT_TOUCH",
        badge: "Notebook Meia Tela",
        dlPath: "./Para_REAPER_www_root/doxa_cockpit.html",
        dlName: "doxa_cockpit.html"
      },
      {
        title: "DOXA Projeção (Operador do Telão)",
        desc: "Painel completo com Roteiro do culto, Capa (Nome+Autor), 14 Temas (Natal/Ano Novo), Fundos do Drive, Timer, Bíblia NBV, Pix, Bateria REAPER e Letra REAPER sem atraso.",
        icon: "fa-tv",
        path: "/doxa_projecao_local.html",
        win: "DOXA_PROJ_LOCAL",
        badge: "Notebook / Telão",
        dlPath: "./Para_REAPER_www_root/doxa_projecao_local.html",
        dlName: "doxa_projecao_local.html"
      },
      {
        title: "REAPER Remote (Tablet / Celular)",
        desc: "Controle de palco: Play, Pause, Stop, Fade Out 5s, Loop na Região, Só Voz, Mixer completo L/C/R, Teleprompter de Letras e Cifra .TXT acompanhando as Regiões (incluindo Pré-Refrão).",
        icon: "fa-tablet-screen-button",
        path: "/doxa_reaper_remote.html",
        win: "DOXA_REMOTE_LOCAL",
        badge: "Tablet / Celular",
        dlPath: "./Para_REAPER_www_root/doxa_reaper_remote.html",
        dlName: "doxa_reaper_remote.html"
      },
      {
        title: "Telão (2ª Tela / Projetor / LED)",
        desc: "Janela limpa para arrastar ao projetor/LED (duplo clique ou tecla F para Tela Cheia). Recebe temas leves 40fps, Logo real, Capa da música, Bíblia, Timer e Pix.",
        icon: "fa-display",
        path: "/telao_local.html",
        win: "DOXA_TELAO_LOCAL",
        badge: "2ª Tela",
        dlPath: "./Para_REAPER_www_root/telao_local.html",
        dlName: "telao_local.html"
      },
      {
        title: "Retorno de Palco (Para a Banda)",
        desc: "Mostra em fonte gigante a frase atual no telão, a próxima frase em destaque e o relógio do culto para orientar cantores e músicos.",
        icon: "fa-microphone-lines",
        path: "/obs.html?mode=retorno",
        win: "DOXA_RETORNO_LOCAL",
        badge: "Monitor Banda",
        dlPath: "./Para_REAPER_www_root/obs.html",
        dlName: "obs.html"
      },
      {
        title: "OBS Lower Third (Transmissão / Live)",
        desc: "Faixa inferior transparente (ou adicione &chroma=1 para fundo verde) pronta para colar como Fonte de Navegador no OBS Studio.",
        icon: "fa-satellite-dish",
        path: "/obs.html",
        win: "DOXA_OBS_LOCAL",
        badge: "OBS Studio",
        dlPath: "./Para_REAPER_www_root/obs.html",
        dlName: "obs.html"
      }
    ];

    cardsBox.innerHTML = panels.map(item => `
      <div class="bg-slate-900 border border-slate-800 hover:border-amber-500/50 rounded-2xl p-4 flex flex-col justify-between gap-3 shadow-lg transition">
        <div class="space-y-2">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2.5">
              <div class="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-300 shrink-0">
                <i class="fa-solid ${item.icon}"></i>
              </div>
              <div>
                <h3 class="text-sm font-black text-white leading-tight">${item.title}</h3>
                <span class="text-[10px] font-bold text-amber-300 uppercase">${item.badge}</span>
              </div>
            </div>
          </div>
          <p class="text-xs text-slate-300 leading-relaxed">${item.desc}</p>
          <div class="px-2.5 py-1.5 rounded-lg bg-black border border-slate-800 font-mono text-[10px] text-amber-300 truncate">${doxaActiveRouterUrl}${item.path}</div>
        </div>
        <div class="flex flex-wrap items-center gap-1.5 pt-1">
          <button type="button" onclick="openExternalDoxaPanel('${item.path}', '${item.win}')" class="flex-1 py-2 px-3 rounded-xl bg-amber-500 text-black text-xs font-black flex items-center justify-center gap-1.5">
            <i class="fa-solid fa-arrow-up-right-from-square"></i><span>Abrir Painel</span>
          </button>
          <button type="button" onclick="downloadLocalReaperAsset('${item.dlPath}', '${item.dlName}')" class="py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-amber-300 text-xs font-bold" title="Baixar ${item.dlName}">
            <i class="fa-solid fa-download"></i>
          </button>
        </div>
      </div>`).join("");
  }
}

function ensurePaineisDomAndNav() {
  loadDoxaRouterPrefs();
  const mainEl = document.querySelector("main");
  if (mainEl && !document.getElementById("view-paineis")) {
    const sec = document.createElement("section");
    sec.id = "view-paineis";
    sec.className = "hidden space-y-4 pb-20";
    sec.innerHTML = `
      <!-- CABEÇALHO + GERENCIADOR DE ROTEADORES -->
      <div class="bg-slate-900 border border-amber-500/40 rounded-2xl p-4 space-y-3 shadow-xl">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-300 text-lg shrink-0">
              <i class="fa-solid fa-grid-2 fa-table-cells-large"></i>
            </div>
            <div>
              <h2 class="text-base sm:text-lg font-black text-white leading-tight">Painéis Externos (REAPER, Telão, Retorno & OBS)</h2>
              <p class="text-xs text-slate-400">Central unificada sem bloqueio HTTPS — troque de roteador com 1 clique e abra ou baixe os HTMLs prontos</p>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-1.5">
            <button type="button" onclick="window.open('./telao.html','DOXA_TELAO_ONLINE','width=1280,height=720')" class="px-3 py-2 rounded-xl bg-slate-800 border border-amber-500/40 text-amber-300 text-xs font-bold">
              🖥️ Telão Online (Bíblia / Fundos)
            </button>
          </div>
        </div>

        <!-- SELETOR DE ROTEADOR / IP -->
        <div class="bg-black border border-slate-800 rounded-xl p-3 space-y-2.5">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-[11px] font-extrabold uppercase text-amber-300 shrink-0"><i class="fa-solid fa-router fa-network-wired mr-1"></i>IP / Roteador Ativo:</span>
            <input type="url" id="paineis-custom-ip" value="${doxaActiveRouterUrl}" onkeydown="if(event.key==='Enter')applyCustomDoxaRouterIp()" placeholder="http://192.168.15.97:8080" class="flex-1 min-w-[180px] px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-xl text-xs text-white font-mono" />
            <button type="button" onclick="applyCustomDoxaRouterIp()" class="px-3 py-1.5 rounded-xl bg-amber-500 text-black text-xs font-black">Aplicar IP</button>
            <button type="button" onclick="saveNewDoxaRouterPreset()" class="px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-amber-300 text-xs font-bold">+ Salvar Roteador</button>
          </div>
          <div id="paineis-routers-list" class="flex flex-wrap gap-1.5"></div>
        </div>
      </div>

      <!-- CARDS DOS PAINÉIS -->
      <div id="paineis-cards-grid" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5"></div>

      <!-- DOWNLOADS PARA INSTALAÇÃO NO REAPER -->
      <div class="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3 shadow-lg">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-sm font-black text-amber-300"><i class="fa-solid fa-folder-arrow-down fa-download mr-1.5"></i>Arquivos para a Pasta do REAPER (<code>reaper_www_root</code> e <code>Scripts</code>)</h3>
            <p class="text-[11px] text-slate-400">Baixe individualmente caso precise atualizar algum arquivo no notebook da igreja.</p>
          </div>
        </div>
        <div class="flex flex-wrap gap-2">
          <button type="button" onclick="downloadLocalReaperAsset('./Para_REAPER_www_root/doxa_projecao_local.html','doxa_projecao_local.html')" class="px-3 py-2 rounded-xl bg-black border border-slate-700 hover:border-amber-400 text-xs font-bold text-white">⬇ doxa_projecao_local.html</button>
          <button type="button" onclick="downloadLocalReaperAsset('./Para_REAPER_www_root/doxa_cockpit.html','doxa_cockpit.html')" class="px-3 py-2 rounded-xl bg-black border border-amber-500/50 hover:border-amber-400 text-xs font-bold text-amber-300">⬇ doxa_cockpit.html (Meia Tela)</button>
          <button type="button" onclick="downloadLocalReaperAsset('./Para_REAPER_www_root/telao_local.html','telao_local.html')" class="px-3 py-2 rounded-xl bg-black border border-slate-700 hover:border-amber-400 text-xs font-bold text-white">⬇ telao_local.html</button>
          <button type="button" onclick="downloadLocalReaperAsset('./Para_REAPER_www_root/doxa_reaper_remote.html','doxa_reaper_remote.html')" class="px-3 py-2 rounded-xl bg-black border border-slate-700 hover:border-amber-400 text-xs font-bold text-white">⬇ doxa_reaper_remote.html</button>
          <button type="button" onclick="downloadLocalReaperAsset('./Para_REAPER_www_root/obs.html','obs.html')" class="px-3 py-2 rounded-xl bg-black border border-slate-700 hover:border-amber-400 text-xs font-bold text-white">⬇ obs.html</button>
          <button type="button" onclick="downloadLocalReaperAsset('./DOXA_Playlist_Sync.lua','DOXA_Playlist_Sync.lua')" class="px-3 py-2 rounded-xl bg-amber-500/20 border border-amber-500/40 text-xs font-extrabold text-amber-300">⬇ DOXA_Playlist_Sync.lua (v3.7)</button>
          <button type="button" onclick="downloadLocalReaperAsset('./data/pt_nbv.json','pt_nbv.json')" class="px-3 py-2 rounded-xl bg-black border border-slate-700 hover:border-amber-400 text-xs font-bold text-white">⬇ pt_nbv.json (Bíblia NBV)</button>
        </div>
      </div>
    `;
    mainEl.appendChild(sec);
  }

  const topNav = document.querySelector("header nav");
  if (topNav && !document.getElementById("tab-paineis")) {
    const b = document.createElement("button");
    b.id = "tab-paineis";
    b.type = "button";
    b.onclick = () => switchTab("paineis");
    b.className = "px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 text-slate-300 hover:text-white";
    b.innerHTML = `<i class="fa-solid fa-table-cells-large text-amber-400"></i><span>Painéis</span>`;
    topNav.appendChild(b);
  }

  const drawerList = document.querySelector("#side-drawer .space-y-1\\.5");
  const drawerDivider = drawerList ? drawerList.querySelector(".pt-2.border-t") : null;
  if (drawerList && !document.getElementById("drawer-tab-paineis")) {
    const db = document.createElement("button");
    db.id = "drawer-tab-paineis";
    db.type = "button";
    db.onclick = () => { if (typeof closeSideDrawer === "function") closeSideDrawer(); switchTab("paineis"); };
    db.className = "w-full px-3.5 py-2.5 rounded-xl text-left text-sm font-semibold flex items-center justify-between text-slate-300 hover:bg-slate-800";
    db.innerHTML = `<span class="flex items-center gap-3"><i class="fa-solid fa-table-cells-large w-5 text-center text-amber-400"></i><span>Painéis (REAPER & Telão)</span></span>`;
    if (drawerDivider) drawerList.insertBefore(db, drawerDivider);
    else drawerList.appendChild(db);
  }
}

const _prevSwitchTabBeforePaineis = switchTab;
switchTab = function(tab) {
  ensurePaineisDomAndNav();
  if (tab === "paineis" || tab === "remote" || tab === "projecao") {
    ["musicas", "repertorios", "midi", "vs", "pedidos", "relatorios", "gdrum", "pads", "partituras", "medleys", "celula", "ensaio", "remote", "projecao", "leiame", "biblia", "fundos", "paineis"].forEach(t => {
      document.getElementById(`view-${t}`)?.classList.toggle("hidden", t !== "paineis");
    });
    const pill = document.getElementById("active-tab-pill");
    if (pill) pill.textContent = "Painéis";
    document.getElementById("stage-pro-toolbar")?.classList.add("hidden");
    renderPaineisView();
    window.scrollTo({ top: 0 });
    return;
  }
  document.getElementById("view-paineis")?.classList.add("hidden");
  _prevSwitchTabBeforePaineis(tab);
};

ensurePaineisDomAndNav();
