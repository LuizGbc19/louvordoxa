// ============================================================================
// DOXA v6.8.0 — ABA "PAINÉIS" SUBDIVIDIDA EM 3 MÓDULOS:
//   1. Louvor (DOXA Remote + MIDI USB / Pedal + Sincronizar Palco)
//   2. Projeção PC (REAPER: Cockpit Meia Tela, Projeção Local, Telão, Retorno, OBS)
//   3. Projeção Android / Célula (DOXA Célula Cast WebRTC P2P + QR Code p/ Smart TV)
// ============================================================================
let doxaRouterPresets = [
  { id: "localhost", nome: "Este Notebook (Localhost)", url: "http://127.0.0.1:8080" },
  { id: "igreja",    nome: "Roteador Igreja",           url: "http://192.168.15.97:8080" },
  { id: "casa",      nome: "Roteador Casa / Ensaio",    url: "http://192.168.0.100:8080" }
];
let doxaActiveRouterUrl = "http://127.0.0.1:8080";
let doxaPaineisActiveSubTab = "louvor"; // "louvor" | "pc" | "android"

// Estado do DOXA Célula Cast (Projeção Android -> Smart TV sem Notebook!)
let androidCastPeer = null;
let androidCastConns = [];
let androidCastRoom = "";
let androidCastSlides = [];
let androidCastSlideIdx = -1;
let androidCastState = {
  mode: "logo",
  themeId: "ouro_liquido",
  textStyle: "conferencia",
  textAnim: "blur",
  fontScale: 1.0,
  textColor: "#ffffff",
  logoText: "DOXA • CÉLULA",
  songTitle: "",
  songAuthor: "",
  text: "",
  ref: ""
};

