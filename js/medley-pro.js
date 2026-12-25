// ============================================================================
// DOXA v7.0.8 — CONSTRUTOR DE MEDLEY PRO + EDITOR DE CIFRA POR REGIÕES (VS)
// Carregar como ./js/medley-pro.js (logo após ./js/core.js).
//
// Novidades v7.0.8:
// - Correção definitiva da exibição de Lyrics do Medley no DOXA Remote:
//   * Track "Lyrics" gerada como Track 1 (antes de "Holyrics MIDI" e fora de
//     qualquer pasta ISBUS), sem Mute (MUTESOLO 0 0 0 + MAINSEND 0 0),
//     com <NOTES> (P_NOTES) e NAME compatíveis com qualquer versão do
//     DOXA_Playlist_Sync.lua e doxa_reaper_remote.html.
//   * Cada slide respeita o fim do bloco da música (limpa automaticamente na
//     ponte de Pad e exibe "Próxima: ..." da música seguinte).
//
// Inclui também todas as melhorias anteriores (v7.0.3 – v7.0.5):
// 1. Sincronização completa (Medleys + Pastas VS renomeadas + Catálogo + JSONs)
// 2. Vínculo inteligente de Cifras, Tom e BPM para pastas "Música - Autor"
// 3. Exportação de Letra .TXT (Holyrics + Roteiro c/ Regiões) via JSON
// 4. Tracks Lyrics (<NOTES>) + Holyrics MIDI (C2/D2 + Tela Preta nas pontes)
// 5. Corte separado Voz (estrita no Fim) vs. Instrumentos (0/1/2/4 tempos antes)
// 6. Crossfade Harmônico de Pad (Tom A -> Tom B), Count-in na Ponte, Swell/Crash
// 7. Resiliência a arquivos > 38 MB no Apps Script (não aborta o .RPP)
// 8. Editor de Cifra por Regiões integrado no Construtor de VS & Mapa
// ============================================================================

