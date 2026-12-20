
// ============================================================================
// DOXA v6.0.0 — MÓDULO PALCO TXT-FIRST + NOTAS PESSOAIS + MIDI USB + STAGE SYNC
//               + PONTE AUTOMÁTICA .TXT PARA O DOXA REMOTE AO EXPORTAR .RPP
// ============================================================================

// ----------------------------------------------------------------------------
// 1. NOTAS INDIVIDUAIS POR MÚSICO / TIMBRE (LOCAL NO APARELHO)
// ----------------------------------------------------------------------------
function getPersonalMusicianNote(musica) {
  if (!musica) return "";
  try {
    return localStorage.getItem("doxa_musician_note_" + normalizeSongKey(musica)) || "";
  } catch (e) { return ""; }
}

function savePersonalMusicianNote(musica, value) {
  if (!musica) return;
  try {
    localStorage.setItem("doxa_musician_note_" + normalizeSongKey(musica), String(value || "").trim());
  } catch (e) {}
}

// ----------------------------------------------------------------------------
// 2. REESCRITA LIMPA DE renderPalco() — TXT-FIRST (SEM IFRAME DE PDF LEGADO!)
// ----------------------------------------------------------------------------
renderPalco = function() {
  stageToneOffsets = {};
  stageInteractiveActive = {};
  stageRawChordTexts = {};

  const sel = document.getElementById("palco-select-repertorio");
  const rep = repertorios.find(r => r.id === Number(sel?.value || selectedRepertorioId)) || findNextUpcomingRepertorio();
  const container = document.getElementById("palco-content");
  if (!rep || !container) return;

  const repView = document.getElementById("view-repertorios");
  if (repView && !repView.classList.contains("hidden")) {
    document.getElementById("stage-pro-toolbar")?.classList.remove("hidden");
  }

  const ensaioData = (typeof getEnsaioDataForRep === "function") ? getEnsaioDataForRep(rep) : null;

  container.innerHTML = (rep.itens || []).map((it, i) => {
    const info = getResolvedSongDetails(it);
    const safeTom = String(info.tom || "-").replace(/'/g, "\\'");
    const safeMusica = String(info.musica || "").replace(/'/g, "\\'");
    const bpmVal = extractNumericBpm(info.tempo) || 120;
    const tempoStr = info.tempo ? (/bpm/i.test(info.tempo) ? info.tempo : `${info.tempo} BPM`) : "";
    const personalNote = getPersonalMusicianNote(info.musica).replace(/"/g, "&quot;");
    const rehearsalNote = (ensaioData && ensaioData.songNotes && ensaioData.songNotes[i]) ? ensaioData.songNotes[i] : "";

    return `
      <div id="stage-song-card-${i}" class="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3 shadow-lg">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="space-y-1.5 min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-xs font-bold uppercase text-amber-300">${i + 1}. ${it.momento || "Louvor"}</span>
              ${tempoStr ? `<span class="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30"><i class="fa-solid fa-gauge-high mr-1"></i>${tempoStr}</span>` : ""}
              ${(info.ref && info.ref !== "-") ? `<span class="text-[11px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300"><i class="fa-solid fa-book-bible mr-1 text-amber-300"></i>${info.ref}</span>` : ""}
            </div>
            <h4 class="text-xl font-extrabold text-white">${info.musica}</h4>
            <p class="text-xs text-slate-400">${info.autor}</p>
            ${rehearsalNote ? `<div class="text-xs px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-200"><strong class="text-amber-300 uppercase text-[10px] mr-1">Ensaio:</strong>${rehearsalNote}</div>` : ""}
            <div class="flex flex-wrap items-center gap-2 pt-1">
              <button type="button" onclick="openSongChordFullscreen(${i})" class="px-3 py-1.5 rounded-xl bg-indigo-600 text-black text-xs font-extrabold flex items-center gap-1.5 shadow"><i class="fa-solid fa-expand"></i><span>Tela Cheia</span></button>
              <button type="button" onclick="gerarPdfDoxaIndividual(repertorios.find(r=>r.id===${rep.id})?.itens[${i}], stageToneOffsets[${i}] || 0, { momento: '${String(it.momento || "").replace(/'/g, "\\'")}', dia: '${String(rep.dia || "").replace(/'/g, "\\'")}', rehearsalNote: '${String(rehearsalNote || "").replace(/'/g, "\\'")}' })" class="px-3 py-1.5 rounded-xl bg-slate-800 border border-amber-500/40 text-amber-300 text-xs font-extrabold flex items-center gap-1.5"><i class="fa-solid fa-file-pdf"></i><span>Baixar PDF</span></button>
              <button type="button" onclick="toggleStageChordBox(${i})" class="px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold">Mostrar/Ocultar</button>
              ${info.audio ? `<a href="${info.audio}" target="_blank" class="px-2.5 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-amber-300 text-xs font-bold flex items-center gap-1"><i class="fa-brands fa-youtube"></i><span>YT</span></a>` : ""}
              ${info.cifra ? `<a href="${info.cifra}" target="_blank" class="px-2.5 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-amber-300 text-xs font-bold flex items-center gap-1"><i class="fa-solid fa-guitar"></i><span>CifraClub</span></a>` : ""}
              ${info.letra ? `<a href="${info.letra}" target="_blank" class="px-2.5 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-amber-300 text-xs font-bold flex items-center gap-1"><i class="fa-solid fa-file-lines"></i><span>Letra</span></a>` : ""}
            </div>
          </div>

          <div class="text-center bg-black border border-amber-500/40 rounded-2xl px-5 py-2.5 shrink-0">
            <span class="text-[10px] text-slate-400 block">TOM</span>
            <span id="stage-tom-val-${i}" class="text-2xl font-black text-amber-400">${info.tom}</span>
            <div class="tom-shift-controls flex items-center justify-center gap-1 mt-1.5 pt-1 border-t border-slate-800">
              <button type="button" onclick="shiftStageSongKey(${i}, '${safeTom}', -1)" class="w-7 h-6 rounded bg-slate-900 hover:bg-amber-500 hover:text-black text-slate-200 text-xs font-black" title="Baixar meio tom (-1)">-</button>
              <button type="button" onclick="startStageMetronomeAt(${bpmVal})" class="px-2 h-6 rounded bg-amber-500/20 text-amber-300 text-[10px] font-extrabold" title="Click neste BPM">🥁 ${bpmVal}</button>
              <button type="button" onclick="shiftStageSongKey(${i}, '${safeTom}', 1)" class="w-7 h-6 rounded bg-slate-900 hover:bg-amber-500 hover:text-black text-slate-200 text-xs font-black" title="Subir meio tom (+1)">+</button>
            </div>
          </div>
        </div>

        <!-- NOTAS PESSOAIS DO MÚSICO (SALVO SÓ NESTE APARELHO) -->
        <div class="flex items-center gap-2 bg-black/80 border border-slate-800 rounded-xl px-3 py-1.5">
          <i class="fa-solid fa-note-sticky text-amber-400 text-xs shrink-0" title="Anotação pessoal salva apenas no seu aparelho"></i>
          <input type="text" value="${personalNote}" oninput="savePersonalMusicianNote('${safeMusica}', this.value)" placeholder="Minhas anotações pessoais (ex: Patch 042, Capo casa 2, entrar no verso 2 — salvo só neste aparelho)..." class="w-full bg-transparent text-xs text-slate-200 placeholder-slate-500 focus:outline-none" />
        </div>

        <!-- ÁREA DA CIFRA .TXT INTERATIVA (SEM IFRAME DE PDF!) -->
        <div id="stage-chord-box-${i}" class="${allStageChordsVisible ? '' : 'hidden'} pt-2 border-t border-slate-800">
          <div class="p-6 text-center text-xs text-slate-400 bg-black rounded-xl border border-slate-800">
            <i class="fa-solid fa-spinner fa-spin mr-2 text-amber-400"></i>Carregando cifra .TXT de <strong>${info.musica}</strong>...
          </div>
        </div>
      </div>`;
  }).join("");

  // Carrega automaticamente a cifra .TXT interativa de cada música do culto
  (rep.itens || []).forEach((it, i) => {
    loadStageSongTxtAuto(i, it);
  });
};

async function loadStageSongTxtAuto(idx, item) {
  const info = getResolvedSongDetails(item);
  const txt = await extractAndCacheSongChordText(info);
  const box = document.getElementById(`stage-chord-box-${idx}`);
  if (!box) return;
  if (txt && txt.trim()) {
    stageRawChordTexts[idx] = txt;
    stageInteractiveActive[idx] = true;
    renderInteractiveChordBox(idx);
  } else {
    box.innerHTML = `
      <div class="p-4 bg-black border border-slate-800 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
        <span>Nenhuma cifra <code>.txt</code> encontrada ainda para <strong>${info.musica}</strong>.</span>
        <button type="button" onclick="activateInteractiveChordMode(${idx}, true)" class="px-3 py-1.5 rounded-lg bg-amber-500 text-black font-extrabold">📋 Colar Cifra (.TXT)</button>
      </div>`;
  }
}

// Sobrescreve renderInteractiveChordBox para remover botão "Ver PDF Original" (TXT-First limpo!)
const _prevRenderInteractiveChordBoxV6 = renderInteractiveChordBox;
renderInteractiveChordBox = function(idx) {
  _prevRenderInteractiveChordBoxV6(idx);
  const box = document.getElementById(`stage-chord-box-${idx}`);
  if (!box) return;
  box.querySelectorAll("button").forEach(b => {
    if (b.textContent && b.textContent.includes("Ver PDF Original")) b.remove();
  });
};

// Adiciona campo de Anotação Pessoal também no Palco Avulso (Banco de Músicas)
const _prevOpenBankStageV6 = openSongFromBankInStageMode;
openSongFromBankInStageMode = async function(songId) {
  await _prevOpenBankStageV6(songId);
  const modal = document.getElementById("bank-stage-modal");
  if (!modal || !bankStageActiveSong) return;
  let noteBar = document.getElementById("bank-stage-personal-note-bar");
  if (!noteBar) {
    noteBar = document.createElement("div");
    noteBar.id = "bank-stage-personal-note-bar";
    noteBar.className = "bg-black border-b border-slate-800 px-4 py-1.5 flex items-center gap-2 shrink-0";
    const body = document.getElementById("bank-stage-body");
    if (body) body.insertAdjacentElement("beforebegin", noteBar);
  }
  const val = getPersonalMusicianNote(bankStageActiveSong.musica).replace(/"/g, "&quot;");
  const safeName = String(bankStageActiveSong.musica).replace(/'/g, "\\'");
  noteBar.innerHTML = `
    <i class="fa-solid fa-note-sticky text-amber-400 text-xs shrink-0"></i>
    <input type="text" value="${val}" oninput="savePersonalMusicianNote('${safeName}', this.value)" placeholder="Minhas anotações pessoais (timbre, patch, capo, dica — salvo só neste aparelho)..." class="w-full bg-transparent text-xs text-slate-200 placeholder-slate-500 focus:outline-none" />`;
};

// ----------------------------------------------------------------------------
// 3. CONTROLE VIA CABO MIDI / USB NO MODO PALCO (WEB MIDI API + MIDI LEARN)
// ----------------------------------------------------------------------------
let doxaMidiAccess = null;
let doxaMidiLearnTarget = null;
let doxaMidiMappings = {
  nextSong: null,
  prevSong: null,
  toggleScroll: null,
  togglePad: null
};

function loadDoxaMidiMappings() {
  try {
    const raw = localStorage.getItem("doxa_usb_midi_map_v1");
    if (raw) doxaMidiMappings = Object.assign(doxaMidiMappings, JSON.parse(raw));
  } catch (e) {}
}

function saveDoxaMidiMappings() {
  try { localStorage.setItem("doxa_usb_midi_map_v1", JSON.stringify(doxaMidiMappings)); } catch (e) {}
}

function formatMidiKey(status, data1) {
  const type = status & 0xf0;
  const ch = (status & 0x0f) + 1;
  const lbl = type === 0x90 ? "Note" : (type === 0xb0 ? "CC" : (type === 0xc0 ? "PC" : "MIDI"));
  return `${lbl}:${ch}:${data1}`;
}

async function connectUsbMidiController() {
  const stEl = document.getElementById("doxa-midi-usb-status");
  if (!navigator.requestMIDIAccess) {
    if (stEl) stEl.textContent = "Navegador sem Web MIDI (use Chrome/Edge via USB)";
    return;
  }
  try {
    doxaMidiAccess = await navigator.requestMIDIAccess();
    bindAllMidiInputs();
    doxaMidiAccess.onstatechange = () => bindAllMidiInputs();
  } catch (err) {
    if (stEl) stEl.textContent = "Permissão MIDI negada";
  }
}

function bindAllMidiInputs() {
  if (!doxaMidiAccess) return;
  const names = [];
  for (const input of doxaMidiAccess.inputs.values()) {
    names.push(input.name || "Controlador USB");
    input.onmidimessage = onDoxaUsbMidiMessage;
  }
  const stEl = document.getElementById("doxa-midi-usb-status");
  if (stEl) {
    stEl.textContent = names.length ? `🔌 Conectado: ${names.join(", ")}` : "Conecte o cabo USB/MIDI...";
  }
}

function startMidiLearnFor(actionKey) {
  doxaMidiLearnTarget = actionKey;
  if (!doxaMidiAccess) connectUsbMidiController();
  renderMidiMapBadges();
}

function clearMidiMapping(actionKey) {
  doxaMidiMappings[actionKey] = null;
  saveDoxaMidiMappings();
  renderMidiMapBadges();
}

function renderMidiMapBadges() {
  ["nextSong", "prevSong", "toggleScroll", "togglePad"].forEach(k => {
    const el = document.getElementById("midimap-" + k);
    if (!el) return;
    if (doxaMidiLearnTarget === k) {
      el.textContent = "Pressione botão/pedal...";
      el.className = "text-[10px] font-black text-amber-300 animate-pulse";
    } else {
      el.textContent = doxaMidiMappings[k] || "Não mapeado";
      el.className = "text-[10px] font-mono text-slate-400";
    }
  });
}

function onDoxaUsbMidiMessage(msg) {
  const [status, data1, data2] = msg.data;
  const type = status & 0xf0;
  // Ignora Note Off e CC valor 0 (evita disparo duplo ao soltar o pedal)
  if (type === 0x80) return;
  if (type === 0x90 && data2 === 0) return;
  if (type === 0xb0 && data2 < 64) return;
  if (type !== 0x90 && type !== 0xb0 && type !== 0xc0) return;

  const key = formatMidiKey(status, data1);

  if (doxaMidiLearnTarget) {
    doxaMidiMappings[doxaMidiLearnTarget] = key;
    doxaMidiLearnTarget = null;
    saveDoxaMidiMappings();
    renderMidiMapBadges();
    return;
  }

  if (key === doxaMidiMappings.nextSong) stepStageSong(1);
  else if (key === doxaMidiMappings.prevSong) stepStageSong(-1);
  else if (key === doxaMidiMappings.toggleScroll) toggleStageAutoScroll();
  else if (key === doxaMidiMappings.togglePad) {
    const sel = document.getElementById("palco-select-repertorio");
    const rep = repertorios.find(r => r.id === Number(sel?.value || selectedRepertorioId)) || findNextUpcomingRepertorio();
    const curItem = rep && rep.itens ? rep.itens[stageCurrentSongIndex || 0] : null;
    const tom = curItem ? transposeChordToken(getResolvedSongDetails(curItem).tom || "C", stageToneOffsets[stageCurrentSongIndex || 0] || 0) : "C";
    if (typeof triggerPadKey === "function") triggerPadKey(tom);
  }
}

// ----------------------------------------------------------------------------
// 4. SINCRONIZAÇÃO DE PALCO (LÍDER -> BANDA) VIA REAPER LOCAL OU FIREBASE
// ----------------------------------------------------------------------------
let stageSyncRole = "OFF"; // "OFF" | "LEADER" | "BAND"
let stageSyncEndpoint = "";
let stageSyncTimer = null;
let stageSyncLastTs = 0;

function loadStageSyncPrefs() {
  try {
    stageSyncEndpoint = localStorage.getItem("doxa_stage_sync_url") || "";
    stageSyncRole = localStorage.getItem("doxa_stage_sync_role") || "OFF";
  } catch (e) {}
}

function saveStageSyncConfig() {
  const inp = document.getElementById("stage-sync-url-input");
  const roleSel = document.getElementById("stage-sync-role-select");
  if (inp) stageSyncEndpoint = inp.value.trim().replace(/\/+$/, "");
  if (roleSel) stageSyncRole = roleSel.value;
  try {
    localStorage.setItem("doxa_stage_sync_url", stageSyncEndpoint);
    localStorage.setItem("doxa_stage_sync_role", stageSyncRole);
  } catch (e) {}
  restartStageSyncLoop();
  updateStageSyncStatusUi();
}

function isFirebaseSyncUrl(url) {
  return /firebaseio\.com|firebasedatabase\.app/i.test(String(url || ""));
}

async function broadcastStageSyncState(songIdx, musica, toneOffset) {
  if (stageSyncRole !== "LEADER" || !stageSyncEndpoint) return;
  const payload = {
    repId: selectedRepertorioId || 0,
    songIdx: Number(songIdx) || 0,
    musica: String(musica || ""),
    toneOffset: Number(toneOffset) || 0,
    ts: Date.now()
  };
  try {
    if (isFirebaseSyncUrl(stageSyncEndpoint)) {
      const fbUrl = stageSyncEndpoint.endsWith(".json") ? stageSyncEndpoint : `${stageSyncEndpoint}/doxa_stage_sync.json`;
      await fetch(fbUrl, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    } else {
      const packed = encodeURIComponent(JSON.stringify(payload));
      await fetch(`${stageSyncEndpoint}/_/SET/EXTSTATE/DOXA_STAGE_SYNC/STATE/${packed}`, { cache: "no-store" });
    }
  } catch (e) {}
}

async function pollStageSyncFromLeader() {
  if (stageSyncRole !== "BAND" || !stageSyncEndpoint) return;
  try {
    let data = null;
    if (isFirebaseSyncUrl(stageSyncEndpoint)) {
      const fbUrl = stageSyncEndpoint.endsWith(".json") ? stageSyncEndpoint : `${stageSyncEndpoint}/doxa_stage_sync.json`;
      const res = await fetch(fbUrl, { cache: "no-store" });
      data = await res.json();
    } else {
      const res = await fetch(`${stageSyncEndpoint}/_/GET/EXTSTATE/DOXA_STAGE_SYNC/STATE`, { cache: "no-store" });
      const txt = await res.text();
      const m = txt.match(/EXTSTATE\tDOXA_STAGE_SYNC\tSTATE\t([^\n]+)/);
      if (m && m[1]) data = JSON.parse(decodeURIComponent(m[1].trim()));
    }

    if (data && data.ts && data.ts > stageSyncLastTs) {
      stageSyncLastTs = data.ts;
      applySyncedStateFromLeader(data);
    }
  } catch (e) {}
}

function applySyncedStateFromLeader(data) {
  if (data.repId && Number(data.repId) !== Number(selectedRepertorioId)) {
    const exists = repertorios.some(r => Number(r.id) === Number(data.repId));
    if (exists) selectRepertorioById(Number(data.repId), false);
  }
  const idx = Number(data.songIdx) || 0;
  stageCurrentSongIndex = idx;
  const targetOffset = Number(data.toneOffset) || 0;
  if ((stageToneOffsets[idx] || 0) !== targetOffset) {
    stageToneOffsets[idx] = targetOffset;
    const rep = repertorios.find(r => r.id === Number(selectedRepertorioId)) || findNextUpcomingRepertorio();
    if (rep && rep.itens && rep.itens[idx]) {
      const baseTom = getResolvedSongDetails(rep.itens[idx]).tom || "-";
      const badge = document.getElementById(`stage-tom-val-${idx}`);
      if (badge) badge.textContent = transposeChordToken(baseTom, targetOffset);
      if (stageRawChordTexts[idx]) renderInteractiveChordBox(idx);
    }
  }
  const card = document.getElementById(`stage-song-card-${idx}`);
  if (card) card.scrollIntoView({ behavior: "smooth", block: "start" });
  if (currentFullscreenSongIdx !== null && currentFullscreenSongIdx !== idx) {
    openSongChordFullscreen(idx);
  }
}

function restartStageSyncLoop() {
  if (stageSyncTimer) { clearInterval(stageSyncTimer); stageSyncTimer = null; }
  if (stageSyncRole === "BAND" && stageSyncEndpoint) {
    stageSyncTimer = setInterval(pollStageSyncFromLeader, 1200);
  }
}

function updateStageSyncStatusUi() {
  const pill = document.getElementById("stage-sync-status-lbl");
  if (!pill) return;
  if (stageSyncRole === "LEADER") pill.textContent = "📡 Enviando (Líder)";
  else if (stageSyncRole === "BAND") pill.textContent = "📡 Seguindo Líder";
  else pill.textContent = "Desligado";
}

// Hooks para o Líder transmitir automaticamente ao trocar de música ou transpor tom!
const _prevStepStageSongV6 = stepStageSong;
stepStageSong = function(dir) {
  _prevStepStageSongV6(dir);
  if (stageSyncRole === "LEADER") {
    const rep = repertorios.find(r => r.id === Number(selectedRepertorioId)) || findNextUpcomingRepertorio();
    const it = rep && rep.itens ? rep.itens[stageCurrentSongIndex] : null;
    if (it) broadcastStageSyncState(stageCurrentSongIndex, it.musica, stageToneOffsets[stageCurrentSongIndex] || 0);
  }
};

const _prevShiftStageSongKeyV6 = shiftStageSongKey;
shiftStageSongKey = async function(idx, baseKey, delta) {
  await _prevShiftStageSongKeyV6(idx, baseKey, delta);
  if (stageSyncRole === "LEADER") {
    const rep = repertorios.find(r => r.id === Number(selectedRepertorioId)) || findNextUpcomingRepertorio();
    const it = rep && rep.itens ? rep.itens[idx] : null;
    if (it) broadcastStageSyncState(idx, it.musica, stageToneOffsets[idx] || 0);
  }
};

// Injeta painéis de MIDI USB e Sincronização de Palco dentro do painel flutuante 🎛️ Palco
function injectStageProExtraControls() {
  const fabPanel = document.getElementById("stage-fab-panel");
  if (!fabPanel || document.getElementById("stage-usb-midi-box")) return;

  const extra = document.createElement("div");
  extra.id = "stage-usb-midi-box";
  extra.className = "pt-2 border-t border-zinc-800 space-y-2.5";
  extra.innerHTML = `
    <div class="space-y-1.5">
      <div class="flex items-center justify-between">
        <span class="text-[10px] font-black uppercase text-amber-300"><i class="fa-solid fa-plug mr-1"></i>MIDI USB / Cabo</span>
        <button type="button" onclick="connectUsbMidiController()" class="px-2 py-0.5 rounded bg-slate-800 border border-amber-500/40 text-[10px] font-bold text-amber-300">Conectar</button>
      </div>
      <div id="doxa-midi-usb-status" class="text-[10px] text-slate-400 truncate">Desconectado</div>
      <div class="grid grid-cols-2 gap-1 text-[10px]">
        <button type="button" onclick="startMidiLearnFor('nextSong')" class="p-1.5 rounded bg-black border border-slate-800 text-left"><strong class="text-white block">Próx. Música</strong><span id="midimap-nextSong" class="text-slate-400">-</span></button>
        <button type="button" onclick="startMidiLearnFor('prevSong')" class="p-1.5 rounded bg-black border border-slate-800 text-left"><strong class="text-white block">Música Ant.</strong><span id="midimap-prevSong" class="text-slate-400">-</span></button>
        <button type="button" onclick="startMidiLearnFor('toggleScroll')" class="p-1.5 rounded bg-black border border-slate-800 text-left"><strong class="text-white block">Auto-Scroll</strong><span id="midimap-toggleScroll" class="text-slate-400">-</span></button>
        <button type="button" onclick="startMidiLearnFor('togglePad')" class="p-1.5 rounded bg-black border border-slate-800 text-left"><strong class="text-white block">Pad do Tom</strong><span id="midimap-togglePad" class="text-slate-400">-</span></button>
      </div>
    </div>

    <div class="pt-2 border-t border-zinc-800 space-y-1.5">
      <div class="flex items-center justify-between">
        <span class="text-[10px] font-black uppercase text-amber-300"><i class="fa-solid fa-tower-broadcast mr-1"></i>Sincronizar Palco</span>
        <span id="stage-sync-status-lbl" class="text-[10px] text-slate-400 font-bold">Desligado</span>
      </div>
      <div class="flex gap-1">
        <select id="stage-sync-role-select" onchange="saveStageSyncConfig()" class="px-2 py-1 rounded-lg bg-black border border-slate-700 text-[10px] text-white font-bold">
          <option value="OFF">Off</option>
          <option value="LEADER">Líder (Envia)</option>
          <option value="BAND">Banda (Recebe)</option>
        </select>
        <input type="text" id="stage-sync-url-input" onchange="saveStageSyncConfig()" placeholder="http://IP-REAPER:8080 ou Firebase" class="flex-1 min-w-0 px-2 py-1 rounded-lg bg-black border border-slate-700 text-[10px] text-white" />
      </div>
    </div>`;
  fabPanel.appendChild(extra);

  loadDoxaMidiMappings();
  renderMidiMapBadges();
  loadStageSyncPrefs();
  const roleSel = document.getElementById("stage-sync-role-select");
  const urlInp = document.getElementById("stage-sync-url-input");
  if (roleSel) roleSel.value = stageSyncRole;
  if (urlInp) urlInp.value = stageSyncEndpoint;
  restartStageSyncLoop();
  updateStageSyncStatusUi();
}

// ----------------------------------------------------------------------------
// 5. PONTE AUTOMÁTICA: SALVAR CIFRAS .TXT NA PASTA DO PROJETO AO EXPORTAR .RPP
// ----------------------------------------------------------------------------
async function exportReaperSetlistChordTxts() {
  if (!reaperTargetPayload || !reaperTargetPayload.items.length) return 0;
  let savedCount = 0;

  // Se temos acesso à pasta local (PC), grava direto em Cifras/<Musica>.txt para o DOXA_Playlist_Sync.lua!
  if (localVsRootHandle) {
    let cifrasDir = null;
    try { cifrasDir = await localVsRootHandle.getDirectoryHandle("Cifras", { create: true }); } catch (e) {}
    for (const it of reaperTargetPayload.items) {
      const info = getResolvedSongDetails(it);
      const rawTxt = await extractAndCacheSongChordText(info);
      if (!rawTxt || !rawTxt.trim()) continue;
      const cleanTxt = cleanAndStandardizeChordTxt(decodeHtmlEntitiesClean(rawTxt).replace(/\{\{C:|\}\}/g, ""));
      const safeName = sanitizeFileSystemName(info.musica, "Cifra", "txt");
      try {
        if (cifrasDir) {
          const fh = await cifrasDir.getFileHandle(safeName, { create: true });
          const wr = await fh.createWritable();
          await wr.write(cleanTxt);
          await wr.close();
          savedCount++;
        }
      } catch (eWrite) {}
    }
  }
  return savedCount;
}

const _prevGenerateReaperRppV6 = generateReaperRppFile;
generateReaperRppFile = async function(downloadFromCloudToDisk = false) {
  await _prevGenerateReaperRppV6(downloadFromCloudToDisk);
  try {
    const txtCount = await exportReaperSetlistChordTxts();
    const stBox = document.getElementById("reaper-export-status");
    if (stBox && txtCount > 0) {
      stBox.classList.remove("hidden");
      stBox.innerHTML += `<div class="text-amber-300 font-bold pt-1">🎸 Ponte DOXA Remote: ${txtCount} cifras <code>.txt</code> salvas na pasta <code>Cifras/</code> para o Teleprompter automático!</div>`;
    }
  } catch (e) {}
};

injectStageProExtraControls();


// ============================================================================
// 6. TROCA AUTOMÁTICA DE TIMBRES VIA CABO USB-MIDI (BANK SELECT + PROGRAM CHANGE)
// ============================================================================
function getSongMidiPatch(musica) {
  if (!musica) return null;
  try {
    const raw = localStorage.getItem("doxa_midi_patch_" + normalizeSongKey(musica));
    return raw ? JSON.parse(raw) : null;
  } catch (e) { return null; }
}

function saveSongMidiPatch(musica, patchObj) {
  if (!musica) return;
  try {
    const k = "doxa_midi_patch_" + normalizeSongKey(musica);
    if (!patchObj || patchObj.pc === "" || patchObj.pc === null || patchObj.pc === undefined) {
      localStorage.removeItem(k);
    } else {
      localStorage.setItem(k, JSON.stringify({
        ch: Math.max(1, Math.min(16, Number(patchObj.ch) || 1)),
        msb: (patchObj.msb === "" || patchObj.msb === null || patchObj.msb === undefined) ? null : Math.max(0, Math.min(127, Number(patchObj.msb))),
        lsb: (patchObj.lsb === "" || patchObj.lsb === null || patchObj.lsb === undefined) ? null : Math.max(0, Math.min(127, Number(patchObj.lsb))),
        pc: Math.max(0, Math.min(127, Number(patchObj.pc)))
      }));
    }
  } catch (e) {}
}

async function sendMidiProgramChangeForSong(musica, silent = false) {
  const patch = getSongMidiPatch(musica);
  if (!patch || patch.pc === undefined || patch.pc === null) {
    if (!silent) alert("Configure o número do Program Change (PC) desta música antes de enviar.");
    return false;
  }
  if (!doxaMidiAccess && navigator.requestMIDIAccess) {
    try { doxaMidiAccess = await navigator.requestMIDIAccess(); } catch (e) {}
  }
  if (!doxaMidiAccess) {
    if (!silent) alert("Conecte seu teclado/pedaleira por cabo USB (Chrome/Edge) para enviar Program Change.");
    return false;
  }
  const chIdx = Math.max(0, Math.min(15, (Number(patch.ch) || 1) - 1));
  let sentCount = 0;
  for (const output of doxaMidiAccess.outputs.values()) {
    try {
      if (patch.msb !== null && patch.msb !== undefined) output.send([0xB0 + chIdx, 0, patch.msb]);
      if (patch.lsb !== null && patch.lsb !== undefined) output.send([0xB0 + chIdx, 32, patch.lsb]);
      output.send([0xC0 + chIdx, patch.pc]);
      sentCount++;
    } catch (e) {}
  }
  if (!silent && sentCount === 0) {
    alert("Nenhuma saída MIDI USB detectada. Verifique o cabo USB conectado ao aparelho.");
  }
  return sentCount > 0;
}

function openSongMidiPatchPrompt(musica) {
  const cur = getSongMidiPatch(musica) || { ch: 1, msb: "", lsb: "", pc: "" };
  const input = prompt(
    `Patch MIDI USB para "${musica}"\nFormato: Canal,BankMSB,BankLSB,PC (ex: 1,87,64,12 ou apenas 1,,,12 para só PC).\nDeixe vazio para limpar:`,
    `${cur.ch || 1},${cur.msb ?? ""},${cur.lsb ?? ""},${cur.pc ?? ""}`
  );
  if (input === null) return;
  const trimmed = input.trim();
  if (!trimmed) {
    saveSongMidiPatch(musica, null);
    renderPalco();
    return;
  }
  const parts = trimmed.split(",").map(s => s.trim());
  const ch = parts[0] ? Number(parts[0]) : 1;
  const msb = parts[1] !== "" && parts[1] !== undefined ? Number(parts[1]) : null;
  const lsb = parts[2] !== "" && parts[2] !== undefined ? Number(parts[2]) : null;
  const pc = parts[3] !== "" && parts[3] !== undefined ? Number(parts[3]) : Number(parts[0]);
  saveSongMidiPatch(musica, { ch, msb, lsb, pc });
  sendMidiProgramChangeForSong(musica, true);
  renderPalco();
}

// Injeta botão "🎹 Patch MIDI" em cada card do Palco e dispara automaticamente ao navegar entre músicas!
const _prevRenderPalcoForMidiPc = renderPalco;
renderPalco = function() {
  _prevRenderPalcoForMidiPc();
  const sel = document.getElementById("palco-select-repertorio");
  const rep = repertorios.find(r => r.id === Number(sel?.value || selectedRepertorioId)) || findNextUpcomingRepertorio();
  if (!rep || !rep.itens) return;

  rep.itens.forEach((it, i) => {
    const info = getResolvedSongDetails(it);
    const card = document.getElementById(`stage-song-card-${i}`);
    if (!card || card.querySelector(".btn-midi-pc-patch")) return;
    const btnRow = card.querySelector("div.flex.flex-wrap.items-center.gap-2.pt-1");
    if (!btnRow) return;
    const patch = getSongMidiPatch(info.musica);
    const safeName = String(info.musica || "").replace(/'/g, "\\'");
    const lbl = patch ? `PC ${patch.pc}${patch.msb !== null ? ` (${patch.msb}/${patch.lsb ?? 0})` : ""}` : "Patch MIDI";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn-midi-pc-patch px-2.5 py-1.5 rounded-xl bg-slate-800 border border-amber-500/40 text-amber-300 text-xs font-bold flex items-center gap-1";
    btn.title = "Configurar ou enviar Bank Select / Program Change por cabo USB-MIDI";
    btn.innerHTML = `<i class="fa-solid fa-piano-keyboard fa-keyboard"></i><span>${lbl}</span>`;
    btn.onclick = () => {
      if (patch) {
        sendMidiProgramChangeForSong(info.musica, false);
      } else {
        openSongMidiPatchPrompt(info.musica);
      }
    };
    btn.oncontextmenu = (ev) => { ev.preventDefault(); openSongMidiPatchPrompt(info.musica); };
    btnRow.appendChild(btn);

    if (patch) {
      const btnEdit = document.createElement("button");
      btnEdit.type = "button";
      btnEdit.className = "px-2 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-slate-400 hover:text-amber-300 text-[10px]";
      btnEdit.title = "Editar Patch MIDI desta música";
      btnEdit.innerHTML = `<i class="fa-solid fa-pen"></i>`;
      btnEdit.onclick = () => openSongMidiPatchPrompt(info.musica);
      btnRow.appendChild(btnEdit);
    }
  });
};

const _prevStepStageSongForMidiPc = stepStageSong;
stepStageSong = function(dir) {
  _prevStepStageSongForMidiPc(dir);
  const sel = document.getElementById("palco-select-repertorio");
  const rep = repertorios.find(r => r.id === Number(sel?.value || selectedRepertorioId)) || findNextUpcomingRepertorio();
  const it = rep && rep.itens ? rep.itens[stageCurrentSongIndex] : null;
  if (it) sendMidiProgramChangeForSong(getResolvedSongDetails(it).musica, true);
};


// ============================================================================
// 7. DOXA v6.7.0 — BARRA DE PALCO LIMPA E FIXA NO TOPO DA CIFRA (SEM BOTÃO FLUTUANTE)
// ============================================================================
function ensureCleanTopStageBar() {
  const inlineSec = document.getElementById("palco-inline-section");
  if (!inlineSec || document.getElementById("doxa-clean-stage-bar")) return;

  const bar = document.createElement("div");
  bar.id = "doxa-clean-stage-bar";
  bar.className = "sticky top-[56px] z-20 bg-[#09090d]/95 backdrop-blur border border-amber-500/40 rounded-2xl px-3 py-2 shadow-xl space-y-2";
  bar.innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
      <div class="flex flex-wrap items-center gap-1.5">
        <button type="button" onclick="toggleStageAutoScroll()" id="clean-btn-scroll" class="px-2.5 py-1.5 rounded-xl bg-black border border-slate-700 text-slate-200 font-bold flex items-center gap-1">
          <i class="fa-solid fa-angles-down text-amber-400"></i><span id="clean-lbl-scroll">Scroll</span>
        </button>
        <select onchange="updateStageScrollSpeed(this.value)" class="px-2 py-1.5 rounded-xl bg-black border border-slate-700 text-[11px] text-white font-bold" title="Velocidade do Auto-Scroll">
          <option value="1">1x</option>
          <option value="2" selected>2x</option>
          <option value="3.5">3x</option>
        </select>

        <div class="inline-flex items-center gap-1 bg-black border border-slate-700 rounded-xl px-2 py-1">
          <button type="button" onclick="toggleStageMetronome()" class="text-amber-300 font-extrabold flex items-center gap-1">
            <span id="clean-metro-dot" class="w-2 h-2 rounded-full bg-amber-400 inline-block"></span>
            <span id="clean-lbl-metro">Click</span>
          </button>
          <input type="number" id="clean-metro-bpm" value="120" min="40" max="240" onchange="changeStageMetroBpm(this.value)" class="w-11 bg-slate-900 border border-slate-700 rounded text-center text-[11px] font-black text-amber-300" />
        </div>

        <button type="button" onclick="triggerCleanStageBarPad()" id="clean-btn-pad" class="px-2.5 py-1.5 rounded-xl bg-black border border-emerald-500/40 text-emerald-300 font-extrabold">🎹 Pad</button>
        <button type="button" onclick="if(typeof stopContinuousPad==='function'){stopContinuousPad();updateCleanStageBarPadUi();}" class="px-2 py-1.5 rounded-xl bg-black border border-slate-700 text-rose-300 text-[11px] font-bold" title="Parar Pad">■</button>
      </div>

      <div class="flex items-center gap-1.5">
        <button type="button" onclick="stepStageSong(-1)" class="w-8 h-8 rounded-xl bg-black border border-slate-700 text-white font-black" title="Música Anterior">▲</button>
        <button type="button" onclick="stepStageSong(1)" class="w-8 h-8 rounded-xl bg-black border border-slate-700 text-white font-black" title="Próxima Música">▼</button>
        <button type="button" onclick="toggleStageOledFullscreen()" class="px-3 py-1.5 rounded-xl bg-amber-500 text-black font-black">⛶ Tela Cheia</button>
        <button type="button" onclick="document.getElementById('doxa-clean-stage-cfg').classList.toggle('hidden')" class="px-2.5 py-1.5 rounded-xl bg-black border border-slate-700 text-slate-300 font-bold" title="MIDI USB e Sincronizar Palco">⚙️</button>
      </div>
    </div>

    <!-- POPOVER COMPACTO DE CONFIGURAÇÕES (MIDI USB + SYNC PALCO) -->
    <div id="doxa-clean-stage-cfg" class="hidden pt-2 border-t border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
      <div class="bg-black border border-slate-800 rounded-xl p-2.5 space-y-1.5">
        <div class="flex items-center justify-between">
          <span class="font-black uppercase text-amber-300">🔌 MIDI USB / Pedal</span>
          <button type="button" onclick="connectUsbMidiController()" class="px-2 py-0.5 rounded bg-slate-800 text-amber-300 font-bold">Conectar</button>
        </div>
        <div class="grid grid-cols-4 gap-1">
          <button type="button" onclick="startMidiLearnFor('nextSong')" class="p-1 rounded bg-slate-900 border border-slate-700 text-center text-white font-bold">Próx.</button>
          <button type="button" onclick="startMidiLearnFor('prevSong')" class="p-1 rounded bg-slate-900 border border-slate-700 text-center text-white font-bold">Ant.</button>
          <button type="button" onclick="startMidiLearnFor('toggleScroll')" class="p-1 rounded bg-slate-900 border border-slate-700 text-center text-white font-bold">Scroll</button>
          <button type="button" onclick="startMidiLearnFor('togglePad')" class="p-1 rounded bg-slate-900 border border-slate-700 text-center text-white font-bold">Pad</button>
        </div>
      </div>
      <div class="bg-black border border-slate-800 rounded-xl p-2.5 space-y-1.5">
        <div class="flex items-center justify-between">
          <span class="font-black uppercase text-amber-300">📡 Sincronizar Palco (Líder → Banda)</span>
        </div>
        <div class="flex gap-1.5">
          <select onchange="document.getElementById('stage-sync-role-select').value=this.value;saveStageSyncConfig();" class="px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-white font-bold">
            <option value="OFF">Off</option>
            <option value="LEADER">Líder (Envia)</option>
            <option value="BAND">Banda (Recebe)</option>
          </select>
          <input type="text" placeholder="http://IP-REAPER:8080" onchange="document.getElementById('stage-sync-url-input').value=this.value;saveStageSyncConfig();" class="flex-1 min-w-0 px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-white" />
        </div>
      </div>
    </div>`;

  const palcoContent = document.getElementById("palco-content");
  if (palcoContent) palcoContent.insertAdjacentElement("beforebegin", bar);
  else inlineSec.prepend(bar);
}

function triggerCleanStageBarPad() {
  const sel = document.getElementById("palco-select-repertorio");
  const rep = repertorios.find(r => r.id === Number(sel?.value || selectedRepertorioId)) || findNextUpcomingRepertorio();
  const idx = stageCurrentSongIndex || 0;
  const it = rep && rep.itens ? rep.itens[idx] : null;
  const rawTom = it ? transposeChordToken(getResolvedSongDetails(it).tom || "C", stageToneOffsets[idx] || 0) : "C";
  if (typeof triggerPadKey === "function") triggerPadKey(rawTom);
  setTimeout(updateCleanStageBarPadUi, 80);
}

function updateCleanStageBarPadUi() {
  const btn = document.getElementById("clean-btn-pad");
  if (!btn) return;
  const on = (typeof padIsPlaying !== "undefined") && padIsPlaying;
  btn.className = on
    ? "px-2.5 py-1.5 rounded-xl bg-emerald-500 text-black font-black"
    : "px-2.5 py-1.5 rounded-xl bg-black border border-emerald-500/40 text-emerald-300 font-extrabold";
  btn.textContent = on ? `🎹 Pad: ${padActiveKey || ""}` : "🎹 Pad";
}

const _prevRenderPalcoCleanBar = renderPalco;
renderPalco = function () {
  ensureCleanTopStageBar();
  _prevRenderPalcoCleanBar();
  updateCleanStageBarPadUi();
};

const _prevToggleScrollClean = toggleStageAutoScroll;
toggleStageAutoScroll = function () {
  _prevToggleScrollClean();
  const b = document.getElementById("clean-btn-scroll");
  const l = document.getElementById("clean-lbl-scroll");
  const on = !!stageAutoScrollTimer;
  if (b) b.className = on ? "px-2.5 py-1.5 rounded-xl bg-amber-500 text-black font-black flex items-center gap-1" : "px-2.5 py-1.5 rounded-xl bg-black border border-slate-700 text-slate-200 font-bold flex items-center gap-1";
  if (l) l.textContent = on ? "Scroll: ON" : "Scroll";
};

const _prevToggleMetroClean = toggleStageMetronome;
toggleStageMetronome = function () {
  const inp = document.getElementById("clean-metro-bpm");
  const origInp = document.getElementById("stage-metro-bpm");
  if (inp && origInp) origInp.value = inp.value;
  _prevToggleMetroClean();
  const l = document.getElementById("clean-lbl-metro");
  if (l) l.textContent = stageMetroTimer ? "Click: ON" : "Click";
};

ensureCleanTopStageBar();
