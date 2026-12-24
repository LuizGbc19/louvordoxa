// ============================================================================
// DOXA v7.0.3 — CONSTRUTOR DE MEDLEY PRO (PATCH MODULAR)
// Pode ser carregado como ./js/medley-pro.js (após ./js/core.js) OU colado
// diretamente no final do arquivo ./js/core.js.
//
// Melhorias incluídas:
// 1. Sincronização completa (Medleys + Pastas VS + Catálogo + JSONs de automação)
// 2. Correção de vínculo de Cifras, Tom e BPM para pastas "Música - Autor"
// 3. Exportação de Letra .TXT (Holyrics limpo + Roteiro c/ Regiões) via doxa_automacao.json
// 4. Exportação das tracks Lyrics (<NOTES>) e Holyrics MIDI (C2/D2) no .RPP do Medley
// 5. Motor de Transições Naturais (com checkboxes configuráveis):
//    - Stem-Aware Fades (Bateria/Click secos, Voz/Teclado/Guitarras suaves)
//    - Crossfade Harmônico de Pad (Tom A -> Tom B na ponte)
//    - Count-in de 1 compasso (Click + Guia falada "1, 2, 3, 4") antes da próxima música
//    - Swell de Prato (Reverse Cymbal + Crash no Tempo 1)
//    - Rampa suave de BPM + Ajuste fino ±0.5s nos cortes Início/Fim
// ============================================================================