(function () {
  "use strict";

  const MEDLEY_PRO_PREFS_KEY = "doxa_medley_pro_opts_v705";
  let medleyAutoDataCache = {};

  const MEDLEY_RHYTHMIC_SLOTS = new Set([
    "METRONOME", "GUIA", "KICK", "SNARE", "TOMS", "HIHAT", "CYMBALS", "OTHER_KIT", "BASS"
  ]);
  const MEDLEY_VOCAL_SLOTS = new Set(["VOCALS", "BGV"]);
  const MEDLEY_TIMING_SLOTS = new Set(["METRONOME", "GUIA"]);

  const CANONICAL_SECTION_OPTIONS = [
    { cue: "INTRO", label: "INTRO" },
    { cue: "VERSO_1", label: "VERSO 1" },
    { cue: "VERSO_2", label: "VERSO 2" },
    { cue: "VERSO_3", label: "VERSO 3" },
    { cue: "VERSO", label: "VERSO" },
    { cue: "PRE_REFRAO", label: "PRÉ-REFRÃO" },
    { cue: "REFRAO", label: "REFRÃO" },
    { cue: "REFRAO_FINAL", label: "REFRÃO FINAL" },
    { cue: "PONTE", label: "PONTE" },
    { cue: "INSTRUMENTAL", label: "INSTRUMENTAL" },
    { cue: "SUBIR", label: "SUBIR" },
    { cue: "DESCE", label: "DESCE" },
    { cue: "FINAL", label: "FINAL" }
  ];

  function getDefaultMedleyProOpts() {
    return {
      includeLyrics: true,
      includeMidi: true,
      stemAwareFades: true,
      harmonicPadXfade: true,
      bridgeCountIn: true,
      cymbalSwell: true,
      snapCutsToBeat: false,
      instDropBeats: 2
    };
  }

  function loadMedleyProOpts() {
    const def = getDefaultMedleyProOpts();
    try {
      const raw = localStorage.getItem(MEDLEY_PRO_PREFS_KEY) || localStorage.getItem("doxa_medley_pro_opts_v703");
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
    const dropEl = document.getElementById("medley-opt-inst-drop");
    const current = {
      includeLyrics: readChk("medley-opt-lyrics", saved.includeLyrics),
      includeMidi: readChk("medley-opt-midi", saved.includeMidi),
      stemAwareFades: readChk("medley-opt-stem-fades", saved.stemAwareFades),
      harmonicPadXfade: readChk("medley-opt-pad-xfade", saved.harmonicPadXfade),
      bridgeCountIn: readChk("medley-opt-countin", saved.bridgeCountIn),
      cymbalSwell: readChk("medley-opt-cymbal", saved.cymbalSwell),
      snapCutsToBeat: readChk("medley-opt-snap-beat", saved.snapCutsToBeat),
      instDropBeats: dropEl ? (Number(dropEl.value) || 0) : (Number(saved.instDropBeats) || 0)
    };
    saveMedleyProOpts(current);
    return current;
  };

  function buildDirectDriveDownloadUrl(audioRef) {
    if (!audioRef) return "";
    const s = String(audioRef).trim();
    if (/^https?:\/\//i.test(s)) return s;
    const m = s.match(/[-\w]{20,}/);
    return m ? `https://drive.google.com/uc?export=download&id=${encodeURIComponent(m[0])}` : "";
  }

  // ==========================================================================
  // 0. MAPA DE SINÔNIMOS DE SEÇÕES (CIFRA <-> REGIÕES DO JSON)
  // ==========================================================================
  function canonicalizeSectionTag(rawTag) {
    const s = String(rawTag || "")
      .replace(/[\[\]:()]/g, " ")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[_-]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!s) return "";

    if (/^(intro|introducao|abertura)$/.test(s)) return "INTRO";
    if (/^(primeira parte|1a? parte|parte 1|estrofe 1|verso 1|verse 1|v1)$/.test(s)) return "VERSO 1";
    if (/^(segunda parte|2a? parte|parte 2|estrofe 2|verso 2|verse 2|v2)$/.test(s)) return "VERSO 2";
    if (/^(terceira parte|3a? parte|parte 3|estrofe 3|verso 3|verse 3|v3)$/.test(s)) return "VERSO 3";
    if (/^(quarta parte|4a? parte|parte 4|estrofe 4|verso 4|verse 4|v4)$/.test(s)) return "VERSO 4";
    if (/^(verso|verse|estrofe)$/.test(s)) return "VERSO";
    if (/^(pre refrao|pre coro|pre chorus|pre estribilho)$/.test(s)) return "PRÉ-REFRÃO";
    if (/^(refrao final|coro final|chorus final)$/.test(s)) return "REFRÃO FINAL";
    if (/^(refrao|estribilho|coro|chorus)(\s*\d+)?$/.test(s)) return "REFRÃO";
    if (/^(ponte|bridge)(\s*\d+)?$/.test(s)) return "PONTE";
    if (/^(instrumental|solo|interludio|interlude|turnaround)$/.test(s)) return "INSTRUMENTAL";
    if (/^(subir|cresce|crescendo|climax)$/.test(s)) return "SUBIR";
    if (/^(desce|suave|espontaneo|ministracao)$/.test(s)) return "DESCE";
    if (/^(final|fim|outro|finalizacao|ending|encerramento)$/.test(s)) return "FINAL";
    return String(rawTag || "").replace(/[\[\]:]/g, "").trim().toUpperCase();
  }

  function canonicalLabelToCueType(label) {
    const c = canonicalizeSectionTag(label);
    const map = {
      "INTRO": "INTRO",
      "VERSO 1": "VERSO_1",
      "VERSO 2": "VERSO_2",
      "VERSO 3": "VERSO_3",
      "VERSO": "VERSO",
      "PRÉ-REFRÃO": "PRE_REFRAO",
      "REFRÃO": "REFRAO",
      "REFRÃO FINAL": "REFRAO_FINAL",
      "PONTE": "PONTE",
      "INSTRUMENTAL": "INSTRUMENTAL",
      "SUBIR": "SUBIR",
      "DESCE": "DESCE",
      "FINAL": "FINAL"
    };
    return map[c] || c.replace(/\s+/g, "_");
  }

  const SECTION_HEADER_LINE_RE = /^\s*\[?\s*(intro|introdu[cç][aã]o|abertura|primeira\s+parte|segunda\s+parte|terceira\s+parte|quarta\s+parte|[1-4][ªa]?\s*parte|parte\s*[1-4]|estrofe\s*\d*|verso\s*\d*|verse\s*\d*|pr[eé][\s-]*refr[aã]o|pr[eé][\s-]*coro|pre[\s-]*chorus|refr[aã]o(?:\s+final|\s*\d*)?|estribilho|coro(?:\s+final)?|chorus|ponte(?:\s*\d*|\s*\(.*?\))?|bridge|instrumental|solo|interl[uú]dio|subir|desce|final|fim|outro|finaliza[cç][aã]o|ending)\s*:?\s*\]?\s*$/i;

  function standardizeChordTextTags(rawText) {
    const lines = String(rawText || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
    return lines.map(line => {
      const m = line.match(SECTION_HEADER_LINE_RE);
      if (m) {
        const canon = canonicalizeSectionTag(m[1]);
        return canon ? `[${canon}]` : line;
      }
      return line;
    }).join("\n");
  }

  function parseChordTextIntoSections(rawText) {
    const normalized = standardizeChordTextTags(rawText);
    const lines = normalized.split("\n");
    const blocks = [];
    let curLabel = "INTRO";
    let curLines = [];
    let hasSeenHeader = false;

    lines.forEach(line => {
      const m = line.trim().match(/^\[([^\]]+)\]$/);
      if (m && SECTION_HEADER_LINE_RE.test(m[1])) {
        if (hasSeenHeader || curLines.some(l => l.trim())) {
          blocks.push({
            label: canonicalizeSectionTag(curLabel) || "VERSO 1",
            cueType: canonicalLabelToCueType(curLabel),
            timeSec: 0,
            text: curLines.join("\n").replace(/^\n+|\n+$/g, "")
          });
        }
        curLabel = canonicalizeSectionTag(m[1]) || m[1].trim().toUpperCase();
        curLines = [];
        hasSeenHeader = true;
      } else {
        curLines.push(line);
      }
    });

    if (hasSeenHeader || curLines.some(l => l.trim())) {
      blocks.push({
        label: canonicalizeSectionTag(curLabel) || "VERSO 1",
        cueType: canonicalLabelToCueType(curLabel),
        timeSec: 0,
        text: curLines.join("\n").replace(/^\n+|\n+$/g, "")
      });
    }
    return blocks;
  }

  function sliceChordTextSmart(rawChord, startCue, endCue, autoData, startSec, endSec) {
    const sSec = Math.max(0, Number(startSec) || 0);
    const eSec = Number(endSec) || 0;

    if (autoData && Array.isArray(autoData.chordSections) && autoData.chordSections.length > 0) {
      const secs = autoData.chordSections;
      let chosen = [];
      const hasTimes = secs.some(cs => Number(cs.timeSec) > 0);
      if (hasTimes && (sSec > 0 || eSec > sSec)) {
        chosen = secs.filter(cs => {
          const t = Number(cs.timeSec) || 0;
          if (sSec > 0 && t < sSec - 1.5) return false;
          if (eSec > sSec && t >= eSec - 0.5) return false;
          return true;
        });
      }
      if (!chosen.length && (startCue || endCue)) {
        const canonStart = canonicalizeSectionTag(startCue);
        const canonEnd = canonicalizeSectionTag(endCue);
        let i0 = canonStart ? secs.findIndex(cs => canonicalizeSectionTag(cs.label || cs.cueType) === canonStart) : 0;
        if (i0 < 0) i0 = 0;
        let i1 = canonEnd ? secs.findIndex((cs, idx) => idx >= i0 && canonicalizeSectionTag(cs.label || cs.cueType) === canonEnd) : secs.length;
        if (i1 < 0) i1 = secs.length;
        chosen = secs.slice(i0, Math.max(i0 + 1, i1));
      }
      if (!chosen.length && sSec === 0 && eSec === 0) {
        chosen = secs;
      }
      if (chosen.length > 0) {
        return chosen.map(cs => `[${canonicalizeSectionTag(cs.label || cs.cueType)}]\n${String(cs.text || "").trim()}`).join("\n\n");
      }
    }

    if (!rawChord || !String(rawChord).trim()) return "";
    const stdText = standardizeChordTextTags(rawChord);
    if (!startCue && !endCue) return stdText;

    const blocks = parseChordTextIntoSections(stdText);
    if (blocks.length === 0) return stdText;

    const canonStart = canonicalizeSectionTag(startCue);
    const canonEnd = canonicalizeSectionTag(endCue);

    let startIdx = 0;
    if (canonStart) {
      const found = blocks.findIndex(bl => bl.label === canonStart || (canonStart.startsWith("VERSO") && bl.label === "VERSO"));
      if (found >= 0) startIdx = found;
    }

    let endIdx = blocks.length;
    if (canonEnd) {
      const foundEnd = blocks.findIndex((bl, idx) => idx > startIdx && (bl.label === canonEnd || (canonEnd.startsWith("VERSO") && bl.label === "VERSO")));
      if (foundEnd > startIdx) endIdx = foundEnd;
    }

    const sliced = blocks.slice(startIdx, endIdx);
    if (sliced.length === 0) return stdText;
    return sliced.map(bl => `[${bl.label}]\n${bl.text}`).join("\n\n");
  }

  // ==========================================================================
  // 1. CORREÇÃO DO VÍNCULO DE CIFRAS, TOM E BPM ("Música - Autor")
  // ==========================================================================
  const _origFindFullSongByNameV706 = window.findFullSongByName;
  window.findFullSongByName = function (name, autorHint = "") {
    if (!name || !Array.isArray(songs) || songs.length === 0) return null;

    const direct = _origFindFullSongByNameV706 ? _origFindFullSongByNameV706(name) : null;
    if (direct) return direct;

    const rawNoHymn = removeHymnPrefix(String(name));
    const segments = rawNoHymn
      .split(/\s*[-–—|]\s*/)
      .map(seg => seg.trim())
      .filter(Boolean);
    const normAutorHint = normalizeSongKey(autorHint || "");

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

    const cleanPrimary = cleanTitleForMatch(segments[0] || rawNoHymn);
    if (cleanPrimary.length >= 4) {
      const cleanMatches = songs.filter(s => cleanTitleForMatch(removeHymnPrefix(s.musica || "")) === cleanPrimary);
      if (cleanMatches.length > 0) return cleanMatches[0];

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

    if (folderList.length > 0) {
      const currentMatch = folderList.find(f => (f.folderRef || f.nome) === block.folderRef);
      if (!currentMatch) {
        const reMatched = findBestFolderMatch(block.musica, block.autor || "", folderList);
        if (reMatched) block.folderRef = reMatched;
      }
    }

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
  // 3. SINCRONIZAÇÃO COMPLETA E PAINEL DO CONSTRUTOR DE MEDLEY
  // ==========================================================================
  window.syncAllMedleySources = async function (forceRefresh = true) {
    ensureMedleysDomAndNav();
    injectMedleyProOptionsPanel();
        injectSaveMedleyToBankButton();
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

  function injectMedleyProOptionsPanel() {
    const view = document.getElementById("view-medleys");
    if (!view) return;

    const syncBtn = view.querySelector("button[onclick*='loadMedleysFromDrive']");
    if (syncBtn && !syncBtn.dataset.proSyncWired) {
      syncBtn.setAttribute("onclick", "syncAllMedleySources(true)");
      syncBtn.title = "Atualiza Medleys, Pastas VS renomeadas, Catálogo de Cifras e arquivos doxa_automacao.json";
      syncBtn.dataset.proSyncWired = "1";
    }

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
          <span class="text-[10px] text-slate-400">v7.0.8 • Lyrics Remote Fix + Voz estrita</span>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-slate-200">
          <label class="flex items-center gap-2 cursor-pointer bg-slate-900/70 px-2.5 py-1.5 rounded-lg border border-slate-800 hover:border-amber-500/40">
            <input type="checkbox" id="medley-opt-lyrics" ${opts.includeLyrics ? "checked" : ""} onchange="getMedleyProExportOptions()" class="w-4 h-4 rounded accent-amber-500" />
            <span><strong class="text-white">Track Lyrics</strong> (Track 1 • DOXA Remote / Telão)</span>
          </label>
          <label class="flex items-center gap-2 cursor-pointer bg-slate-900/70 px-2.5 py-1.5 rounded-lg border border-slate-800 hover:border-amber-500/40">
            <input type="checkbox" id="medley-opt-midi" ${opts.includeMidi ? "checked" : ""} onchange="getMedleyProExportOptions()" class="w-4 h-4 rounded accent-amber-500" />
            <span><strong class="text-white">Track Holyrics MIDI</strong> (C2/D2 + Tela Preta nas pontes)</span>
          </label>
          <label class="flex items-center gap-2 cursor-pointer bg-slate-900/70 px-2.5 py-1.5 rounded-lg border border-slate-800 hover:border-amber-500/40">
            <input type="checkbox" id="medley-opt-stem-fades" ${opts.stemAwareFades ? "checked" : ""} onchange="getMedleyProExportOptions()" class="w-4 h-4 rounded accent-amber-500" />
            <span><strong class="text-white">Corte Voz vs. Banda</strong> (Voz para exata no Fim; Banda limpa antes)</span>
          </label>
          <label class="flex items-center justify-between gap-2 bg-slate-900/70 px-2.5 py-1.5 rounded-lg border border-amber-500/30">
            <span class="text-amber-200 font-bold">Parar Instrumentos antes da Voz:</span>
            <select id="medley-opt-inst-drop" onchange="getMedleyProExportOptions()" class="px-2 py-0.5 rounded bg-black border border-slate-700 text-amber-300 font-bold text-[11px]">
              <option value="0" ${Number(opts.instDropBeats) === 0 ? "selected" : ""}>0 tempos (junto)</option>
              <option value="1" ${Number(opts.instDropBeats) === 1 ? "selected" : ""}>1 tempo antes</option>
              <option value="2" ${Number(opts.instDropBeats) === 2 ? "selected" : ""}>2 tempos antes</option>
              <option value="4" ${Number(opts.instDropBeats) === 4 ? "selected" : ""}>1 compasso antes</option>
            </select>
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
          <label class="flex items-center gap-2 cursor-pointer bg-slate-900/70 px-2.5 py-1.5 rounded-lg border border-slate-800 hover:border-amber-500/40">
            <input type="checkbox" id="medley-opt-snap-beat" ${opts.snapCutsToBeat ? "checked" : ""} onchange="getMedleyProExportOptions()" class="w-4 h-4 rounded accent-amber-500" />
            <span><strong class="text-white">Alinhar Cortes ao BPM</strong> (Cabeça do tempo no REAPER)</span>
          </label>
        </div>
      `;
      statusEl.insertAdjacentElement("beforebegin", panel);
    }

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

  const _origOpenSavedMedleyV706 = window.openSavedMedleyInEditor;
  window.openSavedMedleyInEditor = function (medleyId) {
    if (_origOpenSavedMedleyV706) _origOpenSavedMedleyV706(medleyId);
    injectMedleyProOptionsPanel();
        injectSaveMedleyToBankButton();
    preloadActiveMedleyAutomations(false);
  };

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

  window.nudgeMedleyBlockSec = function (idx, field, deltaSec) {
    if (!activeMedley || !activeMedley.blocks[idx]) return;
    const cur = Number(activeMedley.blocks[idx][field]) || 0;
    activeMedley.blocks[idx][field] = Math.max(0, Math.round((cur + deltaSec) * 10) / 10);
    renderMedleyBlocksList();
  };

  function formatMedleyCutTime(sec) {
    if (!sec || sec <= 0 || isNaN(sec)) return "";
    const m = Math.floor(sec / 60);
    const rem = sec % 60;
    const hasFrac = Math.abs(rem - Math.round(rem)) >= 0.05;
    const sStr = hasFrac ? rem.toFixed(1).padStart(4, "0") : String(Math.floor(rem)).padStart(2, "0");
    return `${String(m).padStart(2, "0")}:${sStr}`;
  }

  const _origRenderMedleyBlocksV706 = window.renderMedleyBlocksList;
  window.renderMedleyBlocksList = function () {
    injectMedleyProOptionsPanel();
        injectSaveMedleyToBankButton();
    if (_origRenderMedleyBlocksV706) _origRenderMedleyBlocksV706();

    const container = document.getElementById("medley-blocks-container");
    if (!container || !activeMedley || !Array.isArray(activeMedley.blocks) || activeMedley.blocks.length === 0) return;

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
          const autoCached = medleyAutoDataCache["ref::" + b.folderRef] || medleyAutoDataCache["song::" + normalizeSongKey(b.musica)];
          const hasJson = !!((medleySectionsCache[normalizeSongKey(b.musica)] || []).length || autoCached);
          const hasChordSecs = !!(autoCached && Array.isArray(autoCached.chordSections) && autoCached.chordSections.length);
          const hasCat = !!window.findFullSongByName(b.musica, b.autor || "");
          nudge.innerHTML = `
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="px-1.5 py-0.5 rounded ${hasCat ? "bg-emerald-500/20 text-emerald-300" : "bg-amber-500/15 text-amber-300"} font-bold">${hasCat ? "✓ Cifra/Catálogo" : "⚠ Sem vínculo Catálogo"}</span>
              <span class="px-1.5 py-0.5 rounded ${hasJson ? "bg-cyan-500/20 text-cyan-300" : "bg-slate-800 text-slate-400"} font-bold">${hasJson ? "✓ JSON Regiões/Letra" : "Sem JSON"}</span>
              ${hasChordSecs ? `<span class="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold">✓ Cifra por Regiões</span>` : ""}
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
  // 4. EXPORTAÇÃO DE LETRA & CIFRA COM BASE NAS REGIÕES + doxa_automacao.json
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

      let rawChord = "";
      if (typeof extractAndCacheSongChordText === "function") {
        try { rawChord = await extractAndCacheSongChordText(info); } catch (e) {}
      }
      const slicedChord = sliceChordTextSmart(rawChord, startCue, endCue, autoData, startSec, endSec);
      const transposedChord = slicedChord
        ? transposeRawChordTextLines(slicedChord, b.semitones || 0)
        : "(Cifra .TXT não encontrada no banco para esta música)";

      const chordHeader =
        `============================================================\n` +
        `${i + 1}. ${String(info.musica || b.musica).toUpperCase()} | Tom: ${effKey} (${b.semitones >= 0 ? "+" + b.semitones : b.semitones} st) | ${b.origBpm || 120} BPM\n` +
        `============================================================\n`;
      const chordFooter = !isLast ? `\n\n>>> [${getMedleyTransitionLabel(b.transitionType || "PAD_4")}] <<<\n` : "";
      chordSections.push(chordHeader + transposedChord + chordFooter);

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
          const cuePrefix = sl.cueType ? `[${canonicalizeSectionTag(sl.cueType)}] (${formatMedleyCutTime(sl.timeSec) || "00:00"})\n` : "";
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
  // 5. GERADOR DE TRACK LYRICS COMPATÍVEL 100% COM DOXA REMOTE + SINTETIZADORES
  // ==========================================================================
  // Gera a track "Lyrics" como Track 1 (fora de pastas, antes de "Holyrics MIDI",
  // sem Mute e com MAINSEND 0 0) usando <NOTES> (P_NOTES) + NAME + corte exato no fim
  // de cada música para não ficar preso durante a ponte de Pad.
  function buildMedleyLyricsTrackXmlPro(slidesArr, totalLenSec) {
    const valid = (slidesArr || [])
      .filter(s => s && String(s.text || "").trim())
      .sort((a, b) => (Number(a.timeSec) || 0) - (Number(b.timeSec) || 0));
    if (!valid.length) return "";

    const col = typeof rgbToReaperNative === "function" ? rgbToReaperNative(232, 200, 114) : 16576;
    let itemsXml = "";

    for (let i = 0; i < valid.length; i++) {
      const cur = valid[i];
      const next = valid[i + 1];
      const pos = Math.max(0, Number(cur.timeSec) || 0);
      const nextPos = next ? Math.max(pos + 0.5, Number(next.timeSec) || (pos + 4)) : Math.max(pos + 4, Number(totalLenSec) || (pos + 6));
      const blockCap = (cur.maxEndSec && Number(cur.maxEndSec) > pos + 0.3) ? Number(cur.maxEndSec) : nextPos;
      const endPos = Math.min(nextPos, blockCap);
      const len = Math.max(0.5, endPos - pos);

      const cleanLines = String(cur.text || "")
        .replace(/\r\n/g, "\n")
        .replace(/\r/g, "\n")
        .split("\n")
        .map(l => l.replace(/\t/g, " ").trim())
        .filter(Boolean);
      if (!cleanLines.length) continue;

      const itemName = cleanLines[0].replace(/"/g, "'").slice(0, 80);
      const notesLines = cleanLines.map(l => `        |${l}`).join("\n");
      const iid = i + 1;
      const hexIdx = String(iid).padStart(4, "0");

      itemsXml +=
        `    <ITEM\n` +
        `      POSITION ${pos.toFixed(6)}\n` +
        `      LENGTH ${len.toFixed(6)}\n` +
        `      LOOP 0\n` +
        `      ALLTAKES 0\n` +
        `      FADEIN 1 0 0 1 0 0 0\n` +
        `      FADEOUT 1 0 0 1 0 0 0\n` +
        `      MUTE 0 0\n` +
        `      SEL 0\n` +
        `      IGUID {D0CA1100-0000-4000-8000-00000000${hexIdx}}\n` +
        `      IID ${iid}\n` +
        `      NAME "${itemName}"\n` +
        `      <NOTES\n${notesLines}\n      >\n` +
        `      IMGRESOURCEFLAGS 0\n` +
        `    >\n`;
    }

    if (!itemsXml) return "";
    return (
      `  <TRACK {D0CA1100-1111-4000-8000-000000000001}\n` +
      `    NAME "Lyrics"\n` +
      `    PEAKCOL ${col}\n` +
      `    BEAT -1\n` +
      `    AUTOMODE 0\n` +
      `    VOLPAN 1 0 -1 -1 1\n` +
      `    MUTESOLO 0 0 0\n` +
      `    IPHASE 0\n` +
      `    ISBUS 0 0\n` +
      `    SHOWINMIX 1 0.6667 0.5 1 0.5 0 0 0\n` +
      `    FREEMODE 0\n` +
      `    REC 0 0 1 0 0 0 0\n` +
      `    VU 2\n` +
      `    TRACKHEIGHT 48 0 0 0 0 0\n` +
      `    INQ 0 0 0 0.5 100 0 0 100\n` +
      `    NCHAN 2\n` +
      `    FX 0\n` +
      `    TRACKID {D0CA1100-1111-4000-8000-000000000001}\n` +
      `    PERF 0\n` +
      `    MIDIOUT -1\n` +
      `    MAINSEND 0 0\n` +
      itemsXml +
      `  >\n`
    );
  }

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

  function buildCymbalSwellCrashWav(bpm) {
    const sr = 22050;
    const beatSec = 60 / Math.max(40, Math.min(240, Number(bpm) || 120));
    const swellSec = beatSec * 4;
    const tailSec = 2.6;
    const totalSec = swellSec + tailSec;
    const total = Math.ceil(totalSec * sr);
    const pcmL = new Float32Array(total);
    const pcmR = new Float32Array(total);

    let prevL = 0, hpL = 0, prevR = 0, hpR = 0;
    const alpha = 0.72;

    for (let i = 0; i < total; i++) {
      const t = i / sr;
      const nL = (Math.random() * 2 - 1);
      const nR = (Math.random() * 2 - 1);
      hpL = alpha * (hpL + nL - prevL); prevL = nL;
      hpR = alpha * (hpR + nR - prevR); prevR = nR;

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
  // 6. EXPORTADOR .RPP DE MEDLEY PRO (v7.0.8 — LYRICS TRACK 1 + VOZ ESTRITA)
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
      const skippedLargeFiles = [];
      const medleyLyricsSlides = [];
      const blocks = activeMedley.blocks;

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
              await runWithPool(faixas, 4, async (fx, fIdx) => {
                const realName = sanitizeFileSystemName(fx.nomeArquivo || fx.nomeFaixa, `Faixa_${fIdx + 1}`, fx.extensao || "m4a");
                let wrote = false, blob = null;
                if (songDirHandle) {
                  try {
                    const ef = await (await songDirHandle.getFileHandle(realName)).getFile();
                    if (ef && ef.size > 0) { wrote = true; blob = ef; }
                  } catch (eN) {}
                }
                if (!wrote) {
                  try {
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
                  } catch (eFile) {
                    skippedLargeFiles.push({
                      musica: b.musica,
                      pasta: safeFolder,
                      arquivo: realName,
                      motivo: eFile && eFile.message ? eFile.message : String(eFile),
                      directUrl: buildDirectDriveDownloadUrl(fx.audioRef)
                    });
                  }
                }
                if (blob) {
                  const d = await measureBlobAudioDuration(blob);
                  if (d > measured) measured = d;
                }
                arr[fIdx] = {
                  displayName: realName,
                  filePath: `${safeFolder}\\${realName}`,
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

        let startSoffs = Math.max(0, Number(b.startSec) || 0);
        let rawEndSec = (Number(b.endSec) && Number(b.endSec) > startSoffs) ? Number(b.endSec) : fullDurSec;
        if (opts.snapCutsToBeat) {
          if (startSoffs > 0) startSoffs = snapSecToBar(startSoffs, origBpm);
          if (Number(b.endSec) > startSoffs) rawEndSec = Math.max(startSoffs + 4, snapSecToBar(rawEndSec, origBpm));
        }
        const clipOrigLen = Math.max(4, rawEndSec - startSoffs);
        const clipTimelineLen = clipOrigLen / playRate;
        const blockEndTimelineSec = cursorSec + clipTimelineLen;

        const transType = b.transitionType || "PAD_4";
        const prevTrans = i > 0 ? (blocks[i - 1].transitionType || "PAD_4") : "DRY_CUT";
        const bridgeBars = (!isLast && transType === "PAD_8") ? 8 : ((!isLast && transType === "PAD_4") ? 4 : 0);
        const bridgeBpmForCalc = (opts.bridgeCountIn && bridgeBars > 0) ? nextTargetBpm : targetBpm;
        const bridgeSec = bridgeBars > 0 ? (bridgeBars * 4 * (60 / bridgeBpmForCalc)) : 0;

        const rgnCol = rgbToReaperNative(201, 164, 73);
        const rgnId = i * 2 + 1;
        markersRpp += `  MARKER ${rgnId} ${cursorSec.toFixed(6)} "${i + 1}. ${b.musica.replace(/"/g, "'")} (${effectiveTom})" 1 ${rgnCol} 1 R\n`;
        markersRpp += `  MARKER ${rgnId} ${blockEndTimelineSec.toFixed(6)} "" 1\n`;

        if (!isLast && bridgeSec > 0) {
          const bridgeCol = rgbToReaperNative(16, 185, 129);
          markersRpp += `  MARKER ${rgnId + 1} ${blockEndTimelineSec.toFixed(6)} "Ponte Pad (${resolvePadRootKeyFromSongTom(effectiveTom)} -> ${resolvePadRootKeyFromSongTom(nextEffectiveTom)})" 1 ${bridgeCol} 1 R\n`;
          markersRpp += `  MARKER ${rgnId + 1} ${(blockEndTimelineSec + bridgeSec).toFixed(6)} "" 1\n`;
        }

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
            medleyLyricsSlides.push({
              text: String(sl.text || "").trim(),
              timeSec: absMedleySec,
              maxEndSec: blockEndTimelineSec
            });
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

        if (opts.includeMidi && !isLast && bridgeSec > 0) {
          const midiLane = slotsList.find(s => s.id === "HOLYRICS_MIDI");
          if (midiLane) {
            const d2Src = buildReaperInlineMidiBlockFromEvents([{ relSec: 0, note: 38 }], Math.min(2.0, bridgeSec), bridgeBpmForCalc);
            midiLane.itemsRpp.push(
              `    <ITEM\n` +
              `      POSITION ${blockEndTimelineSec.toFixed(6)}\n` +
              `      LENGTH ${Math.min(2.0, bridgeSec).toFixed(6)}\n` +
              `      LOOP 0\n` +
              `      NAME "Tela Preta (D2 - Ponte)"\n` +
              d2Src +
              `    >\n`
            );
          }
        }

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

          if (xfadeHalf > 0 && nextB) {
            const padInfoB = await resolvePadFileForMedleyNote(padNoteB, padPack, fxDirHandle || targetPadDir, fxFolderName, basePath, sep);
            const padBStart = blockEndTimelineSec + (bridgeSec * 0.25);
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

        // CORTE SEPARADO VOZ vs. INSTRUMENTOS
        const instDropBeats = Math.max(0, Number(opts.instDropBeats) || 0);
        const instDropSec = (!isLast && opts.stemAwareFades && instDropBeats > 0)
          ? Math.min(clipTimelineLen * 0.35, instDropBeats * (60 / targetBpm))
          : 0;

        const usedMap = {};
        songFiles.forEach(sf => {
          const lane = makeLane(sf.slotId, usedMap);
          const isMelodic = MEDLEY_MELODIC_SLOTS.has(sf.slotId) && !sf.isContinuousPadLoop;
          const isRhythmic = MEDLEY_RHYTHMIC_SLOTS.has(sf.slotId);
          const isVocal = MEDLEY_VOCAL_SLOTS.has(sf.slotId);
          const isTiming = MEDLEY_TIMING_SLOTS.has(sf.slotId);
          const pitchSt = isMelodic ? semitones : 0;

          let fIn = "0.02";
          let fOut = "0.08";
          let itemLen = clipTimelineLen;

          if (opts.stemAwareFades) {
            if (isVocal) {
              fIn = "0.02";
              fOut = "0.18";
              itemLen = clipTimelineLen;
            } else if (isTiming) {
              fIn = "0.01";
              fOut = "0.05";
              itemLen = clipTimelineLen;
            } else if (isRhythmic) {
              fIn = (prevTrans === "CROSSFADE_4" && sf.slotId === "BASS") ? "0.40" : "0.01";
              fOut = (!isLast && transType === "CROSSFADE_4" && sf.slotId === "BASS") ? "0.60" : "0.08";
              itemLen = Math.max(2.0, clipTimelineLen - instDropSec);
            } else {
              fIn = prevTrans === "CROSSFADE_4" ? "3.00" : (prevTrans.startsWith("PAD_") ? "0.35" : "0.02");
              if (!isLast && transType === "CROSSFADE_4") {
                fOut = "3.00";
                itemLen = Math.max(2.0, clipTimelineLen - (instDropSec * 0.5));
              } else if (!isLast && transType.startsWith("PAD_")) {
                const maxHarmLen = Math.max(2.0, clipTimelineLen - (instDropSec * 0.4));
                fOut = Math.min(1.80, Math.max(0.60, instDropSec + 0.5)).toFixed(2);
                itemLen = maxHarmLen;
              } else {
                fOut = "0.20";
                itemLen = Math.max(2.0, clipTimelineLen - instDropSec);
              }
            }
          } else {
            fIn = prevTrans === "CROSSFADE_4" ? "3.50" : (prevTrans.startsWith("PAD_") ? "1.00" : "0.02");
            fOut = isVocal ? "0.18" : ((!isLast && transType === "CROSSFADE_4") ? "3.50" : ((!isLast && transType.startsWith("PAD_")) ? "1.80" : "0.08"));
            itemLen = clipTimelineLen;
          }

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

        if (!isLast) {
          const nextEntrySec = transType === "CROSSFADE_4"
            ? (cursorSec + Math.max(2, clipTimelineLen - 4.0))
            : (transType.startsWith("PAD_") ? (blockEndTimelineSec + bridgeSec) : blockEndTimelineSec);

          const oneBarNextSec = 4 * (60 / nextTargetBpm);
          const countInStartSec = Math.max(blockEndTimelineSec, nextEntrySec - oneBarNextSec);

          if (bridgeSec > 0 && Math.abs(nextTargetBpm - targetBpm) >= 1) {
            const bridgeStartSec = blockEndTimelineSec;
            if (Math.abs(nextTargetBpm - targetBpm) <= 15 && countInStartSec > bridgeStartSec + 0.5) {
              tempoPoints += `    PT ${bridgeStartSec.toFixed(6)} ${targetBpm} 0\n`;
              tempoPoints += `    PT ${countInStartSec.toFixed(6)} ${nextTargetBpm} 1\n`;
            } else {
              tempoPoints += `    PT ${bridgeStartSec.toFixed(6)} ${nextTargetBpm} 1\n`;
            }
          }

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

      // TRACK "Lyrics" SEMPRE COMO TRACK 1 (antes de "Holyrics MIDI" e fora de pastas!)
      const lyricsTrackXml = (opts.includeLyrics && medleyLyricsSlides.length > 0)
        ? buildMedleyLyricsTrackXmlPro(medleyLyricsSlides, cursorSec)
        : "";
      const tracksXml = lyricsTrackXml + buildReaperTracksXmlFromSlots(slotsList, routing, muteFlags);
      const tempoEnv = tempoPoints ? `  <TEMPOENVEX\n${tempoPoints}  >\n` : "";
      const rppContent = `<REAPER_PROJECT 0.1 "7.0" 1730000000\n  TEMPO ${firstBpm} 4 4\n${tempoEnv}${markersRpp}${tracksXml}>\n`;
      const safeRppName = sanitizeFileSystemName(`Medley_DOXA_${activeMedley.nome}.rpp`, "Medley_DOXA.rpp", "rpp");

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

      let warningsHtml = "";
      if (skippedLargeFiles.length > 0) {
        warningsHtml = `
          <div class="mt-2 p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/40 text-amber-200 text-[11px] space-y-1">
            <div class="font-bold">⚠️ ${skippedLargeFiles.length} arquivo(s) acima de 38 MB não foram baixados pelo Apps Script (o .RPP foi gerado normalmente):</div>
            ${skippedLargeFiles.map(sf => `
              <div class="flex flex-wrap items-center justify-between gap-2 border-t border-amber-500/20 pt-1">
                <span>• <strong>${sf.musica}</strong> → <code>${sf.pasta}\\${sf.arquivo}</code> <span class="text-amber-300/80">(${sf.motivo})</span></span>
                ${sf.directUrl ? `<a href="${sf.directUrl}" target="_blank" rel="noopener" class="px-2 py-0.5 rounded bg-amber-500 text-slate-950 font-bold hover:bg-amber-400">Baixar direto do Drive</a>` : ""}
              </div>
            `).join("")}
            <div class="text-[10px] text-slate-300 pt-1">Salve o(s) arquivo(s) acima dentro da subpasta indicada (ou converta o .WAV para .M4A/.MP3 no Drive) e abra o .RPP no REAPER.</div>
          </div>`;
      }

      let savedDirectly = false;
      if (localVsRootHandle) {
        try {
          const fh = await localVsRootHandle.getFileHandle(safeRppName, { create: true });
          const w = await fh.createWritable();
          await w.write(rppContent);
          await w.close();
          savedDirectly = true;
          statusBox.innerHTML = `<p class="font-bold text-emerald-300 mb-1">✅ Medley salvo em "${localVsRootHandle.name}\\${safeRppName}"${extraTxtMsg} (${medleyLyricsSlides.length} slides Lyrics/MIDI)!</p>${logHtml}${warningsHtml}`;
        } catch (eS) {}
      }
      if (!savedDirectly) {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([rppContent], { type: "application/octet-stream" }));
        a.download = safeRppName;
        a.click();
        statusBox.innerHTML = `<p class="font-bold text-white mb-1">✅ Arquivo "${safeRppName}" gerado (${medleyLyricsSlides.length} slides Lyrics/MIDI)!</p>${logHtml}${warningsHtml}`;
      }
    } catch (err) {
      statusBox.innerHTML = `<div class="text-rose-400">Erro ao exportar medley: ${err.message || err}</div>`;
    }
  };

  // ==========================================================================
  // 7. EDITOR DE CIFRA POR REGIÕES NO CONSTRUTOR DE VS & MAPA (#view-midi)
  // ==========================================================================
  let vsChordRegionBlocks = [];
  let vsChordLoadedSongName = "";

  function getCurrentVsBuilderSongMeta() {
    const rawName = (document.getElementById("midi-song-search")?.value || "").trim();
    const bpm = Number(document.getElementById("midi-bpm-input")?.value) || 120;
    const cat = rawName ? window.findFullSongByName(rawName) : null;
    const musica = cat ? cat.musica : rawName;
    const folderList = (typeof getAvailableReaperFolderList === "function") ? getAvailableReaperFolderList() : vsFolders;
    const folderRef = musica ? findBestFolderMatch(musica, cat ? cat.autor : "", folderList) : "";
    return {
      rawName,
      musica,
      bpm,
      cat,
      isNewSong: !!(rawName && !cat),
      folderRef
    };
  }

  function getCurrentMidiStudioSlidesSnapshot() {
    if (typeof midiSlides !== "undefined" && Array.isArray(midiSlides) && midiSlides.length > 0) {
      return midiSlides.map(s => ({
        text: String(s.text || "").trim(),
        timeSec: Number(s.timeSec) || 0,
        cueType: String(s.cueType || "").trim(),
        skipped: !!s.skipped
      }));
    }
    return [];
  }

  function buildHolyricsCleanTxtFromSlides(slides) {
    const out = [];
    (slides || []).forEach(sl => {
      if (!sl || sl.skipped) return;
      const txt = String(sl.text || "").trim();
      if (!txt) return;
      const isInstr = typeof isInstrumentalOrBlackoutSlide === "function"
        ? isInstrumentalOrBlackoutSlide(sl)
        : /^\[\s*(instrumental|solo|interl[uú]dio|tela\s*preta|blackout)\s*\]$/i.test(txt);
      if (!isInstr) out.push(txt);
    });
    return out.join("\r\n\r\n");
  }

  function injectVsBuilderChordRegionsEditor() {
    const viewMidi = document.getElementById("view-midi");
    if (!viewMidi || document.getElementById("vs-chord-regions-card")) return;

    const card = document.createElement("div");
    card.id = "vs-chord-regions-card";
    card.className = "bg-slate-900 border border-amber-500/40 rounded-2xl p-4 space-y-3 shadow-xl";
    card.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div class="flex items-center gap-2.5">
          <div class="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-300">
            <i class="fa-solid fa-guitar"></i>
          </div>
          <div>
            <h3 class="text-sm font-extrabold text-white">4. Editor de Cifra por Regiões (Padronizado c/ Mapa &amp; Drive)</h3>
            <p class="text-[11px] text-slate-400">Deixe as seções da cifra iguais às regiões da letra (<code class="text-amber-300">[VERSO 1]</code>, <code class="text-amber-300">[REFRÃO]</code>, <code class="text-amber-300">[PONTE]</code>) e salve direto na pasta Cifras + VS no Drive</p>
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-1.5">
          <button type="button" onclick="window.doxaVsChordLoadCurrentSong()" class="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 text-xs font-bold">
            <i class="fa-solid fa-rotate mr-1"></i>Carregar Cifra da Música
          </button>
          <button type="button" onclick="window.doxaVsChordAutoStandardize()" class="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold">
            ✨ Auto-Padronizar &amp; Vincular Regiões
          </button>
        </div>
      </div>

      <div id="vs-chord-new-song-banner" class="hidden bg-amber-500/10 border border-amber-500/40 rounded-xl p-3 space-y-2">
        <div class="text-xs font-bold text-amber-200 flex items-center gap-1.5">
          <i class="fa-solid fa-circle-plus"></i>
          <span>Música nova detectada! Preencha Autor e Tom para cadastrá-la também na planilha <strong>Banco de Músicas</strong>:</span>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <input type="text" id="vs-chord-new-autor" placeholder="Autor / Cantor" class="px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white" />
          <input type="text" id="vs-chord-new-tom" placeholder="Tom (ex: G, D, Am)" class="px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white" />
          <input type="text" id="vs-chord-new-cat" placeholder="Categoria (ex: Adoração)" class="px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white" />
          <button type="button" onclick="window.doxaVsChordRegisterNewSong()" class="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black text-xs font-black">
            + Cadastrar no Banco
          </button>
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div class="lg:col-span-5 space-y-2">
          <div class="flex items-center justify-between">
            <label class="text-[11px] font-bold uppercase text-slate-300">Cifra Bruta / Texto Completo (.TXT)</label>
            <button type="button" onclick="window.doxaVsChordSplitFromTextarea()" class="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-bold text-cyan-300">Quebrar em Blocos →</button>
          </div>
          <textarea id="vs-chord-raw-input" rows="12" placeholder="Cole aqui a cifra (ex: do Cifra Club ou da pasta Cifras) e clique em 'Auto-Padronizar & Vincular Regiões'..." class="w-full p-3 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-100 font-mono"></textarea>
        </div>

        <div class="lg:col-span-7 space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-bold uppercase text-amber-300">Blocos por Região (<span id="vs-chord-blocks-count">0</span> seções)</span>
            <button type="button" onclick="window.doxaVsChordAddBlock()" class="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-emerald-300 text-[11px] font-bold">+ Nova Seção</button>
          </div>
          <div id="vs-chord-blocks-list" class="space-y-2 max-h-[340px] overflow-y-auto custom-scroll pr-1">
            <div class="text-center py-8 text-xs text-slate-500 bg-slate-950/60 rounded-xl border border-slate-800">
              Selecione uma música acima ou cole a cifra ao lado e clique em <strong>Auto-Padronizar</strong>.
            </div>
          </div>
        </div>
      </div>

      <div id="vs-chord-save-status" class="hidden text-xs font-semibold p-2.5 rounded-xl bg-slate-950 border border-slate-800"></div>

      <div class="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800">
        <button type="button" onclick="window.doxaVsChordDownloadTxt()" class="px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold">
          <i class="fa-solid fa-download mr-1"></i>Baixar Cifra .TXT
        </button>
        <button type="button" onclick="window.doxaVsChordSaveTxtOnlyDrive()" class="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-extrabold">
          <i class="fa-brands fa-google-drive mr-1"></i>Salvar Só Cifra .TXT (Pasta Cifras)
        </button>
        <button type="button" onclick="window.doxaVsChordSaveAllToDrive()" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black shadow">
          <i class="fa-solid fa-cloud-arrow-up mr-1"></i>Salvar Tudo no Drive (Cifra .TXT + JSON + Letra .TXT)
        </button>
      </div>
    `;
    viewMidi.appendChild(card);
  }

  function renderVsChordBlocksUi() {
    const listEl = document.getElementById("vs-chord-blocks-list");
    const cntEl = document.getElementById("vs-chord-blocks-count");
    if (cntEl) cntEl.textContent = String(vsChordRegionBlocks.length);
    if (!listEl) return;

    const meta = getCurrentVsBuilderSongMeta();
    const banner = document.getElementById("vs-chord-new-song-banner");
    if (banner) banner.classList.toggle("hidden", !meta.isNewSong);

    if (!vsChordRegionBlocks.length) {
      listEl.innerHTML = `<div class="text-center py-8 text-xs text-slate-500 bg-slate-950/60 rounded-xl border border-slate-800">Nenhum bloco ainda. Cole a cifra ao lado ou clique em <strong>+ Nova Seção</strong>.</div>`;
      return;
    }

    listEl.innerHTML = vsChordRegionBlocks.map((bl, idx) => {
      const optsHtml = CANONICAL_SECTION_OPTIONS.map(o =>
        `<option value="${o.label}" ${canonicalizeSectionTag(bl.label) === o.label ? "selected" : ""}>[${o.label}]</option>`
      ).join("");
      const timeStr = bl.timeSec > 0 ? formatMedleyCutTime(bl.timeSec) : "";
      return `
        <div class="bg-slate-950 border border-slate-800 rounded-xl p-2.5 space-y-1.5">
          <div class="flex flex-wrap items-center justify-between gap-1.5">
            <div class="flex items-center gap-1.5">
              <span class="text-[10px] font-black text-slate-500">#${idx + 1}</span>
              <select onchange="window.doxaVsChordUpdateBlockLabel(${idx}, this.value)" class="px-2 py-1 rounded-lg bg-slate-900 border border-amber-500/40 text-amber-300 text-[11px] font-black">
                ${optsHtml}
              </select>
              <input type="text" value="${timeStr}" placeholder="mm:ss" onchange="window.doxaVsChordUpdateBlockTime(${idx}, this.value)" class="w-16 px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-cyan-300 text-[11px] font-mono text-center" title="Tempo da região (puxado do JSON)" />
            </div>
            <div class="flex items-center gap-1">
              <button type="button" onclick="window.doxaVsChordMoveBlock(${idx},-1)" class="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px]">↑</button>
              <button type="button" onclick="window.doxaVsChordMoveBlock(${idx},1)" class="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px]">↓</button>
              <button type="button" onclick="window.doxaVsChordRemoveBlock(${idx})" class="px-1.5 py-0.5 rounded bg-rose-900/50 text-rose-300 text-[10px]">✕</button>
            </div>
          </div>
          <textarea rows="4" oninput="window.doxaVsChordUpdateBlockText(${idx}, this.value)" class="w-full p-2 bg-black border border-slate-800 rounded-lg text-[11px] text-slate-100 font-mono leading-snug">${String(bl.text || "").replace(/</g, "&lt;")}</textarea>
        </div>`;
    }).join("");
  }

  function rebuildRawChordTextareaFromBlocks() {
    const ta = document.getElementById("vs-chord-raw-input");
    if (!ta) return;
    ta.value = vsChordRegionBlocks
      .map(bl => `[${canonicalizeSectionTag(bl.label)}]\n${String(bl.text || "").trim()}`)
      .join("\n\n");
  }

  function alignChordBlocksWithMidiSlides() {
    const slides = getCurrentMidiStudioSlidesSnapshot();
    const cueAnchors = slides.filter(s => s.cueType && s.timeSec >= 0);
    if (!cueAnchors.length) return;

    const usedCueIndices = new Set();
    vsChordRegionBlocks.forEach(bl => {
      const canon = canonicalizeSectionTag(bl.label);
      const matchIdx = cueAnchors.findIndex((c, ci) => !usedCueIndices.has(ci) && canonicalizeSectionTag(c.cueType) === canon);
      if (matchIdx >= 0) {
        usedCueIndices.add(matchIdx);
        bl.timeSec = Number(cueAnchors[matchIdx].timeSec) || 0;
        bl.cueType = cueAnchors[matchIdx].cueType || canonicalLabelToCueType(canon);
      }
    });
  }

  window.doxaVsChordLoadCurrentSong = async function () {
    injectVsBuilderChordRegionsEditor();
        injectMidiFullMixAndChordShortcut();
    const meta = getCurrentVsBuilderSongMeta();
    const status = document.getElementById("vs-chord-save-status");
    const ta = document.getElementById("vs-chord-raw-input");
    if (!meta.musica) {
      alert("Digite ou selecione uma música no campo 1 (Construtor de VS) primeiro.");
      return;
    }
    vsChordLoadedSongName = meta.musica;
    if (status) {
      status.classList.remove("hidden");
      status.className = "text-xs font-semibold p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-amber-300";
      status.textContent = `Carregando cifra e regiões de "${meta.musica}"...`;
    }

    let rawTxt = "";
    try {
      const info = getResolvedSongDetails(meta.cat || { musica: meta.musica });
      if (typeof extractAndCacheSongChordText === "function") {
        rawTxt = await extractAndCacheSongChordText(info);
      }
      if (!rawTxt && navigator.onLine && scriptUrl) {
        const res = await fetch(`${scriptUrl}?action=obterTextoCifra&musica=${encodeURIComponent(meta.musica)}&t=${Date.now()}`);
        const d = await res.json();
        if (d && d.texto) rawTxt = d.texto;
      }
    } catch (e) {}

    let existingAuto = null;
    try {
      existingAuto = await fetchMedleyBlockAutomation({ musica: meta.musica, folderRef: meta.folderRef }, false);
    } catch (eA) {}

    if (existingAuto && Array.isArray(existingAuto.chordSections) && existingAuto.chordSections.length > 0) {
      vsChordRegionBlocks = existingAuto.chordSections.map(cs => ({
        label: canonicalizeSectionTag(cs.label || cs.cueType) || "VERSO 1",
        cueType: cs.cueType || canonicalLabelToCueType(cs.label),
        timeSec: Number(cs.timeSec) || 0,
        text: String(cs.text || "")
      }));
      rebuildRawChordTextareaFromBlocks();
    } else if (rawTxt && rawTxt.trim()) {
      if (ta) ta.value = rawTxt;
      vsChordRegionBlocks = parseChordTextIntoSections(rawTxt);
      alignChordBlocksWithMidiSlides();
    } else {
      if (ta) ta.value = "";
      vsChordRegionBlocks = [];
    }

    renderVsChordBlocksUi();
    if (status) {
      status.className = "text-xs font-semibold p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-emerald-300";
      status.textContent = vsChordRegionBlocks.length
        ? `✓ "${meta.musica}" carregada com ${vsChordRegionBlocks.length} seção(ões).`
        : `Nenhuma cifra encontrada no Drive para "${meta.musica}". Cole a cifra no quadro à esquerda para criar uma nova!`;
    }
  };

  window.doxaVsChordSplitFromTextarea = function () {
    const raw = (document.getElementById("vs-chord-raw-input")?.value || "").trim();
    if (!raw) return;
    vsChordRegionBlocks = parseChordTextIntoSections(raw);
    alignChordBlocksWithMidiSlides();
    rebuildRawChordTextareaFromBlocks();
    renderVsChordBlocksUi();
  };

  window.doxaVsChordAutoStandardize = function () {
    const ta = document.getElementById("vs-chord-raw-input");
    if (ta && ta.value.trim()) {
      ta.value = standardizeChordTextTags(ta.value);
      vsChordRegionBlocks = parseChordTextIntoSections(ta.value);
    }
    alignChordBlocksWithMidiSlides();
    rebuildRawChordTextareaFromBlocks();
    renderVsChordBlocksUi();
  };

  window.doxaVsChordAddBlock = function () {
    vsChordRegionBlocks.push({ label: "REFRÃO", cueType: "REFRAO", timeSec: 0, text: "" });
    renderVsChordBlocksUi();
  };

  window.doxaVsChordUpdateBlockLabel = function (idx, val) {
    if (!vsChordRegionBlocks[idx]) return;
    vsChordRegionBlocks[idx].label = canonicalizeSectionTag(val);
    vsChordRegionBlocks[idx].cueType = canonicalLabelToCueType(val);
    rebuildRawChordTextareaFromBlocks();
  };

  window.doxaVsChordUpdateBlockTime = function (idx, val) {
    if (!vsChordRegionBlocks[idx]) return;
    const str = String(val || "").trim();
    let sec = 0;
    if (str.includes(":")) {
      const [m, s] = str.split(":");
      sec = (parseInt(m, 10) || 0) * 60 + (parseFloat(s) || 0);
    } else {
      sec = parseFloat(str) || 0;
    }
    vsChordRegionBlocks[idx].timeSec = Math.max(0, sec);
  };

  window.doxaVsChordUpdateBlockText = function (idx, val) {
    if (!vsChordRegionBlocks[idx]) return;
    vsChordRegionBlocks[idx].text = val;
    rebuildRawChordTextareaFromBlocks();
  };

  window.doxaVsChordMoveBlock = function (idx, dir) {
    const t = idx + dir;
    if (t < 0 || t >= vsChordRegionBlocks.length) return;
    const tmp = vsChordRegionBlocks[idx];
    vsChordRegionBlocks[idx] = vsChordRegionBlocks[t];
    vsChordRegionBlocks[t] = tmp;
    rebuildRawChordTextareaFromBlocks();
    renderVsChordBlocksUi();
  };

  window.doxaVsChordRemoveBlock = function (idx) {
    vsChordRegionBlocks.splice(idx, 1);
    rebuildRawChordTextareaFromBlocks();
    renderVsChordBlocksUi();
  };

  window.doxaVsChordDownloadTxt = function () {
    const meta = getCurrentVsBuilderSongMeta();
    const txt = (document.getElementById("vs-chord-raw-input")?.value || "").trim();
    if (!txt) { alert("Preencha ou carregue a cifra primeiro."); return; }
    const fname = sanitizeFileSystemName(`${meta.musica || "Cifra_DOXA"}.txt`, "Cifra_DOXA.txt", "txt");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([standardizeChordTextTags(txt)], { type: "text/plain;charset=utf-8" }));
    a.download = fname;
    a.click();
  };

  window.doxaVsChordRegisterNewSong = async function () {
    const meta = getCurrentVsBuilderSongMeta();
    if (!meta.musica) { alert("Digite o nome da música no campo 1."); return; }
    if (!scriptUrl) { alert("URL do Apps Script não configurada."); return; }

    const autor = (document.getElementById("vs-chord-new-autor")?.value || "").trim();
    const tom = (document.getElementById("vs-chord-new-tom")?.value || "C").trim();
    const categoria = (document.getElementById("vs-chord-new-cat")?.value || "Adoração").trim();
    const yt = (document.getElementById("midi-youtube-url")?.value || "").trim();

    const status = document.getElementById("vs-chord-save-status");
    if (status) {
      status.classList.remove("hidden");
      status.className = "text-xs font-semibold p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-amber-300";
      status.textContent = `Cadastrando "${meta.musica}" no Banco de Músicas...`;
    }

    try {
      const payload = {
        action: "saveSong",
        song: {
          vezes: 0,
          musica: meta.musica,
          autor,
          tom,
          tempo: String(meta.bpm || 120),
          categoria,
          dificuldade: "Média",
          ref: "",
          audio: yt,
          cifra: "",
          cifraDoxa: meta.musica,
          letra: ""
        }
      };
      const res = await fetch(scriptUrl, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data && data.status === "ok") {
        if (typeof syncFromGoogleSheet === "function") await syncFromGoogleSheet(true);
        renderVsChordBlocksUi();
        if (status) {
          status.className = "text-xs font-semibold p-2.5 rounded-xl bg-slate-950 border border-emerald-500/40 text-emerald-300";
          status.textContent = `✅ "${meta.musica}" cadastrada no Banco de Músicas!`;
        }
      } else {
        throw new Error((data && data.message) || "Erro ao cadastrar");
      }
    } catch (e) {
      if (status) {
        status.className = "text-xs font-semibold p-2.5 rounded-xl bg-slate-950 border border-rose-500/40 text-rose-300";
        status.textContent = `Erro ao cadastrar música: ${e.message || e}`;
      }
    }
  };

  window.doxaVsChordSaveTxtOnlyDrive = async function () {
    const meta = getCurrentVsBuilderSongMeta();
    const rawTxt = (document.getElementById("vs-chord-raw-input")?.value || "").trim();
    if (!meta.musica) { alert("Selecione ou digite o nome da música no campo 1."); return; }
    if (!rawTxt) { alert("Cole ou edite a cifra antes de salvar."); return; }
    if (!scriptUrl) { alert("URL do Apps Script não configurada."); return; }

    const cleanTxt = standardizeChordTextTags(rawTxt);
    const status = document.getElementById("vs-chord-save-status");
    if (status) {
      status.classList.remove("hidden");
      status.className = "text-xs font-semibold p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-amber-300";
      status.textContent = `Salvando "${meta.musica}.txt" na pasta Cifras do Google Drive...`;
    }

    try {
      const res = await fetch(scriptUrl, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ action: "salvarCifraTxtDrive", musica: meta.musica, texto: cleanTxt })
      });
      const d = await res.json();
      if (!d || d.status !== "ok") throw new Error((d && d.message) || "Falha ao gravar .txt");

      await dbPut("chords", "txt_" + normalizeSongKey(meta.musica), cleanTxt);
      if (status) {
        status.className = "text-xs font-semibold p-2.5 rounded-xl bg-slate-950 border border-emerald-500/40 text-emerald-300";
        status.textContent = `✅ Cifra "${d.fileName || (meta.musica + ".txt")}" salva na pasta Cifras do Drive!`;
      }
      return d;
    } catch (e) {
      if (status) {
        status.className = "text-xs font-semibold p-2.5 rounded-xl bg-slate-950 border border-rose-500/40 text-rose-300";
        status.textContent = `Erro ao salvar cifra no Drive: ${e.message || e}`;
      }
      return null;
    }
  };

  window.doxaVsChordSaveAllToDrive = async function () {
    const meta = getCurrentVsBuilderSongMeta();
    if (!meta.musica) { alert("Selecione ou digite o nome da música no campo 1."); return; }
    if (!scriptUrl) { alert("URL do Apps Script não configurada."); return; }

    const status = document.getElementById("vs-chord-save-status");
    if (status) {
      status.classList.remove("hidden");
      status.className = "text-xs font-semibold p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-amber-300";
      status.textContent = `Salvando Cifra .TXT + doxa_automacao.json + Letra .TXT para "${meta.musica}"...`;
    }

    try {
      const msgs = [];
      const rawTxt = (document.getElementById("vs-chord-raw-input")?.value || "").trim();
      if (rawTxt) {
        if (!vsChordRegionBlocks.length) vsChordRegionBlocks = parseChordTextIntoSections(rawTxt);
        alignChordBlocksWithMidiSlides();
        rebuildRawChordTextareaFromBlocks();
        const rCifra = await window.doxaVsChordSaveTxtOnlyDrive();
        if (rCifra && rCifra.status === "ok") msgs.push(`Cifra: ${rCifra.fileName}`);
      }

      let existingAuto = await fetchMedleyBlockAutomation({ musica: meta.musica, folderRef: meta.folderRef }, false);
      const currentSlides = getCurrentMidiStudioSlidesSnapshot();
      const slidesFinal = currentSlides.length > 0 ? currentSlides : ((existingAuto && existingAuto.slides) || []);
      const cuesFinal = slidesFinal
        .filter(s => s.cueType && Number(s.timeSec) >= 0)
        .map(s => ({ label: canonicalizeSectionTag(s.cueType), cueType: s.cueType, timeSec: Number(s.timeSec) || 0 }));

      const automacaoPayload = Object.assign({}, existingAuto || {}, {
        musica: meta.musica,
        bpm: meta.bpm || (existingAuto && existingAuto.bpm) || 120,
        updatedAt: new Date().toISOString(),
        slides: slidesFinal,
        cues: cuesFinal.length ? cuesFinal : ((existingAuto && existingAuto.cues) || []),
        chordSections: vsChordRegionBlocks.map(bl => ({
          label: canonicalizeSectionTag(bl.label),
          cueType: bl.cueType || canonicalLabelToCueType(bl.label),
          timeSec: Number(bl.timeSec) || 0,
          text: String(bl.text || "").trim()
        }))
      });

      const holyricsTxt = buildHolyricsCleanTxtFromSlides(slidesFinal)
        || (document.getElementById("midi-raw-lyrics")?.value || "").trim();

      const resAuto = await fetch(scriptUrl, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "salvarAutomacaoMusicaDrive",
          musica: meta.musica,
          folderRef: (meta.folderRef && !String(meta.folderRef).startsWith("LOCAL::")) ? meta.folderRef : "",
          automacao: automacaoPayload,
          holyricsTxt: holyricsTxt
        })
      });
      const dAuto = await resAuto.json();
      if (dAuto && dAuto.status === "ok") {
        const dbKey = dAuto.folderRef ? ("vsAuto_" + dAuto.folderRef) : ("vsAuto_song_" + normalizeSongKey(meta.musica));
        await dbPut("catalog", dbKey, automacaoPayload);
        medleyAutoDataCache["ref::" + (dAuto.folderRef || "")] = automacaoPayload;
        medleyAutoDataCache["song::" + normalizeSongKey(meta.musica)] = automacaoPayload;
        msgs.push(`VS Drive (${dAuto.folderName}): ${(dAuto.savedFiles || []).join(", ")}`);
      } else {
        throw new Error((dAuto && dAuto.message) || "Falha ao salvar automação no Drive");
      }

      if (status) {
        status.className = "text-xs font-semibold p-2.5 rounded-xl bg-slate-950 border border-emerald-500/40 text-emerald-300";
        status.textContent = `✅ Salvo com sucesso! ${msgs.join(" | ")}`;
      }
    } catch (err) {
      if (status) {
        status.className = "text-xs font-semibold p-2.5 rounded-xl bg-slate-950 border border-rose-500/40 text-rose-300";
        status.textContent = `Erro ao salvar no Drive: ${err.message || err}`;
      }
    }
  };


  // ==========================================================================
  // 8. MÚSICA TODA DO VS (MIX LEVE MONO 22kHz) + ATALHO CIFRA NO CONSTRUTOR VS
  // ==========================================================================
  const vsFullMixBlobUrlCache = {};
  const NON_MUSIC_STEM_RE = /(click|metronom|guia|guide|cue|pad|continuous_pad|loop_pad|contagem)/i;

  function injectMidiFullMixAndChordShortcut() {
    const viewMidi = document.getElementById("view-midi");
    if (!viewMidi) return;

    // 1. Atalho no topo do Construtor de VS para rolar direto ao Bloco 4 (Cifra por Regiões)
    const btnMid = viewMidi.querySelector("button[onclick*='downloadHolyricsMidiFile']");
    if (btnMid && !document.getElementById("btn-midi-goto-chords")) {
      const goBtn = document.createElement("button");
      goBtn.type = "button";
      goBtn.id = "btn-midi-goto-chords";
      goBtn.onclick = () => {
        injectVsBuilderChordRegionsEditor();
        injectMidiFullMixAndChordShortcut();
        const card = document.getElementById("vs-chord-regions-card");
        if (card) card.scrollIntoView({ behavior: "smooth", block: "start" });
      };
      goBtn.className = "px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-extrabold flex items-center gap-1.5 shadow";
      goBtn.innerHTML = `<i class="fa-solid fa-guitar"></i><span>Cifra por Regiões</span>`;
      btnMid.insertAdjacentElement("beforebegin", goBtn);
    }

    // 2. Botão "🎵 Música Toda do VS (Mix)" ao lado de "Puxar Vocals do VS (Moises)" / acima do player
    const audioEl = document.getElementById("midi-local-audio");
    if (audioEl && !document.getElementById("btn-midi-load-full-vs-mix")) {
      const wrap = document.createElement("div");
      wrap.id = "midi-full-vs-mix-wrap";
      wrap.className = "space-y-1.5";
      wrap.innerHTML = `
        <button type="button" id="btn-midi-load-full-vs-mix" onclick="window.doxaMidiLoadFullVsMix()" class="w-full py-2 px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/45 text-amber-200 text-xs font-extrabold flex items-center justify-center gap-2 transition">
          <i class="fa-solid fa-music"></i>
          <span>Puxar Música Toda do VS (Mix Instrumental + Voz)</span>
        </button>
        <div id="midi-full-vs-mix-status" class="hidden text-[11px] font-semibold px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-amber-300"></div>
      `;
      audioEl.insertAdjacentElement("beforebegin", wrap);
    }
  }

  async function decodeAudioBlobToMono22k(arrayBuffer) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const tempCtx = new AudioCtx();
    try {
      const decoded = await tempCtx.decodeAudioData(arrayBuffer.slice(0));
      const targetSr = 22050;
      const outLen = Math.max(1, Math.ceil(decoded.duration * targetSr));
      const offline = new OfflineAudioContext(1, outLen, targetSr);
      const src = offline.createBufferSource();
      src.buffer = decoded;
      src.connect(offline.destination);
      src.start(0);
      const rendered = await offline.startRendering();
      return rendered.getChannelData(0);
    } finally {
      try { await tempCtx.close(); } catch (e) {}
    }
  }

  window.doxaMidiLoadFullVsMix = async function () {
    const meta = getCurrentVsBuilderSongMeta();
    const statusEl = document.getElementById("midi-full-vs-mix-status");
    const btn = document.getElementById("btn-midi-load-full-vs-mix");
    const audioEl = document.getElementById("midi-local-audio");

    const setStatus = (html, cls = "text-amber-300") => {
      if (!statusEl) return;
      statusEl.classList.remove("hidden");
      statusEl.className = `text-[11px] font-semibold px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 ${cls}`;
      statusEl.innerHTML = html;
    };

    if (!meta.musica) {
      alert("Escolha ou digite o nome da música no campo 1 primeiro.");
      return;
    }

    if (vsFolders.length === 0 && localVsSubfolders.length === 0) {
      setStatus(`<i class="fa-solid fa-spinner fa-spin mr-1"></i>Carregando pastas VS...`);
      await loadVsFolders(false);
    }

    const folderList = getAvailableReaperFolderList();
    const folderRef = findBestFolderMatch(meta.musica, meta.cat ? meta.cat.autor : "", folderList);
    if (!folderRef) {
      setStatus(`⚠️ Nenhuma pasta VS encontrada para "${meta.musica}".`, "text-rose-300");
      return;
    }

    // Se já gerou o mix nesta sessão, carrega instantaneamente
    if (vsFullMixBlobUrlCache[folderRef] && audioEl) {
      audioEl.src = vsFullMixBlobUrlCache[folderRef];
      audioEl.classList.remove("hidden");
      try { audioEl.load(); } catch (e) {}
      setStatus(`✓ Mix completo carregado da memória (${meta.musica}).`, "text-emerald-300");
      return;
    }

    if (btn) btn.disabled = true;
    try {
      const stemsToLoad = []; // { name, loader: async () => ArrayBuffer }
      const skipped = [];

      if (String(folderRef).startsWith("LOCAL::")) {
        const lf = localVsSubfolders.find(f => f.folderRef === folderRef);
        if (lf && Array.isArray(lf.files)) {
          lf.files.forEach(entry => {
            if (/\.(mid|midi|json|txt|rpp)$/i.test(entry.name)) return;
            if (NON_MUSIC_STEM_RE.test(entry.name)) return;
            stemsToLoad.push({
              name: entry.name,
              loader: async () => {
                const f = await entry.handle.getFile();
                return await f.arrayBuffer();
              }
            });
          });
        }
      } else {
        const df = vsFolders.find(f => f.folderRef === folderRef);
        if (df) {
          let faixasData = await dbGet("catalog", "vsFolder_" + df.folderRef);
          if ((!faixasData || !Array.isArray(faixasData.faixas)) && navigator.onLine && scriptUrl) {
            const res = await fetch(`${scriptUrl}?action=listarFaixasVs&folderRef=${encodeURIComponent(df.folderRef)}&t=${Date.now()}`);
            const d = await res.json();
            if (d && d.status === "ok") {
              faixasData = d;
              await dbPut("catalog", "vsFolder_" + df.folderRef, d);
            }
          }
          const faixas = ((faixasData && faixasData.faixas) || []).filter(fx => {
            const nm = fx.nomeArquivo || fx.nomeFaixa || "";
            if (/\.(mid|midi|json|txt|rpp)$/i.test(nm)) return false;
            if (NON_MUSIC_STEM_RE.test(nm)) return false;
            return true;
          });
          faixas.forEach(fx => {
            stemsToLoad.push({
              name: fx.nomeArquivo || fx.nomeFaixa || "Faixa",
              loader: async () => {
                const raw = await fetchTrackCachedOrNetwork(fx.audioRef, false);
                return base64ToUint8Array(raw.base64).buffer;
              }
            });
          });
        }
      }

      if (stemsToLoad.length === 0) {
        setStatus(`⚠️ Nenhuma faixa musical encontrada na pasta VS de "${meta.musica}".`, "text-rose-300");
        return;
      }

      let mixedPcm = null;
      let loadedCount = 0;

      for (let i = 0; i < stemsToLoad.length; i++) {
        const st = stemsToLoad[i];
        setStatus(`<i class="fa-solid fa-spinner fa-spin mr-1"></i>Carregando e mixando ${i + 1}/${stemsToLoad.length}: <strong>${st.name}</strong>...`);
        try {
          const ab = await st.loader();
          const chData = await decodeAudioBlobToMono22k(ab);
          if (!mixedPcm) {
            mixedPcm = new Float32Array(chData.length);
          } else if (chData.length > mixedPcm.length) {
            const grown = new Float32Array(chData.length);
            grown.set(mixedPcm);
            mixedPcm = grown;
          }
          for (let j = 0; j < chData.length; j++) {
            mixedPcm[j] += chData[j];
          }
          loadedCount++;
        } catch (eSt) {
          skipped.push(`${st.name} (${eSt && eSt.message ? eSt.message : "erro"})`);
        }
      }

      if (!mixedPcm || loadedCount === 0) {
        setStatus(`❌ Não foi possível decodificar as faixas (${skipped.join("; ")}).`, "text-rose-300");
        return;
      }

      setStatus(`<i class="fa-solid fa-spinner fa-spin mr-1"></i>Finalizando áudio leve (22 kHz mono)...`);
      const wavBlob = encodeMonoWav16(mixedPcm, 22050);
      const url = URL.createObjectURL(wavBlob);
      vsFullMixBlobUrlCache[folderRef] = url;

      if (audioEl) {
        audioEl.src = url;
        audioEl.classList.remove("hidden");
        try { audioEl.load(); } catch (e) {}
      }

      const skipNote = skipped.length ? ` • <span class="text-amber-300">Pulados: ${skipped.length} (&gt;38 MB)</span>` : "";
      setStatus(`✅ Música completa pronta (${loadedCount} stems mixados, ${(wavBlob.size / (1024 * 1024)).toFixed(1)} MB)${skipNote}! Dê Play abaixo.`, "text-emerald-300");
    } catch (err) {
      setStatus(`Erro ao montar mix: ${err && err.message ? err.message : err}`, "text-rose-300");
    } finally {
      if (btn) btn.disabled = false;
    }
  };


  // ==========================================================================
  // 9. PDF DO MEDLEY COM CABEÇALHO PADRÃO DOXA EM TODAS AS PÁGINAS (v7.0.8)
  // ==========================================================================
  window.exportActiveMedleyPdf = async function () {
    const art = await window.buildActiveMedleyUnifiedArtifacts();
    if (!art) return;
    if (typeof PDFLib === "undefined") {
      alert("Biblioteca PDF ainda carregando. Tente novamente em alguns segundos.");
      return;
    }
    try {
      const pdfDoc = await PDFLib.PDFDocument.create();
      const fontBold = await pdfDoc.embedFont(PDFLib.StandardFonts.HelveticaBold);
      const fontReg = await pdfDoc.embedFont(PDFLib.StandardFonts.Helvetica);
      const fontMono = await pdfDoc.embedFont(PDFLib.StandardFonts.Courier);
      const fontMonoBold = await pdfDoc.embedFont(PDFLib.StandardFonts.CourierBold);

      let logoImg = null;
      try {
        if (typeof DOXA_LOGO_TRIMMED_B64 === "string" && DOXA_LOGO_TRIMMED_B64.length > 100) {
          logoImg = await pdfDoc.embedPng(base64ToUint8Array(DOXA_LOGO_TRIMMED_B64));
        }
      } catch (eLogo) {}

      const W = 595.28, H = 841.89;
      const HEADER_H = 82;
      const CONTENT_TOP = H - HEADER_H - 22;
      const FOOTER_SAFE_Y = 46;
      const tomAlvoStr = (activeMedley && activeMedley.targetKey) ? activeMedley.targetKey : "Original/Modulado";

      function drawDoxaMedleyHeader(pg, subtitleLabel) {
        // Faixa preta + borda dourada padrão DOXA
        pg.drawRectangle({ x: 0, y: H - HEADER_H, width: W, height: HEADER_H, color: PDFLib.rgb(0.05, 0.05, 0.07) });
        pg.drawRectangle({ x: 0, y: H - HEADER_H - 3.5, width: W, height: 3.5, color: PDFLib.rgb(0.83, 0.68, 0.22) });

        let textX = 32;
        if (logoImg) {
          const dims = logoImg.scaleToFit(54, 54);
          pg.drawImage(logoImg, { x: 26, y: H - 68, width: dims.width, height: dims.height });
          textX = 92;
        }
        pg.drawText("DOXA — MEDLEY OFICIAL", {
          x: textX, y: H - 28, size: 11, font: fontBold, color: PDFLib.rgb(0.91, 0.78, 0.45)
        });
        pg.drawText(sanitizePdfWinAnsi(String(art.nome || "Medley DOXA").slice(0, 48)), {
          x: textX, y: H - 48, size: 14, font: fontBold, color: PDFLib.rgb(1, 1, 1)
        });
        pg.drawText(sanitizePdfWinAnsi(`${subtitleLabel}  |  Tom Alvo: ${tomAlvoStr}  |  ${art.routeSummary.length} musicas`), {
          x: textX, y: H - 67, size: 9, font: fontReg, color: PDFLib.rgb(0.80, 0.80, 0.85)
        });
      }

      function addMedleyPage(subtitleLabel) {
        const pg = pdfDoc.addPage([W, H]);
        drawDoxaMedleyHeader(pg, subtitleLabel);
        return pg;
      }

      // Página(s) de Roteiro / Mapa do Medley
      let page = addMedleyPage("Roteiro & Transicoes");
      let y = CONTENT_TOP;

      art.routeSummary.forEach(item => {
        if (y < FOOTER_SAFE_Y + 46) {
          page = addMedleyPage("Roteiro & Transicoes (cont.)");
          y = CONTENT_TOP;
        }
        page.drawRectangle({
          x: 32, y: y - 30, width: W - 64, height: 42,
          color: PDFLib.rgb(0.97, 0.96, 0.93),
          borderColor: PDFLib.rgb(0.83, 0.68, 0.22),
          borderWidth: 0.8
        });
        const l1 = sanitizePdfWinAnsi(`${item.ordem}. ${item.musica}   |   Tom: ${item.origKey} -> ${item.effKey} (${item.semitones >= 0 ? "+" + item.semitones : item.semitones} st)   |   ${item.bpm} BPM`);
        const l2 = sanitizePdfWinAnsi(`Corte: ${item.corte}   |   ${item.transicao}`);
        page.drawText(l1.slice(0, 92), { x: 42, y: y - 5, size: 10, font: fontBold, color: PDFLib.rgb(0.08, 0.08, 0.1) });
        page.drawText(l2.slice(0, 100), { x: 42, y: y - 20, size: 8.5, font: fontReg, color: PDFLib.rgb(0.4, 0.3, 0.08) });
        y -= 50;
      });

      // Páginas da Cifra Unificada (TODAS com cabeçalho padrão DOXA!)
      page = addMedleyPage("Cifra Unificada");
      y = CONTENT_TOP;
      const lines = art.unifiedChordTxt.replace(/\r\n/g, "\n").split("\n");
      lines.forEach(rawLn => {
        if (y < FOOTER_SAFE_Y) {
          page = addMedleyPage("Cifra Unificada (cont.)");
          y = CONTENT_TOP;
        }
        const cleanLn = sanitizePdfWinAnsi(rawLn);
        if (!cleanLn) { y -= 10; return; }
        const isHeader = cleanLn.startsWith("===") || cleanLn.startsWith(">>>");
        const isChd = !isHeader && (typeof isChordLine === "function" && isChordLine(rawLn));
        const isSec = !isHeader && /^\[.*\]$/.test(cleanLn);

        const fnt = (isHeader || isChd || isSec) ? fontMonoBold : fontMono;
        const col = isChd
          ? PDFLib.rgb(0.80, 0.12, 0.12)
          : (isHeader ? PDFLib.rgb(0.60, 0.43, 0.05) : (isSec ? PDFLib.rgb(0.06, 0.45, 0.25) : PDFLib.rgb(0.1, 0.1, 0.12)));

        page.drawText(cleanLn.slice(0, 92), { x: 34, y, size: isHeader ? 9.5 : 9, font: fnt, color: col });
        y -= isHeader ? 14 : 12;
      });

      // Rodapé padrão em todas as páginas (Página X de Y)
      const allPages = pdfDoc.getPages();
      const totalPages = allPages.length;
      allPages.forEach((pg, idx) => {
        pg.drawLine({
          start: { x: 32, y: 28 }, end: { x: W - 32, y: 28 },
          thickness: 0.6, color: PDFLib.rgb(0.83, 0.68, 0.22)
        });
        pg.drawText(sanitizePdfWinAnsi(`DOXA — Equipe de Louvor e Adoracao  |  ${art.nome}`), {
          x: 32, y: 15, size: 8, font: fontReg, color: PDFLib.rgb(0.45, 0.45, 0.5)
        });
        pg.drawText(`Pagina ${idx + 1} de ${totalPages}`, {
          x: W - 96, y: 15, size: 8, font: fontBold, color: PDFLib.rgb(0.35, 0.35, 0.4)
        });
      });

      const pdfBytes = await pdfDoc.save();
      const safePdf = sanitizeFileSystemName(`Medley_DOXA_${art.nome}.pdf`, "Medley_DOXA.pdf", "pdf");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([pdfBytes], { type: "application/pdf" }));
      a.download = safePdf;
      a.click();
    } catch (e) {
      alert("Erro ao gerar PDF do Medley: " + (e.message || e));
    }
  };

  // ==========================================================================
  // 10. SALVAR MEDLEY NO BANCO DE MÚSICAS (PLANILHA + CIFRA .TXT NO DRIVE)
  // ==========================================================================
  window.saveActiveMedleyToSongBank = async function () {
    const art = await window.buildActiveMedleyUnifiedArtifacts();
    if (!art) return;
    if (!scriptUrl) {
      alert("URL do Apps Script não configurada.");
      return;
    }

    const statusBox = document.getElementById("medley-export-status");
    if (statusBox) {
      statusBox.classList.remove("hidden");
      statusBox.innerHTML = `<p class="font-bold text-amber-300"><i class="fa-solid fa-spinner fa-spin mr-1.5"></i>Salvando "${art.nome}" no Banco de Músicas e gravando a cifra .TXT no Drive...</p>`;
    }

    try {
      const medleyTitle = art.nome.trim().toLowerCase().startsWith("medley")
        ? art.nome.trim()
        : `Medley - ${art.nome.trim()}`;

      const existing = window.findFullSongByName(medleyTitle);
      const firstBlock = (activeMedley && activeMedley.blocks && activeMedley.blocks[0]) || {};
      const effTom = (activeMedley && activeMedley.targetKey)
        ? activeMedley.targetKey
        : (art.routeSummary[0] ? art.routeSummary[0].effKey : (firstBlock.origKey || "C"));
      const effBpm = (activeMedley && activeMedley.bpmMode === "LOCK_BPM" && activeMedley.targetBpm)
        ? String(activeMedley.targetBpm)
        : String(firstBlock.origBpm || 120);
      const autorList = art.routeSummary.map(r => r.musica).join(" + ").slice(0, 120);

      // 1. Grava cifra unificada (.TXT) na pasta Cifras do Google Drive
      const resTxt = await fetch(scriptUrl, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "salvarCifraTxtDrive",
          musica: medleyTitle,
          texto: art.unifiedChordTxt
        })
      });
      const dTxt = await resTxt.json();
      if (!dTxt || dTxt.status !== "ok") {
        throw new Error((dTxt && dTxt.message) || "Erro ao salvar cifra .TXT do medley no Drive");
      }
      await dbPut("chords", "txt_" + normalizeSongKey(medleyTitle), art.unifiedChordTxt);

      // 2. Cadastra ou atualiza o Medley na planilha Banco de Músicas
      const songPayload = {
        action: "saveSong",
        song: {
          id: existing ? existing.id : undefined,
          vezes: existing ? (Number(existing.vezes) || 0) : 0,
          musica: medleyTitle,
          autor: autorList,
          tom: effTom,
          tempo: effBpm,
          categoria: "Medley, Adoração",
          dificuldade: "Média",
          ref: `Medley (${art.routeSummary.length} músicas)`,
          audio: existing ? (existing.audio || "") : "",
          cifra: existing ? (existing.cifra || "") : "",
          cifraDoxa: medleyTitle,
          letra: existing ? (existing.letra || "") : ""
        }
      };

      const resSong = await fetch(scriptUrl, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(songPayload)
      });
      const dSong = await resSong.json();
      if (!dSong || dSong.status !== "ok") {
        throw new Error((dSong && dSong.message) || "Erro ao salvar medley no Banco de Músicas");
      }

      if (typeof syncFromGoogleSheet === "function") {
        await syncFromGoogleSheet(true);
      }

      if (statusBox) {
        statusBox.innerHTML = `<p class="font-bold text-emerald-300">✅ <strong>${medleyTitle}</strong> salvo no Banco de Músicas (Tom: ${effTom} • ${effBpm} BPM) e cifra <code>${dTxt.fileName || (medleyTitle + ".txt")}</code> gravada no Drive! Agora você já pode incluí-lo no Repertório e gerar o PDF completo do culto.</p>`;
      }
    } catch (err) {
      if (statusBox) {
        statusBox.innerHTML = `<div class="text-rose-400">Erro ao salvar medley no Banco de Músicas: ${err.message || err}</div>`;
      }
    }
  };

  function injectSaveMedleyToBankButton() {
    const view = document.getElementById("view-medleys");
    if (!view || document.getElementById("btn-medley-save-to-bank")) return;
    const pdfBtn = view.querySelector("button[onclick*='exportActiveMedleyPdf']");
    if (pdfBtn) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.id = "btn-medley-save-to-bank";
      btn.onclick = () => window.saveActiveMedleyToSongBank();
      btn.className = "px-3.5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold flex items-center gap-1.5 shadow";
      btn.title = "Cadastra este Medley no Banco de Músicas e salva a cifra unificada na pasta Cifras do Drive para usar no Repertório e no PDF do culto";
      btn.innerHTML = `<i class="fa-solid fa-database"></i><span>Salvar no Banco de Músicas</span>`;
      pdfBtn.insertAdjacentElement("afterend", btn);
    }
  }

  // ==========================================================================
  // 11. FIX DO .RPP NO DOXA VS (INCLUI REGIÕES + TRACK LYRICS TRACK 1 + MIDI)
  // ==========================================================================
  // Garante que buildReaperLyricsTrackXml gere a track Lyrics no formato compatível com DOXA Remote
  const _origBuildReaperLyricsV708 = window.buildReaperLyricsTrackXml;
  window.buildReaperLyricsTrackXml = function (slidesArr, songLenSec) {
    const proXml = buildMedleyLyricsTrackXmlPro(slidesArr, songLenSec);
    if (proXml) return proXml;
    return _origBuildReaperLyricsV708 ? _origBuildReaperLyricsV708(slidesArr, songLenSec) : "";
  };

  // No DOXA VS, pré-carrega o doxa_automacao.json da música ativa e força o layout PER_SONG_V4
  // (que gera todas as Regiões de seção + Track Lyrics + Holyrics MIDI igual ao Repertório)
  const _origExportCurrentVsToReaper = window.exportCurrentVsSongToReaper;
  window.exportCurrentVsSongToReaper = async function () {
    if (typeof selectedVsFolderRef !== "undefined" && selectedVsFolderRef && typeof selectedVsFolderName !== "undefined" && selectedVsFolderName) {
      try {
        const autoData = await fetchMedleyBlockAutomation({
          musica: selectedVsFolderName,
          folderRef: selectedVsFolderRef
        }, false);
        if (autoData) {
          const savedMidis = (await dbGet("catalog", "midiAutomations")) || {};
          const cat = window.findFullSongByName(selectedVsFolderName);
          savedMidis[normalizeSongKey(selectedVsFolderName)] = autoData;
          if (cat && cat.musica) savedMidis[normalizeSongKey(cat.musica)] = autoData;
          await dbPut("catalog", "midiAutomations", savedMidis);
          if (typeof customMidiMemory !== "undefined") {
            customMidiMemory = savedMidis;
          }
        }
      } catch (eAutoVs) {}
    }

    if (_origExportCurrentVsToReaper) {
      await _origExportCurrentVsToReaper();
    }

    // Seleciona PER_SONG_V4 automaticamente para músicas avulsas do DOXA VS (ativa Regiões + Lyrics!)
    const layoutSel = document.getElementById("reaper-export-layout");
    if (layoutSel) {
      layoutSel.value = "PER_SONG_V4";
    }
  };

  // ==========================================================================
  // 12. ORDENAÇÃO NO BANCO DE MÚSICAS (NÚMEROS E "(" POR ÚLTIMO) +
  //     EXPLORAR POR MOMENTO DO CULTO & OCASIÕES ESPECIAIS
  // ==========================================================================
  function isSpecialLeadingSongTitle(title) {
    const s = String(title || "").trim();
    return /^[0-9(]/.test(s);
  }

  function sortSongsLettersFirstInPlace() {
    if (!Array.isArray(songs) || songs.length < 2) return;
    songs.sort((a, b) => {
      const ma = String((a && a.musica) || "").trim();
      const mb = String((b && b.musica) || "").trim();
      const sa = isSpecialLeadingSongTitle(ma) ? 1 : 0;
      const sb = isSpecialLeadingSongTitle(mb) ? 1 : 0;
      if (sa !== sb) return sa - sb;
      return ma.localeCompare(mb, "pt-BR", { numeric: true, sensitivity: "base" });
    });
  }

  const EXPLORE_GROUPS = [
    {
      id: "momentos",
      title: "Momentos do Culto",
      icon: "fa-clock",
      color: "amber",
      chips: [
        { label: "Abertura / Celebração", query: "celebra" },
        { label: "Adoração", tag: "Adoração" },
        { label: "Ministração / Palavra", query: "ministra" },
        { label: "Oferta / Gratidão", query: "gratid" },
        { label: "Encerramento", query: "envio" },
        { label: "Medleys", tag: "Medley" }
      ]
    },
    {
      id: "temas",
      title: "Temas Espirituais",
      icon: "fa-heart",
      color: "emerald",
      chips: [
        { label: "Fé & Confiança", query: "fé" },
        { label: "Graça & Cruz", query: "cruz" },
        { label: "Espírito Santo", query: "espírito" },
        { label: "Santidade", query: "santo" },
        { label: "Vitória / Guerra", query: "vitória" },
        { label: "Cura & Consolo", query: "cura" }
      ]
    },
    {
      id: "ocasioes",
      title: "Ocasiões Especiais",
      icon: "fa-star",
      color: "cyan",
      chips: [
        { label: "Santa Ceia", query: "ceia" },
        { label: "Batismo", query: "batismo" },
        { label: "Páscoa / Cruz", query: "sangue" },
        { label: "Natal", query: "natal" },
        { label: "Família", query: "família" },
        { label: "Missões", query: "nações" }
      ]
    }
  ];

  window.doxaApplyExploreQuickFilter = function (tagVal, queryVal, label) {
    const searchEl = document.getElementById("search-input");
    const tagEl = document.getElementById("filter-tag");
    if (tagEl) {
      if (tagVal) {
        // Procura match case-insensitive nas opções do select de categorias
        const opt = Array.from(tagEl.options).find(o => o.value.toLowerCase() === tagVal.toLowerCase() || o.value.toLowerCase().includes(tagVal.toLowerCase()));
        if (opt) {
          tagEl.value = opt.value;
          if (searchEl) searchEl.value = "";
        } else {
          tagEl.value = "";
          if (searchEl) searchEl.value = tagVal;
        }
      } else {
        tagEl.value = "";
        if (searchEl) searchEl.value = queryVal || "";
      }
    } else if (searchEl) {
      searchEl.value = queryVal || tagVal || "";
    }

    const badge = document.getElementById("doxa-explore-active-pill");
    if (badge) {
      badge.classList.remove("hidden");
      badge.innerHTML = `Filtro rápido: <strong>${label}</strong> <button type="button" onclick="window.doxaClearExploreQuickFilter()" class="ml-1.5 text-rose-300 hover:text-white">✕</button>`;
    }
    if (typeof resetPageAndRenderSongs === "function") resetPageAndRenderSongs();
  };

  window.doxaClearExploreQuickFilter = function () {
    const badge = document.getElementById("doxa-explore-active-pill");
    if (badge) badge.classList.add("hidden");
    if (typeof clearFilters === "function") clearFilters();
  };

  window.doxaToggleExploreBankBar = function () {
    const body = document.getElementById("doxa-explore-bank-body");
    const chev = document.getElementById("doxa-explore-bank-chev");
    if (!body) return;
    const isHidden = body.classList.toggle("hidden");
    if (chev) chev.style.transform = isHidden ? "rotate(0deg)" : "rotate(180deg)";
  };

  function injectExploreMomentoOcasiaoBar() {
    const viewMusicas = document.getElementById("view-musicas");
    if (!viewMusicas || document.getElementById("doxa-explore-bank-card")) return;

    const card = document.createElement("div");
    card.id = "doxa-explore-bank-card";
    card.className = "bg-slate-900/95 border border-amber-500/30 rounded-2xl p-3 space-y-2.5 shadow-lg";
    card.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2">
        <button type="button" onclick="window.doxaToggleExploreBankBar()" class="flex items-center gap-2 text-xs font-extrabold text-amber-300 hover:text-amber-200">
          <i class="fa-solid fa-compass"></i>
          <span>Explorar por Momento do Culto, Tema &amp; Ocasiões Especiais</span>
          <i id="doxa-explore-bank-chev" class="fa-solid fa-chevron-down text-[10px] transition-transform"></i>
        </button>
        <span id="doxa-explore-active-pill" class="hidden text-[11px] px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-200"></span>
      </div>
      <div id="doxa-explore-bank-body" class="hidden grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-2 border-t border-slate-800">
        ${EXPLORE_GROUPS.map(g => `
          <div class="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5 space-y-2">
            <div class="text-[11px] font-extrabold uppercase tracking-wider text-${g.color}-300 flex items-center gap-1.5">
              <i class="fa-solid ${g.icon}"></i><span>${g.title}</span>
            </div>
            <div class="flex flex-wrap gap-1.5">
              ${g.chips.map(ch => `
                <button type="button" onclick="window.doxaApplyExploreQuickFilter('${(ch.tag || "").replace(/'/g, "\\'")}','${(ch.query || "").replace(/'/g, "\\'")}','${ch.label.replace(/'/g, "\\'")}')" class="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-${g.color}-500/20 border border-slate-700 hover:border-${g.color}-500/40 text-[11px] font-semibold text-slate-200 hover:text-white transition">
                  ${ch.label}
                </button>
              `).join("")}
            </div>
          </div>
        `).join("")}
      </div>
    `;
    viewMusicas.insertBefore(card, viewMusicas.firstChild);
  }

  const _origRenderSongsV708 = window.renderSongs;
  window.renderSongs = function () {
    injectExploreMomentoOcasiaoBar();
    sortSongsLettersFirstInPlace();
    if (_origRenderSongsV708) _origRenderSongsV708();
  };

  const _origSwitchTabMedleyPro = window.switchTab;
  window.switchTab = function (tab) {
    if (_origSwitchTabMedleyPro) _origSwitchTabMedleyPro(tab);
    if (tab === "medleys") {
      setTimeout(() => {
        injectMedleyProOptionsPanel();
        injectSaveMedleyToBankButton();
        if (activeMedley && Array.isArray(activeMedley.blocks) && activeMedley.blocks.length > 0) {
          preloadActiveMedleyAutomations(false);
        }
      }, 60);
    } else if (tab === "midi") {
      setTimeout(() => {
        injectVsBuilderChordRegionsEditor();
        injectMidiFullMixAndChordShortcut();
        const meta = getCurrentVsBuilderSongMeta();
        if (meta.musica && meta.musica !== vsChordLoadedSongName) {
          window.doxaVsChordLoadCurrentSong();
        }
      }, 80);
    }
  };

  injectMedleyProOptionsPanel();
        injectSaveMedleyToBankButton();
  injectVsBuilderChordRegionsEditor();
        injectMidiFullMixAndChordShortcut();
  injectExploreMomentoOcasiaoBar();
  sortSongsLettersFirstInPlace();
  console.log("[DOXA] Medley Pro + Editor de Cifra por Regiões + Remote Lyrics Fix v7.0.8 carregado.");
})();
