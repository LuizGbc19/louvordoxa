// ============================================================================
// DOXA v6.9.0 — CHARTBUILDER UNIFICADO (SONG MAP + NASHVILLE + CAPO + SÓ LETRA
//               + ANOTAÇÕES POR INSTRUMENTO + REHEARSALMIX NO PALCO AVULSO)
// ============================================================================
(function () {
  const CB_STATE = {
    viewMode: localStorage.getItem("doxa_cb_view_mode") || "chords", // "chords" | "nashville" | "lyrics"
    capo: Number(localStorage.getItem("doxa_cb_capo") || 0),
    notesStore: {},
    rehearsalOpen: false,
    rehearsalTimer: null
  };

  try {
    CB_STATE.notesStore = JSON.parse(localStorage.getItem("doxa_chart_notes_v1") || "{}");
  } catch (e) { CB_STATE.notesStore = {}; }

  const NASHVILLE_DEGREE_MAJOR = ["1", "b2", "2", "b3", "3", "4", "#4", "5", "b6", "6", "b7", "7"];
  const NASHVILLE_DEGREE_MINOR = ["1", "b2", "2", "b3", "3", "4", "#4", "5", "b6", "6", "b7", "7"];

  function parseRootAndMinor(keyStr) {
    if (!keyStr || keyStr === "-") return { rootIdx: 0, isMinor: false };
    const clean = String(keyStr).trim().split("/")[0].trim();
    const m = clean.match(/^([A-G][#b]?)(m(?!aj))?/i);
    if (!m) return { rootIdx: 0, isMinor: false };
    const root = m[1].charAt(0).toUpperCase() + (m[1].slice(1) || "");
    const idx = (typeof noteToIndex === "function") ? noteToIndex(root) : 0;
    return { rootIdx: idx >= 0 ? idx : 0, isMinor: !!m[2] };
  }

  function chordToNashville(token, effectiveKey) {
    if (!token) return token;
    const { rootIdx, isMinor } = parseRootAndMinor(effectiveKey);
    const scale = isMinor ? NASHVILLE_DEGREE_MINOR : NASHVILLE_DEGREE_MAJOR;
    return String(token).replace(/^([A-G][#b]?)(.*?)(\/[A-G][#b]?)?$/, (full, root, suffix, bass) => {
      const rIdx = (typeof noteToIndex === "function") ? noteToIndex(root) : -1;
      if (rIdx < 0) return full;
      const deg = scale[(rIdx - rootIdx + 12) % 12];
      let bassStr = "";
      if (bass) {
        const bIdx = (typeof noteToIndex === "function") ? noteToIndex(bass.slice(1)) : -1;
        if (bIdx >= 0) bassStr = "/" + scale[(bIdx - rootIdx + 12) % 12];
      }
      return deg + (suffix || "") + bassStr;
    });
  }

  function getSectionBadgeStyle(secLabel) {
    const s = String(secLabel || "").toLowerCase();
    if (/intro/.test(s)) return "bg-slate-800 border-slate-600 text-slate-200";
    if (/verso|parte/.test(s)) return "bg-blue-950/80 border-blue-500/50 text-blue-200";
    if (/pr[eé]/.test(s)) return "bg-purple-950/80 border-purple-500/50 text-purple-200";
    if (/refr|coro/.test(s)) return "bg-amber-500/20 border-amber-400/60 text-amber-300";
    if (/ponte|bridge/.test(s)) return "bg-rose-950/80 border-rose-500/50 text-rose-200";
    if (/solo|instr/.test(s)) return "bg-cyan-950/80 border-cyan-500/50 text-cyan-200";
    if (/final|fim/.test(s)) return "bg-emerald-950/80 border-emerald-500/50 text-emerald-200";
    return "bg-zinc-900 border-zinc-700 text-zinc-200";
  }

  function extractSectionsFromRawChord(rawText) {
    const decoded = (typeof decodeHtmlEntitiesClean === "function") ? decodeHtmlEntitiesClean(rawText) : String(rawText || "");
    const lines = decoded.replace(/\r\n/g, "\n").split("\n");
    const secs = [];
    const secRe = /^\s*(\[.*?\]|(?:intro|introdu[cç][aã]o|primeira\s+parte|segunda\s+parte|terceira\s+parte|verso\s*\d*|pr[eé]-?refr[aã]o|refr[aã]o(?:\s+final)?|coro|ponte(?:\s*\(.*?\))?|bridge|instrumental|solo|final|fim)\s*:?)/i;
    lines.forEach((ln, idx) => {
      const m = ln.trim().match(secRe);
      if (m) {
        const clean = m[1].replace(/[\[\]:]/g, "").trim();
        if (clean) secs.push({ label: clean, lineIdx: idx });
      }
    });
    return secs;
  }

  function getNotesForSong(songName) {
    const key = (typeof normalizeSongKey === "function") ? normalizeSongKey(songName || "") : String(songName || "").toLowerCase();
    return Array.isArray(CB_STATE.notesStore[key]) ? CB_STATE.notesStore[key] : [];
  }

  function saveNotesStore() {
    try { localStorage.setItem("doxa_chart_notes_v1", JSON.stringify(CB_STATE.notesStore)); } catch (e) {}
  }

  window.doxaChartAddNote = function (songName) {
    if (!songName) return;
    const inst = prompt("Instrumento ou Seção (ex: Teclado, Refrão, Bateria, Vocal):", "Geral");
    if (inst === null) return;
    const text = prompt(`Anotação para "${songName}" (${inst || "Geral"}):`, "");
    if (!text || !text.trim()) return;
    const key = (typeof normalizeSongKey === "function") ? normalizeSongKey(songName) : songName.toLowerCase();
    if (!Array.isArray(CB_STATE.notesStore[key])) CB_STATE.notesStore[key] = [];
    CB_STATE.notesStore[key].push({ id: Date.now(), tag: (inst || "Geral").trim(), text: text.trim() });
    saveNotesStore();
    window.doxaChartRefreshActiveViews();
  };

  window.doxaChartDeleteNote = function (songName, noteId) {
    const key = (typeof normalizeSongKey === "function") ? normalizeSongKey(songName) : songName.toLowerCase();
    if (!Array.isArray(CB_STATE.notesStore[key])) return;
    CB_STATE.notesStore[key] = CB_STATE.notesStore[key].filter(n => Number(n.id) !== Number(noteId));
    saveNotesStore();
    window.doxaChartRefreshActiveViews();
  };

  window.doxaChartSetViewMode = function (mode) {
    CB_STATE.viewMode = ["chords", "nashville", "lyrics"].includes(mode) ? mode : "chords";
    try { localStorage.setItem("doxa_cb_view_mode", CB_STATE.viewMode); } catch (e) {}
    window.doxaChartRefreshActiveViews();
  };

  window.doxaChartSetCapo = function (capoVal) {
    CB_STATE.capo = Math.max(0, Math.min(7, Number(capoVal) || 0));
    try { localStorage.setItem("doxa_cb_capo", String(CB_STATE.capo)); } catch (e) {}
    window.doxaChartRefreshActiveViews();
  };

  window.doxaChartScrollToSection = function (anchorId) {
    const el = document.getElementById(anchorId);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  // Destaca no Song Map a seção que o DOXA VS está tocando agora!
  window.doxaChartHighlightSection = function (secLabel) {
    const targetNorm = String(secLabel || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
    if (!targetNorm) return;
    document.querySelectorAll("[data-cb-sec-pill]").forEach(btn => {
      const pNorm = btn.getAttribute("data-cb-sec-pill") || "";
      const hit = pNorm === targetNorm || pNorm.includes(targetNorm) || targetNorm.includes(pNorm);
      btn.classList.toggle("ring-2", hit);
      btn.classList.toggle("ring-amber-400", hit);
      btn.classList.toggle("scale-105", hit);
    });
  };

  // Renderizador avançado ChartBuilder (suporta Cifra, Nashville, Capotraste, Só Letra e âncoras de Song Map)
  function renderChartBuilderBodyHtml(rawText, semitones, baseKey, anchorPrefix) {
    if (!rawText) return "";
    const decodedFull = (typeof decodeHtmlEntitiesClean === "function") ? decodeHtmlEntitiesClean(rawText) : String(rawText);
    const lines = String(decodedFull).replace(/\r\n/g, "\n").split("\n");
    const effectiveKey = (typeof transposeChordToken === "function") ? transposeChordToken(baseKey || "C", semitones || 0) : (baseKey || "C");
    const displayShift = (CB_STATE.viewMode === "chords" && CB_STATE.capo > 0) ? ((semitones || 0) - CB_STATE.capo) : (semitones || 0);
    const isNashville = CB_STATE.viewMode === "nashville";
    const isLyricsOnly = CB_STATE.viewMode === "lyrics";

    const formatChordsInSeg = (seg) => {
      return String(seg).replace(/([A-G][#b]?(?:m|maj|min|dim|aug|sus|add|M|\+|°|º)?(?:2|4|5|6|7|9|11|13|M|\+|-)*?(?:\([#b+-]?\d+(?:\/[#b+-]?\d+)*\))?(?:\/[A-G][#b]?)?)(?=\s|$|[)\],/|-])/g, (match) => {
        if (typeof isMusicalChordToken === "function" && !isMusicalChordToken(match)) return match;
        const tr = (typeof transposeChordToken === "function") ? transposeChordToken(match, isNashville ? (semitones || 0) : displayShift) : match;
        const finalTxt = isNashville ? chordToNashville(tr, effectiveKey) : tr;
        return `<strong class="${isNashville ? 'text-cyan-400' : 'text-red-500'} font-black">${finalTxt}</strong>`;
      });
    };

    let secCounter = 0;
    const secRe = /^(\s*(?:\[.*?\]|(?:intro|introdu[cç][aã]o|primeira\s+parte|segunda\s+parte|terceira\s+parte|verso\s*\d*|pr[eé]-?refr[aã]o|refr[aã]o(?:\s+final)?|coro|ponte(?:\s*\(.*?\))?|bridge|instrumental|solo|final|fim)\s*:?))(.*)$/i;

    return lines.map(line => {
      const cleanLine = line.replace(/[\u200B-\u200D\uFEFF]/g, "");
      let escaped = cleanLine.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

      if (secRe.test(escaped)) {
        const anchorId = `${anchorPrefix}_sec_${secCounter++}`;
        return escaped.replace(secRe, (_, sec, rest) => {
          const restOut = isLyricsOnly ? "" : formatChordsInSeg(rest);
          return `<span id="${anchorId}" class="block mt-3 mb-0.5"><strong class="text-emerald-400 font-extrabold uppercase">${sec}</strong>${restOut}</span>`;
        });
      }

      const plainNoTag = cleanLine.replace(/\{\{C:|\}\}/g, "");
      const isChordLn = (typeof isChordLine === "function") && isChordLine(plainNoTag);

      if (isLyricsOnly && isChordLn) return "";

      if (escaped.includes("{{C:")) {
        escaped = escaped.replace(/\{\{C:([\s\S]*?)\}\}/g, (_, inner) => {
          if (isLyricsOnly) return "";
          return formatChordsInSeg(inner);
        });
        if (isChordLn && !isLyricsOnly) escaped = formatChordsInSeg(escaped);
        return `<span class="block leading-snug">${escaped || "&nbsp;"}</span>`;
      }

      if (isChordLn) {
        return `<span class="block leading-tight">${formatChordsInSeg(escaped)}</span>`;
      }

      return `<span class="text-zinc-100 block leading-snug">${escaped || "&nbsp;"}</span>`;
    }).filter(x => x !== "").join("");
  }

  function buildChartBuilderToolbarHtml(songName, baseKey, semitones, rawText, anchorPrefix) {
    const effKey = (typeof transposeChordToken === "function") ? transposeChordToken(baseKey || "C", semitones || 0) : (baseKey || "C");
    const capoKey = (CB_STATE.capo > 0 && typeof transposeChordToken === "function")
      ? transposeChordToken(effKey, -CB_STATE.capo)
      : effKey;
    const secs = extractSectionsFromRawChord(rawText);
    const notes = getNotesForSong(songName);
    const safeSong = String(songName || "").replace(/'/g, "\\'");

    const modeBtn = (id, label) => {
      const act = CB_STATE.viewMode === id;
      return `<button type="button" onclick="window.doxaChartSetViewMode('${id}')" class="px-2.5 py-1 rounded-lg text-[11px] font-black transition ${act ? 'bg-amber-500 text-black' : 'bg-zinc-900 border border-zinc-700 text-zinc-300 hover:text-white'}">${label}</button>`;
    };

    const capoOpts = [0, 1, 2, 3, 4, 5, 6, 7].map(c =>
      `<option value="${c}" ${CB_STATE.capo === c ? "selected" : ""}>${c === 0 ? "Capo: 0" : `Capo ${c} (${typeof transposeChordToken === "function" ? transposeChordToken(effKey, -c) : effKey})`}</option>`
    ).join("");

    const songMapHtml = secs.length ? `
      <div class="flex items-center gap-1.5 overflow-x-auto custom-scroll pt-1.5 pb-1">
        <span class="text-[10px] font-black uppercase text-zinc-500 shrink-0 mr-0.5">Mapa:</span>
        ${secs.map((sc, i) => {
          const norm = sc.label.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
          return `<button type="button" data-cb-sec-pill="${norm}" onclick="window.doxaChartScrollToSection('${anchorPrefix}_sec_${i}')" class="px-2 py-0.5 rounded-md border text-[10px] font-extrabold shrink-0 transition ${getSectionBadgeStyle(sc.label)}">${sc.label}</button>`;
        }).join("")}
      </div>` : "";

    const notesHtml = notes.length ? `
      <div class="flex flex-wrap gap-1.5 pt-1.5">
        ${notes.map(n => `
          <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-200 text-[11px] font-bold">
            <strong class="text-amber-400 uppercase text-[10px]">[${n.tag.replace(/</g, "&lt;")}]</strong>
            <span>${n.text.replace(/</g, "&lt;")}</span>
            <button type="button" onclick="window.doxaChartDeleteNote('${safeSong}', ${n.id})" class="text-rose-400 hover:text-rose-200 ml-0.5">×</button>
          </span>`).join("")}
      </div>` : "";

    return `
      <div class="bg-zinc-950/90 border border-zinc-800 rounded-xl p-2.5 mb-3 space-y-1.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-1">
            ${modeBtn("chords", "🎸 Cifra")}
            ${modeBtn("nashville", "🔢 Nashville")}
            ${modeBtn("lyrics", "🎤 Só Letra")}
            <select onchange="window.doxaChartSetCapo(this.value)" class="ml-1 px-2 py-1 rounded-lg bg-zinc-900 border border-zinc-700 text-[11px] text-amber-300 font-bold" title="Modo Capotraste: mantém o Tom Real da banda e mostra as formas para o Capo">
              ${capoOpts}
            </select>
            ${CB_STATE.capo > 0 && CB_STATE.viewMode === "chords" ? `<span class="text-[10px] px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold">Real: ${effKey} | Formas: ${capoKey}</span>` : ""}
          </div>
          <button type="button" onclick="window.doxaChartAddNote('${safeSong}')" class="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 text-[11px] font-black">
            + Nota / Marcação
          </button>
        </div>
        ${songMapHtml}
        ${notesHtml}
      </div>`;
  }

  // ==========================================================================
  // REHEARSALMIX: MINI-PLAYER VS DENTRO DO PALCO AVULSO (ESTUDO COM STEMS)
  // ==========================================================================
  window.doxaToggleRehearsalMixInBankStage = async function () {
    const dock = document.getElementById("bank-stage-rehearsal-dock");
    if (!dock) return;
    CB_STATE.rehearsalOpen = !CB_STATE.rehearsalOpen;
    if (!CB_STATE.rehearsalOpen) {
      dock.classList.add("hidden");
      if (CB_STATE.rehearsalTimer) { clearInterval(CB_STATE.rehearsalTimer); CB_STATE.rehearsalTimer = null; }
      return;
    }
    dock.classList.remove("hidden");
    dock.innerHTML = `<div class="text-xs text-amber-300 text-center py-2"><i class="fa-solid fa-spinner fa-spin mr-1.5"></i>Buscando stems VS desta música...</div>`;

    if (typeof bankStageActiveSong === "undefined" || !bankStageActiveSong) return;
    if (typeof vsFolders !== "undefined" && vsFolders.length === 0 && typeof loadVsFolders === "function") {
      await loadVsFolders(false);
    }
    const ref = (typeof findBestFolderMatch === "function")
      ? findBestFolderMatch(bankStageActiveSong.musica, bankStageActiveSong.autor || "", vsFolders || [])
      : "";
    const fObj = (vsFolders || []).find(f => f.folderRef === ref);
    if (!fObj) {
      dock.innerHTML = `<div class="flex items-center justify-between text-xs text-slate-400"><span>Nenhuma pasta VS encontrada para "${bankStageActiveSong.musica}" no Google Drive.</span><button type="button" onclick="window.doxaToggleRehearsalMixInBankStage()" class="text-amber-300 font-bold">Fechar</button></div>`;
      return;
    }

    const ext = (typeof window.doxaVsGetExternalState === "function") ? window.doxaVsGetExternalState() : null;
    if (!ext || ext.folderRef !== fObj.folderRef) {
      await window.selectVsSongFolder(fObj.folderRef, fObj.nome);
    }
    renderRehearsalMixDock();
    if (CB_STATE.rehearsalTimer) clearInterval(CB_STATE.rehearsalTimer);
    CB_STATE.rehearsalTimer = setInterval(renderRehearsalMixDock, 500);
  };

  function renderRehearsalMixDock() {
    const dock = document.getElementById("bank-stage-rehearsal-dock");
    if (!dock || dock.classList.contains("hidden")) return;
    const ext = (typeof window.doxaVsGetExternalState === "function") ? window.doxaVsGetExternalState() : null;
    if (!ext) return;

    const groupsArr = Object.values(ext.groups || {}).filter(g => g.trackRefs && g.trackRefs.length > 0);
    const pills = groupsArr.map(g => `
      <div class="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-black border ${g.solo ? 'border-amber-400' : (g.muted ? 'border-rose-500/40 opacity-50' : 'border-slate-700')} text-[11px] shrink-0">
        <span class="font-bold text-white">${g.def.nome}</span>
        <button type="button" onclick="window.doxaVsToggleGroupMute('${g.def.id}')" class="px-1.5 py-0.5 rounded font-black text-[10px] ${g.muted ? 'bg-rose-600 text-white' : 'bg-slate-800 text-slate-300'}">M</button>
        <button type="button" onclick="window.doxaVsToggleGroupSolo('${g.def.id}')" class="px-1.5 py-0.5 rounded font-black text-[10px] ${g.solo ? 'bg-amber-400 text-black' : 'bg-slate-800 text-slate-300'}">S</button>
      </div>`).join("");

    dock.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <button type="button" onclick="window.toggleMasterVsPlay()" class="w-9 h-9 rounded-xl ${ext.isPlaying ? 'bg-emerald-500 text-black' : 'bg-amber-500 text-black'} font-black flex items-center justify-center shadow">
            <i class="fa-solid ${ext.isPlaying ? 'fa-pause' : 'fa-play'}"></i>
          </button>
          <button type="button" onclick="window.stopMasterVs()" class="w-8 h-8 rounded-xl bg-slate-800 text-white font-bold flex items-center justify-center">
            <i class="fa-solid fa-stop text-xs"></i>
          </button>
          <div class="text-xs">
            <span class="font-black text-amber-300 block leading-tight">🎧 RehearsalMix • ${ext.folderName}</span>
            <span class="font-mono text-[11px] text-slate-300">${formatSeconds(ext.currentSec)} / ${formatSeconds(ext.duration)} (${ext.loadedCount}/${ext.totalTracks} stems)</span>
          </div>
        </div>
        <div class="flex items-center gap-1.5 overflow-x-auto custom-scroll max-w-full py-0.5">
          ${pills}
          <button type="button" onclick="window.doxaToggleRehearsalMixInBankStage()" class="px-2 py-1 rounded-lg bg-slate-800 text-slate-400 hover:text-white text-xs font-bold shrink-0">✕</button>
        </div>
      </div>`;
  }

  // ==========================================================================
  // INTEGRAÇÃO AUTOMÁTICA NOS 3 LUGARES (PALCO AVULSO, MODO PALCO, DOXA VS)
  // ==========================================================================
  window.doxaChartRefreshActiveViews = function () {
    // 1. Palco Avulso (Banco)
    const bankModal = document.getElementById("bank-stage-modal");
    if (bankModal && !bankModal.classList.contains("hidden") && typeof renderBankStageChordContent === "function") {
      renderBankStageChordContent();
    }
    // 2. Modo Palco (Repertórios)
    if (typeof stageInteractiveActive === "object") {
      Object.keys(stageInteractiveActive).forEach(idx => {
        if (stageInteractiveActive[idx] && typeof renderInteractiveChordBox === "function") {
          renderInteractiveChordBox(Number(idx));
        }
      });
    }
    // 3. Sub-aba Cifra do DOXA VS
    if (typeof window.doxaVsChordShift === "function") {
      window.doxaVsChordShift(0);
    }
  };

  // Hook 1: Palco Avulso (Banco de Músicas)
  if (typeof ensureBankStageModalExists === "function") {
    const _origEnsureBankModalCb = ensureBankStageModalExists;
    ensureBankStageModalExists = function () {
      _origEnsureBankModalCb();
      const closeBtn = document.querySelector("#bank-stage-modal button[onclick='closeBankStageModal()']");
      if (closeBtn && !document.getElementById("btn-bank-stage-rehearsal")) {
        const btnR = document.createElement("button");
        btnR.type = "button";
        btnR.id = "btn-bank-stage-rehearsal";
        btnR.onclick = () => window.doxaToggleRehearsalMixInBankStage();
        btnR.className = "px-2.5 py-1.5 rounded-xl bg-purple-600/25 hover:bg-purple-600/40 border border-purple-500/40 text-purple-200 text-xs font-extrabold";
        btnR.innerHTML = `🎧 RehearsalMix`;
        closeBtn.insertAdjacentElement("beforebegin", btnR);
      }
      const modal = document.getElementById("bank-stage-modal");
      if (modal && !document.getElementById("bank-stage-rehearsal-dock")) {
        const dock = document.createElement("div");
        dock.id = "bank-stage-rehearsal-dock";
        dock.className = "hidden bg-zinc-950 border-t border-amber-500/40 px-4 py-2.5 shrink-0";
        modal.appendChild(dock);
      }
    };
  }

  if (typeof renderBankStageChordContent === "function") {
    const _origRenderBankChord = renderBankStageChordContent;
    renderBankStageChordContent = function () {
      const body = document.getElementById("bank-stage-body");
      if (!body || typeof bankStageActiveSong === "undefined" || !bankStageActiveSong) return _origRenderBankChord();
      const curTom = transposeChordToken(bankStageActiveSong.tom || "-", bankStageToneOffset);
      document.getElementById("bank-stage-tom-badge").textContent = `Tom: ${curTom}`;

      const toolbar = buildChartBuilderToolbarHtml(bankStageActiveSong.musica, bankStageActiveSong.tom || "C", bankStageToneOffset, bankStageRawText, "cb_bank");
      const htmlContent = renderChartBuilderBodyHtml(bankStageRawText, bankStageToneOffset, bankStageActiveSong.tom || "C", "cb_bank");
      body.innerHTML = `<div class="max-w-6xl mx-auto">${toolbar}<pre style="font-size:${stageFontSizePx + 1}px; ${stageTwoColumns ? 'column-count: 2; column-gap: 3rem;' : ''}" class="font-mono whitespace-pre-wrap select-text">${htmlContent}</pre></div>`;
    };
  }

  // Hook 2: Modo Palco (Repertórios)
  if (typeof renderInteractiveChordBox === "function") {
    const _origRenderIntBox = renderInteractiveChordBox;
    renderInteractiveChordBox = function (idx) {
      _origRenderIntBox(idx);
      const box = document.getElementById(`stage-chord-box-${idx}`);
      const pre = document.getElementById(`interactive-chord-pre-${idx}`);
      if (!box || !pre || !stageRawChordTexts[idx]) return;
      const sel = document.getElementById("palco-select-repertorio");
      const rep = repertorios.find(r => r.id === Number(sel?.value || selectedRepertorioId)) || findNextUpcomingRepertorio();
      const info = (rep && rep.itens && rep.itens[idx]) ? getResolvedSongDetails(rep.itens[idx]) : { musica: "Música", tom: "C" };
      const semitones = stageToneOffsets[idx] || 0;

      const existingTb = box.querySelector(".cb-inline-toolbar");
      if (existingTb) existingTb.remove();
      const tbWrap = document.createElement("div");
      tbWrap.className = "cb-inline-toolbar";
      tbWrap.innerHTML = buildChartBuilderToolbarHtml(info.musica, info.tom || "C", semitones, stageRawChordTexts[idx], `cb_stage_${idx}`);
      pre.insertAdjacentElement("beforebegin", tbWrap);
      pre.innerHTML = renderChartBuilderBodyHtml(stageRawChordTexts[idx], semitones, info.tom || "C", `cb_stage_${idx}`);

      const fsBody = document.getElementById("fullscreen-chord-modal-body");
      if (currentFullscreenSongIdx === idx && fsBody) {
        fsBody.innerHTML = `<div class="p-4 sm:p-8 max-w-6xl mx-auto">${tbWrap.innerHTML}<pre style="font-size:${stageFontSizePx + 2}px; ${stageTwoColumns ? 'column-count: 2; column-gap: 3rem;' : ''}" class="font-mono whitespace-pre-wrap">${pre.innerHTML}</pre></div>`;
      }
    };
  }

  // Hook 3: Sub-aba Cifra do DOXA VS
  if (typeof renderTransposedChordHtml === "function") {
    const _origRenderTransp = renderTransposedChordHtml;
    // Mantém renderTransposedChordHtml original intacto e injeta barra ChartBuilder no #vs-subview-cifra
    const _origVsSwitchSub = window.doxaVsSwitchSubTab;
    if (typeof _origVsSwitchSub === "function") {
      window.doxaVsSwitchSubTab = function (tab) {
        _origVsSwitchSub(tab);
        if (tab === "cifra") injectChartBuilderIntoVsChordTab();
      };
    }
    const _origVsShift = window.doxaVsChordShift;
    if (typeof _origVsShift === "function") {
      window.doxaVsChordShift = function (d) {
        _origVsShift(d);
        injectChartBuilderIntoVsChordTab();
      };
    }
  }

  function injectChartBuilderIntoVsChordTab() {
    const pre = document.getElementById("vs-chord-tab-pre");
    if (!pre) return;
    const ext = (typeof window.doxaVsGetExternalState === "function") ? window.doxaVsGetExternalState() : null;
    const songName = (ext && ext.folderName) ? ext.folderName : "";
    const tomLbl = document.getElementById("vs-chord-tom-lbl")?.textContent || "C";
    let holder = document.getElementById("vs-cb-toolbar-holder");
    if (!holder) {
      holder = document.createElement("div");
      holder.id = "vs-cb-toolbar-holder";
      pre.insertAdjacentElement("beforebegin", holder);
    }
    // Se a cifra já carregou, re-renderiza com ChartBuilder (Nashville / Capo / Só Letra / Song Map)
    const plainCheck = pre.textContent || "";
    if (plainCheck && !plainCheck.includes("Nenhuma cifra") && !plainCheck.includes("Carregando cifra")) {
      holder.innerHTML = buildChartBuilderToolbarHtml(songName, tomLbl === "Orig." ? "C" : tomLbl, 0, plainCheck, "cb_vs");
      if (CB_STATE.viewMode !== "chords" || CB_STATE.capo > 0) {
        pre.innerHTML = renderChartBuilderBodyHtml(plainCheck, 0, tomLbl === "Orig." ? "C" : tomLbl, "cb_vs");
      }
    }
  }

  // Fecha RehearsalMix timer se fechar o Palco Avulso
  if (typeof closeBankStageModal === "function") {
    const _origCloseBank = closeBankStageModal;
    closeBankStageModal = function () {
      CB_STATE.rehearsalOpen = false;
      if (CB_STATE.rehearsalTimer) { clearInterval(CB_STATE.rehearsalTimer); CB_STATE.rehearsalTimer = null; }
      document.getElementById("bank-stage-rehearsal-dock")?.classList.add("hidden");
      _origCloseBank();
    };
  }
})();