(function () {
  "use strict";

  const MEDLEY_PRO_PREFS_KEY = "doxa_medley_pro_opts_v703";
  let medleyAutoDataCache = {}; // songKey/folderRef -> doxa_automacao.json completo

  const MEDLEY_RHYTHMIC_SLOTS = new Set([
    "METRONOME", "GUIA", "KICK", "SNARE", "TOMS", "HIHAT", "CYMBALS", "OTHER_KIT", "BASS"
  ]);

  function getDefaultMedleyProOpts() {
    return {
      includeLyrics: true,
      includeMidi: true,
      stemAwareFades: true,
      harmonicPadXfade: true,
      bridgeCountIn: true,
      cymbalSwell: true,
      snapCutsToBeat: false
    };
  }

  function loadMedleyProOpts() {
    const def = getDefaultMedleyProOpts();
    try {
      const raw = localStorage.getItem(MEDLEY_PRO_PREFS_KEY);
      if (raw) return Object.assign(def, JSON.parse(raw));
    } catch (e) {}
    return def;
  }

  function saveMedleyProOpts(opts) {
    try {
      localStorage.setItem(MEDLEY_PRO_PREFS_KEY, JSON.stringify(opts));
    } catch (e) {}
  }

  window.getMedleyProExportOptions = function () {
    const saved = loadMedleyProOpts();
    const readChk = (id, fallback) => {
      const el = document.getElementById(id);
      return el ? !!el.checked : fallback;
    };
    const current = {
      includeLyrics: readChk("medley-opt-lyrics", saved.includeLyrics),
      includeMidi: readChk("medley-opt-midi", saved.includeMidi),
      stemAwareFades: readChk("medley-opt-stem-fades", saved.stemAwareFades),
      harmonicPadXfade: readChk("medley-opt-pad-xfade", saved.harmonicPadXfade),
      bridgeCountIn: readChk("medley-opt-countin", saved.bridgeCountIn),
      cymbalSwell: readChk("medley-opt-cymbal", saved.cymbalSwell),
      snapCutsToBeat: readChk("medley-opt-snap-beat", saved.snapCutsToBeat)
    };
    saveMedleyProOpts(current);
    return current;
  };

  // ==========================================================================
  // 1. CORREÇÃO DO VÍNCULO DE CIFRAS, TOM E BPM ("Música - Autor")
  // ==========================================================================
  const _origFindFullSongByNameV703 = window.findFullSongByName;
  window.findFullSongByName = function (name, autorHint = "") {
    if (!name || !Array.isArray(songs) || songs.length === 0) return null;

    // 1. Match original (exato e sem prefixo de hino)
    const direct = _origFindFullSongByNameV703 ? _origFindFullSongByNameV703(name) : null;
    if (direct) return direct;

    const rawNoHymn = removeHymnPrefix(String(name));
    const segments = rawNoHymn
      .split(/\s*[-–—|]\s*/)
      .map(seg => seg.trim())
      .filter(Boolean);
    const normAutorHint = normalizeSongKey(autorHint || "");

    // 2. Match exato por segmento ("Bondade de Deus - Isaías Saad" -> "Bondade de Deus")
    for (let sIdx = 0; sIdx < segments.length; sIdx++) {
      const segNorm = normalizeSongKey(segments[sIdx]);
      if (!segNorm || segNorm.length < 3) continue;
      const otherSegNorm = segments
        .filter((_, idx) => idx !== sIdx)
        .map(x => normalizeSongKey(x))
        .join("");

      const exactMatches = songs.filter(s => {
        const sm = normalizeSongKey(removeHymnPrefix(s.musica || ""));
        return sm === segNorm;
      });

      if (exactMatches.length === 1) return exactMatches[0];
      if (exactMatches.length > 1) {
        const byAutor = exactMatches.find(s => {
          const sa = normalizeSongKey(s.autor || "");
          return sa && ((otherSegNorm && (otherSegNorm.includes(sa) || sa.includes(otherSegNorm))) ||
            (normAutorHint && (sa.includes(normAutorHint) || normAutorHint.includes(sa))));
        });
        return byAutor || exactMatches[0];
      }
    }

    // 3. Match limpo (removendo "(Ao Vivo)", "[Oficial]", etc.)
    const cleanPrimary = cleanTitleForMatch(segments[0] || rawNoHymn);
    if (cleanPrimary.length >= 4) {
      const cleanMatches = songs.filter(s => cleanTitleForMatch(removeHymnPrefix(s.musica || "")) === cleanPrimary);
      if (cleanMatches.length > 0) return cleanMatches[0];

      // 4. Match por sobreposição de palavras-chave no título principal
      const targetWords = cleanPrimary.split(/\s+/).filter(w => w.length >= 3);
      if (targetWords.length > 0) {
        let bestSong = null;
        let bestScore = 0;
        songs.forEach(s => {
          const sClean = cleanTitleForMatch(removeHymnPrefix(s.musica || ""));
          const sWords = sClean.split(/\s+/).filter(w => w.length >= 3);
          const sSet = new Set(sClean.split(/\s+/).filter(Boolean));
          if (sWords.length === 0) return;
          const hits = targetWords.filter(w => sSet.has(w)).length;
          const recall = hits / targetWords.length;
          const precision = hits / sWords.length;
          if (recall >= 0.85 && precision >= 0.70) {
            const sc = recall * 0.55 + precision * 0.45;
            if (sc > bestScore) {
              bestScore = sc;
              bestSong = s;
            }
          }
        });
        if (bestSong) return bestSong;
      }
    }

    return null;
  };

  // ==========================================================================
  // 2. BUSCA CONFIÁVEL DE doxa_automacao.json + PRÉ-CARREGAMENTO DO MEDLEY
  // ==========================================================================
  async function fetchMedleyBlockAutomation(block, forceRefresh = false) {
    if (!block) return null;
    const songKey = normalizeSongKey(block.musica || "");
    const fRef = block.folderRef || "";
    const memKey = fRef ? ("ref::" + fRef) : ("song::" + songKey);

    if (!forceRefresh && medleyAutoDataCache[memKey]) {
      return medleyAutoDataCache[memKey];
    }

    let autoData = null;

    // 1. Se pasta local conectada, tenta ler doxa_automacao.json do disco
    if (fRef && String(fRef).startsWith("LOCAL::") && Array.isArray(localVsSubfolders)) {
      const lf = localVsSubfolders.find(f => f.folderRef === fRef);
      if (lf && lf.handle) {
        try {
          const jh = await lf.handle.getFileHandle("doxa_automacao.json");
          const jTxt = await (await jh.getFile()).text();
          autoData = JSON.parse(jTxt);
        } catch (eLoc) {}
      }
    }

    // 2. Se online e forceRefresh (ou sem cache), busca direto do Drive via Apps Script
    const dbKey = fRef ? ("vsAuto_" + fRef) : ("vsAuto_song_" + songKey);
    if (!autoData && !forceRefresh) {
      autoData = await dbGet("catalog", dbKey);
    }

    if ((!autoData || forceRefresh) && navigator.onLine && scriptUrl) {
      try {
        const driveRef = (fRef && !String(fRef).startsWith("LOCAL::")) ? fRef : "";
        const res = await fetch(
          `${scriptUrl}?action=obterAutomacaoMusica&folderRef=${encodeURIComponent(driveRef)}&musica=${encodeURIComponent(block.musica || "")}&t=${Date.now()}`
        );
        const data = await res.json();
        if (data && data.status === "ok" && data.found && data.automacao) {
          autoData = data.automacao;
          await dbPut("catalog", dbKey, autoData);
        }
      } catch (eNet) {}
    }

    // 3. Fallback para memória local do Estúdio MIDI
    if (!autoData) {
      const savedMidis = (await dbGet("catalog", "midiAutomations")) || {};
      const cat = window.findFullSongByName(block.musica, block.autor || "");
      autoData = savedMidis[songKey] || (cat ? savedMidis[normalizeSongKey(cat.musica)] : null) || null;
    }

    if (autoData) {
      medleyAutoDataCache[memKey] = autoData;
      const cues = (Array.isArray(autoData.cues) && autoData.cues.length > 0)
        ? autoData.cues
        : (Array.isArray(autoData.slides) ? autoData.slides.filter(s => s && s.cueType && Number(s.timeSec) > 0) : []);
      if (cues.length > 0) {
        medleySectionsCache[songKey] = cues;
      }
      // Atualiza BPM real se o bloco estiver com o fallback 120 ou vazio
      const jsonBpm = Number(autoData.bpm);
      if (jsonBpm >= 40 && jsonBpm <= 240 && (!block.origBpm || Number(block.origBpm) === 120)) {
        block.origBpm = jsonBpm;
      }
    }

    return autoData;
  }

  function reconcileMedleyBlockWithCatalogAndFolders(block) {
    if (!block) return;
    const folderList = getAvailableReaperFolderList();

    // 1. Verifica se a pasta VS vinculada ainda existe (ou foi renomeada/removida)
    if (folderList.length > 0) {
      const currentMatch = folderList.find(f => (f.folderRef || f.nome) === block.folderRef);
      if (!currentMatch) {
        const reMatched = findBestFolderMatch(block.musica, block.autor || "", folderList);
        if (reMatched) block.folderRef = reMatched;
      }
    }

    // 2. Vincula com o Banco de Músicas para recuperar Tom, Autor e BPM corretos
    const cat = window.findFullSongByName(block.musica, block.autor || "");
    if (cat) {
      if (!block.autor || block.autor === "Pasta VS") block.autor = cat.autor || "";
      if (cat.tom && (!block.origKey || block.origKey === "-" || (block.origKey === "C" && block.autor === "Pasta VS"))) {
        block.origKey = cat.tom;
        if (activeMedley && activeMedley.targetKey) {
          block.semitones = computeShortestSemitoneShift(block.origKey, activeMedley.targetKey);
        }
      }
      const catBpm = extractNumericBpm(cat.tempo);
      if (catBpm >= 40 && catBpm <= 240 && (!block.origBpm || Number(block.origBpm) === 120)) {
        block.origBpm = catBpm;
      }
    }
  }

  async function preloadActiveMedleyAutomations(forceRefresh = false) {
    if (!activeMedley || !Array.isArray(activeMedley.blocks)) return;
    for (const b of activeMedley.blocks) {
      reconcileMedleyBlockWithCatalogAndFolders(b);
    }
    renderMedleyBlocksList();

    await Promise.all(activeMedley.blocks.map(async (b) => {
      await fetchMedleyBlockAutomation(b, forceRefresh);
    }));
    renderMedleyBlocksList();
  }

  // ==========================================================================
  // 3. SINCRONIZAÇÃO COMPLETA NO CONSTRUTOR DE MEDLEY
  // ==========================================================================
  window.syncAllMedleySources = async function (forceRefresh = true) {
    ensureMedleysDomAndNav();
    injectMedleyProOptionsPanel();
    const icon = document.getElementById("medleys-sync-icon");
    if (icon) icon.classList.add("fa-spin");

    try {
      if (forceRefresh) {
        medleyAutoDataCache = {};
        if (medleySectionsCache) {
          Object.keys(medleySectionsCache).forEach(k => delete medleySectionsCache[k]);
        }
      }

      const tasks = [
        loadMedleysFromDrive(forceRefresh),
        loadVsFolders(forceRefresh)
      ];
      if (typeof syncFromGoogleSheet === "function") {
        tasks.push(syncFromGoogleSheet(false));
      }
      if (typeof syncPadPacksFromDrive === "function" && navigator.onLine && scriptUrl) {
        tasks.push(syncPadPacksFromDrive(false));
      }

      await Promise.allSettled(tasks);
      await preloadActiveMedleyAutomations(forceRefresh);
    } finally {
      if (icon) icon.classList.remove("fa-spin");
    }
  };

  // Re-wire o botão "Sincronizar" e adiciona o painel de opções naturais + botão de Letra c/ Regiões
  function injectMedleyProOptionsPanel() {
    const view = document.getElementById("view-medleys");
    if (!view) return;

    // 1. Conecta o botão "Sincronizar" ao syncAllMedleySources(true)
    const syncBtn = view.querySelector("button[onclick*='loadMedleysFromDrive']");
    if (syncBtn && !syncBtn.dataset.proSyncWired) {
      syncBtn.setAttribute("onclick", "syncAllMedleySources(true)");
      syncBtn.title = "Atualiza Medleys, Pastas VS renomeadas, Catálogo de Cifras e arquivos doxa_automacao.json";
      syncBtn.dataset.proSyncWired = "1";
    }

    // 2. Injeta painel de checkboxes de Exportação & Transições Naturais
    const statusEl = document.getElementById("medley-export-status");
    if (statusEl && !document.getElementById("medley-pro-options-panel")) {
      const opts = loadMedleyProOpts();
      const panel = document.createElement("div");
      panel.id = "medley-pro-options-panel";
      panel.className = "bg-slate-950/90 border border-amber-500/35 rounded-xl p-3 space-y-2.5";
      panel.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
          <span class="text-[11px] font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
            <i class="fa-solid fa-wand-magic-sparkles"></i>
            <span>Opções do Projeto REAPER (.RPP) &amp; Transições Naturais</span>
          </span>
          <span class="text-[10px] text-slate-400">Salvo automaticamente</span>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-slate-200">
          <label class="flex items-center gap-2 cursor-pointer bg-slate-900/70 px-2.5 py-1.5 rounded-lg border border-slate-800 hover:border-amber-500/40">
            <input type="checkbox" id="medley-opt-lyrics" ${opts.includeLyrics ? "checked" : ""} onchange="getMedleyProExportOptions()" class="w-4 h-4 rounded accent-amber-500" />
            <span><strong class="text-white">Track Lyrics</strong> (Teleprompter / DOXA Remote)</span>
          </label>
          <label class="flex items-center gap-2 cursor-pointer bg-slate-900/70 px-2.5 py-1.5 rounded-lg border border-slate-800 hover:border-amber-500/40">
            <input type="checkbox" id="medley-opt-midi" ${opts.includeMidi ? "checked" : ""} onchange="getMedleyProExportOptions()" class="w-4 h-4 rounded accent-amber-500" />
            <span><strong class="text-white">Track Holyrics MIDI</strong> (C2/D2 + Tela Preta nas pontes)</span>
          </label>
          <label class="flex items-center gap-2 cursor-pointer bg-slate-900/70 px-2.5 py-1.5 rounded-lg border border-slate-800 hover:border-amber-500/40">
            <input type="checkbox" id="medley-opt-stem-fades" ${opts.stemAwareFades ? "checked" : ""} onchange="getMedleyProExportOptions()" class="w-4 h-4 rounded accent-amber-500" />
            <span><strong class="text-white">Fades por Instrumento</strong> (Bateria/Click secos, Voz/Keys suaves)</span>
          </label>
          <label class="flex items-center gap-2 cursor-pointer bg-slate-900/70 px-2.5 py-1.5 rounded-lg border border-slate-800 hover:border-amber-500/40">
            <input type="checkbox" id="medley-opt-pad-xfade" ${opts.harmonicPadXfade ? "checked" : ""} onchange="getMedleyProExportOptions()" class="w-4 h-4 rounded accent-amber-500" />
            <span><strong class="text-white">Crossfade Harmônico de Pad</strong> (Tom A → Tom B na ponte)</span>
          </label>
          <label class="flex items-center gap-2 cursor-pointer bg-slate-900/70 px-2.5 py-1.5 rounded-lg border border-slate-800 hover:border-amber-500/40">
            <input type="checkbox" id="medley-opt-countin" ${opts.bridgeCountIn ? "checked" : ""} onchange="getMedleyProExportOptions()" class="w-4 h-4 rounded accent-amber-500" />
            <span><strong class="text-white">Count-in na Ponte</strong> (Click + Guia "1, 2, 3, 4" 1 comp. antes)</span>
          </label>
          <label class="flex items-center gap-2 cursor-pointer bg-slate-900/70 px-2.5 py-1.5 rounded-lg border border-slate-800 hover:border-amber-500/40">
            <input type="checkbox" id="medley-opt-cymbal" ${opts.cymbalSwell ? "checked" : ""} onchange="getMedleyProExportOptions()" class="w-4 h-4 rounded accent-amber-500" />
            <span><strong class="text-white">Swell de Prato + Crash</strong> (Mascara emenda no Tempo 1)</span>
          </label>
          <label class="flex items-center gap-2 cursor-pointer bg-slate-900/70 px-2.5 py-1.5 rounded-lg border border-slate-800 hover:border-amber-500/40 sm:col-span-2">
            <input type="checkbox" id="medley-opt-snap-beat" ${opts.snapCutsToBeat ? "checked" : ""} onchange="getMedleyProExportOptions()" class="w-4 h-4 rounded accent-amber-500" />
            <span><strong class="text-white">Alinhar Cortes ao BPM</strong> (Arredonda Início/Fim para a cabeça do tempo no REAPER)</span>
          </label>
        </div>
      `;
      statusEl.insertAdjacentElement("beforebegin", panel);
    }

    // 3. Adiciona botão "Letra c/ Regiões .TXT" ao lado de "Letra .TXT (Holyrics)"
    const btnHolyrics = view.querySelector("button[onclick*='exportActiveMedleyHolyricsTxt']");
    if (btnHolyrics && !document.getElementById("btn-medley-lyrics-regions-txt")) {
      const btnReg = document.createElement("button");
      btnReg.type = "button";
      btnReg.id = "btn-medley-lyrics-regions-txt";
      btnReg.onclick = () => window.exportActiveMedleyLyricsWithRegionsTxt();
      btnReg.className = "px-3 py-2.5 rounded-xl bg-slate-800 border border-cyan-500/40 text-cyan-200 text-xs font-bold flex items-center gap-1.5";
      btnReg.title = "Exporta a letra filtrada pelas regiões com cabeçalhos de música e seções ([VERSO], [REFRÃO], [PONTE])";
      btnReg.innerHTML = `<i class="fa-solid fa-list-ol"></i><span>Letra c/ Regiões .TXT</span>`;
      btnHolyrics.insertAdjacentElement("afterend", btnReg);
    }
  }

  // Sobrescreve openSavedMedleyInEditor para recarregar JSONs e reconciliar pastas/cifras
  const _origOpenSavedMedleyV703 = window.openSavedMedleyInEditor;
  window.openSavedMedleyInEditor = function (medleyId) {
    if (_origOpenSavedMedleyV703) _origOpenSavedMedleyV703(medleyId);
    injectMedleyProOptionsPanel();
    preloadActiveMedleyAutomations(false);
  };

  // Melhora filterMedleySongPicker para casar pastas "Música - Autor" com o catálogo
  window.filterMedleySongPicker = function () {
    const q = (document.getElementById("medley-add-song-search")?.value || "").toLowerCase().trim();
    const drop = document.getElementById("medley-song-picker-drop");
    if (!drop) return;

    const folderList = getAvailableReaperFolderList();
    const results = [];
    const seenSongNorms = new Set();
    const usedFolderRefs = new Set();

    songs.forEach(s => {
      if (q && !(String(s.musica || "").toLowerCase().includes(q) || String(s.autor || "").toLowerCase().includes(q))) return;
      const norm = normalizeSongKey(s.musica);
      seenSongNorms.add(norm);
      const fRef = findBestFolderMatch(s.musica, s.autor, folderList);
      if (fRef) usedFolderRefs.add(fRef);
      results.push({
        musica: s.musica,
        autor: s.autor || "",
        tom: s.tom || "C",
        bpm: extractNumericBpm(s.tempo) || 120,
        folderRef: fRef
      });
    });

    folderList.forEach(f => {
      const refVal = f.folderRef || f.nome;
      if (q && !String(f.nome || "").toLowerCase().includes(q)) return;
      if (usedFolderRefs.has(refVal)) return;

      const catMatch = window.findFullSongByName(f.nome);
      if (catMatch && seenSongNorms.has(normalizeSongKey(catMatch.musica))) return;

      results.push({
        musica: catMatch ? catMatch.musica : f.nome,
        autor: catMatch ? (catMatch.autor || "") : "Pasta VS",
        tom: catMatch ? (catMatch.tom || "C") : "C",
        bpm: catMatch ? (extractNumericBpm(catMatch.tempo) || 120) : 120,
        folderRef: refVal
      });
    });

    drop.innerHTML = results.slice(0, 40).map(r => {
      const payload = encodeURIComponent(JSON.stringify(r));
      return `
        <button type="button" onclick="addSongBlockToMedley('${payload}')" class="w-full text-left px-3 py-2 text-xs text-white hover:bg-amber-500/20 flex items-center justify-between gap-2 border-b border-slate-800/60">
          <span class="truncate"><strong>${r.musica}</strong> <span class="text-slate-400">(${r.autor || "DOXA"})</span></span>
          <span class="text-[10px] font-bold ${r.folderRef ? "text-amber-300" : "text-slate-500"} shrink-0">${r.tom} • ${r.bpm} BPM ${r.folderRef ? "✓ VS" : ""}</span>
        </button>`;
    }).join("");
    drop.classList.remove("hidden");
  };

  // Melhora addSongBlockToMedley para puxar BPM e seções do doxa_automacao.json
  window.addSongBlockToMedley = async function (encodedPayload) {
    document.getElementById("medley-song-picker-drop")?.classList.add("hidden");
    const inp = document.getElementById("medley-add-song-search");
    if (inp) inp.value = "";
    if (!activeMedley) activeMedley = createEmptyMedleyDraft();

    const item = JSON.parse(decodeURIComponent(encodedPayload));
    const cat = window.findFullSongByName(item.musica, item.autor || "");
    const resolvedMusica = cat ? cat.musica : item.musica;
    const resolvedAutor = (cat && cat.autor) ? cat.autor : (item.autor || "");
    const resolvedTom = (cat && cat.tom) ? cat.tom : (item.tom || "C");
    const resolvedBpm = (cat && extractNumericBpm(cat.tempo)) || item.bpm || 120;
    const semi = activeMedley.targetKey ? computeShortestSemitoneShift(resolvedTom, activeMedley.targetKey) : 0;

    const block = {
      musica: resolvedMusica,
      autor: resolvedAutor,
      folderRef: item.folderRef || "",
      origKey: resolvedTom,
      semitones: semi,
      origBpm: resolvedBpm,
      startSec: 0,
      endSec: 0,
      transitionType: "PAD_4"
    };
    activeMedley.blocks.push(block);
    renderMedleyBlocksList();

    await fetchMedleyBlockAutomation(block, false);
    renderMedleyBlocksList();
  };

  // Botões de ajuste fino ±0.5s nos cortes Início/Fim de cada bloco
  window.nudgeMedleyBlockSec = function (idx, field, deltaSec) {
    if (!activeMedley || !activeMedley.blocks[idx]) return;
    const cur = Number(activeMedley.blocks[idx][field]) || 0;
    activeMedley.blocks[idx][field] = Math.max(0, Math.round((cur + deltaSec) * 10) / 10);
    renderMedleyBlocksList();
  };

  // Formata mm:ss.d quando há décimos (ex: 01:12.5)
  function formatMedleyCutTime(sec) {
    if (!sec || sec <= 0 || isNaN(sec)) return "";
    const m = Math.floor(sec / 60);
    const rem = sec % 60;
    const hasFrac = Math.abs(rem - Math.round(rem)) >= 0.05;
    const sStr = hasFrac ? rem.toFixed(1).padStart(4, "0") : String(Math.floor(rem)).padStart(2, "0");
    return `${String(m).padStart(2, "0")}:${sStr}`;
  }

  // Sobrescreve renderMedleyBlocksList para adicionar ajuste fino ±0.5s e indicador de JSON/Cifra
  const _origRenderMedleyBlocksV703 = window.renderMedleyBlocksList;
  window.renderMedleyBlocksList = function () {
    injectMedleyProOptionsPanel();
    if (_origRenderMedleyBlocksV703) _origRenderMedleyBlocksV703();

    const container = document.getElementById("medley-blocks-container");
    if (!container || !activeMedley || !Array.isArray(activeMedley.blocks) || activeMedley.blocks.length === 0) return;

    // Adiciona botões ±0.5s e status de JSON/Cifra em cada card
    const cards = Array.from(container.children).filter(el => el.classList.contains("bg-slate-950"));
    cards.forEach((card, idx) => {
      const b = activeMedley.blocks[idx];
      if (!b) return;
      const inputs = card.querySelectorAll("input[type='text']");
      if (inputs.length >= 2) {
        inputs[0].value = formatMedleyCutTime(b.startSec);
        inputs[1].value = formatMedleyCutTime(b.endSec);

        if (!card.querySelector(".medley-nudge-bar")) {
          const nudge = document.createElement("div");
          nudge.className = "medley-nudge-bar flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-800/80 text-[10px]";
          const hasJson = !!((medleySectionsCache[normalizeSongKey(b.musica)] || []).length || medleyAutoDataCache["ref::" + b.folderRef]);
          const hasCat = !!window.findFullSongByName(b.musica, b.autor || "");
          nudge.innerHTML = `
            <div class="flex items-center gap-1.5">
              <span class="px-1.5 py-0.5 rounded ${hasCat ? "bg-emerald-500/20 text-emerald-300" : "bg-amber-500/15 text-amber-300"} font-bold">${hasCat ? "✓ Cifra/Catálogo" : "⚠ Sem vínculo Catálogo"}</span>
              <span class="px-1.5 py-0.5 rounded ${hasJson ? "bg-cyan-500/20 text-cyan-300" : "bg-slate-800 text-slate-400"} font-bold">${hasJson ? "✓ JSON Regiões/Letra" : "Sem JSON"}</span>
            </div>
            <div class="flex items-center gap-1">
              <span class="text-slate-400">Início:</span>
              <button type="button" onclick="nudgeMedleyBlockSec(${idx},'startSec',-0.5)" class="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-white font-mono">-0.5s</button>
              <button type="button" onclick="nudgeMedleyBlockSec(${idx},'startSec',0.5)" class="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-white font-mono">+0.5s</button>
              <span class="text-slate-400 ml-1">Fim:</span>
              <button type="button" onclick="nudgeMedleyBlockSec(${idx},'endSec',-0.5)" class="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-white font-mono">-0.5s</button>
              <button type="button" onclick="nudgeMedleyBlockSec(${idx},'endSec',0.5)" class="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-white font-mono">+0.5s</button>
            </div>
          `;
          card.appendChild(nudge);
        }
      }
    });
  };

  // ==========================================================================
  // 4. EXPORTAÇÃO DE LETRA COM BASE NAS REGIÕES + doxa_automacao.json
  // ==========================================================================
  function filterSlidesForMedleyBlock(autoData, startSec, endSec) {
    if (!autoData || !Array.isArray(autoData.slides) || autoData.slides.length === 0) return [];
    const sSec = Math.max(0, Number(startSec) || 0);
    const eSec = Number(endSec) || 0;

    return autoData.slides
      .filter(sl => {
        if (!sl || sl.skipped) return false;
        const t = Number(sl.timeSec) || 0;
        if (sSec > 0 && t < sSec - 0.35) return false;
        if (eSec > sSec && t >= eSec - 0.15) return false;
        return !!String(sl.text || "").trim();
      })
      .sort((a, b) => (Number(a.timeSec) || 0) - (Number(b.timeSec) || 0));
  }

  window.buildActiveMedleyUnifiedArtifacts = async function () {
    if (!activeMedley || !Array.isArray(activeMedley.blocks) || activeMedley.blocks.length === 0) {
      alert("Adicione pelo menos 1 música no Construtor de Medley primeiro.");
      return null;
    }

    const holyricsSections = [];
    const regionsLyricsSections = [];
    const chordSections = [];
    const routeSummary = [];

    for (let i = 0; i < activeMedley.blocks.length; i++) {
      const b = activeMedley.blocks[i];
      reconcileMedleyBlockWithCatalogAndFolders(b);
      const isLast = i === activeMedley.blocks.length - 1;
      const autoData = await fetchMedleyBlockAutomation(b, false);

      const effKey = transposeChordToken(b.origKey || "C", b.semitones || 0);
      const startSec = Math.max(0, Number(b.startSec) || 0);
      const endSec = Math.max(0, Number(b.endSec) || 0);
      const startCue = findCueLabelAtSec(b.musica, startSec);
      const endCue = findCueLabelAtSec(b.musica, endSec);
      const catSong = window.findFullSongByName(b.musica, b.autor || "");
      const info = getResolvedSongDetails(catSong || { musica: b.musica, autor: b.autor || "", tom: b.origKey || "-" });

      routeSummary.push({
        ordem: i + 1,
        musica: info.musica || b.musica,
        autor: info.autor || b.autor || "",
        origKey: b.origKey || "-",
        effKey,
        semitones: b.semitones || 0,
        bpm: b.origBpm || 120,
        corte: (startSec > 0 || endSec > 0)
          ? `${startCue || formatMedleyCutTime(startSec) || "00:00"} -> ${endCue || (endSec > 0 ? formatMedleyCutTime(endSec) : "Fim")}`
          : "Completa",
        transicao: isLast ? "Final do Medley" : getMedleyTransitionLabel(b.transitionType || "PAD_4")
      });

      // 1. Cifra recortada e transposta
      let rawChord = "";
      if (typeof extractAndCacheSongChordText === "function") {
        try { rawChord = await extractAndCacheSongChordText(info); } catch (e) {}
      }
      const slicedChord = sliceChordTextByCueLabels(rawChord, startCue, endCue);
      const transposedChord = slicedChord
        ? transposeRawChordTextLines(slicedChord, b.semitones || 0)
        : "(Cifra .TXT não encontrada no banco para esta música)";

      const chordHeader =
        `============================================================\n` +
        `${i + 1}. ${String(info.musica || b.musica).toUpperCase()} | Tom: ${effKey} (${b.semitones >= 0 ? "+" + b.semitones : b.semitones} st) | ${b.origBpm || 120} BPM\n` +
        `============================================================\n`;
      const chordFooter = !isLast ? `\n\n>>> [${getMedleyTransitionLabel(b.transitionType || "PAD_4")}] <<<\n` : "";
      chordSections.push(chordHeader + transposedChord + chordFooter);

      // 2. Slides da Letra (estritamente das regiões via doxa_automacao.json)
      const filteredSlides = filterSlidesForMedleyBlock(autoData, startSec, endSec);
      let cleanHolyricsBlocks = [];
      let regionAnnotatedBlocks = [];

      if (filteredSlides.length > 0) {
        filteredSlides.forEach(sl => {
          const txt = String(sl.text || "").trim();
          const isInstr = typeof isInstrumentalOrBlackoutSlide === "function"
            ? isInstrumentalOrBlackoutSlide(sl)
            : /^\[\s*(instrumental|solo|interl[uú]dio|tela\s*preta|blackout)\s*\]$/i.test(txt);

          if (!isInstr) {
            cleanHolyricsBlocks.push(txt);
          }
          const cuePrefix = sl.cueType ? `[${sl.cueType}] (${formatMedleyCutTime(sl.timeSec) || "00:00"})\n` : "";
          regionAnnotatedBlocks.push(cuePrefix + txt);
        });
      } else if (slicedChord) {
        cleanHolyricsBlocks = stripChordsToCleanLyricBlocks(slicedChord);
        regionAnnotatedBlocks = cleanHolyricsBlocks.slice();
      }

      if (cleanHolyricsBlocks.length > 0) {
        holyricsSections.push(cleanHolyricsBlocks.join("\r\n\r\n"));
      }
      if (regionAnnotatedBlocks.length > 0) {
        const regHead = `=== ${i + 1}. ${String(info.musica || b.musica).toUpperCase()} (Tom: ${effKey} | ${b.origBpm || 120} BPM | Corte: ${routeSummary[i].corte}) ===`;
        const regFoot = !isLast ? `\r\n--- ${getMedleyTransitionLabel(b.transitionType || "PAD_4")} ---` : "";
        regionsLyricsSections.push(regHead + "\r\n\r\n" + regionAnnotatedBlocks.join("\r\n\r\n") + regFoot);
      }
    }

    return {
      nome: activeMedley.nome || "Medley_DOXA",
      holyricsTxt: holyricsSections.join("\r\n\r\n"),
      regionsLyricsTxt: regionsLyricsSections.join("\r\n\r\n"),
      unifiedChordTxt: chordSections.join("\n\n"),
      routeSummary
    };
  };

  window.exportActiveMedleyLyricsWithRegionsTxt = async function () {
    const art = await window.buildActiveMedleyUnifiedArtifacts();
    if (!art) return;
    if (!art.regionsLyricsTxt.trim()) {
      alert("Nenhuma letra encontrada nas músicas deste medley.");
      return;
    }
    const safeName = sanitizeFileSystemName(`Medley_${art.nome}_Letra_Regioes.txt`, "Medley_Letra_Regioes.txt", "txt");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([art.regionsLyricsTxt], { type: "text/plain;charset=utf-8" }));
    a.download = safeName;
    a.click();
  };

  // ==========================================================================
  // 5. SINTETIZADORES DE TRANSIÇÃO NATURAL (.WAV): COUNT-IN & CYMBAL SWELL
  // ==========================================================================
  function encodeMonoWav16(pcmFloat, sampleRate) {
    let peak = 0;
    for (let i = 0; i < pcmFloat.length; i++) {
      const a = Math.abs(pcmFloat[i]);
      if (a > peak) peak = a;
    }
    const norm = peak > 0.96 ? (0.94 / peak) : 1.0;
    const dataSize = pcmFloat.length * 2;
    const buf = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buf);
    const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
    writeStr(0, "RIFF"); view.setUint32(4, 36 + dataSize, true); writeStr(8, "WAVE");
    writeStr(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    writeStr(36, "data"); view.setUint32(40, dataSize, true);
    const pcm16 = new Int16Array(buf, 44);
    for (let i = 0; i < pcmFloat.length; i++) {
      const s = Math.max(-1, Math.min(1, pcmFloat[i] * norm));
      pcm16[i] = s < 0 ? s * 32768 : s * 32767;
    }
    return new Blob([buf], { type: "audio/wav" });
  }

  function buildBridgeClickCountInWav(bpm) {
    const sr = 22050;
    const beatSec = 60 / Math.max(40, Math.min(240, Number(bpm) || 120));
    const durSec = beatSec * 4;
    const total = Math.ceil(durSec * sr);
    const pcm = new Float32Array(total);
    for (let b = 0; b < 4; b++) {
      const startIdx = Math.floor(b * beatSec * sr);
      const freq = b === 0 ? 1520 : 1020;
      const len = Math.floor(0.042 * sr);
      for (let i = 0; i < len && (startIdx + i) < total; i++) {
        const env = Math.pow(1 - (i / len), 2.4);
        pcm[startIdx + i] += Math.sin(2 * Math.PI * freq * (i / sr)) * 0.72 * env;
      }
    }
    return { blob: encodeMonoWav16(pcm, sr), durSec };
  }

  async function buildBridgeVoiceCountInWav(bpm) {
    if (typeof getOrFetchSpokenCueBuffer !== "function" || typeof mixSpokenBufferIntoPcm !== "function") {
      return null;
    }
    const sr = 22050;
    const beatSec = 60 / Math.max(40, Math.min(240, Number(bpm) || 120));
    const durSec = beatSec * 4;
    const total = Math.ceil(durSec * sr);
    const pcm = new Float32Array(total);
    const keys = ["COUNT_1", "COUNT_2", "COUNT_3", "COUNT_4"];
    let anyVoice = false;

    for (let b = 0; b < 4; b++) {
      try {
        const buf = await getOrFetchSpokenCueBuffer(keys[b]);
        if (buf) {
          anyVoice = true;
          mixSpokenBufferIntoPcm(pcm, sr, buf, b * beatSec, 1.15, beatSec * 0.92);
        }
      } catch (e) {}
    }
    if (!anyVoice) return null;
    return { blob: encodeMonoWav16(pcm, sr), durSec };
  }

  // Sintetiza um Prato Reverso (Swell de 1 compasso) + Crash suave no Tempo 1
  function buildCymbalSwellCrashWav(bpm) {
    const sr = 22050;
    const beatSec = 60 / Math.max(40, Math.min(240, Number(bpm) || 120));
    const swellSec = beatSec * 4;
    const tailSec = 2.6;
    const totalSec = swellSec + tailSec;
    const total = Math.ceil(totalSec * sr);
    const pcmL = new Float32Array(total);
    const pcmR = new Float32Array(total);

    // Estado de filtro passa-alta simples (1º ordem) para deixar o prato brilhante e sem grave sujo
    let prevL = 0, hpL = 0, prevR = 0, hpR = 0;
    const alpha = 0.72;

    for (let i = 0; i < total; i++) {
      const t = i / sr;
      const nL = (Math.random() * 2 - 1);
      const nR = (Math.random() * 2 - 1);
      hpL = alpha * (hpL + nL - prevL); prevL = nL;
      hpR = alpha * (hpR + nR - prevR); prevR = nR;

      // Harmônicos metálicos sutis de prato
      const metal = 0.12 * Math.sin(2 * Math.PI * 3140 * t)
        + 0.09 * Math.sin(2 * Math.PI * 4680 * t)
        + 0.07 * Math.sin(2 * Math.PI * 6310 * t);

      let env = 0;
      if (t < swellSec) {
        const p = t / swellSec;
        env = Math.pow(p, 3.2) * 0.58;
      } else {
        const dt = t - swellSec;
        const attack = dt < 0.012 ? (dt / 0.012) : 1.0;
        env = attack * 0.65 * Math.exp(-dt * 1.65);
      }

      pcmL[i] = Math.max(-0.92, Math.min(0.92, (hpL * 0.85 + metal) * env));
      pcmR[i] = Math.max(-0.92, Math.min(0.92, (hpR * 0.85 - metal * 0.8) * env));
    }

    return {
      blob: encodeStereoWav16(pcmL, pcmR, sr),
      swellSec,
      totalSec
    };
  }

  // Constrói bloco <SOURCE MIDI nativo do REAPER diretamente a partir de eventos em segundos locais
  function buildReaperInlineMidiBlockFromEvents(eventsSecList, itemLenSec, bpm) {
    const division = 480;
    const safeBpm = Math.max(40, Math.min(240, Number(bpm) || 120));
    const rawEvents = [];

    (eventsSecList || []).forEach(ev => {
      const tSec = Math.max(0, Number(ev.relSec) || 0);
      if (tSec > itemLenSec + 0.05) return;
      const startTick = Math.max(0, Math.round((tSec * safeBpm / 60) * division));
      const endTick = startTick + Math.round(division * 0.25);
      const note = Math.max(1, Math.min(127, Number(ev.note) || 36));
      rawEvents.push({ tick: startTick, status: 0x90, d1: note, d2: 100 });
      rawEvents.push({ tick: endTick, status: 0x80, d1: note, d2: 0 });
    });

    rawEvents.sort((a, b) => a.tick - b.tick);
    const totalTicks = Math.max(division, Math.ceil((itemLenSec * safeBpm / 60) * division));
    let prevTick = 0;
    let lines = "";
    rawEvents.forEach(ev => {
      const delta = Math.max(0, ev.tick - prevTick);
      prevTick = ev.tick;
      lines += `        E ${delta} ${ev.status.toString(16).padStart(2, "0")} ${ev.d1.toString(16).padStart(2, "0")} ${ev.d2.toString(16).padStart(2, "0")}\n`;
    });
    const remTicks = Math.max(0, totalTicks - prevTick);
    lines += `        E ${remTicks} b0 7b 00\n`;

    return `      <SOURCE MIDI\n        HASDATA 1 ${division} QN\n${lines}      >\n`;
  }

  async function saveOrFallbackWavInMedley(blob, fileName, dirHandle, basePath, sep) {
    let relPath = basePath ? `${basePath}${sep}${fileName}` : fileName;
    if (dirHandle && blob) {
      try {
        const fh = await dirHandle.getFileHandle(fileName, { create: true });
        const w = await fh.createWritable();
        await w.write(blob);
        await w.close();
        return (dirHandle === localVsRootHandle) ? fileName : `${dirHandle.name}\\${fileName}`;
      } catch (eW) {}
    } else if (blob) {
      try {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = fileName;
        a.click();
        return fileName;
      } catch (eDl) {}
    }
    return relPath;
  }

  async function resolvePadFileForMedleyNote(padNote, padPack, targetDirHandle, folderTitle, basePath, sep) {
    let padExt = "wav";
    let padBlob = null;

    if (!padPack.isBuiltin && padPack.tons && padPack.tons[padNote]) {
      try {
        const rp = await fetchTrackCachedOrNetwork(padPack.tons[padNote].audioRef, true);
        if (rp && rp.base64) {
          padExt = padPack.tons[padNote].extensao || "mp3";
          padBlob = new Blob([base64ToUint8Array(rp.base64)], { type: rp.mimeType || "audio/mpeg" });
        }
      } catch (eP) {}
    }
    if (!padBlob) {
      padExt = "wav";
      padBlob = buildSynthesizedPadLoopWavBytes(padNote, padPack);
    }

    const padFileName = `Continuous_Pad_${padNote.replace("#", "s")}.${padExt}`;
    let padFilePath = basePath ? `${basePath}${sep}${folderTitle}${sep}${padFileName}` : `${folderTitle}${sep}${padFileName}`;
    if (targetDirHandle && padBlob) {
      try {
        const ph = await targetDirHandle.getFileHandle(padFileName, { create: true });
        const w = await ph.createWritable();
        await w.write(padBlob);
        await w.close();
        padFilePath = (targetDirHandle === localVsRootHandle) ? padFileName : `${folderTitle}\\${padFileName}`;
      } catch (ePW) {}
    } else if (padBlob) {
      try {
        const aPad = document.createElement("a");
        aPad.href = URL.createObjectURL(padBlob);
        aPad.download = padFileName;
        aPad.click();
        padFilePath = padFileName;
      } catch (eDlPad) {}
    }
    return { padFileName, padFilePath, srcTag: getReaperSourceTagByFilename(padFileName) };
  }

  // ==========================================================================
  // 6. NOVO EXPORTADOR .RPP DE MEDLEY PRO (LYRICS + MIDI + TRANSIÇÕES NATURAIS)
  // ==========================================================================
  window.exportActiveMedleyToReaper = async function (downloadOffline = false) {
    if (!activeMedley || !activeMedley.blocks || activeMedley.blocks.length === 0) {
      alert("Adicione músicas ao medley primeiro.");
      return;
    }
    if (downloadOffline) {
      if (!window.showDirectoryPicker) {
        alert("Use o Chrome ou Edge no computador para baixar o VS offline direto na pasta.");
        return;
      }
      try {
        if (!localVsRootHandle) {
          localVsRootHandle = await window.showDirectoryPicker({ mode: "readwrite" });
        }
      } catch (e) { return; }
    }

    const opts = window.getMedleyProExportOptions();
    const statusBox = document.getElementById("medley-export-status");
    statusBox.classList.remove("hidden");
    statusBox.innerHTML = `<p class="font-bold text-amber-300"><i class="fa-solid fa-spinner fa-spin mr-1.5"></i>Montando projeto REAPER Pro do Medley "${activeMedley.nome}"...</p>`;

    try {
      if (vsFolders.length === 0 && localVsSubfolders.length === 0) await loadVsFolders(false);
      const routing = document.getElementById("reaper-routing-mode")?.value || "STEREO_CENTER";
      const muteFlags = getReaperLiveMuteFlags();
      const basePath = (localStorage.getItem("doxa_reaper_base_path") || "").trim().replace(/[\\/]+$/, "");
      const sep = basePath.includes("/") ? "/" : "\\";
      const padPack = getAllPadPacks().find(p => p.id === padActivePackId) || PAD_BUILTIN_PACKS[0];

      const slotsList = REAPER_FIXED_SLOTS.map(s => {
        if (s.id === "HOLYRICS_MIDI" && opts.includeMidi) {
          return Object.assign({}, s, { optional: false, itemsRpp: [] });
        }
        return Object.assign({}, s, { itemsRpp: [] });
      });

      const makeLane = (slotId, usedMap) => {
        const count = (usedMap[slotId] || 0) + 1;
        usedMap[slotId] = count;
        const targetKey = count === 1 ? slotId : `${slotId}_${count}`;
        let lane = slotsList.find(s => s.id === targetKey);
        if (!lane) {
          const base = slotsList.find(s => s.id === slotId) || slotsList[slotsList.length - 1];
          lane = Object.assign({}, base, { id: targetKey, name: `${base.name} ${count}`, itemsRpp: [] });
          const lastIdx = slotsList.map(s => s.id.replace(/_\d+$/, "")).lastIndexOf(slotId);
          if (lastIdx > -1) slotsList.splice(lastIdx + 1, 0, lane);
          else slotsList.push(lane);
        }
        return lane;
      };

      const runWithPool = async (taskList, concurrency, workerFn) => {
        let cursor = 0;
        const workers = Array.from({ length: Math.min(concurrency, taskList.length) }, async () => {
          while (cursor < taskList.length) {
            const curIdx = cursor++;
            await workerFn(taskList[curIdx], curIdx);
          }
        });
        await Promise.all(workers);
      };

      // Pasta auxiliar para arquivos de transição (Count-in, Swell, Pads)
      let fxDirHandle = null;
      const fxFolderName = "_Medley_Transicoes";
      if (localVsRootHandle) {
        try {
          fxDirHandle = await localVsRootHandle.getDirectoryHandle(fxFolderName, { create: true });
        } catch (eFx) { fxDirHandle = localVsRootHandle; }
      }

      let cursorSec = 0;
      let markersRpp = "";
      let tempoPoints = "";
      let firstBpm = 120;
      let logHtml = "";
      const medleyLyricsSlides = [];
      const blocks = activeMedley.blocks;

      // Pré-carrega automações e reconcilia metadados de todos os blocos
      const blockAutos = [];
      for (let i = 0; i < blocks.length; i++) {
        reconcileMedleyBlockWithCatalogAndFolders(blocks[i]);
        blockAutos[i] = await fetchMedleyBlockAutomation(blocks[i], false);
      }

      const getBlockEffectiveBpm = (blk) => {
        const orig = Math.max(40, Math.min(240, Number(blk.origBpm) || 120));
        return activeMedley.bpmMode === "LOCK_BPM"
          ? Math.max(40, Math.min(240, Number(activeMedley.targetBpm) || orig))
          : orig;
      };

      const getBlockEffectiveTom = (blk) => transposeChordToken(blk.origKey || "C", Number(blk.semitones) || 0);

      for (let i = 0; i < blocks.length; i++) {
        const b = blocks[i];
        const nextB = (i < blocks.length - 1) ? blocks[i + 1] : null;
        const isLast = !nextB;

        const origBpm = Math.max(40, Math.min(240, Number(b.origBpm) || 120));
        const targetBpm = getBlockEffectiveBpm(b);
        const nextTargetBpm = nextB ? getBlockEffectiveBpm(nextB) : targetBpm;
        const playRate = targetBpm / origBpm;
        const semitones = Number(b.semitones) || 0;
        const effectiveTom = getBlockEffectiveTom(b);
        const nextEffectiveTom = nextB ? getBlockEffectiveTom(nextB) : effectiveTom;

        if (i === 0) firstBpm = targetBpm;
        tempoPoints += `    PT ${cursorSec.toFixed(6)} ${targetBpm} 1\n`;

        let songFiles = [];
        let fullDurSec = 240;
        let folderTitle = sanitizeFileSystemName(b.musica, `Medley_${i + 1}`, "");
        let songDirHandle = null;

        // 1. Carrega/baixa stems de áudio da pasta Local ou Drive
        if (b.folderRef && String(b.folderRef).startsWith("LOCAL::")) {
          const lf = localVsSubfolders.find(f => f.folderRef === b.folderRef);
          if (lf) {
            folderTitle = lf.nome;
            songDirHandle = lf.handle;
            const d = await getMaxDurationFromLocalFiles(lf.files);
            if (d > 15) fullDurSec = d;
            lf.files.forEach(entry => {
              if (!/\.(mid|midi)$/i.test(entry.name)) {
                songFiles.push({
                  displayName: entry.name,
                  filePath: `${lf.nome}\\${entry.relPath}`,
                  srcTag: getReaperSourceTagByFilename(entry.name),
                  slotId: classifyTrackSlotForReaper(entry.name, lf.nome)
                });
              }
            });
          }
        } else if (b.folderRef) {
          const df = vsFolders.find(f => f.folderRef === b.folderRef);
          if (df) {
            folderTitle = df.nome;
            let faixasData = await dbGet("catalog", "vsFolder_" + df.folderRef);
            if (navigator.onLine && scriptUrl) {
              try {
                const res = await fetch(`${scriptUrl}?action=listarFaixasVs&folderRef=${encodeURIComponent(df.folderRef)}&t=${Date.now()}`);
                const d = await res.json();
                if (d && d.status === "ok") {
                  faixasData = d;
                  await dbPut("catalog", "vsFolder_" + df.folderRef, d);
                }
              } catch (eRefM) {}
            }
            const faixas = ((faixasData && faixasData.faixas) || []).filter(fx => !/\.(mid|midi)$/i.test(fx.nomeArquivo || ""));

            if (downloadOffline && localVsRootHandle) {
              const safeFolder = sanitizeFileSystemName(df.nome, `Medley_${i + 1}`, "");
              folderTitle = safeFolder;
              try { songDirHandle = await localVsRootHandle.getDirectoryHandle(safeFolder, { create: true }); } catch (eD) {}
              let measured = 0;
              const arr = new Array(faixas.length);
              await runWithPool(faixas, 5, async (fx, fIdx) => {
                const realName = sanitizeFileSystemName(fx.nomeArquivo || fx.nomeFaixa, `Faixa_${fIdx + 1}`, fx.extensao || "m4a");
                let wrote = false, blob = null;
                if (songDirHandle) {
                  try {
                    const ef = await (await songDirHandle.getFileHandle(realName)).getFile();
                    if (ef && ef.size > 0) { wrote = true; blob = ef; }
                  } catch (eN) {}
                }
                if (!wrote) {
                  const raw = await fetchTrackCachedOrNetwork(fx.audioRef, false);
                  blob = new Blob([base64ToUint8Array(raw.base64)], { type: raw.mimeType || "audio/mp4" });
                  if (songDirHandle) {
                    try {
                      const fh = await songDirHandle.getFileHandle(realName, { create: true });
                      const w = await fh.createWritable();
                      await w.write(blob);
                      await w.close();
                      wrote = true;
                    } catch (eW) {}
                  }
                }
                if (blob) {
                  const d = await measureBlobAudioDuration(blob);
                  if (d > measured) measured = d;
                }
                arr[fIdx] = {
                  displayName: realName,
                  filePath: wrote ? `${safeFolder}\\${realName}` : (basePath ? `${basePath}${sep}${df.nome}${sep}${realName}` : `${df.nome}${sep}${realName}`),
                  srcTag: getReaperSourceTagByFilename(realName),
                  slotId: classifyTrackSlotForReaper(realName, df.nome)
                };
              });
              if (measured > 15) fullDurSec = measured;
              arr.filter(Boolean).forEach(sf => songFiles.push(sf));
            } else {
              faixas.forEach((fx, fIdx) => {
                const realName = fx.nomeArquivo || `Faixa_${fIdx + 1}.m4a`;
                songFiles.push({
                  displayName: realName,
                  filePath: basePath ? `${basePath}${sep}${df.nome}${sep}${realName}` : `${df.nome}${sep}${realName}`,
                  srcTag: getReaperSourceTagByFilename(realName),
                  slotId: classifyTrackSlotForReaper(realName, df.nome)
                });
              });
            }
          }
        }

        // 2. Cortes (com opção de Snap no tempo do BPM)
        let startSoffs = Math.max(0, Number(b.startSec) || 0);
        let rawEndSec = (Number(b.endSec) && Number(b.endSec) > startSoffs) ? Number(b.endSec) : fullDurSec;
        if (opts.snapCutsToBeat) {
          if (startSoffs > 0) startSoffs = snapSecToBar(startSoffs, origBpm);
          if (Number(b.endSec) > startSoffs) rawEndSec = Math.max(startSoffs + 4, snapSecToBar(rawEndSec, origBpm));
        }
        const clipOrigLen = Math.max(4, rawEndSec - startSoffs);
        const clipTimelineLen = clipOrigLen / playRate;

        const transType = b.transitionType || "PAD_4";
        const prevTrans = i > 0 ? (blocks[i - 1].transitionType || "PAD_4") : "DRY_CUT";
        const bridgeBars = (!isLast && transType === "PAD_8") ? 8 : ((!isLast && transType === "PAD_4") ? 4 : 0);
        const bridgeBpmForCalc = (opts.bridgeCountIn && bridgeBars > 0) ? nextTargetBpm : targetBpm;
        const bridgeSec = bridgeBars > 0 ? (bridgeBars * 4 * (60 / bridgeBpmForCalc)) : 0;

        // 3. Região colorida da música + Região da Ponte (se houver)
        const rgnCol = rgbToReaperNative(201, 164, 73);
        const rgnId = i * 2 + 1;
        markersRpp += `  MARKER ${rgnId} ${cursorSec.toFixed(6)} "${i + 1}. ${b.musica.replace(/"/g, "'")} (${effectiveTom})" 1 ${rgnCol} 1 R\n`;
        markersRpp += `  MARKER ${rgnId} ${(cursorSec + clipTimelineLen).toFixed(6)} "" 1\n`;

        if (!isLast && bridgeSec > 0) {
          const bridgeCol = rgbToReaperNative(16, 185, 129);
          markersRpp += `  MARKER ${rgnId + 1} ${(cursorSec + clipTimelineLen).toFixed(6)} "Ponte Pad (${resolvePadRootKeyFromSongTom(effectiveTom)} -> ${resolvePadRootKeyFromSongTom(nextEffectiveTom)})" 1 ${bridgeCol} 1 R\n`;
          markersRpp += `  MARKER ${rgnId + 1} ${(cursorSec + clipTimelineLen + bridgeSec).toFixed(6)} "" 1\n`;
        }

        // 4. Slides filtrados -> Track Lyrics + Track Holyrics MIDI (alinhados no milissegundo!)
        const autoData = blockAutos[i];
        const filteredSlides = filterSlidesForMedleyBlock(autoData, startSoffs, rawEndSec);
        const blockMidiEvents = [];

        filteredSlides.forEach(sl => {
          const relOrigSec = Math.max(0, (Number(sl.timeSec) || 0) - startSoffs);
          const relTimelineSec = relOrigSec / playRate;
          const absMedleySec = cursorSec + relTimelineSec;
          const isInstr = typeof isInstrumentalOrBlackoutSlide === "function"
            ? isInstrumentalOrBlackoutSlide(sl)
            : /^\[\s*(instrumental|solo|interl[uú]dio|tela\s*preta|blackout)\s*\]$/i.test(String(sl.text || "").trim());

          if (opts.includeLyrics && !isInstr) {
            medleyLyricsSlides.push({ text: String(sl.text || "").trim(), timeSec: absMedleySec });
          }
          if (opts.includeMidi) {
            blockMidiEvents.push({ relSec: relTimelineSec, note: isInstr ? 38 : 36 });
          }
        });

        if (opts.includeMidi && blockMidiEvents.length > 0) {
          const midiLane = slotsList.find(s => s.id === "HOLYRICS_MIDI");
          if (midiLane) {
            const midiSrc = buildReaperInlineMidiBlockFromEvents(blockMidiEvents, clipTimelineLen, targetBpm);
            midiLane.itemsRpp.push(
              `    <ITEM\n` +
              `      POSITION ${cursorSec.toFixed(6)}\n` +
              `      LENGTH ${clipTimelineLen.toFixed(6)}\n` +
              `      LOOP 0\n` +
              `      NAME "${(b.musica + " - Holyrics MIDI").replace(/"/g, "'")}"\n` +
              midiSrc +
              `    >\n`
            );
          }
        }

        // Nota D2 (38 = Tela Preta) automática no início da ponte de transição
        if (opts.includeMidi && !isLast && bridgeSec > 0) {
          const midiLane = slotsList.find(s => s.id === "HOLYRICS_MIDI");
          if (midiLane) {
            const d2Src = buildReaperInlineMidiBlockFromEvents([{ relSec: 0, note: 38 }], Math.min(2.0, bridgeSec), bridgeBpmForCalc);
            midiLane.itemsRpp.push(
              `    <ITEM\n` +
              `      POSITION ${(cursorSec + clipTimelineLen).toFixed(6)}\n` +
              `      LENGTH ${Math.min(2.0, bridgeSec).toFixed(6)}\n` +
              `      LOOP 0\n` +
              `      NAME "Tela Preta (D2 - Ponte)"\n` +
              d2Src +
              `    >\n`
            );
          }
        }

        // 5. Continuous Pad (com Crossfade Harmônico Tom A -> Tom B na ponte)
        const padNoteA = resolvePadRootKeyFromSongTom(effectiveTom);
        const padNoteB = resolvePadRootKeyFromSongTom(nextEffectiveTom);
        let targetPadDir = songDirHandle || fxDirHandle || localVsRootHandle;
        const padInfoA = await resolvePadFileForMedleyNote(padNoteA, padPack, targetPadDir, songDirHandle ? folderTitle : fxFolderName, basePath, sep);

        const padLane = slotsList.find(s => s.id === "CONTINUOUS_PAD");
        if (padLane && !songFiles.some(sf => sf.slotId === "CONTINUOUS_PAD")) {
          const sameKeyBridge = !isLast && bridgeSec > 0 && padNoteA === padNoteB;
          const xfadeHalf = (opts.harmonicPadXfade && !isLast && bridgeSec > 0 && !sameKeyBridge) ? (bridgeSec * 0.5) : 0;

          const padALen = sameKeyBridge
            ? (clipTimelineLen + bridgeSec + 1.5)
            : (xfadeHalf > 0 ? (clipTimelineLen + bridgeSec * 0.75) : (clipTimelineLen + bridgeSec));
          const padAFadeIn = (i > 0 && prevTrans.startsWith("PAD_")) ? "2.00" : "3.00";
          const padAFadeOut = xfadeHalf > 0 ? Math.max(2.0, xfadeHalf).toFixed(2) : "4.00";

          padLane.itemsRpp.push(
            `    <ITEM\n` +
            `      POSITION ${cursorSec.toFixed(6)}\n` +
            `      LENGTH ${padALen.toFixed(6)}\n` +
            `      LOOP 1\n` +
            `      FADEIN 1 ${padAFadeIn} 0 1 0 0 0\n` +
            `      FADEOUT 1 ${padAFadeOut} 0 1 0 0 0\n` +
            `      NAME "Pad (${padNoteA}) - ${b.musica.replace(/"/g, "'")}"\n` +
            `      <SOURCE ${padInfoA.srcTag}\n` +
            `        FILE "${padInfoA.padFilePath}"\n` +
            `      >\n` +
            `    >\n`
          );

          // Crossfade Harmônico: Pad no Tom B já entra na metade da ponte preparando o ouvido!
          if (xfadeHalf > 0 && nextB) {
            const padInfoB = await resolvePadFileForMedleyNote(padNoteB, padPack, fxDirHandle || targetPadDir, fxFolderName, basePath, sep);
            const padBStart = cursorSec + clipTimelineLen + (bridgeSec * 0.25);
            const padBLen = bridgeSec * 0.75 + 2.0;
            padLane.itemsRpp.push(
              `    <ITEM\n` +
              `      POSITION ${padBStart.toFixed(6)}\n` +
              `      LENGTH ${padBLen.toFixed(6)}\n` +
              `      LOOP 1\n` +
              `      FADEIN 1 ${Math.max(2.0, xfadeHalf).toFixed(2)} 0 1 0 0 0\n` +
              `      FADEOUT 1 2.00 0 1 0 0 0\n` +
              `      NAME "Pad Transição (${padNoteA} -> ${padNoteB})"\n` +
              `      <SOURCE ${padInfoB.srcTag}\n` +
              `        FILE "${padInfoB.padFilePath}"\n` +
              `      >\n` +
              `    >\n`
            );
          }
        }

        // 6. Stems da música com Stem-Aware Fades (Bateria/Click secos, Melódicos suaves)
        const usedMap = {};
        songFiles.forEach(sf => {
          const lane = makeLane(sf.slotId, usedMap);
          const isMelodic = MEDLEY_MELODIC_SLOTS.has(sf.slotId) && !sf.isContinuousPadLoop;
          const isRhythmic = MEDLEY_RHYTHMIC_SLOTS.has(sf.slotId);
          const pitchSt = isMelodic ? semitones : 0;

          let fIn = "0.02";
          let fOut = "0.05";
          let extraTailSec = 0;

          if (opts.stemAwareFades) {
            if (isRhythmic) {
              fIn = (prevTrans === "CROSSFADE_4" && sf.slotId === "BASS") ? "0.40" : "0.01";
              fOut = (!isLast && transType === "CROSSFADE_4" && sf.slotId === "BASS") ? "0.60" : "0.08";
            } else {
              fIn = prevTrans === "CROSSFADE_4" ? "3.50" : (prevTrans.startsWith("PAD_") ? "0.35" : "0.02");
              if (!isLast && transType === "CROSSFADE_4") {
                fOut = "3.50";
              } else if (!isLast && transType.startsWith("PAD_")) {
                fOut = "2.80";
                // Permite que a cauda de piano/vozes/guitarras decaia suavemente sobre o Pad
                const availableAfterCut = Math.max(0, fullDurSec - rawEndSec);
                extraTailSec = Math.min(2.0, availableAfterCut / playRate, bridgeSec * 0.45);
              } else {
                fOut = "0.12";
              }
            }
          } else {
            fIn = prevTrans === "CROSSFADE_4" ? "4.00" : (prevTrans.startsWith("PAD_") ? "1.50" : "0.02");
            fOut = (!isLast && transType === "CROSSFADE_4") ? "4.00" : ((!isLast && transType.startsWith("PAD_")) ? "2.50" : "0.05");
          }

          const itemLen = clipTimelineLen + extraTailSec;
          const playRateLine = (Math.abs(playRate - 1) > 0.001 || pitchSt !== 0)
            ? `      PLAYRATE ${playRate.toFixed(6)} 1 ${pitchSt.toFixed(6)} 589824 0 0.0025\n`
            : "";

          lane.itemsRpp.push(
            `    <ITEM\n` +
            `      POSITION ${cursorSec.toFixed(6)}\n` +
            `      LENGTH ${itemLen.toFixed(6)}\n` +
            `      LOOP 0\n` +
            `      SOFFS ${startSoffs.toFixed(6)}\n` +
            playRateLine +
            `      FADEIN 1 ${fIn} 0 1 0 0 0\n` +
            `      FADEOUT 1 ${fOut} 0 1 0 0 0\n` +
            `      NAME "${sf.displayName.replace(/"/g, "'")}"\n` +
            `      <SOURCE ${sf.srcTag}\n` +
            `        FILE "${sf.filePath}"\n` +
            `      >\n` +
            `    >\n`
          );
        });

        // 7. Count-in (1 compasso antes da próxima música) + Swell de Prato + Rampa de BPM
        if (!isLast) {
          const nextEntrySec = transType === "CROSSFADE_4"
            ? (cursorSec + Math.max(2, clipTimelineLen - 4.0))
            : (transType.startsWith("PAD_") ? (cursorSec + clipTimelineLen + bridgeSec) : (cursorSec + clipTimelineLen));

          const oneBarNextSec = 4 * (60 / nextTargetBpm);
          const countInStartSec = Math.max(cursorSec + clipTimelineLen, nextEntrySec - oneBarNextSec);

          // Rampa suave de BPM na ponte se os BPMs forem diferentes
          if (bridgeSec > 0 && Math.abs(nextTargetBpm - targetBpm) >= 1) {
            const bridgeStartSec = cursorSec + clipTimelineLen;
            if (Math.abs(nextTargetBpm - targetBpm) <= 15 && countInStartSec > bridgeStartSec + 0.5) {
              // Rampa linear (shape 0) durante o início da ponte até o compasso de Count-in
              tempoPoints += `    PT ${bridgeStartSec.toFixed(6)} ${targetBpm} 0\n`;
              tempoPoints += `    PT ${countInStartSec.toFixed(6)} ${nextTargetBpm} 1\n`;
            } else {
              tempoPoints += `    PT ${bridgeStartSec.toFixed(6)} ${nextTargetBpm} 1\n`;
            }
          }

          // Count-in na ponte (Click + Voz "1, 2, 3, 4")
          if (opts.bridgeCountIn && bridgeSec >= oneBarNextSec * 0.9) {
            const clickWav = buildBridgeClickCountInWav(nextTargetBpm);
            const clickFile = `CountIn_Click_${Math.round(nextTargetBpm)}bpm.wav`;
            const clickPath = await saveOrFallbackWavInMedley(clickWav.blob, clickFile, fxDirHandle, basePath, sep);
            const metroLane = slotsList.find(s => s.id === "METRONOME");
            if (metroLane) {
              metroLane.itemsRpp.push(
                `    <ITEM\n` +
                `      POSITION ${countInStartSec.toFixed(6)}\n` +
                `      LENGTH ${clickWav.durSec.toFixed(6)}\n` +
                `      LOOP 0\n` +
                `      FADEIN 1 0.01 0 1 0 0 0\n` +
                `      FADEOUT 1 0.02 0 1 0 0 0\n` +
                `      NAME "Count-in Click (${Math.round(nextTargetBpm)} BPM)"\n` +
                `      <SOURCE WAVE\n` +
                `        FILE "${clickPath}"\n` +
                `      >\n` +
                `    >\n`
              );
            }

            const voiceWav = await buildBridgeVoiceCountInWav(nextTargetBpm);
            if (voiceWav) {
              const voiceFile = `CountIn_Guia_${Math.round(nextTargetBpm)}bpm.wav`;
              const voicePath = await saveOrFallbackWavInMedley(voiceWav.blob, voiceFile, fxDirHandle, basePath, sep);
              const guiaLane = slotsList.find(s => s.id === "GUIA");
              if (guiaLane) {
                guiaLane.itemsRpp.push(
                  `    <ITEM\n` +
                  `      POSITION ${countInStartSec.toFixed(6)}\n` +
                  `      LENGTH ${voiceWav.durSec.toFixed(6)}\n` +
                  `      LOOP 0\n` +
                  `      FADEIN 1 0.01 0 1 0 0 0\n` +
                  `      FADEOUT 1 0.05 0 1 0 0 0\n` +
                  `      NAME "Count-in Guia (1, 2, 3, 4)"\n` +
                  `      <SOURCE WAVE\n` +
                  `        FILE "${voicePath}"\n` +
                  `      >\n` +
                  `    >\n`
                );
              }
            }
          }

          // Swell de Prato (Reverse Cymbal + Crash no Tempo 1 da próxima música)
          if (opts.cymbalSwell) {
            const cymWav = buildCymbalSwellCrashWav(nextTargetBpm);
            const cymFile = `Swell_Crash_${Math.round(nextTargetBpm)}bpm.wav`;
            const cymPath = await saveOrFallbackWavInMedley(cymWav.blob, cymFile, fxDirHandle, basePath, sep);
            const cymLane = slotsList.find(s => s.id === "CYMBALS") || slotsList.find(s => s.id === "OTHERS");
            const cymPos = Math.max(0, nextEntrySec - cymWav.swellSec);
            if (cymLane) {
              cymLane.itemsRpp.push(
                `    <ITEM\n` +
                `      POSITION ${cymPos.toFixed(6)}\n` +
                `      LENGTH ${cymWav.totalSec.toFixed(6)}\n` +
                `      LOOP 0\n` +
                `      FADEIN 1 0.05 0 1 0 0 0\n` +
                `      FADEOUT 1 0.30 0 1 0 0 0\n` +
                `      NAME "Swell + Crash -> ${nextB.musica.replace(/"/g, "'")}"\n` +
                `      <SOURCE WAVE\n` +
                `        FILE "${cymPath}"\n` +
                `      >\n` +
                `    >\n`
              );
            }
          }

          cursorSec = nextEntrySec;
        } else {
          cursorSec += clipTimelineLen;
        }

        const slidesInfo = filteredSlides.length > 0 ? ` • ${filteredSlides.length} slides` : "";
        logHtml += `<div class="text-amber-300">✓ <strong>${i + 1}. ${b.musica}</strong> (${effectiveTom}, ${semitones >= 0 ? "+" + semitones : semitones} st, ${targetBpm} BPM${slidesInfo}) • Corte: ${formatMedleyCutTime(startSoffs) || "00:00"} → ${formatMedleyCutTime(rawEndSec)}</div>`;
      }

      // 8. Monta Tracks finais (Audio + MIDI + Lyrics)
      const lyricsTrackXml = (opts.includeLyrics && medleyLyricsSlides.length > 0)
        ? buildReaperLyricsTrackXml(medleyLyricsSlides, cursorSec)
        : "";
      const tracksXml = buildReaperTracksXmlFromSlots(slotsList, routing, muteFlags) + lyricsTrackXml;
      const tempoEnv = tempoPoints ? `  <TEMPOENVEX\n${tempoPoints}  >\n` : "";
      const rppContent = `<REAPER_PROJECT 0.1 "7.0" 1730000000\n  TEMPO ${firstBpm} 4 4\n${tempoEnv}${markersRpp}${tracksXml}>\n`;
      const safeRppName = sanitizeFileSystemName(`Medley_DOXA_${activeMedley.nome}.rpp`, "Medley_DOXA.rpp", "rpp");

      // Salva também a Letra .TXT do Holyrics na pasta local quando estiver baixando offline
      let extraTxtMsg = "";
      if (downloadOffline && localVsRootHandle) {
        try {
          const art = await window.buildActiveMedleyUnifiedArtifacts();
          if (art && art.holyricsTxt.trim()) {
            const txtName = sanitizeFileSystemName(`Medley_${art.nome}_Holyrics.txt`, "Medley_Holyrics.txt", "txt");
            const tfh = await localVsRootHandle.getFileHandle(txtName, { create: true });
            const tw = await tfh.createWritable();
            await tw.write(new Blob([art.holyricsTxt], { type: "text/plain;charset=utf-8" }));
            await tw.close();
            extraTxtMsg = ` + ${txtName}`;
          }
        } catch (eTxt) {}
      }

      let savedDirectly = false;
      if (localVsRootHandle) {
        try {
          const fh = await localVsRootHandle.getFileHandle(safeRppName, { create: true });
          const w = await fh.createWritable();
          await w.write(rppContent);
          await w.close();
          savedDirectly = true;
          statusBox.innerHTML = `<p class="font-bold text-emerald-300 mb-1">✅ Medley salvo em "${localVsRootHandle.name}\\${safeRppName}"${extraTxtMsg} (${medleyLyricsSlides.length} slides Lyrics/MIDI)!</p>${logHtml}`;
        } catch (eS) {}
      }
      if (!savedDirectly) {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([rppContent], { type: "application/octet-stream" }));
        a.download = safeRppName;
        a.click();
        statusBox.innerHTML = `<p class="font-bold text-white mb-1">✅ Arquivo "${safeRppName}" gerado (${medleyLyricsSlides.length} slides Lyrics/MIDI)!</p>${logHtml}`;
      }
    } catch (err) {
      statusBox.innerHTML = `<div class="text-rose-400">Erro ao exportar medley: ${err.message || err}</div>`;
    }
  };

  // Inicializa o painel de opções assim que a aba Medleys existir
  const _origSwitchTabMedleyPro = window.switchTab;
  window.switchTab = function (tab) {
    if (_origSwitchTabMedleyPro) _origSwitchTabMedleyPro(tab);
    if (tab === "medleys") {
      setTimeout(() => {
        injectMedleyProOptionsPanel();
        if (activeMedley && Array.isArray(activeMedley.blocks) && activeMedley.blocks.length > 0) {
          preloadActiveMedleyAutomations(false);
        }
      }, 60);
    }
  };

  injectMedleyProOptionsPanel();
  console.log("[DOXA] Medley Pro v7.0.3 carregado com sucesso.");
})();