function loadDoxaRouterPrefs() {
  try {
    const savedList = JSON.parse(localStorage.getItem("doxa_router_presets_v1") || "null");
    if (Array.isArray(savedList) && savedList.length > 0) doxaRouterPresets = savedList;
    const savedActive = localStorage.getItem("doxa_reaper_remote_url") || "http://127.0.0.1:8080";
    doxaActiveRouterUrl = savedActive.replace(/\/+$/, "").replace(/\/doxa_.*$/i, "");
    androidCastRoom = (localStorage.getItem("doxa_android_cast_room") || String(Math.floor(1000 + Math.random() * 9000))).replace(/[^0-9A-Z]/gi, "").replace(/^DOXA/i, "") || String(Math.floor(1000 + Math.random() * 9000));
    localStorage.setItem("doxa_android_cast_room", androidCastRoom);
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
  window.open(doxaActiveRouterUrl + path, winName || "_blank");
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

function switchPaineisSubTab(sub) {
  doxaPaineisActiveSubTab = sub;
  ["louvor", "pc", "android", "fundos"].forEach(t => {
    document.getElementById("paineis-subview-" + t)?.classList.toggle("hidden", t !== sub);
    const b = document.getElementById("paineis-subtab-" + t);
    if (b) {
      b.className = (t === sub)
        ? "px-4 py-2 rounded-xl bg-amber-500 text-black text-xs font-black flex items-center gap-1.5 shadow"
        : "px-4 py-2 rounded-xl bg-black border border-slate-800 text-slate-300 hover:text-white text-xs font-bold flex items-center gap-1.5";
    }
  });
  if (sub === "louvor") {
    if (typeof renderMidiMapBadges === "function") renderMidiMapBadges();
    if (typeof updateStageSyncStatusUi === "function") updateStageSyncStatusUi();
  }
  if (sub === "android") {
    renderAndroidCastPanel();
    broadcastAndroidCastState();
  }
  if (sub === "fundos" && typeof syncDoxaDriveFundos === "function") {
    syncDoxaDriveFundos(false);
  }
}

function buildPanelCardHtml(item) {
  return `
    <div class="bg-slate-900 border border-slate-800 hover:border-amber-500/50 rounded-2xl p-4 flex flex-col justify-between gap-3 shadow-lg transition">
      <div class="space-y-2">
        <div class="flex items-center gap-2.5">
          <div class="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-300 shrink-0">
            <i class="fa-solid ${item.icon}"></i>
          </div>
          <div>
            <h3 class="text-sm font-black text-white leading-tight">${item.title}</h3>
            <span class="text-[10px] font-bold text-amber-300 uppercase">${item.badge}</span>
          </div>
        </div>
        <p class="text-xs text-slate-300 leading-relaxed">${item.desc}</p>
        <div class="px-2.5 py-1.5 rounded-lg bg-black border border-slate-800 font-mono text-[10px] text-amber-300 truncate">${doxaActiveRouterUrl}${item.path}</div>
      </div>
      <div class="flex flex-wrap items-center gap-1.5 pt-1">
        <button type="button" onclick="openExternalDoxaPanel('${item.path}', '${item.win}')" class="flex-1 py-2 px-3 rounded-xl bg-amber-500 text-black text-xs font-black flex items-center justify-center gap-1.5">
          <i class="fa-solid fa-up-right-from-square"></i><span>Abrir</span>
        </button>
        <button type="button" onclick="navigator.clipboard.writeText('${doxaActiveRouterUrl}${item.path}');this.textContent='✓ Copiado!';setTimeout(()=>this.textContent='Copiar Link',1400);" class="py-2 px-2.5 rounded-xl bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold">Copiar Link</button>
        <button type="button" onclick="downloadLocalReaperAsset('${item.dlPath}', '${item.dlName}')" class="py-2 px-2.5 rounded-xl bg-black border border-slate-700 text-amber-300 text-xs font-bold" title="Baixar ${item.dlName} para reaper_www_root">⬇</button>
      </div>
    </div>`;
}

// ============================================================================
// DOXA CÉLULA CAST v2 — PROJEÇÃO ANDROID -> SMART TV VIA HTTPS (SEM WEBRTC!)
// ============================================================================
let androidCastSending = false;

function getAndroidCastTopic() {
  const clean = String(androidCastRoom || "1000").replace(/[^A-Z0-9]/gi, "").replace(/^DOXA/i, "").toLowerCase();
  return "doxa_celula_cast_v2_" + (clean || "1000");
}

function getAndroidCastTvUrl() {
  const base = window.location.origin + window.location.pathname.replace(/index\.html$/i, "");
  return `${base.replace(/\/+$/, "")}/telao.html?s=${encodeURIComponent(androidCastRoom)}`;
}

function getAndroidCastShortTvUrl() {
  const base = window.location.origin + window.location.pathname.replace(/index\.html$/i, "");
  return `${base.replace(/\/+$/, "")}/tv.html`;
}

function startAndroidCastRoom(regenerate = false) {
  if (regenerate) {
    androidCastRoom = String(Math.floor(1000 + Math.random() * 9000));
    try { localStorage.setItem("doxa_android_cast_room", androidCastRoom); } catch (e) {}
  }
  renderAndroidCastPanel();
  broadcastAndroidCastState();
}

let _doxaCastLocalChannel = null;
function ensureDoxaCastLocalChannel() {
  if (_doxaCastLocalChannel || !("BroadcastChannel" in window)) return _doxaCastLocalChannel;
  try {
    _doxaCastLocalChannel = new BroadcastChannel("doxa_projecao_v1");
    _doxaCastLocalChannel.onmessage = (ev) => {
      if (ev && ev.data && ev.data.type === "REQUEST_STATE") {
        _doxaCastLocalChannel.postMessage({ type: "STATE", payload: androidCastState });
      }
    };
  } catch (e) {}
  return _doxaCastLocalChannel;
}

function broadcastAndroidCastState() {
  try { localStorage.setItem("doxa_proj_state_v1", JSON.stringify(androidCastState)); } catch (e) {}
  try {
    const ch = ensureDoxaCastLocalChannel();
    if (ch) ch.postMessage({ type: "STATE", payload: androidCastState });
  } catch (e) {}

  const pv = document.getElementById("android-cast-live-preview");
  if (pv) {
    if (androidCastState.mode === "black") pv.textContent = "[ TELA PRETA ]";
    else if (androidCastState.mode === "logo") pv.textContent = "[ LOGO DOXA ]";
    else if (androidCastState.mode === "title") pv.textContent = `CAPA: ${androidCastState.songTitle}${androidCastState.songAuthor ? " — " + androidCastState.songAuthor : ""}`;
    else if (androidCastState.mode === "bible") pv.textContent = `${androidCastState.ref}\n${androidCastState.text}`;
    else pv.textContent = androidCastState.text || "—";
  }

  const st = document.getElementById("android-cast-status");
  if (st) st.textContent = `⏳ Enviando para Sala ${androidCastRoom}...`;

  const topic = getAndroidCastTopic();
  const packet = JSON.stringify({ type: "STATE", ts: Date.now(), payload: androidCastState });

  // Backup paralelo no Google Apps Script (nunca bloqueado por AdBlock/TV)
  if (typeof scriptUrl !== "undefined" && scriptUrl && packet.length < 3500) {
    fetch(`${scriptUrl}?action=castSet&sala=${encodeURIComponent(androidCastRoom)}&data=${encodeURIComponent(packet)}`, { mode: "no-cors" }).catch(() => {});
  }

  // Envio principal via ntfy.sh (com fallback automático no-cors caso extensão/AdBlock bloqueie leitura de header)
  fetch("https://ntfy.sh/" + topic, {
    method: "POST",
    body: packet
  }).then(r => {
    if (st) st.textContent = r.ok
      ? `✓ No ar na Sala ${androidCastRoom}! (Na TV, acesse /tv.html e digite ${androidCastRoom})`
      : `⚠️ Falha temporária (${r.status}). Toque em "Reenviar".`;
  }).catch(() => {
    fetch("https://ntfy.sh/" + topic, {
      method: "POST",
      mode: "no-cors",
      body: packet
    }).then(() => {
      if (st) st.textContent = `✓ Enviado p/ Sala ${androidCastRoom} (Modo Compatibilidade). Se usar AdBlock, libere ntfy.sh.`;
    }).catch(() => {
      if (st) st.textContent = `✓ Tela local atualizada (Nuvem ntfy.sh bloqueada pelo navegador/AdBlock — desative o bloqueador para enviar à TV).`;
    });
  });
}

function stripChordsFromTxtForCast(rawTxt) {
  const clean = String(rawTxt || "").replace(/\r\n/g, "\n").replace(/\{\{C:|\}\}/g, "");
  const lines = clean.split("\n");
  const out = [];
  let block = [];
  lines.forEach(ln => {
    const tr = ln.trim();
    if (!tr) {
      if (block.length) { out.push(block.join("\n")); block = []; }
      return;
    }
    if (/^\[.*\]$/.test(tr)) {
      if (block.length) { out.push(block.join("\n")); block = []; }
      return;
    }
    if (typeof isChordLine === "function" && isChordLine(ln)) return;
    block.push(tr);
    if (block.length >= 2) { out.push(block.join("\n")); block = []; }
  });
  if (block.length) out.push(block.join("\n"));
  return out;
}

window.doxaAndroidSearchSong = function (val) {
  const drop = document.getElementById("android-cast-song-drop");
  if (!drop) return;
  const q = String(val || "").toLowerCase().trim();
  if (!q || typeof songs === "undefined") { drop.classList.add("hidden"); return; }
  const found = songs.filter(s => (s.musica || "").toLowerCase().includes(q) || (s.autor || "").toLowerCase().includes(q)).slice(0, 10);
  drop.innerHTML = found.map(s => `
    <button type="button" onclick="window.doxaAndroidPickSong(${s.id})" class="w-full text-left px-3 py-2 text-xs text-white hover:bg-amber-500/20 border-b border-slate-800 block">
      <strong>${s.musica}</strong> <span class="text-slate-400">${s.autor || ""}</span>
    </button>`).join("");
  drop.classList.remove("hidden");
};

window.doxaAndroidPickSong = async function (songId) {
  const s = (typeof songs !== "undefined") ? songs.find(x => Number(x.id) === Number(songId)) : null;
  if (!s) return;
  document.getElementById("android-cast-song-drop")?.classList.add("hidden");
  const inp = document.getElementById("android-cast-song-search");
  if (inp) inp.value = "";
  const info = (typeof getResolvedSongDetails === "function") ? getResolvedSongDetails(s) : s;
  androidCastState.songTitle = info.musica || "";
  androidCastState.songAuthor = info.autor || "";
  androidCastSlides = [{ type: "title", title: info.musica || "", author: info.autor || "" }];
  if (typeof extractAndCacheSongChordText === "function") {
    const raw = await extractAndCacheSongChordText(info);
    if (raw && raw.trim()) {
      stripChordsFromTxtForCast(raw).forEach(t => androidCastSlides.push({ type: "lyric", text: t }));
    }
  }
  androidCastSlideIdx = 0;
  androidCastState.mode = "title";
  androidCastState.text = info.musica || "";
  androidCastState.ref = "";
  broadcastAndroidCastState();
  renderAndroidCastSlides();
};

window.doxaAndroidPasteLyrics = function () {
  const p = prompt("Cole a letra separada por linha em branco (ou 2 linhas por slide):", "");
  if (p === null) return;
  const blocks = p.split(/\n\s*\n/).map(x => x.trim()).filter(Boolean).map(t => ({ type: "lyric", text: t }));
  const cover = (androidCastSlides[0] && androidCastSlides[0].type === "title") ? [androidCastSlides[0]] : [];
  androidCastSlides = [...cover, ...blocks];
  androidCastSlideIdx = cover.length ? 0 : (blocks.length ? 0 : -1);
  renderAndroidCastSlides();
};

window.doxaAndroidGoSlide = function (i) {
  if (i < 0 || i >= androidCastSlides.length) return;
  androidCastSlideIdx = i;
  const sl = androidCastSlides[i];
  if (sl.type === "title") {
    androidCastState.mode = "title";
    androidCastState.songTitle = sl.title;
    androidCastState.songAuthor = sl.author || "";
    androidCastState.text = sl.title;
    androidCastState.ref = "";
  } else {
    androidCastState.mode = "lyric";
    androidCastState.text = sl.text;
    androidCastState.ref = "";
  }
  broadcastAndroidCastState();
  renderAndroidCastSlides();
};

window.doxaAndroidStepSlide = function (d) {
  if (!androidCastSlides.length) return;
  const nxt = androidCastSlideIdx < 0 ? 0 : Math.max(0, Math.min(androidCastSlides.length - 1, androidCastSlideIdx + d));
  window.doxaAndroidGoSlide(nxt);
};

window.doxaAndroidSetMode = function (m) {
  androidCastState.mode = (androidCastState.mode === m) ? "lyric" : m;
  broadcastAndroidCastState();
};

window.doxaAndroidSetTheme = function (th) {
  androidCastState.themeId = th;
  broadcastAndroidCastState();
};

window.doxaAndroidProjectBible = async function () {
  const inp = document.getElementById("android-cast-bible-inp");
  const raw = (inp ? inp.value : "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const m = raw.match(/^([1-3]?\s?[a-z]+)\s+(\d+)[\s:.,]+(\d+)(?:\s*-\s*(\d+))?$/);
  if (!m) { alert("Use o formato: jo 3 16  ou  sl 23:1-3"); return; }
  let books = (typeof doxaBibleBooks !== "undefined" && Array.isArray(doxaBibleBooks) && doxaBibleBooks.length) ? doxaBibleBooks : null;
  if (!books) {
    try { const r = await fetch("./data/pt_nbv.json"); if (r.ok) books = await r.json(); } catch (e) {}
  }
  if (!books) { alert("Carregando Bíblia NBV..."); return; }
  const bk = m[1].replace(/\s+/g, ""), cap = parseInt(m[2], 10), v1 = parseInt(m[3], 10), v2 = m[4] ? parseInt(m[4], 10) : v1;
  const book = books.find(b => {
    const ab = String(b.abbrev || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const nm = String(b.name || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, "");
    return ab === bk || nm === bk || nm.startsWith(bk);
  });
  if (!book || !book.chapters || !book.chapters[cap - 1]) { alert("Referência não encontrada."); return; }
  const verses = book.chapters[cap - 1], arr = [];
  for (let v = v1; v <= Math.min(v2, verses.length); v++) if (verses[v - 1]) arr.push(verses[v - 1]);
  if (!arr.length) { alert("Versículo não encontrado."); return; }
  androidCastState.mode = "bible";
  androidCastState.ref = `${book.name} ${cap}:${v1}${v2 > v1 ? "-" + v2 : ""}`;
  androidCastState.text = arr.join(" ");
  broadcastAndroidCastState();
};

function renderAndroidCastSlides() {
  const el = document.getElementById("android-cast-slides");
  if (!el) return;
  if (!androidCastSlides.length) {
    el.innerHTML = `<div class="p-4 text-center text-xs text-slate-400 bg-black border border-slate-800 rounded-xl">Busque uma música do catálogo acima (extrai a letra limpa da cifra .TXT) ou clique em "Colar Letra".</div>`;
    return;
  }
  el.innerHTML = androidCastSlides.map((sl, i) => {
    const active = i === androidCastSlideIdx;
    const label = sl.type === "title" ? `CAPA: ${sl.title}${sl.author ? " — " + sl.author : ""}` : sl.text;
    return `
      <button type="button" onclick="window.doxaAndroidGoSlide(${i})" class="w-full text-left p-2.5 rounded-xl border text-xs transition ${active ? 'bg-amber-500/20 border-amber-400 text-white font-black' : 'bg-black border-slate-800 text-slate-300 font-semibold'}">
        <span class="text-[10px] font-black text-amber-300 mr-2">${sl.type === "title" ? "CAPA" : "#" + i}</span>
        <span class="whitespace-pre-line">${String(label).replace(/</g, "&lt;")}</span>
      </button>`;
  }).join("");
}

function renderAndroidCastPanel() {
  const url = getAndroidCastTvUrl();
  const urlEl = document.getElementById("android-cast-tv-url");
  const codeEl = document.getElementById("android-cast-room-code");
  const qrEl = document.getElementById("android-cast-qr");
  if (urlEl) urlEl.textContent = url;
  if (codeEl) codeEl.textContent = androidCastRoom;
  if (qrEl) qrEl.src = "https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=" + encodeURIComponent(url);
  renderAndroidCastSlides();
}

function renderPaineisView() {
  const presetsBox = document.getElementById("paineis-routers-list");
  const louvorCards = document.getElementById("paineis-louvor-cards");
  const pcCards = document.getElementById("paineis-pc-cards");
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

  if (louvorCards) {
    louvorCards.innerHTML = buildPanelCardHtml({
      title: "DOXA Remote (Controle de Palco REAPER)",
      desc: "Play, Stop, Fade Banda (mantendo Click/Guia/Pad), Pulo no Compasso, Loop ∞ por Região, Mixer L/C/R e Cifra ChartBuilder (Nashville/Capo/Só Letra).",
      icon: "fa-tablet-screen-button",
      path: "/doxa_reaper_remote.html",
      win: "DOXA_REMOTE_LOCAL",
      badge: "Líder / Operador",
      dlPath: "./Para_REAPER_www_root/doxa_reaper_remote.html",
      dlName: "doxa_reaper_remote.html"
    }) + `<div class="mt-3"></div>` + buildPanelCardHtml({
      title: "Palco da Banda (Retorno + Cifra Automática)",
      desc: "Link seguro (somente leitura) para os demais músicos no Wi-Fi da igreja: cada um escolhe Dividido, Só Cifra (Nashville/Capo/Tom individual) ou Só Retorno, atualizando sozinho conforme as Regiões avançam.",
      icon: "fa-users",
      path: "/doxa_banda.html",
      win: "DOXA_BANDA_LOCAL",
      badge: "Músicos da Banda",
      dlPath: "./Para_REAPER_www_root/doxa_banda.html",
      dlName: "doxa_banda.html"
    });
  }

  if (pcCards) {
    const pcPanels = [
      {
        title: "DOXA Painel Meia Tela (Notebook + Monitor Tempo)",
        desc: "Painel unificado em 1 tela para tocar e projetar: Prévia Ao Vivo da TV + REAPER (Play, Fade 5s + Logo, Loop, Abas, Regiões) + Slides, Bíblia NBV, Timer, Pix e 19 Temas.",
        icon: "fa-gauge-high",
        path: "/doxa_cockpit.html",
        win: "DOXA_COCKPIT_TOUCH",
        badge: "Notebook Meia Tela",
        dlPath: "./Para_REAPER_www_root/doxa_cockpit.html",
        dlName: "doxa_cockpit.html"
      },
      {
        title: "DOXA Projeção PC (Operador Completo)",
        desc: "Painel completo com Roteiro do culto, Capa, 19 Temas animados, Fundos do Drive, Timer, Bíblia NBV, Pix, Bateria REAPER e Letra REAPER sem atraso.",
        icon: "fa-tv",
        path: "/doxa_projecao_local.html",
        win: "DOXA_PROJ_LOCAL",
        badge: "Operador Telão",
        dlPath: "./Para_REAPER_www_root/doxa_projecao_local.html",
        dlName: "doxa_projecao_local.html"
      },
      {
        title: "Telão Local (2ª Tela / TV / Projetor)",
        desc: "Janela limpa para arrastar à TV/Projetor (duplo clique ou tecla F para Tela Cheia). Recebe temas 40fps, estilos limpos, Blur/Escurecer, Logo, Bíblia, Timer e Pix.",
        icon: "fa-display",
        path: "/telao_local.html",
        win: "DOXA_TELAO_LOCAL",
        badge: "2ª Tela / TV",
        dlPath: "./Para_REAPER_www_root/telao_local.html",
        dlName: "telao_local.html"
      },
      {
        title: "Retorno de Palco (Para a Banda)",
        desc: "Mostra em fonte gigante a frase atual no telão, a próxima frase em destaque e o relógio do culto.",
        icon: "fa-microphone-lines",
        path: "/obs.html?mode=retorno",
        win: "DOXA_RETORNO_LOCAL",
        badge: "Monitor Banda",
        dlPath: "./Para_REAPER_www_root/obs.html",
        dlName: "obs.html"
      },
      {
        title: "OBS Lower Third (Transmissão / Live)",
        desc: "Faixa inferior transparente (ou &chroma=1 para fundo verde) pronta para colar como Fonte de Navegador no OBS Studio.",
        icon: "fa-satellite-dish",
        path: "/obs.html",
        win: "DOXA_OBS_LOCAL",
        badge: "OBS Studio",
        dlPath: "./Para_REAPER_www_root/obs.html",
        dlName: "obs.html"
      }
    ];
    pcCards.innerHTML = pcPanels.map(buildPanelCardHtml).join("");
  }

  switchPaineisSubTab(doxaPaineisActiveSubTab);
}

function ensurePaineisDomAndNav() {
  loadDoxaRouterPrefs();

  const mainEl = document.querySelector("main");
  if (mainEl && !document.getElementById("view-paineis")) {
    const sec = document.createElement("section");
    sec.id = "view-paineis";
    sec.className = "hidden space-y-4 pb-20";
    sec.innerHTML = `
      <div class="bg-slate-900 border border-amber-500/40 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-xl">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-300 text-lg shrink-0">
            <i class="fa-solid fa-table-cells-large"></i>
          </div>
          <div>
            <h2 class="text-base sm:text-lg font-black text-white leading-tight">Central de Painéis DOXA</h2>
            <p class="text-xs text-slate-400">Louvor (Remote + MIDI USB + Sync) • Projeção PC • Projeção Android (Célula) • Fundos (Drive)</p>
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-1.5">
          <button type="button" id="paineis-subtab-louvor" onclick="switchPaineisSubTab('louvor')" class="px-4 py-2 rounded-xl bg-amber-500 text-black text-xs font-black flex items-center gap-1.5 shadow"><i class="fa-solid fa-guitar"></i><span>Louvor (Remote)</span></button>
          <button type="button" id="paineis-subtab-pc" onclick="switchPaineisSubTab('pc')" class="px-4 py-2 rounded-xl bg-black border border-slate-800 text-slate-300 text-xs font-bold flex items-center gap-1.5"><i class="fa-solid fa-desktop"></i><span>Projeção PC</span></button>
          <button type="button" id="paineis-subtab-android" onclick="switchPaineisSubTab('android')" class="px-4 py-2 rounded-xl bg-black border border-slate-800 text-slate-300 text-xs font-bold flex items-center gap-1.5"><i class="fa-brands fa-android text-emerald-400"></i><span>Projeção Android (Célula)</span></button>
          <button type="button" id="paineis-subtab-fundos" onclick="switchPaineisSubTab('fundos')" class="px-4 py-2 rounded-xl bg-black border border-slate-800 text-slate-300 text-xs font-bold flex items-center gap-1.5"><i class="fa-solid fa-images text-amber-400"></i><span>Fundos (Drive)</span></button>
        </div>
      </div>

      <!-- SUB-ABA 1: LOUVOR (DOXA REMOTE + MIDI USB + SINCRONIZAR PALCO) -->
      <div id="paineis-subview-louvor" class="space-y-4">
        <div class="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3 shadow-lg">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="text-xs font-black uppercase text-amber-300"><i class="fa-solid fa-network-wired mr-1.5"></i>Roteador / IP do REAPER</span>
            <span class="text-[11px] text-slate-400">Usado no DOXA Remote e nos painéis de Projeção PC</span>
          </div>
          <div id="paineis-routers-list" class="flex flex-wrap gap-2"></div>
          <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800">
            <input type="text" id="paineis-custom-ip" placeholder="http://192.168.15.97:8080" class="flex-1 min-w-[200px] px-3 py-2 bg-black border border-slate-700 rounded-xl text-xs font-mono text-white" />
            <button type="button" onclick="applyCustomDoxaRouterIp()" class="px-3.5 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs font-bold">Usar IP</button>
            <button type="button" onclick="saveNewDoxaRouterPreset()" class="px-3.5 py-2 rounded-xl bg-amber-500 text-black text-xs font-black">+ Salvar Roteador</button>
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
          <div id="paineis-louvor-cards"></div>

          <!-- CARD MIDI USB / PEDAL (MOVIDO DO BOTÃO FLUTUANTE) -->
          <div class="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3 shadow-lg">
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-2">
                <div class="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-300"><i class="fa-solid fa-plug"></i></div>
                <div>
                  <h3 class="text-sm font-black text-white">MIDI USB / Pedal</h3>
                  <span id="doxa-midi-usb-status" class="text-[10px] text-slate-400">Desconectado</span>
                </div>
              </div>
              <button type="button" onclick="if(typeof connectUsbMidiController==='function') connectUsbMidiController()" class="px-3 py-1.5 rounded-xl bg-amber-500 text-black text-xs font-black">Conectar</button>
            </div>
            <p class="text-xs text-slate-400">Toque em um comando abaixo e pise no pedal (ou aperte o botão do teclado USB) para mapear:</p>
            <div class="grid grid-cols-2 gap-2 text-xs">
              <button type="button" onclick="if(typeof startMidiLearnFor==='function') startMidiLearnFor('nextSong')" class="p-2 rounded-xl bg-black border border-slate-800 hover:border-amber-500/50 text-left">
                <strong class="text-white block">Próx. Música</strong>
                <span id="midimap-nextSong" class="text-[10px] font-mono text-slate-400">Não mapeado</span>
              </button>
              <button type="button" onclick="if(typeof startMidiLearnFor==='function') startMidiLearnFor('prevSong')" class="p-2 rounded-xl bg-black border border-slate-800 hover:border-amber-500/50 text-left">
                <strong class="text-white block">Música Ant.</strong>
                <span id="midimap-prevSong" class="text-[10px] font-mono text-slate-400">Não mapeado</span>
              </button>
              <button type="button" onclick="if(typeof startMidiLearnFor==='function') startMidiLearnFor('toggleScroll')" class="p-2 rounded-xl bg-black border border-slate-800 hover:border-amber-500/50 text-left">
                <strong class="text-white block">Auto-Scroll</strong>
                <span id="midimap-toggleScroll" class="text-[10px] font-mono text-slate-400">Não mapeado</span>
              </button>
              <button type="button" onclick="if(typeof startMidiLearnFor==='function') startMidiLearnFor('togglePad')" class="p-2 rounded-xl bg-black border border-slate-800 hover:border-amber-500/50 text-left">
                <strong class="text-white block">Pad do Tom</strong>
                <span id="midimap-togglePad" class="text-[10px] font-mono text-slate-400">Não mapeado</span>
              </button>
            </div>
          </div>

          <!-- CARD SINCRONIZAR PALCO (MOVIDO DO BOTÃO FLUTUANTE) -->
          <div class="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3 shadow-lg">
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-2">
                <div class="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-300"><i class="fa-solid fa-tower-broadcast"></i></div>
                <div>
                  <h3 class="text-sm font-black text-white">Sincronizar Palco</h3>
                  <span id="stage-sync-status-lbl" class="text-[10px] text-amber-300 font-bold">Desligado</span>
                </div>
              </div>
            </div>
            <p class="text-xs text-slate-400">Quando o Líder muda de música ou transpõe o tom no Palco, os celulares/tablets da banda acompanham automaticamente.</p>
            <div class="space-y-2">
              <select id="stage-sync-role-select" onchange="if(typeof saveStageSyncConfig==='function') saveStageSyncConfig()" class="w-full px-3 py-2 rounded-xl bg-black border border-slate-700 text-xs text-white font-bold">
                <option value="OFF">Desligado (Individual)</option>
                <option value="LEADER">Líder (Envia música e tom)</option>
                <option value="BAND">Banda (Segue o Líder)</option>
              </select>
              <input type="text" id="stage-sync-url-input" onchange="if(typeof saveStageSyncConfig==='function') saveStageSyncConfig()" placeholder="http://192.168.15.97:8080 ou URL Firebase" class="w-full px-3 py-2 rounded-xl bg-black border border-slate-700 text-xs font-mono text-white" />
            </div>
          </div>
        </div>
      </div>

      <!-- SUB-ABA 2: PROJEÇÃO PC (REAPER) -->
      <div id="paineis-subview-pc" class="hidden space-y-4">
        <div id="paineis-pc-cards" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5"></div>
      </div>

      <!-- SUB-ABA 3: PROJEÇÃO ANDROID (CÉLULA — SEM NOTEBOOK!) -->
      <div id="paineis-subview-android" class="hidden space-y-4">
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <!-- CONEXÃO CELULAR -> SMART TV (P2P WEBRTC + QR CODE) -->
          <div class="lg:col-span-5 bg-slate-900 border border-emerald-500/40 rounded-2xl p-4 space-y-3 shadow-xl">
            <div class="flex items-center justify-between gap-2">
              <div>
                <span class="text-[10px] font-black uppercase text-emerald-400">DOXA Célula Cast (Sem Notebook)</span>
                <h3 class="text-sm font-black text-white">Celular Roteando → Smart TV</h3>
              </div>
              <button type="button" onclick="window.doxaAndroidEditRoom()" title="Clique para digitar o mesmo código de sala de outro aparelho" id="android-cast-room-code" class="px-2.5 py-1 rounded-xl bg-black hover:bg-amber-500 hover:text-black border border-amber-500/40 font-mono text-xs font-black text-amber-300 transition">—</button>
            </div>
            <p id="android-cast-status" class="text-xs text-amber-200 bg-black border border-slate-800 rounded-xl px-3 py-2">
              Sala pronta automaticamente! Na Smart TV, acesse /tv.html e digite os 4 números acima — ou leia o QR Code abaixo.
            </p>
            <div class="flex items-center gap-3 bg-black border border-slate-800 rounded-xl p-3">
              <img id="android-cast-qr" class="w-24 h-24 rounded-lg bg-white p-1 shrink-0" alt="QR Code TV" />
              <div class="min-w-0 space-y-1.5 flex-1">
                <span class="text-[10px] font-bold uppercase text-slate-400 block">Endereço para abrir na Smart TV:</span>
                <div id="android-cast-tv-url" class="text-[10px] font-mono text-amber-300 break-all"></div>
                <div class="flex flex-wrap gap-1.5 pt-1">
                  <button type="button" onclick="startAndroidCastRoom(false)" class="px-3 py-1.5 rounded-lg bg-emerald-500 text-black text-xs font-black">📡 Reenviar</button>
                  <button type="button" onclick="startAndroidCastRoom(true)" class="px-2.5 py-1.5 rounded-lg bg-slate-800 text-slate-200 text-[11px] font-bold">↻ Nova</button>
                  <button type="button" onclick="navigator.clipboard.writeText(getAndroidCastTvUrl());this.textContent='✓';" class="px-2.5 py-1.5 rounded-lg bg-slate-800 text-amber-300 text-[11px] font-bold">Copiar</button>
                </div>
              </div>
            </div>

            <!-- PLANO B: ESPELHAMENTO DIRETO (SMART VIEW / CHROMECAST / CABO HDMI) -->
            <div class="pt-2 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <span class="text-[11px] text-slate-400">TV sem navegador? Use espelhamento:</span>
              <button type="button" onclick="window.open('./telao.html','DOXA_MIRROR_TV')" class="px-3 py-1.5 rounded-xl bg-slate-800 border border-amber-500/40 text-amber-300 text-xs font-bold">📺 Abrir Telão p/ Espelhar</button>
            </div>
          </div>

          <!-- CONTROLADOR TOUCH ANDROID (LETRA, SLIDES, BÍBLIA NBV, TEMAS) -->
          <div class="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3 shadow-xl">
            <div class="bg-black border border-amber-500/40 rounded-xl p-3 text-center">
              <span class="text-[10px] font-black uppercase text-amber-400 block mb-1">No Ar na TV da Célula</span>
              <div id="android-cast-live-preview" class="text-sm font-black text-white whitespace-pre-line">[ LOGO DOXA ]</div>
            </div>

            <div class="grid grid-cols-4 gap-1.5">
              <button type="button" onclick="window.doxaAndroidStepSlide(-1)" class="py-2.5 rounded-xl bg-slate-800 text-white text-xs font-black">◀ Ant</button>
              <button type="button" onclick="window.doxaAndroidStepSlide(1)" class="py-2.5 rounded-xl bg-amber-500 text-black text-xs font-black">▶ Próx</button>
              <button type="button" onclick="window.doxaAndroidSetMode('logo')" class="py-2.5 rounded-xl bg-slate-800 border border-amber-500/40 text-amber-300 text-xs font-black">Logo</button>
              <button type="button" onclick="window.doxaAndroidSetMode('black')" class="py-2.5 rounded-xl bg-black border border-slate-700 text-slate-300 text-xs font-bold">Preto</button>
            </div>

            <!-- BUSCAR MÚSICA DO CATÁLOGO OU COLAR LETRA -->
            <div class="flex gap-1.5">
              <div class="relative flex-1">
                <input id="android-cast-song-search" oninput="window.doxaAndroidSearchSong(this.value)" placeholder="Buscar música do DOXA (extrai letra da cifra .TXT)..." class="w-full px-3 py-2 bg-black border border-slate-700 rounded-xl text-xs text-white" />
                <div id="android-cast-song-drop" class="hidden absolute left-0 right-0 mt-1 bg-slate-950 border border-amber-500/50 rounded-xl max-h-48 overflow-y-auto z-30"></div>
              </div>
              <button type="button" onclick="window.doxaAndroidPasteLyrics()" class="px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-amber-300 text-xs font-bold shrink-0">📋 Colar</button>
            </div>

            <!-- BÍBLIA NBV + TEMA RÁPIDO -->
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div class="flex gap-1.5">
                <input id="android-cast-bible-inp" onkeydown="if(event.key==='Enter')window.doxaAndroidProjectBible()" placeholder="Bíblia: jo 3 16 ou sl 23:1-3" class="flex-1 px-3 py-2 bg-black border border-slate-700 rounded-xl text-xs text-white" />
                <button type="button" onclick="window.doxaAndroidProjectBible()" class="px-3 py-2 rounded-xl bg-amber-500 text-black text-xs font-black">📖</button>
              </div>
              <select onchange="window.doxaAndroidSetTheme(this.value)" class="px-3 py-2 bg-black border border-slate-700 rounded-xl text-xs text-amber-300 font-bold">
                <option value="ouro_liquido">Tema: Ouro Líquido</option>
                <option value="nuvens_suaves">Tema: Nuvens Suaves</option>
                <option value="raios_luz">Tema: Raios de Luz</option>
                <option value="particulas_azuis">Tema: Partículas Azuis</option>
                <option value="gradiente_minimal">Tema: Gradiente Minimal</option>
                <option value="por_do_sol">Tema: Pôr do Sol Worship</option>
                <option value="aurora_teal">Tema: Aurora Worship</option>
                <option value="ceu_estrelado">Tema: Noite de Adoração</option>
              </select>
            </div>

            <div id="android-cast-slides" class="space-y-1.5 max-h-[260px] overflow-y-auto custom-scroll pr-1"></div>
          </div>
        </div>
      </div>

      <!-- SUB-ABA 4: FUNDOS DO GOOGLE DRIVE (INTEGRADO AO PAINEL DE PROJEÇÃO) -->
      <div id="paineis-subview-fundos" class="hidden space-y-4">
        <div class="bg-slate-900 border border-amber-500/40 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-xl">
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-300 text-lg shrink-0">
              <i class="fa-solid fa-images"></i>
            </div>
            <div>
              <h3 class="text-sm sm:text-base font-black text-white">Galeria de Fundos (Google Drive)</h3>
              <p class="text-xs text-slate-400">Envie imagens ou vídeos para a pasta <code>Fundos</code> do Drive e use na Projeção PC ou Android</p>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <a id="fundos-open-drive-btn" href="#" target="_blank" class="hidden px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-amber-300 text-xs font-bold items-center gap-1.5">
              <i class="fa-brands fa-google-drive"></i><span>Abrir Pasta Drive</span>
            </a>
            <button type="button" onclick="syncDoxaDriveFundos(true)" class="px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-amber-300 text-xs font-bold flex items-center gap-1.5">
              <i class="fa-solid fa-arrows-rotate" id="fundos-sync-icon"></i><span>Sincronizar</span>
            </button>
            <label class="px-3.5 py-2 rounded-xl bg-amber-500 text-black text-xs font-black cursor-pointer flex items-center gap-1.5 shadow">
              <i class="fa-solid fa-cloud-arrow-up"></i><span>Enviar Fundo p/ o Drive</span>
              <input type="file" accept="image/*,video/*" class="hidden" onchange="uploadFundoToGoogleDrive(this)" />
            </label>
          </div>
        </div>
        <div id="fundos-upload-status" class="hidden p-3 rounded-xl bg-black border border-amber-500/40 text-xs text-slate-200"></div>
        <div id="fundos-drive-grid" class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5"></div>
      </div>
    `;
    mainEl.appendChild(sec);
  }

  // Oculta as abas antigas "REAPER Remote" e "Projeção" no menu lateral (agora unificadas em Painéis)
  ["tab-remote", "drawer-tab-remote", "tab-projecao", "drawer-tab-projecao"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = "none";
  });

  const drawerList = document.querySelector("#side-drawer .space-y-1\\.5");
  const drawerDivider = drawerList ? drawerList.querySelector(".pt-2.border-t") : null;
  if (drawerList && !document.getElementById("drawer-tab-paineis")) {
    const db = document.createElement("button");
    db.id = "drawer-tab-paineis";
    db.type = "button";
    db.onclick = () => { if (typeof closeSideDrawer === "function") closeSideDrawer(); switchTab("paineis"); };
    db.className = "w-full px-3.5 py-2.5 rounded-xl text-left text-sm font-semibold flex items-center justify-between text-slate-300 hover:bg-slate-800";
    db.innerHTML = `<span class="flex items-center gap-3"><i class="fa-solid fa-table-cells-large w-5 text-center text-amber-400"></i><span>Painéis (Remote, PC & Android)</span></span>`;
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
    renderPaineisView();
    window.scrollTo({ top: 0 });
    return;
  }
  document.getElementById("view-paineis")?.classList.add("hidden");
  _prevSwitchTabBeforePaineis(tab);
};

ensurePaineisDomAndNav();
