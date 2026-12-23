    // =========================================================================================
    // CONFIGURAÇÕES ORIGINAIS DO SEU PROJETO DOXA:
    // =========================================================================================
    const URL_FIXA_DO_SCRIPT = "https://script.google.com/macros/s/AKfycbxHqR0nh7ngy0NhlKdqNq6lCrOCjV06mlQeXBoI5qXA1hwR4D8JBX1rj1NFQaBaVyyKzA/exec";
    const URL_PLANILHA_FORMULARIO = "https://docs.google.com/spreadsheets/d/1DiyYzGgMiCDM5b191tFreFjP_vAo0ROHEqxbiBGdNlQ/edit?usp=sharing";
    const LINK_FORMULARIO_PEDIDOS = "https://forms.gle/kAAm3QzmJBsVMM2G6";
    const ADMIN_PIN = "doxa";

    if (window.pdfjsLib) window.pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

    const isIOSDevice = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    let vsEngineMode = isIOSDevice ? "IOS_MIX" : "REALTIME";

    let scriptUrl = (URL_FIXA_DO_SCRIPT && URL_FIXA_DO_SCRIPT.startsWith("http")) ? URL_FIXA_DO_SCRIPT.trim() : (localStorage.getItem("doxa_script_url") || "");
    let formSheetUrl = (URL_PLANILHA_FORMULARIO && URL_PLANILHA_FORMULARIO.startsWith("http")) ? URL_PLANILHA_FORMULARIO.trim() : (localStorage.getItem("doxa_form_sheet_url") || "");
    let fixedFolderUrl = "", songs = [], repertorios = [], sheetConstants = { categorias: [] };
    let isAdmin = false, draftRepertorioItems = [], editingOriginalRepMeta = null;
    let calendarCurrentDate = new Date(), selectedRepertorioId = null, reaperTargetPayload = null;
    let currentWhatsAppRepId = null, currentWhatsAppMode = "equipe", allStageChordsVisible = true, currentPage = 1, pageSize = 40;
    let offlineSavedChordKeys = new Set(), offlineSavedVsRefs = new Set(), shortUrlCache = {};

    function downloadGeneratedPwaIcon() {
      if (!window.__DOXA_ICON_PNG__) return;
      const a = document.createElement("a"); a.href = window.__DOXA_ICON_PNG__; a.download = "icon-512.png"; a.click();
    }

    // INDEXEDDB OFFLINE
    const DB_NAME = "DoxaOfflineDB_v1";
    let dbPromise = null;
    function openDoxaDB() {
      if (dbPromise) return dbPromise;
      dbPromise = new Promise((res, rej) => {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          ["catalog", "chords", "vsTracks"].forEach(s => { if (!db.objectStoreNames.contains(s)) db.createObjectStore(s); });
        };
        req.onsuccess = (e) => res(e.target.result);
        req.onerror = (e) => rej(e.target.error);
      });
      return dbPromise;
    }
    async function dbPut(store, key, val) { try { const db = await openDoxaDB(); return new Promise(r => { const tx = db.transaction(store, "readwrite"); tx.objectStore(store).put(val, key); tx.oncomplete = () => r(true); tx.onerror = () => r(false); }); } catch (e) { return false; } }
    async function dbGet(store, key) { try { const db = await openDoxaDB(); return new Promise(r => { const req = db.transaction(store, "readonly").objectStore(store).get(key); req.onsuccess = () => r(req.result || null); req.onerror = () => r(null); }); } catch (e) { return null; } }
    async function dbGetAllKeys(store) { try { const db = await openDoxaDB(); return new Promise(r => { const req = db.transaction(store, "readonly").objectStore(store).getAllKeys(); req.onsuccess = () => r(req.result || []); req.onerror = () => r([]); }); } catch (e) { return []; } }
    async function dbClearStore(store) { try { const db = await openDoxaDB(); return new Promise(r => { const tx = db.transaction(store, "readwrite"); tx.objectStore(store).clear(); tx.oncomplete = () => r(true); }); } catch (e) { return false; } }

    async function refreshOfflineKeysCache() {
      offlineSavedChordKeys = new Set(await dbGetAllKeys("chords"));
      offlineSavedVsRefs = new Set(await dbGetAllKeys("vsTracks"));
      const b = document.getElementById("drawer-offline-count");
      if (b) b.textContent = `${offlineSavedChordKeys.size} cifras`;
    }

    async function openOfflineManagerModal() {
      await refreshOfflineKeysCache();
      document.getElementById("offline-stats-box").innerHTML = `
        <div class="flex justify-between py-1 border-b border-slate-700"><span>Catálogo:</span><strong class="text-emerald-400">${songs.length} músicas</strong></div>
        <div class="flex justify-between py-1 border-b border-slate-700"><span>Cifras PDF Salvas:</span><strong class="text-teal-300">${offlineSavedChordKeys.size} cifras</strong></div>
        <div class="flex justify-between py-1"><span>Faixas VS Salvas:</span><strong class="text-purple-300">${offlineSavedVsRefs.size} faixas</strong></div>`;
      document.getElementById("offline-modal").classList.remove("hidden"); document.getElementById("offline-modal").classList.add("flex");
    }
    function closeOfflineManagerModal() { document.getElementById("offline-modal").classList.add("hidden"); document.getElementById("offline-modal").classList.remove("flex"); }
    async function clearAllOfflineData() { await dbClearStore("chords"); await dbClearStore("vsTracks"); await refreshOfflineKeysCache(); openOfflineManagerModal(); renderPalco(); }

    // DOWNLOAD INDIVIDUAL DE CADA CIFRA
    async function baixarCifraIndividual(musica, autor, fileId, viewUrl) {
      const toast = document.getElementById("single-download-toast");
      const icon = document.getElementById("single-download-icon");
      const text = document.getElementById("single-download-text");
      toast.classList.remove("hidden");
      icon.className = "fa-solid fa-spinner fa-spin text-emerald-400 text-base";
      text.textContent = `A preparar PDF: ${musica}...`;
      try {
        const key = normalizeSongKey(musica);
        let pdfBase64 = await dbGet("chords", key);
        if (!pdfBase64 && navigator.onLine && scriptUrl) {
          const itemPayload = [{ musica, autor: autor || "", fileId: fileId || "", cifraDoxa: viewUrl || "" }];
          const res = await fetch(`${scriptUrl}?action=obterPdfsRepertorio&itens=${encodeURIComponent(JSON.stringify(itemPayload))}`);
          const data = await res.json();
          if (data && data.arquivos && data.arquivos[0] && data.arquivos[0].pdfBase64) {
            pdfBase64 = data.arquivos[0].pdfBase64;
            await dbPut("chords", key, pdfBase64);
            await refreshOfflineKeysCache();
          }
        }
        if (pdfBase64) {
          const blob = new Blob([base64ToUint8Array(pdfBase64)], { type: "application/pdf" });
          const link = document.createElement("a");
          link.href = URL.createObjectURL(blob);
          link.download = `Cifra - ${musica.replace(/[\\/:*?"<>|]/g, "")}.pdf`;
          link.click();
          icon.className = "fa-solid fa-circle-check text-emerald-400 text-base";
          text.textContent = `Transferido: ${musica}.pdf`;
          setTimeout(() => toast.classList.add("hidden"), 2200);
          return;
        }
        if (fileId) window.open(`https://drive.google.com/uc?export=download&id=${fileId}`, "_blank");
        else if (viewUrl) window.open(viewUrl, "_blank");
        toast.classList.add("hidden");
      } catch (e) {
        if (fileId) window.open(`https://drive.google.com/uc?export=download&id=${fileId}`, "_blank");
        toast.classList.add("hidden");
      }
    }

    function openSideDrawer() { if (typeof window.sortSideDrawerMenuAlphabetically === "function") window.sortSideDrawerMenuAlphabetically(); document.getElementById("drawer-backdrop").classList.remove("hidden"); document.getElementById("side-drawer").classList.remove("-translate-x-full"); }
    function closeSideDrawer() { document.getElementById("drawer-backdrop").classList.add("hidden"); document.getElementById("side-drawer").classList.add("-translate-x-full"); }
    function switchTabFromDrawer(tab) { closeSideDrawer(); switchTab(tab); }

    // ============================================================================
    // 1. MOTOR VS HÍBRIDO:
    //    - PC / ANDROID: MIXER TURBO EM PARALELO (<audio> + ChannelMerger L/R, 0 espera)
    //    - IPHONE / IOS: ESCUTA ISOLADA INSTANTÂNEA + MIX UNIFICADO EM 1 FICHEIRO WAV
    // ============================================================================
    let vsFolders = [], selectedVsFolderRef = "", selectedVsFolderName = "", activeVsTracks = [], vsTracksState = {};
    let vsAudioCtx = null, vsMasterMerger = null;
    let vsIsPlaying = false, vsMaxDuration = 0, vsPlaybackRate = 1, vsProgressTimer = null;
    let vsBlobCache = {}, iosCurrentBlobUrl = null;

    function setVsEngineMode(mode) {
      stopMasterVs();
      const iosAudio = document.getElementById("ios-native-audio");
      if (iosAudio) iosAudio.pause();
      vsEngineMode = mode;
      const isIosMode = mode === "IOS_MIX";
      const btnIos = document.getElementById("btn-engine-ios"), btnRt = document.getElementById("btn-engine-rt");
      if (btnIos) btnIos.className = isIosMode ? "px-2.5 py-1.5 rounded-lg font-bold bg-emerald-600 text-white shadow" : "px-2.5 py-1.5 rounded-lg font-bold text-slate-400 hover:text-white";
      if (btnRt) btnRt.className = !isIosMode ? "px-2.5 py-1.5 rounded-lg font-bold bg-purple-600 text-white shadow" : "px-2.5 py-1.5 rounded-lg font-bold text-slate-400 hover:text-white";
      document.getElementById("vs-mode-badge").textContent = isIosMode ? "Modo iPhone" : "Mixer Turbo";
      document.getElementById("vs-ios-panel")?.classList.toggle("hidden", !isIosMode);
      document.getElementById("vs-realtime-panel")?.classList.toggle("hidden", isIosMode);
      renderVsTracksChannels();
    }

    function ensureAudioContext() {
      if (!vsAudioCtx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          vsAudioCtx = new AudioCtx();
          vsMasterMerger = vsAudioCtx.createChannelMerger(2);
          vsMasterMerger.connect(vsAudioCtx.destination);
        }
      }
      if (vsAudioCtx && vsAudioCtx.state === "suspended") { vsAudioCtx.resume().catch(() => {}); }
      return vsAudioCtx;
    }

    async function fetchTrackCachedOrNetwork(audioRef, persistOffline = false) {
      let cached = await dbGet("vsTracks", audioRef);
      if (!cached) {
        const res = await fetch(`${scriptUrl}?action=obterAudioVsBase64&audioRef=${encodeURIComponent(audioRef)}`);
        const data = await res.json();
        if (!data || data.status !== "ok" || !data.base64) throw new Error((data && data.message) || "Erro");
        cached = { base64: data.base64, mimeType: data.mimeType || "audio/mpeg" };
        if (persistOffline) {
          await dbPut("vsTracks", audioRef, cached);
          offlineSavedVsRefs.add(audioRef);
        }
      } else if (persistOffline) {
        offlineSavedVsRefs.add(audioRef);
      }
      return cached;
    }

    async function saveCurrentVsFolderOffline() {
      if (activeVsTracks.length === 0) return;
      const wrap = document.getElementById("vs-loading-bar-wrap"), bar = document.getElementById("vs-loading-bar"), txt = document.getElementById("vs-loading-text"), pct = document.getElementById("vs-loading-percent");
      wrap.classList.remove("hidden"); bar.style.width = "10%";
      let done = 0; const total = activeVsTracks.length;
      txt.textContent = `Guardando ${total} faixas na memória offline...`;
      await Promise.all(activeVsTracks.map(async (t) => {
        try {
          await fetchTrackCachedOrNetwork(t.audioRef, true);
          if (vsTracksState[t.audioRef]) vsTracksState[t.audioRef].savedOffline = true;
        } catch (e) {}
        done++;
        bar.style.width = `${Math.round((done / total) * 100)}%`;
        pct.textContent = `${done}/${total}`;
      }));
      await refreshOfflineKeysCache();
      renderVsTracksChannels();
      txt.textContent = "Todas as faixas guardadas offline!";
      setTimeout(() => wrap.classList.add("hidden"), 900);
    }

    function setTrackIndividualPan(audioRef, panVal) {
      const st = vsTracksState[audioRef];
      if (!st) return;
      st.pan = panVal; applySoloMuteVolumes(); renderVsTracksChannels();
    }

    function applyVsPanPreset(preset) {
      activeVsTracks.forEach(t => {
        const st = vsTracksState[t.audioRef];
        if (!st) return;
        st.pan = preset === "ALL_CENTER" ? "C" : ((t.categoria === "Click" || t.categoria === "Guia") ? "L" : "R");
      });
      applySoloMuteVolumes(); renderVsTracksChannels();
    }

    async function loadVsFolders(forceRefresh = false) {
      if (vsFolders.length > 0 && !forceRefresh) { renderVsFoldersList(); return; }
      const listEl = document.getElementById("vs-folders-list");
      const icon = document.getElementById("vs-refresh-icon");
      if (icon) icon.classList.add("fa-spin");
      const cached = await dbGet("catalog", "vsFolders");
      if (cached && cached.length > 0 && !forceRefresh) {
        vsFolders = cached.sort((a, b) => String(a.nome || "").localeCompare(String(b.nome || ""), "pt-BR", { sensitivity: "base", numeric: true })); document.getElementById("vs-folders-count").textContent = vsFolders.length; renderVsFoldersList();
      } else listEl.innerHTML = `<div class="text-center py-6 text-xs text-slate-400">A carregar pastas...</div>`;
      if (!navigator.onLine || !scriptUrl) { if (icon) icon.classList.remove("fa-spin"); return; }
      try {
        const res = await fetch(`${scriptUrl}?action=listarPastasVs&t=${Date.now()}`);
        const data = await res.json();
        if (data && data.status === "ok" && Array.isArray(data.pastas)) {
          vsFolders = data.pastas.sort((a, b) => String(a.nome || "").localeCompare(String(b.nome || ""), "pt-BR", { sensitivity: "base", numeric: true })); await dbPut("catalog", "vsFolders", vsFolders);
          document.getElementById("vs-folders-count").textContent = vsFolders.length;
          const _bVs = document.getElementById("badge-total-vs"); if (_bVs) _bVs.textContent = vsFolders.length;
          const _dVs = document.getElementById("drawer-badge-vs"); if (_dVs) _dVs.textContent = vsFolders.length;
          renderVsFoldersList();
        }
      } catch (e) {
        console.error("Erro ao sincronizar planilha DOXA:", e);
        if (songs.length === 0) {
          const b = document.getElementById("status-badge"), lp = document.getElementById("landing-status-pill");
          if (b) b.textContent = "Falha ao sincronizar (verifique internet)";
          if (lp) lp.innerHTML = `<i class="fa-solid fa-triangle-exclamation mr-1 text-amber-400"></i>Toque para entrar (sem sync)`;
        }
      } finally { if (icon) icon.classList.remove("fa-spin"); }
    }

    function renderVsFoldersList() {
      const q = (document.getElementById("vs-search-input").value || "").toLowerCase().trim();
      const filtered = vsFolders.filter(f => !q || f.nome.toLowerCase().includes(q));
      document.getElementById("vs-folders-list").innerHTML = filtered.map(f => {
        const active = f.folderRef === selectedVsFolderRef;
        return `<button onclick="selectVsSongFolder('${f.folderRef}', '${f.nome.replace(/'/g, "\\'")}')" class="w-full text-left px-3.5 py-2.5 rounded-xl border transition flex items-center justify-between gap-2 ${active ? "bg-purple-600/25 border-purple-500 text-white font-bold" : "bg-slate-800/60 border-slate-800 text-slate-300 hover:bg-slate-800"}"><span class="truncate text-xs sm:text-sm">${f.nome}</span><i class="fa-solid fa-chevron-right text-[10px]"></i></button>`;
      }).join("");
    }

    async function selectVsSongFolder(folderRef, folderName) {
      stopMasterVs(); clearVsAudioPlayers();
      selectedVsFolderRef = folderRef; selectedVsFolderName = folderName;
      renderVsFoldersList();
      document.getElementById("vs-mixer-empty").classList.add("hidden");
      document.getElementById("vs-mixer-container").classList.remove("hidden");
      document.getElementById("ios-player-wrap")?.classList.add("hidden");
      document.getElementById("vs-active-song-title").textContent = folderName;

      const driveBtn = document.getElementById("btn-open-drive-folder");
      if (folderRef && folderRef.length >= 15) {
        driveBtn.href = `https://drive.google.com/drive/folders/${folderRef}`;
        driveBtn.classList.remove("hidden"); driveBtn.classList.add("inline-flex");
      }

      setVsEngineMode(vsEngineMode);
      if (document.getElementById("vs-tracks-list")) document.getElementById("vs-tracks-list").innerHTML = `<div class="text-center py-8 text-xs text-slate-400">A ler faixas de <strong>${folderName}</strong>...</div>`;
      try {
        let faixasData = await dbGet("catalog", "vsFolder_" + folderRef);
        if (navigator.onLine && scriptUrl) {
          const res = await fetch(`${scriptUrl}?action=listarFaixasVs&folderRef=${encodeURIComponent(folderRef)}`);
          const data = await res.json();
          if (data && data.status === "ok") { faixasData = data; await dbPut("catalog", "vsFolder_" + folderRef, data); }
        }
        if (faixasData && Array.isArray(faixasData.faixas)) {
          activeVsTracks = faixasData.faixas.filter(t => !t.isMidi && !/\.(mid|midi)$/i.test(t.nomeArquivo || "") && t.categoria !== "Automação MIDI");
          await refreshOfflineKeysCache();
          activeVsTracks.forEach(t => {
            const defPan = (t.categoria === "Click" || t.categoria === "Guia") ? "L" : "R";
            vsTracksState[t.audioRef] = { htmlAudio: null, gainL: null, gainR: null, pan: defPan, volume: 1, muted: false, solo: false, loaded: false, loading: false, error: "", savedOffline: offlineSavedVsRefs.has(t.audioRef) };
          });
          renderVsTracksChannels(); updateVsLoadedStatus();
        }
      } catch (e) {}
    }

    function renderVsTracksChannels() {
      const anySolo = Object.values(vsTracksState).some(p => p.solo);
      const isIosMode = vsEngineMode === "IOS_MIX";
      if (document.getElementById("vs-tracks-list")) document.getElementById("vs-tracks-list").innerHTML = activeVsTracks.map(t => {
        const st = vsTracksState[t.audioRef] || { volume: 1, pan: "C", muted: false, solo: false, loaded: false, loading: false, error: "", savedOffline: false };
        const effMuted = st.muted || (anySolo && !st.solo);
        const safeName = String(t.nomeFaixa).replace(/'/g, "\\'");
        return `
          <div class="bg-slate-800/75 border ${st.loaded ? 'border-purple-500/50' : 'border-slate-800'} rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 transition ${effMuted ? 'opacity-50' : ''}">
            <div class="flex items-center gap-2.5 min-w-[140px] flex-1">
              <div class="w-8 h-8 rounded-lg bg-slate-900 border border-slate-700 flex items-center justify-center text-purple-300 shrink-0"><i class="fa-solid ${t.icone}"></i></div>
              <div class="min-w-0">
                <div class="flex items-center gap-1.5">
                  <span class="text-xs sm:text-sm font-bold text-white truncate">${t.nomeFaixa}</span>
                  ${st.savedOffline ? `<span class="text-[10px] px-1.5 py-0.5 rounded bg-teal-500/20 text-teal-300 font-bold">Offline</span>` : ""}
                </div>
                <div class="text-[11px] text-slate-400">
                  <span>Saída: <strong class="text-purple-300">${st.pan}</strong></span>
                  ${st.loading ? `<span class="text-amber-300 ml-2"><i class="fa-solid fa-spinner fa-spin mr-1"></i>Baixando...</span>` : ""}
                  ${(!isIosMode && st.loaded) ? `<span class="text-emerald-400 ml-2">✓ Pronta</span>` : ""}
                  ${st.error ? `<span class="text-rose-400 ml-2">${st.error}</span>` : ""}
                </div>
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-1.5">
              ${isIosMode
                ? `<button type="button" onclick="playIsolatedTrackOnIos('${t.audioRef}', '${safeName}')" class="px-2.5 py-1.5 rounded-lg bg-emerald-600/25 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/40 text-[11px] font-bold">▶️ Só Esta</button>`
                : (!st.loaded ? `<button onclick="loadSingleVsTrackTurbo('${t.audioRef}', true)" ${st.loading ? "disabled" : ""} class="px-2.5 py-1.5 rounded-lg bg-purple-600 text-white text-xs font-bold">+ Mixer</button>` : "")
              }
              <div class="flex items-center bg-slate-900 p-0.5 rounded-lg border border-slate-700">
                <button type="button" onclick="setTrackIndividualPan('${t.audioRef}', 'L')" class="w-7 h-7 rounded font-black text-[11px] ${st.pan === 'L' ? 'bg-amber-500 text-black' : 'text-slate-400'}">L</button>
                <button type="button" onclick="setTrackIndividualPan('${t.audioRef}', 'C')" class="w-7 h-7 rounded font-black text-[11px] ${st.pan === 'C' ? 'bg-purple-600 text-white' : 'text-slate-400'}">C</button>
                <button type="button" onclick="setTrackIndividualPan('${t.audioRef}', 'R')" class="w-7 h-7 rounded font-black text-[11px] ${st.pan === 'R' ? 'bg-cyan-500 text-black' : 'text-slate-400'}">R</button>
              </div>
              <button onclick="toggleVsTrackMute('${t.audioRef}')" class="w-8 h-8 rounded-lg font-black text-xs border ${st.muted ? "bg-rose-600 text-white border-rose-400" : "bg-slate-900 text-slate-300 border-slate-700"}">M</button>
              <button onclick="toggleVsTrackSolo('${t.audioRef}')" class="w-8 h-8 rounded-lg font-black text-xs border ${st.solo ? "bg-amber-400 text-black border-amber-300" : "bg-slate-900 text-slate-300 border-slate-700"}">S</button>
              <input type="range" min="0" max="1" step="0.02" value="${st.volume}" oninput="changeVsTrackVolume('${t.audioRef}', this.value)" class="w-16 sm:w-20 h-1.5 cursor-pointer" />
            </div>
          </div>`;
      }).join("");
    }

    // --- A) MOTOR TURBO PARALELO (PC / ANDROID) ---
    async function loadSingleVsTrackTurbo(audioRef, updateUiAfter = true) {
      ensureAudioContext();
      const st = vsTracksState[audioRef];
      if (!st || st.loading || st.loaded) return;
      st.loading = true; st.error = "";
      if (updateUiAfter) renderVsTracksChannels();
      try {
        let blobUrl = vsBlobCache[audioRef];
        if (!blobUrl) {
          const cachedAudio = await fetchTrackCachedOrNetwork(audioRef, false);
          blobUrl = URL.createObjectURL(new Blob([base64ToUint8Array(cachedAudio.base64)], { type: cachedAudio.mimeType }));
          vsBlobCache[audioRef] = blobUrl;
        }
        if (!st.htmlAudio) {
          const audio = new Audio();
          audio.preload = "auto"; audio.playsInline = true; audio.src = blobUrl; audio.playbackRate = vsPlaybackRate;
          audio.onloadedmetadata = () => {
            if (audio.duration && audio.duration > vsMaxDuration) {
              vsMaxDuration = audio.duration;
              document.getElementById("vs-total-duration").textContent = formatSeconds(vsMaxDuration);
            }
          };
          st.htmlAudio = audio;
          if (vsAudioCtx && vsMasterMerger && typeof vsAudioCtx.createMediaElementSource === "function") {
            try {
              const source = vsAudioCtx.createMediaElementSource(audio);
              const gL = vsAudioCtx.createGain(), gR = vsAudioCtx.createGain();
              try { gL.channelCount = 1; gL.channelCountMode = "explicit"; gR.channelCount = 1; gR.channelCountMode = "explicit"; } catch (e) {}
              source.connect(gL); source.connect(gR);
              gL.connect(vsMasterMerger, 0, 0); gR.connect(vsMasterMerger, 0, 1);
              st.gainL = gL; st.gainR = gR;
            } catch (eNode) {}
          }
        }
        st.loaded = true; st.loading = false;
        applySoloMuteVolumes();
        if (vsIsPlaying) {
          const leader = getLoadedHtmlAudios()[0];
          st.htmlAudio.currentTime = leader ? leader.currentTime : 0;
          st.htmlAudio.play().catch(() => {});
        }
        if (updateUiAfter) { updateVsLoadedStatus(); renderVsTracksChannels(); }
      } catch (e) {
        st.loading = false; st.error = "Falha";
        if (updateUiAfter) renderVsTracksChannels();
      }
    }

    async function loadAllVsTracksTurbo(autoPlayWhenReady = false) {
      ensureAudioContext();
      const wrap = document.getElementById("vs-loading-bar-wrap"), bar = document.getElementById("vs-loading-bar"), txt = document.getElementById("vs-loading-text"), pct = document.getElementById("vs-loading-percent");
      wrap.classList.remove("hidden");
      const pending = activeVsTracks.filter(t => !t.isMidi && !/\.(mid|midi)$/i.test(t.nomeArquivo || "") && !vsTracksState[t.audioRef].loaded);
      const total = pending.length; let done = 0;
      if (total > 0) {
        bar.style.width = "15%"; pct.textContent = `0/${total}`;
        txt.innerHTML = `<i class="fa-solid fa-bolt text-amber-400 mr-1.5"></i>Baixando ${total} faixas em paralelo (Turbo)...`;
        await Promise.all(pending.map(async (t) => {
          await loadSingleVsTrackTurbo(t.audioRef, false);
          done++;
          bar.style.width = `${Math.round((done / total) * 100)}%`;
          pct.textContent = `${done}/${total}`;
          renderVsTracksChannels();
        }));
      }
      updateVsLoadedStatus(); renderVsTracksChannels();
      wrap.classList.add("hidden");
      if (autoPlayWhenReady && !vsIsPlaying) toggleMasterVsPlay();
    }

    function getLoadedHtmlAudios() { return Object.values(vsTracksState).filter(s => s.loaded && s.htmlAudio).map(s => s.htmlAudio); }

    async function toggleMasterVsPlay() {
      ensureAudioContext();
      const audios = getLoadedHtmlAudios();
      if (audios.length === 0 && activeVsTracks.length > 0) { await loadAllVsTracksTurbo(true); return; }
      if (audios.length === 0) return;
      const icon = document.getElementById("icon-vs-master-play");
      if (vsIsPlaying) {
        audios.forEach(a => a.pause());
        vsIsPlaying = false; icon.className = "fa-solid fa-play";
        if (vsProgressTimer) clearInterval(vsProgressTimer);
      } else {
        const refTime = audios[0].currentTime || 0;
        audios.forEach(a => {
          try { if (Math.abs(a.currentTime - refTime) > 0.04) a.currentTime = refTime; } catch (e) {}
          a.playbackRate = vsPlaybackRate;
        });
        await Promise.all(audios.map(a => a.play().catch(() => {})));
        vsIsPlaying = true; icon.className = "fa-solid fa-pause";
        startVsProgressLoop();
      }
    }

    function stopMasterVs() {
      getLoadedHtmlAudios().forEach(a => { a.pause(); try { a.currentTime = 0; } catch (e) {} });
      vsIsPlaying = false;
      const ic = document.getElementById("icon-vs-master-play"); if (ic) ic.className = "fa-solid fa-play";
      document.getElementById("vs-current-time").textContent = "00:00";
      document.getElementById("vs-master-seek").value = 0;
      if (vsProgressTimer) clearInterval(vsProgressTimer);
    }

    function seekMasterVs(pct) {
      const audios = getLoadedHtmlAudios();
      if (audios.length === 0) return;
      const dur = vsMaxDuration || audios[0].duration || 0;
      if (!dur) return;
      const t = (Number(pct) / 100) * dur;
      audios.forEach(a => { try { a.currentTime = t; } catch (e) {} });
      document.getElementById("vs-current-time").textContent = formatSeconds(t);
    }

    function applySoloMuteVolumes() {
      const states = Object.values(vsTracksState), anySolo = states.some(s => s.solo);
      states.forEach(st => {
        if (!st.htmlAudio) return;
        const gain = (st.muted || (anySolo && !st.solo)) ? 0 : st.volume;
        if (st.gainL && st.gainR && vsAudioCtx) {
          st.htmlAudio.volume = 1;
          st.gainL.gain.setTargetAtTime((st.pan === "L" || st.pan === "C") ? gain : 0, vsAudioCtx.currentTime, 0.012);
          st.gainR.gain.setTargetAtTime((st.pan === "R" || st.pan === "C") ? gain : 0, vsAudioCtx.currentTime, 0.012);
        } else {
          st.htmlAudio.volume = Math.min(1, Math.max(0, gain));
        }
      });
    }

    // --- B) MODO IPHONE (ESCUTA ISOLADA + MIX UNIFICADO EM 1 FICHEIRO WAV) ---
    async function playIsolatedTrackOnIos(audioRef, trackName) {
      stopMasterVs();
      const wrap = document.getElementById("vs-loading-bar-wrap"), txt = document.getElementById("vs-loading-text"), bar = document.getElementById("vs-loading-bar");
      wrap.classList.remove("hidden"); bar.style.width = "45%";
      txt.textContent = `Abrindo faixa isolada: ${trackName}...`;
      try {
        const raw = await fetchTrackCachedOrNetwork(audioRef, true);
        if (vsTracksState[audioRef]) vsTracksState[audioRef].savedOffline = true;
        bar.style.width = "100%";
        if (iosCurrentBlobUrl) URL.revokeObjectURL(iosCurrentBlobUrl);
        iosCurrentBlobUrl = URL.createObjectURL(new Blob([base64ToUint8Array(raw.base64)], { type: raw.mimeType || "audio/mpeg" }));
        const player = document.getElementById("ios-native-audio");
        document.getElementById("ios-player-wrap")?.classList.remove("hidden");
        if (document.getElementById("ios-player-label")) document.getElementById("ios-player-label").textContent = `🎧 Isolada: ${trackName}`;
        player.src = iosCurrentBlobUrl;
        player.play().catch(() => {});
        renderVsTracksChannels();
      } catch (e) {
        alert("Não foi possível carregar esta faixa.");
      } finally {
        setTimeout(() => wrap.classList.add("hidden"), 400);
      }
    }

    function setIosNativeRate(rate) { const p = document.getElementById("ios-native-audio"); if (p) p.playbackRate = rate; }

    function decodeBufferCrossBrowser(ctx, ab) {
      return new Promise((res, rej) => {
        try { const p = ctx.decodeAudioData(ab, d => res(d), e => rej(e)); if (p && p.catch) p.catch(rej); } catch (e) { rej(e); }
      });
    }

    function encodeStereoWav16(mixL, mixR, sampleRate) {
      const frames = mixL.length, dataSize = frames * 4;
      const buf = new ArrayBuffer(44 + dataSize), view = new DataView(buf);
      const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
      writeStr(0, "RIFF"); view.setUint32(4, 36 + dataSize, true); writeStr(8, "WAVE");
      writeStr(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 2, true);
      view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 4, true); view.setUint16(32, 4, true); view.setUint16(34, 16, true);
      writeStr(36, "data"); view.setUint32(40, dataSize, true);
      const pcm = new Int16Array(buf, 44);
      for (let i = 0; i < frames; i++) {
        const l = Math.max(-1, Math.min(1, mixL[i])), r = Math.max(-1, Math.min(1, mixR[i]));
        pcm[i * 2] = l < 0 ? l * 32768 : l * 32767;
        pcm[i * 2 + 1] = r < 0 ? r * 32768 : r * 32767;
      }
      return new Blob([buf], { type: "audio/wav" });
    }

    async function generateIosSingleMix() {
      const anySolo = Object.values(vsTracksState).some(s => s.solo);
      const selectedTracks = activeVsTracks.filter(t => {
        if (t.isMidi || /\.(mid|midi)$/i.test(t.nomeArquivo || "")) return false;
        const st = vsTracksState[t.audioRef];
        return st && !st.muted && (!anySolo || st.solo) && st.volume > 0;
      });
      if (selectedTracks.length === 0) return;

      const btn = document.getElementById("btn-generate-ios-mix");
      const wrap = document.getElementById("vs-loading-bar-wrap"), bar = document.getElementById("vs-loading-bar"), txt = document.getElementById("vs-loading-text"), pct = document.getElementById("vs-loading-percent");
      btn.disabled = true; wrap.classList.remove("hidden"); bar.style.width = "8%";

      try {
        // Etapa 1: Descarrega faixas em falta em lotes rápidos de 3 diretamente para o IndexedDB (sem reter na RAM)
        const uncached = selectedTracks.filter(t => !offlineSavedVsRefs.has(t.audioRef));
        for (let b = 0; b < uncached.length; b += 3) {
          const chunk = uncached.slice(b, b + 3);
          txt.textContent = `Baixando faixas (${Math.min(b + 3, uncached.length)}/${uncached.length})...`;
          await Promise.all(chunk.map(async (t) => {
            await fetchTrackCachedOrNetwork(t.audioRef, true);
            if (vsTracksState[t.audioRef]) vsTracksState[t.audioRef].savedOffline = true;
          }));
        }
        renderVsTracksChannels();

        // Etapa 2: Soma 1 faixa de cada vez a 22.05kHz libertando a RAM imediatamente
        const TARGET_RATE = 22050;
        let mixL = null, mixR = null;
        const ctx = ensureAudioContext();

        for (let i = 0; i < selectedTracks.length; i++) {
          const t = selectedTracks[i], st = vsTracksState[t.audioRef];
          const pVal = Math.round(((i + 1) / selectedTracks.length) * 95);
          txt.textContent = `Unificando ${i + 1}/${selectedTracks.length}: ${t.nomeFaixa}...`;
          pct.textContent = `${pVal}%`; bar.style.width = `${pVal}%`;

          let raw = await dbGet("vsTracks", t.audioRef);
          let bytes = base64ToUint8Array(raw.base64); raw = null;
          let ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength); bytes = null;
          let decoded = await decodeBufferCrossBrowser(ctx, ab); ab = null;

          const outLen = Math.ceil(decoded.duration * TARGET_RATE);
          if (!mixL) {
            mixL = new Float32Array(outLen); mixR = new Float32Array(outLen);
          } else if (outLen > mixL.length) {
            const nL = new Float32Array(outLen), nR = new Float32Array(outLen);
            nL.set(mixL); nR.set(mixR); mixL = nL; mixR = nR;
          }

          const ch0 = decoded.getChannelData(0);
          const ch1 = decoded.numberOfChannels > 1 ? decoded.getChannelData(1) : null;
          const ratio = decoded.sampleRate / TARGET_RATE;
          const gL = (st.pan === "L" || st.pan === "C") ? st.volume : 0;
          const gR = (st.pan === "R" || st.pan === "C") ? st.volume : 0;

          for (let j = 0; j < outLen; j++) {
            const idx = Math.min(decoded.length - 1, Math.floor(j * ratio));
            const s = ch1 ? (ch0[idx] + ch1[idx]) * 0.5 : ch0[idx];
            if (gL > 0) mixL[j] += s * gL;
            if (gR > 0) mixR[j] += s * gR;
          }
          decoded = null;
          await new Promise(r => setTimeout(r, 35));
        }

        let peak = 0;
        for (let i = 0; i < mixL.length; i++) {
          const aL = Math.abs(mixL[i]), aR = Math.abs(mixR[i]);
          if (aL > peak) peak = aL;
          if (aR > peak) peak = aR;
        }
        if (peak > 0.96) {
          const sc = 0.95 / peak;
          for (let i = 0; i < mixL.length; i++) { mixL[i] *= sc; mixR[i] *= sc; }
        }

        const wavBlob = encodeStereoWav16(mixL, mixR, TARGET_RATE);
        mixL = null; mixR = null;

        if (iosCurrentBlobUrl) URL.revokeObjectURL(iosCurrentBlobUrl);
        iosCurrentBlobUrl = URL.createObjectURL(wavBlob);
        const player = document.getElementById("ios-native-audio");
        document.getElementById("ios-player-wrap")?.classList.remove("hidden");
        if (document.getElementById("ios-player-label")) document.getElementById("ios-player-label").textContent = `✅ Mix Pronto (${selectedTracks.length} faixas)`;
        player.src = iosCurrentBlobUrl;
        player.play().catch(() => {});
      } catch (err) {
        alert("Erro ao gerar o mix p/ iPhone. Tente novamente.");
      } finally {
        btn.disabled = false; wrap.classList.add("hidden");
      }
    }

    function toggleVsTrackMute(ref) { const st = vsTracksState[ref]; if (st) { st.muted = !st.muted; applySoloMuteVolumes(); renderVsTracksChannels(); } }
    function toggleVsTrackSolo(ref) { const st = vsTracksState[ref]; if (st) { st.solo = !st.solo; applySoloMuteVolumes(); renderVsTracksChannels(); } }
    function resetVsSoloMute() { Object.values(vsTracksState).forEach(p => { p.muted = false; p.solo = false; }); applySoloMuteVolumes(); renderVsTracksChannels(); }
    function changeVsTrackVolume(ref, val) { const st = vsTracksState[ref]; if (st) { st.volume = Number(val); applySoloMuteVolumes(); } }
    function setVsPlaybackRate(rate) {
      vsPlaybackRate = rate;
      getLoadedHtmlAudios().forEach(a => { a.playbackRate = rate; });
      ["075", "090", "100"].forEach(id => { document.getElementById("rate-" + id).className = "px-2 py-0.5 rounded text-[11px] font-bold text-slate-400"; });
      document.getElementById("rate-" + (rate === 0.75 ? "075" : rate === 0.9 ? "090" : "100")).className = "px-2 py-0.5 rounded text-[11px] font-bold bg-purple-600 text-white";
    }
    function updateVsLoadedStatus() {
      const c = getLoadedHtmlAudios().length;
      document.getElementById("vs-loaded-status").textContent = c > 0 ? `${c} de ${activeVsTracks.length} faixas prontas no Mixer` : `Toque em Play ou Carregar Todas (Turbo)`;
    }
    function startVsProgressLoop() {
      if (vsProgressTimer) clearInterval(vsProgressTimer);
      vsProgressTimer = setInterval(() => {
        const audios = getLoadedHtmlAudios();
        if (!vsIsPlaying || audios.length === 0) return;
        const leader = audios[0], cur = leader.currentTime || 0, dur = vsMaxDuration || leader.duration || 0;
        document.getElementById("vs-current-time").textContent = formatSeconds(cur);
        for (let i = 1; i < audios.length; i++) {
          if (Math.abs(audios[i].currentTime - cur) > 0.06) { try { audios[i].currentTime = cur; } catch (e) {} }
        }
        if (dur > 0) {
          document.getElementById("vs-master-seek").value = Math.min(100, (cur / dur) * 100);
          if (leader.ended || cur >= dur) stopMasterVs();
        }
      }, 250);
    }
    function formatSeconds(sec) { return (!sec || isNaN(sec)) ? "00:00" : `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(Math.floor(sec % 60)).padStart(2, "0")}`; }
    function clearVsAudioPlayers() {
      Object.values(vsTracksState).forEach(st => { if (st.htmlAudio) { st.htmlAudio.pause(); st.htmlAudio.src = ""; } });
      vsTracksState = {}; vsMaxDuration = 0;
      document.getElementById("vs-total-duration").textContent = "00:00";
    }

    // ============================================================================
    // 2. GERADOR DE SESSÃO REAPER (.RPP) — DURAÇÃO EXATA + MIDI HOLYRICS + OFFLINE
    // ============================================================================
    let localVsRootHandle = null;
    let localVsSubfolders = [];
    let customMidiMemory = {}; // chaveMusica -> { bpm, slides, midiBytes, base64 }

    const REAPER_FOLDER_GROUPS = {
      BATERIA:  { name: "BATERIA",                  r: 217, g: 145, b: 42  },
      TRASTES:  { name: "INSTRUMENTOS COM TRASTES", r: 192, g: 102, b: 74  },
      TECLADOS: { name: "TECLADOS",                 r: 146, g: 112, b: 214 }
    };

    const REAPER_FIXED_SLOTS = [
      // 1º Metronome, 2º Guia, 3º Vozes
      { id: "METRONOME",       name: "Metronome",         r: 150, g: 58,  b: 198, isClickGuide: true },
      { id: "GUIA",            name: "Guia",              r: 215, g: 75,  b: 125, isClickGuide: true },
      { id: "VOCALS",          name: "Vocals",            r: 198, g: 132, b: 74,  isClickGuide: false },
      { id: "BGV",             name: "Background Vocals", r: 178, g: 112, b: 64,  isClickGuide: false },

      // Grupo: BATERIA
      { id: "KICK",            name: "Kick",              r: 212, g: 148, b: 64,  isClickGuide: false, group: "BATERIA" },
      { id: "SNARE",           name: "Snare",             r: 222, g: 168, b: 82,  isClickGuide: false, group: "BATERIA" },
      { id: "TOMS",            name: "Toms",              r: 204, g: 138, b: 58,  isClickGuide: false, group: "BATERIA" },
      { id: "HIHAT",           name: "Hi-Hat",            r: 230, g: 188, b: 98,  isClickGuide: false, group: "BATERIA" },
      { id: "CYMBALS",         name: "Cymbals",           r: 238, g: 202, b: 116, isClickGuide: false, group: "BATERIA" },
      { id: "OTHER_KIT",       name: "Other Kit",         r: 190, g: 132, b: 54,  isClickGuide: false, group: "BATERIA" },

      // Grupo: INSTRUMENTOS COM TRASTES
      { id: "BASS",            name: "Bass",              r: 172, g: 108, b: 76,  isClickGuide: false, group: "TRASTES" },
      { id: "ACOUSTIC_GUITAR", name: "Acoustic Guitars",  r: 198, g: 128, b: 94,  isClickGuide: false, group: "TRASTES" },
      { id: "ELECTRIC_GUITAR", name: "Electric Guitars",  r: 178, g: 96,  b: 118, isClickGuide: false, group: "TRASTES" },

      // Grupo: TECLADOS
      { id: "PIANO",           name: "Piano",             r: 146, g: 112, b: 214, isClickGuide: false, group: "TECLADOS" },
      { id: "KEYS",            name: "Keys",              r: 118, g: 162, b: 206, isClickGuide: false, group: "TECLADOS" },
      { id: "CONTINUOUS_PAD",  name: "Continuous Pad",    r: 201, g: 164, b: 73,  isClickGuide: false, group: "TECLADOS" },

      // Orquestra, Sopros & Outros
      { id: "STRINGS",         name: "Strings",           r: 132, g: 196, b: 64,  isClickGuide: false },
      { id: "WINDS",           name: "Winds",             r: 72,  g: 178, b: 168, isClickGuide: false },
      { id: "OTHERS",          name: "Others",            r: 98,  g: 58,  b: 142, isClickGuide: false },

      // Última Track: Automação Holyrics MIDI
      { id: "HOLYRICS_MIDI",   name: "Holyrics MIDI",     r: 0,   g: 205, b: 255, isClickGuide: false, isMidi: true, optional: true }
    ];

    function rgbToReaperNative(r, g, b) {
      return ((r & 0xff) | ((g & 0xff) << 8) | ((b & 0xff) << 16)) | 0x1000000;
    }

    function getReaperSourceTagByFilename(fileName) {
      const ext = (String(fileName).match(/\.([a-z0-9]+)$/i)?.[1] || "mp3").toLowerCase();
      if (ext === "mid" || ext === "midi") return "MIDI";
      if (ext === "m4a" || ext === "mp4" || ext === "aac" || ext === "mov") return "VIDEO";
      if (ext === "wav" || ext === "aif" || ext === "aiff") return "WAVE";
      if (ext === "flac") return "FLAC";
      if (ext === "ogg") return "VORBIS";
      if (ext === "opus") return "OPUS";
      return "MP3";
    }

    function cleanTitleForMatch(str) {
      return String(str || "")
        .toLowerCase()
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .replace(/\(.*?\)|\[.*?\]/g, " ")
        .replace(/\b(ao vivo|live|oficial|clipe|playback|vs|multitrack)\b/g, " ")
        .replace(/[^a-z0-9]+/g, " ")
        .trim();
    }

    function findBestFolderMatch(musica, autor, folderList) {
      if (!musica || !folderList || !folderList.length) return "";
      const exactNorm = normalizeSongKey(removeHymnPrefix(musica));
      const cleanSong = cleanTitleForMatch(removeHymnPrefix(musica));
      const cleanAutor = cleanTitleForMatch(autor || "");
      const songAllWords = cleanSong.split(/\s+/).filter(Boolean);
      const songKeyWords = songAllWords.filter(w => w.length >= 3);
      const songWords = songKeyWords.length > 0 ? songKeyWords : songAllWords;

      let bestRef = "", bestScore = 0;
      for (const f of folderList) {
        const refVal = f.folderRef || f.nome;
        const fRawTitle = removeHymnPrefix(f.nome);
        const fExact = normalizeSongKey(fRawTitle);
        if (fExact === exactNorm) return refVal;

        // Divide "Musica - Cantor" ou "Cantor - Musica" para evitar falsos positivos (ex: "Sou Casa" vs "Eu e Minha Casa - Julliany Souza")
        const rawSegments = String(fRawTitle).split(/\s*[-–—|]\s*/).map(seg => cleanTitleForMatch(seg)).filter(Boolean);
        const fCleanFull = cleanTitleForMatch(fRawTitle);
        const fAllWordsSet = new Set(fCleanFull.split(/\s+/).filter(Boolean));

        // 1. Match exato em um dos segmentos (ex: "Sou Casa - Elizeu Alves")
        if (cleanSong.length >= 3 && rawSegments.some(seg => seg === cleanSong)) {
          let sc = 98;
          if (cleanAutor && fCleanFull.includes(cleanAutor)) sc = 100;
          if (sc > bestScore) { bestScore = sc; bestRef = refVal; }
          continue;
        }

        // 2. Match de frase inteira com fronteira de palavra (ex: "sou casa" nunca casa com "eu e minha casa")
        const escapedPhrase = cleanSong.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        if (cleanSong.length >= 4 && new RegExp(`(?:^|\\s)${escapedPhrase}(?:$|\\s)`).test(fCleanFull)) {
          const titleSeg = rawSegments[0] || fCleanFull;
          const lenRatio = Math.min(cleanSong.length, titleSeg.length) / Math.max(cleanSong.length, titleSeg.length, 1);
          const sc = 85 + (lenRatio * 10);
          if (sc > bestScore) { bestScore = sc; bestRef = refVal; }
          continue;
        }

        // 3. Match por palavras inteiras EXATAS (nunca substring "sou" dentro de "souza")
        if (songWords.length > 0) {
          // Compara contra cada segmento de titulo (para nao misturar titulo com sobrenome do cantor)
          let segBest = 0;
          const candidates = rawSegments.length > 0 ? rawSegments : [fCleanFull];
          candidates.forEach(seg => {
            const segWords = seg.split(/\s+/).filter(w => w.length >= 3);
            const segSet = new Set(seg.split(/\s+/).filter(Boolean));
            const matchedInSeg = songWords.filter(w => segSet.has(w)).length;
            const recall = matchedInSeg / songWords.length;
            const precision = segWords.length > 0 ? (matchedInSeg / segWords.length) : 0;
            if (recall >= 0.80 && precision >= 0.65) {
              const sc = (recall * 0.55 + precision * 0.45) * 82;
              if (sc > segBest) segBest = sc;
            }
          });
          if (segBest > bestScore) { bestScore = segBest; bestRef = refVal; }
        }
      }
      return bestScore >= 62 ? bestRef : "";
    }

    async function scanAudioFilesRecursive(dirHandle, prefix = "") {
      const results = [];
      for await (const entry of dirHandle.values()) {
        if (entry.kind === "file" && /\.(m4a|mp3|wav|ogg|flac|aac|mid|midi)$/i.test(entry.name)) {
          results.push({ name: entry.name, relPath: prefix ? `${prefix}\\${entry.name}` : entry.name, handle: entry });
        } else if (entry.kind === "directory") {
          const sub = await scanAudioFilesRecursive(entry, prefix ? `${prefix}\\${entry.name}` : entry.name);
          results.push(...sub);
        }
      }
      return results;
    }

    async function pickLocalVsDirectoryForReaper() {
      if (!window.showDirectoryPicker) {
        alert("Use o Chrome ou Edge no computador para ler/salvar na pasta local diretamente.");
        return;
      }
      try {
        localVsRootHandle = await window.showDirectoryPicker({ mode: "readwrite" });
        localVsSubfolders = [];
        for await (const entry of localVsRootHandle.values()) {
          if (entry.kind === "directory") {
            const audioFiles = await scanAudioFilesRecursive(entry, "");
            if (audioFiles.length > 0) {
              localVsSubfolders.push({ folderRef: "LOCAL::" + entry.name, nome: entry.name, handle: entry, files: audioFiles });
            }
          }
        }
        localVsSubfolders.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
        document.getElementById("reaper-local-folder-status").innerHTML = `<span class="text-emerald-400 font-bold">✓ Pasta "${localVsRootHandle.name}" conectada (${localVsSubfolders.length} subpastas locais).</span>`;
        renderReaperSongMappingList();
      } catch (e) {}
    }

    function getAvailableReaperFolderList() {
      return localVsSubfolders.length > 0 ? localVsSubfolders : vsFolders;
    }

    function renderReaperSongMappingList() {
      const listEl = document.getElementById("reaper-song-mapping-list");
      if (!listEl || !reaperTargetPayload) return;
      const folderList = getAvailableReaperFolderList();

      listEl.innerHTML = reaperTargetPayload.items.map((it, idx) => {
        const info = getResolvedSongDetails(it);
        const preMatched = it.selectedFolderRef !== undefined
          ? it.selectedFolderRef
          : (it.forcedFolderRef || findBestFolderMatch(info.musica, info.autor, folderList));
        it.selectedFolderRef = preMatched;

        const hasSavedMidi = !!customMidiMemory[normalizeSongKey(info.musica)];
        const optionsHtml = `<option value="">-- Sem VS (apenas Região guia) --</option>` + folderList.map(f => {
          const val = f.folderRef || f.nome;
          return `<option value="${String(val).replace(/"/g, '&quot;')}" ${val === preMatched ? "selected" : ""}>${f.nome}</option>`;
        }).join("");

        return `
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 bg-slate-900 px-2.5 py-2 rounded-lg border ${preMatched ? 'border-emerald-500/30' : 'border-amber-500/40'}">
            <span class="font-bold text-white truncate text-xs">${idx + 1}. ${info.musica} <span class="text-amber-400">(${info.tom})</span> ${hasSavedMidi ? '<span class="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 ml-1">MIDI Pronto</span>' : ''}</span>
            <select onchange="reaperTargetPayload.items[${idx}].selectedFolderRef=this.value" class="sm:w-64 px-2 py-1 bg-slate-800 border border-slate-700 rounded text-[11px] text-slate-200">
              ${optionsHtml}
            </select>
          </div>`;
      }).join("");
    }

    async function openReaperModal(repId) {
      const rep = repertorios.find(r => r.id === Number(repId));
      if (!rep) return;
      const savedMidis = await dbGet("catalog", "midiAutomations");
      if (savedMidis) customMidiMemory = savedMidis;

      reaperTargetPayload = {
        fileName: `Culto_DOXA_${String(rep.dia).replace(/[\\/:]/g, "-")}.rpp`,
        label: `Culto: ${rep.dia} (${rep.culto}) — ${(rep.itens || []).length} músicas`,
        items: (rep.itens || []).map(x => Object.assign({}, x))
      };
      document.getElementById("reaper-base-path").value = localStorage.getItem("doxa_reaper_base_path") || "";
      document.getElementById("reaper-modal-subtitle").textContent = reaperTargetPayload.label;
      document.getElementById("reaper-export-status").classList.add("hidden");
      document.getElementById("reaper-progress-wrap")?.classList.add("hidden");
      document.getElementById("reaper-modal").classList.remove("hidden");
      document.getElementById("reaper-modal").classList.add("flex");
      if (vsFolders.length === 0 && localVsSubfolders.length === 0) await loadVsFolders(false);
      renderReaperSongMappingList();
    }

    async function exportCurrentVsSongToReaper() {
      if (!selectedVsFolderRef || !selectedVsFolderName) return;
      const savedMidis = await dbGet("catalog", "midiAutomations");
      if (savedMidis) customMidiMemory = savedMidis;

      const cat = findFullSongByName(selectedVsFolderName) || {};
      reaperTargetPayload = {
        fileName: `VS_DOXA_${selectedVsFolderName.replace(/[\\/:*?"<>|]/g, "")}.rpp`,
        label: `Música avulsa: ${selectedVsFolderName}`,
        items: [{ momento: "VS", musica: selectedVsFolderName, tom: cat.tom || "-", tempo: cat.tempo || "", forcedFolderRef: selectedVsFolderRef }]
      };
      document.getElementById("reaper-base-path").value = localStorage.getItem("doxa_reaper_base_path") || "";
      document.getElementById("reaper-modal-subtitle").textContent = reaperTargetPayload.label;
      document.getElementById("reaper-export-status").classList.add("hidden");
      document.getElementById("reaper-progress-wrap")?.classList.add("hidden");
      document.getElementById("reaper-modal").classList.remove("hidden");
      document.getElementById("reaper-modal").classList.add("flex");
      renderReaperSongMappingList();
    }

    function closeReaperModal() { document.getElementById("reaper-modal").classList.add("hidden"); document.getElementById("reaper-modal").classList.remove("flex"); }
    function abrirReaperAtualPalco() { const sel = document.getElementById("palco-select-repertorio"); if (sel && sel.value) openReaperModal(Number(sel.value)); }

    async function parseWavHeaderDuration(blob) {
      try {
        if (!blob || blob.size < 44) return 0;
        const head = new DataView(await blob.slice(0, Math.min(blob.size, 65536)).arrayBuffer());
        if (head.getUint32(0, false) !== 0x52494646 || head.getUint32(8, false) !== 0x57415645) return 0; // RIFF/WAVE
        let offset = 12, byteRate = 0, dataSize = 0;
        while (offset + 8 <= head.byteLength) {
          const id = head.getUint32(offset, false);
          const sz = head.getUint32(offset + 4, true);
          if (id === 0x666d7420 && offset + 20 <= head.byteLength) { // "fmt "
            byteRate = head.getUint32(offset + 16, true);
          } else if (id === 0x64617461) { // "data"
            dataSize = sz;
            break;
          }
          offset += 8 + sz + (sz % 2);
        }
        if (byteRate > 0 && dataSize > 0) return dataSize / byteRate;
      } catch (e) {}
      return 0;
    }

    async function measureBlobAudioDuration(blob) {
      if (!blob || !blob.size) return 0;
      const wavDur = await parseWavHeaderDuration(blob);
      if (wavDur > 0 && isFinite(wavDur)) return wavDur;

      const htmlDur = await new Promise((resolve) => {
        let settled = false;
        let url = "";
        const done = (val) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (url) try { URL.revokeObjectURL(url); } catch (e) {}
          resolve((val && isFinite(val) && val > 0) ? val : 0);
        };
        const timer = setTimeout(() => done(0), 5000);
        try {
          url = URL.createObjectURL(blob);
          const a = new Audio();
          a.preload = "metadata";
          a.onloadedmetadata = () => done(a.duration);
          a.ondurationchange = () => { if (a.duration && isFinite(a.duration) && a.duration > 0) done(a.duration); };
          a.onerror = () => done(0);
          a.src = url;
        } catch (e) { done(0); }
      });
      return htmlDur;
    }

    async function getMaxDurationFromLocalFiles(fileEntryList) {
      const audioEntries = fileEntryList.filter(f => !/\.(mid|midi)$/i.test(f.name));
      if (audioEntries.length === 0) return 0;
      const durations = await Promise.all(audioEntries.map(async (entry) => {
        try {
          const file = await entry.handle.getFile();
          return await measureBlobAudioDuration(file);
        } catch (e) { return 0; }
      }));
      return Math.max(0, ...durations);
    }

    // Converte arquivo .mid binário (ou slides salvos) em bloco nativo <SOURCE MIDI do Reaper (100% embutido no .RPP!)
    function parseStandardMidiBytesToReaperSource(midiBytes, songLenSec, bpm) {
      try {
        const view = new DataView(midiBytes.buffer, midiBytes.byteOffset, midiBytes.byteLength);
        if (view.getUint32(0) !== 0x4d546864) return null; // "MThd"
        const headerLen = view.getUint32(4);
        const numTracks = view.getUint16(10);
        const division = view.getUint16(12) || 480;

        let offset = 8 + headerLen;
        let allEvents = []; // { absTicks, b0, b1, b2 }

        for (let t = 0; t < numTracks && offset < view.byteLength; t++) {
          if (view.getUint32(offset) !== 0x4d54726b) break; // "MTrk"
          const trkLen = view.getUint32(offset + 4);
          let pos = offset + 8;
          const end = pos + trkLen;
          let absTicks = 0;
          let runningStatus = 0;

          const readVarLen = () => {
            let val = 0, b = 0;
            do { b = view.getUint8(pos++); val = (val << 7) | (b & 0x7f); } while ((b & 0x80) && pos < end);
            return val;
          };

          while (pos < end) {
            absTicks += readVarLen();
            let status = view.getUint8(pos);
            if (status < 0x80) { status = runningStatus; } else { pos++; runningStatus = status; }

            if (status === 0xff) {
              const metaType = view.getUint8(pos++);
              const len = readVarLen();
              pos += len;
            } else if (status === 0xf0 || status === 0xf7) {
              const len = readVarLen();
              pos += len;
            } else {
              const type = status & 0xf0;
              const d1 = view.getUint8(pos++);
              const d2 = (type === 0xc0 || type === 0xd0) ? 0 : view.getUint8(pos++);
              if (type === 0x80 || type === 0x90 || type === 0xb0 || type === 0xc0) {
                allEvents.push({ absTicks, status, d1, d2 });
              }
            }
          }
          offset = end;
        }

        allEvents.sort((a, b) => a.absTicks - b.absTicks);
        const totalTicks = Math.ceil((songLenSec * (bpm || 120) / 60) * division);
        let prevTicks = 0, lines = "";
        allEvents.forEach(ev => {
          const delta = Math.max(0, ev.absTicks - prevTicks);
          prevTicks = ev.absTicks;
          lines += `        E ${delta} ${ev.status.toString(16).padStart(2, "0")} ${ev.d1.toString(16).padStart(2, "0")} ${ev.d2.toString(16).padStart(2, "0")}\n`;
        });
        const remTicks = Math.max(0, totalTicks - prevTicks);
        lines += `        E ${remTicks} b0 7b 00\n`;

        return `      <SOURCE MIDI\n        HASDATA 1 ${division} QN\n${lines}      >\n`;
      } catch (e) { return null; }
    }

   // Limpa espaços no início/fim e caracteres proibidos pela API de ficheiros do Chrome/Windows
    function sanitizeFileSystemName(rawName, fallback = "Arquivo_VS", defaultExt = "") {
      let s = String(rawName || "")
        .normalize("NFC")
        .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\ufeff]/g, "")
        .replace(/[\\/:*?"<>|~]/g, "_")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/^[.\s]+|[.\s]+$/g, "");

      if (!s) s = fallback;
      if (defaultExt && !/\.[a-z0-9]{2,4}$/i.test(s)) {
        s = `${s}.${defaultExt.replace(/^\./, "")}`;
      }

      const match = s.match(/^(.*)\.([a-z0-9]{2,4})$/i);
      if (match) {
        let base = match[1].replace(/^[.\s]+|[.\s]+$/g, "") || fallback;
        if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(base)) base += "_track";
        s = `${base}.${match[2].toLowerCase()}`;
      } else if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(s)) {
        s += "_pasta";
      }
      return s;
    }

    async function downloadVsOfflineAndGenerateReaperRpp() {
      if (!window.showDirectoryPicker) {
        alert("Para guardar os ficheiros de áudio diretamente numa pasta do portátil, utilize o Chrome ou Edge, ou clique no botão verde 'Gerar Só Arquivo .RPP'.");
        return;
      }
      try {
        if (!localVsRootHandle) {
          localVsRootHandle = await window.showDirectoryPicker({ mode: "readwrite" });
        }
      } catch (e) { return; }

      await generateReaperRppFile(true);
    }


    // WHATSAPP COM ENCURTADOR AUTOMÁTICO
    async function shortenUrlFast(longUrl) {
      if (!longUrl || !longUrl.startsWith("http")) return longUrl;
      const m = String(longUrl).match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
      if (m && m[1]) return `https://youtu.be/${m[1]}`;
      if (shortUrlCache[longUrl] || !navigator.onLine) return shortUrlCache[longUrl] || longUrl;
      try {
        const res = await fetch(`https://tinyurl.com/api-create.php?url=${encodeURIComponent(longUrl)}`);
        if (res.ok) { const t = (await res.text()).trim(); if (t.startsWith("http")) { shortUrlCache[longUrl] = t; return t; } }
      } catch (e) {}
      return longUrl;
    }

    async function buildWhatsAppTextAsync(rep, mode) {
      const dObj = parseRepDate(rep.dia);
      const dateStr = dObj ? formatDatePtBr(dObj) : rep.dia;
      if (mode === "igreja") {
        let text = `Próximo culto está chegando e você pode se preparar com o DOXA!\n\n*REPERTÓRIO DOXA — ${dateStr} (${rep.culto})*\n${rep.tema ? `*Tema:* ${rep.tema}\n` : ""}\n`;
        const items = rep.itens || [];
        for (let i = 0; i < items.length; i++) {
          const info = getResolvedSongDetails(items[i]);
          const aut = (info.autor && info.autor !== "Autor não informado") ? info.autor : "";
          const rawYt = info.audio || `https://www.youtube.com/results?search_query=${encodeURIComponent(info.musica + " " + aut)}`;
          const rawLetra = info.letra || `https://www.letras.mus.br/?q=${encodeURIComponent(info.musica + " " + aut)}`;
          const [sYt, sLetra] = await Promise.all([shortenUrlFast(rawYt), shortenUrlFast(rawLetra)]);
          text += `${i + 1}. *${info.musica}*${aut ? ` (${aut})` : ""}\n   ▶️ YouTube: ${sYt}\n   📝 Letra: ${sLetra}\n`;
        }
        text += `\n🙌 *Tem algum louvor que você gostaria de cantar conosco?*\nEnvie seu pedido de música aqui: ${LINK_FORMULARIO_PEDIDOS}`;
        return text;
      }
      let text = `*REPERTÓRIO DOXA — ${dateStr} (${rep.culto})*\n*Tema:* ${rep.tema}\n\n`;
      for (let i = 0; i < (rep.itens || []).length; i++) {
        const it = rep.itens[i], info = getResolvedSongDetails(it);
        text += `${i + 1}. *${it.momento}:* ${info.musica} (${info.autor}) — *Tom: ${info.tom}*\n`;
        if (info.hasFile) text += `   📄 Cifra: ${await shortenUrlFast(info.viewUrl)}\n`;
        if (info.audio) text += `   ▶️ Áudio: ${await shortenUrlFast(info.audio)}\n`;
      }
      return text;
    }

    function openWhatsAppModal(repId, mode = "equipe") {
      currentWhatsAppRepId = Number(repId);
      document.getElementById("whatsapp-modal").classList.remove("hidden"); document.getElementById("whatsapp-modal").classList.add("flex");
      switchWhatsAppMode(mode);
    }
    async function switchWhatsAppMode(mode) {
      currentWhatsAppMode = mode;
      const rep = repertorios.find(r => r.id === Number(currentWhatsAppRepId));
      if (!rep) return;
      document.getElementById("btn-wa-equipe").className = mode === "equipe" ? "py-2 px-3 rounded-lg text-xs font-bold bg-indigo-600 text-white" : "py-2 px-3 rounded-lg text-xs font-bold text-slate-300";
      document.getElementById("btn-wa-igreja").className = mode === "igreja" ? "py-2 px-3 rounded-lg text-xs font-bold bg-emerald-600 text-white" : "py-2 px-3 rounded-lg text-xs font-bold text-slate-300";
      document.getElementById("wa-shortening-status").classList.remove("hidden");
      const text = await buildWhatsAppTextAsync(rep, mode);
      document.getElementById("wa-shortening-status").classList.add("hidden");
      document.getElementById("whatsapp-text-preview").value = text;
      document.getElementById("whatsapp-direct-link").href = `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
      copyWhatsAppTextNow();
    }
    function closeWhatsAppModal() { document.getElementById("whatsapp-modal").classList.add("hidden"); document.getElementById("whatsapp-modal").classList.remove("flex"); }
    function copyWhatsAppTextNow() {
      const ta = document.getElementById("whatsapp-text-preview"); ta.select();
      try { document.execCommand("copy"); } catch (e) {}
      if (navigator.clipboard) navigator.clipboard.writeText(ta.value).catch(() => {});
      document.getElementById("whatsapp-copy-feedback").classList.remove("hidden");
    }
    function compartilharWhatsAppPalco() { const sel = document.getElementById("palco-select-repertorio"); if (sel && sel.value) openWhatsAppModal(Number(sel.value), "equipe"); }

    // SALVAR CULTO OFFLINE E RENDERIZAR CIFRA EM CANVAS
    async function salvarCultoOffline(repId) {
      const rep = repertorios.find(r => r.id === Number(repId));
      if (!rep) return;
      const modal = document.getElementById("pdf-modal"), statusEl = document.getElementById("pdf-merge-status");
      document.getElementById("btn-download-merged-pdf").classList.add("hidden");
      modal.classList.remove("hidden"); modal.classList.add("flex");
      statusEl.innerHTML = `<div class="p-4 bg-slate-800 rounded-xl"><i class="fa-solid fa-spinner fa-spin mr-2 text-teal-400"></i>A guardar cifras na memória offline...</div>`;
      try {
        const itensPayload = (rep.itens || []).map(it => { const info = getResolvedSongDetails(it); return { musica: info.musica, autor: info.autor, fileId: info.fileId, cifraDoxa: info.viewUrl }; });
        const res = await fetch(`${scriptUrl}?action=obterPdfsRepertorio&itens=${encodeURIComponent(JSON.stringify(itensPayload))}`);
        const data = await res.json();
        const arqs = (data && data.arquivos) || [];
        let ok = 0, html = "";
        for (let i = 0; i < arqs.length; i++) {
          if (arqs[i] && arqs[i].encontrado && arqs[i].pdfBase64) {
            await dbPut("chords", normalizeSongKey(arqs[i].musica), arqs[i].pdfBase64);
            ok++; html += `<div class="text-teal-300">✓ <strong>${arqs[i].musica}</strong> salva offline</div>`;
          } else html += `<div class="text-rose-400">✗ <strong>${arqs[i] ? arqs[i].musica : ""}</strong> não encontrada</div>`;
        }
        await refreshOfflineKeysCache();
        statusEl.innerHTML = `<div class="p-4 bg-slate-800 rounded-xl space-y-1"><p class="font-bold text-white">${ok} cifras salvas offline!</p>${html}</div>`;
        renderPalco(); renderFeaturedRepertorio();
      } catch (e) { statusEl.innerHTML = `<div class="p-4 bg-rose-500/20 text-rose-300 rounded-xl">Erro ao guardar cifras offline.</div>`; }
    }
    function salvarCultoAtualOfflinePalco() { const sel = document.getElementById("palco-select-repertorio"); if (sel && sel.value) salvarCultoOffline(Number(sel.value)); }

    async function renderOfflinePdfInCanvasContainer(musicaName, containerId) {
      const container = document.getElementById(containerId);
      if (!container || !window.pdfjsLib) return;
      const base64 = await dbGet("chords", normalizeSongKey(musicaName));
      if (!base64) return;
      try {
        const pdfDoc = await window.pdfjsLib.getDocument({ data: base64ToUint8Array(base64) }).promise;
        container.innerHTML = "";
        for (let p = 1; p <= pdfDoc.numPages; p++) {
          const page = await pdfDoc.getPage(p);
          const vp = page.getViewport({ scale: 1.5 });
          const canvas = document.createElement("canvas");
          canvas.className = "w-full rounded-xl bg-white shadow mb-3";
          canvas.height = vp.height; canvas.width = vp.width;
          container.appendChild(canvas);
          await page.render({ canvasContext: canvas.getContext("2d"), viewport: vp }).promise;
        }
      } catch (e) {}
    }

    // PEDIDOS FORMULÁRIO
    function initPedidosTab() {
      if (formSheetUrl) { document.getElementById("input-form-sheet-url").value = formSheetUrl; embedFormSheet(formSheetUrl); }
      loadFormResponsesFromScript();
    }
    function applyFormSheetUrl() {
      if (!isAdmin) return;
      formSheetUrl = document.getElementById("input-form-sheet-url").value.trim();
      localStorage.setItem("doxa_form_sheet_url", formSheetUrl);
      embedFormSheet(formSheetUrl);
    }
    function embedFormSheet(url) {
      const iframe = document.getElementById("pedidos-sheet-iframe");
      if (iframe && url.startsWith("http")) iframe.src = url.includes("/edit") ? url.replace(/\/edit.*$/, "/preview") : url;
    }
    function switchPedidosSubView(sub) {
      document.getElementById("pedidos-iframe-wrap").classList.toggle("hidden", sub !== "planilha");
      document.getElementById("pedidos-lista-wrap").classList.toggle("hidden", sub === "planilha");
    }
    async function loadFormResponsesFromScript() {
      if (!scriptUrl || !navigator.onLine) return;
      try {
        const res = await fetch(`${scriptUrl}?action=listarPedidosFormulario&t=${Date.now()}`);
        const data = await res.json();
        if (data && data.status === "ok") {
          if (data.sheetUrl && !formSheetUrl) { formSheetUrl = data.sheetUrl; embedFormSheet(formSheetUrl); }
          const headers = data.headers || [], pedidos = data.pedidos || [];
          document.getElementById("drawer-badge-pedidos").textContent = pedidos.length;
          document.getElementById("pedidos-thead").innerHTML = `<tr>${headers.map(h => `<th class="py-2 px-3">${h}</th>`).join("")}</tr>`;
          document.getElementById("pedidos-tbody").innerHTML = pedidos.map(p => `<tr>${(p.valores || []).map(v => `<td class="py-2 px-3">${v}</td>`).join("")}</tr>`).join("");
        }
      } catch (e) {}
    }

    // CATÁLOGO, FILTROS DE MÚSICAS (TEMPO + VEZES), ADMIN E SINCRONIZAÇÃO
    function toggleMobileFilters() { document.getElementById("filters-panel").classList.toggle("hidden"); }
    function parseTags(str) { return str ? String(str).split(/[,;/]+/).map(t => t.trim()).filter(Boolean) : []; }
    function normalizeSongKey(str) { return str ? String(str).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "") : ""; }
    function removeHymnPrefix(str) { return str ? String(str).replace(/^\s*\(\d+[a-z]?\)\s*[-–—]?\s*/i, "").replace(/^\s*\d{1,3}[a-z]?\s*[-–—]\s*/i, "") : ""; }
    function extractDirectFileId(url) {
      if (!url) return "";
      const m = String(url).match(/\/(?:file|document)\/d\/([a-zA-Z0-9_-]{20,})/);
      return (m && m[1]) ? m[1] : "";
    }
    function findFullSongByName(name) {
      if (!name || songs.length === 0) return null;
      const k = normalizeSongKey(name);
      return songs.find(s => normalizeSongKey(s.musica) === k) || songs.find(s => normalizeSongKey(removeHymnPrefix(s.musica)) === normalizeSongKey(removeHymnPrefix(name))) || null;
    }
    function getResolvedSongDetails(item) {
      const cat = findFullSongByName(item ? item.musica : "") || {};
      const fId = cat.fileId || (item && item.fileId) || extractDirectFileId(cat.cifraDoxa || "") || extractDirectFileId(item ? item.cifraDoxa : "");
      return {
        musica: cat.musica || (item && item.musica) || "Música",
        autor: cat.autor || (item && item.autor) || "Autor não informado",
        tom: (item && item.tom && item.tom !== "-") ? item.tom : (cat.tom || "-"),
        tempo: cat.tempo || (item && item.tempo) || "",
        dificuldade: cat.dificuldade || (item && item.dificuldade) || "",
        vezes: cat.vezes != null ? cat.vezes : ((item && item.vezes) || 0),
        categoria: cat.categoria || (item && item.categoria) || "",
        ref: cat.ref || (item && item.ref) || "",
        audio: cat.audio || (item && item.audio) || "",
        cifra: cat.cifra || (item && item.cifra) || "",
        letra: cat.letra || (item && item.letra) || "",
        hasFile: !!fId, fileId: fId,
        viewUrl: fId ? `https://drive.google.com/file/d/${fId}/view` : (fixedFolderUrl || "#"),
        previewUrl: fId ? `https://drive.google.com/file/d/${fId}/preview` : ""
      };
    }

    function sortSongsAlphabetically(list) {
      if (!Array.isArray(list)) return list;
      return list.sort((a, b) =>
        String((a && a.musica) || "").trim().localeCompare(
          String((b && b.musica) || "").trim(),
          "pt-BR",
          { sensitivity: "base", numeric: true }
        )
      );
    }

    async function syncFromGoogleSheet(manualAdmin = false) {
      if (manualAdmin && !isAdmin) return;
      const icon = document.getElementById("sync-icon");
      if (icon) icon.classList.add("fa-spin");
      try {
        const cached = await dbGet("catalog", "mainData");
        if (cached && Array.isArray(cached.songs) && cached.songs.length > 0) {
          songs = sortSongsAlphabetically(cached.songs); repertorios = cached.repertorios || [];
          await refreshOfflineKeysCache(); renderSongs(); renderRepertorios(); renderRelatorios();
          updateConnectionBadge(true, songs.length, !navigator.onLine);
        }
        if (!scriptUrl || !navigator.onLine) return;
        const res = await fetch(scriptUrl + "?t=" + Date.now());
        const data = await res.json();
        if (data && Array.isArray(data.songs)) {
          songs = sortSongsAlphabetically(data.songs); repertorios = data.repertorios || [];
          if (data.folderUrl) fixedFolderUrl = data.folderUrl;
          if (data.constantes) sheetConstants = Object.assign(sheetConstants, data.constantes);
          await sortSongsAlphabetically(songs);
      dbPut("catalog", "mainData", { songs, repertorios, constantes: sheetConstants, folderUrl: fixedFolderUrl });
          await refreshOfflineKeysCache(); renderSongs(); renderRepertorios(); renderRelatorios();
          updateConnectionBadge(true, songs.length, false);
          if (manualAdmin) closeConnectionModal();
        }
      } catch (e) {
        console.error("Erro ao sincronizar planilha DOXA:", e);
        if (songs.length === 0) {
          const b = document.getElementById("status-badge"), lp = document.getElementById("landing-status-pill");
          if (b) b.textContent = "Falha ao sincronizar (verifique internet)";
          if (lp) lp.innerHTML = `<i class="fa-solid fa-triangle-exclamation mr-1 text-amber-400"></i>Toque para entrar (sem sync)`;
        }
      } finally { if (icon) icon.classList.remove("fa-spin"); }
    }

    async function pushToGoogleSheet(payload) {
      if (!scriptUrl || !isAdmin) return;
      try { await fetch(scriptUrl, { method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(payload) }); } catch (e) {}
    }

    function updateConnectionBadge(ok, count, offline) {
      const b = document.getElementById("status-badge"), lp = document.getElementById("landing-status-pill");
      if (ok && count > 0) {
        b.textContent = `${count} músicas ${offline ? '(Offline)' : 'prontas'}`;
        if (lp) lp.innerHTML = `<i class="fa-solid fa-circle-check mr-1 text-emerald-400"></i>${count} músicas prontas`;
      }
    }

    function handleAdminButtonClick() {
      if (isAdmin) { isAdmin = false; updateAdminUI(); renderSongs(); renderRepertorios(); return; }
      document.getElementById("admin-pin-input").value = "";
      document.getElementById("admin-pin-error").classList.add("hidden");
      document.getElementById("admin-modal").classList.remove("hidden"); document.getElementById("admin-modal").classList.add("flex");
    }
    function closeAdminModal() { document.getElementById("admin-modal").classList.add("hidden"); document.getElementById("admin-modal").classList.remove("flex"); }
    function submitAdminPin(e) {
      e.preventDefault();
      if (document.getElementById("admin-pin-input").value.trim().toLowerCase() === ADMIN_PIN) {
        isAdmin = true; closeAdminModal(); updateAdminUI(); renderSongs(); renderRepertorios();
      } else document.getElementById("admin-pin-error").classList.remove("hidden");
    }
    function updateAdminUI() {
      document.getElementById("admin-lock-icon").className = isAdmin ? "fa-solid fa-lock-open text-emerald-400" : "fa-solid fa-lock text-amber-400";
      document.getElementById("admin-lock-label").textContent = isAdmin ? "Admin Ativo" : "Admin";
      ["btn-sync-header", "btn-new-song", "btn-new-rep", "btn-new-rep-inline", "drawer-admin-only-box", "pedidos-admin-url-bar"].forEach(id => {
        const el = document.getElementById(id);
        if (el) { el.classList.toggle("hidden", !isAdmin); if (isAdmin && id !== "drawer-admin-only-box") el.classList.add("flex"); }
      });
    }

    function openConnectionModal() {
      if (!isAdmin) { handleAdminButtonClick(); return; }
      document.getElementById("input-script-url").value = scriptUrl;
      document.getElementById("connection-modal").classList.remove("hidden"); document.getElementById("connection-modal").classList.add("flex");
    }
    function closeConnectionModal() { document.getElementById("connection-modal").classList.add("hidden"); document.getElementById("connection-modal").classList.remove("flex"); }
    async function saveConnectionSettings() {
      if (!isAdmin) return;
      scriptUrl = document.getElementById("input-script-url").value.trim();
      localStorage.setItem("doxa_script_url", scriptUrl);
      await syncFromGoogleSheet(true);
    }

    function extractNumericBpm(tempoStr) {
      if (!tempoStr) return 0;
      const m = String(tempoStr).replace(",", ".").match(/(\d+(\.\d+)?)/);
      return m ? parseFloat(m[1]) : 0;
    }

    function populateFilterOptions() {
      const tagSet = new Set(sheetConstants.categorias || []), tomSet = new Set(["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B", "Cm", "Dm", "Em", "Fm", "Gm", "Am", "Bm"]), tempoSet = new Set();
      songs.forEach(s => {
        parseTags(s.categoria).forEach(t => tagSet.add(t));
        if (s.tom) tomSet.add(s.tom.trim());
        if (s.tempo && String(s.tempo).trim()) tempoSet.add(String(s.tempo).trim());
      });
      const tags = Array.from(tagSet).sort((a, b) => a.localeCompare(b, "pt-BR", { sensitivity: "base" })), curTag = document.getElementById("filter-tag").value, curTom = document.getElementById("filter-tom").value;
      document.getElementById("filter-tag").innerHTML = `<option value="">Todas as Categorias (${tags.length})</option>` + tags.map(t => `<option value="${t}">${t}</option>`).join("");
      document.getElementById("filter-tag").value = curTag;
      document.getElementById("filter-tom").innerHTML = `<option value="">Todos os Tons</option>` + Array.from(tomSet).sort().map(t => `<option value="${t}">Tom: ${t}</option>`).join("");
      document.getElementById("filter-tom").value = curTom;

      const tempoSel = document.getElementById("filter-tempo");
      if (tempoSel) {
        const curTempo = tempoSel.value;
        const sortedTempos = Array.from(tempoSet).sort((a, b) => extractNumericBpm(a) - extractNumericBpm(b));
        tempoSel.innerHTML =
          `<option value="">Tempo / BPM (Todos)</option>` +
          `<option value="LENTA">Lentas (&lt; 75 BPM)</option>` +
          `<option value="MEDIA">Médias (75 a 110 BPM)</option>` +
          `<option value="RAPIDA">Rápidas (&gt; 110 BPM)</option>` +
          sortedTempos.map(tp => `<option value="EXACT::${tp}">${/bpm/i.test(tp) ? tp : tp + " BPM"}</option>`).join("");
        tempoSel.value = curTempo;
      }

      document.getElementById("tag-cloud").innerHTML = tags.map(t => `<button onclick="selectTagFilter('${t.replace(/'/g, "\\'")}')" class="shrink-0 text-xs px-2.5 py-0.5 rounded-full border ${curTag === t ? "bg-indigo-600 text-white" : "bg-slate-800 text-slate-300 border-slate-700"}">${t}</button>`).join("");
    }
    function selectTagFilter(t) { const el = document.getElementById("filter-tag"); el.value = el.value === t ? "" : t; resetPageAndRenderSongs(); }
    function clearFilters() { ["search-input", "filter-tag", "filter-tom", "filter-dificuldade", "filter-tempo", "filter-vezes"].forEach(id => { const el = document.getElementById(id); if (el) el.value = ""; }); resetPageAndRenderSongs(); }
    function resetPageAndRenderSongs() { currentPage = 1; renderSongs(); }
    function changePage(d) { currentPage += d; renderSongs(); window.scrollTo({ top: 0 }); }
    function changePageSize() { pageSize = Number(document.getElementById("page-size-select").value) || 40; currentPage = 1; renderSongs(); }

    let songBankViewMode = localStorage.getItem("doxa_song_bank_view") || "cards";

    function setSongBankViewMode(mode) {
      songBankViewMode = (mode === "table") ? "table" : "cards";
      try { localStorage.setItem("doxa_song_bank_view", songBankViewMode); } catch (e) {}
      applySongBankViewToggleUi();
      renderSongs();
    }

    function applySongBankViewToggleUi() {
      const isCards = songBankViewMode !== "table";
      const bCards = document.getElementById("btn-bank-view-cards");
      const bTable = document.getElementById("btn-bank-view-table");
      const grid = document.getElementById("songs-cards-grid");
      const mob = document.getElementById("songs-mobile-cards");
      const tbl = document.getElementById("songs-table-wrap");

      if (bCards) bCards.className = isCards
        ? "px-2 py-1 rounded-md bg-amber-500 text-black font-black text-[11px] flex items-center gap-1 transition"
        : "px-2 py-1 rounded-md text-slate-400 hover:text-white font-bold text-[11px] flex items-center gap-1 transition";
      if (bTable) bTable.className = !isCards
        ? "px-2 py-1 rounded-md bg-amber-500 text-black font-black text-[11px] flex items-center gap-1 transition"
        : "px-2 py-1 rounded-md text-slate-400 hover:text-white font-bold text-[11px] flex items-center gap-1 transition";

      if (grid) grid.classList.toggle("hidden", !isCards);
      if (mob) mob.classList.add("hidden");
      if (tbl) tbl.classList.toggle("hidden", isCards);
    }

    function openSongDetailsModal(songId) {
      const s = songs.find(x => Number(x.id) === Number(songId));
      if (!s) return;
      const c = getResolvedSongDetails(s);
      const modal = document.getElementById("song-details-modal");
      if (!modal) return;

      document.getElementById("sdm-title").textContent = s.musica || "Música";
      document.getElementById("sdm-author").textContent = s.autor || "DOXA";
      document.getElementById("sdm-tom").textContent = "Tom: " + (s.tom || "-");
      const bpmEl = document.getElementById("sdm-bpm");
      if (bpmEl) {
        bpmEl.textContent = s.tempo ? (/bpm/i.test(s.tempo) ? s.tempo : s.tempo + " BPM") : "Sem BPM";
        bpmEl.classList.toggle("hidden", !s.tempo);
      }
      const difEl = document.getElementById("sdm-dif");
      if (difEl) {
        difEl.textContent = s.dificuldade || "";
        difEl.classList.toggle("hidden", !s.dificuldade);
      }
      document.getElementById("sdm-vezes").textContent = `${s.vezes || 0}x cantada`;

      const tagsWrap = document.getElementById("sdm-tags-wrap");
      const tags = parseTags(s.categoria);
      tagsWrap.innerHTML = tags.length
        ? tags.map(t => `<span class="text-[11px] px-2.5 py-0.5 rounded-full bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 font-bold">${t}</span>`).join("")
        : `<span class="text-[11px] text-slate-500">Sem categorias</span>`;

      const refBox = document.getElementById("sdm-ref-box");
      const refText = document.getElementById("sdm-ref-text");
      if (s.ref && s.ref.trim() && s.ref.trim() !== "-") {
        refText.textContent = s.ref;
        refBox.classList.remove("hidden");
      } else {
        refBox.classList.add("hidden");
      }

      const chk = document.getElementById("sdm-caderno-chk");
      if (chk) {
        chk.checked = (typeof cadernoSelectedSongIds !== "undefined") && cadernoSelectedSongIds.has(Number(s.id));
        chk.onchange = () => {
          if (typeof toggleCadernoSongSelection === "function") toggleCadernoSongSelection(s.id, chk.checked);
          document.querySelectorAll(`.caderno-song-chk[data-song-id="${s.id}"]`).forEach(el => { el.checked = chk.checked; });
        };
      }

      const isCached = offlineSavedChordKeys.has("chordText_v2_" + normalizeSongKey(s.musica)) || offlineSavedChordKeys.has(normalizeSongKey(s.musica));
      document.getElementById("sdm-primary-actions").innerHTML = `
        <button type="button" onclick="closeSongDetailsModal(); openSongFromBankInStageMode(${s.id});" class="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow">
          <i class="fa-solid fa-guitar"></i><span>Modo Palco${isCached ? " ✓" : ""}</span>
        </button>
        <button type="button" onclick="gerarPdfDoxaIndividual(${s.id}, 0)" class="py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-black flex items-center justify-center gap-1.5 shadow">
          <i class="fa-solid fa-file-pdf"></i><span>PDF DOXA</span>
        </button>`;

      document.getElementById("sdm-secondary-actions").innerHTML = `
        ${c.audio ? `<a href="${c.audio}" target="_blank" class="px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/30 border border-rose-500/30 text-rose-300 text-xs font-bold flex items-center gap-1.5"><i class="fa-brands fa-youtube"></i><span>YouTube</span></a>` : ""}
        ${c.cifra ? `<a href="${c.cifra}" target="_blank" class="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/30 border border-amber-500/30 text-amber-300 text-xs font-bold flex items-center gap-1.5"><i class="fa-solid fa-guitar"></i><span>Cifra Club</span></a>` : ""}
        ${c.letra ? `<a href="${c.letra}" target="_blank" class="px-3 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/30 border border-cyan-500/30 text-cyan-300 text-xs font-bold flex items-center gap-1.5"><i class="fa-solid fa-file-lines"></i><span>Letra</span></a>` : ""}
        ${isAdmin ? `<button type="button" onclick="closeSongDetailsModal(); openSongModal(${s.id});" class="ml-auto px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5"><i class="fa-solid fa-pen"></i><span>Editar</span></button><button type="button" onclick="closeSongDetailsModal(); deleteSong(${s.id});" class="px-3 py-1.5 rounded-xl bg-rose-600/20 border border-rose-500/30 text-rose-300 text-xs font-bold flex items-center gap-1.5"><i class="fa-solid fa-trash"></i><span>Excluir</span></button>` : ""}`;

      modal.classList.remove("hidden");
      modal.classList.add("flex");
    }

    function closeSongDetailsModal() {
      const modal = document.getElementById("song-details-modal");
      if (modal) { modal.classList.add("hidden"); modal.classList.remove("flex"); }
    }

    function renderSongs() {
      populateFilterOptions();
      const q = document.getElementById("search-input").value.toLowerCase().trim();
      const tag = document.getElementById("filter-tag").value, tom = document.getElementById("filter-tom").value, dif = document.getElementById("filter-dificuldade").value;
      const tempoFilter = document.getElementById("filter-tempo")?.value || "";
      const vezesFilter = document.getElementById("filter-vezes")?.value || "";

      let filtered = songs.filter(s => {
        const tags = parseTags(s.categoria);
        const matchText = (!q || (s.musica && s.musica.toLowerCase().includes(q)) || (s.autor && s.autor.toLowerCase().includes(q)) || (s.ref && s.ref.toLowerCase().includes(q)));
        if (!matchText || (tag && !tags.includes(tag)) || (tom && s.tom !== tom) || (dif && s.dificuldade !== dif)) return false;

        if (tempoFilter) {
          const bpm = extractNumericBpm(s.tempo);
          const tLower = String(s.tempo || "").toLowerCase();
          if (tempoFilter === "LENTA" && !( (bpm > 0 && bpm < 75) || tLower.includes("lent") )) return false;
          if (tempoFilter === "MEDIA" && !( (bpm >= 75 && bpm <= 110) || tLower.includes("med") || tLower.includes("méd") )) return false;
          if (tempoFilter === "RAPIDA" && !( bpm > 110 || tLower.includes("rap") || tLower.includes("ráp") )) return false;
          if (tempoFilter.startsWith("EXACT::") && String(s.tempo || "").trim() !== tempoFilter.slice(7)) return false;
        }

        const vz = Number(s.vezes) || 0;
        if (vezesFilter === "ZERO" && vz !== 0) return false;
        if (vezesFilter === "1_A_5" && (vz < 1 || vz > 5)) return false;
        if (vezesFilter === "MAIS_5" && vz <= 5) return false;
        return true;
      });

      if (vezesFilter === "ORD_DESC") filtered.sort((a, b) => (Number(b.vezes) || 0) - (Number(a.vezes) || 0));
      else if (vezesFilter === "ORD_ASC") filtered.sort((a, b) => (Number(a.vezes) || 0) - (Number(b.vezes) || 0));

      const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
      currentPage = Math.min(Math.max(1, currentPage), totalPages);
      const pageItems = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
      document.getElementById("pagination-info").textContent = `${filtered.length} músicas`;
      document.getElementById("pagination-current").textContent = `${currentPage}/${totalPages}`;
      document.getElementById("btn-prev-page").disabled = currentPage <= 1;
      document.getElementById("btn-next-page").disabled = currentPage >= totalPages;

      applySongBankViewToggleUi();
      const cardsGridEl = document.getElementById("songs-cards-grid");
      if (cardsGridEl) {
        cardsGridEl.innerHTML = pageItems.map(s => {
          const isCached = offlineSavedChordKeys.has("chordText_v2_" + normalizeSongKey(s.musica)) || offlineSavedChordKeys.has(normalizeSongKey(s.musica));
          const isSelCad = (typeof cadernoSelectedSongIds !== "undefined") && cadernoSelectedSongIds.has(Number(s.id));
          return `
            <div onclick="openSongDetailsModal(${s.id})" class="group bg-slate-900 hover:bg-slate-800/90 border ${isSelCad ? 'border-amber-400 ring-1 ring-amber-400/50' : 'border-slate-800 hover:border-amber-500/50'} rounded-2xl p-3.5 cursor-pointer transition shadow-md flex items-start justify-between gap-2.5">
              <div class="flex items-start gap-2.5 min-w-0 flex-1">
                <input type="checkbox" data-song-id="${s.id}" ${isSelCad ? "checked" : ""} onclick="event.stopPropagation()" onchange="if(typeof toggleCadernoSongSelection==='function') toggleCadernoSongSelection(${s.id}, this.checked); renderSongs();" title="Selecionar para o Caderno de Ensaio" class="caderno-song-chk mt-1 w-4 h-4 accent-amber-500 rounded cursor-pointer shrink-0" />
                <div class="min-w-0 flex-1">
                  <h3 class="font-extrabold text-white group-hover:text-amber-300 text-sm leading-snug truncate transition">${s.musica}</h3>
                  <p class="text-xs text-slate-400 truncate mt-0.5">${s.autor || "DOXA"}${isCached ? ' <span class="text-emerald-400 font-bold" title="Disponível offline">• Offline</span>' : ""}</p>
                </div>
              </div>
              <span class="px-2.5 py-1 rounded-xl bg-black border border-amber-500/35 text-amber-300 font-black text-xs shrink-0">${s.tom || "-"}</span>
            </div>`;
        }).join("") || `<div class="col-span-full text-center py-10 text-xs text-slate-500">Nenhuma música encontrada com esses filtros.</div>`;
      }

      document.getElementById("songs-mobile-cards").innerHTML = pageItems.map(s => {
        const c = getResolvedSongDetails(s), sM = String(c.musica).replace(/'/g, "\\'"), sA = String(c.autor || "").replace(/'/g, "\\'");
        return `<div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 space-y-2">
          <div class="flex justify-between"><div><h3 class="font-bold text-white text-sm">${s.musica}</h3><p class="text-xs text-slate-400">${s.autor || "DOXA"}${s.tempo ? ` • ${/bpm/i.test(s.tempo) ? s.tempo : s.tempo + " BPM"}` : ""}</p></div><span class="px-2.5 py-1 rounded-xl bg-slate-800 text-amber-400 font-bold text-xs">${s.tom || "-"}</span></div>
          <div class="flex items-center justify-between pt-2 border-t border-slate-800">
            <span class="text-xs text-slate-400">${s.vezes || 0}x</span>
            <div class="flex flex-wrap items-center gap-1.5">
              ${c.audio ? `<a href="${c.audio}" target="_blank" title="YouTube" class="w-8 h-8 rounded-lg bg-rose-500/15 text-rose-400 flex items-center justify-center"><i class="fa-brands fa-youtube"></i></a>` : ""}
              ${c.cifra ? `<a href="${c.cifra}" target="_blank" title="Cifra Club" class="w-8 h-8 rounded-lg bg-amber-500/15 text-amber-400 flex items-center justify-center"><i class="fa-solid fa-guitar"></i></a>` : ""}
              ${c.letra ? `<a href="${c.letra}" target="_blank" title="Letra da Música" class="w-8 h-8 rounded-lg bg-cyan-500/15 text-cyan-300 flex items-center justify-center"><i class="fa-solid fa-file-lines"></i></a>` : ""}
              
              ${isAdmin ? `<button onclick="openSongModal(${s.id})" class="w-8 h-8 rounded-lg bg-slate-800 text-slate-300"><i class="fa-solid fa-pen text-xs"></i></button>` : ""}
            </div>
          </div>
        </div>`;
      }).join("");

      document.getElementById("songs-tbody").innerHTML = pageItems.map(s => {
        const c = getResolvedSongDetails(s), sM = String(c.musica).replace(/'/g, "\\'"), sA = String(c.autor || "").replace(/'/g, "\\'");
        return `<tr class="hover:bg-slate-800/50">
          <td class="py-3 px-4"><div class="font-bold text-white">${s.musica}</div><div class="text-xs text-slate-400">${s.autor || "DOXA"}</div></td>
          <td class="py-3 px-3 text-center"><span class="px-2.5 py-1 rounded-lg bg-slate-800 text-amber-400 font-bold text-xs">${s.tom || "-"}</span></td>
          <td class="py-3 px-3 text-center text-xs text-slate-300">${s.tempo || "-"}</td>
          <td class="py-3 px-4 text-xs text-indigo-300">${s.categoria || "-"}</td>
          <td class="py-3 px-3 text-center text-xs text-slate-300">${s.dificuldade || "-"}</td>
          <td class="py-3 px-4 text-xs text-slate-300">${s.ref || "-"}</td>
          <td class="py-3 px-3 text-center text-xs font-bold">${s.vezes || 0}x</td>
          <td class="py-3 px-4 text-right space-x-1 whitespace-nowrap">
            ${c.audio ? `<a href="${c.audio}" target="_blank" title="YouTube" class="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-400"><i class="fa-brands fa-youtube"></i></a>` : ""}
            ${c.cifra ? `<a href="${c.cifra}" target="_blank" title="Cifra Club" class="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-amber-500/15 hover:bg-amber-500/30 text-amber-400"><i class="fa-solid fa-guitar"></i></a>` : ""}
            ${c.letra ? `<a href="${c.letra}" target="_blank" title="Letra da Música" class="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/30 text-cyan-300"><i class="fa-solid fa-file-lines"></i></a>` : ""}
            
            ${isAdmin ? `<button onclick="openSongModal(${s.id})" class="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-slate-800 text-slate-300"><i class="fa-solid fa-pen"></i></button><button onclick="deleteSong(${s.id})" class="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-slate-800 text-rose-400"><i class="fa-solid fa-trash"></i></button>` : ""}
          </td>
        </tr>`;
      }).join("");
      updateBadges();
    }

    let _editingSongOriginalMeta = null;
    function openSongModal(id = null) {
      if (!isAdmin) return;
      document.getElementById("song-form").reset();
      _editingSongOriginalMeta = null;
      if (id) {
        const s = songs.find(x => Number(x.id) === Number(id));
        if (s) {
          _editingSongOriginalMeta = { id: s.id, musica: s.musica || "", autor: s.autor || "" };
          document.getElementById("song-modal-title").textContent = "Editar Música";
          document.getElementById("song-id").value = s.id; document.getElementById("song-musica").value = s.musica;
          document.getElementById("song-autor").value = s.autor || ""; document.getElementById("song-tom").value = s.tom || "";
          document.getElementById("song-tempo").value = s.tempo || ""; document.getElementById("song-dificuldade").value = s.dificuldade || "";
          document.getElementById("song-vezes").value = s.vezes || 0; document.getElementById("song-categoria").value = s.categoria || "";
          document.getElementById("song-ref").value = s.ref || ""; document.getElementById("song-audio").value = s.audio || "";
          document.getElementById("song-cifra").value = s.cifra || "";
          const elLetra = document.getElementById("song-letra"); if (elLetra) elLetra.value = s.letra || "";
          document.getElementById("song-cifra-doxa").value = s.cifraDoxa || "";
        }
      } else {
        document.getElementById("song-modal-title").textContent = "Nova Música";
        document.getElementById("song-id").value = "";
      }
      document.getElementById("song-modal").classList.remove("hidden"); document.getElementById("song-modal").classList.add("flex");
    }
    function closeSongModal() { document.getElementById("song-modal").classList.add("hidden"); document.getElementById("song-modal").classList.remove("flex"); }
    function saveSong(e) {
      e.preventDefault(); if (!isAdmin) return;
      const id = document.getElementById("song-id").value;
      const elLetra = document.getElementById("song-letra");
      const payload = {
        id: id ? Number(id) : Date.now(),
        musica: document.getElementById("song-musica").value.trim(), autor: document.getElementById("song-autor").value.trim(),
        tom: document.getElementById("song-tom").value.trim(), tempo: document.getElementById("song-tempo").value.trim(),
        dificuldade: document.getElementById("song-dificuldade").value.trim(), vezes: Number(document.getElementById("song-vezes").value) || 0,
        categoria: document.getElementById("song-categoria").value.trim(), ref: document.getElementById("song-ref").value.trim(),
        audio: document.getElementById("song-audio").value.trim(), cifra: document.getElementById("song-cifra").value.trim(),
        letra: elLetra ? elLetra.value.trim() : "", cifraDoxa: document.getElementById("song-cifra-doxa").value.trim()
      };
      const isEdit = !!id;
      if (isEdit) {
        let idx = songs.findIndex(s => Number(s.id) === Number(id));
        if (idx === -1 && _editingSongOriginalMeta) {
          idx = songs.findIndex(s => normalizeSongKey(s.musica) === normalizeSongKey(_editingSongOriginalMeta.musica));
        }
        if (idx > -1) songs[idx] = Object.assign({}, songs[idx], payload);
        else songs.unshift(payload);
      } else {
        songs.unshift(payload);
      }
      const origMeta = _editingSongOriginalMeta || {};
      _editingSongOriginalMeta = null;
      dbPut("catalog", "mainData", { songs, repertorios, constantes: sheetConstants, folderUrl: fixedFolderUrl });
      closeSongModal(); renderSongs();
      pushToGoogleSheet({
        action: "saveSong",
        isEdit: isEdit,
        originalMusica: isEdit ? (origMeta.musica || payload.musica) : "",
        originalAutor: isEdit ? (origMeta.autor || "") : "",
        song: payload
      });
    }
    function deleteSong(id) {
      if (!isAdmin || !confirm("Excluir esta música do Banco de Músicas?")) return;
      const s = songs.find(x => x.id === id); if (!s) return;
      songs = songs.filter(x => x.id !== id); renderSongs(); pushToGoogleSheet({ action: "deleteSong", musica: s.musica });
    }

    // ============================================================================
    // 3. REPERTÓRIOS + MODO PALCO UNIFICADOS (COM BOTÃO PRÓXIMO CULTO CORRIGIDO)
    // ============================================================================
    function parseRepDate(dStr) {
      if (!dStr) return null;
      const clean = String(dStr).trim().split(/\s+/)[0];
      const p = clean.split(/[\/\-]/);
      if (p.length !== 3) return null;
      let day, month, year;
      if (p[0].length === 4) {
        year = parseInt(p[0], 10); month = parseInt(p[1], 10) - 1; day = parseInt(p[2], 10);
      } else {
        day = parseInt(p[0], 10); month = parseInt(p[1], 10) - 1; year = parseInt(p[2], 10);
        if (year < 100) year += 2000;
        if (month > 11 && day <= 12) { const tmp = day; day = month + 1; month = tmp - 1; }
      }
      const d = new Date(year, month, day, 12, 0, 0);
      return isNaN(d.getTime()) ? null : d;
    }
    function formatDatePtBr(d) { return d ? `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}` : ""; }

    function findNextUpcomingRepertorio() {
      if (repertorios.length === 0) return null;
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const valid = repertorios.map(r => ({ r, d: parseRepDate(r.dia) })).filter(x => x.d !== null);
      const upcoming = valid.filter(x => x.d.getTime() >= today.getTime()).sort((a, b) => a.d - b.d);
      if (upcoming.length > 0) return upcoming[0].r;
      const past = valid.sort((a, b) => b.d - a.d);
      return past.length > 0 ? past[0].r : repertorios[0];
    }

    function changeCalendarMonth(d) {
      calendarCurrentDate = new Date(calendarCurrentDate.getFullYear(), calendarCurrentDate.getMonth() + d, 1);
      renderCalendar();
    }

    function resetCalendarFilter() {
      const next = findNextUpcomingRepertorio();
      if (!next) return;
      selectedRepertorioId = next.id;
      const d = parseRepDate(next.dia);
      if (d) calendarCurrentDate = new Date(d.getFullYear(), d.getMonth(), 1);
      renderCalendar();
      renderFeaturedRepertorio(true);
      populatePalcoSelect();
    }

    function selectRepertorioById(repId, isNext = false) {
      selectedRepertorioId = Number(repId);
      const rep = repertorios.find(r => r.id === selectedRepertorioId);
      if (rep) {
        const d = parseRepDate(rep.dia);
        if (d) calendarCurrentDate = new Date(d.getFullYear(), d.getMonth(), 1);
      }
      renderCalendar();
      renderFeaturedRepertorio(isNext);
      populatePalcoSelect();
    }

    function selectRepertorioFromDropdown(val) {
      if (!val) return;
      selectRepertorioById(Number(val), false);
    }

    function renderCalendar() {
      const y = calendarCurrentDate.getFullYear(), m = calendarCurrentDate.getMonth();
      document.getElementById("calendar-month-label").textContent = new Date(y, m, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
      document.getElementById("cal-total-reps").textContent = repertorios.length;
      const first = new Date(y, m, 1).getDay(), days = new Date(y, m + 1, 0).getDate(), map = {};
      repertorios.forEach(r => { const d = parseRepDate(r.dia); if (d && d.getFullYear() === y && d.getMonth() === m) map[d.getDate()] = r; });

      const selRep = repertorios.find(r => r.id === selectedRepertorioId);
      const selDate = selRep ? parseRepDate(selRep.dia) : null;

      let html = "";
      for (let i = 0; i < first; i++) html += `<div class="h-8"></div>`;
      for (let day = 1; day <= days; day++) {
        const rep = map[day];
        const isSelected = selDate && selDate.getFullYear() === y && selDate.getMonth() === m && selDate.getDate() === day;
        html += rep
          ? `<button type="button" onclick="selectRepertorioById(${rep.id}, false)" class="h-8 rounded-xl font-bold transition flex flex-col items-center justify-center ${isSelected ? 'bg-indigo-600 text-white shadow ring-2 ring-amber-400' : 'bg-slate-800 text-amber-300 border border-amber-500/40 hover:bg-slate-700'}"><span>${day}</span><span class="w-1.5 h-1.5 rounded-full bg-amber-400"></span></button>`
          : `<div class="h-8 flex items-center justify-center text-slate-500">${day}</div>`;
      }
      document.getElementById("calendar-days-grid").innerHTML = html;
    }

    function renderFeaturedRepertorio(isNextBadge = false) {
      const nextRep = findNextUpcomingRepertorio();
      const rep = repertorios.find(r => r.id === selectedRepertorioId) || nextRep;
      if (!rep) return;
      selectedRepertorioId = rep.id;
      const dObj = parseRepDate(rep.dia);
      const badgeEl = document.getElementById("featured-rep-badge");
      if (badgeEl) badgeEl.textContent = (isNextBadge || (nextRep && nextRep.id === rep.id)) ? "Próximo Repertório" : "Culto Selecionado";
      document.getElementById("featured-rep-date").textContent = `${dObj ? formatDatePtBr(dObj) : rep.dia} • ${rep.culto}`;
      document.getElementById("featured-rep-actions").innerHTML = `
        <button onclick="scrollToPalcoInline()" class="px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-bold"><i class="fa-solid fa-guitar mr-1"></i>Ver Cifras Abaixo</button>
        <button onclick="salvarCultoOffline(${rep.id})" class="px-3 py-1.5 rounded-xl bg-teal-600 text-white text-xs font-bold">Baixar Offline</button>
        <button onclick="openReaperModal(${rep.id})" class="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold"><i class="fa-solid fa-sliders mr-1"></i>Reaper (.RPP)</button>
        <button onclick="mesclarEBaixarPdfRepertorio(${rep.id})" class="px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold">PDF Equipe</button>
        <button onclick="gerarPdfLetrasIgreja(${rep.id})" class="px-3 py-1.5 rounded-xl bg-amber-500 text-black text-xs font-black"><i class="fa-solid fa-book-open mr-1"></i>PDF Igreja (Letras)</button>
        <button onclick="openWhatsAppModal(${rep.id}, 'equipe')" class="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold">WA Equipe</button>
        <button onclick="openWhatsAppModal(${rep.id}, 'igreja')" class="px-3 py-1.5 rounded-xl bg-emerald-800 text-emerald-200 text-xs font-bold">WA Igreja</button>
        ${isAdmin ? `<button onclick="openRepertorioModal(${rep.id})" class="px-3 py-1.5 rounded-xl bg-amber-600 text-white text-xs font-bold"><i class="fa-solid fa-pen mr-1"></i>Editar</button><button onclick="deleteRepertorio(${rep.id})" class="px-2.5 py-1.5 rounded-xl bg-rose-600/20 text-rose-400 text-xs font-bold" title="Excluir Culto"><i class="fa-solid fa-trash"></i></button>` : ""}`;
      document.getElementById("featured-rep-body").innerHTML = `<h3 class="text-base font-extrabold text-white">${rep.tema}</h3><div class="grid grid-cols-1 sm:grid-cols-2 gap-2">${(rep.itens || []).map((it, i) => {
        const info = getResolvedSongDetails(it), sM = String(info.musica).replace(/'/g, "\\'"), sA = String(info.autor || "").replace(/'/g, "\\'");
        return `<div class="flex items-center justify-between bg-slate-800/70 px-3 py-2 rounded-xl border border-slate-700"><div class="min-w-0"><span class="text-[10px] font-bold uppercase text-indigo-400 block">${i + 1}. ${it.momento}</span><span class="text-xs font-bold text-white truncate block">${info.musica}</span></div><div class="flex items-center gap-1"><button type="button" onclick="document.getElementById('stage-song-card-${i}')?.scrollIntoView({behavior:'smooth'});" class="px-2 py-1 rounded bg-slate-900 border border-amber-500/30 text-amber-300 text-[10px] font-bold" title="Ir para cifra no Palco"><i class="fa-solid fa-guitar"></i></button><button type="button" onclick="gerarPdfDoxaIndividual(repertorios.find(r=>r.id===${rep.id})?.itens[${i}], 0)" class="px-2 py-1 rounded bg-slate-900 border border-amber-500/30 text-amber-300 text-[10px] font-bold" title="Baixar PDF oficial DOXA"><i class="fa-solid fa-file-pdf"></i></button><span class="px-2 py-1 rounded bg-slate-900 text-amber-400 font-bold text-xs">${info.tom}</span></div></div>`;
      }).join("")}</div>`;
    }

    function scrollToPalcoInline() {
      document.getElementById("palco-inline-section")?.scrollIntoView({ behavior: "smooth" });
    }

    function openStageWithRepertorio(id) {
      switchTab("repertorios");
      selectRepertorioById(id, false);
      setTimeout(scrollToPalcoInline, 150);
    }

    function renderRepertorios() {
      if (!selectedRepertorioId) {
        const n = findNextUpcomingRepertorio();
        if (n) {
          selectedRepertorioId = n.id;
          const d = parseRepDate(n.dia);
          if (d) calendarCurrentDate = new Date(d.getFullYear(), d.getMonth(), 1);
        }
      }
      renderCalendar();
      renderFeaturedRepertorio();
      populatePalcoSelect();
      updateBadges();
    }

    function populatePalcoSelect() {
      const sel = document.getElementById("palco-select-repertorio");
      if (!sel) return;
      sel.innerHTML = repertorios.map(r => `<option value="${r.id}">${r.dia} (${r.culto}) — ${r.tema}</option>`).join("");
      if (selectedRepertorioId) sel.value = selectedRepertorioId;
      renderPalco();
    }
    function toggleStageChordBox(i) { document.getElementById(`stage-chord-box-${i}`)?.classList.toggle("hidden"); }
    function toggleAllStageChords() { allStageChordsVisible = !allStageChordsVisible; document.querySelectorAll("[id^='stage-chord-box-']").forEach(b => b.classList.toggle("hidden", !allStageChordsVisible)); }

    function renderPalco() {
      const sel = document.getElementById("palco-select-repertorio");
      const rep = repertorios.find(r => r.id === Number(sel?.value || selectedRepertorioId)) || findNextUpcomingRepertorio();
      const container = document.getElementById("palco-content");
      if (!rep || !container) return;

      const repView = document.getElementById("view-repertorios");
      if (repView && !repView.classList.contains("hidden")) {
        document.getElementById("stage-pro-toolbar")?.classList.remove("hidden");
      }

      const jobs = [];
      container.innerHTML = (rep.itens || []).map((it, i) => {
        const info = getResolvedSongDetails(it), key = normalizeSongKey(info.musica), hasOff = offlineSavedChordKeys.has(key);
        const sM = String(info.musica).replace(/'/g, "\\'"), sA = String(info.autor || "").replace(/'/g, "\\'");
        const safeTom = String(info.tom || "-").replace(/'/g, "\\'");
        const bpmVal = extractNumericBpm(info.tempo) || 120;
        const tempoStr = info.tempo ? (/bpm/i.test(info.tempo) ? info.tempo : `${info.tempo} BPM`) : "";
        if (hasOff) jobs.push({ musica: info.musica, id: `offline-canvas-wrap-${i}` });

        return `<div id="stage-song-card-${i}" class="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3 shadow-lg">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div class="space-y-1.5 min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <span class="text-xs font-bold uppercase text-indigo-400">${i + 1}. ${it.momento}</span>
                ${tempoStr ? `<span class="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30"><i class="fa-solid fa-gauge-high mr-1"></i>${tempoStr}</span>` : ""}
              </div>
              <h4 class="text-xl font-extrabold text-white">${info.musica}</h4>
              <p class="text-xs text-slate-400">${info.autor}</p>
              <div class="flex flex-wrap items-center gap-2 pt-1">
                ${info.audio ? `<a href="${info.audio}" target="_blank" class="px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 text-xs font-bold flex items-center gap-1.5"><i class="fa-brands fa-youtube"></i><span>YouTube</span></a>` : ""}
                ${info.cifra ? `<a href="${info.cifra}" target="_blank" class="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 text-xs font-bold flex items-center gap-1.5"><i class="fa-solid fa-guitar"></i><span>Cifra Club</span></a>` : ""}
                ${info.letra ? `<a href="${info.letra}" target="_blank" class="px-3 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/30 text-xs font-bold flex items-center gap-1.5"><i class="fa-solid fa-file-lines"></i><span>Letra</span></a>` : ""}
                ${info.hasFile ? `<a href="${info.viewUrl}" target="_blank" class="px-3 py-1.5 rounded-xl bg-emerald-500/20 text-emerald-300 text-xs font-bold">Abrir Cifra</a><button onclick="baixarCifraIndividual('${sM}','${sA}','${info.fileId}','${info.viewUrl}')" class="px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-bold"><i class="fa-solid fa-download mr-1"></i>Baixar PDF</button><button onclick="toggleStageChordBox(${i})" class="px-3 py-1.5 rounded-xl bg-slate-800 text-indigo-300 text-xs font-bold">Mostrar/Ocultar</button>` : ""}
                <button type="button" onclick="openSongChordFullscreen(${i})" class="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center gap-1.5 shadow"><i class="fa-solid fa-expand"></i><span>Tela Cheia</span></button>
                <button type="button" onclick="activateInteractiveChordMode(${i}, false)" class="btn-interactive-chord px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 text-xs font-extrabold flex items-center gap-1.5"><i class="fa-solid fa-bolt"></i><span>Modo Interativo (Transpor Tom)</span></button>
              </div>
            </div>
            <div class="text-center bg-slate-800 border border-amber-500/40 rounded-2xl px-5 py-2.5 shrink-0">
              <span class="text-[10px] text-slate-400 block">TOM</span>
              <span id="stage-tom-val-${i}" class="text-2xl font-black text-amber-400">${info.tom}</span>
              <div class="tom-shift-controls flex items-center justify-center gap-1 mt-1.5 pt-1 border-t border-slate-700">
                <button type="button" onclick="shiftStageSongKey(${i}, '${safeTom}', -1)" class="w-7 h-6 rounded bg-slate-900 hover:bg-amber-500 hover:text-black text-slate-200 text-xs font-black" title="Baixar meio tom (-1) na cifra inteira">-</button>
                <button type="button" onclick="startStageMetronomeAt(${bpmVal})" class="px-2 h-6 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 text-[10px] font-extrabold" title="Tocar Metrônomo neste BPM">🥁 ${bpmVal}</button>
                <button type="button" onclick="shiftStageSongKey(${i}, '${safeTom}', 1)" class="w-7 h-6 rounded bg-slate-900 hover:bg-amber-500 hover:text-black text-slate-200 text-xs font-black" title="Subir meio tom (+1) na cifra inteira">+</button>
              </div>
            </div>
          </div>
          <div id="stage-chord-box-${i}" class="${allStageChordsVisible ? '' : 'hidden'} pt-3 border-t border-slate-800">
            ${hasOff ? `<div id="offline-canvas-wrap-${i}" class="w-full overflow-y-auto max-h-[750px] rounded-xl"></div>` : (info.hasFile ? `<iframe src="${info.previewUrl}" style="height:640px;" class="w-full rounded-xl bg-white"></iframe>` : "")}
          </div>
        </div>`;
      }).join("");
      jobs.forEach(j => renderOfflinePdfInCanvasContainer(j.musica, j.id));
    }

    function base64ToUint8Array(b64) {
      const bin = atob(b64), bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return bytes;
    }

    function uint8ArrayToBase64(bytes) {
      let binary = "";
      for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
      return btoa(binary);
    }

    function sanitizePdfWinAnsi(str) {
      if (!str) return "";
      return String(str)
        .replace(/[\u2013\u2014]/g, "-")
        .replace(/[\u2018\u2019]/g, "'")
        .replace(/[\u201C\u201D]/g, '"')
        .replace(/[\u2022]/g, "-")
        .replace(/[^\x20-\x7E\xA0-\xFF]/g, "")
        .trim();
    }

    function wrapPdfTextLines(text, maxChars) {
      const words = sanitizePdfWinAnsi(text).split(/\s+/).filter(Boolean);
      const lines = [];
      let cur = "";
      words.forEach(w => {
        if ((cur + " " + w).trim().length <= maxChars) cur = (cur + " " + w).trim();
        else { if (cur) lines.push(cur); cur = w; }
      });
      if (cur) lines.push(cur);
      return lines;
    }

    async function mesclarEBaixarPdfRepertorio(repId) {
      const rep = repertorios.find(r => r.id === Number(repId)); if (!rep) return;
      const modal = document.getElementById("pdf-modal"), statusEl = document.getElementById("pdf-merge-status"), btn = document.getElementById("btn-download-merged-pdf");
      btn.classList.add("hidden"); modal.classList.remove("hidden"); modal.classList.add("flex");
      statusEl.innerHTML = `<div class="p-4 bg-slate-800 rounded-xl"><i class="fa-solid fa-spinner fa-spin mr-2 text-rose-400"></i>A unir PDFs e incluir versículos propostos...</div>`;
      try {
        const repItems = rep.itens || [];
        const resolvedList = repItems.map(it => ({ it, info: getResolvedSongDetails(it) }));
        const payload = resolvedList.map(({ info }) => ({ musica: info.musica, autor: info.autor, fileId: info.fileId, cifraDoxa: info.viewUrl }));
        const res = await fetch(`${scriptUrl}?action=obterPdfsRepertorio&itens=${encodeURIComponent(JSON.stringify(payload))}`);
        const data = await res.json();
        const merged = await PDFLib.PDFDocument.create();
        const fontBold = await merged.embedFont(PDFLib.StandardFonts.HelveticaBold);
        const fontReg = await merged.embedFont(PDFLib.StandardFonts.Helvetica);

        // 1. PÁGINA DE CAPA / ROTEIRO DE MINISTRAÇÃO COM VERSÍCULOS PROPOSTOS
        const cover = merged.addPage([595.28, 841.89]); // A4
        const cw = cover.getWidth(), ch = cover.getHeight();
        cover.drawRectangle({ x: 0, y: ch - 105, width: cw, height: 105, color: PDFLib.rgb(0.06, 0.06, 0.08) });
        cover.drawRectangle({ x: 0, y: ch - 109, width: cw, height: 4, color: PDFLib.rgb(0.79, 0.64, 0.29) });

        const dObj = parseRepDate(rep.dia);
        const dateLabel = dObj ? formatDatePtBr(dObj) : (rep.dia || "");
        cover.drawText("DOXA - ROTEIRO DE MINISTRACAO & VERSICULOS", { x: 40, y: ch - 42, size: 16, font: fontBold, color: PDFLib.rgb(0.91, 0.78, 0.45) });
        cover.drawText(sanitizePdfWinAnsi(`${dateLabel}  |  ${rep.culto || "Culto"}`), { x: 40, y: ch - 66, size: 12, font: fontBold, color: PDFLib.rgb(1, 1, 1) });
        if (rep.tema) {
          cover.drawText(sanitizePdfWinAnsi(`Tema: ${rep.tema}`), { x: 40, y: ch - 88, size: 11, font: fontReg, color: PDFLib.rgb(0.85, 0.85, 0.88) });
        }

        let yCur = ch - 142;
        resolvedList.forEach(({ it, info }, idx) => {
          if (yCur < 85) return;
          const bpmTxt = info.tempo ? ` | ${/bpm/i.test(info.tempo) ? info.tempo : info.tempo + " BPM"}` : "";
          const headerLine = sanitizePdfWinAnsi(`${idx + 1}. [${it.momento || "Louvor"}] ${info.musica}  (Tom: ${info.tom || "-"}${bpmTxt})`);
          const refText = (info.ref && info.ref !== "-") ? info.ref : "";

          cover.drawRectangle({ x: 36, y: yCur - (refText ? 34 : 18), width: cw - 72, height: refText ? 52 : 34, color: PDFLib.rgb(0.97, 0.97, 0.98), borderColor: PDFLib.rgb(0.84, 0.76, 0.55), borderWidth: 0.8 });
          cover.drawText(headerLine.slice(0, 88), { x: 46, y: yCur + 2, size: 11, font: fontBold, color: PDFLib.rgb(0.08, 0.08, 0.10) });

          if (refText) {
            const refLines = wrapPdfTextLines(`Versiculo proposto: ${refText}`, 86).slice(0, 2);
            refLines.forEach((ln, li) => {
              cover.drawText(ln, { x: 46, y: yCur - 14 - (li * 12), size: 9.5, font: fontReg, color: PDFLib.rgb(0.45, 0.34, 0.10) });
            });
            yCur -= 64;
          } else {
            cover.drawText(sanitizePdfWinAnsi(`Autor: ${info.autor || "DOXA"}`), { x: 46, y: yCur - 13, size: 9, font: fontReg, color: PDFLib.rgb(0.42, 0.42, 0.48) });
            yCur -= 46;
          }
        });

        // 2. MESCLA AS CIFRAS E CARIMBA O VERSÍCULO PROPOSTO NO TOPO DA 1ª PÁGINA DE CADA MÚSICA
        let count = 0;
        const arqs = data.arquivos || [];
        for (let i = 0; i < arqs.length; i++) {
          const arq = arqs[i];
          const meta = resolvedList[i] || { it: {}, info: {} };
          if (arq && arq.encontrado && arq.pdfBase64) {
            const doc = await PDFLib.PDFDocument.load(base64ToUint8Array(arq.pdfBase64), { ignoreEncryption: true });
            const copiedPages = await merged.copyPages(doc, doc.getPageIndices());
            copiedPages.forEach((p, pIdx) => {
              if (pIdx === 0 && meta.info && meta.info.ref && meta.info.ref !== "-") {
                const pw = p.getWidth(), ph = p.getHeight();
                const barH = 22;
                p.drawRectangle({ x: 18, y: ph - barH - 6, width: pw - 36, height: barH, color: PDFLib.rgb(0.98, 0.96, 0.90), borderColor: PDFLib.rgb(0.79, 0.64, 0.29), borderWidth: 0.7 });
                const stampTxt = sanitizePdfWinAnsi(`${i + 1}. ${meta.it.momento || ""} | Tom: ${meta.info.tom || "-"} | Versiculo: ${meta.info.ref}`);
                p.drawText(stampTxt.slice(0, 105), { x: 26, y: ph - barH + 1, size: 8.5, font: fontBold, color: PDFLib.rgb(0.32, 0.23, 0.05) });
              }
              merged.addPage(p);
            });
            count++;
          }
        }
        if (count > 0) {
          btn.href = URL.createObjectURL(new Blob([await merged.save()], { type: "application/pdf" }));
          btn.download = `Repertorio_DOXA_${String(rep.dia || "").replace(/[\\/:]/g, "-")}.pdf`;
          btn.classList.remove("hidden"); btn.classList.add("inline-flex"); btn.click();
        }
        statusEl.innerHTML = `<div class="p-4 bg-slate-800 rounded-xl font-bold text-white">${count} cifras mescladas + Capa de Ministração com Versículos Propostos!</div>`;
      } catch (e) { statusEl.innerHTML = `<div class="p-4 bg-rose-500/20 text-rose-300 rounded-xl">Erro ao mesclar PDF: ${e.message || e}</div>`; }
    }
    function closePdfModal() { document.getElementById("pdf-modal").classList.add("hidden"); document.getElementById("pdf-modal").classList.remove("flex"); }
    function gerarPdfRepertorioAtualPalco() { const sel = document.getElementById("palco-select-repertorio"); if (sel && sel.value) mesclarEBaixarPdfRepertorio(Number(sel.value)); }

    function openRepertorioModal(repId = null) {
      if (!isAdmin) { handleAdminButtonClick(); return; }
      document.getElementById("repertorio-form").reset();
      if (repId) {
        const rep = repertorios.find(r => r.id === Number(repId));
        if (!rep) return;
        document.getElementById("repertorio-modal-title").textContent = "Editar Repertório de Culto";
        document.getElementById("rep-edit-id").value = rep.id;
        document.getElementById("rep-dia").value = rep.dia || "";
        document.getElementById("rep-culto").value = rep.culto || "Domingo";
        document.getElementById("rep-tema").value = rep.tema || "";
        editingOriginalRepMeta = { id: rep.id, dia: rep.dia, tema: rep.tema, culto: rep.culto };
        draftRepertorioItems = (rep.itens || []).map(it => Object.assign({}, it));
      } else {
        document.getElementById("repertorio-modal-title").textContent = "Novo Repertório de Culto";
        document.getElementById("rep-edit-id").value = "";
        editingOriginalRepMeta = null;
        draftRepertorioItems = [];
      }
      renderDraftRepertorioItems();
      document.getElementById("repertorio-modal").classList.remove("hidden"); document.getElementById("repertorio-modal").classList.add("flex");
    }
    function closeRepertorioModal() { document.getElementById("repertorio-modal").classList.add("hidden"); document.getElementById("repertorio-modal").classList.remove("flex"); }
    function filterRepSongsDropdown() {
      const q = document.getElementById("rep-item-song-search").value.toLowerCase().trim(), drop = document.getElementById("dropdown-rep-songs");
      const matched = songs.filter(s => !q || (s.musica && s.musica.toLowerCase().includes(q))).slice(0, 40);
      drop.innerHTML = matched.map(s => `<button type="button" onclick="document.getElementById('rep-item-song-id').value=${s.id};document.getElementById('rep-item-song-search').value='${s.musica.replace(/'/g, "\\'")}';document.getElementById('dropdown-rep-songs').classList.add('hidden');" class="w-full text-left px-3 py-2 text-xs text-white hover:bg-amber-600/25 block">${s.musica} (${s.tom || "-"})</button>`).join("");
      drop.classList.remove("hidden");
    }
    function addSongToDraftRepertorio() {
      const searchText = document.getElementById("rep-item-song-search").value.trim();
      const s = songs.find(x => x.id === Number(document.getElementById("rep-item-song-id").value)) || findFullSongByName(searchText);
      if (!s && !searchText) return;
      draftRepertorioItems.push({
        momento: document.getElementById("rep-item-momento").value || "Adoração",
        musica: s ? s.musica : searchText,
        autor: s ? (s.autor || "") : "",
        tom: s ? (s.tom || "") : "",
        ref: s ? (s.ref || "") : "",
        fileId: s ? (s.fileId || "") : ""
      });
      document.getElementById("rep-item-song-id").value = ""; document.getElementById("rep-item-song-search").value = "";
      renderDraftRepertorioItems();
    }
    function moveDraftItem(idx, dir) {
      const target = idx + dir;
      if (target < 0 || target >= draftRepertorioItems.length) return;
      const tmp = draftRepertorioItems[idx]; draftRepertorioItems[idx] = draftRepertorioItems[target]; draftRepertorioItems[target] = tmp;
      renderDraftRepertorioItems();
    }
    function renderDraftRepertorioItems() {
      document.getElementById("rep-draft-items").innerHTML = draftRepertorioItems.map((it, i) => `
        <div class="flex flex-wrap items-center justify-between gap-2 bg-slate-900 px-3 py-2 rounded-lg text-xs border border-slate-800">
          <div class="flex items-center gap-2 flex-1 min-w-[180px]">
            <span class="text-amber-400 font-bold">${i + 1}.</span>
            <input type="text" value="${(it.momento || '').replace(/"/g, '&quot;')}" onchange="draftRepertorioItems[${i}].momento=this.value" class="w-28 px-2 py-1 bg-slate-800 border border-slate-700 rounded text-amber-300 font-semibold text-xs" />
            <span class="font-bold text-white truncate flex-1">${it.musica}</span>
            <input type="text" value="${(it.tom || '').replace(/"/g, '&quot;')}" onchange="draftRepertorioItems[${i}].tom=this.value" placeholder="Tom" class="w-12 px-1.5 py-1 bg-slate-800 border border-slate-700 rounded text-center text-amber-400 font-bold text-xs" />
          </div>
          <div class="flex items-center gap-1">
            <button type="button" onclick="moveDraftItem(${i},-1)" class="w-6 h-6 rounded bg-slate-800 text-slate-300 hover:text-white">↑</button>
            <button type="button" onclick="moveDraftItem(${i},1)" class="w-6 h-6 rounded bg-slate-800 text-slate-300 hover:text-white">↓</button>
            <button type="button" onclick="draftRepertorioItems.splice(${i},1);renderDraftRepertorioItems();" class="w-6 h-6 rounded bg-rose-600/20 text-rose-400">×</button>
          </div>
        </div>`).join("");
    }
    async function saveRepertorio(e) {
      e.preventDefault(); if (!isAdmin || draftRepertorioItems.length === 0) return;
      const editId = document.getElementById("rep-edit-id").value;
      const payload = {
        id: editId ? Number(editId) : Date.now(),
        dia: document.getElementById("rep-dia").value.trim(),
        culto: document.getElementById("rep-culto").value.trim(),
        tema: document.getElementById("rep-tema").value.trim(),
        itens: [...draftRepertorioItems]
      };
      if (editId) {
        const idx = repertorios.findIndex(r => r.id === Number(editId));
        if (idx > -1) repertorios[idx] = payload;
      } else {
        repertorios.unshift(payload);
      }
      selectedRepertorioId = payload.id;
      await dbPut("catalog", "mainData", { songs, repertorios, constantes: sheetConstants, folderUrl: fixedFolderUrl });
      closeRepertorioModal(); renderRepertorios();
      pushToGoogleSheet({ action: editId ? "updateRepertorio" : "saveRepertorio", original: editingOriginalRepMeta, repertorio: payload });
    }
    async function deleteRepertorio(repId) {
      if (!isAdmin || !confirm("Deseja realmente excluir este repertório da planilha?")) return;
      const target = repertorios.find(r => r.id === Number(repId)); if (!target) return;
      repertorios = repertorios.filter(r => r.id !== Number(repId));
      if (selectedRepertorioId === Number(repId)) selectedRepertorioId = null;
      await dbPut("catalog", "mainData", { songs, repertorios, constantes: sheetConstants, folderUrl: fixedFolderUrl });
      renderRepertorios();
      pushToGoogleSheet({ action: "deleteRepertorio", original: { dia: target.dia, tema: target.tema, culto: target.culto }, repertorio: target });
    }

    // ============================================================================
    // 4. ESTÚDIO MIDI & HOLYRICS (PLAYER YOUTUBE DIRETO + GABARITO + GERADOR .MID)
    // ============================================================================
    let midiStudioSong = null;
    let midiSlides = []; // [{ text, timeSec, midiNote }]
    let midiTapIndex = 0;
    let ytPlayerInstance = null;
    let ytDirectCurrentTime = 0;
    let ytDirectIsPlaying = false;
    let manualTimerRunning = false;
    let manualTimerStartMs = 0;
    let manualTimerAccumSec = 0;
    let midiClockInterval = null;

    // Escuta o tempo exato diretamente do iframe do YouTube (sem travar se a API externa atrasar)
    window.addEventListener("message", (event) => {
      if (!event.origin || !event.origin.includes("youtube")) return;
      try {
        const data = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
        if (data && data.event === "infoDelivery" && data.info) {
          if (typeof data.info.currentTime === "number") {
            ytDirectCurrentTime = data.info.currentTime;
          }
          if (typeof data.info.playerState === "number") {
            ytDirectIsPlaying = (data.info.playerState === 1);
          }
        }
      } catch (e) {}
    });

    function pingYoutubeIframeForTime() {
      const iframe = document.getElementById("midi-yt-iframe-target");
      if (iframe && iframe.contentWindow) {
        try {
          iframe.contentWindow.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*");
        } catch (e) {}
      }
    }

    function filterMidiSongsDropdown() {
      const q = (document.getElementById("midi-song-search")?.value || "").toLowerCase().trim();
      const drop = document.getElementById("dropdown-midi-songs");
      if (!drop) return;
      const matched = songs.filter(s => !q || (s.musica && s.musica.toLowerCase().includes(q)) || (s.autor && s.autor.toLowerCase().includes(q))).slice(0, 40);
      drop.innerHTML = matched.map(s => `<button type="button" onclick="selectSongForMidiStudio(${s.id})" class="w-full text-left px-3 py-2 text-xs text-white hover:bg-cyan-600/25 flex justify-between"><span><strong>${s.musica}</strong> (${s.autor || "DOXA"})</span><span class="text-amber-400 font-bold">${s.tempo ? s.tempo + " BPM" : (s.tom || "-")}</span></button>`).join("");
      drop.classList.remove("hidden");
    }

    function selectSongForMidiStudio(songId) {
      const s = songs.find(x => Number(x.id) === Number(songId));
      if (!s) return;
      midiStudioSong = getResolvedSongDetails(s);
      document.getElementById("midi-song-search").value = `${midiStudioSong.musica} (${midiStudioSong.autor})`;
      document.getElementById("dropdown-midi-songs").classList.add("hidden");

      const bpm = extractNumericBpm(midiStudioSong.tempo);
      if (bpm >= 40 && bpm <= 240) document.getElementById("midi-bpm-input").value = bpm;

      const letraBtn = document.getElementById("midi-open-letra-btn");
      const rawLetraUrl = midiStudioSong.letra || `https://www.letras.mus.br/?q=${encodeURIComponent(midiStudioSong.musica + " " + midiStudioSong.autor)}`;
      if (letraBtn) {
        letraBtn.href = rawLetraUrl;
        letraBtn.classList.remove("hidden");
        letraBtn.classList.add("inline-flex");
      }

      const audioUrl = midiStudioSong.audio || s.audio || "";
      document.getElementById("midi-youtube-url").value = audioUrl;
      if (audioUrl) {
        loadYoutubeForMidiStudio();
      } else {
        document.getElementById("midi-yt-container").innerHTML = `<div class="p-4 text-center text-xs text-amber-300">Esta música ainda não tem link do YouTube na planilha. Cole um link do YouTube acima e clique em <strong>Carregar Vídeo</strong>.</div>`;
      }
    }

    function extractYoutubeVideoId(url) {
      if (!url) return "";
      const str = String(url).trim();
      const mShort = str.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/);
      if (mShort && mShort[1]) return mShort[1];
      const mParam = str.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
      if (mParam && mParam[1]) return mParam[1];
      const mPath = str.match(/\/(?:embed|v|shorts|live)\/([a-zA-Z0-9_-]{11})/);
      if (mPath && mPath[1]) return mPath[1];
      if (/^[a-zA-Z0-9_-]{11}$/.test(str)) return str;
      return "";
    }

    function loadYoutubeForMidiStudio() {
      const url = document.getElementById("midi-youtube-url").value.trim();
      const vid = extractYoutubeVideoId(url);
      const wrap = document.getElementById("midi-yt-container");
      if (!vid) {
        wrap.innerHTML = `<span class="text-rose-400 p-3 text-center">Link do YouTube inválido. Cole um link como https://www.youtube.com/watch?v=...</span>`;
        return;
      }

      ytDirectCurrentTime = 0;
      ytDirectIsPlaying = false;
      resetManualMidiTimer();

      const originParam = window.location.origin.startsWith("http")
        ? `&origin=${encodeURIComponent(window.location.origin)}`
        : "";
      const embedSrc = `https://www.youtube.com/embed/${vid}?enablejsapi=1&playsinline=1&rel=0${originParam}`;

      wrap.innerHTML = `
        <div class="w-full h-full flex flex-col">
          <iframe
            id="midi-yt-iframe-target"
            src="${embedSrc}"
            onload="pingYoutubeIframeForTime()"
            class="w-full flex-1 border-0 bg-black"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            referrerpolicy="strict-origin-when-cross-origin"
            allowfullscreen>
          </iframe>
          <div class="bg-slate-950 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] border-t border-slate-800">
            <button type="button" onclick="toggleManualMidiTimer()" id="btn-manual-midi-timer" class="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-emerald-300 font-bold">
              ⏱️ Iniciar Cronômetro Manual
            </button>
            <button type="button" onclick="resetManualMidiTimer()" class="px-2 py-1 rounded bg-slate-900 text-slate-400 hover:text-white">
              Zerar
            </button>
            <a href="https://www.youtube.com/watch?v=${vid}" target="_blank" class="text-rose-400 hover:underline font-semibold ml-auto">
              Abrir no YouTube ↗
            </a>
          </div>
        </div>`;

      if (!window.YT) {
        const tag = document.createElement("script");
        tag.src = "https://www.youtube.com/iframe_api";
        document.head.appendChild(tag);
      }
      setTimeout(() => {
        pingYoutubeIframeForTime();
        if (window.YT && window.YT.Player) {
          try { ytPlayerInstance = new YT.Player("midi-yt-iframe-target"); } catch (e) {}
        }
      }, 600);

      startMidiReferenceClock();
    }

    function toggleManualMidiTimer() {
      const btn = document.getElementById("btn-manual-midi-timer");
      if (!manualTimerRunning) {
        manualTimerStartMs = performance.now();
        manualTimerRunning = true;
        if (btn) btn.innerHTML = "⏸️ Pausar Cronômetro";
      } else {
        manualTimerAccumSec += (performance.now() - manualTimerStartMs) / 1000;
        manualTimerRunning = false;
        if (btn) btn.innerHTML = "▶️ Continuar Cronômetro";
      }
      startMidiReferenceClock();
    }

    function resetManualMidiTimer() {
      manualTimerRunning = false;
      manualTimerAccumSec = 0;
      manualTimerStartMs = 0;
      const btn = document.getElementById("btn-manual-midi-timer");
      if (btn) btn.innerHTML = "⏱️ Iniciar Cronômetro Manual";
    }

    function loadLocalAudioForMidiStudio(input) {
      if (!input.files || !input.files[0]) return;
      const audioEl = document.getElementById("midi-local-audio");
      audioEl.src = URL.createObjectURL(input.files[0]);
      audioEl.classList.remove("hidden");
      startMidiReferenceClock();
    }

    function getMidiReferenceCurrentTime() {
      const localAudio = document.getElementById("midi-local-audio");
      if (localAudio && !localAudio.classList.contains("hidden") && (!localAudio.paused || localAudio.currentTime > 0)) {
        return localAudio.currentTime || 0;
      }
      if (manualTimerRunning) {
        return manualTimerAccumSec + (performance.now() - manualTimerStartMs) / 1000;
      }
      if (manualTimerAccumSec > 0) {
        return manualTimerAccumSec;
      }
      if (ytPlayerInstance && typeof ytPlayerInstance.getCurrentTime === "function") {
        try {
          const t = ytPlayerInstance.getCurrentTime();
          if (typeof t === "number" && t > 0) return t;
        } catch (e) {}
      }
      return ytDirectCurrentTime || 0;
    }

    function startMidiReferenceClock() {
      if (midiClockInterval) clearInterval(midiClockInterval);
      midiClockInterval = setInterval(() => {
        if (!ytDirectIsPlaying) pingYoutubeIframeForTime();
        const t = getMidiReferenceCurrentTime();
        const el = document.getElementById("midi-live-clock");
        if (el) el.textContent = formatTimeWithTenths(t);
      }, 100);
    }

    function formatTimeWithTenths(sec) {
      if (!sec || isNaN(sec) || sec < 0) return "00:00.0";
      const m = Math.floor(sec / 60);
      const s = (sec % 60).toFixed(1).padStart(4, "0");
      return `${String(m).padStart(2, "0")}:${s}`;
    }

    function parseTimeWithTenths(str) {
      if (!str) return 0;
      const clean = String(str).trim();
      if (clean.includes(":")) {
        const [m, s] = clean.split(":");
        return (parseInt(m, 10) || 0) * 60 + (parseFloat(s.replace(",", ".")) || 0);
      }
      return parseFloat(clean.replace(",", ".")) || 0;
    }

    function computeMidiNoteForSlide(slideIdx) {
      const mode = document.getElementById("midi-trigger-mode")?.value || "SLIDE_NOTE";
      if (mode === "FIXED_60") return 60;
      if (mode === "OFFSET_36") return Math.min(127, 36 + slideIdx);
      return Math.min(127, slideIdx + 1);
    }

    function formatLyricsIntoHolyricsSlides() {
      const raw = (document.getElementById("midi-raw-lyrics")?.value || "").replace(/\r\n/g, "\n").trim();
      if (!raw) return;
      const linesPerSlide = parseInt(document.getElementById("midi-lines-per-slide")?.value || "2", 10);
      let blocks = [];

      if (linesPerSlide === 0) {
        blocks = raw.split(/\n\s*\n/).map(b => b.trim()).filter(Boolean);
      } else {
        const paragraphs = raw.split(/\n\s*\n/);
        paragraphs.forEach(p => {
          const lines = p.split("\n").map(l => l.trim()).filter(Boolean);
          for (let i = 0; i < lines.length; i += linesPerSlide) {
            blocks.push(lines.slice(i, i + linesPerSlide).join("\n"));
          }
        });
      }

      document.getElementById("midi-raw-lyrics").value = blocks.join("\n\n");
      midiSlides = blocks.map((txt, idx) => ({
        text: txt,
        timeSec: idx === 0 ? 0.5 : 0,
        midiNote: computeMidiNoteForSlide(idx)
      }));
      midiTapIndex = 0;
      renderMidiSlidesList();
    }

    function recalculateMidiSlideNotes() {
      midiSlides.forEach((sl, idx) => { sl.midiNote = computeMidiNoteForSlide(idx); });
      renderMidiSlidesList();
    }

    function copyHolyricsTemplateText() {
      const ta = document.getElementById("midi-raw-lyrics");
      if (!ta || !ta.value.trim()) return;
      ta.select();
      try { document.execCommand("copy"); } catch (e) {}
      if (navigator.clipboard) navigator.clipboard.writeText(ta.value).catch(() => {});
      alert("Gabarito formatado copiado! Basta colar na criação de música do Holyrics.");
    }

    function addInstrumentalMidiSlide() {
      const insertAt = Math.min(midiSlides.length, midiTapIndex);
      midiSlides.splice(insertAt, 0, {
        text: "[ Instrumental ]",
        timeSec: getMidiReferenceCurrentTime(),
        midiNote: computeMidiNoteForSlide(insertAt)
      });
      recalculateMidiSlideNotes();
    }

    function resetMidiTapCursor() {
      midiTapIndex = 0;
      renderMidiSlidesList();
    }

    function stampCurrentMidiSlideTime() {
      if (midiSlides.length === 0) return;
      if (midiTapIndex >= midiSlides.length) midiTapIndex = 0;
      const nowSec = getMidiReferenceCurrentTime();
      midiSlides[midiTapIndex].timeSec = Math.max(0.1, Math.round(nowSec * 10) / 10);
      midiTapIndex = Math.min(midiSlides.length - 1, midiTapIndex + 1);
      renderMidiSlidesList();
      const activeRow = document.getElementById(`midi-slide-row-${midiTapIndex}`);
      activeRow?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }

    function renderMidiSlidesList() {
      const listEl = document.getElementById("midi-slides-list");
      const countEl = document.getElementById("midi-slides-count");
      const tapLbl = document.getElementById("btn-midi-tap-label");
      if (!listEl) return;
      if (countEl) countEl.textContent = midiSlides.length;
      if (tapLbl) tapLbl.textContent = midiSlides.length > 0 ? `MARCAR SLIDE ${midiTapIndex + 1} DE ${midiSlides.length} (OU ESPAÇO)` : `MARCAR TEMPO DO SLIDE ATUAL`;

      if (midiSlides.length === 0) {
        listEl.innerHTML = `<div class="text-center py-10 text-xs text-slate-500">Cole a letra ao lado e clique em "Gerar Slides".</div>`;
        return;
      }

      listEl.innerHTML = midiSlides.map((sl, idx) => {
        const isCurrent = idx === midiTapIndex;
        return `
          <div id="midi-slide-row-${idx}" onclick="midiTapIndex=${idx};renderMidiSlidesList();" class="p-3 rounded-xl border transition cursor-pointer flex flex-col gap-2 ${isCurrent ? 'bg-cyan-950/60 border-cyan-400 ring-1 ring-cyan-400' : 'bg-slate-800/75 border-slate-800 hover:bg-slate-800'}">
            <div class="flex items-start gap-2.5 min-w-0 w-full">
              <span class="w-7 h-7 rounded-lg ${isCurrent ? 'bg-cyan-500 text-black' : 'bg-slate-900 text-slate-400'} font-black text-xs flex items-center justify-center shrink-0 mt-0.5">${idx + 1}</span>
              <div class="text-xs sm:text-sm text-white whitespace-pre-line leading-snug break-words flex-1 min-w-0">${sl.text}</div>
            </div>
            <div class="flex items-center gap-1.5 shrink-0 flex-wrap pt-2 border-t border-slate-700/60" onclick="event.stopPropagation()">
              <span class="text-[10px] px-2 py-1 rounded bg-slate-900 text-purple-300 font-mono">Nota ${sl.midiNote}</span>
              <input type="text" value="${formatTimeWithTenths(sl.timeSec)}" onchange="midiSlides[${idx}].timeSec=parseTimeWithTenths(this.value);renderMidiSlidesList();" class="w-20 px-2 py-1 bg-slate-900 border border-slate-700 rounded-lg text-center font-mono text-xs text-emerald-400 font-bold" />
              <button type="button" onclick="midiSlides.splice(${idx},1);recalculateMidiSlideNotes();" class="w-7 h-7 rounded-lg bg-rose-600/20 text-rose-400 text-xs font-bold ml-auto" title="Remover slide">×</button>
            </div>
          </div>`;
      }).join("");
    }

    // Constrói um arquivo binário Standard MIDI File (.mid Formato 0) compatível com Reaper e Holyrics
    function buildHolyricsStandardMidiBytes() {
      const bpm = Math.max(40, Math.min(240, Number(document.getElementById("midi-bpm-input")?.value) || 120));
      const division = 480;
      const mpqn = Math.round(60000000 / bpm);

      const writeVarLen = (val) => {
        let buffer = val & 0x7f;
        const out = [];
        while ((val >>= 7)) { buffer <<= 8; buffer |= ((val & 0x7f) | 0x80); }
        while (true) { out.push(buffer & 0xff); if (buffer & 0x80) buffer >>= 8; else break; }
        return out;
      };

      const rawEvents = [];
      midiSlides.forEach(sl => {
        const startTick = Math.max(0, Math.round((sl.timeSec * bpm / 60) * division));
        const endTick = startTick + Math.round(division * 0.25);
        const note = Math.max(1, Math.min(127, sl.midiNote || 60));
        rawEvents.push({ tick: startTick, bytes: [0x90, note, 100] });
        rawEvents.push({ tick: endTick,   bytes: [0x80, note, 0] });
      });
      rawEvents.sort((a, b) => a.tick - b.tick);

      const trackBytes = [
        0x00, 0xff, 0x51, 0x03, (mpqn >> 16) & 0xff, (mpqn >> 8) & 0xff, mpqn & 0xff
      ];

      let lastTick = 0;
      rawEvents.forEach(ev => {
        const delta = Math.max(0, ev.tick - lastTick);
        lastTick = ev.tick;
        trackBytes.push(...writeVarLen(delta), ...ev.bytes);
      });
      trackBytes.push(0x00, 0xff, 0x2f, 0x00); // Fim da Track

      const tLen = trackBytes.length;
      const header = [
        0x4d, 0x54, 0x68, 0x64, 0x00, 0x00, 0x00, 0x06,
        0x00, 0x00, 0x00, 0x01, (division >> 8) & 0xff, division & 0xff,
        0x4d, 0x54, 0x72, 0x6b, (tLen >> 24) & 0xff, (tLen >> 16) & 0xff, (tLen >> 8) & 0xff, tLen & 0xff
      ];

      return new Uint8Array([...header, ...trackBytes]);
    }

    function downloadHolyricsMidiFile() {
      if (midiSlides.length === 0) { alert("Gere os slides e marque os tempos primeiro."); return; }
      const bytes = buildHolyricsStandardMidiBytes();
      const songTitle = (midiStudioSong ? midiStudioSong.musica : "Automacao_Holyrics").replace(/[\\/:*?"<>|]/g, "");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([bytes], { type: "audio/midi" }));
      a.download = `${songTitle}_Holyrics.mid`;
      a.click();
    }

    async function saveHolyricsMidiToAppMemory() {
      if (midiSlides.length === 0) { alert("Gere os slides primeiro."); return; }
      const title = midiStudioSong ? midiStudioSong.musica : prompt("Digite o nome exato da música para vincular:");
      if (!title) return;
      const key = normalizeSongKey(title);
      const bytes = buildHolyricsStandardMidiBytes();
      const saved = (await dbGet("catalog", "midiAutomations")) || {};
      saved[key] = {
        musica: title,
        bpm: Number(document.getElementById("midi-bpm-input")?.value) || 120,
        base64: uint8ArrayToBase64(bytes),
        slides: midiSlides.map(sl => ({ text: sl.text, timeSec: sl.timeSec, cueType: sl.cueType || "" })),
        updatedAt: Date.now()
      };
      await dbPut("catalog", "midiAutomations", saved);
      customMidiMemory = saved;
      alert(`Automação MIDI vinculada à música "${title}"! Quando você gerar o projeto .RPP do Reaper, a track 'Holyrics MIDI' já entrará automaticamente.`);
    }

    document.addEventListener("keydown", (e) => {
      const midiView = document.getElementById("view-midi");
      if (!midiView || midiView.classList.contains("hidden")) return;
      const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : "";
      if (e.code === "Space" && tag !== "textarea" && tag !== "input") {
        e.preventDefault();
        stampCurrentMidiSlideTime();
      }
    });

    function renderRelatorios() {
      const aMap = {}, tMap = {}; let vz = 0;
      songs.forEach(s => { vz += Number(s.vezes) || 0; const a = (s.autor || "DOXA").trim(); aMap[a] = (aMap[a] || 0) + 1; parseTags(s.categoria).forEach(t => tMap[t] = (tMap[t] || 0) + 1); });
      document.getElementById("rep-stat-musicas").textContent = songs.length;
      document.getElementById("rep-stat-tags").textContent = Object.keys(tMap).length;
      document.getElementById("rep-stat-autores").textContent = Object.keys(aMap).length;
      document.getElementById("rep-stat-vezes").textContent = vz;
      document.getElementById("report-autores").innerHTML = Object.entries(aMap).sort((a, b) => b[1] - a[1]).map(([a, q]) => `<div class="flex justify-between bg-slate-800/70 px-3 py-1.5 rounded text-xs"><span>${a}</span><strong>${q}</strong></div>`).join("");
      document.getElementById("report-mais-cantadas").innerHTML = [...songs].sort((a, b) => (Number(b.vezes) || 0) - (Number(a.vezes) || 0)).slice(0, 20).map(s => `<div class="flex justify-between bg-slate-800/70 px-3 py-1.5 rounded text-xs"><span class="truncate">${s.musica}</span><strong>${s.vezes || 0}x</strong></div>`).join("");
      document.getElementById("report-tags").innerHTML = Object.entries(tMap).sort((a, b) => b[1] - a[1]).map(([t, q]) => `<div class="flex justify-between bg-slate-800/70 px-3 py-1.5 rounded text-xs"><span>${t}</span><strong>${q}</strong></div>`).join("");
    }

    function enterApplication(tab = null) {
      const l = document.getElementById("landing-screen"); l.classList.add("opacity-0", "pointer-events-none");
      setTimeout(() => l.classList.add("hidden"), 400); if (tab) switchTab(tab);
    }
    function showLandingScreen() { const l = document.getElementById("landing-screen"); l.classList.remove("hidden", "opacity-0", "pointer-events-none"); }

    function switchTab(tab) {
      if (tab === "palco") {
        switchTab("repertorios");
        setTimeout(scrollToPalcoInline, 120);
        return;
      }
      const labels = { musicas: "Músicas", repertorios: "Repertórios & Palco", midi: "Construtor de VS & Mapa", vs: "DOXA VS", pedidos: "Pedidos", relatorios: "Relatórios" };
      document.getElementById("active-tab-pill").textContent = labels[tab] || "DOXA";
      ["musicas", "repertorios", "midi", "vs", "pedidos", "relatorios"].forEach(t => {
        document.getElementById(`view-${t}`)?.classList.toggle("hidden", t !== tab);
      });
      window.scrollTo({ top: 0 });
      if (tab === "repertorios") renderRepertorios();
      if (tab === "relatorios") renderRelatorios();
      if (tab === "vs") { setVsEngineMode(vsEngineMode); loadVsFolders(false); }
      if (tab === "pedidos") initPedidosTab();
    }

    function updateBadges() {
      const b1 = document.getElementById("badge-total-musicas");
      const b2 = document.getElementById("badge-total-repertorios");
      const d1 = document.getElementById("drawer-badge-musicas");
      const d2 = document.getElementById("drawer-badge-repertorios");
      if (b1) b1.textContent = songs.length;
      if (b2) b2.textContent = repertorios.length;
      if (d1) d1.textContent = songs.length;
      if (d2) d2.textContent = repertorios.length;
    }

    document.addEventListener("click", (e) => {
      [["rep-item-song-search", "dropdown-rep-songs"], ["midi-song-search", "dropdown-midi-songs"]].forEach(([iId, dId]) => {
        const inp = document.getElementById(iId), drop = document.getElementById(dId);
        if (inp && drop && !inp.contains(e.target) && !drop.contains(e.target)) drop.classList.add("hidden");
      });
    });

    updateAdminUI();
    syncFromGoogleSheet(false);
// ============================================================================
    // 5. PALCO PRO v3.6: LEITOR ESTILO CIFRA CLUB (TRANSPOSIÇÃO REAL DE ACORDES)
    //    + TELA CHEIA 100% NA CIFRA + AUTO-SCROLL INTERNO + PEDAL BLUETOOTH
    // ============================================================================
    let stageAutoScrollTimer = null;
    let stageScrollSpeed = 2;
    let stageCurrentSongIndex = 0;
    let stageMetroTimer = null;
    let stageMetroBpm = 120;
    let stageToneOffsets = {};       // idx -> semitons (-11 a +11)
    let stageRawChordTexts = {};     // idx -> texto puro original da cifra
    let stageInteractiveActive = {}; // idx -> boolean (true = modo Cifra Club ativo)
    let stageFontSizePx = 15;
    let stageTwoColumns = false;
    let currentFullscreenSongIdx = null;

    const NOTES_SHARP = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
    const NOTES_FLAT  = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
    const ENHARMONIC_MAP = { "B#": "C", "E#": "F", "Cb": "B", "Fb": "E" };

    function noteToIndex(noteStr) {
      const clean = ENHARMONIC_MAP[noteStr] || noteStr;
      let idx = NOTES_SHARP.indexOf(clean);
      if (idx === -1) idx = NOTES_FLAT.indexOf(clean);
      return idx;
    }

    function transposeSingleNote(noteStr, semitones, forceFlat = false) {
      const idx = noteToIndex(noteStr);
      if (idx === -1) return noteStr;
      const nextIdx = (idx + (semitones % 12) + 12) % 12;
      const useFlat = forceFlat || noteStr.includes("b") || [1, 3, 8, 10].includes(nextIdx);
      return useFlat ? NOTES_FLAT[nextIdx] : NOTES_SHARP[nextIdx];
    }

    // Transpõe tanto o Tom geral quanto um acorde complexo inteiro (ex: C#m7(b5)/G# -> Dm7(b5)/A)
    function transposeChordToken(token, semitones) {
      if (!token || !semitones) return token;
      return String(token).replace(/^([A-G][#b]?)(.*?)(\/[A-G][#b]?)?$/, (full, root, suffix, bass) => {
        const newRoot = transposeSingleNote(root, semitones);
        const newBass = bass ? "/" + transposeSingleNote(bass.slice(1), semitones) : "";
        return newRoot + (suffix || "") + newBass;
      });
    }

    // Identifica se uma palavra isolada é um acorde musical válido (suporta F7M(9), Am7(11), C(add9), G/B, D4(7/9), etc.)
    function isMusicalChordToken(word) {
      if (!word) return false;
      let clean = String(word).trim().replace(/^[,.;:|~-]+|[,.;:|~-]+$/g, "");
      if (!clean) return false;
      while ((clean.startsWith("(") && clean.endsWith(")")) || (clean.startsWith("[") && clean.endsWith("]"))) {
        clean = clean.slice(1, -1).trim();
      }
      if (clean.startsWith("(") && !clean.includes(")")) clean = clean.slice(1);
      if (clean.endsWith(")") && !clean.includes("(")) clean = clean.slice(0, -1);
      clean = clean.replace(/[\[\]]/g, "");
      return /^[A-G][#b]?(?:m|maj|min|dim|aug|sus|add|M|\+|°|º|7M|7\+)?(?:2|4|5|6|7|9|11|13|M|m|maj|sus|add|dim|aug|\+|-|°|º)*(?:\((?:[#b+-]?(?:\d+|add\d+|sus\d+|maj\d+|M|dim|aug)|\/|\s|,)+\))?(?:\/[A-G][#b]?)?$/.test(clean);
    }

    // Verifica se uma linha inteira é uma linha de cifras (como no Cifra Club)
    function isChordLine(line) {
      const trimmed = String(line || "").trim();
      if (!trimmed) return false;
      // Remove marcadores de seção como [Intro], [Refrão], (2x), separadores | e -
      const withoutSections = trimmed
        .replace(/\[.*?\]|\(\s*\d+\s*x\s*\)/gi, " ")
        .replace(/[|~–—]/g, " ")
        .replace(/\s+-\s+/g, " ")
        .trim();
      if (!withoutSections) return true;
      const tokens = withoutSections.split(/\s+/).filter(Boolean);
      if (tokens.length === 0) return false;
      const chordCount = tokens.filter(t => isMusicalChordToken(t)).length;
      return (chordCount / tokens.length) >= 0.6;
    }

// Extrai o texto direto do PDF no navegador (mantendo o espaçamento exato dos acordes acima da letra!)
    async function extractChordTextFromPdfBase64Client(pdfBase64) {
      if (!pdfBase64 || !window.pdfjsLib) return "";
      try {
        const pdfDoc = await window.pdfjsLib.getDocument({ data: base64ToUint8Array(pdfBase64) }).promise;
        let fullText = "";

        for (let p = 1; p <= pdfDoc.numPages; p++) {
          const page = await pdfDoc.getPage(p);
          const textContent = await page.getTextContent();
          const rows = [];

          textContent.items.forEach(item => {
            const str = item.str;
            if (!str) return;
            const x = item.transform[4];
            const y = item.transform[5];
            let row = rows.find(r => Math.abs(r.y - y) < 4.5);
            if (!row) {
              row = { y, items: [] };
              rows.push(row);
            }
            row.items.push({ x, str, width: item.width || (str.length * 5.2) });
          });

          // Ordena de cima para baixo
          rows.sort((a, b) => b.y - a.y);

          let prevY = null;
          rows.forEach(row => {
            if (prevY !== null && (prevY - row.y) > 22) fullText += "\n";
            prevY = row.y;
            row.items.sort((a, b) => a.x - b.x);

            let lineStr = "";
            let cursorX = row.items[0] ? Math.min(35, row.items[0].x) : 0;
            row.items.forEach((it, idx) => {
              if (idx > 0) {
                const gap = it.x - cursorX;
                if (gap > 3.5) {
                  const spaces = Math.min(45, Math.max(1, Math.round(gap / 5.2)));
                  lineStr += " ".repeat(spaces);
                }
              }
              lineStr += it.str;
              cursorX = it.x + it.width;
            });
            fullText += lineStr.replace(/\s+$/, "") + "\n";
          });

          if (p < pdfDoc.numPages) fullText += "\n";
        }
        return fullText.trim();
      } catch (e) {
        return "";
      }
    }

    // Transpõe todos os acordes dentro de um trecho (inclusive sequências como "D  A/C#  Bm7  G")
    function transposeAllChordsInSegment(segment, semitones) {
      return String(segment).replace(/([A-G][#b]?(?:m|maj|min|dim|aug|sus|add|M|\+|°|º)?(?:2|4|5|6|7|9|11|13|M|\+|-)*?(?:\([#b+-]?\d+(?:\/[#b+-]?\d+)*\))?(?:\/[A-G][#b]?)?)(?=\s|$|[)\],/|-])/g, (match) => {
        if (!isMusicalChordToken(match)) return match;
        const tr = transposeChordToken(match, semitones);
        return `<strong class="text-red-500 font-black">${tr}</strong>`;
      });
    }

    // Renderiza a cifra com acordes em VERMELHO E NEGRITO (reconhecendo a marcação {{C:...}} ou linhas de acordes)
    // Decodifica todas as entidades HTML (&ccedil;, &atilde;, &#8203;, etc.) vindas do Google Docs
    function decodeHtmlEntitiesClean(str) {
      if (!str) return "";
      const txt = document.createElement("textarea");
      txt.innerHTML = String(str)
        .replace(/&#8203;|&#x200b;|&ZeroWidthSpace;/gi, "")
        .replace(/[\u200B-\u200D\uFEFF]/g, "");
      return txt.value.replace(/[\u200B-\u200D\uFEFF]/g, "");
    }

    function toggleStageFabMenu(forceState) {
      const panel = document.getElementById("stage-fab-panel");
      const icon = document.getElementById("icon-stage-fab");
      if (!panel) return;
      const willOpen = typeof forceState === "boolean" ? forceState : panel.classList.contains("hidden");
      panel.classList.toggle("hidden", !willOpen);
      if (icon) icon.className = willOpen ? "fa-solid fa-xmark text-base" : "fa-solid fa-sliders text-base";
    }

    // Renderiza a cifra limpa com acordes em VERMELHO E NEGRITO (sem códigos HTML de acento)
    function renderTransposedChordHtml(rawText, semitones) {
      if (!rawText) return "";
      const decodedFull = decodeHtmlEntitiesClean(rawText);
      const lines = String(decodedFull).replace(/\r\n/g, "\n").split("\n");

      return lines.map(line => {
        // Remove espaços invisíveis residuais
        const cleanLine = line.replace(/[\u200B-\u200D\uFEFF]/g, "");
        let escaped = cleanLine.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

        // 1. Se veio com marcação {{C:...}} do extrator de vermelho/negrito do Drive:
        if (escaped.includes("{{C:")) {
          escaped = escaped.replace(/\{\{C:([\s\S]*?)\}\}/g, (_, inner) => {
            const cleanInner = inner.trim();
            // Não pinta de vermelho palavras comuns como "Graça", "Tom:", "Intro"
            if (/^(tom\s*:?|intro|introducao|introdução|primeira|segunda|terceira|parte|refrão|refrao|verso|ponte|final|solo|instrumental)$/i.test(cleanInner)) {
              return `<strong class="text-emerald-400 font-extrabold">${inner}</strong>`;
            }
            return transposeAllChordsInSegment(inner, semitones);
          });
          const plainCheck = cleanLine.replace(/\{\{C:|\}\}/g, "");
          if (isChordLine(plainCheck)) {
            escaped = transposeAllChordsInSegment(escaped, semitones);
          }
          return `<span class="block leading-snug">${escaped || "&nbsp;"}</span>`;
        }

        // 2. Linhas com [Intro], Intro, Refrão, Primeira Parte, etc.
        if (/^\s*(\[.*?\]|(?:intro|introducao|introdução|primeira\s+parte|segunda\s+parte|terceira\s+parte|verso|refrão|refrao|ponte|pré-refrão|pre-refrao|instrumental|solo|final)\s*:?)(.*)$/i.test(escaped)) {
          return escaped.replace(/^(\s*(?:\[.*?\]|(?:intro|introducao|introdução|primeira\s+parte|segunda\s+parte|terceira\s+parte|verso|refrão|refrao|ponte|pré-refrão|pre-refrao|instrumental|solo|final)\s*:?))(.*)$/i, (_, sec, rest) => {
            return `<span class="block mt-2"><strong class="text-emerald-400 font-extrabold uppercase">${sec}</strong>${transposeAllChordsInSegment(rest, semitones)}</span>`;
          });
        }

        // 3. Linha de acordes padrão
        if (isChordLine(cleanLine)) {
          return `<span class="block leading-tight">${transposeAllChordsInSegment(escaped, semitones)}</span>`;
        }

        return `<span class="text-zinc-100 block leading-snug">${escaped || "&nbsp;"}</span>`;
      }).join("");
    }

    // Busca automaticamente a cifra (via extrator de vermelho/negrito OU direto do PDF via pdf.js)
    async function activateInteractiveChordMode(idx, forceOpenEditor = false) {
      const sel = document.getElementById("palco-select-repertorio");
      const rep = repertorios.find(r => r.id === Number(sel?.value || selectedRepertorioId)) || findNextUpcomingRepertorio();
      if (!rep || !rep.itens[idx]) return;
      const info = getResolvedSongDetails(rep.itens[idx]);
      const songKey = normalizeSongKey(info.musica);
      const cacheKey = "chordText_v2_" + songKey;

      const box = document.getElementById(`stage-chord-box-${idx}`);
      if (!box) return;
      box.classList.remove("hidden");

      if (!stageRawChordTexts[idx]) {
        const cachedTxt = await dbGet("chords", cacheKey);
        if (cachedTxt) {
          stageRawChordTexts[idx] = cachedTxt;
        } else {
          box.innerHTML = `<div class="p-8 text-center text-sm text-amber-300 bg-black rounded-2xl border border-amber-500/30"><i class="fa-solid fa-spinner fa-spin mr-2"></i>Lendo acordes da cifra "${info.musica}" para transposição automática...</div>`;

          // Tentativa A: Extrator de HTML (vermelho/negrito) do Código.gs
          if (navigator.onLine && scriptUrl) {
            try {
              const res = await fetch(`${scriptUrl}?action=obterTextoCifra&fileId=${encodeURIComponent(info.fileId || "")}&musica=${encodeURIComponent(info.musica)}`);
              const data = await res.json();
              if (data && data.texto && data.texto.trim()) {
                stageRawChordTexts[idx] = data.texto;
              } else if (data && data.pdfBase64) {
                stageRawChordTexts[idx] = await extractChordTextFromPdfBase64Client(data.pdfBase64);
              }
            } catch (e) {}
          }

          // Tentativa B (Fallback Infalível): Puxa do PDF salvo offline ou da rota obterPdfsRepertorio e extrai via pdf.js no navegador!
          if (!stageRawChordTexts[idx]) {
            try {
              let pdfB64 = await dbGet("chords", songKey);
              if (!pdfB64 && navigator.onLine && scriptUrl) {
                const itemPayload = [{ musica: info.musica, autor: info.autor || "", fileId: info.fileId || "", cifraDoxa: info.viewUrl || "" }];
                const resPdf = await fetch(`${scriptUrl}?action=obterPdfsRepertorio&itens=${encodeURIComponent(JSON.stringify(itemPayload))}`);
                const dataPdf = await resPdf.json();
                if (dataPdf && dataPdf.arquivos && dataPdf.arquivos[0] && dataPdf.arquivos[0].pdfBase64) {
                  pdfB64 = dataPdf.arquivos[0].pdfBase64;
                  await dbPut("chords", songKey, pdfB64);
                }
              }
              if (pdfB64) {
                stageRawChordTexts[idx] = await extractChordTextFromPdfBase64Client(pdfB64);
              }
            } catch (e2) {}
          }

          if (stageRawChordTexts[idx]) {
            await dbPut("chords", cacheKey, stageRawChordTexts[idx]);
          }
        }
      }

      if (!stageRawChordTexts[idx] || forceOpenEditor) {
        const currentTxt = stageRawChordTexts[idx] || "";
        box.innerHTML = `
          <div class="bg-zinc-950 border border-amber-500/40 rounded-2xl p-4 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-xs font-extrabold text-amber-300"><i class="fa-solid fa-paste mr-1.5"></i>Cole ou edite a cifra em texto (do Cifra Club ou Doc) para transpor o Tom na hora:</span>
              <div class="flex gap-2">
                <button type="button" onclick="saveManualChordText(${idx})" class="px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-extrabold">Salvar e Ativar Transposição</button>
              </div>
            </div>
            <textarea id="manual-chord-textarea-${idx}" rows="14" placeholder="Cole aqui a letra com os acordes acima das sílabas..." class="w-full p-3 bg-black border border-zinc-700 rounded-xl text-xs text-white font-mono">${currentTxt}</textarea>
          </div>`;
        return;
      }

      stageInteractiveActive[idx] = true;
      renderInteractiveChordBox(idx);
    }
    async function saveManualChordText(idx) {
      const ta = document.getElementById(`manual-chord-textarea-${idx}`);
      if (!ta || !ta.value.trim()) return;
      const sel = document.getElementById("palco-select-repertorio");
      const rep = repertorios.find(r => r.id === Number(sel?.value || selectedRepertorioId)) || findNextUpcomingRepertorio();
      const info = getResolvedSongDetails(rep.itens[idx]);
      const cacheKey = "chordText_" + normalizeSongKey(info.musica);

      stageRawChordTexts[idx] = ta.value;
      await dbPut("chords", cacheKey, ta.value);
      stageInteractiveActive[idx] = true;
      renderInteractiveChordBox(idx);
    }

    function renderInteractiveChordBox(idx) {
      const box = document.getElementById(`stage-chord-box-${idx}`);
      if (!box || !stageRawChordTexts[idx]) return;
      const semitones = stageToneOffsets[idx] || 0;
      const htmlContent = renderTransposedChordHtml(stageRawChordTexts[idx], semitones);

      box.innerHTML = `
        <div class="bg-black border border-zinc-800 rounded-2xl p-4 sm:p-6 space-y-3 shadow-inner">
          <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-zinc-800 text-xs">
            <span class="text-emerald-400 font-bold"><i class="fa-solid fa-bolt mr-1"></i>Modo Cifra Club Ativo ${semitones !== 0 ? `(Transposto: ${semitones > 0 ? "+" + semitones : semitones} st)` : "(Tom Original)"}</span>
            <div class="flex flex-wrap items-center gap-1.5">
              <button type="button" onclick="changeStageFontSize(-1, ${idx})" class="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-700 text-white font-bold">A-</button>
              <button type="button" onclick="changeStageFontSize(1, ${idx})" class="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-700 text-white font-bold">A+</button>
              <button type="button" onclick="toggleStageTwoColumns(${idx})" class="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-700 text-indigo-300 font-bold"><i class="fa-solid fa-columns mr-1"></i>${stageTwoColumns ? "1 Coluna" : "2 Colunas"}</button>
              <button type="button" onclick="activateInteractiveChordMode(${idx}, true)" class="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-700 text-amber-300 font-semibold">Editar Texto</button>
              <button type="button" onclick="stageInteractiveActive[${idx}]=false;renderPalco();" class="px-2.5 py-1 rounded-lg bg-zinc-900 text-zinc-400">Ver PDF Original</button>
            </div>
          </div>
          <pre id="interactive-chord-pre-${idx}" style="font-size:${stageFontSizePx}px; ${stageTwoColumns ? 'column-count: 2; column-gap: 2.5rem;' : ''}" class="font-mono whitespace-pre-wrap overflow-x-auto select-text">${htmlContent}</pre>
        </div>`;

      // Se o modal de tela cheia estiver aberto nesta música, atualiza lá também!
      const fsBody = document.getElementById("fullscreen-chord-modal-body");
      if (currentFullscreenSongIdx === idx && fsBody) {
        fsBody.innerHTML = `<pre style="font-size:${stageFontSizePx + 2}px; ${stageTwoColumns ? 'column-count: 2; column-gap: 3rem;' : ''}" class="font-mono whitespace-pre-wrap p-4 sm:p-8">${htmlContent}</pre>`;
      }
    }

    function changeStageFontSize(delta, idx) {
      stageFontSizePx = Math.max(11, Math.min(28, stageFontSizePx + delta));
      renderInteractiveChordBox(idx);
    }

    function toggleStageTwoColumns(idx) {
      stageTwoColumns = !stageTwoColumns;
      renderInteractiveChordBox(idx);
    }

    // Quando clica em "-" ou "+" no Tom: muda o Tom exibido E já transpõe os acordes da cifra!
    async function shiftStageSongKey(idx, baseKey, delta) {
      stageToneOffsets[idx] = (stageToneOffsets[idx] || 0) + delta;
      const newKey = transposeChordToken(baseKey, stageToneOffsets[idx]);
      const badge = document.getElementById(`stage-tom-val-${idx}`);
      if (badge) badge.textContent = newKey;
      const fsBadge = document.getElementById("fs-modal-tom-badge");
      if (currentFullscreenSongIdx === idx && fsBadge) fsBadge.textContent = `Tom: ${newKey}`;

      if (!stageInteractiveActive[idx]) {
        await activateInteractiveChordMode(idx, false);
      } else {
        renderInteractiveChordBox(idx);
      }
    }

    // MODAL DE TELA CHEIA 100% REAL FOCADO NA CIFRA (FUNCIONA PARA MODO CIFRA CLUB E PARA PDF)
    function ensureFullscreenChordModalExists() {
      if (document.getElementById("fullscreen-chord-modal")) return;
      const m = document.createElement("div");
      m.id = "fullscreen-chord-modal";
      m.className = "fixed inset-0 z-50 bg-black hidden flex-col";
      m.innerHTML = `
        <div class="bg-zinc-950 border-b border-zinc-800 px-3 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div class="flex items-center gap-2 min-w-0">
            <button type="button" onclick="stepFullscreenSong(-1)" class="w-8 h-8 rounded-lg bg-zinc-900 border border-zinc-700 text-white font-bold" title="Música Anterior">◀</button>
            <div class="min-w-0">
              <h3 id="fs-modal-song-title" class="text-sm sm:text-base font-black text-white truncate">-</h3>
            </div>
            <button type="button" onclick="stepFullscreenSong(1)" class="w-8 h-8 rounded-lg bg-zinc-900 border border-zinc-700 text-white font-bold" title="Próxima Música">▶</button>
          </div>
          <div class="flex flex-wrap items-center gap-1.5">
            <div class="flex items-center bg-zinc-900 border border-amber-500/40 rounded-xl px-2 py-1 gap-1.5">
              <button type="button" onclick="shiftCurrentFullscreenKey(-1)" class="w-6 h-6 rounded bg-black text-white font-black text-xs">-</button>
              <span id="fs-modal-tom-badge" class="text-xs font-black text-amber-400 px-1">Tom: -</span>
              <button type="button" onclick="shiftCurrentFullscreenKey(1)" class="w-6 h-6 rounded bg-black text-white font-black text-xs">+</button>
            </div>
            <button type="button" onclick="toggleCurrentFullscreenInteractive()" class="px-2.5 py-1.5 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-bold">⚡ Transpor Cifra</button>
            <button type="button" onclick="toggleStageAutoScroll()" id="btn-fs-autoscroll" class="px-2.5 py-1.5 rounded-xl bg-zinc-900 border border-zinc-700 text-slate-200 text-xs font-bold">Auto-Scroll</button>
            <button type="button" onclick="closeFullscreenChordModal()" class="px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-extrabold">✕ Sair Tela Cheia</button>
          </div>
        </div>
        <div id="fullscreen-chord-modal-body" class="flex-1 w-full overflow-y-auto custom-scroll bg-black"></div>
      `;
      document.body.appendChild(m);
    }

    async function openSongChordFullscreen(idx) {
      ensureFullscreenChordModalExists();
      const sel = document.getElementById("palco-select-repertorio");
      const rep = repertorios.find(r => r.id === Number(sel?.value || selectedRepertorioId)) || findNextUpcomingRepertorio();
      if (!rep || !rep.itens[idx]) return;

      currentFullscreenSongIdx = idx;
      stageCurrentSongIndex = idx;
      const it = rep.itens[idx];
      const info = getResolvedSongDetails(it);
      const curTom = transposeChordToken(info.tom || "-", stageToneOffsets[idx] || 0);

      document.getElementById("fs-modal-song-title").textContent = `${idx + 1}. ${info.musica} (${info.autor})`;
      document.getElementById("fs-modal-tom-badge").textContent = `Tom: ${curTom}`;

      const modal = document.getElementById("fullscreen-chord-modal");
      const body = document.getElementById("fullscreen-chord-modal-body");
      modal.classList.remove("hidden");
      modal.classList.add("flex");

      if (document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      }

      if (stageInteractiveActive[idx] && stageRawChordTexts[idx]) {
        renderInteractiveChordBox(idx);
      } else if (offlineSavedChordKeys.has(normalizeSongKey(info.musica))) {
        body.innerHTML = `<div id="fs-offline-canvas-container" class="max-w-4xl mx-auto p-2"></div>`;
        await renderOfflinePdfInCanvasContainer(info.musica, "fs-offline-canvas-container");
      } else if (info.hasFile) {
        body.innerHTML = `<iframe src="${info.previewUrl}" class="w-full h-full border-0 bg-white"></iframe>`;
      } else {
        await activateInteractiveChordMode(idx, true);
        body.innerHTML = document.getElementById(`stage-chord-box-${idx}`)?.innerHTML || "";
      }
    }

    function closeFullscreenChordModal() {
      currentFullscreenSongIdx = null;
      const modal = document.getElementById("fullscreen-chord-modal");
      if (modal) { modal.classList.add("hidden"); modal.classList.remove("flex"); }
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    }

    function stepFullscreenSong(dir) {
      const sel = document.getElementById("palco-select-repertorio");
      const rep = repertorios.find(r => r.id === Number(sel?.value || selectedRepertorioId)) || findNextUpcomingRepertorio();
      if (!rep || !rep.itens.length) return;
      const nextIdx = Math.max(0, Math.min(rep.itens.length - 1, (currentFullscreenSongIdx || 0) + dir));
      openSongChordFullscreen(nextIdx);
    }

    function shiftCurrentFullscreenKey(delta) {
      if (currentFullscreenSongIdx === null) return;
      const sel = document.getElementById("palco-select-repertorio");
      const rep = repertorios.find(r => r.id === Number(sel?.value || selectedRepertorioId)) || findNextUpcomingRepertorio();
      if (!rep || !rep.itens[currentFullscreenSongIdx]) return;
      const info = getResolvedSongDetails(rep.itens[currentFullscreenSongIdx]);
      shiftStageSongKey(currentFullscreenSongIdx, info.tom || "-", delta);
    }

    async function toggleCurrentFullscreenInteractive() {
      if (currentFullscreenSongIdx === null) return;
      await activateInteractiveChordMode(currentFullscreenSongIdx, false);
      openSongChordFullscreen(currentFullscreenSongIdx);
    }

    function toggleStageOledFullscreen() {
      openSongChordFullscreen(stageCurrentSongIndex || 0);
    }

    // Injeta os botões "⛶ Tela Cheia Cifra", "⚡ Modo Cifra Club (Transpor)" e "- / +" em cada card do Palco
    const _origRenderPalco = renderPalco;
    renderPalco = function() {
      stageToneOffsets = {};
      stageInteractiveActive = {};
      _origRenderPalco();
      document.getElementById("stage-pro-toolbar")?.classList.remove("hidden");

    };

    function toggleStageAutoScroll() {
      const lbl = document.getElementById("lbl-stage-autoscroll");
      const btn = document.getElementById("btn-stage-autoscroll");
      const fsBtn = document.getElementById("btn-fs-autoscroll");
      if (stageAutoScrollTimer) {
        clearInterval(stageAutoScrollTimer);
        stageAutoScrollTimer = null;
        if (lbl) lbl.textContent = "Auto-Scroll: Off";
        btn?.classList.remove("border-emerald-500", "text-emerald-300");
        fsBtn?.classList.remove("bg-emerald-600", "text-white");
      } else {
        stageAutoScrollTimer = setInterval(() => {
          const fsModal = document.getElementById("fullscreen-chord-modal");
          const fsBody = document.getElementById("fullscreen-chord-modal-body");
          if (fsModal && !fsModal.classList.contains("hidden") && fsBody) {
            fsBody.scrollBy({ top: stageScrollSpeed, behavior: "auto" });
          } else {
            window.scrollBy({ top: stageScrollSpeed, behavior: "auto" });
          }
        }, 45);
        if (lbl) lbl.textContent = "Auto-Scroll: ON";
        btn?.classList.add("border-emerald-500", "text-emerald-300");
        fsBtn?.classList.add("bg-emerald-600", "text-white");
      }
    }

    function updateStageScrollSpeed(val) {
      stageScrollSpeed = parseFloat(val) || 2;
    }

    function stepStageSong(dir) {
      if (currentFullscreenSongIdx !== null) {
        stepFullscreenSong(dir);
        return;
      }
      const cards = document.querySelectorAll("[id^='stage-song-card-']");
      if (!cards.length) return;
      stageCurrentSongIndex = Math.max(0, Math.min(cards.length - 1, stageCurrentSongIndex + dir));
      cards[stageCurrentSongIndex].scrollIntoView({ behavior: "smooth", block: "start" });
    }

    function playStageClickBeep(isDownbeat = false) {
      const ctx = ensureAudioContext();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.value = isDownbeat ? 1480 : 980;
      gain.gain.setValueAtTime(0.35, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.045);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.05);

      const led = document.getElementById("stage-metro-led");
      if (led) {
        led.className = isDownbeat ? "w-2.5 h-2.5 rounded-full bg-emerald-400 scale-125 inline-block" : "w-2 h-2 rounded-full bg-white inline-block";
        setTimeout(() => { if (led) led.className = "w-2 h-2 rounded-full bg-amber-400 inline-block"; }, 90);
      }
    }

    let stageMetroBeatCount = 0;
    function toggleStageMetronome() {
      const lbl = document.getElementById("lbl-stage-metro");
      if (stageMetroTimer) {
        clearInterval(stageMetroTimer);
        stageMetroTimer = null;
        if (lbl) lbl.textContent = "Click: Off";
      } else {
        stageMetroBpm = Math.max(40, Math.min(240, Number(document.getElementById("stage-metro-bpm")?.value) || 120));
        stageMetroBeatCount = 0;
        playStageClickBeep(true);
        stageMetroTimer = setInterval(() => {
          stageMetroBeatCount = (stageMetroBeatCount + 1) % 4;
          playStageClickBeep(stageMetroBeatCount === 0);
        }, (60 / stageMetroBpm) * 1000);
        if (lbl) lbl.textContent = "Click: ON";
      }
    }

    function startStageMetronomeAt(bpm) {
      const inp = document.getElementById("stage-metro-bpm");
      if (inp) inp.value = bpm;
      if (stageMetroTimer) { clearInterval(stageMetroTimer); stageMetroTimer = null; }
      toggleStageMetronome();
    }

    function changeStageMetroBpm(val) {
      stageMetroBpm = Math.max(40, Math.min(240, Number(val) || 120));
      if (stageMetroTimer) startStageMetronomeAt(stageMetroBpm);
    }

    document.addEventListener("keydown", (e) => {
      const repView = document.getElementById("view-repertorios");
      if (!repView || repView.classList.contains("hidden")) return;
      const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : "";
      if (tag === "input" || tag === "textarea" || tag === "select") return;

      if (e.key === "PageDown" || e.key === "ArrowRight") {
        e.preventDefault();
        stepStageSong(1);
      } else if (e.key === "PageUp" || e.key === "ArrowLeft") {
        e.preventDefault();
        stepStageSong(-1);
      } else if (e.key === "Escape" && currentFullscreenSongIdx !== null) {
        closeFullscreenChordModal();
      }
    });

    const _origSwitchTab = switchTab;
    switchTab = function(tab) {
      _origSwitchTab(tab);
      const activeTab = tab === "palco" ? "repertorios" : tab;
      ["musicas", "repertorios", "vs", "midi"].forEach(t => {
        const b = document.getElementById(`bnav-${t}`);
        if (b) {
          b.className = (t === activeTab)
            ? "flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl text-indigo-400 font-extrabold text-[10px]"
            : "flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl text-slate-400 font-semibold text-[10px]";
        }
      });
      document.getElementById("stage-pro-toolbar")?.classList.toggle("hidden", activeTab !== "repertorios");
    };

    setInterval(() => {
      const mp = document.getElementById("floating-vs-miniplayer");
      if (!mp) return;
      const vsViewHidden = document.getElementById("view-vs")?.classList.contains("hidden");
      if (vsIsPlaying && vsViewHidden) {
        mp.classList.remove("hidden");
        document.getElementById("miniplayer-song-title").textContent = selectedVsFolderName || "VS Ativo";
        document.getElementById("miniplayer-time").textContent = document.getElementById("vs-current-time")?.textContent || "00:00";
        document.getElementById("miniplayer-play-icon").className = "fa-solid fa-pause";
      } else if (!vsIsPlaying) {
        mp.classList.add("hidden");
      }
    }, 400);
// ============================================================================
    // 6. MÓDULO GDRUMS DOXA (AUTO-INJETÁVEL — CORRIGE TELA PRETA E FALTA DE HTML)
    // ============================================================================
    let gdrumIsPlaying = false;
    let gdrumBpm = 120;
    let gdrumMasterVol = 0.9;
    let gdrumActiveStyleId = "synth_worship44";
    let gdrumActiveVar = "var1";
    let gdrumQueuedFill = null;
    let gdrumStepTimer = null;
    let gdrumCurrentStep = 0;
    let gdrumTapTimes = [];
    let gdrumDriveStyles = [];
    let gdrumDecodedBuffers = {};
    let gdrumActiveLoopSource = null;
    let gdrumCloudRecorder = null;
    let gdrumCloudChunks = [];

    const GDRUM_BUILTIN_STYLES = [
      {
        id: "synth_worship44", nome: "Worship Balada 4/4", bpm: 120, compasso: "4/4", isBuiltin: true,
        vars: {
          var1: { kick: [1,0,0,0, 0,0,1,0, 1,0,0,0, 0,0,1,0], snare: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0], hat: [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,1,0], openHat: [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,1,0] },
          var2: { kick: [1,0,1,0, 0,0,1,0, 1,0,1,0, 0,1,0,0], snare: [0,0,0,0, 1,0,0,1, 0,0,0,0, 1,0,0,0], hat: [1,1,1,1, 1,1,1,1, 1,1,1,1, 1,1,1,1], openHat: [0,0,0,0, 0,0,0,1, 0,0,0,0, 0,0,1,0] },
          var3: { kick: [1,0,0,1, 0,0,1,0, 1,0,0,1, 0,0,1,0], snare: [0,0,0,0, 1,0,0,0, 0,0,1,0, 1,0,0,1], hat: [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,1,0], openHat: [1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,0,0] }
        }
      },
      {
        id: "synth_worship68", nome: "Worship 6/8 (Adoração)", bpm: 74, compasso: "6/8", isBuiltin: true,
        vars: {
          var1: { kick: [1,0,0,0,0,0, 0,0,0,0,1,0], snare: [0,0,0,0,0,0, 1,0,0,0,0,0], hat: [1,0,1,0,1,0, 1,0,1,0,1,0], openHat: [0,0,0,0,0,0, 0,0,0,0,0,0] },
          var2: { kick: [1,0,0,1,0,0, 0,0,1,0,1,0], snare: [0,0,0,0,0,0, 1,0,0,0,0,1], hat: [1,1,1,1,1,1, 1,1,1,1,1,1], openHat: [0,0,0,0,0,1, 0,0,0,0,0,1] },
          var3: { kick: [1,0,1,0,1,0, 1,0,1,0,1,0], snare: [0,0,0,0,0,0, 1,0,0,1,0,0], hat: [1,0,1,0,1,0, 1,0,1,0,1,0], openHat: [1,0,0,0,0,0, 1,0,0,0,0,0] }
        }
      },
      {
        id: "synth_poprock", nome: "Pop Rock Celebração", bpm: 132, compasso: "4/4", isBuiltin: true,
        vars: {
          var1: { kick: [1,0,0,0, 0,0,1,0, 1,0,1,0, 0,0,0,0], snare: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0], hat: [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,1,0], openHat: [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,1,0] },
          var2: { kick: [1,0,1,0, 0,0,1,0, 1,0,1,0, 0,0,1,0], snare: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,1], hat: [1,1,1,1, 1,1,1,1, 1,1,1,1, 1,1,1,1], openHat: [0,0,0,1, 0,0,0,1, 0,0,0,1, 0,0,1,0] },
          var3: { kick: [1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,0,0], snare: [0,0,1,0, 0,0,1,0, 0,0,1,0, 0,0,1,0], hat: [1,1,1,1, 1,1,1,1, 1,1,1,1, 1,1,1,1], openHat: [1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,0,0] }
        }
      },
      {
        id: "synth_forro", nome: "Forrozão / Baião Gospel", bpm: 155, compasso: "4/4", isBuiltin: true,
        vars: {
          var1: { kick: [1,0,0,1, 0,0,1,0, 1,0,0,1, 0,0,1,0], snare: [0,0,1,0, 0,1,0,0, 0,0,1,0, 0,1,0,0], hat: [1,1,1,1, 1,1,1,1, 1,1,1,1, 1,1,1,1], openHat: [0,0,1,0, 0,0,1,0, 0,0,1,0, 0,0,1,0] },
          var2: { kick: [1,0,0,1, 0,1,1,0, 1,0,0,1, 0,1,1,0], snare: [0,0,1,0, 1,0,0,1, 0,0,1,0, 1,0,0,1], hat: [1,1,1,1, 1,1,1,1, 1,1,1,1, 1,1,1,1], openHat: [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,1,0] },
          var3: { kick: [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,1,0], snare: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0], hat: [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,1,0], openHat: [0,0,1,0, 0,0,1,0, 0,0,1,0, 0,0,1,0] }
        }
      },
      {
        id: "synth_marcha", nome: "Country / Vaneira / Harpa", bpm: 140, compasso: "4/4", isBuiltin: true,
        vars: {
          var1: { kick: [1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,0,0], snare: [0,0,1,0, 0,0,1,0, 0,0,1,0, 0,0,1,0], hat: [1,1,1,1, 1,1,1,1, 1,1,1,1, 1,1,1,1], openHat: [0,0,0,0, 0,0,1,0, 0,0,0,0, 0,0,1,0] },
          var2: { kick: [1,0,0,1, 1,0,0,0, 1,0,0,1, 1,0,0,0], snare: [0,0,1,0, 0,1,1,0, 0,0,1,0, 0,1,1,0], hat: [1,1,1,1, 1,1,1,1, 1,1,1,1, 1,1,1,1], openHat: [1,0,0,0, 0,0,1,0, 1,0,0,0, 0,0,1,0] },
          var3: { kick: [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,1,0], snare: [0,0,1,0, 0,0,1,0, 0,0,1,0, 0,0,1,1], hat: [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,1,0], openHat: [0,0,1,0, 0,0,1,0, 0,0,1,0, 0,0,1,0] }
        }
      },
      {
        id: "synth_balada", nome: "Balada Lenta Piano/Violão", bpm: 68, compasso: "4/4", isBuiltin: true,
        vars: {
          var1: { kick: [1,0,0,0, 0,0,0,0, 1,0,0,0, 0,0,1,0], snare: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0], hat: [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,1,0], openHat: [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0] },
          var2: { kick: [1,0,0,0, 0,0,1,0, 1,0,1,0, 0,0,1,0], snare: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,1], hat: [1,1,1,1, 1,1,1,1, 1,1,1,1, 1,1,1,1], openHat: [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,1,0] },
          var3: { kick: [1,0,1,0, 0,0,1,0, 1,0,1,0, 0,1,0,0], snare: [0,0,0,0, 1,0,0,1, 0,0,0,0, 1,0,1,0], hat: [1,1,1,1, 1,1,1,1, 1,1,1,1, 1,1,1,1], openHat: [1,0,0,0, 0,0,0,0, 1,0,0,0, 0,0,1,0] }
        }
      }
    ];

    // Cria a <section id="view-gdrum"> e o modal automaticamente se não existirem no HTML!
    function ensureGDrumDomElementsExist() {
      const mainEl = document.querySelector("main") || document.getElementById("view-musicas")?.parentElement;
      if (!mainEl) return;

      if (!document.getElementById("view-gdrum")) {
        const sec = document.createElement("section");
        sec.id = "view-gdrum";
        sec.className = "hidden space-y-4 pb-20";
        sec.innerHTML = `
          <div class="bg-zinc-950 border border-amber-500/40 rounded-2xl p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 shadow-2xl">
            <div class="flex items-center gap-3">
              <div class="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 text-lg font-black">
                <i class="fa-solid fa-drum"></i>
              </div>
              <div>
                <div class="flex items-center gap-2">
                  <h2 class="text-base sm:text-lg font-black text-white tracking-tight">GDrums DOXA</h2>
                  <span id="gdrum-drive-badge" class="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-bold border border-amber-500/30">Sintetizador + Drive</span>
                </div>
                <p class="text-[11px] text-zinc-400">Ritmos, viradas, finais e repertório no palco • Sincronizado com a pasta <code>gDrum</code> do Drive</p>
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <button type="button" onclick="syncGDrumDriveStyles(true)" class="px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-amber-300 text-xs font-bold flex items-center gap-1.5">
                <i class="fa-brands fa-google-drive" id="gdrum-sync-icon"></i><span>Sincronizar Drive</span>
              </button>
              <button type="button" onclick="openGDrumDriveUploadModal()" class="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-extrabold flex items-center gap-1.5 shadow">
                <i class="fa-solid fa-cloud-arrow-up"></i><span>Gravar / Salvar no Drive</span>
              </button>
            </div>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            <div class="lg:col-span-3 bg-zinc-950 border border-zinc-800 rounded-2xl p-3.5 flex flex-col justify-between space-y-3 shadow-xl">
              <div class="space-y-2.5">
                <div class="flex items-center justify-between">
                  <span class="text-[11px] font-black uppercase tracking-wider text-zinc-400">Estilos & Ritmos</span>
                  <span id="gdrum-styles-count" class="text-[10px] px-2 py-0.5 rounded bg-zinc-900 text-amber-400 font-bold">6 ritmos</span>
                </div>
                <input type="text" id="gdrum-style-search" oninput="renderGDrumStylesList()" placeholder="Filtrar estilo..." class="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white" />
                <div id="gdrum-styles-container" class="space-y-1.5 max-h-[320px] overflow-y-auto custom-scroll pr-1"></div>
              </div>
              <div class="pt-2.5 border-t border-zinc-800 text-[11px] text-zinc-400 space-y-1">
                <div class="flex justify-between"><span>Motor de Áudio:</span><strong id="gdrum-engine-mode-lbl" class="text-emerald-400">Baixa Latência</strong></div>
                <div class="flex justify-between"><span>Fila Virada:</span><strong id="gdrum-queued-lbl" class="text-amber-400">-</strong></div>
              </div>
            </div>

            <div class="lg:col-span-6 bg-zinc-950 border border-zinc-800 rounded-2xl p-4 sm:p-5 flex flex-col justify-between space-y-4 shadow-2xl">
              <div class="space-y-2">
                <div class="flex items-start justify-between gap-2">
                  <div>
                    <h3 id="gdrum-current-title" class="text-xl sm:text-2xl font-black text-white leading-tight">Worship Balada 4/4</h3>
                    <p id="gdrum-current-subtitle" class="text-xs text-amber-400 font-bold">120 BPM • Compasso 4/4 • Pronto para tocar</p>
                  </div>
                  <span id="gdrum-beat-counter" class="px-3 py-1.5 rounded-xl bg-black border border-zinc-800 font-mono text-sm font-black text-emerald-400">1 · 2 · 3 · 4</span>
                </div>
                <div class="w-full h-2 bg-zinc-900 rounded-full overflow-hidden border border-zinc-800">
                  <div id="gdrum-bar-progress" class="h-full bg-gradient-to-r from-amber-500 to-emerald-400 transition-all duration-75" style="width: 0%"></div>
                </div>
              </div>

              <div class="grid grid-cols-3 gap-2.5 sm:gap-3">
                <button type="button" onclick="triggerGDrumPad('var1')" id="gpad-var1" class="h-24 sm:h-28 rounded-xl bg-zinc-100 text-zinc-950 border-2 border-white shadow-xl flex flex-col items-center justify-center transition transform active:scale-95">
                  <span class="text-2xl sm:text-3xl font-black leading-none">1</span>
                  <span class="text-[10px] sm:text-xs font-extrabold uppercase tracking-wider mt-1">Ritmo 1 (Verso)</span>
                  <span id="gpad-badge-var1" class="text-[9px] mt-1 px-1.5 py-0.5 rounded bg-amber-500 text-black font-black">ATIVO</span>
                </button>
                <button type="button" onclick="triggerGDrumPad('var2')" id="gpad-var2" class="h-24 sm:h-28 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white border-2 border-zinc-800 shadow-xl flex flex-col items-center justify-center transition transform active:scale-95">
                  <span class="text-2xl sm:text-3xl font-black leading-none">2</span>
                  <span class="text-[10px] sm:text-xs font-extrabold uppercase tracking-wider mt-1 text-zinc-300">Ritmo 2 (Refrão)</span>
                  <span id="gpad-badge-var2" class="text-[9px] mt-1 px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400 font-bold">PRONTO</span>
                </button>
                <button type="button" onclick="triggerGDrumPad('var3')" id="gpad-var3" class="h-24 sm:h-28 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white border-2 border-zinc-800 shadow-xl flex flex-col items-center justify-center transition transform active:scale-95">
                  <span class="text-2xl sm:text-3xl font-black leading-none">3</span>
                  <span class="text-[10px] sm:text-xs font-extrabold uppercase tracking-wider mt-1 text-zinc-300">Ritmo 3 (Ponte)</span>
                  <span id="gpad-badge-var3" class="text-[9px] mt-1 px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400 font-bold">PRONTO</span>
                </button>
              </div>

              <div class="grid grid-cols-3 gap-2.5 sm:gap-3">
                <button type="button" onclick="triggerGDrumPad('fill1')" class="h-20 sm:h-24 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white border-2 border-zinc-800 hover:border-amber-500/50 shadow-lg flex flex-col items-center justify-center active:scale-95">
                  <span class="text-xl sm:text-2xl font-black text-amber-400 leading-none">1</span>
                  <span class="text-[10px] sm:text-xs font-extrabold uppercase tracking-wider mt-1">Virada Curta</span>
                </button>
                <button type="button" onclick="triggerGDrumPad('fill2')" class="h-20 sm:h-24 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white border-2 border-zinc-800 hover:border-amber-500/50 shadow-lg flex flex-col items-center justify-center active:scale-95">
                  <span class="text-xl sm:text-2xl font-black text-amber-400 leading-none">2</span>
                  <span class="text-[10px] sm:text-xs font-extrabold uppercase tracking-wider mt-1">Virada Caixa/Tons</span>
                </button>
                <button type="button" onclick="triggerGDrumPad('fill3')" class="h-20 sm:h-24 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white border-2 border-zinc-800 hover:border-amber-500/50 shadow-lg flex flex-col items-center justify-center active:scale-95">
                  <span class="text-xl sm:text-2xl font-black text-amber-400 leading-none">3</span>
                  <span class="text-[10px] sm:text-xs font-extrabold uppercase tracking-wider mt-1">Virada Crescente</span>
                </button>
              </div>

              <div class="grid grid-cols-3 gap-2.5 sm:gap-3">
                <button type="button" onclick="triggerGDrumPad('acabamento')" class="h-14 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-amber-300 font-extrabold text-xs uppercase tracking-wider shadow flex items-center justify-center gap-1.5 active:scale-95">
                  <i class="fa-solid fa-bolt"></i><span>Acabamento</span>
                </button>
                <button type="button" onclick="triggerGDrumPad('final')" class="h-14 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-rose-400 font-extrabold text-xs uppercase tracking-wider shadow flex items-center justify-center gap-1.5 active:scale-95">
                  <i class="fa-solid fa-flag-checkered"></i><span>Final</span>
                </button>
                <button type="button" onclick="triggerGDrumPad('parada')" class="h-14 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-cyan-300 font-extrabold text-xs uppercase tracking-wider shadow flex items-center justify-center gap-1.5 active:scale-95">
                  <i class="fa-solid fa-hand"></i><span>Parada</span>
                </button>
              </div>

              <div class="pt-3 border-t border-zinc-800 flex flex-wrap items-center justify-between gap-3">
                <div class="flex items-center gap-1.5 bg-black border border-zinc-800 rounded-xl px-2.5 py-1.5">
                  <span class="text-[10px] font-extrabold uppercase text-zinc-400 mr-1">BPM</span>
                  <button type="button" onclick="adjustGDrumBpm(-2)" class="w-7 h-7 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-white font-black">-</button>
                  <input type="number" id="gdrum-bpm-input" value="120" min="40" max="240" onchange="setGDrumBpm(this.value)" class="w-14 bg-transparent text-center font-black text-base text-amber-400 focus:outline-none" />
                  <button type="button" onclick="adjustGDrumBpm(2)" class="w-7 h-7 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-white font-black">+</button>
                  <button type="button" onclick="tapGDrumTempo()" class="ml-1 px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[10px] font-black uppercase">TAP</button>
                </div>
                <div class="flex items-center gap-2 flex-1 max-w-[160px]">
                  <i class="fa-solid fa-volume-high text-xs text-zinc-400"></i>
                  <input type="range" id="gdrum-master-vol" min="0" max="100" value="90" oninput="setGDrumVolume(this.value)" class="w-full accent-amber-500" />
                </div>
                <button type="button" onclick="toggleGDrumMasterPlay()" id="btn-gdrum-play" class="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black text-xs uppercase tracking-wider shadow-lg flex items-center gap-2">
                  <i class="fa-solid fa-play" id="gdrum-play-icon"></i><span id="gdrum-play-text">INICIAR</span>
                </button>
              </div>
            </div>

            <div class="lg:col-span-3 bg-zinc-950 border border-zinc-800 rounded-2xl p-3.5 flex flex-col justify-between space-y-3 shadow-xl">
              <div class="space-y-2.5">
                <span class="text-[11px] font-black uppercase tracking-wider text-zinc-400 block">Repertório no Palco (BPM Automático)</span>
                <select id="gdrum-rep-select" onchange="renderGDrumRepertorioSongs()" class="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white font-bold"></select>
                <input type="text" id="gdrum-song-search" oninput="renderGDrumRepertorioSongs()" placeholder="Buscar qualquer música..." class="w-full px-3 py-1.5 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white" />
                <div id="gdrum-rep-songs-list" class="space-y-1.5 max-h-[300px] overflow-y-auto custom-scroll pr-1"></div>
              </div>
              <div class="p-2.5 rounded-xl bg-zinc-900/70 border border-zinc-800 text-[10px] text-zinc-400 leading-relaxed">
                <strong class="text-amber-300 block mb-0.5"><i class="fa-solid fa-keyboard mr-1"></i>Atalhos / Pedal:</strong>
                Teclas <strong>1, 2, 3</strong> = Ritmos | <strong>4, 5, 6</strong> = Viradas | <strong>A</strong> = Acabamento | <strong>F</strong> = Final | <strong>Espaço</strong> = Play/Stop
              </div>
            </div>
          </div>`;
        mainEl.appendChild(sec);
      }

      if (!document.getElementById("gdrum-upload-modal")) {
        const mod = document.createElement("div");
        mod.id = "gdrum-upload-modal";
        mod.className = "fixed inset-0 bg-black/85 z-50 hidden items-center justify-center p-4";
        mod.innerHTML = `
          <div class="bg-zinc-950 border border-amber-500/40 rounded-2xl max-w-2xl w-full p-5 space-y-4 max-h-[90vh] overflow-y-auto custom-scroll">
            <div class="flex items-center justify-between border-b border-zinc-800 pb-3">
              <div>
                <h3 class="text-base font-black text-white"><i class="fa-brands fa-google-drive text-amber-400 mr-2"></i>Salvar Sons na Pasta <code>gDrum</code> do Google Drive</h3>
                <p class="text-xs text-zinc-400">Envie arquivos (.wav/.mp3/.m4a) ou grave do microfone direto para o seu Drive</p>
              </div>
              <button type="button" onclick="closeGDrumDriveUploadModal()" class="text-zinc-400 hover:text-white"><i class="fa-solid fa-xmark"></i></button>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label class="block font-bold text-zinc-300 mb-1">Nome do Estilo / Subpasta no Drive</label>
                <input type="text" id="gdrum-up-style-name" placeholder="Ex: Worship 4-4 (120bpm)" class="w-full px-3 py-2 bg-zinc-900 border border-zinc-700 rounded-xl text-white font-bold" />
              </div>
              <div>
                <label class="block font-bold text-zinc-300 mb-1">Botão (Slot) para gravar/enviar</label>
                <select id="gdrum-up-slot" class="w-full px-3 py-2 bg-zinc-900 border border-zinc-700 rounded-xl text-amber-300 font-bold">
                  <option value="var1">Ritmo 1 (Verso - var1.wav)</option>
                  <option value="var2">Ritmo 2 (Refrão - var2.wav)</option>
                  <option value="var3">Ritmo 3 (Ponte - var3.wav)</option>
                  <option value="fill1">Virada 1 (fill1.wav)</option>
                  <option value="fill2">Virada 2 (fill2.wav)</option>
                  <option value="fill3">Virada 3 (fill3.wav)</option>
                  <option value="acabamento">Acabamento / Prato (acabamento.wav)</option>
                  <option value="final">Finalização (final.wav)</option>
                  <option value="kick">Timbre: Bumbo (kick.wav)</option>
                  <option value="snare">Timbre: Caixa (snare.wav)</option>
                  <option value="hat">Timbre: Chimbal (hat.wav)</option>
                </select>
              </div>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div class="bg-zinc-900 border border-zinc-800 rounded-xl p-3.5 space-y-2">
                <span class="text-xs font-extrabold text-amber-300 block">Opção A: Enviar Arquivo de Áudio</span>
                <input type="file" id="gdrum-up-file" accept="audio/*" class="w-full text-xs text-zinc-300" />
                <button type="button" onclick="uploadSelectedFileToGDrumDrive()" class="w-full py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black text-xs">
                  <i class="fa-solid fa-cloud-arrow-up mr-1"></i>Salvar no Google Drive
                </button>
              </div>
              <div class="bg-zinc-900 border border-zinc-800 rounded-xl p-3.5 space-y-2 flex flex-col justify-between">
                <span class="text-xs font-extrabold text-emerald-300 block">Opção B: Gravar do Microfone</span>
                <p class="text-[11px] text-zinc-400">Grave um som ou levada agora e envie para a pasta do Drive.</p>
                <button type="button" onclick="toggleGDrumCloudMicRecord()" id="btn-gdrum-cloud-rec" class="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs">
                  <i class="fa-solid fa-microphone mr-1"></i>Iniciar Gravação p/ o Drive
                </button>
              </div>
            </div>
            <div id="gdrum-up-status" class="hidden p-3 rounded-xl bg-black border border-zinc-800 text-xs text-zinc-300"></div>
          </div>`;
        document.body.appendChild(mod);
      }
    }

    function injectGDrumNavigationButtons() {
      ensureGDrumDomElementsExist();

      const topRef = document.getElementById("tab-midi") || document.getElementById("tab-vs");
      if (topRef && !document.getElementById("tab-gdrum")) {
        const btn = document.createElement("button");
        btn.id = "tab-gdrum";
        btn.type = "button";
        btn.onclick = () => switchTab("gdrum");
        btn.className = "px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 text-slate-300 hover:text-white";
        btn.innerHTML = `<i class="fa-solid fa-drum text-amber-400"></i><span>gDrum Live</span>`;
        topRef.insertAdjacentElement("afterend", btn);
      }

      const drawerRef = document.getElementById("drawer-tab-midi") || document.getElementById("drawer-tab-vs");
      if (drawerRef && !document.getElementById("drawer-tab-gdrum")) {
        const dBtn = document.createElement("button");
        dBtn.id = "drawer-tab-gdrum";
        dBtn.type = "button";
        dBtn.onclick = () => { if (typeof closeSideDrawer === "function") closeSideDrawer(); switchTab("gdrum"); };
        dBtn.className = "w-full px-3.5 py-2.5 rounded-xl text-left text-sm font-semibold flex items-center justify-between text-slate-300 hover:bg-slate-800";
        dBtn.innerHTML = `<span class="flex items-center gap-3"><i class="fa-solid fa-drum w-5 text-center text-amber-400"></i><span>Bateria Ao Vivo (gDrum)</span></span><span class="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-bold">Palco</span>`;
        drawerRef.insertAdjacentElement("afterend", dBtn);
      }

      document.getElementById("bnav-gdrum")?.remove();
    }

    const _prevSwitchTabBeforeGdrum = switchTab;
    switchTab = function(tab) {
      ensureGDrumDomElementsExist();
      if (tab === "gdrum") {
        ["musicas", "repertorios", "midi", "vs", "pedidos", "relatorios", "gdrum"].forEach(t => {
          document.getElementById(`view-${t}`)?.classList.toggle("hidden", t !== "gdrum");
        });
        const pill = document.getElementById("active-tab-pill");
        if (pill) pill.textContent = "gDrum Live";
        document.getElementById("stage-pro-toolbar")?.classList.add("hidden");
        ["musicas", "repertorios", "vs", "midi", "gdrum"].forEach(t => {
          const b = document.getElementById(`bnav-${t}`);
          if (b) b.className = (t === "gdrum")
            ? "flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl text-amber-400 font-extrabold text-[10px]"
            : "flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl text-slate-400 font-semibold text-[10px]";
        });
        initGDrumTab();
        window.scrollTo({ top: 0 });
        return;
      }
      document.getElementById("view-gdrum")?.classList.add("hidden");
      const bGdrum = document.getElementById("bnav-gdrum");
      if (bGdrum) bGdrum.className = "flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl text-slate-400 font-semibold text-[10px]";
      _prevSwitchTabBeforeGdrum(tab);
    };

    async function initGDrumTab() {
      ensureGDrumDomElementsExist();
      try {
        const cached = await dbGet("catalog", "gdrumDriveStyles");
        if (cached && Array.isArray(cached)) gdrumDriveStyles = cached;
      } catch (e) {}
      renderGDrumStylesList();
      populateGDrumRepertorios();
      if (navigator.onLine && scriptUrl && gdrumDriveStyles.length === 0) {
        syncGDrumDriveStyles(false);
      }
    }

    function getAllGDrumStyles() {
      const driveMapped = gdrumDriveStyles.map(ds => ({
        id: "drive_" + ds.folderRef,
        folderRef: ds.folderRef,
        nome: ds.nome,
        bpm: ds.bpm || 120,
        compasso: "Drive",
        isBuiltin: false,
        slots: ds.slots || {}
      }));
      return [...driveMapped, ...GDRUM_BUILTIN_STYLES];
    }

    async function syncGDrumDriveStyles(showFeedback = true) {
      if (!scriptUrl || !navigator.onLine) return;
      const icon = document.getElementById("gdrum-sync-icon");
      icon?.classList.add("fa-spin");
      try {
        const res = await fetch(`${scriptUrl}?action=listarEstilosGdrum&t=${Date.now()}`);
        const data = await res.json();
        if (data && data.status === "ok" && Array.isArray(data.estilos)) {
          gdrumDriveStyles = data.estilos;
          await dbPut("catalog", "gdrumDriveStyles", gdrumDriveStyles);
          renderGDrumStylesList();
          const badge = document.getElementById("gdrum-drive-badge");
          if (badge) badge.textContent = `${gdrumDriveStyles.length} pastas no Drive`;
          if (showFeedback) alert(`Sincronizado com a pasta 'gDrum' do Google Drive (${gdrumDriveStyles.length} estilos encontrados)!`);
        }
      } catch (e) {} finally {
        icon?.classList.remove("fa-spin");
      }
    }

    function renderGDrumStylesList() {
      const container = document.getElementById("gdrum-styles-container");
      if (!container) return;
      const q = (document.getElementById("gdrum-style-search")?.value || "").toLowerCase().trim();
      const all = getAllGDrumStyles().filter(s => !q || s.nome.toLowerCase().includes(q));
      const countEl = document.getElementById("gdrum-styles-count");
      if (countEl) countEl.textContent = `${all.length} ritmos`;

      container.innerHTML = all.map(st => {
        const active = st.id === gdrumActiveStyleId;
        const badgeTxt = st.isBuiltin ? `${st.bpm} BPM` : `☁️ Drive (${Object.keys(st.slots || {}).length})`;
        return `
          <button type="button" onclick="selectGDrumStyle('${st.id}')" class="w-full text-left px-3 py-2.5 rounded-xl border transition flex items-center justify-between gap-2 ${active ? 'bg-zinc-100 text-zinc-950 border-white font-black shadow' : 'bg-zinc-900/90 hover:bg-zinc-800 text-zinc-200 border-zinc-800 font-semibold'}">
            <span class="text-xs truncate">${st.nome}</span>
            <span class="text-[10px] px-2 py-0.5 rounded ${active ? 'bg-amber-500 text-black font-black' : 'bg-zinc-800 text-amber-400 font-bold'} shrink-0">${badgeTxt}</span>
          </button>`;
      }).join("");
    }

    async function selectGDrumStyle(styleId) {
      gdrumActiveStyleId = styleId;
      const st = getAllGDrumStyles().find(x => x.id === styleId);
      if (!st) return;

      setGDrumBpm(st.bpm || 120);
      const titleEl = document.getElementById("gdrum-current-title");
      const subEl = document.getElementById("gdrum-current-subtitle");
      if (titleEl) titleEl.textContent = st.nome;
      if (subEl) subEl.textContent = `${gdrumBpm} BPM • ${st.isBuiltin ? 'Ritmo Nativo de Palco' : 'Pasta gDrum do Google Drive'}`;
      renderGDrumStylesList();

      if (!st.isBuiltin && st.slots) {
        const lbl = document.getElementById("gdrum-engine-mode-lbl");
        if (lbl) lbl.textContent = "Carregando Drive...";
        for (const info of Object.values(st.slots)) {
          await ensureGDrumDriveBufferLoaded(info.audioRef);
        }
        if (lbl) lbl.textContent = "Drive Offline Pronto";
        if (gdrumIsPlaying) startOrSwitchDriveLoop(gdrumActiveVar);
      } else {
        const lbl = document.getElementById("gdrum-engine-mode-lbl");
        if (lbl) lbl.textContent = "Sintetizador Zero-Delay";
      }
    }

    async function ensureGDrumDriveBufferLoaded(audioRef) {
      if (!audioRef || gdrumDecodedBuffers[audioRef]) return gdrumDecodedBuffers[audioRef];
      try {
        const raw = await fetchTrackCachedOrNetwork(audioRef, false);
        if (raw && raw.base64) {
          const bytes = base64ToUint8Array(raw.base64);
          const ctx = ensureAudioContext();
          if (ctx) {
            const audioBuf = await ctx.decodeAudioData(bytes.buffer.slice(0));
            gdrumDecodedBuffers[audioRef] = audioBuf;
            return audioBuf;
          }
        }
      } catch (e) {}
      return null;
    }

    function playGDrumPiece(piece, accent = 1) {
      const ctx = ensureAudioContext();
      if (!ctx) return;

      const st = getAllGDrumStyles().find(x => x.id === gdrumActiveStyleId);
      if (st && st.slots && st.slots[piece] && gdrumDecodedBuffers[st.slots[piece].audioRef]) {
        const src = ctx.createBufferSource();
        src.buffer = gdrumDecodedBuffers[st.slots[piece].audioRef];
        const g = ctx.createGain();
        g.gain.value = gdrumMasterVol * accent;
        src.connect(g); g.connect(ctx.destination);
        src.start(0);
        return;
      }

      const now = ctx.currentTime;
      const vol = gdrumMasterVol * accent;

      if (piece === "kick") {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.setValueAtTime(145, now);
        osc.frequency.exponentialRampToValueAtTime(42, now + 0.08);
        gain.gain.setValueAtTime(vol * 1.1, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(now); osc.stop(now + 0.29);
      } else if (piece === "snare" || piece === "tom") {
        const osc = ctx.createOscillator();
        const oGain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(piece === "tom" ? 130 : 185, now);
        osc.frequency.exponentialRampToValueAtTime(piece === "tom" ? 65 : 110, now + 0.1);
        oGain.gain.setValueAtTime(vol * 0.55, now);
        oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.connect(oGain); oGain.connect(ctx.destination);
        osc.start(now); osc.stop(now + 0.15);

        if (piece === "snare") {
          const bufSz = Math.floor(ctx.sampleRate * 0.18);
          const buf = ctx.createBuffer(1, bufSz, ctx.sampleRate);
          const ch = buf.getChannelData(0);
          for (let i = 0; i < bufSz; i++) ch[i] = Math.random() * 2 - 1;
          const noise = ctx.createBufferSource();
          noise.buffer = buf;
          const filter = ctx.createBiquadFilter();
          filter.type = "highpass"; filter.frequency.value = 950;
          const nGain = ctx.createGain();
          nGain.gain.setValueAtTime(vol * 0.65, now);
          nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
          noise.connect(filter); filter.connect(nGain); nGain.connect(ctx.destination);
          noise.start(now);
        }
      } else if (piece === "hat" || piece === "openHat" || piece === "acabamento" || piece === "final") {
        const dur = (piece === "acabamento" || piece === "final") ? 1.35 : (piece === "openHat" ? 0.22 : 0.045);
        const bufSz = Math.floor(ctx.sampleRate * dur);
        const buf = ctx.createBuffer(1, bufSz, ctx.sampleRate);
        const ch = buf.getChannelData(0);
        for (let i = 0; i < bufSz; i++) ch[i] = Math.random() * 2 - 1;
        const noise = ctx.createBufferSource();
        noise.buffer = buf;
        const filter = ctx.createBiquadFilter();
        filter.type = "highpass";
        filter.frequency.value = (piece === "acabamento" || piece === "final") ? 3200 : 6500;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(vol * ((piece === "acabamento" || piece === "final") ? 0.55 : 0.28), now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
        noise.connect(filter); filter.connect(gain); gain.connect(ctx.destination);
        noise.start(now);
      }
    }

    function stopActiveDriveLoop() {
      if (gdrumActiveLoopSource) {
        try { gdrumActiveLoopSource.stop(); } catch (e) {}
        gdrumActiveLoopSource = null;
      }
    }

    function startOrSwitchDriveLoop(slotKey) {
      stopActiveDriveLoop();
      const st = getAllGDrumStyles().find(x => x.id === gdrumActiveStyleId);
      if (!st || st.isBuiltin || !st.slots || !st.slots[slotKey]) return false;
      const info = st.slots[slotKey];
      const buf = gdrumDecodedBuffers[info.audioRef];
      const ctx = ensureAudioContext();
      if (!buf || !ctx) return false;

      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = slotKey.startsWith("var");
      const baseBpm = st.bpm || 120;
      src.playbackRate.value = Math.max(0.5, Math.min(2.0, gdrumBpm / baseBpm));
      const g = ctx.createGain();
      g.gain.value = gdrumMasterVol;
      src.connect(g); g.connect(ctx.destination);
      src.start(0);
      gdrumActiveLoopSource = src;
      return true;
    }

    function updateGDrumPadsVisual() {
      ["var1", "var2", "var3"].forEach(v => {
        const btn = document.getElementById(`gpad-${v}`);
        const badge = document.getElementById(`gpad-badge-${v}`);
        const isAct = (gdrumActiveVar === v);
        if (btn) {
          btn.className = isAct
            ? "h-24 sm:h-28 rounded-xl bg-zinc-100 text-zinc-950 border-2 border-white shadow-xl flex flex-col items-center justify-center transition transform active:scale-95"
            : "h-24 sm:h-28 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white border-2 border-zinc-800 shadow-xl flex flex-col items-center justify-center transition transform active:scale-95";
        }
        if (badge) {
          badge.textContent = isAct ? "ATIVO" : "PRONTO";
          badge.className = isAct
            ? "text-[9px] mt-1 px-1.5 py-0.5 rounded bg-amber-500 text-black font-black"
            : "text-[9px] mt-1 px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400 font-bold";
        }
      });
    }

    function triggerGDrumPad(padKey) {
      if (padKey === "var1" || padKey === "var2" || padKey === "var3") {
        gdrumActiveVar = padKey;
        updateGDrumPadsVisual();
        if (!gdrumIsPlaying) toggleGDrumMasterPlay();
        else startOrSwitchDriveLoop(padKey);
        return;
      }

      if (padKey === "fill1" || padKey === "fill2" || padKey === "fill3") {
        gdrumQueuedFill = padKey;
        const qLbl = document.getElementById("gdrum-queued-lbl");
        if (qLbl) qLbl.textContent = padKey.toUpperCase();
        playGDrumPiece("snare", 1.1);
        setTimeout(() => playGDrumPiece("tom", 1.0), 90);
        setTimeout(() => playGDrumPiece("snare", 1.15), 180);
        if (padKey === "fill2") setTimeout(() => { gdrumActiveVar = "var2"; updateGDrumPadsVisual(); }, 250);
        if (padKey === "fill3") setTimeout(() => { gdrumActiveVar = "var3"; updateGDrumPadsVisual(); }, 250);
        return;
      }

      if (padKey === "acabamento") {
        playGDrumPiece("kick", 1.2);
        playGDrumPiece("acabamento", 1.1);
        return;
      }

      if (padKey === "parada") {
        playGDrumPiece("kick", 1.2);
        playGDrumPiece("acabamento", 0.9);
        if (gdrumIsPlaying) toggleGDrumMasterPlay();
        return;
      }

      if (padKey === "final") {
        playGDrumPiece("snare", 1.1);
        setTimeout(() => {
          playGDrumPiece("kick", 1.3);
          playGDrumPiece("final", 1.25);
          if (gdrumIsPlaying) toggleGDrumMasterPlay();
        }, 160);
      }
    }

    function startGDrumEngineTimer() {
      if (gdrumStepTimer) clearInterval(gdrumStepTimer);
      const st = getAllGDrumStyles().find(x => x.id === gdrumActiveStyleId) || GDRUM_BUILTIN_STYLES[0];
      const stepMs = (60 / gdrumBpm) * 250;
      const usingDriveLoop = startOrSwitchDriveLoop(gdrumActiveVar);

      gdrumStepTimer = setInterval(() => {
        const pat = (st.vars && st.vars[gdrumActiveVar]) ? st.vars[gdrumActiveVar] : GDRUM_BUILTIN_STYLES[0].vars.var1;
        const totalSteps = pat.kick.length || 16;
        const stepIdx = gdrumCurrentStep % totalSteps;

        const pct = Math.round(((stepIdx + 1) / totalSteps) * 100);
        const barEl = document.getElementById("gdrum-bar-progress");
        if (barEl) barEl.style.width = `${pct}%`;
        const beatNum = Math.floor(stepIdx / (totalSteps === 12 ? 3 : 4)) + 1;
        const counterEl = document.getElementById("gdrum-beat-counter");
        if (counterEl) counterEl.textContent = [1, 2, 3, 4].map(b => b === beatNum ? `[${b}]` : b).join(" · ");

        if (!usingDriveLoop) {
          if (stepIdx === 0 && gdrumQueuedFill) {
            playGDrumPiece("acabamento", 1.0);
            gdrumQueuedFill = null;
            const qLbl = document.getElementById("gdrum-queued-lbl");
            if (qLbl) qLbl.textContent = "-";
          }
          if (pat.kick[stepIdx]) playGDrumPiece("kick", stepIdx === 0 ? 1.15 : 0.95);
          if (pat.snare[stepIdx]) playGDrumPiece("snare", 1.0);
          if (pat.openHat && pat.openHat[stepIdx]) playGDrumPiece("openHat", 0.9);
          else if (pat.hat[stepIdx]) playGDrumPiece("hat", stepIdx % 2 === 0 ? 0.9 : 0.6);
        }
        gdrumCurrentStep++;
      }, stepMs);
    }

    function toggleGDrumMasterPlay() {
      gdrumIsPlaying = !gdrumIsPlaying;
      const btn = document.getElementById("btn-gdrum-play");
      const icon = document.getElementById("gdrum-play-icon");
      const txt = document.getElementById("gdrum-play-text");

      if (gdrumIsPlaying) {
        gdrumCurrentStep = 0;
        playGDrumPiece("acabamento", 0.85);
        startGDrumEngineTimer();
        if (btn) btn.className = "px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs uppercase tracking-wider shadow-lg flex items-center gap-2";
        if (icon) icon.className = "fa-solid fa-stop";
        if (txt) txt.textContent = "PARAR";
      } else {
        if (gdrumStepTimer) { clearInterval(gdrumStepTimer); gdrumStepTimer = null; }
        stopActiveDriveLoop();
        if (btn) btn.className = "px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black text-xs uppercase tracking-wider shadow-lg flex items-center gap-2";
        if (icon) icon.className = "fa-solid fa-play";
        if (txt) txt.textContent = "INICIAR";
      }
    }

    function setGDrumBpm(val) {
      gdrumBpm = Math.max(40, Math.min(240, Math.round(Number(val) || 120)));
      const inp = document.getElementById("gdrum-bpm-input");
      if (inp) inp.value = gdrumBpm;
      const st = getAllGDrumStyles().find(x => x.id === gdrumActiveStyleId);
      const sub = document.getElementById("gdrum-current-subtitle");
      if (sub && st) sub.textContent = `${gdrumBpm} BPM • ${st.isBuiltin ? 'Ritmo Nativo de Palco' : 'Pasta gDrum do Google Drive'}`;
      if (gdrumIsPlaying) startGDrumEngineTimer();
    }

    function adjustGDrumBpm(delta) { setGDrumBpm(gdrumBpm + delta); }

    function tapGDrumTempo() {
      const now = performance.now();
      gdrumTapTimes = gdrumTapTimes.filter(t => (now - t) < 3000);
      gdrumTapTimes.push(now);
      if (gdrumTapTimes.length >= 2) {
        let sum = 0;
        for (let i = 1; i < gdrumTapTimes.length; i++) sum += (gdrumTapTimes[i] - gdrumTapTimes[i - 1]);
        setGDrumBpm(Math.round(60000 / (sum / (gdrumTapTimes.length - 1))));
      }
    }

    function setGDrumVolume(val) { gdrumMasterVol = Math.max(0, Math.min(1, Number(val) / 100)); }

    function populateGDrumRepertorios() {
      const sel = document.getElementById("gdrum-rep-select");
      if (!sel) return;
      sel.innerHTML = `<option value="">-- Culto Atual / Repertório --</option>` + repertorios.map(r => `<option value="${r.id}">${r.dia} (${r.culto}) — ${r.tema}</option>`).join("");
      const next = findNextUpcomingRepertorio();
      if (next) sel.value = next.id;
      renderGDrumRepertorioSongs();
    }

    function renderGDrumRepertorioSongs() {
      const listEl = document.getElementById("gdrum-rep-songs-list");
      if (!listEl) return;
      const q = (document.getElementById("gdrum-song-search")?.value || "").toLowerCase().trim();
      const repId = Number(document.getElementById("gdrum-rep-select")?.value || 0);

      let itemsToShow = [];
      if (q) {
        itemsToShow = songs.filter(s => (s.musica && s.musica.toLowerCase().includes(q)) || (s.autor && s.autor.toLowerCase().includes(q))).slice(0, 35);
      } else {
        const rep = repertorios.find(r => r.id === repId) || findNextUpcomingRepertorio();
        if (rep && rep.itens) itemsToShow = rep.itens.map(it => getResolvedSongDetails(it));
      }

      if (itemsToShow.length === 0) {
        listEl.innerHTML = `<div class="text-xs text-zinc-500 text-center py-6">Nenhuma música listada.</div>`;
        return;
      }

      listEl.innerHTML = itemsToShow.map((s, idx) => {
        const bpm = extractNumericBpm(s.tempo) || 120;
        const safeName = String(s.musica || "").replace(/'/g, "\\'");
        return `
          <button type="button" onclick="applySongToGDrum('${safeName}', ${bpm})" class="w-full text-left px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 flex items-center justify-between gap-2 transition">
            <div class="min-w-0">
              <span class="text-xs font-bold text-white truncate block">${idx + 1}. ${s.musica}</span>
              <span class="text-[10px] text-zinc-400 block">${s.autor || "DOXA"} • Tom: <strong class="text-amber-400">${s.tom || "-"}</strong></span>
            </div>
            <span class="px-2 py-1 rounded-lg bg-black border border-amber-500/30 text-amber-300 font-mono text-[11px] font-black shrink-0">${bpm} BPM</span>
          </button>`;
      }).join("");
    }

    function applySongToGDrum(songName, bpm) {
      setGDrumBpm(bpm || 120);
      const matchDrive = getAllGDrumStyles().find(st => !st.isBuiltin && normalizeSongKey(st.nome).includes(normalizeSongKey(songName)));
      if (matchDrive) selectGDrumStyle(matchDrive.id);
      else if (bpm <= 78) { selectGDrumStyle("synth_worship68"); setGDrumBpm(bpm); }
    }

    function openGDrumDriveUploadModal() {
      ensureGDrumDomElementsExist();
      const st = getAllGDrumStyles().find(x => x.id === gdrumActiveStyleId);
      const inp = document.getElementById("gdrum-up-style-name");
      if (inp && st) inp.value = st.isBuiltin ? `${st.nome} (${gdrumBpm}bpm)` : st.nome;
      document.getElementById("gdrum-up-status")?.classList.add("hidden");
      document.getElementById("gdrum-upload-modal")?.classList.remove("hidden");
      document.getElementById("gdrum-upload-modal")?.classList.add("flex");
    }

    function closeGDrumDriveUploadModal() {
      document.getElementById("gdrum-upload-modal")?.classList.add("hidden");
      document.getElementById("gdrum-upload-modal")?.classList.remove("flex");
    }

    async function sendBase64AudioToGDrumDrive(base64Str, fileName, mimeType) {
      const estilo = document.getElementById("gdrum-up-style-name")?.value.trim() || "Worship Custom";
      const slotKey = document.getElementById("gdrum-up-slot")?.value || "var1";
      const statusEl = document.getElementById("gdrum-up-status");
      if (statusEl) {
        statusEl.classList.remove("hidden");
        statusEl.innerHTML = `<i class="fa-solid fa-spinner fa-spin mr-2 text-amber-400"></i>Salvando <strong>${fileName}</strong> na pasta <code>gDrum/${estilo}</code> do Google Drive...`;
      }
      try {
        const payload = { action: "uploadGdrumAudio", estilo, slotKey, fileName, mimeType, base64: base64Str };
        await fetch(scriptUrl, { method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(payload) });
        if (statusEl) statusEl.innerHTML = `<span class="text-emerald-400 font-bold">✅ Salvo em <code>gDrum/${estilo}</code> no Google Drive!</span>`;
        setTimeout(() => syncGDrumDriveStyles(false), 1800);
      } catch (err) {
        if (statusEl) statusEl.innerHTML = `<span class="text-rose-400">Erro ao enviar: ${err.message || err}</span>`;
      }
    }

    function uploadSelectedFileToGDrumDrive() {
      const fileInp = document.getElementById("gdrum-up-file");
      const slotKey = document.getElementById("gdrum-up-slot")?.value || "var1";
      if (!fileInp || !fileInp.files || !fileInp.files[0]) { alert("Selecione um arquivo de áudio primeiro."); return; }
      const file = fileInp.files[0];
      const ext = (file.name.match(/\.([a-z0-9]+)$/i)?.[1] || "wav").toLowerCase();
      const reader = new FileReader();
      reader.onload = (e) => sendBase64AudioToGDrumDrive(e.target.result, `${slotKey}.${ext}`, file.type || "audio/wav");
      reader.readAsDataURL(file);
    }

    async function toggleGDrumCloudMicRecord() {
      const btn = document.getElementById("btn-gdrum-cloud-rec");
      const slotKey = document.getElementById("gdrum-up-slot")?.value || "var1";
      if (gdrumCloudRecorder && gdrumCloudRecorder.state === "recording") {
        gdrumCloudRecorder.stop();
        if (btn) btn.innerHTML = `<i class="fa-solid fa-microphone mr-1"></i>Iniciar Gravação p/ o Drive`;
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        gdrumCloudChunks = [];
        gdrumCloudRecorder = new MediaRecorder(stream);
        gdrumCloudRecorder.ondataavailable = (e) => { if (e.data.size > 0) gdrumCloudChunks.push(e.data); };
        gdrumCloudRecorder.onstop = () => {
          const blob = new Blob(gdrumCloudChunks, { type: "audio/webm" });
          const reader = new FileReader();
          reader.onload = (ev) => sendBase64AudioToGDrumDrive(ev.target.result, `${slotKey}.webm`, "audio/webm");
          reader.readAsDataURL(blob);
          stream.getTracks().forEach(t => t.stop());
        };
        gdrumCloudRecorder.start();
        if (btn) btn.innerHTML = `<i class="fa-solid fa-stop text-rose-300 mr-1"></i>Parar e Salvar no Drive`;
      } catch (e) { alert("Permita o acesso ao microfone para gravar."); }
    }

    document.addEventListener("keydown", (e) => {
      const gView = document.getElementById("view-gdrum");
      const upModal = document.getElementById("gdrum-upload-modal");
      if (!gView || gView.classList.contains("hidden")) return;
      if (upModal && !upModal.classList.contains("hidden")) return;
      const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : "";
      if (tag === "input" || tag === "textarea" || tag === "select") return;

      if (e.key === "1") triggerGDrumPad("var1");
      else if (e.key === "2") triggerGDrumPad("var2");
      else if (e.key === "3") triggerGDrumPad("var3");
      else if (e.key === "4") triggerGDrumPad("fill1");
      else if (e.key === "5") triggerGDrumPad("fill2");
      else if (e.key === "6") triggerGDrumPad("fill3");
      else if (e.key.toLowerCase() === "a") triggerGDrumPad("acabamento");
      else if (e.key.toLowerCase() === "f") triggerGDrumPad("final");
      else if (e.key.toLowerCase() === "p") triggerGDrumPad("parada");
      else if (e.code === "Space") { e.preventDefault(); toggleGDrumMasterPlay(); }
    });

    injectGDrumNavigationButtons();
    if (repertorios && repertorios.length > 0) {
      renderRepertorios();
    }
// ============================================================================
    // 7. ETAPA 2: FILTRO DE CULTO NO VS + ÁUDIO DO MOISES NO MIDI + GERADOR GUIA.WAV
    // ============================================================================
    let vsFilterByCultoActive = false;
    let vsFilterRepId = null;
    let customGuideMemory = {}; // songKey -> { cues: [{ label, cueType, enterSec }], bpm, wavBase64 }

    const GUIDE_CUE_OPTIONS = [
      { value: "",             label: "-- Sem Cue --" },
      { value: "INTRO",        label: "📢 Intro (1, 2, 3, 4)" },
      { value: "VERSO_1",      label: "🎤 Verso 1" },
      { value: "VERSO_2",      label: "🎤 Verso 2" },
      { value: "VERSO_3",      label: "🎤 Verso 3" },
      { value: "VERSO",        label: "🎤 Verso (Geral)" },
      { value: "PRE_REFRAO",   label: "⚡ Pré-Refrão" },
      { value: "REFRAO",       label: "🔥 Refrão" },
      { value: "REFRAO_FINAL", label: "🔥 Refrão Final" },
      { value: "INSTRUMENTAL", label: "🎸 Instrumental / Solo" },
      { value: "PONTE",        label: "🌉 Ponte" },
      { value: "SUBIR",        label: "📈 Subir Dinâmica" },
      { value: "DESCE",        label: "📉 Desce / Piano" },
      { value: "FINAL",        label: "🏁 Final" }
    ];

    // ----------------------------------------------------------------------------
    // 7.1 FILTRO "📌 SÓ MÚSICAS DO CULTO" DENTRO DA ABA VS / MIXER
    // ----------------------------------------------------------------------------
    function injectEtapa2UiElements() {
      // 1. Injeta a barra de filtro do Culto acima da busca de pastas VS
      const vsSearch = document.getElementById("vs-search-input");
      if (vsSearch && !document.getElementById("vs-culto-filter-bar")) {
        const bar = document.createElement("div");
        bar.id = "vs-culto-filter-bar";
        bar.className = "space-y-1.5 pb-1 border-b border-slate-800";
        bar.innerHTML = `
          <div class="flex items-center gap-1.5">
            <button type="button" onclick="toggleVsCultoFilter()" id="btn-vs-culto-filter" class="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-[11px] font-extrabold flex items-center gap-1.5 shrink-0 transition">
              <i class="fa-solid fa-thumbtack text-amber-400"></i><span id="lbl-vs-culto-filter">📌 Só Culto Atual</span>
            </button>
            <select id="vs-culto-rep-select" onchange="onChangeVsCultoSelect(this.value)" class="flex-1 min-w-0 px-2 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-[11px] text-white font-semibold truncate"></select>
          </div>`;
        vsSearch.insertAdjacentElement("beforebegin", bar);
      }

      // 2. Injeta os botões "Gerar Guia.wav" e "Ouvir Guia Falada" no topo da aba MIDI & Holyrics
      const midiTopHeader = document.querySelector("#view-midi > div:first-child > div:last-child");
      if (midiTopHeader && !document.getElementById("btn-generate-guide-wav")) {
        const btnPreview = document.createElement("button");
        btnPreview.type = "button";
        btnPreview.id = "btn-preview-guide-voice";
        btnPreview.onclick = () => toggleVoiceGuidePreview();
        btnPreview.className = "px-3 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 text-xs font-extrabold flex items-center gap-1.5";
        btnPreview.innerHTML = `<i class="fa-solid fa-headset"></i><span id="lbl-preview-guide">🗣️ Ouvir Guia Falada</span>`;
        midiTopHeader.prepend(btnPreview);

        const btnWav = document.createElement("button");
        btnWav.type = "button";
        btnWav.id = "btn-generate-guide-wav";
        btnWav.onclick = () => downloadAndSaveAutoGuideWav();
        btnWav.className = "px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center gap-1.5 shadow";
        btnWav.innerHTML = `<i class="fa-solid fa-microphone-lines"></i><span>Gerar Guia.wav (Reaper)</span>`;
        midiTopHeader.prepend(btnWav);
      }

      // 3. Injeta o botão "🎧 Puxar Vocal/Click da Pasta VS (Moises)" no card de áudio da aba MIDI
      const localAudioEl = document.getElementById("midi-local-audio");
      if (localAudioEl && !document.getElementById("btn-midi-pull-vs")) {
        const vsBar = document.createElement("div");
        vsBar.className = "pt-1.5 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2";
        vsBar.innerHTML = `
          <button type="button" onclick="loadMoisesTrackIntoMidiStudio('VOCALS')" id="btn-midi-pull-vs" class="flex-1 py-1.5 px-2.5 rounded-xl bg-purple-600/25 hover:bg-purple-600/40 border border-purple-500/40 text-purple-200 text-[11px] font-extrabold flex items-center justify-center gap-1.5">
            <i class="fa-solid fa-sliders text-purple-400"></i><span>Puxar Vocals do VS (Moises)</span>
          </button>
          <button type="button" onclick="loadMoisesTrackIntoMidiStudio('METRONOME')" class="py-1.5 px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 text-[11px] font-bold flex items-center justify-center gap-1">
            <i class="fa-solid fa-drum"></i><span>Click VS</span>
          </button>`;
        localAudioEl.insertAdjacentElement("beforebegin", vsBar);
      }
    }

    function populateVsCultoDropdown() {
      const sel = document.getElementById("vs-culto-rep-select");
      if (!sel) return;
      const cur = sel.value;
      sel.innerHTML = `<option value="">Todos os Cultos</option>` + repertorios.map(r => `<option value="${r.id}">${r.dia} (${r.culto}) — ${r.tema}</option>`).join("");
      if (cur) sel.value = cur;
      else {
        const next = findNextUpcomingRepertorio();
        if (next) { sel.value = next.id; vsFilterRepId = next.id; }
      }
    }

    function toggleVsCultoFilter() {
      vsFilterByCultoActive = !vsFilterByCultoActive;
      const btn = document.getElementById("btn-vs-culto-filter");
      const lbl = document.getElementById("lbl-vs-culto-filter");
      populateVsCultoDropdown();
      if (vsFilterByCultoActive) {
        btn?.classList.add("bg-amber-500", "text-black", "border-amber-400");
        btn?.classList.remove("bg-slate-800", "text-slate-300");
        if (lbl) lbl.textContent = "📌 Culto Ativo";
      } else {
        btn?.classList.remove("bg-amber-500", "text-black", "border-amber-400");
        btn?.classList.add("bg-slate-800", "text-slate-300");
        if (lbl) lbl.textContent = "📌 Só Culto Atual";
      }
      renderVsFoldersList();
    }

    function onChangeVsCultoSelect(val) {
      vsFilterRepId = Number(val) || null;
      if (vsFilterRepId && !vsFilterByCultoActive) {
        toggleVsCultoFilter();
      } else {
        renderVsFoldersList();
      }
    }

    const _origRenderVsFoldersList = renderVsFoldersList;
    renderVsFoldersList = function() {
      injectEtapa2UiElements();
      populateVsCultoDropdown();
      if (!vsFilterByCultoActive) {
        _origRenderVsFoldersList();
        return;
      }

      const rep = repertorios.find(r => r.id === Number(vsFilterRepId || selectedRepertorioId)) || findNextUpcomingRepertorio();
      const q = (document.getElementById("vs-search-input")?.value || "").toLowerCase().trim();
      const listEl = document.getElementById("vs-folders-list");
      if (!rep || !rep.itens || !listEl) {
        _origRenderVsFoldersList();
        return;
      }

      const matchedFolders = [];
      rep.itens.forEach((it, idx) => {
        const info = getResolvedSongDetails(it);
        const ref = findBestFolderMatch(info.musica, info.autor, vsFolders);
        const folderObj = vsFolders.find(f => f.folderRef === ref);
        if (folderObj && (!q || folderObj.nome.toLowerCase().includes(q))) {
          matchedFolders.push({ folderObj, ordem: idx + 1, momento: it.momento, tom: info.tom });
        }
      });

      if (matchedFolders.length === 0) {
        listEl.innerHTML = `<div class="p-4 text-center text-xs text-amber-300 bg-slate-800/60 rounded-xl border border-amber-500/30">Nenhuma pasta VS encontrada para as músicas deste culto.</div>`;
        return;
      }

      listEl.innerHTML = matchedFolders.map(({ folderObj, ordem, momento, tom }) => {
        const active = folderObj.folderRef === selectedVsFolderRef;
        return `
          <button onclick="selectVsSongFolder('${folderObj.folderRef}', '${folderObj.nome.replace(/'/g, "\\'")}')" class="w-full text-left px-3.5 py-2.5 rounded-xl border transition flex items-center justify-between gap-2 ${active ? "bg-purple-600/25 border-purple-500 text-white font-bold" : "bg-slate-800/80 border-amber-500/30 text-slate-200 hover:bg-slate-800"}">
            <div class="min-w-0">
              <span class="text-[10px] font-extrabold uppercase text-amber-400 block">${ordem}. ${momento} • Tom: ${tom}</span>
              <span class="truncate text-xs sm:text-sm block">${folderObj.nome}</span>
            </div>
            <i class="fa-solid fa-chevron-right text-[10px] text-amber-400"></i>
          </button>`;
      }).join("");
    };

    // ----------------------------------------------------------------------------
    // 7.2 CARREGAR VOCALS.M4A / METRONOME.M4A DO MOISES DIRETO NO ESTÚDIO MIDI
    // ----------------------------------------------------------------------------
    async function loadMoisesTrackIntoMidiStudio(preferSlot = "VOCALS") {
      if (!midiStudioSong) {
        alert("Primeiro escolha uma música do banco no campo '1. Escolher Música do Banco' acima.");
        return;
      }
      const btn = document.getElementById("btn-midi-pull-vs");
      const origHtml = btn ? btn.innerHTML : "";
      if (btn) btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i><span>Buscando na pasta VS...</span>`;

      try {
        if (vsFolders.length === 0) await loadVsFolders(false);
        const folderRef = findBestFolderMatch(midiStudioSong.musica, midiStudioSong.autor, vsFolders);
        if (!folderRef) {
          alert(`Não encontramos pasta VS correspondente para "${midiStudioSong.musica}".`);
          return;
        }
        let faixasData = await dbGet("catalog", "vsFolder_" + folderRef);
        if (!faixasData && navigator.onLine && scriptUrl) {
          const res = await fetch(`${scriptUrl}?action=listarFaixasVs&folderRef=${encodeURIComponent(folderRef)}`);
          const d = await res.json();
          if (d && d.status === "ok") { faixasData = d; await dbPut("catalog", "vsFolder_" + folderRef, d); }
        }
        const faixas = (faixasData && faixasData.faixas) || [];
        const targetTrack = faixas.find(fx => classifyTrackSlotForReaper(fx.nomeArquivo || fx.nomeFaixa, "") === preferSlot) || faixas[0];
        if (!targetTrack) {
          alert("Nenhuma faixa de áudio encontrada dentro da pasta VS desta música.");
          return;
        }

        const raw = await fetchTrackCachedOrNetwork(targetTrack.audioRef, true);
        const blob = new Blob([base64ToUint8Array(raw.base64)], { type: raw.mimeType || "audio/mp4" });
        const audioEl = document.getElementById("midi-local-audio");
        if (audioEl) {
          audioEl.src = URL.createObjectURL(blob);
          audioEl.classList.remove("hidden");
          audioEl.play().catch(() => {});
          startMidiReferenceClock();
        }
      } catch (e) {
        alert("Erro ao puxar faixa da pasta VS: " + (e.message || e));
      } finally {
        if (btn) btn.innerHTML = origHtml;
      }
    }

    // ----------------------------------------------------------------------------
    // 7.3 DETECTOR DE SEÇÕES + GERADOR DE FAIXA GUIA.WAV AUTOMÁTICA PARA O MOISES
    // ----------------------------------------------------------------------------
    function inferCueTypeFromSlideText(text, idx) {
      const t = String(text || "").toLowerCase();
      if (/\[?\s*(intro|introducao|introdução)\s*\]?/i.test(t)) return "INTRO";
      if (/\[?\s*(pre-refrao|pré-refrão|pre refrao)\s*\]?/i.test(t)) return "PRE_REFRAO";
      if (/\[?\s*(refr[aã]o\s+final)\s*\]?/i.test(t)) return "REFRAO_FINAL";
      if (/\[?\s*(refrao|refrão|coro)\s*\]?/i.test(t)) return "REFRAO";
      if (/\[?\s*(verso\s*1|primeira\s+parte)\s*\]?/i.test(t)) return "VERSO_1";
      if (/\[?\s*(verso\s*2|segunda\s+parte)\s*\]?/i.test(t)) return "VERSO_2";
      if (/\[?\s*(verso\s*3|terceira\s+parte)\s*\]?/i.test(t)) return "VERSO_3";
      if (/\[?\s*(verso|estribilho)\s*\]?/i.test(t)) return "VERSO";
      if (/\[?\s*(instrumental|solo|interludio|interlúdio)\s*\]?/i.test(t)) return "INSTRUMENTAL";
      if (/\[?\s*(ponte|bridge)\s*\]?/i.test(t)) return "PONTE";
      if (/\[?\s*(subir|sobe|din[aâ]mica)\s*\]?/i.test(t)) return "SUBIR";
      if (/\[?\s*(desce|piano|suave)\s*\]?/i.test(t)) return "DESCE";
      if (/\[?\s*(final|fim)\s*\]?/i.test(t)) return "FINAL";
      if (idx === 0) return "VERSO_1";
      return "";
    }

    // Estende a lista de slides do MIDI & Holyrics com o seletor de Cue da Guia (Intro, Verso, Refrão, Ponte...)
    const _origRenderMidiSlidesList = renderMidiSlidesList;
    renderMidiSlidesList = function() {
      injectEtapa2UiElements();
      _origRenderMidiSlidesList();
      if (midiSlides.length === 0) return;

      midiSlides.forEach((sl, idx) => {
        if (sl.cueType === undefined) {
          sl.cueType = inferCueTypeFromSlideText(sl.text, idx);
        }
        const row = document.getElementById(`midi-slide-row-${idx}`);
        if (!row) return;
        const rightBox = row.querySelector("div.flex.items-center.gap-1\\.5.shrink-0");
        if (rightBox && !rightBox.querySelector(".midi-cue-select")) {
          const sel = document.createElement("select");
          sel.className = "midi-cue-select px-2 py-1 bg-slate-950 border border-amber-500/40 rounded-lg text-[10px] text-amber-300 font-bold";
          sel.title = "Anunciar esta seção na Faixa Guia 1 compasso (4 tempos) antes deste tempo";
          sel.innerHTML = GUIDE_CUE_OPTIONS.map(opt => `<option value="${opt.value}" ${opt.value === sl.cueType ? 'selected' : ''}>${opt.label}</option>`).join("");
          sel.onchange = (ev) => { midiSlides[idx].cueType = ev.target.value; };
          rightBox.prepend(sel);
        }
      });
    };

    // Prévia ao vivo com Voz em Português (Web Speech API) sincronizada com o relógio da aba MIDI!
    let guideVoicePreviewActive = false;
    let guideSpokenCuesSet = new Set();
    let guideVoiceInterval = null;

    function speakPortugueseCue(textToSpeak) {
      if (!("speechSynthesis" in window)) return;
      try {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(textToSpeak);
        u.lang = "pt-BR";
        u.rate = 1.25;
        u.pitch = 1.0;
        window.speechSynthesis.speak(u);
      } catch (e) {}
    }

    function toggleVoiceGuidePreview() {
      guideVoicePreviewActive = !guideVoicePreviewActive;
      const lbl = document.getElementById("lbl-preview-guide");
      const btn = document.getElementById("btn-preview-guide-voice");
      guideSpokenCuesSet.clear();

      if (guideVoicePreviewActive) {
        if (lbl) lbl.textContent = "🗣️ Guia Falada: ON";
        btn?.classList.add("bg-emerald-600", "text-white");
        speakPortugueseCue("Guia falada ativada");

        const SPOKEN_NAMES = {
          INTRO: "Introdução, 1, 2, 3, 4",
          VERSO_1: "Verso um, 2, 3, 4",
          VERSO_2: "Verso dois, 2, 3, 4",
          VERSO_3: "Verso três, 2, 3, 4",
          VERSO: "Verso, 2, 3, 4",
          PRE_REFRAO: "Pré Refrão, 2, 3, 4",
          REFRAO: "Refrão, 2, 3, 4",
          REFRAO_FINAL: "Refrão final, 2, 3, 4",
          INSTRUMENTAL: "Instrumental, 2, 3, 4",
          PONTE: "Ponte, 2, 3, 4",
          SUBIR: "Subir dinâmica, 2, 3, 4",
          DESCE: "Descer dinâmica, 2, 3, 4",
          FINAL: "Final, 2, 3, 4"
        };

        if (guideVoiceInterval) clearInterval(guideVoiceInterval);
        guideVoiceInterval = setInterval(() => {
          const nowSec = getMidiReferenceCurrentTime();
          const bpm = Math.max(40, Math.min(240, Number(document.getElementById("midi-bpm-input")?.value) || 120));
          const fourBeatsSec = (60 / bpm) * 4;

          midiSlides.forEach((sl, idx) => {
            if (!sl.cueType || !sl.timeSec) return;
            const triggerTime = Math.max(0, sl.timeSec - fourBeatsSec);
            const key = `${idx}_${sl.cueType}`;
            if (nowSec >= triggerTime && nowSec <= triggerTime + 0.65 && !guideSpokenCuesSet.has(key)) {
              guideSpokenCuesSet.add(key);
              speakPortugueseCue(SPOKEN_NAMES[sl.cueType] || sl.cueType);
            }
          });
        }, 120);
      } else {
        if (lbl) lbl.textContent = "🗣️ Ouvir Guia Falada";
        btn?.classList.remove("bg-emerald-600", "text-white");
        if (guideVoiceInterval) { clearInterval(guideVoiceInterval); guideVoiceInterval = null; }
      }
    }

    // Conecta a Guia.wav gerada diretamente ao exportador do Reaper (.RPP) se a pasta do Moises não tiver faixa Guia!
    const _origOpenReaperModal = openReaperModal;
    openReaperModal = async function(repId) {
      const savedGuides = await dbGet("catalog", "guideAutomations");
      if (savedGuides) customGuideMemory = savedGuides;
      return _origOpenReaperModal(repId);
    };


    injectEtapa2UiElements();
// ============================================================================
    // 8. ETAPA 3: ESCALA DA EQUIPE POR CULTO + ALERTA DE REPETIÇÃO + "BAÚ DO DOXA"
    // ============================================================================
    let rosterDirectory = {}; // repId ou "dia_culto" -> { vocais: "", banda: "", ministrosPorMusica: { idx: "Nome" } }

    function getRepRosterKey(rep) {
      if (!rep) return "";
      return `${String(rep.dia || "").trim()}__${String(rep.culto || "").trim()}`;
    }

    async function loadRosterDirectory() {
      try {
        const saved = await dbGet("catalog", "doxaTeamRoster_v1");
        if (saved && typeof saved === "object") rosterDirectory = saved;
      } catch (e) {}
    }

    async function saveRosterDirectory() {
      try {
        await dbPut("catalog", "doxaTeamRoster_v1", rosterDirectory);
      } catch (e) {}
    }

    function getRosterForRep(rep) {
      if (!rep) return { vocais: "", banda: "", ministrosPorMusica: {} };
      const byId = rosterDirectory["ID_" + rep.id];
      const byKey = rosterDirectory[getRepRosterKey(rep)];
      const found = byId || byKey || {};
      return {
        vocais: rep.escalaVocais || found.vocais || "",
        banda: rep.escalaBanda || found.banda || "",
        ministrosPorMusica: found.ministrosPorMusica || {}
      };
    }

    // Calcula há quantos dias cada música foi tocada pela última vez nos Repertórios
    function getSongLastPlayedStats(songName) {
      const targetKey = normalizeSongKey(removeHymnPrefix(songName));
      if (!targetKey || !Array.isArray(repertorios)) return null;

      const today = new Date();
      today.setHours(12, 0, 0, 0);
      let lastDate = null;
      let lastDiaStr = "";
      let totalInReps = 0;

      repertorios.forEach(rep => {
        const d = parseRepDate(rep.dia);
        (rep.itens || []).forEach(it => {
          if (normalizeSongKey(removeHymnPrefix(it.musica)) === targetKey) {
            totalInReps++;
            if (d && d.getTime() <= today.getTime() + (86400000 * 3)) {
              if (!lastDate || d.getTime() > lastDate.getTime()) {
                lastDate = d;
                lastDiaStr = rep.dia;
              }
            }
          }
        });
      });

      if (!lastDate) return { daysAgo: null, lastDiaStr: "", totalInReps };
      const diffDays = Math.max(0, Math.round((today.getTime() - lastDate.getTime()) / 86400000));
      return { daysAgo: diffDays, lastDiaStr, totalInReps };
    }

    // Injeta os campos de Escala da Equipe e o botão "💎 Sugerir do Baú" dentro do modal de Repertório
    function injectEtapa3ModalElements() {
      const repForm = document.getElementById("repertorio-form");
      if (!repForm) return;

      // 1. Bloco de Escala (Vocais e Banda) logo abaixo de Data/Culto/Tema
      if (!document.getElementById("rep-escala-box")) {
        const firstGrid = repForm.querySelector("div.grid");
        if (firstGrid) {
          const escalaDiv = document.createElement("div");
          escalaDiv.id = "rep-escala-box";
          escalaDiv.className = "grid grid-cols-1 sm:grid-cols-2 gap-2 bg-slate-800/50 border border-indigo-500/30 rounded-xl p-3";
          escalaDiv.innerHTML = `
            <div>
              <label class="block text-[11px] font-extrabold uppercase text-indigo-300 mb-1"><i class="fa-solid fa-microphone-lines mr-1"></i>Ministros / Vocais Escalados</label>
              <input type="text" id="rep-escala-vocais" placeholder="Ex: Luiz, Giovanna, Ana..." class="w-full px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-xl text-xs text-white" />
            </div>
            <div>
              <label class="block text-[11px] font-extrabold uppercase text-emerald-300 mb-1"><i class="fa-solid fa-guitar mr-1"></i>Banda / Instrumental Escalado</label>
              <input type="text" id="rep-escala-banda" placeholder="Ex: Teclado: Luiz | Violão: Lucas | Batera..." class="w-full px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-xl text-xs text-white" />
            </div>`;
          firstGrid.insertAdjacentElement("afterend", escalaDiv);
        }
      }

      // 2. Botão "💎 Sugerir do Baú" e caixa de sugestões
      const draftContainer = document.getElementById("rep-draft-items");
      if (draftContainer && !document.getElementById("btn-rep-bau")) {
        const bauBar = document.createElement("div");
        bauBar.className = "flex flex-wrap items-center justify-between gap-2 pt-1";
        bauBar.innerHTML = `
          <span class="text-[11px] text-slate-400">Dica: Digite na busca para ver alertas de repetição recente.</span>
          <button type="button" onclick="toggleBauSuggestionsPanel()" id="btn-rep-bau" class="px-3 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-300 text-xs font-extrabold flex items-center gap-1.5">
            <i class="fa-solid fa-gem"></i><span>💎 Sugerir do Baú (+90 dias sem tocar)</span>
          </button>`;
        draftContainer.insertAdjacentElement("beforebegin", bauBar);

        const bauPanel = document.createElement("div");
        bauPanel.id = "rep-bau-panel";
        bauPanel.className = "hidden bg-slate-950 border border-cyan-500/40 rounded-xl p-3 space-y-2 max-h-52 overflow-y-auto custom-scroll";
        draftContainer.insertAdjacentElement("beforebegin", bauPanel);
      }
    }

    function toggleBauSuggestionsPanel() {
      const panel = document.getElementById("rep-bau-panel");
      if (!panel) return;
      const isHidden = panel.classList.contains("hidden");
      if (!isHidden) {
        panel.classList.add("hidden");
        return;
      }

      const inDraftSet = new Set(draftRepertorioItems.map(i => normalizeSongKey(i.musica)));
      const candidates = [];

      songs.forEach(s => {
        if (!s.musica || inDraftSet.has(normalizeSongKey(s.musica))) return;
        const st = getSongLastPlayedStats(s.musica);
        const daysAgo = st ? st.daysAgo : null;
        if (daysAgo === null || daysAgo >= 75) {
          candidates.push({ song: s, daysAgo, vezes: Number(s.vezes) || 0 });
        }
      });

      // Prioriza músicas conhecidas da igreja (vezes > 0) que estão há muito tempo sem tocar
      candidates.sort((a, b) => {
        const dA = a.daysAgo === null ? 999 : a.daysAgo;
        const dB = b.daysAgo === null ? 999 : b.daysAgo;
        return (b.vezes * 20 + dB) - (a.vezes * 20 + dA);
      });

      const top = candidates.slice(0, 25);
      panel.innerHTML = `
        <div class="flex items-center justify-between border-b border-slate-800 pb-1.5">
          <span class="text-[11px] font-extrabold text-cyan-300 uppercase"><i class="fa-solid fa-gem mr-1"></i>Sugestões do Baú DOXA (Clique para incluir no culto)</span>
          <button type="button" onclick="document.getElementById('rep-bau-panel').classList.add('hidden')" class="text-xs text-slate-400 hover:text-white">✕</button>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          ${top.map(({ song, daysAgo }) => {
            const badge = daysAgo === null ? "Nunca escalada no app" : `Há ${daysAgo} dias sem tocar`;
            return `
              <button type="button" onclick="quickAddBauSong(${song.id})" class="text-left px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-cyan-950/60 border border-slate-800 hover:border-cyan-500/40 flex items-center justify-between gap-2 transition">
                <div class="min-w-0">
                  <span class="text-xs font-bold text-white truncate block">${song.musica}</span>
                  <span class="text-[10px] text-cyan-300 block">${badge} • ${song.vezes || 0}x</span>
                </div>
                <span class="px-1.5 py-0.5 rounded bg-slate-800 text-amber-400 font-bold text-[10px] shrink-0">${song.tom || "-"}</span>
              </button>`;
          }).join("")}
        </div>`;
      panel.classList.remove("hidden");
    }

    function quickAddBauSong(songId) {
      const s = songs.find(x => x.id === Number(songId));
      if (!s) return;
      draftRepertorioItems.push({
        momento: document.getElementById("rep-item-momento")?.value || "Adoração",
        musica: s.musica,
        autor: s.autor || "",
        tom: s.tom || "",
        ref: s.ref || "",
        fileId: s.fileId || "",
        ministro: ""
      });
      renderDraftRepertorioItems();
      toggleBauSuggestionsPanel();
    }

    // Sobrescreve o dropdown de busca de músicas no Repertório para mostrar o Alerta de Repetição Recente
    const _origFilterRepSongsDropdown = filterRepSongsDropdown;
    filterRepSongsDropdown = function() {
      const q = (document.getElementById("rep-item-song-search")?.value || "").toLowerCase().trim();
      const drop = document.getElementById("dropdown-rep-songs");
      if (!drop) return _origFilterRepSongsDropdown();

      const matched = songs.filter(s => !q || (s.musica && s.musica.toLowerCase().includes(q)) || (s.autor && s.autor.toLowerCase().includes(q))).slice(0, 40);
      drop.innerHTML = matched.map(s => {
        const st = getSongLastPlayedStats(s.musica);
        let statusBadge = "";
        if (st && st.daysAgo !== null) {
          if (st.daysAgo <= 21) {
            statusBadge = `<span class="text-[10px] px-1.5 py-0.5 rounded bg-rose-500/25 border border-rose-500/40 text-rose-300 font-extrabold">⚠️ Tocada há ${st.daysAgo}d (${st.lastDiaStr})</span>`;
          } else if (st.daysAgo <= 45) {
            statusBadge = `<span class="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold">Há ${st.daysAgo}d</span>`;
          } else {
            statusBadge = `<span class="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">Há ${st.daysAgo}d</span>`;
          }
        }
        const safeName = String(s.musica || "").replace(/'/g, "\\'");
        return `
          <button type="button" onclick="document.getElementById('rep-item-song-id').value=${s.id};document.getElementById('rep-item-song-search').value='${safeName}';document.getElementById('dropdown-rep-songs').classList.add('hidden');" class="w-full text-left px-3 py-2 text-xs text-white hover:bg-amber-600/25 flex items-center justify-between gap-2 border-b border-slate-800/60">
            <span class="truncate"><strong>${s.musica}</strong> <span class="text-slate-400">(${s.tom || "-"})</span></span>
            ${statusBadge}
          </button>`;
      }).join("");
      drop.classList.remove("hidden");
    };

    // Estende a lista de itens do rascunho de Repertório com o campo "🎤 Ministro" por música
    const _origRenderDraftRepertorioItems = renderDraftRepertorioItems;
    renderDraftRepertorioItems = function() {
      injectEtapa3ModalElements();
      const container = document.getElementById("rep-draft-items");
      if (!container) return _origRenderDraftRepertorioItems();

      container.innerHTML = draftRepertorioItems.map((it, i) => `
        <div class="flex flex-wrap items-center justify-between gap-2 bg-slate-900 px-3 py-2 rounded-lg text-xs border border-slate-800">
          <div class="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
            <span class="text-amber-400 font-bold">${i + 1}.</span>
            <input type="text" value="${(it.momento || '').replace(/"/g, '&quot;')}" onchange="draftRepertorioItems[${i}].momento=this.value" placeholder="Momento" class="w-24 px-2 py-1 bg-slate-800 border border-slate-700 rounded text-amber-300 font-semibold text-xs" />
            <span class="font-bold text-white truncate flex-1 min-w-[120px]">${it.musica}</span>
            <input type="text" value="${(it.ministro || '').replace(/"/g, '&quot;')}" onchange="draftRepertorioItems[${i}].ministro=this.value" placeholder="🎤 Ministro(a)" class="w-28 px-2 py-1 bg-slate-800 border border-indigo-500/40 rounded text-indigo-200 font-semibold text-xs" title="Quem ministra esta música" />
            <input type="text" value="${(it.tom || '').replace(/"/g, '&quot;')}" onchange="draftRepertorioItems[${i}].tom=this.value" placeholder="Tom" class="w-12 px-1.5 py-1 bg-slate-800 border border-slate-700 rounded text-center text-amber-400 font-bold text-xs" />
          </div>
          <div class="flex items-center gap-1">
            <button type="button" onclick="moveDraftItem(${i},-1)" class="w-6 h-6 rounded bg-slate-800 text-slate-300 hover:text-white">↑</button>
            <button type="button" onclick="moveDraftItem(${i},1)" class="w-6 h-6 rounded bg-slate-800 text-slate-300 hover:text-white">↓</button>
            <button type="button" onclick="draftRepertorioItems.splice(${i},1);renderDraftRepertorioItems();" class="w-6 h-6 rounded bg-rose-600/20 text-rose-400">×</button>
          </div>
        </div>`).join("");
    };

    const _origOpenRepertorioModal = openRepertorioModal;
    openRepertorioModal = function(repId = null) {
      injectEtapa3ModalElements();
      _origOpenRepertorioModal(repId);
      const vInp = document.getElementById("rep-escala-vocais");
      const bInp = document.getElementById("rep-escala-banda");
      document.getElementById("rep-bau-panel")?.classList.add("hidden");

      if (repId) {
        const rep = repertorios.find(r => r.id === Number(repId));
        const rst = getRosterForRep(rep);
        if (vInp) vInp.value = rst.vocais || "";
        if (bInp) bInp.value = rst.banda || "";
        draftRepertorioItems.forEach((it, idx) => {
          if (!it.ministro && rst.ministrosPorMusica && rst.ministrosPorMusica[idx]) {
            it.ministro = rst.ministrosPorMusica[idx];
          }
        });
        renderDraftRepertorioItems();
      } else {
        if (vInp) vInp.value = "";
        if (bInp) bInp.value = "";
      }
    };

    const _origSaveRepertorio = saveRepertorio;
    saveRepertorio = async function(e) {
      const vocais = document.getElementById("rep-escala-vocais")?.value.trim() || "";
      const banda = document.getElementById("rep-escala-banda")?.value.trim() || "";
      const dia = document.getElementById("rep-dia")?.value.trim() || "";
      const culto = document.getElementById("rep-culto")?.value.trim() || "";
      const editId = document.getElementById("rep-edit-id")?.value;

      const ministrosPorMusica = {};
      draftRepertorioItems.forEach((it, idx) => {
        if (it.ministro) ministrosPorMusica[idx] = it.ministro.trim();
      });

      await _origSaveRepertorio(e);

      const savedRep = repertorios.find(r => (editId && r.id === Number(editId)) || (r.dia === dia && r.culto === culto)) || repertorios[0];
      if (savedRep) {
        savedRep.escalaVocais = vocais;
        savedRep.escalaBanda = banda;
        const entry = { vocais, banda, ministrosPorMusica };
        rosterDirectory["ID_" + savedRep.id] = entry;
        rosterDirectory[getRepRosterKey(savedRep)] = entry;
        await saveRosterDirectory();
        renderFeaturedRepertorio();
        renderPalco();
      }
    };

    // Exibe a Escala da Equipe e o Ministro de cada música no card do Culto e no Modo Palco
    const _origRenderFeaturedRepertorio = renderFeaturedRepertorio;
    renderFeaturedRepertorio = function(isNextBadge = false) {
      _origRenderFeaturedRepertorio(isNextBadge);
      const rep = repertorios.find(r => r.id === selectedRepertorioId) || findNextUpcomingRepertorio();
      const bodyEl = document.getElementById("featured-rep-body");
      if (!rep || !bodyEl) return;

      const rst = getRosterForRep(rep);
      if (rst.vocais || rst.banda) {
        const rosterBanner = document.createElement("div");
        rosterBanner.className = "bg-slate-950/90 border border-indigo-500/30 rounded-xl p-3 flex flex-wrap items-center gap-4 text-xs";
        rosterBanner.innerHTML = `
          ${rst.vocais ? `<div><span class="text-[10px] font-extrabold uppercase text-indigo-400 block"><i class="fa-solid fa-microphone-lines mr-1"></i>Vocais Escalados</span><strong class="text-white">${rst.vocais}</strong></div>` : ""}
          ${rst.banda ? `<div><span class="text-[10px] font-extrabold uppercase text-emerald-400 block"><i class="fa-solid fa-guitar mr-1"></i>Banda Escalada</span><strong class="text-white">${rst.banda}</strong></div>` : ""}`;
        bodyEl.prepend(rosterBanner);
      }
    };

    // Inclui automaticamente a Escala da Equipe e quem ministra cada música na mensagem do WhatsApp da Equipe!
    const _origBuildWhatsAppTextAsync = buildWhatsAppTextAsync;
    buildWhatsAppTextAsync = async function(rep, mode) {
      const baseText = await _origBuildWhatsAppTextAsync(rep, mode);
      if (mode !== "equipe" || !rep) return baseText;

      const rst = getRosterForRep(rep);
      let escalaHeader = "";
      if (rst.vocais || rst.banda) {
        escalaHeader = `\n👥 *ESCALA DA EQUIPE:*\n` +
          (rst.vocais ? `🎤 *Vocais:* ${rst.vocais}\n` : "") +
          (rst.banda ? `🎸 *Banda:* ${rst.banda}\n` : "");
      }

      // Insere a escala logo após o Tema e adiciona o nome do ministro nas músicas se houver
      let updated = escalaHeader
        ? baseText.replace(/(\*Tema:\*[^\n]*\n)/, `$1${escalaHeader}`)
        : baseText;

      (rep.itens || []).forEach((it, idx) => {
        const min = it.ministro || (rst.ministrosPorMusica && rst.ministrosPorMusica[idx]);
        if (min) {
          const linePrefix = `${idx + 1}. *${it.momento}:*`;
          updated = updated.replace(linePrefix, `${idx + 1}. *${it.momento}* _(🎤 ${min})_:`);
        }
      });

      return updated;
    };

    loadRosterDirectory().then(() => {
      injectEtapa3ModalElements();
      if (repertorios && repertorios.length > 0) {
        renderFeaturedRepertorio();
      }
    });
// ============================================================================
    // 9. MOTOR DE VOZ HUMANA REAL PARA A FAIXA GUIA.WAV (TTS PT-BR + VOZ PRÓPRIA)
    // ============================================================================
    let guideVoiceBankBuffers = {}; // cueKey -> AudioBuffer decodificado em memória

    const GUIDE_VOICE_DICTIONARY = {
      INTRO:        "Introdução",
      VERSO_1:      "Verso um",
      VERSO_2:      "Verso dois",
      VERSO_3:      "Verso três",
      VERSO:        "Verso",
      PRE_REFRAO:   "Pré refrão",
      REFRAO:       "Refrão",
      REFRAO_FINAL: "Refrão final",
      INSTRUMENTAL: "Instrumental",
      PONTE:        "Ponte",
      SUBIR:        "Subir dinâmica",
      DESCE:        "Descer dinâmica",
      FINAL:        "Final",
      COUNT_1:      "Um",
      COUNT_2:      "Dois",
      COUNT_3:      "Três",
      COUNT_4:      "Quatro"
    };

    // Busca o áudio falado no cache local (IndexedDB) ou baixa automaticamente via Código.gs
    async function getOrFetchSpokenCueBuffer(cueKey) {
      if (guideVoiceBankBuffers[cueKey]) return guideVoiceBankBuffers[cueKey];
      const ctx = ensureAudioContext();
      if (!ctx) return null;

      const dbKey = "voiceCue_ptBR_" + cueKey;
      let savedB64 = await dbGet("catalog", dbKey);

      if (!savedB64 && navigator.onLine && scriptUrl) {
        const phrase = GUIDE_VOICE_DICTIONARY[cueKey] || cueKey;
        try {
          const res = await fetch(`${scriptUrl}?action=obterVozGuiaTts&texto=${encodeURIComponent(phrase)}`);
          const data = await res.json();
          if (data && data.status === "ok" && data.base64) {
            savedB64 = data.base64;
            await dbPut("catalog", dbKey, savedB64);
          }
        } catch (e) {}
      }

      if (savedB64) {
        try {
          const cleanB64 = String(savedB64).replace(/^data:[^;]+;base64,/, "");
          const bytes = base64ToUint8Array(cleanB64);
          const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
          const decoded = await decodeBufferCrossBrowser(ctx, ab);
          guideVoiceBankBuffers[cueKey] = decoded;
          return decoded;
        } catch (errDec) {}
      }
      return null;
    }

    // Copia um AudioBuffer de voz para dentro da timeline do arquivo Guia.wav (com reamostragem automática)
    function mixSpokenBufferIntoPcm(targetPcm, targetSampleRate, audioBuf, insertTimeSec, gain = 1.15, maxDurSec = 1.4) {
      if (!audioBuf || insertTimeSec < 0) return;
      const srcData = audioBuf.getChannelData(0);
      const srcRate = audioBuf.sampleRate;
      const ratio = srcRate / targetSampleRate;

      // Remove pequeno silêncio inicial comum em arquivos MP3 de TTS
      let trimStart = 0;
      while (trimStart < srcData.length && Math.abs(srcData[trimStart]) < 0.015) {
        trimStart++;
      }

      const availableSrcLen = Math.max(0, srcData.length - trimStart);
      const outSamples = Math.min(
        Math.floor(maxDurSec * targetSampleRate),
        Math.floor(availableSrcLen / ratio)
      );
      const startOffset = Math.floor(insertTimeSec * targetSampleRate);

      for (let i = 0; i < outSamples && (startOffset + i) < targetPcm.length; i++) {
        const srcIdx = trimStart + Math.min(availableSrcLen - 1, Math.floor(i * ratio));
        // Fade-out suave nos últimos 10% para nunca estalar
        const fade = i > outSamples * 0.9 ? (outSamples - i) / (outSamples * 0.1) : 1.0;
        targetPcm[startOffset + i] += srcData[srcIdx] * gain * fade;
      }
    }

    // Sobrescreve o gerador de Guia.wav para incluir VOZ FALADA REAL + Contagem "Dois, Três, Quatro" + Click de apoio!
    downloadAndSaveAutoGuideWav = async function() {
      if (midiSlides.length === 0) {
        alert("Gere os slides e marque os tempos primeiro para criar a faixa Guia.wav falada.");
        return;
      }

      const btn = document.getElementById("btn-generate-guide-wav");
      const origHtml = btn ? btn.innerHTML : "";
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i><span>Sintetizando Vozes em Português...</span>`;
      }

      try {
        const bpm = Math.max(40, Math.min(240, Number(document.getElementById("midi-bpm-input")?.value) || 120));
        const songTitle = midiStudioSong ? midiStudioSong.musica : (prompt("Nome da música para a faixa Guia:") || "Musica_DOXA");
        const beatSec = 60 / bpm;

        const cues = midiSlides.filter(s => s.cueType && s.timeSec > 0);
        if (cues.length === 0 && midiSlides.length > 0) {
          cues.push({ timeSec: midiSlides[0].timeSec || (beatSec * 4), cueType: "INTRO" });
        }

        // 1. Baixa/carrega os áudios das palavras necessárias + contagem ("Dois", "Três", "Quatro")
        const neededKeys = new Set(["COUNT_1", "COUNT_2", "COUNT_3", "COUNT_4"]);
        cues.forEach(c => neededKeys.add(c.cueType));

        // Busca sequencialmente com pequena pausa + retry para o Google TTS nunca bloquear palavras como 'Subir dinâmica'
        const missingVoices = [];
        for (const k of Array.from(neededKeys)) {
          let bufVoice = await getOrFetchSpokenCueBuffer(k);
          if (!bufVoice) {
            await new Promise(r => setTimeout(r, 250));
            bufVoice = await getOrFetchSpokenCueBuffer(k);
          }
          if (!bufVoice) missingVoices.push(GUIDE_VOICE_DICTIONARY[k] || k);
          await new Promise(r => setTimeout(r, 120));
        }

        // 2. Monta a timeline do arquivo WAV (22050 Hz Mono 16-bit)
        const sampleRate = 22050;
        const maxSlideSec = midiSlides.reduce((acc, s) => Math.max(acc, Number(s.timeSec) || 0), 0);
        const durationSec = Math.max(maxSlideSec + 8, 30);
        const totalSamples = Math.ceil(durationSec * sampleRate);
        const pcmFloat = new Float32Array(totalSamples);

        // Click discreto de apoio junto com a voz nos 4 tempos antes da entrada
        const addClickTick = (startSec, freqHz, amp = 0.25) => {
          if (startSec < 0 || startSec >= durationSec) return;
          const startIdx = Math.floor(startSec * sampleRate);
          const len = Math.floor(0.045 * sampleRate);
          for (let i = 0; i < len && (startIdx + i) < totalSamples; i++) {
            const env = Math.pow(1 - (i / len), 2.2);
            pcmFloat[startIdx + i] += Math.sin(2 * Math.PI * freqHz * (i / sampleRate)) * amp * env;
          }
        };

        cues.forEach(cue => {
          const enterSec = Number(cue.timeSec) || 0;
          const countStartSec = enterSec - (4 * beatSec); // Exatamente 1 compasso (4 tempos) antes da seção entrar!

          // Tempo 1 do compasso de aviso: Fala o nome da Seção ("Refrão!", "Ponte!", "Verso!")
          const sectionVoiceBuf = guideVoiceBankBuffers[cue.cueType];
          const speakStartSec = Math.max(0, countStartSec);
          if (sectionVoiceBuf) {
            mixSpokenBufferIntoPcm(pcmFloat, sampleRate, sectionVoiceBuf, speakStartSec, 1.28, Math.max(1.45, beatSec * 2.2));
          }

          // Tempos 1, 2, 3 e 4: Click de referência + Voz contando "Dois, Três, Quatro!" nos tempos 2, 3 e 4
          const countKeys = ["COUNT_1", "COUNT_2", "COUNT_3", "COUNT_4"];
          for (let b = 0; b < 4; b++) {
            const tickSec = countStartSec + (b * beatSec);
            if (tickSec >= 0) {
              addClickTick(tickSec, b === 0 ? 1200 : 880, 0.28);
              // Se for Tempo 2, 3 ou 4 (ou Tempo 1 caso a fala da seção seja curta), fala o número da contagem!
              if (b >= 1) {
                const numBuf = guideVoiceBankBuffers[countKeys[b]];
                if (numBuf) {
                  mixSpokenBufferIntoPcm(pcmFloat, sampleRate, numBuf, tickSec, 1.10, beatSec * 0.95);
                }
              }
            }
          }
        });

        // Normaliza para evitar distorção (clipping) e exporta para WAV 16-bit
        let peak = 0;
        for (let i = 0; i < totalSamples; i++) {
          const a = Math.abs(pcmFloat[i]);
          if (a > peak) peak = a;
        }
        const norm = peak > 0.98 ? (0.95 / peak) : 1.0;

        const dataSize = totalSamples * 2;
        const buf = new ArrayBuffer(44 + dataSize);
        const view = new DataView(buf);
        const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
        writeStr(0, "RIFF"); view.setUint32(4, 36 + dataSize, true); writeStr(8, "WAVE");
        writeStr(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
        view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
        writeStr(36, "data"); view.setUint32(40, dataSize, true);
        const pcm16 = new Int16Array(buf, 44);
        for (let i = 0; i < totalSamples; i++) {
          const s = Math.max(-1, Math.min(1, pcmFloat[i] * norm));
          pcm16[i] = s < 0 ? s * 32768 : s * 32767;
        }

        const wavBytes = new Uint8Array(buf);
        const safeTitle = songTitle.replace(/[\\/:*?"<>|]/g, "");
        const blob = new Blob([wavBytes], { type: "audio/wav" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `${safeTitle} - Guia.wav`;
        a.click();

        // Salva na memória para embutir automaticamente no projeto .RPP do Reaper
        const key = normalizeSongKey(songTitle);
        const savedGuides = (await dbGet("catalog", "guideAutomations")) || {};
        savedGuides[key] = {
          musica: songTitle,
          bpm,
          wavBase64: uint8ArrayToBase64(wavBytes),
          cues: cues.map(s => ({ cueType: s.cueType, timeSec: s.timeSec })),
          updatedAt: Date.now()
        };
        await dbPut("catalog", "guideAutomations", savedGuides);
        customGuideMemory = savedGuides;

        const warnMissing = (typeof missingVoices !== "undefined" && missingVoices.length > 0)
          ? `\n⚠️ Aviso: não foi possível baixar a voz de: ${missingVoices.join(", ")} (verifique a internet ou grave em 'Gravar Minha Voz').`
          : "";
        alert(`✅ Faixa "${safeTitle} - Guia.wav" gerada COM VOZ EM PORTUGUÊS e vinculada ao Reaper!${warnMissing}`);
      } catch (err) {
        alert("Erro ao gerar Guia falada: " + (err.message || err));
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = origHtml;
        }
      }
    };

    // Botão extra para gravar a sua própria voz nas palavras da Guia se desejar!
    function injectCustomVoiceModalButton() {
      const midiTopHeader = document.querySelector("#view-midi > div:first-child > div:last-child");
      if (midiTopHeader && !document.getElementById("btn-custom-voice-bank")) {
        const b = document.createElement("button");
        b.type = "button";
        b.id = "btn-custom-voice-bank";
        b.onclick = () => openCustomGuideVoiceModal();
        b.className = "px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5";
        b.innerHTML = `<i class="fa-solid fa-microphone text-rose-400"></i><span>Gravar Minha Voz</span>`;
        midiTopHeader.appendChild(b);
      }
    }

    let customVoiceRec = null;
    let customVoiceChunks = [];

    function openCustomGuideVoiceModal() {
      let m = document.getElementById("custom-voice-bank-modal");
      if (!m) {
        m = document.createElement("div");
        m.id = "custom-voice-bank-modal";
        m.className = "fixed inset-0 bg-black/85 z-50 flex items-center justify-center p-4";
        document.body.appendChild(m);
      }
      const rowsHtml = Object.entries(GUIDE_VOICE_DICTIONARY).map(([k, phrase]) => `
        <div class="flex items-center justify-between bg-slate-800/80 px-3 py-2 rounded-xl border border-slate-700 text-xs">
          <div>
            <strong class="text-white">${phrase}</strong>
            <span class="text-[10px] text-slate-400 ml-1">(${k})</span>
          </div>
          <div class="flex items-center gap-1.5">
            <button type="button" onclick="previewSingleGuideWord('${k}')" class="px-2.5 py-1 rounded-lg bg-slate-900 text-emerald-400 font-bold">▶️ Ouvir</button>
            <button type="button" id="btn-vrec-${k}" onclick="recordCustomGuideWord('${k}')" class="px-2.5 py-1 rounded-lg bg-rose-600/25 border border-rose-500/40 text-rose-300 font-bold">🎙️ Gravar</button>
          </div>
        </div>`).join("");

      m.innerHTML = `
        <div class="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full p-5 space-y-3 max-h-[88vh] overflow-y-auto custom-scroll">
          <div class="flex items-center justify-between border-b border-slate-800 pb-2">
            <div>
              <h3 class="text-base font-extrabold text-white">Banco de Vozes da Faixa Guia</h3>
              <p class="text-xs text-slate-400">Por padrão usamos a voz em Português do Google. Se quiser, grave a sua própria voz abaixo!</p>
            </div>
            <button type="button" onclick="document.getElementById('custom-voice-bank-modal').classList.add('hidden')" class="text-slate-400 hover:text-white"><i class="fa-solid fa-xmark"></i></button>
          </div>
          <div class="space-y-1.5">${rowsHtml}</div>
          <div class="flex justify-between pt-2 border-t border-slate-800">
            <button type="button" onclick="resetGuideVoicesToGoogleTts()" class="px-3 py-1.5 rounded-xl bg-slate-800 text-amber-300 text-xs font-bold">Restaurar Voz Google</button>
            <button type="button" onclick="document.getElementById('custom-voice-bank-modal').classList.add('hidden')" class="px-4 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-bold">Concluir</button>
          </div>
        </div>`;
      m.classList.remove("hidden");
    }

    async function previewSingleGuideWord(cueKey) {
      const buf = await getOrFetchSpokenCueBuffer(cueKey);
      const ctx = ensureAudioContext();
      if (!buf || !ctx) {
        alert("Atualize a implantação do Código.gs (obterVozGuiaTts) ou grave sua voz no botão ao lado!");
        return;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(0);
    }

    async function recordCustomGuideWord(cueKey) {
      const btn = document.getElementById(`btn-vrec-${cueKey}`);
      if (customVoiceRec && customVoiceRec.state === "recording") {
        customVoiceRec.stop();
        if (btn) btn.textContent = "🎙️ Gravar";
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        customVoiceChunks = [];
        customVoiceRec = new MediaRecorder(stream);
        customVoiceRec.ondataavailable = e => { if (e.data.size > 0) customVoiceChunks.push(e.data); };
        customVoiceRec.onstop = () => {
          const blob = new Blob(customVoiceChunks, { type: "audio/webm" });
          const reader = new FileReader();
          reader.onload = async (ev) => {
            const b64 = ev.target.result;
            await dbPut("catalog", "voiceCue_ptBR_" + cueKey, b64);
            delete guideVoiceBankBuffers[cueKey];
            await getOrFetchSpokenCueBuffer(cueKey);
            previewSingleGuideWord(cueKey);
          };
          reader.readAsDataURL(blob);
          stream.getTracks().forEach(t => t.stop());
        };
        customVoiceRec.start();
        if (btn) btn.textContent = "⏹️ Parar (Fale agora!)";
      } catch (e) {
        alert("Permita o uso do microfone para gravar sua voz.");
      }
    }

    async function resetGuideVoicesToGoogleTts() {
      for (const k of Object.keys(GUIDE_VOICE_DICTIONARY)) {
        await dbPut("catalog", "voiceCue_ptBR_" + k, null);
        delete guideVoiceBankBuffers[k];
      }
      alert("Vozes restauradas para a voz padrão em Português do Google!");
    }

    injectCustomVoiceModalButton();
// ============================================================================
    // 10. BANCO DE MÚSICAS EM MODO PALCO + DOWNLOAD OFFLINE TOTAL + COPIAR SLIDES MIDI
    // ============================================================================
    let bankStageActiveSong = null;
    let bankStageToneOffset = 0;
    let bankStageRawText = "";
    let bankOfflineSyncRunning = false;
    let copiedMidiSlideClipboard = null; // Guarda o slide copiado para colar em qualquer posição

    // ----------------------------------------------------------------------------
    // 10.1 ABRIR QUALQUER MÚSICA DO BANCO DIRETO NO MODO PALCO (COM TRANSPOSIÇÃO)
    // ----------------------------------------------------------------------------
    async function extractAndCacheSongChordText(info) {
      const songKey = normalizeSongKey(info.musica);
      const cacheKey = "chordText_v2_" + songKey;

      let txt = await dbGet("chords", cacheKey);
      if (txt && txt.trim()) return txt;

      // Tentativa 1: Extrator de texto/cores direto do Código.gs
      if (navigator.onLine && scriptUrl) {
        try {
          const res = await fetch(`${scriptUrl}?action=obterTextoCifra&fileId=${encodeURIComponent(info.fileId || "")}&musica=${encodeURIComponent(info.musica)}`);
          const data = await res.json();
          if (data && data.texto && data.texto.trim()) {
            txt = data.texto;
          } else if (data && data.pdfBase64) {
            await dbPut("chords", songKey, data.pdfBase64);
            txt = await extractChordTextFromPdfBase64Client(data.pdfBase64);
          }
        } catch (e) {}
      }

      // Tentativa 2: Extrair do PDF salvo no IndexedDB ou buscar via obterPdfsRepertorio
      if (!txt) {
        try {
          let pdfB64 = await dbGet("chords", songKey);
          if (!pdfB64 && navigator.onLine && scriptUrl && (info.fileId || info.hasFile)) {
            const itemPayload = [{ musica: info.musica, autor: info.autor || "", fileId: info.fileId || "", cifraDoxa: info.viewUrl || "" }];
            const resPdf = await fetch(`${scriptUrl}?action=obterPdfsRepertorio&itens=${encodeURIComponent(JSON.stringify(itemPayload))}`);
            const dataPdf = await resPdf.json();
            if (dataPdf && dataPdf.arquivos && dataPdf.arquivos[0] && dataPdf.arquivos[0].pdfBase64) {
              pdfB64 = dataPdf.arquivos[0].pdfBase64;
              await dbPut("chords", songKey, pdfB64);
            }
          }
          if (pdfB64) {
            txt = await extractChordTextFromPdfBase64Client(pdfB64);
          }
        } catch (e2) {}
      }

      if (txt && txt.trim()) {
        await dbPut("chords", cacheKey, txt);
        offlineSavedChordKeys.add(cacheKey);
      }
      return txt || "";
    }

    function ensureBankStageModalExists() {
      if (document.getElementById("bank-stage-modal")) return;
      const m = document.createElement("div");
      m.id = "bank-stage-modal";
      m.className = "fixed inset-0 z-50 bg-black hidden flex-col";
      m.innerHTML = `
        <div class="bg-zinc-950 border-b border-zinc-800 px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div class="flex items-center gap-2.5 min-w-0">
            <span class="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[11px] font-extrabold uppercase shrink-0">
              <i class="fa-solid fa-guitar mr-1"></i>Palco Avulso
            </span>
            <div class="min-w-0">
              <h3 id="bank-stage-title" class="text-sm sm:text-lg font-black text-white truncate">-</h3>
              <p id="bank-stage-subtitle" class="text-[11px] text-zinc-400 truncate">-</p>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-1.5">
            <!-- CONTROLE DE TOM (- / +) -->
            <div class="flex items-center bg-zinc-900 border border-amber-500/40 rounded-xl px-2 py-1 gap-1.5">
              <button type="button" onclick="shiftBankStageKey(-1)" class="w-7 h-6 rounded bg-black hover:bg-amber-500 hover:text-black text-white font-black text-xs" title="Baixar meio tom (-1)">-</button>
              <span id="bank-stage-tom-badge" class="text-xs sm:text-sm font-black text-amber-400 px-1.5">Tom: -</span>
              <button type="button" onclick="shiftBankStageKey(1)" class="w-7 h-6 rounded bg-black hover:bg-amber-500 hover:text-black text-white font-black text-xs" title="Subir meio tom (+1)">+</button>
            </div>

            <!-- METRÔNOMO RÁPIDO -->
            <button type="button" id="btn-bank-stage-metro" onclick="toggleStageMetronome()" class="px-2.5 py-1.5 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-extrabold">
              🥁 Click
            </button>

            <!-- TAMANHO DA FONTE E COLUNAS -->
            <button type="button" onclick="changeBankStageFont(-1)" class="px-2.5 py-1.5 rounded-xl bg-zinc-900 border border-zinc-700 text-white text-xs font-bold">A-</button>
            <button type="button" onclick="changeBankStageFont(1)" class="px-2.5 py-1.5 rounded-xl bg-zinc-900 border border-zinc-700 text-white text-xs font-bold">A+</button>
            <button type="button" onclick="toggleBankStageColumns()" id="btn-bank-stage-cols" class="px-2.5 py-1.5 rounded-xl bg-zinc-900 border border-zinc-700 text-indigo-300 text-xs font-bold">2 Colunas</button>
            <button type="button" onclick="toggleBankStageAutoScroll()" id="btn-bank-stage-scroll" class="px-2.5 py-1.5 rounded-xl bg-zinc-900 border border-zinc-700 text-emerald-300 text-xs font-bold">Auto-Scroll</button>
            <button type="button" onclick="openBankStageManualEditor()" class="px-2.5 py-1.5 rounded-xl bg-zinc-900 border border-zinc-700 text-amber-300 text-xs font-semibold">✏️ Editar</button>
            <button type="button" onclick="closeBankStageModal()" class="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold">✕ Fechar</button>
          </div>
        </div>
        <div id="bank-stage-body" class="flex-1 w-full overflow-y-auto custom-scroll bg-black p-4 sm:p-8"></div>
      `;
      document.body.appendChild(m);
    }

    async function openSongFromBankInStageMode(songId) {
      ensureBankStageModalExists();
      const s = songs.find(x => Number(x.id) === Number(songId)) || songs[0];
      if (!s) return;
      const info = getResolvedSongDetails(s);
      bankStageActiveSong = info;
      bankStageToneOffset = 0;

      const bpm = extractNumericBpm(info.tempo) || 120;
      const metroInput = document.getElementById("stage-metro-bpm");
      if (metroInput) metroInput.value = bpm;

      document.getElementById("bank-stage-title").textContent = info.musica;
      document.getElementById("bank-stage-subtitle").textContent = `${info.autor || "DOXA"}${info.tempo ? ` • ${info.tempo} BPM` : ""}`;
      document.getElementById("bank-stage-tom-badge").textContent = `Tom: ${info.tom || "-"}`;

      const modal = document.getElementById("bank-stage-modal");
      const body = document.getElementById("bank-stage-body");
      modal.classList.remove("hidden");
      modal.classList.add("flex");

      body.innerHTML = `<div class="p-10 text-center text-sm text-amber-300"><i class="fa-solid fa-spinner fa-spin mr-2"></i>Abrindo cifra de <strong>${info.musica}</strong> em Modo Palco...</div>`;

      bankStageRawText = await extractAndCacheSongChordText(info);
      if (bankStageRawText && bankStageRawText.trim()) {
        renderBankStageChordContent();
      } else {
        openBankStageManualEditor();
      }
    }

    function renderBankStageChordContent() {
      const body = document.getElementById("bank-stage-body");
      if (!body || !bankStageActiveSong) return;
      const curTom = transposeChordToken(bankStageActiveSong.tom || "-", bankStageToneOffset);
      document.getElementById("bank-stage-tom-badge").textContent = `Tom: ${curTom}`;

      const htmlContent = renderTransposedChordHtml(bankStageRawText, bankStageToneOffset);
      body.innerHTML = `<pre style="font-size:${stageFontSizePx + 1}px; ${stageTwoColumns ? 'column-count: 2; column-gap: 3rem;' : ''}" class="font-mono whitespace-pre-wrap max-w-6xl mx-auto select-text">${htmlContent}</pre>`;
    }

    function shiftBankStageKey(delta) {
      bankStageToneOffset += delta;
      renderBankStageChordContent();
    }

    function changeBankStageFont(delta) {
      stageFontSizePx = Math.max(11, Math.min(30, stageFontSizePx + delta));
      renderBankStageChordContent();
    }

    function toggleBankStageColumns() {
      stageTwoColumns = !stageTwoColumns;
      const btn = document.getElementById("btn-bank-stage-cols");
      if (btn) btn.textContent = stageTwoColumns ? "1 Coluna" : "2 Colunas";
      renderBankStageChordContent();
    }

    function toggleBankStageAutoScroll() {
      const btn = document.getElementById("btn-bank-stage-scroll");
      if (stageAutoScrollTimer) {
        clearInterval(stageAutoScrollTimer);
        stageAutoScrollTimer = null;
        btn?.classList.remove("bg-emerald-600", "text-white");
      } else {
        stageAutoScrollTimer = setInterval(() => {
          const body = document.getElementById("bank-stage-body");
          if (body) body.scrollBy({ top: stageScrollSpeed, behavior: "auto" });
        }, 45);
        btn?.classList.add("bg-emerald-600", "text-white");
      }
    }

    function openBankStageManualEditor() {
      const body = document.getElementById("bank-stage-body");
      if (!body || !bankStageActiveSong) return;
      body.innerHTML = `
        <div class="max-w-4xl mx-auto bg-zinc-950 border border-amber-500/40 rounded-2xl p-4 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="text-xs font-extrabold text-amber-300"><i class="fa-solid fa-paste mr-1.5"></i>Cole ou edite a letra/cifra de "${bankStageActiveSong.musica}" (Ficará salva offline no aparelho):</span>
            <button type="button" onclick="saveBankStageManualChord()" class="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold">Salvar e Abrir no Palco</button>
          </div>
          <textarea id="bank-stage-manual-ta" rows="18" placeholder="Cole aqui a letra com os acordes acima das sílabas..." class="w-full p-3 bg-black border border-zinc-700 rounded-xl text-xs text-white font-mono">${bankStageRawText || ""}</textarea>
        </div>`;
    }

    async function saveBankStageManualChord() {
      const ta = document.getElementById("bank-stage-manual-ta");
      if (!ta || !ta.value.trim() || !bankStageActiveSong) return;
      bankStageRawText = ta.value;
      const cacheKey = "chordText_v2_" + normalizeSongKey(bankStageActiveSong.musica);
      await dbPut("chords", cacheKey, bankStageRawText);
      offlineSavedChordKeys.add(cacheKey);
      renderBankStageChordContent();
    }

    function closeBankStageModal() {
      const modal = document.getElementById("bank-stage-modal");
      if (modal) { modal.classList.add("hidden"); modal.classList.remove("flex"); }
      if (stageAutoScrollTimer) { clearInterval(stageAutoScrollTimer); stageAutoScrollTimer = null; }
    }

    // ----------------------------------------------------------------------------
    // 10.2 BOTÃO "☁️ BAIXAR TODO O BANCO OFFLINE" (PARA VER QUALQUER MÚSICA SEM INTERNET)
    // ----------------------------------------------------------------------------
    async function downloadEntireSongBankForOfflineStage() {
      if (bankOfflineSyncRunning) return;
      if (!navigator.onLine || !scriptUrl) {
        alert("Conecte-se à internet para baixar todo o banco de cifras para a memória offline.");
        return;
      }

      const songsWithFiles = songs.map(s => getResolvedSongDetails(s)).filter(info => info.hasFile || info.fileId);
      if (songsWithFiles.length === 0) {
        alert("Nenhuma música sincronizada encontrada.");
        return;
      }

      const pending = [];
      for (const info of songsWithFiles) {
        const cacheKey = "chordText_v2_" + normalizeSongKey(info.musica);
        const hasTxt = await dbGet("chords", cacheKey);
        if (!hasTxt) pending.push(info);
      }

      if (pending.length === 0) {
        alert(`✅ Todas as ${songsWithFiles.length} cifras do banco já estão salvas na memória offline deste aparelho! Você já pode abrir qualquer música sem internet.`);
        return;
      }

      if (!confirm(`Deseja baixar e preparar ${pending.length} cifras restantes do banco para leitura instantânea em Modo Palco sem internet?`)) {
        return;
      }

      bankOfflineSyncRunning = true;
      const btn = document.getElementById("btn-download-all-bank-offline");
      const origHtml = btn ? btn.innerHTML : "";

      let done = 0;
      const BATCH_SIZE = 4;
      try {
        for (let i = 0; i < pending.length; i += BATCH_SIZE) {
          const chunk = pending.slice(i, i + BATCH_SIZE);
          await Promise.all(chunk.map(async (info) => {
            try { await extractAndCacheSongChordText(info); } catch (e) {}
            done++;
            if (btn) {
              const pct = Math.round((done / pending.length) * 100);
              btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin text-amber-300"></i><span>Salvando Offline: ${done}/${pending.length} (${pct}%)</span>`;
            }
          }));
        }
        await refreshOfflineKeysCache();
        renderSongs();
        alert(`✅ Pronto! ${done} cifras foram salvas no aparelho. Agora você pode abrir qualquer música do Banco em Modo Palco mesmo sem internet!`);
      } finally {
        bankOfflineSyncRunning = false;
        if (btn) btn.innerHTML = origHtml;
      }
    }

    // Injeta o botão "🎸 Palco" em todas as músicas do Banco e ativa o botão flutuante na aba Músicas
    function injectBankStageButtonsAndToolbar() {
      // 1. Botão "☁️ Baixar Banco Offline" ao lado da barra de pesquisa de músicas
      const searchInp = document.getElementById("search-input");
      if (searchInp && searchInp.parentElement && !document.getElementById("btn-download-all-bank-offline")) {
        const btnAll = document.createElement("button");
        btnAll.type = "button";
        btnAll.id = "btn-download-all-bank-offline";
        btnAll.onclick = () => downloadEntireSongBankForOfflineStage();
        btnAll.className = "px-3 py-2 rounded-xl bg-teal-600/25 hover:bg-teal-600/40 border border-teal-500/40 text-teal-200 text-xs font-extrabold flex items-center gap-1.5 shrink-0";
        btnAll.innerHTML = `<i class="fa-solid fa-bolt text-amber-400"></i><span>Baixar Banco p/ Palco Offline</span>`;
        searchInp.parentElement.insertAdjacentElement("afterend", btnAll);
      }

      // 2. Mantém o botão flutuante de Palco ("🎛️ Palco") visível também na aba Músicas!
      const musView = document.getElementById("view-musicas");
      if (musView && !musView.classList.contains("hidden")) {
        document.getElementById("stage-pro-toolbar")?.classList.remove("hidden");
      }
    }

    const _prevRenderSongsBankStage = renderSongs;
    renderSongs = function() {
      _prevRenderSongsBankStage();
      injectBankStageButtonsAndToolbar();

      // Reaplica os filtros atuais para identificar cada música da página atual e adicionar o botão "🎸 Palco"
      const q = document.getElementById("search-input").value.toLowerCase().trim();
      const tag = document.getElementById("filter-tag").value, tom = document.getElementById("filter-tom").value, dif = document.getElementById("filter-dificuldade").value;
      const tempoFilter = document.getElementById("filter-tempo")?.value || "";
      const vezesFilter = document.getElementById("filter-vezes")?.value || "";

      let filtered = songs.filter(s => {
        const tags = parseTags(s.categoria);
        const matchText = (!q || (s.musica && s.musica.toLowerCase().includes(q)) || (s.autor && s.autor.toLowerCase().includes(q)) || (s.ref && s.ref.toLowerCase().includes(q)));
        if (!matchText || (tag && !tags.includes(tag)) || (tom && s.tom !== tom) || (dif && s.dificuldade !== dif)) return false;
        if (tempoFilter) {
          const bpm = extractNumericBpm(s.tempo);
          const tLower = String(s.tempo || "").toLowerCase();
          if (tempoFilter === "LENTA" && !((bpm > 0 && bpm < 75) || tLower.includes("lent"))) return false;
          if (tempoFilter === "MEDIA" && !((bpm >= 75 && bpm <= 110) || tLower.includes("med") || tLower.includes("méd"))) return false;
          if (tempoFilter === "RAPIDA" && !(bpm > 110 || tLower.includes("rap") || tLower.includes("ráp"))) return false;
          if (tempoFilter.startsWith("EXACT::") && String(s.tempo || "").trim() !== tempoFilter.slice(7)) return false;
        }
        const vz = Number(s.vezes) || 0;
        if (vezesFilter === "ZERO" && vz !== 0) return false;
        if (vezesFilter === "1_A_5" && (vz < 1 || vz > 5)) return false;
        if (vezesFilter === "MAIS_5" && vz <= 5) return false;
        return true;
      });
      if (vezesFilter === "ORD_DESC") filtered.sort((a, b) => (Number(b.vezes) || 0) - (Number(a.vezes) || 0));
      else if (vezesFilter === "ORD_ASC") filtered.sort((a, b) => (Number(a.vezes) || 0) - (Number(b.vezes) || 0));
      const pageItems = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

      // Adiciona botão "🎸 Palco" nos cards mobile
      const mobileCards = document.querySelectorAll("#songs-mobile-cards > div");
      mobileCards.forEach((card, idx) => {
        const s = pageItems[idx];
        if (!s) return;
        const actionRow = card.querySelector("div.flex.flex-wrap.items-center.gap-1\\.5");
        if (actionRow && !actionRow.querySelector(".btn-bank-stage")) {
          const isCached = offlineSavedChordKeys.has("chordText_v2_" + normalizeSongKey(s.musica)) || offlineSavedChordKeys.has(normalizeSongKey(s.musica));
          const btn = document.createElement("button");
          btn.type = "button";
          btn.onclick = () => openSongFromBankInStageMode(s.id);
          btn.className = "btn-bank-stage px-2.5 h-8 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white flex items-center gap-1 text-[11px] font-extrabold shadow";
          btn.innerHTML = `<i class="fa-solid fa-guitar"></i><span>Palco${isCached ? " ✓" : ""}</span>`;
          actionRow.prepend(btn);
        }
      });

      // Adiciona botão "🎸 Palco" nas linhas da tabela desktop
      const tableRows = document.querySelectorAll("#songs-tbody > tr");
      tableRows.forEach((tr, idx) => {
        const s = pageItems[idx];
        if (!s) return;
        const lastTd = tr.querySelector("td:last-child");
        if (lastTd && !lastTd.querySelector(".btn-bank-stage")) {
          const isCached = offlineSavedChordKeys.has("chordText_v2_" + normalizeSongKey(s.musica)) || offlineSavedChordKeys.has(normalizeSongKey(s.musica));
          const btn = document.createElement("button");
          btn.type = "button";
          btn.onclick = () => openSongFromBankInStageMode(s.id);
          btn.className = "btn-bank-stage inline-flex items-center gap-1 px-2.5 h-8 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold shadow mr-1";
          btn.title = "Abrir cifra interativa direto em Modo Palco (Transpor Tom / Sem baixar arquivo)";
          btn.innerHTML = `<i class="fa-solid fa-guitar"></i><span>Palco${isCached ? " ✓" : ""}</span>`;
          lastTd.prepend(btn);
        }
      });
    };

    // Garante que o botão flutuante "🎛️ Palco" apareça tanto em Músicas quanto em Repertórios
    const _prevSwitchTabStageFab = switchTab;
    switchTab = function(tab) {
      _prevSwitchTabStageFab(tab);
      const showFab = (tab === "musicas" || tab === "repertorios" || tab === "palco");
      document.getElementById("stage-pro-toolbar")?.classList.toggle("hidden", !showFab);
    };

    // ----------------------------------------------------------------------------
    // 10.3 COPIAR / COLAR / DUPLICAR E EDITAR SLIDES NA ABA MIDI & HOLYRICS
    // ----------------------------------------------------------------------------
    function syncMidiSlidesBackToRawTextarea() {
      const ta = document.getElementById("midi-raw-lyrics");
      if (!ta || midiSlides.length === 0) return;
      ta.value = midiSlides.map(s => s.text).join("\n\n");
    }

    function copyMidiSlideToClipboard(idx) {
      if (!midiSlides[idx]) return;
      copiedMidiSlideClipboard = {
        text: midiSlides[idx].text,
        cueType: midiSlides[idx].cueType || ""
      };
      renderMidiSlidesList();
    }

    function pasteCopiedMidiSlideAfter(idx) {
      if (!copiedMidiSlideClipboard) {
        alert("Primeiro clique em '📋 Copiar' no slide que você quer repetir (ex: o Refrão), e depois clique em '⤵️ Colar' onde ele deve entrar!");
        return;
      }
      const refTime = Number(midiSlides[idx]?.timeSec) || 0;
      const newSlide = {
        text: copiedMidiSlideClipboard.text,
        timeSec: refTime > 0 ? Math.round((refTime + 2.0) * 10) / 10 : 0,
        midiNote: 60,
        cueType: copiedMidiSlideClipboard.cueType || ""
      };
      midiSlides.splice(idx + 1, 0, newSlide);
      midiTapIndex = idx + 1;
      recalculateMidiSlideNotes();
      syncMidiSlidesBackToRawTextarea();
    }

    function duplicateMidiSlideAtEndOrAfter(idx) {
      if (!midiSlides[idx]) return;
      copyMidiSlideToClipboard(idx);
      pasteCopiedMidiSlideAfter(idx);
    }

    function editSingleMidiSlideText(idx) {
      if (!midiSlides[idx]) return;
      const novoTexto = prompt(`Editar texto do Slide ${idx + 1}:`, midiSlides[idx].text);
      if (novoTexto !== null && novoTexto.trim() !== "") {
        midiSlides[idx].text = novoTexto.trim();
        renderMidiSlidesList();
        syncMidiSlidesBackToRawTextarea();
      }
    }

    const _prevRenderMidiSlidesListWithCopy = renderMidiSlidesList;
    renderMidiSlidesList = function() {
      _prevRenderMidiSlidesListWithCopy();
      if (midiSlides.length === 0) return;

      midiSlides.forEach((sl, idx) => {
        const row = document.getElementById(`midi-slide-row-${idx}`);
        if (!row) return;
        const rightBox = row.querySelector("div.flex.items-center.gap-1\\.5.shrink-0");
        if (rightBox && !rightBox.querySelector(".btn-copy-slide")) {
          const toolsWrap = document.createElement("div");
          toolsWrap.className = "flex items-center gap-1";
          const hasClip = !!copiedMidiSlideClipboard;

          toolsWrap.innerHTML = `
            <button type="button" onclick="editSingleMidiSlideText(${idx})" class="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[10px] font-bold" title="Editar letra deste slide">✏️</button>
            <button type="button" onclick="copyMidiSlideToClipboard(${idx})" class="btn-copy-slide px-2 py-1 rounded-lg bg-indigo-600/25 hover:bg-indigo-600 text-indigo-200 hover:text-white border border-indigo-500/40 text-[10px] font-extrabold" title="Copiar este slide (ex: Refrão) para colar mais abaixo">📋 Copiar</button>
            ${hasClip ? `<button type="button" onclick="pasteCopiedMidiSlideAfter(${idx})" class="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-extrabold shadow" title="Colar o slide copiado logo abaixo deste">⤵️ Colar Aqui</button>` : `<button type="button" onclick="duplicateMidiSlideAtEndOrAfter(${idx})" class="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-700 border border-slate-700 text-cyan-300 text-[10px] font-bold" title="Duplicar este slide logo abaixo">➕</button>`}
          `;
          rightBox.prepend(toolsWrap);
        }
      });
    };

    // Inicializa os botões na aba Músicas imediatamente
    renderSongs();
    document.getElementById("stage-pro-toolbar")?.classList.remove("hidden");
// ============================================================================
    // 11. MÓDULO DOXA CONTINUOUS PADS (ABA PRÓPRIA + BOTÃO FLUTUANTE + REAPER .RPP)
    // ============================================================================
    const PAD_CHROMATIC_KEYS = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
    const PAD_KEY_FREQS = {
      "C": 130.81, "C#": 138.59, "D": 146.83, "Eb": 155.56, "E": 164.81, "F": 174.61,
      "F#": 185.00, "G": 196.00, "Ab": 207.65, "A": 220.00, "Bb": 233.08, "B": 246.94
    };

    const PAD_BUILTIN_PACKS = [
      { id: "synth_warm",    nome: "🌌 Warm Worship Pad (Nativo)",   isBuiltin: true, cutoff: 950,  shimmer: 0.25 },
      { id: "synth_shimmer", nome: "✨ Shimmer Celestial (Nativo)",  isBuiltin: true, cutoff: 2100, shimmer: 0.65 },
      { id: "synth_deep",    nome: "🌊 Deep Analog Sub-Pad (Nativo)", isBuiltin: true, cutoff: 520,  shimmer: 0.10 }
    ];

    let padDrivePacks = [];
    let padActivePackId = "synth_warm";
    let padActiveKey = null;          // "C", "D", etc.
    let padIsPlaying = false;
    let padCrossfadeSec = 3.5;
    let padMasterVol = 0.80;
    let padFilterCutoff = 1100;
    let padFollowStageKey = true;     // Muda o tom do Pad automaticamente quando transpõe a cifra!
    let padActiveNodes = null;        // Guarda a voz atual para fazer crossfade suave na troca de tom
    let padMasterFilterNode = null;
    let padMasterGainNode = null;
    let padDecodedDriveCache = {};    // audioRef -> AudioBuffer

    let padMinorMode = "TONICA"; // "TONICA" (Dm -> usa Pad D) ou "RELATIVA" (Dm -> usa Pad F)

    function resolvePadRootKeyFromSongTom(tomStr) {
      if (!tomStr || tomStr === "-") return "C";
      const clean = String(tomStr).trim().split("/")[0].trim();
      const m = clean.match(/^([A-G][#b]?)(m(?!aj))?/i);
      if (!m) return "C";
      let root = m[1].charAt(0).toUpperCase() + (m[1].slice(1) || "");
      const isMinor = !!m[2];

      const normMap = { "Db": "C#", "D#": "Eb", "Gb": "F#", "G#": "Ab", "A#": "Bb", "B#": "C", "E#": "F", "Cb": "B", "Fb": "E" };
      root = normMap[root] || root;
      let idx = PAD_CHROMATIC_KEYS.indexOf(root);
      if (idx === -1) return "C";

      // Só sobe 3 semitons para a Relativa Maior se você escolher o modo "RELATIVA"
      if (isMinor && padMinorMode === "RELATIVA") {
        idx = (idx + 3) % 12;
      }
      return PAD_CHROMATIC_KEYS[idx];
    }


    function ensurePadAudioGraph() {
      const ctx = ensureAudioContext();
      if (!ctx) return null;
      if (!padMasterFilterNode) {
        padMasterFilterNode = ctx.createBiquadFilter();
        padMasterFilterNode.type = "lowpass";
        padMasterFilterNode.frequency.value = padFilterCutoff;
        padMasterFilterNode.Q.value = 0.7;

        padMasterGainNode = ctx.createGain();
        padMasterGainNode.gain.value = padMasterVol;

        padMasterFilterNode.connect(padMasterGainNode);
        padMasterGainNode.connect(ctx.destination);
      }
      return ctx;
    }

    // Desliga suavemente o acorde/áudio anterior (Crossfade Out sem clique!)
    function fadeOutPadVoice(voiceObj, fadeSec) {
      if (!voiceObj) return;
      const ctx = ensurePadAudioGraph();
      if (!ctx) return;
      const now = ctx.currentTime;
      const dur = Math.max(0.2, Number(fadeSec) || 2.5);
      try {
        voiceObj.gainNode.gain.cancelScheduledValues(now);
        voiceObj.gainNode.gain.setValueAtTime(voiceObj.gainNode.gain.value, now);
        voiceObj.gainNode.gain.linearRampToValueAtTime(0.0001, now + dur);
        setTimeout(() => {
          (voiceObj.sources || []).forEach(s => { try { s.stop(); s.disconnect(); } catch (e) {} });
          try { voiceObj.gainNode.disconnect(); } catch (e) {}
        }, dur * 1000 + 150);
      } catch (e) {}
    }

    // Inicia uma nova camada de Continuous Pad (do Google Drive ou do Sintetizador Warm/Shimmer) com Fade-In suave
    async function triggerPadKey(targetKey) {
      const normalizedKey = resolvePadRootKeyFromSongTom(targetKey);
      if (padIsPlaying && padActiveKey === normalizedKey) {
        // Se clicou no mesmo tom que já está tocando, desliga com Fade-Out suave
        stopContinuousPad();
        return;
      }

      const ctx = ensurePadAudioGraph();
      if (!ctx) return;

      const prevVoice = padActiveNodes;
      padActiveKey = normalizedKey;
      padIsPlaying = true;
      updatePadUiState();

      const pack = getAllPadPacks().find(p => p.id === padActivePackId) || PAD_BUILTIN_PACKS[0];
      const voiceGain = ctx.createGain();
      const now = ctx.currentTime;
      const fadeSec = Math.max(0.4, Number(padCrossfadeSec) || 3.5);
      voiceGain.gain.setValueAtTime(0.0001, now);
      voiceGain.gain.linearRampToValueAtTime(1.0, now + fadeSec);
      voiceGain.connect(padMasterFilterNode);

      const sources = [];

      // Caso 1: Pack da pasta 'Pads' do Google Drive
      if (!pack.isBuiltin && pack.tons && pack.tons[normalizedKey]) {
        const toneInfo = pack.tons[normalizedKey];
        const statusEl = document.getElementById("pad-status-banner");
        if (statusEl) statusEl.textContent = `Carregando Pad ${normalizedKey} (${pack.rawName})...`;

        let audioBuf = padDecodedDriveCache[toneInfo.audioRef];
        if (!audioBuf) {
          try {
            const raw = await fetchTrackCachedOrNetwork(toneInfo.audioRef, true);
            if (raw && raw.base64) {
              const bytes = base64ToUint8Array(raw.base64);
              audioBuf = await decodeBufferCrossBrowser(ctx, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
              padDecodedDriveCache[toneInfo.audioRef] = audioBuf;
            }
          } catch (e) {}
        }

        if (audioBuf) {
          const src = ctx.createBufferSource();
          src.buffer = audioBuf;
          src.loop = true;
          // Faz loop na região central do arquivo para evitar buracos do fim do MP3
          if (audioBuf.duration > 16) {
            src.loopStart = 3.0;
            src.loopEnd = audioBuf.duration - 3.0;
          }
          src.connect(voiceGain);
          src.start(0);
          sources.push(src);
        }
      }

      // Caso 2: Sintetizador Warm/Shimmer Analógico Nativo (ou fallback se faltar a nota na pasta)
      if (sources.length === 0) {
        const baseFreq = PAD_KEY_FREQS[normalizedKey] || 130.81;
        const shimmerAmt = pack.shimmer !== undefined ? pack.shimmer : 0.3;
        // Acorde Worship aberto (Fundamental Grave, Fundamental, Quinta Justa, Oitava e Décima/Terça no Shimmer)
        const ratios = [0.5, 1.0, 1.4983, 2.0, 2.5198];
        const detunes = [-8, 7, -5, 9, -11];

        ratios.forEach((r, idx) => {
          const osc1 = ctx.createOscillator();
          const osc2 = ctx.createOscillator();
          const subGain = ctx.createGain();

          osc1.type = idx === 0 ? "sine" : "sawtooth";
          osc2.type = idx >= 3 ? "triangle" : "sawtooth";
          osc1.frequency.value = baseFreq * r;
          osc2.frequency.value = baseFreq * r;
          osc1.detune.value = detunes[idx];
          osc2.detune.value = -detunes[idx];

          const layerVol = idx === 0 ? 0.28 : (idx >= 3 ? 0.14 * (0.4 + shimmerAmt) : 0.20);
          subGain.gain.value = layerVol;

          osc1.connect(subGain);
          osc2.connect(subGain);
          subGain.connect(voiceGain);
          osc1.start(now);
          osc2.start(now);
          sources.push(osc1, osc2);
        });
      }

      padActiveNodes = { key: normalizedKey, gainNode: voiceGain, sources };
      if (prevVoice) fadeOutPadVoice(prevVoice, fadeSec);
      updatePadUiState();
    }

    function stopContinuousPad() {
      if (padActiveNodes) {
        fadeOutPadVoice(padActiveNodes, padCrossfadeSec);
        padActiveNodes = null;
      }
      padIsPlaying = false;
      padActiveKey = null;
      updatePadUiState();
    }

    function setPadMasterVolume(val) {
      padMasterVol = Math.max(0, Math.min(1, Number(val) / 100));
      if (padMasterGainNode && vsAudioCtx) {
        padMasterGainNode.gain.setTargetAtTime(padMasterVol, vsAudioCtx.currentTime, 0.05);
      }
      const v1 = document.getElementById("pad-vol-slider");
      const v2 = document.getElementById("fab-pad-vol");
      if (v1) v1.value = Math.round(padMasterVol * 100);
      if (v2) v2.value = Math.round(padMasterVol * 100);
    }

    function setPadFilterCutoff(hzVal) {
      padFilterCutoff = Math.max(200, Math.min(6000, Number(hzVal) || 1100));
      if (padMasterFilterNode && vsAudioCtx) {
        padMasterFilterNode.frequency.setTargetAtTime(padFilterCutoff, vsAudioCtx.currentTime, 0.05);
      }
    }

    function setPadCrossfadeTime(secVal) {
      padCrossfadeSec = Math.max(0.5, Math.min(10, Number(secVal) || 3.5));
      const lbl = document.getElementById("pad-crossfade-lbl");
      if (lbl) lbl.textContent = `${padCrossfadeSec.toFixed(1)}s`;
    }

    function selectPadPack(packId) {
      padActivePackId = packId;
      const p = getAllPadPacks().find(x => x.id === packId);
      if (p && p.isBuiltin && p.cutoff) {
        setPadFilterCutoff(p.cutoff);
        const fSlider = document.getElementById("pad-cutoff-slider");
        if (fSlider) fSlider.value = p.cutoff;
      }
      const selMain = document.getElementById("pad-pack-select");
      const selFab = document.getElementById("fab-pad-pack-select");
      if (selMain) selMain.value = packId;
      if (selFab) selFab.value = packId;

      if (padIsPlaying && padActiveKey) {
        const k = padActiveKey;
        padActiveKey = null; // Força crossfade suave para o novo timbre de Pack!
        triggerPadKey(k);
      } else {
        updatePadUiState();
      }
    }


    async function saveCurrentPadPackOffline() {
      const pack = getAllPadPacks().find(p => p.id === padActivePackId);
      if (!pack || pack.isBuiltin) {
        alert("Este pack já é 100% nativo e funciona offline automaticamente! Selecione um Pack do Google Drive se quiser baixar os 12 tons dele para a memória offline.");
        return;
      }
      const entries = Object.entries(pack.tons || {});
      if (entries.length === 0) {
        alert("Nenhum arquivo de áudio (.mp3/.wav/.m4a) foi encontrado dentro desta pasta no Drive.");
        return;
      }
      const btn = document.getElementById("btn-save-pad-offline");
      const orig = btn ? btn.innerHTML : "";
      let done = 0;
      try {
        for (const [nota, info] of entries) {
          done++;
          if (btn) btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i><span>Baixando Tom ${nota} (${done}/${entries.length})...</span>`;
          await fetchTrackCachedOrNetwork(info.audioRef, true);
        }
        await refreshOfflineKeysCache();
        alert(`✅ Todos os ${entries.length} tons do pack "${pack.rawName}" foram salvos na memória offline do aparelho!`);
      } finally {
        if (btn) btn.innerHTML = orig;
      }
    }

    function populatePadPackDropdowns() {
      const all = getAllPadPacks();
      const opts = all.map(p => {
        const count = p.isBuiltin ? "12 tons" : `${Object.keys(p.tons || {}).length}/12 tons`;
        return `<option value="${p.id}">${p.nome} (${count})</option>`;
      }).join("");

      ["pad-pack-select", "fab-pad-pack-select", "reaper-pad-pack-select"].forEach(id => {
        const el = document.getElementById(id);
        if (el) {
          el.innerHTML = opts;
          el.value = padActivePackId;
        }
      });
    }

    function updatePadUiState() {
      const pack = getAllPadPacks().find(p => p.id === padActivePackId) || PAD_BUILTIN_PACKS[0];
      const banner = document.getElementById("pad-status-banner");
      if (banner) {
        banner.innerHTML = padIsPlaying
          ? `<span class="text-emerald-400 font-black">🔊 TOCANDO PAD EM TOM: ${padActiveKey}</span> <span class="text-zinc-400 ml-2">(${pack.nome})</span>`
          : `<span class="text-zinc-400">Pad em espera • Toque em qualquer nota abaixo para iniciar com Fade-In de ${padCrossfadeSec.toFixed(1)}s</span>`;
      }

      const fabBadge = document.getElementById("fab-pad-active-badge");
      if (fabBadge) {
        fabBadge.textContent = padIsPlaying ? `PAD: ${padActiveKey}` : "OFF";
        fabBadge.className = padIsPlaying
          ? "px-2 py-0.5 rounded-full bg-emerald-500 text-black font-black text-[10px] animate-pulse"
          : "px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-400 font-bold text-[10px]";
      }

      PAD_CHROMATIC_KEYS.forEach(k => {
        const isAct = padIsPlaying && padActiveKey === k;
        const hasDriveTone = pack.isBuiltin || (pack.tons && pack.tons[k]);
        const mainBtn = document.getElementById(`pad-key-btn-${k}`);
        if (mainBtn) {
          mainBtn.className = isAct
            ? "h-20 sm:h-24 rounded-2xl bg-emerald-500 text-black border-2 border-white font-black text-2xl sm:text-3xl shadow-2xl scale-[1.02] transition flex flex-col items-center justify-center"
            : `h-20 sm:h-24 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-white border-2 ${hasDriveTone ? 'border-zinc-800 hover:border-emerald-500/50' : 'border-rose-900/40 opacity-60'} font-black text-2xl sm:text-3xl shadow-lg transition flex flex-col items-center justify-center active:scale-95`;
        }
        const fabBtn = document.getElementById(`fab-pad-key-${k}`);
        if (fabBtn) {
          fabBtn.className = isAct
            ? "h-8 rounded-lg bg-emerald-500 text-black font-black text-xs shadow border border-white"
            : "h-8 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-200 font-bold text-xs border border-zinc-700";
        }
      });
    }

    // ----------------------------------------------------------------------------
    // 11.1 CRIA A ABA PRÓPRIA 'view-pads' + WIDGET DENTRO DO BOTÃO FLUTUANTE PALCO
    // ----------------------------------------------------------------------------
    function ensurePadsDomAndFloatingWidget() {
      const mainEl = document.querySelector("main");
      if (mainEl && !document.getElementById("view-pads")) {
        const sec = document.createElement("section");
        sec.id = "view-pads";
        sec.className = "hidden space-y-4 pb-20";

        const keysGridHtml = PAD_CHROMATIC_KEYS.map(k => `
          <button type="button" id="pad-key-btn-${k}" onclick="triggerPadKey('${k}')" class="h-20 sm:h-24 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-white border-2 border-zinc-800 font-black text-2xl sm:text-3xl shadow-lg transition flex flex-col items-center justify-center">
            <span>${k}</span>
            <span class="text-[10px] font-bold opacity-60 mt-1">${k} / ${transposeSingleNote(k, 9)}m</span>
          </button>`).join("");

        sec.innerHTML = `
          <div class="bg-zinc-950 border border-emerald-500/40 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-2xl">
            <div class="flex items-center gap-3">
              <div class="w-11 h-11 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 text-xl">
                <i class="fa-solid fa-wave-square"></i>
              </div>
              <div>
                <h2 class="text-base sm:text-lg font-black text-white tracking-tight">DOXA Continuous Pads — Ambiência & Transição</h2>
                <p id="pad-status-banner" class="text-xs text-zinc-400">Crossfade suave entre tons • Sincronizado com a pasta <code>Pads</code> do Google Drive e Cifras</p>
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <button type="button" onclick="syncPadPacksFromDrive(true)" class="px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-emerald-300 text-xs font-bold flex items-center gap-1.5">
                <i class="fa-brands fa-google-drive" id="pad-sync-icon"></i><span>Sincronizar Pasta Pads (Drive)</span>
              </button>
              <button type="button" id="btn-save-pad-offline" onclick="saveCurrentPadPackOffline()" class="px-3 py-2 rounded-xl bg-teal-600/25 hover:bg-teal-600/40 border border-teal-500/40 text-teal-200 text-xs font-extrabold flex items-center gap-1.5">
                <i class="fa-solid fa-cloud-arrow-down"></i><span>Salvar Pack Offline</span>
              </button>
              <button type="button" onclick="stopContinuousPad()" class="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black uppercase shadow">
                <i class="fa-solid fa-stop mr-1"></i>Fade-Out (Stop)
              </button>
            </div>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <!-- PAINEL ESQUERDO: ESCOLHA DO PACK, CROSSFADE, FILTRO E AUTO-FOLLOW -->
            <div class="lg:col-span-4 bg-zinc-950 border border-zinc-800 rounded-2xl p-4 space-y-4 shadow-xl">
              <div>
                <label class="block text-xs font-extrabold uppercase text-emerald-400 mb-1.5">1. Pack / Timbre do Continuous Pad</label>
                <select id="pad-pack-select" onchange="selectPadPack(this.value)" class="w-full px-3 py-2.5 bg-zinc-900 border border-zinc-700 rounded-xl text-xs text-white font-bold"></select>
              </div>

              <div class="space-y-2 pt-2 border-t border-zinc-800">
                <div class="flex justify-between text-xs">
                  <span class="text-zinc-300 font-bold">Tempo de Crossfade (Troca Suave):</span>
                  <strong id="pad-crossfade-lbl" class="text-emerald-400">3.5s</strong>
                </div>
                <input type="range" min="0.5" max="8" step="0.5" value="3.5" oninput="setPadCrossfadeTime(this.value)" class="w-full accent-emerald-500" />
              </div>

              <div class="space-y-2 pt-2 border-t border-zinc-800">
                <div class="flex justify-between text-xs">
                  <span class="text-zinc-300 font-bold">Brilho / Filtro Low-Pass (Abafador):</span>
                  <span class="text-[11px] text-amber-300">Oração ⇄ Louvor</span>
                </div>
                <input type="range" id="pad-cutoff-slider" min="250" max="4500" step="50" value="1100" oninput="setPadFilterCutoff(this.value)" class="w-full accent-amber-500" />
              </div>

              <div class="space-y-2 pt-2 border-t border-zinc-800">
                <div class="flex justify-between text-xs">
                  <span class="text-zinc-300 font-bold">Volume Master do Pad:</span>
                </div>
                <input type="range" id="pad-vol-slider" min="0" max="100" value="80" oninput="setPadMasterVolume(this.value)" class="w-full accent-emerald-500" />
              </div>

              <label class="flex items-center gap-2.5 pt-2 border-t border-zinc-800 cursor-pointer text-xs text-zinc-200 font-bold">
                <input type="checkbox" id="pad-follow-stage-chk" checked onchange="padFollowStageKey=this.checked" class="w-4 h-4 rounded accent-emerald-500" />
                <span>Seguir automaticamente o Tom da Cifra (- / +) no Modo Palco</span>
              </label>
            </div>

            <!-- PAINEL DIREITO: GRADE DOS 12 TONS CROMÁTICOS -->
            <div class="lg:col-span-8 bg-zinc-950 border border-zinc-800 rounded-2xl p-4 sm:p-6 space-y-4 shadow-xl flex flex-col justify-between">
              <div class="flex items-center justify-between">
                <span class="text-xs font-extrabold uppercase tracking-wider text-emerald-400">2. Escolha o Tom (Relativos Menores Inclusos)</span>
                <span class="text-[11px] text-zinc-400">Toque em outra nota para Crossfade automático</span>
              </div>
              <div class="grid grid-cols-3 sm:grid-cols-4 gap-3">
                ${keysGridHtml}
              </div>
            </div>
          </div>`;
        mainEl.appendChild(sec);
      }

      // 2. Injeta botões de navegação para a aba 'pads'
      const topGdrum = document.getElementById("tab-gdrum") || document.getElementById("tab-midi");
      if (topGdrum && !document.getElementById("tab-pads")) {
        const b = document.createElement("button");
        b.id = "tab-pads";
        b.type = "button";
        b.onclick = () => switchTab("pads");
        b.className = "px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 text-slate-300 hover:text-white";
        b.innerHTML = `<i class="fa-solid fa-wave-square text-emerald-400"></i><span>Pads</span>`;
        topGdrum.insertAdjacentElement("afterend", b);
      }

      const drawerGdrum = document.getElementById("drawer-tab-gdrum") || document.getElementById("drawer-tab-midi");
      if (drawerGdrum && !document.getElementById("drawer-tab-pads")) {
        const db = document.createElement("button");
        db.id = "drawer-tab-pads";
        db.type = "button";
        db.onclick = () => { if (typeof closeSideDrawer === "function") closeSideDrawer(); switchTab("pads"); };
        db.className = "w-full px-3.5 py-2.5 rounded-xl text-left text-sm font-semibold flex items-center justify-between text-slate-300 hover:bg-slate-800";
        db.innerHTML = `<span class="flex items-center gap-3"><i class="fa-solid fa-wave-square w-5 text-center text-emerald-400"></i><span>Continuous Pads</span></span><span class="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-bold">12 Tons</span>`;
        drawerGdrum.insertAdjacentElement("afterend", db);
      }

      // 3. Injeta o Mini-Dock de Continuous Pads dentro do Botão Flutuante de Palco ("🎛️ Palco")!
      const fabPanel = document.getElementById("stage-fab-panel");
      if (fabPanel && !document.getElementById("fab-continuous-pad-box")) {
        const padWidget = document.createElement("div");
        padWidget.id = "fab-continuous-pad-box";
        padWidget.className = "pt-2.5 border-t border-zinc-800 space-y-2";
        const miniKeys = PAD_CHROMATIC_KEYS.map(k => `<button type="button" id="fab-pad-key-${k}" onclick="triggerPadKey('${k}')" class="h-8 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-200 font-bold text-xs border border-zinc-700">${k}</button>`).join("");
        padWidget.innerHTML = `
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-extrabold uppercase text-emerald-400 flex items-center gap-1.5">
              <i class="fa-solid fa-wave-square"></i><span>Continuous Pad</span>
            </span>
            <div class="flex items-center gap-1">
              <span id="fab-pad-active-badge" class="px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-400 font-bold text-[10px]">OFF</span>
              <button type="button" onclick="stopContinuousPad()" class="px-2 py-0.5 rounded bg-rose-600/30 text-rose-300 text-[10px] font-bold">Stop</button>
            </div>
          </div>
          <select id="fab-pad-pack-select" onchange="selectPadPack(this.value)" class="w-full px-2 py-1 bg-black border border-zinc-700 rounded-lg text-[11px] text-white font-semibold"></select>
          <div class="grid grid-cols-6 gap-1">${miniKeys}</div>
          <div class="flex items-center gap-2">
            <i class="fa-solid fa-volume-low text-[10px] text-zinc-400"></i>
            <input type="range" id="fab-pad-vol" min="0" max="100" value="80" oninput="setPadMasterVolume(this.value)" class="w-full h-1.5 accent-emerald-500" />
          </div>`;
        fabPanel.appendChild(padWidget);
      }

      // 4. Injeta a opção de incluir Continuous Pad por música dentro do Modal do Reaper (.RPP)!
      const reaperChecksRow = document.querySelector("#reaper-modal div.flex.flex-wrap.gap-4.pt-1");
      if (reaperChecksRow && !document.getElementById("reaper-include-pad-box")) {
        const rPadBox = document.createElement("div");
        rPadBox.id = "reaper-include-pad-box";
        rPadBox.className = "w-full bg-emerald-950/25 border border-emerald-500/40 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 mt-1";
        rPadBox.innerHTML = `
          <label class="flex items-center gap-2 cursor-pointer text-emerald-200 font-extrabold text-xs">
            <input type="checkbox" id="reaper-include-continuous-pad" checked class="rounded accent-emerald-500 w-4 h-4" />
            <span>🎹 Incluir faixa <code>Continuous Pad</code> no Tom de cada música (Com Loop e Fade automático)</span>
          </label>
          <select id="reaper-pad-pack-select" onchange="selectPadPack(this.value)" class="px-2.5 py-1 bg-slate-900 border border-emerald-500/40 rounded-lg text-xs text-white font-bold"></select>`;
        reaperChecksRow.insertAdjacentElement("afterend", rPadBox);
      }

      populatePadPackDropdowns();
      updatePadUiState();
    }

    // Estende switchTab para abrir a aba 'view-pads'
    const _prevSwitchTabBeforePads = switchTab;
    switchTab = function(tab) {
      ensurePadsDomAndFloatingWidget();
      if (tab === "pads") {
        ["musicas", "repertorios", "midi", "vs", "pedidos", "relatorios", "gdrum", "pads"].forEach(t => {
          document.getElementById(`view-${t}`)?.classList.toggle("hidden", t !== "pads");
        });
        const pill = document.getElementById("active-tab-pill");
        if (pill) pill.textContent = "Continuous Pads";
        document.getElementById("stage-pro-toolbar")?.classList.remove("hidden");
        window.scrollTo({ top: 0 });
        return;
      }
      document.getElementById("view-pads")?.classList.add("hidden");
      _prevSwitchTabBeforePads(tab);
    };

    // Faz o Continuous Pad acompanhar automaticamente quando você muda o Tom da Cifra (- / +) no Modo Palco ou Banco!
    const _prevShiftStageSongKeyForPad = shiftStageSongKey;
    shiftStageSongKey = async function(idx, baseKey, delta) {
      await _prevShiftStageSongKeyForPad(idx, baseKey, delta);
      if (padIsPlaying && padFollowStageKey) {
        const badge = document.getElementById(`stage-tom-val-${idx}`);
        if (badge && badge.textContent) triggerPadKey(badge.textContent);
      }
    };

    const _prevShiftBankStageKeyForPad = shiftBankStageKey;
    shiftBankStageKey = function(delta) {
      _prevShiftBankStageKeyForPad(delta);
      if (padIsPlaying && padFollowStageKey && bankStageActiveSong) {
        const newTom = transposeChordToken(bankStageActiveSong.tom || "C", bankStageToneOffset);
        triggerPadKey(newTom);
      }
    };

    // ----------------------------------------------------------------------------
    // 11.2 GERADOR DE ARQUIVO WAV DE CONTINUOUS PAD + INJEÇÃO AUTOMÁTICA NO REAPER (.RPP)
    // ----------------------------------------------------------------------------

    // Adiciona o slot "CONTINUOUS_PAD" na lista fixa de tracks do Reaper para sair no canal da Banda (R no Split L/R)
    if (!REAPER_FIXED_SLOTS.some(s => s.id === "CONTINUOUS_PAD")) {
      const keysIdx = REAPER_FIXED_SLOTS.findIndex(s => s.id === "KEYS");
      const padSlot = { id: "CONTINUOUS_PAD", name: "Continuous Pad", r: 16, g: 185, b: 129, isClickGuide: false, optional: true };
      if (keysIdx > -1) REAPER_FIXED_SLOTS.splice(keysIdx + 1, 0, padSlot);
      else REAPER_FIXED_SLOTS.push(padSlot);
    }


    // Inicializa os packs salvos e injeta a aba + controles flutuantes
    dbGet("catalog", "padDrivePacks").then(saved => {
      if (saved && Array.isArray(saved)) padDrivePacks = saved;
      ensurePadsDomAndFloatingWidget();
      if (navigator.onLine && scriptUrl && padDrivePacks.length === 0) {
        syncPadPacksFromDrive(false);
      }
    });
// ============================================================================
    // 12. EXPORTADOR DE ARQUIVO .TXT DOS SLIDES PARA O HOLYRICS (ABA MIDI + REAPER)
    // ============================================================================

    // Monta o conteúdo final em texto puro (separado por linha em branco dupla) a partir dos slides editados
    // Faz o download imediato do arquivo .TXT pronto para importar/copiar no Holyrics
    function downloadHolyricsSlidesTxtFile() {
      const txtContent = buildHolyricsSlidesTxtTxtWithHeader(false);
      if (!txtContent.trim()) {
        alert("Gere ou digite os slides primeiro para baixar o arquivo .TXT do Holyrics.");
        return;
      }

      // Sincroniza também a caixa de texto da esquerda com a versão final dos slides da direita
      if (typeof syncMidiSlidesBackToRawTextarea === "function") {
        syncMidiSlidesBackToRawTextarea();
      }

      const rawTitle = midiStudioSong ? midiStudioSong.musica : "Letra_Slides";
      const safeTitle = String(rawTitle).replace(/[\\/:*?"<>|]/g, "").trim() || "Letra_Slides";

      const blob = new Blob([txtContent], { type: "text/plain;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${safeTitle}_Holyrics.txt`;
      a.click();
    }

    function buildHolyricsSlidesTxtTxtWithHeader(includeTimesReport = false) {
      if (!includeTimesReport) {
        return buildHolyricsSlidesTxtContent(true);
      }
      // Versão opcional com mapa de tempos e notas MIDI no rodapé
      const body = buildHolyricsSlidesTxtContent(true);
      if (!midiSlides || midiSlides.length === 0) return body;
      const mapLines = midiSlides.map((sl, i) => `Slide ${String(i + 1).padStart(2, "0")} [${formatTimeWithTenths(sl.timeSec)} | Nota MIDI ${sl.midiNote}]: ${String(sl.text || "").replace(/\n/g, " / ")}`).join("\r\n");
      return `${body}\r\n\r\n========================================\r\nMAPA DE SINCRONIZAÇÃO MIDI DOXA:\r\n========================================\r\n${mapLines}`;
    }

    // Injeta os botões "📄 Baixar .TXT (Holyrics)" no topo da aba MIDI e no cabeçalho do Gabarito
    function injectHolyricsTxtExportButtons() {
      // 1. Botão principal no topo da aba MIDI & Holyrics (ao lado de Baixar .MID)
      const midiTopActions = document.querySelector("#view-midi > div:first-child > div:last-child");
      if (midiTopActions && !document.getElementById("btn-download-holyrics-txt-top")) {
        const btnTxtTop = document.createElement("button");
        btnTxtTop.type = "button";
        btnTxtTop.id = "btn-download-holyrics-txt-top";
        btnTxtTop.onclick = () => downloadHolyricsSlidesTxtFile();
        btnTxtTop.className = "px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-extrabold flex items-center gap-1.5 shadow";
        btnTxtTop.title = "Baixa um arquivo .TXT com todos os slides formatados e editados para colar/importar no Holyrics";
        btnTxtTop.innerHTML = `<i class="fa-solid fa-file-lines"></i><span>Baixar .TXT (Holyrics)</span>`;
        midiTopActions.prepend(btnTxtTop);
      }

      // 2. Botão rápido na barra do card "2. Letra / Gabarito Holyrics" (ao lado de Copiar p/ Holyrics)
      const copyBtn = document.querySelector("button[onclick='copyHolyricsTemplateText()']");
      if (copyBtn && copyBtn.parentElement && !document.getElementById("btn-download-holyrics-txt-card")) {
        const btnTxtCard = document.createElement("button");
        btnTxtCard.type = "button";
        btnTxtCard.id = "btn-download-holyrics-txt-card";
        btnTxtCard.onclick = () => downloadHolyricsSlidesTxtFile();
        btnTxtCard.className = "px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-[11px] font-extrabold flex items-center gap-1 shadow";
        btnTxtCard.innerHTML = `<i class="fa-solid fa-download"></i><span>.TXT</span>`;
        copyBtn.insertAdjacentElement("afterend", btnTxtCard);
      }
    }

    // Atualiza o botão "Copiar p/ Holyrics" para sempre puxar os slides já editados/copiados da direita!
    const _prevCopyHolyricsTemplateText = copyHolyricsTemplateText;
    copyHolyricsTemplateText = function() {
      if (typeof syncMidiSlidesBackToRawTextarea === "function") {
        syncMidiSlidesBackToRawTextarea();
      }
      _prevCopyHolyricsTemplateText();
    };

    // Ao clicar em "Vincular ao Reaper (.RPP)", salva também o texto dos slides (.txt) na memória da música!
    const _prevSaveHolyricsMidiToAppMemory = saveHolyricsMidiToAppMemory;
    saveHolyricsMidiToAppMemory = async function() {
      if (typeof syncMidiSlidesBackToRawTextarea === "function") {
        syncMidiSlidesBackToRawTextarea();
      }
      await _prevSaveHolyricsMidiToAppMemory();

      if (midiSlides.length > 0 && midiStudioSong) {
        const key = normalizeSongKey(midiStudioSong.musica);
        const saved = (await dbGet("catalog", "midiAutomations")) || {};
        if (saved[key]) {
          saved[key].slidesTxt = buildHolyricsSlidesTxtContent(true);
          await dbPut("catalog", "midiAutomations", saved);
          customMidiMemory = saved;
        }
      }
    };

    // Quando baixar o pacote do Reaper (.RPP) para a pasta local do PC, já salva o arquivo _Holyrics.txt na pasta da música!

    injectHolyricsTxtExportButtons();
// ============================================================================
    // 13. CORREÇÃO DEFINITIVA:
    //     1) MIDI HOLYRICS PADRÃO C2 (NOTA 36 = PASSAR) E D2 (NOTA 38 = TELA PRETA / INSTRUMENTAL)
    //     2) CRIAÇÃO GARANTIDA DAS TRACKS 'Guia' E 'Continuous Pad' NO ARQUIVO .RPP DO REAPER
    // ============================================================================

    // 13.1 Configura o seletor de modo MIDI para usar C2 (Passar Slide) e D2 (Tela Preta / Instrumental) por padrão
    function setupC2D2MidiTriggerMode() {
      const sel = document.getElementById("midi-trigger-mode");
      if (!sel) return;
      if (!sel.querySelector("option[value='HOLYRICS_C2_D2_36']")) {
        sel.innerHTML = `
          <option value="HOLYRICS_C2_D2_36" selected>Padrão Holyrics: C2 (36 = Passar) | D2 (38 = Tela Preta/Instr.)</option>
          <option value="HOLYRICS_C2_D2_48">Oitava Acima: C2/C3 (48 = Passar) | D2/D3 (50 = Tela Preta/Instr.)</option>
          <option value="SLIDE_NOTE">Nota = Nº do Slide (Nota 1 = Slide 1...)</option>
          <option value="OFFSET_36">Sequencial a partir de C2 (Nota 36, 37...)</option>
          <option value="FIXED_60">Nota Fixa C4 (Nota 60 = Próximo Slide)</option>
        `;
        sel.value = "HOLYRICS_C2_D2_36";
      }
    }

    // Verifica se um slide é Instrumental / Tela Preta
    function isInstrumentalOrBlackoutSlide(slideObj) {
      if (!slideObj) return false;
      const txt = String(slideObj.text || "").trim();
      if (slideObj.cueType === "INSTRUMENTAL") return true;
      if (/^\[\s*(instrumental|solo|interl[uú]dio|tela\s*preta|blackout)\s*\]$/i.test(txt)) return true;
      if (txt === ".") return true;
      return false;
    }

    // Sobrescreve o cálculo de nota MIDI: C2 (36) para letra e D2 (38) para Instrumental/Tela Preta
    computeMidiNoteForSlide = function(slideIdx) {
      const mode = document.getElementById("midi-trigger-mode")?.value || "HOLYRICS_C2_D2_36";
      const sl = midiSlides && midiSlides[slideIdx] ? midiSlides[slideIdx] : null;
      const isInstr = isInstrumentalOrBlackoutSlide(sl);

      if (mode === "HOLYRICS_C2_D2_36") {
        return isInstr ? 38 : 36; // 36 = C2 (Passar slide), 38 = D2 (Tela preta no Instrumental)
      }
      if (mode === "HOLYRICS_C2_D2_48") {
        return isInstr ? 50 : 48; // 48 = C (Passar slide), 50 = D (Tela preta no Instrumental)
      }
      if (mode === "FIXED_60") return 60;
      if (mode === "OFFSET_36") return Math.min(127, 36 + slideIdx);
      return Math.min(127, slideIdx + 1);
    };

    // Garante que ao mudar o tipo de Cue para "🎸 Instrumental / Solo" ou adicionar slide instrumental a nota mude para D2 na hora!
    const _prevRecalculateMidiNotesC2D2 = recalculateMidiSlideNotes;
    recalculateMidiSlideNotes = function() {
      if (Array.isArray(midiSlides)) {
        midiSlides.forEach((sl, idx) => {
          sl.midiNote = computeMidiNoteForSlide(idx);
        });
      }
      renderMidiSlidesList();
    };

    const _prevRenderMidiSlidesC2D2 = renderMidiSlidesList;
    renderMidiSlidesList = function() {
      setupC2D2MidiTriggerMode();
      if (Array.isArray(midiSlides)) {
        midiSlides.forEach((sl, idx) => {
          sl.midiNote = computeMidiNoteForSlide(idx);
        });
      }
      _prevRenderMidiSlidesC2D2();

      // Mostra no crachá se é C2 (Passar) ou D2 (Tela Preta) e atualiza a nota se mudar o select de Cue
      if (!Array.isArray(midiSlides)) return;
      midiSlides.forEach((sl, idx) => {
        const row = document.getElementById(`midi-slide-row-${idx}`);
        if (!row) return;
        const noteBadge = Array.from(row.querySelectorAll("span")).find(el => el.textContent.startsWith("Nota "));
        if (noteBadge) {
          const isD2 = (sl.midiNote === 38 || sl.midiNote === 50);
          const noteName = (sl.midiNote === 36 || sl.midiNote === 48) ? `C2 (${sl.midiNote})` : (isD2 ? `D2 (${sl.midiNote} • Preta)` : `Nota ${sl.midiNote}`);
          noteBadge.textContent = noteName;
          noteBadge.className = isD2
            ? "text-[10px] px-2 py-1 rounded bg-amber-500/25 border border-amber-500/40 text-amber-300 font-mono font-bold"
            : "text-[10px] px-2 py-1 rounded bg-slate-900 text-cyan-300 font-mono font-bold";
        }
        const cueSel = row.querySelector(".midi-cue-select");
        if (cueSel) {
          cueSel.onchange = (ev) => {
            midiSlides[idx].cueType = ev.target.value;
            midiSlides[idx].midiNote = computeMidiNoteForSlide(idx);
            renderMidiSlidesList();
          };
        }
      });
    };

    // Ao exportar o .TXT para o Holyrics no modo C2/D2, remove os blocos "[ Instrumental ]" do TXT
    // (pois o D2 apenas deixa a tela preta sem precisar de um slide vazio na letra do Holyrics!)
    buildHolyricsSlidesTxtContent = function() {
      const mode = document.getElementById("midi-trigger-mode")?.value || "HOLYRICS_C2_D2_36";
      const isC2D2Mode = mode.startsWith("HOLYRICS_C2_D2");

      if (Array.isArray(midiSlides) && midiSlides.length > 0) {
        const blocks = [];
        midiSlides.forEach(sl => {
          const raw = String(sl.text || "").trim();
          if (!raw) return;
          if (isInstrumentalOrBlackoutSlide(sl) && isC2D2Mode) {
            return; // No modo C2/D2, o D2 aciona tela preta direto no Holyrics, não cria slide de texto
          }
          blocks.push(raw);
        });
        return blocks.join("\r\n\r\n");
      }
      const rawTa = (document.getElementById("midi-raw-lyrics")?.value || "").trim();
      return rawTa.replace(/\r?\n/g, "\r\n");
    };

    // ----------------------------------------------------------------------------
    // 13.2 CORREÇÃO DO EXPORTADOR REAPER (.RPP): CRIAR SEMPRE AS TRACKS 'Guia' E 'Continuous Pad'
    // ----------------------------------------------------------------------------
    generateReaperRppFile = async function(downloadFromCloudToDisk = false) {
      if (!reaperTargetPayload || !reaperTargetPayload.items.length) return;
      const basePath = document.getElementById("reaper-base-path").value.trim().replace(/[\\/]+$/, "");
      localStorage.setItem("doxa_reaper_base_path", basePath);
      const routing = document.getElementById("reaper-routing-mode").value;
      const fallbackSec = Math.max(120, Number(document.getElementById("reaper-slot-sec").value) || 270);
      const autoStop = document.getElementById("reaper-auto-stop").checked;
      const autoBpm = document.getElementById("reaper-auto-bpm").checked;
      const includePad = document.getElementById("reaper-include-continuous-pad") ? document.getElementById("reaper-include-continuous-pad").checked : true;
      const chosenPackId = document.getElementById("reaper-pad-pack-select")?.value || padActivePackId;
      const padPack = getAllPadPacks().find(p => p.id === chosenPackId) || PAD_BUILTIN_PACKS[0];

      const savedMidis = (await dbGet("catalog", "midiAutomations")) || {};
      const savedGuides = (await dbGet("catalog", "guideAutomations")) || {};
      customMidiMemory = savedMidis;
      customGuideMemory = savedGuides;

      const statusBox = document.getElementById("reaper-export-status");
      const btn = document.getElementById("btn-run-reaper-export");
      const btnPack = document.getElementById("btn-download-reaper-pack");
      const progWrap = document.getElementById("reaper-progress-wrap");
      const progBar = document.getElementById("reaper-progress-bar");
      const progTxt = document.getElementById("reaper-progress-text");
      const progPct = document.getElementById("reaper-progress-pct");

      statusBox.classList.remove("hidden");
      btn.disabled = true; if (btnPack) btnPack.disabled = true;
      statusBox.innerHTML = `<i class="fa-solid fa-spinner fa-spin mr-1 text-purple-400"></i>Montando tracks de VS, Guia, Continuous Pad e MIDI no projeto .RPP...`;

      try {
        // Garante que GUIA e CONTINUOUS_PAD existam e NÃO sejam ocultadas
        const slotsList = REAPER_FIXED_SLOTS.map(s => {
          if (s.id === "GUIA" || s.id === "CONTINUOUS_PAD") {
            return Object.assign({}, s, { optional: false, itemsRpp: [] });
          }
          return Object.assign({ itemsRpp: [] }, s);
        });

        const getOrCreateLane = (slotId, usedInThisSong) => {
          let count = (usedInThisSong[slotId] || 0) + 1;
          usedInThisSong[slotId] = count;
          if (count === 1) return slotsList.find(l => l.id === slotId) || slotsList.find(l => l.id === "OTHERS");
          const extraId = `${slotId}_${count}`;
          let extraLane = slotsList.find(l => l.id === extraId);
          if (!extraLane) {
            const baseSlot = slotsList.find(l => l.id === slotId) || slotsList[0];
            const baseIdx = slotsList.lastIndexOf(baseSlot);
            extraLane = Object.assign({}, baseSlot, { id: extraId, name: `${baseSlot.name} ${count}`, itemsRpp: [] });
            slotsList.splice(baseIdx + 1, 0, extraLane);
          }
          return extraLane;
        };

        let markersRpp = "", tempoPoints = "", firstBpm = 120, cursorSec = 0, logHtml = "";
        const regionColor = rgbToReaperNative(42, 157, 178);
        const items = reaperTargetPayload.items;
        const sep = (!basePath || basePath.includes("\\") || /^[a-zA-Z]:/.test(basePath)) ? "\\" : "/";

        for (let i = 0; i < items.length; i++) {
          const rawIt = items[i];
          const info = getResolvedSongDetails(rawIt);
          const songKey = normalizeSongKey(info.musica);
          const chosenRef = rawIt.selectedFolderRef || "";
          const bpmNum = parseFloat(String(info.tempo || rawIt.tempo || "").replace(",", ".").replace(/[^0-9.]/g, "")) || 120;
          let songLenSec = fallbackSec;
          let songFiles = [];
          let folderTitleForPaths = sanitizeFileSystemName(info.musica, `Musica_${i + 1}`, "");
          let songDirHandle = null;

          // 1. Lê faixas da pasta Local ou do Google Drive
          if (chosenRef.startsWith("LOCAL::")) {
            const localFolder = localVsSubfolders.find(f => f.folderRef === chosenRef);
            if (localFolder) {
              folderTitleForPaths = localFolder.nome;
              songDirHandle = localFolder.handle;
              progWrap?.classList.remove("hidden");
              let maxDur = 0;

              for (let fIdx = 0; fIdx < localFolder.files.length; fIdx++) {
                const f = localFolder.files[fIdx];
                let inlineMidiBlock = null;
                try {
                  const fileObj = await f.handle.getFile();
                  if (/\.(mid|midi)$/i.test(f.name)) {
                    const mBytes = new Uint8Array(await fileObj.arrayBuffer());
                    inlineMidiBlock = parseStandardMidiBytesToReaperSource(mBytes, songLenSec, bpmNum);
                  } else {
                    const d = await measureBlobAudioDuration(fileObj);
                    if (d > maxDur) maxDur = d;
                  }
                } catch (e) {}

                songFiles.push({
                  displayName: f.name,
                  filePath: basePath ? `${basePath}\\${localFolder.nome}\\${f.relPath}` : `${localFolder.nome}\\${f.relPath}`,
                  srcTag: getReaperSourceTagByFilename(f.name),
                  slotId: classifyTrackSlotForReaper(f.name, localFolder.nome),
                  inlineMidiBlock
                });
              }
              if (maxDur > 15) songLenSec = Math.ceil(maxDur) + 1;
            }
          } else if (chosenRef) {
            const driveFolder = vsFolders.find(f => f.folderRef === chosenRef);
            if (driveFolder) {
              folderTitleForPaths = driveFolder.nome;
              let faixasData = await dbGet("catalog", "vsFolder_" + driveFolder.folderRef);
              if (!faixasData || !faixasData.faixas || navigator.onLine) {
                try {
                  const r = await fetch(`${scriptUrl}?action=listarFaixasVs&folderRef=${encodeURIComponent(driveFolder.folderRef)}`);
                  const fresh = await r.json();
                  if (fresh && fresh.status === "ok") { faixasData = fresh; await dbPut("catalog", "vsFolder_" + driveFolder.folderRef, fresh); }
                } catch (e) {}
              }
              const faixas = (faixasData && faixasData.faixas) || [];
              const outrosArquivos = (faixasData && faixasData.outrosArquivos) || [];

              if (downloadFromCloudToDisk && localVsRootHandle) {
                const safeFolderName = sanitizeFileSystemName(driveFolder.nome, `Musica_${i + 1}`, "");
                folderTitleForPaths = safeFolderName;
                try {
                  songDirHandle = await localVsRootHandle.getDirectoryHandle(safeFolderName, { create: true });
                } catch (eDir) {}

                let maxMeasuredSec = 0;
                const totalFilesInFolder = Math.max(1, faixas.length + outrosArquivos.length);
                let completedInFolder = 0;
                progWrap?.classList.remove("hidden");

                // Helper de execução paralela (5 downloads simultâneos = até 5x mais rápido!)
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

                const updateProgressUi = (labelTxt) => {
                  completedInFolder++;
                  const overallPct = Math.round((((i) + (completedInFolder / totalFilesInFolder)) / items.length) * 100);
                  if (progBar) progBar.style.width = `${overallPct}%`;
                  if (progPct) progPct.textContent = `${overallPct}%`;
                  if (progTxt) progTxt.textContent = labelTxt;
                };

                // 1. Baixa faixas de áudio/MIDI em paralelo (pulando arquivos que já existem no HD!)
                const songFilesArr = new Array(faixas.length);
                await runWithPool(faixas, 5, async (fx, fIdx) => {
                  const defaultExt = fx.extensao || "m4a";
                  const realName = sanitizeFileSystemName(fx.nomeArquivo || fx.nomeFaixa, `Faixa_${fIdx + 1}`, defaultExt);
                  const isMidiFile = /\.(mid|midi)$/i.test(realName);

                  let wroteToDisk = false;
                  let fileBlob = null;
                  let fileBytes = null;

                  // Verifica se o arquivo já foi baixado anteriormente para esta pasta local
                  if (songDirHandle) {
                    try {
                      const existingHandle = await songDirHandle.getFileHandle(realName);
                      const existingFile = await existingHandle.getFile();
                      if (existingFile && existingFile.size > 0) {
                        wroteToDisk = true;
                        fileBlob = existingFile;
                        if (isMidiFile) fileBytes = new Uint8Array(await existingFile.arrayBuffer());
                      }
                    } catch (eNotExists) {}
                  }

                  if (!wroteToDisk) {
                    const rawAudio = await fetchTrackCachedOrNetwork(fx.audioRef, false);
                    fileBytes = base64ToUint8Array(rawAudio.base64);
                    fileBlob = new Blob([fileBytes], { type: rawAudio.mimeType || "audio/mp4" });
                    if (songDirHandle) {
                      try {
                        const fHandle = await songDirHandle.getFileHandle(realName, { create: true });
                        const w = await fHandle.createWritable();
                        await w.write(fileBlob);
                        await w.close();
                        wroteToDisk = true;
                      } catch (eW) {}
                    }
                  }

                  let inlineMidiBlock = null;
                  if (isMidiFile && fileBytes) {
                    inlineMidiBlock = parseStandardMidiBytesToReaperSource(fileBytes, fallbackSec, bpmNum);
                  } else if (!isMidiFile && fileBlob) {
                    // Mede a duração apenas na primeira faixa de áudio válida da música (economiza CPU/RAM)
                    const dur = await measureBlobAudioDuration(fileBlob);
                    if (dur > maxMeasuredSec) maxMeasuredSec = dur;
                  }

                  const finalPath = wroteToDisk
                    ? `${safeFolderName}\\${realName}`
                    : (basePath ? `${basePath}${sep}${driveFolder.nome}${sep}${realName}` : `${driveFolder.nome}${sep}${realName}`);

                  songFilesArr[fIdx] = {
                    displayName: realName,
                    filePath: finalPath,
                    srcTag: getReaperSourceTagByFilename(realName),
                    slotId: classifyTrackSlotForReaper(realName, driveFolder.nome),
                    inlineMidiBlock
                  };
                  updateProgressUi(`⚡ (${i + 1}/${items.length}) ${completedInFolder}/${totalFilesInFolder}: ${realName}`);
                });
                songFilesArr.filter(Boolean).forEach(sf => songFiles.push(sf));

                // 2. Baixa TODOS os demais arquivos da pasta (TXT, PDF, letras, etc.) em paralelo (sem adicionar ao .RPP)
                if (songDirHandle && outrosArquivos.length > 0) {
                  await runWithPool(outrosArquivos, 5, async (extra, eIdx) => {
                    const extraExt = extra.extensao || "";
                    const extraName = sanitizeFileSystemName(extra.nomeArquivo, `Arquivo_${eIdx + 1}`, extraExt);
                    let alreadyExists = false;
                    try {
                      const eh = await songDirHandle.getFileHandle(extraName);
                      const ef = await eh.getFile();
                      if (ef && ef.size > 0) alreadyExists = true;
                    } catch (eNo) {}

                    if (!alreadyExists) {
                      try {
                        const rawExtra = await fetchTrackCachedOrNetwork(extra.audioRef, false);
                        const extraBytes = base64ToUint8Array(rawExtra.base64);
                        const extraBlob = new Blob([extraBytes], { type: rawExtra.mimeType || extra.mimeType || "application/octet-stream" });
                        const fHandle = await songDirHandle.getFileHandle(extraName, { create: true });
                        const w = await fHandle.createWritable();
                        await w.write(extraBlob);
                        await w.close();
                      } catch (eExtra) {}
                    }
                    updateProgressUi(`⚡ Extra (${i + 1}/${items.length}): ${extraName}`);
                  });
                }
                if (maxMeasuredSec > 15) songLenSec = Math.ceil(maxMeasuredSec) + 1;
              } else {
                const refAudioTrack = faixas.find(fx => !/\.(mid|midi)$/i.test(fx.nomeArquivo || ""));
                if (refAudioTrack) {
                  try {
                    const rawRef = await fetchTrackCachedOrNetwork(refAudioTrack.audioRef, false);
                    const realDur = await measureBlobAudioDuration(new Blob([base64ToUint8Array(rawRef.base64)], { type: rawRef.mimeType || "audio/mp4" }));
                    if (realDur > 15) songLenSec = Math.ceil(realDur) + 1;
                  } catch (e) {}
                }
                for (let fIdx = 0; fIdx < faixas.length; fIdx++) {
                  const fx = faixas[fIdx];
                  const realName = fx.nomeArquivo || `${fx.nomeFaixa || "Faixa_" + (fIdx + 1)}.m4a`;
                  songFiles.push({
                    displayName: realName,
                    filePath: basePath ? `${basePath}${sep}${driveFolder.nome}${sep}${realName}` : `${driveFolder.nome}${sep}${realName}`,
                    srcTag: getReaperSourceTagByFilename(realName),
                    slotId: classifyTrackSlotForReaper(realName, driveFolder.nome),
                    inlineMidiBlock: null
                  });
                }
              }
            }
          } else if (downloadFromCloudToDisk && localVsRootHandle) {
            try {
              songDirHandle = await localVsRootHandle.getDirectoryHandle(folderTitleForPaths, { create: true });
            } catch (e) {}
          }

          // 2. INJETA A FAIXA 'Guia.wav' NA TRACK 'GUIA' DO REAPER (SE GERADA NO APP E A PASTA NÃO TIVER GUIA)
          const appGuide = customGuideMemory[songKey];
          const alreadyHasGuiaInFolder = songFiles.some(sf => sf.slotId === "GUIA");
          if (appGuide && appGuide.wavBase64 && !alreadyHasGuiaInFolder) {
            const safeGuideName = sanitizeFileSystemName(`${info.musica} - Guia.wav`, "Guia.wav", "wav");
            const guideBlob = new Blob([base64ToUint8Array(appGuide.wavBase64)], { type: "audio/wav" });
            let guidePath = basePath ? `${basePath}${sep}${folderTitleForPaths}${sep}${safeGuideName}` : `${folderTitleForPaths}${sep}${safeGuideName}`;

            if (songDirHandle) {
              try {
                const gHandle = await songDirHandle.getFileHandle(safeGuideName, { create: true });
                const w = await gHandle.createWritable();
                await w.write(guideBlob);
                await w.close();
                guidePath = `${folderTitleForPaths}\\${safeGuideName}`;
              } catch (eG) {}
            }

            songFiles.push({
              displayName: safeGuideName,
              filePath: guidePath,
              srcTag: "WAVE",
              slotId: "GUIA",
              inlineMidiBlock: null
            });
          }

          // 3. INJETA O 'Continuous Pad' NO TOM DA MÚSICA NA TRACK 'CONTINUOUS_PAD' DO REAPER
          const alreadyHasPadInFolder = songFiles.some(sf => sf.slotId === "CONTINUOUS_PAD");
          if (includePad && !alreadyHasPadInFolder) {
            const padNote = resolvePadRootKeyFromSongTom(info.tom);
            let padExt = "wav";
            let padBlobToSave = null;

            if (!padPack.isBuiltin && padPack.tons && padPack.tons[padNote]) {
              const toneInfo = padPack.tons[padNote];
              padExt = toneInfo.extensao || "mp3";
              if (songDirHandle) {
                try {
                  const rawPad = await fetchTrackCachedOrNetwork(toneInfo.audioRef, true);
                  padBlobToSave = new Blob([base64ToUint8Array(rawPad.base64)], { type: rawPad.mimeType || "audio/mpeg" });
                } catch (eP) {}
              }
            } else if (songDirHandle) {
              padBlobToSave = buildSynthesizedPadLoopWavBytes(padNote, padPack);
            }

            const padFileName = `Continuous_Pad_${padNote.replace("#", "s")}.${padExt}`;
            let padFilePath = basePath ? `${basePath}${sep}${folderTitleForPaths}${sep}${padFileName}` : `${folderTitleForPaths}${sep}${padFileName}`;

            if (songDirHandle && padBlobToSave) {
              try {
                const pHandle = await songDirHandle.getFileHandle(padFileName, { create: true });
                const w = await pHandle.createWritable();
                await w.write(padBlobToSave);
                await w.close();
                padFilePath = `${folderTitleForPaths}\\${padFileName}`;
              } catch (ePW) {}
            }

            songFiles.push({
              displayName: `Pad (${padNote}) - ${info.musica}`,
              filePath: padFilePath,
              srcTag: getReaperSourceTagByFilename(padFileName),
              slotId: "CONTINUOUS_PAD",
              isContinuousPadLoop: true,
              inlineMidiBlock: null
            });
          }

          // 4. INJETA O 'Holyrics MIDI' NA TRACK 'HOLYRICS_MIDI' DO REAPER
          const appMidi = customMidiMemory[songKey];
          const alreadyHasMidiInFolder = songFiles.some(sf => sf.slotId === "HOLYRICS_MIDI");
          if (appMidi && appMidi.base64 && !alreadyHasMidiInFolder) {
            const mBytes = base64ToUint8Array(appMidi.base64);
            const inlineMidiBlock = parseStandardMidiBytesToReaperSource(mBytes, songLenSec, bpmNum);
            if (inlineMidiBlock) {
              songFiles.unshift({
                displayName: `${info.musica}_Holyrics.mid`,
                filePath: "",
                srcTag: "MIDI",
                slotId: "HOLYRICS_MIDI",
                inlineMidiBlock
              });
            }
          }

          if (autoBpm && bpmNum >= 40 && bpmNum <= 240) {
            if (i === 0) firstBpm = bpmNum;
            tempoPoints += `    PT ${cursorSec.toFixed(6)} ${bpmNum} 1\n`;
          }

          const regionTitle = `${i + 1}. ${info.musica} (${info.tom})`.replace(/"/g, "'");
          const endSec = cursorSec + songLenSec;
          const GAP_ENTRE_MUSICAS_SEG = 20;

          markersRpp += `  MARKER ${i + 1} ${cursorSec.toFixed(6)} "${regionTitle}" 1 ${regionColor} 1 R\n`;
          markersRpp += `  MARKER ${i + 1} ${endSec.toFixed(6)} "" 1\n`;
          if (autoStop) {
            markersRpp += `  MARKER ${100 + i} ${(endSec + 0.5).toFixed(6)} "!1016" 0 0 1 R\n`;
          }

          const songCuts = (appMidi && Array.isArray(appMidi.cuts) && appMidi.cuts.length > 0)
            ? appMidi.cuts
            : ((appMidi && Array.isArray(appMidi.slides)) ? computeNonDestructiveCutsFromSlides(appMidi.slides, bpmNum, songLenSec) : []);
          const keptSegs = buildKeptSegmentsFromCuts(songLenSec, songCuts);
          const effectiveSongLen = keptSegs.reduce((acc, sg) => acc + sg.len, 0) || songLenSec;

          const usedSlotsInSong = {};
          songFiles.forEach(sf => {
            const lane = getOrCreateLane(sf.slotId, usedSlotsInSong);
            const sourceBlock = sf.inlineMidiBlock
              ? sf.inlineMidiBlock
              : `      <SOURCE ${sf.srcTag}\n        FILE "${sf.filePath}"\n      >\n`;
            const loopFlag = sf.isContinuousPadLoop ? 1 : 0;

            if (sf.isContinuousPadLoop || sf.inlineMidiBlock || keptSegs.length <= 1) {
              const fadeInSec = sf.isContinuousPadLoop ? "3.00" : "0.01";
              const fadeOutSec = sf.isContinuousPadLoop ? "4.00" : "0.05";
              const singleSoffs = (!sf.isContinuousPadLoop && !sf.inlineMidiBlock && keptSegs[0]) ? keptSegs[0].srcStart : 0;
              lane.itemsRpp.push(
                `    <ITEM\n` +
                `      POSITION ${cursorSec.toFixed(6)}\n` +
                `      LENGTH ${effectiveSongLen.toFixed(6)}\n` +
                `      LOOP ${loopFlag}\n` +
                (singleSoffs > 0.01 ? `      SOFFS ${singleSoffs.toFixed(6)}\n` : "") +
                `      FADEIN 1 ${fadeInSec} 0 1 0 0 0\n` +
                `      FADEOUT 1 ${fadeOutSec} 0 1 0 0 0\n` +
                `      NAME "${sf.displayName.replace(/"/g, "'")}"\n` +
                sourceBlock +
                `    >\n`
              );
            } else {
              keptSegs.forEach((seg, sIdx) => {
                const isFirstSeg = sIdx === 0;
                const isLastSeg = sIdx === keptSegs.length - 1;
                const fadeInSeg = isFirstSeg ? "0.01" : "0.04";
                const fadeOutSeg = isLastSeg ? "0.05" : "0.04";
                lane.itemsRpp.push(
                  `    <ITEM\n` +
                  `      POSITION ${(cursorSec + seg.outOffset).toFixed(6)}\n` +
                  `      LENGTH ${seg.len.toFixed(6)}\n` +
                  `      LOOP 0\n` +
                  `      SOFFS ${seg.srcStart.toFixed(6)}\n` +
                  `      FADEIN 1 ${fadeInSeg} 0 1 0 0 0\n` +
                  `      FADEOUT 1 ${fadeOutSeg} 0 1 0 0 0\n` +
                  `      NAME "${sf.displayName.replace(/"/g, "'")} [P${sIdx + 1}]"\n` +
                  sourceBlock +
                  `    >\n`
                );
              });
            }
          });

          logHtml += `<div class="text-emerald-400">✓ <strong>Região ${i + 1} (${info.musica}):</strong> ${songFiles.length} pistas (Guia + Pad ${resolvePadRootKeyFromSongTom(info.tom)} inclusos) • <strong>${formatSeconds(songLenSec)}</strong></div>`;
          cursorSec = endSec + GAP_ENTRE_MUSICAS_SEG;
        }

        const visibleLanes = slotsList.filter(lane => !lane.optional || lane.itemsRpp.length > 0);
        let tracksRpp = "";
        let activeGroupKey = null;

        visibleLanes.forEach((lane, idx) => {
          const grp = lane.group || null;
          const nextLane = visibleLanes[idx + 1] || null;
          const nextGrp = nextLane ? (nextLane.group || null) : null;

          // Abre uma Pasta/Grupo no REAPER (ISBUS 1 1) quando entra em um novo grupo (BATERIA, TRASTES, TECLADOS)
          if (grp && grp !== activeGroupKey) {
            const gMeta = REAPER_FOLDER_GROUPS[grp] || { name: grp, r: 201, g: 164, b: 73 };
            const gCol = rgbToReaperNative(gMeta.r, gMeta.g, gMeta.b);
            const gPan = (routing === "SPLIT_LR") ? 1 : 0;
            tracksRpp +=
              `  <TRACK\n` +
              `    NAME "${gMeta.name}"\n` +
              `    PEAKCOL ${gCol}\n` +
              `    VOLPAN 1 ${gPan} -1 -1 1\n` +
              `    MUTESOLO ${/other/i.test(lane.name || lane.id || "") ? 1 : 0} 0 0\n` +
              `    ISBUS 1 1\n` +
              `    MAINSEND 1 0\n` +
              `  >\n`;
            activeGroupKey = grp;
          }

          const isLastInGroup = !!(grp && nextGrp !== grp);
          const isBusLine = grp ? (isLastInGroup ? `    ISBUS 2 -1\n` : `    ISBUS 0 0\n`) : `    ISBUS 0 0\n`;
          const peakCol = rgbToReaperNative(lane.r, lane.g, lane.b);
          // Se a track está dentro de um Grupo, o Pan do Split L/R já está na Pasta Pai (evita duplicar atenuação)
          const panVal = grp ? 0 : ((routing === "SPLIT_LR" && !lane.isMidi) ? (lane.isClickGuide ? -1 : 1) : 0);
          const routingLines = (routing === "MULTI_OUT" && lane.isClickGuide)
            ? `    MAINSEND 0 0\n    HWOUT 2 0 1 0 0 0 1 -1:U -1\n`
            : `    MAINSEND 1 0\n`;

          tracksRpp +=
            `  <TRACK\n` +
            `    NAME "${lane.name}"\n` +
            `    PEAKCOL ${peakCol}\n` +
            `    VOLPAN 1 ${panVal} -1 -1 1\n` +
            `    MUTESOLO 0 0 0\n` +
            isBusLine +
            routingLines +
            lane.itemsRpp.join("") +
            `  >\n`;

          if (isLastInGroup) activeGroupKey = null;
        });

        const tempoEnvBlock = tempoPoints ? `  <TEMPOENVEX\n${tempoPoints}  >\n` : "";
        const rppContent = `<REAPER_PROJECT 0.1 "7.0" 1730000000\n  TEMPO ${firstBpm} 4 4\n${tempoEnvBlock}${markersRpp}${tracksRpp}>\n`;
        const safeRppName = sanitizeFileSystemName(reaperTargetPayload.fileName, "Culto_DOXA.rpp", "rpp");

        let savedDirectly = false;
        if (localVsRootHandle) {
          try {
            const fileHandle = await localVsRootHandle.getFileHandle(safeRppName, { create: true });
            const writable = await fileHandle.createWritable();
            await writable.write(rppContent);
            await writable.close();
            savedDirectly = true;
            statusBox.innerHTML = `<p class="font-bold text-emerald-300 mb-1">✅ Projeto guardado em "${localVsRootHandle.name}\\${safeRppName}" com tracks Guia e Continuous Pad!</p>${logHtml}`;
          } catch (eSaveRpp) {}
        }

        if (!savedDirectly) {
          const a = document.createElement("a");
          a.href = URL.createObjectURL(new Blob([rppContent], { type: "application/octet-stream" }));
          a.download = safeRppName;
          a.click();
          statusBox.innerHTML = `<p class="font-bold text-white mb-1">✅ Ficheiro "${safeRppName}" transferido com tracks Guia e Continuous Pad!</p>${logHtml}`;
        }
      } catch (e) {
        statusBox.innerHTML = `<div class="text-rose-400">Erro ao gerar projeto: ${e.message || e}</div>`;
      } finally {
        progWrap?.classList.add("hidden");
        btn.disabled = false; if (btnPack) btnPack.disabled = false;
      }
    };

    setupC2D2MidiTriggerMode();
// ============================================================================
    // 14. CORREÇÃO DE ÁUDIO CONTINUOUS PAD + SUPORTE MP3 DRIVE/PC + TRACK SEPARADA NO REAPER
    // ============================================================================
    let localPcPadPacks = []; // Permite carregar pastas de Pads (.mp3/.wav) direto do PC também!

    // 14.1 Corrige o classificador do Reaper para que 'Continuous_Pad_D.wav/.mp3' NUNCA caia em 'Keys' ou 'Keys 2'!
    classifyTrackSlotForReaper = function(fileName, folderName = "") {
      const f = String(fileName || "");
      if (/\.(mid|midi)$/i.test(f)) return "HOLYRICS_MIDI";
      if (/continuous[_\s-]*pad/i.test(f) || /^pad\s*\([a-g][#b]?\)/i.test(f)) return "CONTINUOUS_PAD";
      const fNormSpace = f.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ");
      if (/\b(guia|guias|guide|guides|cue|cues|regencia|direcao|voz\s*guia)\b/.test(fNormSpace)) return "GUIA";

      let clean = f.replace(/\.[a-z0-9]+$/i, "");
      if (folderName && clean.toLowerCase().startsWith(folderName.toLowerCase())) {
        clean = clean.slice(folderName.length);
      }

      const matchToken = (txt) => {
        const n = txt.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
        if (!n) return null;
        // Controle & Guia
        if (/\b(metronome|metronomo|click)\b/.test(n)) return "METRONOME";
        if (/\b(guia|guide|cue|cues|regencia)\b/.test(n)) return "GUIA";

        // Bateria (Grupo BATERIA) — NUNCA usar sigla solta "oh" (evita falso positivo em "Oh Santa Noite"!)
        if (/\b(other\s*kit|perc|percussao|drums|drum|bateria|batera)\b/.test(n)) return "OTHER_KIT";
        if (/\b(kick|bumbo)\b/.test(n)) return "KICK";
        if (/\b(snare|caixa)\b/.test(n)) return "SNARE";
        if (/\b(toms|tom|surdo)\b/.test(n)) return "TOMS";
        if (/\b(hi\s*hat|hihat|chimbal)\b/.test(n)) return "HIHAT";
        if (/\b(cymbals|cymbal|pratos|prato|crash|ride|overheads|overhead|oh\s*l|oh\s*r)\b/.test(n)) return "CYMBALS";

        // Instrumentos com Trastes (Grupo TRASTES)
        if (/\b(bass|baixo|contrabaixo)\b/.test(n)) return "BASS";
        if (/\b(acoustic\s*guitar|acoustic\s*guitars|acoustic|violao|violoes|acustico|ag)\b/.test(n)) return "ACOUSTIC_GUITAR";
        if (/\b(electric\s*guitar|electric\s*guitars|guitarra|guitarras|guitar|guitars|eg|eg1|eg2|gtr|gt)\b/.test(n)) return "ELECTRIC_GUITAR";

        // Teclados (Grupo TECLADOS)
        if (/\b(piano|rhodes|wurli)\b/.test(n)) return "PIANO";
        if (/\b(keys|key|teclado|teclados|synth|organ|orgao|pad|pads)\b/.test(n)) return "KEYS";

        // Orquestra, Sopros & Outros
        if (/\b(strings|string|cordas|violino|cello|orquestra)\b/.test(n)) return "STRINGS";
        if (/\b(winds|wind|sopros|sopro|brass|metais|flauta|sax|trompete)\b/.test(n)) return "WINDS";

        // Vozes (Background Vocals ANTES de Vocals!)
        if (/\b(background\s*vocals|background\s*vocal|backing\s*vocals|backing|back\s*vocals|bgv|choir|coro)\b/.test(n)) return "BGV";
        if (/\b(vocals|vocal|voz|vozes|lead\s*vocal)\b/.test(n)) return "VOCALS";

        if (/\b(others|other|outros|outro|loop|fx|efeito|sub)\b/.test(n)) return "OTHERS";
        return null;
      };

      // Prioriza os segmentos após o nome da música (padrão Moises: "Nome da Musica-Instrumento-D major-156bpm")
      const segments = clean.split(/[-–—_]/).map(s => s.trim()).filter(Boolean);
      if (segments.length >= 2) {
        for (let idx = segments.length - 1; idx >= 1; idx--) {
          const hit = matchToken(segments[idx]);
          if (hit) return hit;
        }
      }

      return matchToken(clean) || "OTHERS";
    };

    // 14.2 Corrige o gerador de WAV do Pad Nativo para sair com som encorpado, quente e audível no Reaper!
    buildSynthesizedPadLoopWavBytes = function(noteKey, packObj) {
      const sampleRate = 22050;
      const durSec = 16; // Loop longo e suave de 16 segundos
      const totalSamples = durSec * sampleRate;
      const pcmL = new Float32Array(totalSamples);
      const pcmR = new Float32Array(totalSamples);

      const rootNote = resolvePadRootKeyFromSongTom(noteKey);
      const baseFreq = PAD_KEY_FREQS[rootNote] || 130.81;
      const shimmer = (packObj && packObj.shimmer !== undefined) ? packObj.shimmer : 0.35;

      // Harmônicos exatos de um Warm Worship Pad (Sub-Oitava, Tônica, Quinta Justa, Oitava, Décima Maior e Quinta aguda)
      const harmonics = [
        { mult: 0.5,    amp: 0.34, panL: 0.9,  panR: 0.9  },
        { mult: 1.0,    amp: 0.32, panL: 1.0,  panR: 0.85 },
        { mult: 1.002,  amp: 0.24, panL: 0.8,  panR: 1.0  },
        { mult: 1.4983, amp: 0.22, panL: 0.95, panR: 0.75 },
        { mult: 2.0,    amp: 0.16, panL: 0.75, panR: 0.95 },
        { mult: 2.5198, amp: 0.10 * (0.4 + shimmer), panL: 0.9, panR: 0.6 },
        { mult: 2.9966, amp: 0.09 * shimmer,         panL: 0.6, panR: 0.9 }
      ];

      for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        // Modulação lenta (Chorus/Warmth) que fecha ciclo exato em 16s
        const slowModL = 0.88 + 0.12 * Math.sin((2 * Math.PI * t) / 8.0);
        const slowModR = 0.88 + 0.12 * Math.cos((2 * Math.PI * t) / 8.0);

        let sumL = 0;
        let sumR = 0;

        for (let h = 0; h < harmonics.length; h++) {
          const hm = harmonics[h];
          // Garante número inteiro de ciclos em durSec para loop 100% sem estalo
          const cycles = Math.max(1, Math.round(baseFreq * hm.mult * durSec));
          const exactFreq = cycles / durSec;
          const phase = 2 * Math.PI * exactFreq * t;
          const sig = Math.sin(phase + h * 0.6) + 0.25 * Math.sin(phase * 2 + h);
          sumL += sig * hm.amp * hm.panL;
          sumR += sig * hm.amp * hm.panR;
        }

        // Crossfade suave nas bordas de 0.15s para perfeição absoluta no LOOP 1 do Reaper
        let edgeEnv = 1.0;
        if (t < 0.08) edgeEnv = t / 0.08;
        else if (t > durSec - 0.08) edgeEnv = (durSec - t) / 0.08;

        pcmL[i] = Math.max(-0.95, Math.min(0.95, Math.tanh(sumL * slowModL * 0.9) * edgeEnv));
        pcmR[i] = Math.max(-0.95, Math.min(0.95, Math.tanh(sumR * slowModR * 0.9) * edgeEnv));
      }

      return encodeStereoWav16(pcmL, pcmR, sampleRate);
    };

    // 14.3 Extrator de nota no cliente para permitir carregar pastas de Pads (.mp3/.wav) direto do PC ou Drive!
    function extractPadNoteClient(fileName) {
      const noExt = String(fileName || "").replace(/\.[a-z0-9]+$/i, "").trim();
      const cleaned = noExt
        .replace(/\b(continuous|continuo|pad|pads|worship|ambient|atmos|warm|shimmer|soft|drone|loop|track|faixa|tom|key)\b/gi, " ")
        .replace(/^\s*\d{1,2}\s*[-_.\s)\]]*\s*/, " ")
        .trim();

      const m = cleaned.match(/(?:^|[^A-Za-z])([A-G](?:#|b|s)?)(?:m|maj|min|7|9)?(?:$|[^A-Za-z])/i)
             || noExt.match(/([A-G](?:#|b)?)\s*$/i);
      if (!m || !m[1]) return null;
      const raw = m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase().replace("s", "#");
      const map = { "C": "C", "B#": "C", "C#": "C#", "Db": "C#", "D": "D", "D#": "Eb", "Eb": "Eb", "E": "E", "F": "F", "F#": "F#", "Gb": "F#", "G": "G", "G#": "Ab", "Ab": "Ab", "A": "A", "A#": "Bb", "Bb": "Bb", "B": "B" };
      return map[raw] || null;
    }

    // Permite selecionar a sua pasta local de Pads (.mp3/.wav) direto do computador!
    async function pickLocalPcPadFolder() {
      if (!window.showDirectoryPicker) {
        alert("Use o Chrome ou Edge no computador para carregar uma pasta local de Pads.");
        return;
      }
      try {
        const rootDir = await window.showDirectoryPicker({ mode: "read" });
        const foundPacks = [];

        const scanPackFolder = async (dirHandle, label) => {
          const tons = {};
          for await (const entry of dirHandle.values()) {
            if (entry.kind === "file" && /\.(mp3|wav|m4a|ogg|flac|aac)$/i.test(entry.name)) {
              const nota = extractPadNoteClient(entry.name);
              if (nota) {
                tons[nota] = {
                  isLocalFile: true,
                  fileHandle: entry,
                  nomeArquivo: entry.name,
                  extensao: (entry.name.match(/\.([a-z0-9]+)$/i) || ["", "mp3"])[1].toLowerCase()
                };
              }
            }
          }
          if (Object.keys(tons).length > 0) {
            foundPacks.push({
              id: "localpad_" + label.replace(/\W+/g, "_"),
              nome: "💻 PC: " + label,
              rawName: label,
              isBuiltin: false,
              isLocalPc: true,
              tons
            });
          }
        };

        await scanPackFolder(rootDir, rootDir.name);
        for await (const entry of rootDir.values()) {
          if (entry.kind === "directory") {
            await scanPackFolder(entry, entry.name);
          }
        }

        if (foundPacks.length === 0) {
          alert(`Nenhum arquivo de Pad (.mp3/.wav com notas C, D, E...) encontrado em "${rootDir.name}".`);
          return;
        }

        localPcPadPacks = foundPacks;
        padActivePackId = foundPacks[0].id;
        populatePadPackDropdowns();
        updatePadUiState();
        alert(`✅ ${foundPacks.length} Pack(s) de Pads carregados do seu PC! Agora você já pode tocar ao vivo ou exportar para o Reaper.`);
      } catch (e) {}
    }

    // Atualiza getAllPadPacks para incluir os Packs do PC + Packs do Google Drive + Nativos
    getAllPadPacks = function() {
      const driveMapped = padDrivePacks.map(dp => ({
        id: "drive_" + dp.folderRef,
        folderRef: dp.folderRef,
        nome: "☁️ Drive: " + dp.nome,
        rawName: dp.nome,
        isBuiltin: false,
        tons: dp.tons || {}
      }));
      return [...localPcPadPacks, ...driveMapped, ...PAD_BUILTIN_PACKS];
    };

    // Atualiza o diagnóstico de sincronização do Drive para avisar caso falte publicar Nova Versão no Código.gs
    syncPadPacksFromDrive = async function(showAlert = true) {
      if (!scriptUrl || !navigator.onLine) return;
      const icon = document.getElementById("pad-sync-icon");
      icon?.classList.add("fa-spin");
      try {
        const res = await fetch(`${scriptUrl}?action=listarPacksPads&t=${Date.now()}`);
        const data = await res.json();

        // Se o Código.gs ainda não foi publicado em Nova Versão, ele devolve { songs: [...] } em vez de { packs: [...] }
        if (data && Array.isArray(data.songs) && data.packs === undefined) {
          if (showAlert) {
            alert("⚠️ O seu Google Apps Script (Código.gs) ainda está rodando a versão antiga!\n\nPara aparecerem as pastas do Google Drive:\n1. No editor do Código.gs, clique em 'Implantar' > 'Gerenciar implantações'\n2. Clique no ícone de Lápis (Editar)\n3. Mude a Versão para 'Nova versão' e clique em 'Implantar'.\n\nEnquanto isso, você também pode usar o botão '💻 Ler Pasta Pads do PC' ao lado!");
          }
          return;
        }

        if (data && data.status === "ok" && Array.isArray(data.packs)) {
          padDrivePacks = data.packs;
          await dbPut("catalog", "padDrivePacks", padDrivePacks);
          if (padDrivePacks.length > 0 && padActivePackId.startsWith("synth_")) {
            padActivePackId = "drive_" + padDrivePacks[0].folderRef;
          }
          populatePadPackDropdowns();
          updatePadUiState();
          if (showAlert) {
            if (padDrivePacks.length > 0) {
              alert(`✅ Sincronizado! ${padDrivePacks.length} pack(s) encontrados na pasta 'Pads' do seu Google Drive.`);
            } else {
              alert("A pasta 'Pads' foi acessada no seu Drive, mas ainda não há arquivos .mp3/.wav com nomes de notas (C, C#, D, Eb...) dentro dela.");
            }
          }
        }
      } catch (e) {
        if (showAlert) alert("Erro ao consultar pasta Pads do Drive: " + (e.message || e));
      } finally {
        icon?.classList.remove("fa-spin");
      }
    };

    // Permite que o player da aba Pads toque também os arquivos .mp3 carregados da pasta do PC!
    const _prevTriggerPadKey = triggerPadKey;
    triggerPadKey = async function(targetKey) {
      const normalizedKey = resolvePadRootKeyFromSongTom(targetKey);
      const pack = getAllPadPacks().find(p => p.id === padActivePackId);
      if (pack && pack.isLocalPc && pack.tons && pack.tons[normalizedKey]) {
        const toneInfo = pack.tons[normalizedKey];
        const ctx = ensurePadAudioGraph();
        if (ctx && toneInfo.fileHandle) {
          try {
            const fileObj = await toneInfo.fileHandle.getFile();
            const ab = await fileObj.arrayBuffer();
            const decoded = await decodeBufferCrossBrowser(ctx, ab);
            const fakeRef = "local_" + pack.id + "_" + normalizedKey;
            toneInfo.audioRef = fakeRef;
            padDecodedDriveCache[fakeRef] = decoded;
          } catch (e) {}
        }
      }
      return _prevTriggerPadKey(targetKey);
    };

    // Injeta o botão "💻 Ler Pasta Pads do PC" no topo da aba Pads
    function injectLocalPcPadButton() {
      const syncBtn = document.querySelector("#view-pads button[onclick*='syncPadPacksFromDrive']");
      if (syncBtn && !document.getElementById("btn-pick-local-pad-folder")) {
        const btnPc = document.createElement("button");
        btnPc.type = "button";
        btnPc.id = "btn-pick-local-pad-folder";
        btnPc.onclick = () => pickLocalPcPadFolder();
        btnPc.className = "px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold flex items-center gap-1.5 shadow";
        btnPc.innerHTML = `<i class="fa-solid fa-folder-open"></i><span>💻 Ler Pasta Pads do PC (.mp3/.wav)</span>`;
        syncBtn.insertAdjacentElement("beforebegin", btnPc);
      }
    }

    // Garante que ao exportar o .RPP usando um Pack do PC, ele copie o .mp3 do seu Pack para a pasta da música no Reaper!
    const _prevGenReaperRppPadFix = generateReaperRppFile;
    generateReaperRppFile = async function(downloadFromCloudToDisk = false) {
      const chosenPackId = document.getElementById("reaper-pad-pack-select")?.value || padActivePackId;
      const pack = getAllPadPacks().find(p => p.id === chosenPackId);

      // Se for um Pack do PC, pré-carrega os bytes em cache para o exportador do Reaper salvar o .mp3 real!
      if (pack && pack.isLocalPc && pack.tons) {
        for (const [nota, info] of Object.entries(pack.tons)) {
          if (info.fileHandle && !info.audioRef) {
            try {
              const fObj = await info.fileHandle.getFile();
              const u8 = new Uint8Array(await fObj.arrayBuffer());
              const refKey = "local_reaper_pad_" + pack.id + "_" + nota;
              info.audioRef = refKey;
              await dbPut("vsTracks", refKey, { base64: uint8ArrayToBase64(u8), mimeType: fObj.type || "audio/mpeg" });
            } catch (e) {}
          }
        }
      }
      return _prevGenReaperRppPadFix(downloadFromCloudToDisk);
    };

    ensurePadsDomAndFloatingWidget();
    injectLocalPcPadButton();
    // ============================================================================
    // 15. CONSOLIDAÇÃO FINAL DOXA v5.0 (SEM DUPLICATAS):
    //     - LOGO OFICIAL DOURADA EMBUTIDA EM BASE64 (CARREGA 100% OFFLINE E ONLINE)
    //     - CONEXÃO DIRETA DA PASTA PADS DO GOOGLE DRIVE + DIAGNÓSTICO AUTOMÁTICO
    //     - SALVAMENTO DO .TXT HOLYRICS NO PACOTE DO REAPER (.RPP)
    //     - REBRANDING LUXO PRETO ÔNIX (#030305) & OURO METÁLICO (#D4AF37)
    // ============================================================================
    const DOXA_LOGO_EMBEDDED_URI = "data:image/webp;base64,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";
    const DOXA_LOGO_DRIVE_ID = "1XP3Mv54mNbDhzPbIzwjJPMv8PlOMjxFv";
    const DOXA_LOGO_PRIMARY_URL = `https://drive.google.com/thumbnail?id=${DOXA_LOGO_DRIVE_ID}&sz=w1200`;

    function extractDriveFolderIdClient(urlOrId) {
      if (!urlOrId) return "";
      const s = String(urlOrId).trim();
      const m = s.match(/\/folders\/([a-zA-Z0-9_-]{15,})/) || s.match(/[?&]id=([a-zA-Z0-9_-]{15,})/);
      if (m && m[1]) return m[1];
      if (/^[a-zA-Z0-9_-]{18,}$/.test(s)) return s;
      return "";
    }

    async function promptAndSetPadDriveFolderLink() {
      const current = localStorage.getItem("doxa_pads_folder_link") || "https://drive.google.com/drive/folders/1j1XhrSdZ-3R7HxGz1EBDhrDfOf_igsnf";
      const novo = prompt("Cole aqui o Link (ou ID) da sua pasta de PADS do Google Drive:", current);
      if (novo === null) return;
      localStorage.setItem("doxa_pads_folder_link", novo.trim());
      await syncPadPacksFromDrive(true);
    }

    syncPadPacksFromDrive = async function(showAlert = true) {
      if (!scriptUrl || !navigator.onLine) return;
      const icon = document.getElementById("pad-sync-icon");
      icon?.classList.add("fa-spin");
      try {
        const savedLink = localStorage.getItem("doxa_pads_folder_link") || "https://drive.google.com/drive/folders/1j1XhrSdZ-3R7HxGz1EBDhrDfOf_igsnf";
        const folderIdParam = extractDriveFolderIdClient(savedLink);
        const queryUrl = `${scriptUrl}?action=listarPacksPads&folderId=${encodeURIComponent(folderIdParam)}&t=${Date.now()}`;
        const res = await fetch(queryUrl);
        const data = await res.json();

        if (data && Array.isArray(data.songs) && data.packs === undefined) {
          if (showAlert) {
            alert("⚠️ O seu Google Apps Script (Código.gs) ainda está com o erro da chave '}' ou não foi publicado em Nova Versão!\n\nSubstitua pelo arquivo Código.gs corrigido e vá em:\nImplantar -> Gerenciar implantações -> Editar (Lápis) -> Nova versão -> Implantar.");
          }
          return;
        }

        if (data && data.status === "ok" && Array.isArray(data.packs)) {
          padDrivePacks = data.packs;
          await dbPut("catalog", "padDrivePacks", padDrivePacks);
          if (padDrivePacks.length > 0) {
            padActivePackId = "drive_" + padDrivePacks[0].folderRef;
          }
          populatePadPackDropdowns();
          updatePadUiState();
          if (showAlert) {
            if (padDrivePacks.length > 0) {
              alert(`✅ Sucesso! ${padDrivePacks.length} Pack(s) de Pads carregados da pasta "${data.folderName || 'Pads'}" do seu Google Drive!`);
            } else {
              alert(`A pasta "${data.folderName || 'Pads'}" foi aberta no Drive (${data.debugFilesCount || 0} arquivos vistos), mas nenhum tinha nome de nota musical (C, C#, D, Eb... ou Dó, Ré, Mi).\n\nArquivos vistos: ${(data.debugSample || []).join(", ") || "Nenhum arquivo de áudio"}`);
            }
          }
        } else if (data && data.status === "error" && showAlert) {
          alert("Erro retornado pelo Drive: " + data.message);
        }
      } catch (e) {
        if (showAlert) alert("Falha ao conectar com a pasta Pads do Drive: " + (e.message || e));
      } finally {
        icon?.classList.remove("fa-spin");
      }
    };

    function injectPadDriveLinkButton() {
      const syncBtn = document.querySelector("#view-pads button[onclick*='syncPadPacksFromDrive']");
      if (syncBtn && !document.getElementById("btn-set-pad-drive-link")) {
        const btnLink = document.createElement("button");
        btnLink.type = "button";
        btnLink.id = "btn-set-pad-drive-link";
        btnLink.onclick = () => promptAndSetPadDriveFolderLink();
        btnLink.className = "px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-amber-500/40 text-amber-300 text-xs font-extrabold flex items-center gap-1.5";
        btnLink.innerHTML = `<i class="fa-solid fa-link"></i><span>Vincular Link da Pasta Pads</span>`;
        syncBtn.insertAdjacentElement("beforebegin", btnLink);
      }
    }

    const _baseReaperGenV5 = generateReaperRppFile;
    generateReaperRppFile = async function(downloadFromCloudToDisk = false) {
      if (downloadFromCloudToDisk && localVsRootHandle && reaperTargetPayload && reaperTargetPayload.items) {
        const savedMidis = (await dbGet("catalog", "midiAutomations")) || {};
        for (let i = 0; i < reaperTargetPayload.items.length; i++) {
          const it = reaperTargetPayload.items[i];
          const info = getResolvedSongDetails(it);
          const mObj = savedMidis[normalizeSongKey(info.musica)];
          if (mObj && mObj.slidesTxt) {
            const chosenRef = it.selectedFolderRef || "";
            const driveFolder = vsFolders.find(f => f.folderRef === chosenRef);
            const folderTitle = driveFolder ? driveFolder.nome : info.musica;
            const safeFolderName = sanitizeFileSystemName(folderTitle, `Musica_${i + 1}`, "");
            const safeTxtName = sanitizeFileSystemName(`${info.musica}_Holyrics.txt`, "Letra_Holyrics.txt", "txt");
            try {
              const songDirHandle = await localVsRootHandle.getDirectoryHandle(safeFolderName, { create: true });
              const fHandle = await songDirHandle.getFileHandle(safeTxtName, { create: true });
              const w = await fHandle.createWritable();
              await w.write(new Blob([mObj.slidesTxt], { type: "text/plain;charset=utf-8" }));
              await w.close();
            } catch (eTxt) {}
          }
        }
      }
      return _baseReaperGenV5(downloadFromCloudToDisk);
    };

    function applyDoxaLuxuryRebrandingAndCleanup() {
      const progressWraps = document.querySelectorAll("#reaper-progress-wrap");
      if (progressWraps.length > 1) {
        for (let i = 1; i < progressWraps.length; i++) progressWraps[i].remove();
      }
      document.querySelectorAll(".btn-interactive-chord + .btn-interactive-chord").forEach(el => el.remove());

      if (!document.getElementById("doxa-v5-rebrand-styles")) {
        const st = document.createElement("style");
        st.id = "doxa-v5-rebrand-styles";
        st.textContent = `
          :root {
            --doxa-black: #000000;
            --doxa-obsidian: #050507;
            --doxa-card: #0a0a0d;
            --doxa-elevated: #111116;
            --doxa-gold-bright: #e8c872;
            --doxa-gold: #c9a449;
            --doxa-gold-deep: #8f6f24;
            --doxa-gold-muted: rgba(201, 164, 73, 0.16);
            --doxa-gold-border: rgba(201, 164, 73, 0.28);
            --doxa-white: #ffffff;
            --doxa-silver: #a1a1aa;
          }

          html, body {
            background-color: var(--doxa-black) !important;
            color: var(--doxa-white) !important;
          }

          /* 1. SUPERFÍCIES E CARDS EM PRETO ABSOLUTO & ÔNIX */
          header, #side-drawer, #mobile-bottom-nav, #landing-screen {
            background-color: rgba(0, 0, 0, 0.96) !important;
            border-color: var(--doxa-gold-border) !important;
          }

          .bg-slate-950, .bg-slate-950\/95, .bg-zinc-950, .bg-zinc-950\/95,
          .bg-slate-900, .bg-slate-900\/95, .bg-slate-900\/90 {
            background-color: var(--doxa-card) !important;
            border-color: rgba(201, 164, 73, 0.20) !important;
            box-shadow: 0 12px 32px -6px rgba(0, 0, 0, 0.95) !important;
          }

          .bg-slate-800, .bg-slate-800\/90, .bg-slate-800\/80, .bg-slate-800\/75, .bg-slate-800\/70, .bg-slate-800\/60, .bg-slate-800\/50,
          .bg-zinc-900, .bg-zinc-900\/90, .bg-zinc-900\/70, .bg-zinc-800, .bg-slate-700 {
            background-color: var(--doxa-elevated) !important;
            border-color: rgba(201, 164, 73, 0.18) !important;
          }

          /* 2. UNIFICAÇÃO TOTAL DE BOTÕES SÓLIDOS (REMOVE VERDE, ROXO, AZUL, CIANO, ROSA, VERMELHO) -> TUDO EM OURO METÁLICO & PRETO */
          .bg-indigo-600, .bg-emerald-600, .bg-emerald-500, .bg-purple-600, .bg-purple-500,
          .bg-cyan-600, .bg-cyan-500, .bg-teal-600, .bg-amber-600, .bg-amber-500, .bg-amber-400, .bg-pink-600,
          .from-cyan-600, .from-purple-500, .from-amber-500 {
            background: linear-gradient(135deg, #ebd189 0%, #c9a449 52%, #967320 100%) !important;
            color: #000000 !important;
            font-weight: 800 !important;
            border: 1px solid rgba(255, 240, 190, 0.50) !important;
            box-shadow: 0 4px 16px rgba(201, 164, 73, 0.22) !important;
          }

          .bg-indigo-600:hover, .bg-emerald-600:hover, .bg-emerald-500:hover, .bg-purple-600:hover,
          .bg-cyan-600:hover, .bg-teal-600:hover, .bg-amber-600:hover, .bg-amber-500:hover, .bg-pink-600:hover {
            filter: brightness(1.10) !important;
            color: #000000 !important;
          }

          /* Garante que qualquer ícone ou span dentro de botões dourados fique preto nítido */
          .bg-indigo-600 *, .bg-emerald-600 *, .bg-emerald-500 *, .bg-purple-600 *,
          .bg-cyan-600 *, .bg-teal-600 *, .bg-amber-600 *, .bg-amber-500 *, .bg-pink-600 *,
          #btn-midi-tap, #btn-midi-tap * {
            color: #000000 !important;
          }

          /* Botões de Parar / Excluir / Fechar: Grafite Escuro elegante com borda Dourada/Branca discreta */
          .bg-rose-600, .bg-emerald-800, .bg-indigo-800 {
            background: #17171f !important;
            color: #ffffff !important;
            border: 1px solid rgba(201, 164, 73, 0.40) !important;
            box-shadow: none !important;
          }
          .bg-rose-600:hover, .bg-emerald-800:hover {
            background: #242430 !important;
            border-color: var(--doxa-gold-bright) !important;
          }

          /* 3. UNIFICAÇÃO DE BADGES E FUNDOS TRANSLÚCIDOS -> OURO TRANSLÚCIDO SOBRE PRETO */
          .bg-emerald-600\/25, .bg-emerald-600\/20, .bg-emerald-600\/15, .bg-emerald-500\/20, .bg-emerald-500\/15, .bg-emerald-950\/25,
          .bg-purple-950\/30, .bg-purple-900\/60, .bg-purple-600\/30, .bg-purple-600\/25, .bg-purple-600\/20,
          .bg-cyan-950\/50, .bg-cyan-900\/60, .bg-cyan-600\/25, .bg-cyan-600\/20, .bg-cyan-500\/20, .bg-cyan-500\/15,
          .bg-teal-900\/60, .bg-teal-600\/25, .bg-teal-500\/20, .bg-teal-500\/15,
          .bg-indigo-600\/30, .bg-indigo-600\/25, .bg-indigo-600\/20,
          .bg-amber-500\/25, .bg-amber-500\/20, .bg-amber-500\/15,
          .bg-pink-900\/60, .bg-rose-600\/30, .bg-rose-600\/25, .bg-rose-600\/20, .bg-rose-500\/25, .bg-rose-500\/20, .bg-rose-500\/15 {
            background-color: rgba(201, 164, 73, 0.12) !important;
            border-color: rgba(201, 164, 73, 0.35) !important;
            color: var(--doxa-gold-bright) !important;
          }

          /* 4. UNIFICAÇÃO TOTAL DE TEXTOS E ÍCONES COLORIDOS -> DOURADO METÁLICO E BRANCO */
          .text-emerald-400, .text-emerald-300, .text-emerald-200,
          .text-purple-400, .text-purple-300, .text-purple-200,
          .text-cyan-400, .text-cyan-300, .text-cyan-200,
          .text-teal-400, .text-teal-300, .text-teal-200,
          .text-indigo-400, .text-indigo-300, .text-indigo-200,
          .text-amber-400, .text-amber-300, .text-amber-200,
          .text-pink-400, .text-pink-200,
          .text-rose-400, .text-rose-300 {
            color: var(--doxa-gold-bright) !important;
          }

          /* Acordes da cifra também em Dourado Brilhante de alto contraste sobre o fundo preto! */
          .text-red-500 {
            color: var(--doxa-gold-bright) !important;
          }

          .text-slate-200, .text-slate-300, .text-zinc-200, .text-zinc-300 {
            color: #e4e4e7 !important;
          }
          .text-slate-400, .text-slate-500, .text-zinc-400, .text-zinc-500 {
            color: #9ca3af !important;
          }

          /* 5. UNIFICAÇÃO DE TODAS AS BORDAS E ANÉIS DE DESTAQUE -> DOURADO SUTIL */
          .border-emerald-500, .border-emerald-500\/50, .border-emerald-500\/40, .border-emerald-500\/30, .border-emerald-300\/40,
          .border-purple-500, .border-purple-500\/60, .border-purple-500\/50, .border-purple-500\/40, .border-purple-500\/30,
          .border-cyan-500\/50, .border-cyan-500\/40, .border-cyan-500\/30, .border-cyan-400,
          .border-teal-500\/40, .border-teal-500\/30,
          .border-indigo-500\/40, .border-indigo-500\/30,
          .border-amber-500\/50, .border-amber-500\/40, .border-amber-500\/30, .border-amber-400, .border-amber-300,
          .border-pink-500\/30, .border-rose-500\/50, .border-rose-500\/40, .border-rose-500\/30, .border-rose-400 {
            border-color: rgba(201, 164, 73, 0.38) !important;
          }

          .border-slate-800, .border-slate-800\/90, .border-slate-800\/80, .border-slate-800\/70,
          .border-slate-700, .border-slate-700\/80, .border-slate-700\/70, .border-slate-600,
          .border-zinc-800, .border-zinc-700 {
            border-color: rgba(255, 255, 255, 0.10) !important;
          }

          .ring-cyan-400, .ring-amber-400 {
            --tw-ring-color: var(--doxa-gold) !important;
          }

          /* 6. INPUTS, SLIDERS E SCROLLBAR EM PRETO & DOURADO */
          input:focus, select:focus, textarea:focus {
            outline: none !important;
            border-color: var(--doxa-gold-bright) !important;
            box-shadow: 0 0 0 2px rgba(201, 164, 73, 0.25) !important;
          }
          input[type="range"], input[type="checkbox"] {
            accent-color: var(--doxa-gold) !important;
          }
          .custom-scroll::-webkit-scrollbar-track { background: #030304 !important; }
          .custom-scroll::-webkit-scrollbar-thumb { background: #4a3b18 !important; border-radius: 9999px; }
          .custom-scroll::-webkit-scrollbar-thumb:hover { background: var(--doxa-gold) !important; }
        `;
        document.head.appendChild(st);
      }

      const landingImg = document.getElementById("landing-custom-logo");
      const landingSvg = document.getElementById("landing-vector-logo");
      if (landingImg) {
        if (landingImg.parentElement) {
          landingImg.parentElement.className = "relative w-72 h-56 sm:w-96 sm:h-64 flex items-center justify-center";
        }
        landingImg.src = DOXA_LOGO_EMBEDDED_URI;
        landingImg.classList.remove("hidden");
        if (landingSvg) landingSvg.classList.add("hidden");
        landingImg.className = "w-full h-full object-contain drop-shadow-[0_12px_35px_rgba(212,175,55,0.32)]";
      }

      const enterBtn = document.querySelector("#landing-screen button[onclick='enterApplication()']");
      if (enterBtn) {
        enterBtn.className = "w-full py-3.5 px-6 rounded-2xl bg-indigo-600 text-black font-black text-sm sm:text-base tracking-wider uppercase shadow-2xl flex items-center justify-center gap-3 transition transform active:scale-95";
      }

      const drawerLogoBox = document.querySelector("#side-drawer .w-9.h-9, #side-drawer .w-10.h-10");
      if (drawerLogoBox) {
        drawerLogoBox.className = "w-10 h-10 rounded-xl bg-black border border-amber-500/40 flex items-center justify-center overflow-hidden p-0.5 shadow";
        drawerLogoBox.innerHTML = `<img src="${DOXA_LOGO_EMBEDDED_URI}" alt="DOXA" class="w-full h-full object-contain" />`;
      }

      const themeMeta = document.querySelector("meta[name='theme-color']");
      if (themeMeta) themeMeta.setAttribute("content", "#030305");
    }

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.getRegistrations().then(regs => regs.forEach(r => r.update()));
    }

    injectPadDriveLinkButton();
    applyDoxaLuxuryRebrandingAndCleanup();
  
    // ============================================================================
    // 16. MÓDULO DOXA PARTITURAS (GOOGLE DRIVE + LEITOR TELA CHEIA + OFFLINE)
    // ============================================================================
    let partiturasList = [];
    let partiturasFolderUrl = "https://drive.google.com/drive/folders/1ZPy4Ef1_pRtRPrVFVBdW-sJ1f2NPLfcT?usp=sharing";
    let activePartitura = null;
    let partituraFullscreenActive = false;

    function ensurePartiturasDomAndNav() {
      const mainEl = document.querySelector("main");
      if (mainEl && !document.getElementById("view-partituras")) {
        const sec = document.createElement("section");
        sec.id = "view-partituras";
        sec.className = "hidden space-y-4 pb-20";
        sec.innerHTML = `
          <div class="bg-slate-900 border border-amber-500/40 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-xl">
            <div class="flex items-center gap-3">
              <div class="w-11 h-11 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-300 text-xl">
                <i class="fa-solid fa-file-audio"></i>
              </div>
              <div>
                <h2 class="text-base sm:text-lg font-black text-white tracking-tight">Partituras DOXA</h2>
                <p class="text-xs text-slate-400">Leitura de partituras em PDF ou imagem direto do Google Drive • Suporte a Tela Cheia e Offline</p>
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <a id="btn-open-partituras-drive" href="${partiturasFolderUrl}" target="_blank" class="px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-amber-300 text-xs font-bold flex items-center gap-1.5">
                <i class="fa-brands fa-google-drive"></i><span>Abrir Pasta no Drive</span>
              </a>
              <button type="button" onclick="loadPartiturasFromDrive(true)" class="px-3.5 py-2 rounded-xl bg-amber-500 text-black text-xs font-extrabold flex items-center gap-1.5 shadow">
                <i class="fa-solid fa-arrows-rotate" id="partituras-sync-icon"></i><span>Sincronizar Partituras</span>
              </button>
            </div>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div class="lg:col-span-4 bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3 shadow-lg flex flex-col max-h-[72vh]">
              <div class="flex items-center justify-between">
                <span class="text-xs font-extrabold uppercase tracking-wider text-amber-300">Acervo (<span id="partituras-count">0</span>)</span>
                <select id="partituras-cat-filter" onchange="renderPartiturasList()" class="px-2.5 py-1 bg-slate-800 border border-slate-700 rounded-lg text-[11px] text-white font-semibold max-w-[160px]">
                  <option value="">Todas as Pastas</option>
                </select>
              </div>
              <input type="text" id="partituras-search" oninput="renderPartiturasList()" placeholder="Buscar partitura por nome ou instrumento..." class="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white" />
              <div id="partituras-list" class="flex-1 overflow-y-auto custom-scroll space-y-1.5 pr-1"></div>
            </div>

            <div class="lg:col-span-8 bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3 shadow-lg flex flex-col min-h-[68vh]">
              <div id="partitura-viewer-empty" class="m-auto text-center py-14 space-y-3 text-slate-400">
                <div class="w-14 h-14 rounded-2xl bg-slate-800 border border-slate-700 mx-auto flex items-center justify-center text-2xl text-amber-300">
                  <i class="fa-solid fa-music"></i>
                </div>
                <p class="text-sm font-bold text-white">Selecione uma partitura ao lado para visualizar</p>
                <p class="text-xs text-slate-400">Organize em subpastas no Drive (ex: Teclado, Violino, Metais) para filtrar automaticamente.</p>
              </div>

              <div id="partitura-viewer-wrap" class="hidden flex-1 flex flex-col space-y-3">
                <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
                  <div class="min-w-0">
                    <span id="partitura-active-cat" class="text-[10px] font-extrabold uppercase text-amber-300 block">Geral</span>
                    <h3 id="partitura-active-title" class="text-base font-black text-white truncate">-</h3>
                  </div>
                  <div class="flex flex-wrap items-center gap-1.5">
                    <button type="button" onclick="openPartituraFullscreen()" class="px-3 py-1.5 rounded-xl bg-amber-500 text-black text-xs font-extrabold flex items-center gap-1.5 shadow">
                      <i class="fa-solid fa-expand"></i><span>Tela Cheia</span>
                    </button>
                    <button type="button" id="btn-save-partitura-offline" onclick="saveActivePartituraOffline()" class="px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-amber-300 text-xs font-bold flex items-center gap-1.5">
                      <i class="fa-solid fa-cloud-arrow-down"></i><span>Salvar Offline</span>
                    </button>
                    <a id="btn-download-partitura" href="#" target="_blank" class="px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs font-bold flex items-center gap-1.5">
                      <i class="fa-solid fa-download"></i><span>Baixar</span>
                    </a>
                  </div>
                </div>
                <div id="partitura-preview-container" class="flex-1 w-full min-h-[60vh] bg-black rounded-xl overflow-hidden border border-slate-800"></div>
              </div>
            </div>
          </div>`;
        mainEl.appendChild(sec);
      }

      // Modal Tela Cheia para Estante / Tablet
      if (!document.getElementById("partitura-fullscreen-modal")) {
        const fs = document.createElement("div");
        fs.id = "partitura-fullscreen-modal";
        fs.className = "fixed inset-0 z-50 bg-black hidden flex-col";
        fs.innerHTML = `
          <div class="bg-zinc-950 border-b border-zinc-800 px-4 py-2 flex items-center justify-between gap-2 shrink-0">
            <h3 id="partitura-fs-title" class="text-sm sm:text-base font-black text-white truncate">-</h3>
            <button type="button" onclick="closePartituraFullscreen()" class="px-3.5 py-1.5 rounded-xl bg-zinc-900 border border-amber-500/40 text-white text-xs font-extrabold">✕ Sair Tela Cheia</button>
          </div>
          <div id="partitura-fs-body" class="flex-1 w-full overflow-y-auto custom-scroll bg-black"></div>`;
        document.body.appendChild(fs);
      }

      // Botões de navegação (Topo, Menu Lateral e Barra Mobile)
      const topRef = document.getElementById("tab-pads") || document.getElementById("tab-gdrum") || document.getElementById("tab-vs");
      if (topRef && !document.getElementById("tab-partituras")) {
        const b = document.createElement("button");
        b.id = "tab-partituras";
        b.type = "button";
        b.onclick = () => switchTab("partituras");
        b.className = "px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 text-slate-300 hover:text-white";
        b.innerHTML = `<i class="fa-solid fa-book-open text-amber-400"></i><span>Partituras</span>`;
        topRef.insertAdjacentElement("afterend", b);
      }

      const drawerRef = document.getElementById("drawer-tab-pads") || document.getElementById("drawer-tab-gdrum");
      if (drawerRef && !document.getElementById("drawer-tab-partituras")) {
        const db = document.createElement("button");
        db.id = "drawer-tab-partituras";
        db.type = "button";
        db.onclick = () => { if (typeof closeSideDrawer === "function") closeSideDrawer(); switchTab("partituras"); };
        db.className = "w-full px-3.5 py-2.5 rounded-xl text-left text-sm font-semibold flex items-center justify-between text-slate-300 hover:bg-slate-800";
        db.innerHTML = `<span class="flex items-center gap-3"><i class="fa-solid fa-book-open w-5 text-center text-amber-400"></i><span>Partituras (Drive)</span></span><span id="drawer-badge-partituras" class="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-bold">Novo</span>`;
        drawerRef.insertAdjacentElement("afterend", db);
      }
    }

    async function loadPartiturasFromDrive(forceRefresh = false) {
      ensurePartiturasDomAndNav();
      const icon = document.getElementById("partituras-sync-icon");
      icon?.classList.add("fa-spin");

      try {
        const cached = await dbGet("catalog", "partiturasList_v1");
        if (cached && Array.isArray(cached) && cached.length > 0 && !forceRefresh) {
          partiturasList = cached;
          renderPartiturasCategories();
          renderPartiturasList();
        }
        if (!navigator.onLine || !scriptUrl) return;

        const res = await fetch(`${scriptUrl}?action=listarPartituras&t=${Date.now()}`);
        const data = await res.json();
        if (data && data.status === "ok" && Array.isArray(data.partituras)) {
          partiturasList = data.partituras;
          if (data.folderUrl) {
            partiturasFolderUrl = data.folderUrl;
            const linkBtn = document.getElementById("btn-open-partituras-drive");
            if (linkBtn) linkBtn.href = partiturasFolderUrl;
          }
          await dbPut("catalog", "partiturasList_v1", partiturasList);
          const dbBadge = document.getElementById("drawer-badge-partituras");
          if (dbBadge) dbBadge.textContent = partiturasList.length;
          renderPartiturasCategories();
          renderPartiturasList();
        }
      } catch (e) {} finally {
        icon?.classList.remove("fa-spin");
      }
    }

    function renderPartiturasCategories() {
      const sel = document.getElementById("partituras-cat-filter");
      if (!sel) return;
      const cur = sel.value;
      const cats = Array.from(new Set(partiturasList.map(p => p.categoria || "Geral"))).sort((a, b) => a.localeCompare(b, "pt-BR"));
      sel.innerHTML = `<option value="">Todas as Pastas (${cats.length})</option>` + cats.map(c => `<option value="${c}">${c}</option>`).join("");
      sel.value = cur;
    }

    function renderPartiturasList() {
      const listEl = document.getElementById("partituras-list");
      const countEl = document.getElementById("partituras-count");
      if (!listEl) return;

      const q = (document.getElementById("partituras-search")?.value || "").toLowerCase().trim();
      const cat = document.getElementById("partituras-cat-filter")?.value || "";
      const filtered = partiturasList.filter(p =>
        (!cat || p.categoria === cat) &&
        (!q || p.titulo.toLowerCase().includes(q) || (p.categoria || "").toLowerCase().includes(q))
      );

      if (countEl) countEl.textContent = filtered.length;
      if (filtered.length === 0) {
        listEl.innerHTML = `<div class="text-center py-8 text-xs text-slate-400">Nenhuma partitura encontrada.<br>Adicione arquivos PDF ou imagens na pasta do Drive e clique em <strong>Sincronizar Partituras</strong>.</div>`;
        return;
      }

      listEl.innerHTML = filtered.map(p => {
        const isAct = activePartitura && activePartitura.fileId === p.fileId;
        const hasOff = offlineSavedChordKeys.has("partitura_" + p.fileId);
        const iconCls = p.tipo === "imagem" ? "fa-image" : (p.tipo === "arquivo" ? "fa-file-code" : "fa-file-pdf");
        return `
          <button type="button" onclick="selectPartitura('${p.fileId}')" class="w-full text-left px-3.5 py-2.5 rounded-xl border transition flex items-center justify-between gap-2 ${isAct ? 'bg-amber-500/20 border-amber-400 text-white font-bold' : 'bg-slate-800/70 border-slate-800 text-slate-200 hover:bg-slate-800'}">
            <div class="flex items-center gap-2.5 min-w-0">
              <i class="fa-solid ${iconCls} text-amber-300 shrink-0"></i>
              <div class="min-w-0">
                <span class="text-xs font-bold truncate block">${p.titulo}</span>
                <span class="text-[10px] text-slate-400 block">${p.categoria} • .${p.extensao}${hasOff ? ' • ✓ Offline' : ''}</span>
              </div>
            </div>
            <i class="fa-solid fa-chevron-right text-[10px] text-amber-300"></i>
          </button>`;
      }).join("");
    }

    async function renderPartituraIntoContainer(p, containerEl) {
      if (!p || !containerEl) return;
      const offData = await dbGet("chords", "partitura_" + p.fileId);

      if (offData && offData.base64) {
        if ((offData.mimeType || "").startsWith("image/") || p.tipo === "imagem") {
          containerEl.innerHTML = `<div class="p-3 flex justify-center"><img src="data:${offData.mimeType || 'image/png'};base64,${offData.base64}" class="max-w-full rounded-xl shadow-2xl" /></div>`;
          return;
        }
        if (window.pdfjsLib && (offData.mimeType || "").includes("pdf")) {
          containerEl.innerHTML = `<div class="p-4 text-center text-xs text-amber-300"><i class="fa-solid fa-spinner fa-spin mr-1"></i>Renderizando partitura offline...</div>`;
          try {
            const pdfDoc = await window.pdfjsLib.getDocument({ data: base64ToUint8Array(offData.base64) }).promise;
            containerEl.innerHTML = "";
            for (let pg = 1; pg <= pdfDoc.numPages; pg++) {
              const page = await pdfDoc.getPage(pg);
              const vp = page.getViewport({ scale: 1.65 });
              const canvas = document.createElement("canvas");
              canvas.className = "w-full max-w-4xl mx-auto rounded-lg bg-white shadow mb-3 block";
              canvas.height = vp.height; canvas.width = vp.width;
              containerEl.appendChild(canvas);
              await page.render({ canvasContext: canvas.getContext("2d"), viewport: vp }).promise;
            }
            return;
          } catch (ePdf) {}
        }
      }

      if (p.tipo === "arquivo") {
        containerEl.innerHTML = `<div class="p-10 text-center space-y-3 text-xs text-slate-300"><p>Arquivo de editor de partitura (<strong>.${p.extensao}</strong>).</p><a href="${p.downloadUrl}" target="_blank" class="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 text-black font-extrabold"><i class="fa-solid fa-download"></i>Baixar ${p.nomeArquivo}</a></div>`;
        return;
      }

      containerEl.innerHTML = `<iframe src="${p.previewUrl}" class="w-full h-full min-h-[65vh] border-0 bg-white"></iframe>`;
    }

    async function selectPartitura(fileId) {
      const p = partiturasList.find(x => x.fileId === fileId);
      if (!p) return;
      activePartitura = p;
      renderPartiturasList();

      document.getElementById("partitura-viewer-empty")?.classList.add("hidden");
      document.getElementById("partitura-viewer-wrap")?.classList.remove("hidden");
      document.getElementById("partitura-active-cat").textContent = p.categoria || "Geral";
      document.getElementById("partitura-active-title").textContent = p.titulo;
      const dlBtn = document.getElementById("btn-download-partitura");
      if (dlBtn) dlBtn.href = p.downloadUrl;

      await renderPartituraIntoContainer(p, document.getElementById("partitura-preview-container"));
    }

    async function saveActivePartituraOffline() {
      if (!activePartitura || !navigator.onLine || !scriptUrl) return;
      const btn = document.getElementById("btn-save-partitura-offline");
      const orig = btn ? btn.innerHTML : "";
      if (btn) btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i><span>Salvando...</span>`;
      try {
        const res = await fetch(`${scriptUrl}?action=obterPartituraBase64&fileId=${encodeURIComponent(activePartitura.fileId)}`);
        const data = await res.json();
        if (data && data.status === "ok" && data.base64) {
          await dbPut("chords", "partitura_" + activePartitura.fileId, { base64: data.base64, mimeType: data.mimeType || "application/pdf", titulo: activePartitura.titulo });
          await refreshOfflineKeysCache();
          renderPartiturasList();
          await renderPartituraIntoContainer(activePartitura, document.getElementById("partitura-preview-container"));
        }
      } catch (e) {} finally {
        if (btn) btn.innerHTML = orig;
      }
    }

    async function openPartituraFullscreen() {
      if (!activePartitura) return;
      partituraFullscreenActive = true;
      const modal = document.getElementById("partitura-fullscreen-modal");
      document.getElementById("partitura-fs-title").textContent = `${activePartitura.titulo} (${activePartitura.categoria})`;
      modal.classList.remove("hidden");
      modal.classList.add("flex");
      if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
      await renderPartituraIntoContainer(activePartitura, document.getElementById("partitura-fs-body"));
    }

    function closePartituraFullscreen() {
      partituraFullscreenActive = false;
      const modal = document.getElementById("partitura-fullscreen-modal");
      if (modal) { modal.classList.add("hidden"); modal.classList.remove("flex"); }
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    }

    // Estende switchTab para abrir a aba 'partituras'
    const _prevSwitchTabBeforePartituras = switchTab;
    switchTab = function(tab) {
      ensurePartiturasDomAndNav();
      if (tab === "partituras") {
        ["musicas", "repertorios", "midi", "vs", "pedidos", "relatorios", "gdrum", "pads", "partituras"].forEach(t => {
          document.getElementById(`view-${t}`)?.classList.toggle("hidden", t !== "partituras");
        });
        const pill = document.getElementById("active-tab-pill");
        if (pill) pill.textContent = "Partituras";
        document.getElementById("stage-pro-toolbar")?.classList.add("hidden");
        loadPartiturasFromDrive(false);
        window.scrollTo({ top: 0 });
        return;
      }
      document.getElementById("view-partituras")?.classList.add("hidden");
      _prevSwitchTabBeforePartituras(tab);
    };

    ensurePartiturasDomAndNav();

  
    // ============================================================================
    // 17. REAPER PRO v5.5:
    //     - PRESETS DE SAÍDA (UMC 404 CLICK 3/GUIA 4, SPLIT L/R, MULTICANAL)
    //     - MUTES AUTOMÁTICOS DE BANDA AO VIVO NO .RPP
    //     - MODO MENU AUTOMAÇÕES V4 (1 .RPP POR MÚSICA + TRACK LYRICS + REGIÕES)
    //     - DOWNLOAD DO PAINEL REMOTO DOXA (doxa_reaper_remote.html)
    // ============================================================================
    const DOXA_REAPER_REMOTE_B64 = "PCFET0NUWVBFIGh0bWw+CjxodG1sIGxhbmc9InB0LUJSIj4KPGhlYWQ+CiAgPG1ldGEgY2hhcnNldD0iVVRGLTgiIC8+CiAgPG1ldGEgbmFtZT0idmlld3BvcnQiIGNvbnRlbnQ9IndpZHRoPWRldmljZS13aWR0aCwgaW5pdGlhbC1zY2FsZT0xLjAsIG1heGltdW0tc2NhbGU9MS4wLCB1c2VyLXNjYWxhYmxlPW5vIiAvPgogIDxtZXRhIG5hbWU9InRoZW1lLWNvbG9yIiBjb250ZW50PSIjMDAwMDAwIiAvPgogIDxtZXRhIG5hbWU9Im1vYmlsZS13ZWItYXBwLWNhcGFibGUiIGNvbnRlbnQ9InllcyIgLz4KICA8bWV0YSBuYW1lPSJhcHBsZS1tb2JpbGUtd2ViLWFwcC1jYXBhYmxlIiBjb250ZW50PSJ5ZXMiIC8+CiAgPG1ldGEgbmFtZT0iYXBwbGUtbW9iaWxlLXdlYi1hcHAtc3RhdHVzLWJhci1zdHlsZSIgY29udGVudD0iYmxhY2stdHJhbnNsdWNlbnQiIC8+CiAgPG1ldGEgbmFtZT0iYXBwbGUtbW9iaWxlLXdlYi1hcHAtdGl0bGUiIGNvbnRlbnQ9IkRPWEEgUmVtb3RlIiAvPgogIDx0aXRsZT5ET1hBIOKAlCBDb250cm9sZSBSZW1vdG8gUkVBUEVSIHYyLjc8L3RpdGxlPgogIDxzdHlsZT4KICAgIDpyb290IHsKICAgICAgLS1iZzogIzAwMDAwMDsKICAgICAgLS1jYXJkOiAjMGEwYTBkOwogICAgICAtLWVsZXZhdGVkOiAjMTIxMjE3OwogICAgICAtLWdvbGQtYnJpZ2h0OiAjZThjODcyOwogICAgICAtLWdvbGQ6ICNjOWE0NDk7CiAgICAgIC0tZ29sZC1kZWVwOiAjOGY2ZjI0OwogICAgICAtLWdvbGQtYm9yZGVyOiByZ2JhKDIwMSwgMTY0LCA3MywgMC4zMik7CiAgICAgIC0tZ29sZC1zb2Z0OiByZ2JhKDIwMSwgMTY0LCA3MywgMC4xNCk7CiAgICAgIC0td2hpdGU6ICNmZmZmZmY7CiAgICAgIC0tc2lsdmVyOiAjYTFhMWFhOwogICAgfQogICAgKiB7IGJveC1zaXppbmc6IGJvcmRlci1ib3g7IC13ZWJraXQtdGFwLWhpZ2hsaWdodC1jb2xvcjogdHJhbnNwYXJlbnQ7IHVzZXItc2VsZWN0OiBub25lOyB9CiAgICBodG1sLCBib2R5IHsKICAgICAgbWFyZ2luOiAwOyBwYWRkaW5nOiAwOyBiYWNrZ3JvdW5kOiB2YXIoLS1iZyk7IGNvbG9yOiB2YXIoLS13aGl0ZSk7CiAgICAgIGZvbnQtZmFtaWx5OiAtYXBwbGUtc3lzdGVtLCBCbGlua01hY1N5c3RlbUZvbnQsICJTZWdvZSBVSSIsIFJvYm90bywgSW50ZXIsIHNhbnMtc2VyaWY7CiAgICAgIG1pbi1oZWlnaHQ6IDEwMHZoOwogICAgfQogICAgaGVhZGVyIHsKICAgICAgcG9zaXRpb246IHN0aWNreTsgdG9wOiAwOyB6LWluZGV4OiAyMDsKICAgICAgYmFja2dyb3VuZDogcmdiYSgwLCAwLCAwLCAwLjk0KTsgYmFja2Ryb3AtZmlsdGVyOiBibHVyKDEwcHgpOwogICAgICBib3JkZXItYm90dG9tOiAxcHggc29saWQgdmFyKC0tZ29sZC1ib3JkZXIpOwogICAgICBwYWRkaW5nOiAxMnB4IDE2cHg7IGRpc3BsYXk6IGZsZXg7IGFsaWduLWl0ZW1zOiBjZW50ZXI7IGp1c3RpZnktY29udGVudDogc3BhY2UtYmV0d2VlbjsgZ2FwOiAxMnB4OwogICAgfQogICAgLmJyYW5kIHsgZGlzcGxheTogZmxleDsgYWxpZ24taXRlbXM6IGNlbnRlcjsgZ2FwOiAxMHB4OyB9CiAgICAuYnJhbmQtYmFkZ2UgewogICAgICB3aWR0aDogMzZweDsgaGVpZ2h0OiAzNnB4OyBib3JkZXItcmFkaXVzOiAxMHB4OwogICAgICBiYWNrZ3JvdW5kOiBsaW5lYXItZ3JhZGllbnQoMTM1ZGVnLCAjZWJkMTg5LCAjYzlhNDQ5LCAjOTY3MzIwKTsKICAgICAgY29sb3I6ICMwMDA7IGZvbnQtd2VpZ2h0OiA5MDA7IGZvbnQtc2l6ZTogMTRweDsKICAgICAgZGlzcGxheTogZmxleDsgYWxpZ24taXRlbXM6IGNlbnRlcjsganVzdGlmeS1jb250ZW50OiBjZW50ZXI7IGxldHRlci1zcGFjaW5nOiAwLjVweDsKICAgIH0KICAgIC5icmFuZC10aXRsZSB7IGZvbnQtd2VpZ2h0OiA5MDA7IGZvbnQtc2l6ZTogMTZweDsgbGV0dGVyLXNwYWNpbmc6IDEuNXB4OyB9CiAgICAuYnJhbmQtc3ViIHsgZm9udC1zaXplOiAxMHB4OyBjb2xvcjogdmFyKC0tZ29sZC1icmlnaHQpOyB0ZXh0LXRyYW5zZm9ybTogdXBwZXJjYXNlOyBsZXR0ZXItc3BhY2luZzogMXB4OyB9CiAgICAuc3RhdHVzLXBpbGwgewogICAgICBmb250LXNpemU6IDExcHg7IGZvbnQtd2VpZ2h0OiA4MDA7IHBhZGRpbmc6IDZweCAxMnB4OyBib3JkZXItcmFkaXVzOiA5OTlweDsKICAgICAgYmFja2dyb3VuZDogdmFyKC0tZWxldmF0ZWQpOyBib3JkZXI6IDFweCBzb2xpZCB2YXIoLS1nb2xkLWJvcmRlcik7IGNvbG9yOiB2YXIoLS1nb2xkLWJyaWdodCk7CiAgICAgIGRpc3BsYXk6IGZsZXg7IGFsaWduLWl0ZW1zOiBjZW50ZXI7IGdhcDogNnB4OwogICAgfQogICAgLmRvdCB7IHdpZHRoOiA4cHg7IGhlaWdodDogOHB4OyBib3JkZXItcmFkaXVzOiA1MCU7IGJhY2tncm91bmQ6IHZhcigtLWdvbGQtYnJpZ2h0KTsgfQogICAgLmRvdC5vZmZsaW5lIHsgYmFja2dyb3VuZDogIzUyNTI1YjsgfQogICAgLmRvdC5wbGF5aW5nIHsgYm94LXNoYWRvdzogMCAwIDEwcHggdmFyKC0tZ29sZC1icmlnaHQpOyB9CgogICAgbWFpbiB7IG1heC13aWR0aDogMTEwMHB4OyBtYXJnaW46IDAgYXV0bzsgcGFkZGluZzogMTRweDsgZGlzcGxheTogZ3JpZDsgZ2FwOiAxNHB4OyBwYWRkaW5nLWJvdHRvbTogNDRweDsgfQogICAgLmNhcmQgewogICAgICBiYWNrZ3JvdW5kOiB2YXIoLS1jYXJkKTsgYm9yZGVyOiAxcHggc29saWQgdmFyKC0tZ29sZC1ib3JkZXIpOwogICAgICBib3JkZXItcmFkaXVzOiAxNnB4OyBwYWRkaW5nOiAxNHB4OyBib3gtc2hhZG93OiAwIDEwcHggMzBweCByZ2JhKDAsMCwwLDAuOCk7CiAgICB9CiAgICAuY2FyZC1oZWFkZXIgewogICAgICBkaXNwbGF5OiBmbGV4OyBhbGlnbi1pdGVtczogY2VudGVyOyBqdXN0aWZ5LWNvbnRlbnQ6IHNwYWNlLWJldHdlZW47IGdhcDogOHB4OyBmbGV4LXdyYXA6IHdyYXA7CiAgICAgIG1hcmdpbi1ib3R0b206IDEycHg7IHBhZGRpbmctYm90dG9tOiA4cHg7IGJvcmRlci1ib3R0b206IDFweCBzb2xpZCByZ2JhKDI1NSwyNTUsMjU1LDAuMDgpOwogICAgfQogICAgLmNhcmQtdGl0bGUgewogICAgICBmb250LXNpemU6IDExcHg7IGZvbnQtd2VpZ2h0OiA4MDA7IHRleHQtdHJhbnNmb3JtOiB1cHBlcmNhc2U7IGxldHRlci1zcGFjaW5nOiAxLjJweDsKICAgICAgY29sb3I6IHZhcigtLWdvbGQtYnJpZ2h0KTsKICAgIH0KICAgIC5jbG9jay1kaXNwbGF5IHsKICAgICAgZm9udC1mYW1pbHk6IHVpLW1vbm9zcGFjZSwgU0ZNb25vLVJlZ3VsYXIsIE1lbmxvLCBtb25vc3BhY2U7CiAgICAgIGZvbnQtc2l6ZTogMjRweDsgZm9udC13ZWlnaHQ6IDkwMDsgY29sb3I6IHZhcigtLXdoaXRlKTsgbGV0dGVyLXNwYWNpbmc6IDFweDsKICAgIH0KICAgIC5iZWF0LWRpc3BsYXkgewogICAgICBmb250LWZhbWlseTogdWktbW9ub3NwYWNlLCBtb25vc3BhY2U7IGZvbnQtc2l6ZTogMTJweDsgY29sb3I6IHZhcigtLWdvbGQtYnJpZ2h0KTsKICAgICAgYmFja2dyb3VuZDogdmFyKC0tZ29sZC1zb2Z0KTsgYm9yZGVyOiAxcHggc29saWQgdmFyKC0tZ29sZC1ib3JkZXIpOwogICAgICBwYWRkaW5nOiA0cHggMTBweDsgYm9yZGVyLXJhZGl1czogOHB4OyBmb250LXdlaWdodDogNzAwOwogICAgfQoKICAgIC8qIEJ1dHRvbnMgKi8KICAgIC5idG4gewogICAgICBib3JkZXI6IDFweCBzb2xpZCByZ2JhKDI1NSwyNTUsMjU1LDAuMTQpOyBib3JkZXItcmFkaXVzOiAxMnB4OwogICAgICBiYWNrZ3JvdW5kOiB2YXIoLS1lbGV2YXRlZCk7IGNvbG9yOiB2YXIoLS13aGl0ZSk7CiAgICAgIGZvbnQtd2VpZ2h0OiA4MDA7IGZvbnQtc2l6ZTogMTJweDsgcGFkZGluZzogMTNweCAxMHB4OwogICAgICBjdXJzb3I6IHBvaW50ZXI7IHRyYW5zaXRpb246IHRyYW5zZm9ybSAwLjA4cyBlYXNlLCBiYWNrZ3JvdW5kIDAuMTVzIGVhc2U7CiAgICAgIGRpc3BsYXk6IGZsZXg7IGFsaWduLWl0ZW1zOiBjZW50ZXI7IGp1c3RpZnktY29udGVudDogY2VudGVyOyBnYXA6IDZweDsKICAgIH0KICAgIC5idG46YWN0aXZlIHsgdHJhbnNmb3JtOiBzY2FsZSgwLjk3KTsgfQogICAgLmJ0bi1nb2xkIHsKICAgICAgYmFja2dyb3VuZDogbGluZWFyLWdyYWRpZW50KDEzNWRlZywgI2ViZDE4OSAwJSwgI2M5YTQ0OSA1MiUsICM5NjczMjAgMTAwJSk7CiAgICAgIGNvbG9yOiAjMDAwMDAwOyBib3JkZXI6IDFweCBzb2xpZCByZ2JhKDI1NSwgMjQwLCAxOTAsIDAuNTUpOwogICAgICBib3gtc2hhZG93OiAwIDRweCAxOHB4IHJnYmEoMjAxLCAxNjQsIDczLCAwLjI1KTsKICAgIH0KICAgIC5idG4tYWN0aXZlIHsKICAgICAgYmFja2dyb3VuZDogdmFyKC0tZ29sZC1zb2Z0KTsgYm9yZGVyLWNvbG9yOiB2YXIoLS1nb2xkLWJyaWdodCk7IGNvbG9yOiB2YXIoLS1nb2xkLWJyaWdodCk7CiAgICAgIGJveC1zaGFkb3c6IDAgMCAxMnB4IHJnYmEoMjAxLCAxNjQsIDczLCAwLjIyKTsKICAgIH0KICAgIC50cmFuc3BvcnQtZ3JpZCB7IGRpc3BsYXk6IGdyaWQ7IGdyaWQtdGVtcGxhdGUtY29sdW1uczogcmVwZWF0KGF1dG8tZml0LCBtaW5tYXgoMTI1cHgsIDFmcikpOyBnYXA6IDhweDsgfQogICAgQG1lZGlhIChtYXgtd2lkdGg6IDY0MHB4KSB7IC50cmFuc3BvcnQtZ3JpZCB7IGdyaWQtdGVtcGxhdGUtY29sdW1uczogcmVwZWF0KDIsIDFmcik7IH0gfQoKICAgIC8qIFBsYXlsaXN0ICYgSG9seXJpY3MgKi8KICAgIC5wbGF5bGlzdC1uYXYgeyBkaXNwbGF5OiBmbGV4OyBnYXA6IDhweDsgbWFyZ2luLWJvdHRvbTogMTBweDsgfQogICAgLnBsYXlsaXN0LW5hdiAuYnRuIHsgZmxleDogMTsgcGFkZGluZzogMTBweDsgfQogICAgLnBsYXlsaXN0LWxpc3QgeyBkaXNwbGF5OiBncmlkOyBncmlkLXRlbXBsYXRlLWNvbHVtbnM6IHJlcGVhdChhdXRvLWZpbGwsIG1pbm1heCgyMTBweCwgMWZyKSk7IGdhcDogOHB4OyB9CiAgICAucGxheWxpc3QtaXRlbSB7CiAgICAgIHBhZGRpbmc6IDExcHggMTJweDsgYm9yZGVyLXJhZGl1czogMTJweDsgdGV4dC1hbGlnbjogbGVmdDsgY3Vyc29yOiBwb2ludGVyOwogICAgICBiYWNrZ3JvdW5kOiB2YXIoLS1lbGV2YXRlZCk7IGJvcmRlcjogMXB4IHNvbGlkIHJnYmEoMjU1LDI1NSwyNTUsMC4xMCk7IGNvbG9yOiB2YXIoLS13aGl0ZSk7CiAgICAgIGRpc3BsYXk6IGZsZXg7IGFsaWduLWl0ZW1zOiBjZW50ZXI7IGdhcDogMTBweDsgZm9udC1zaXplOiAxMnB4OyBmb250LXdlaWdodDogNzAwOwogICAgfQogICAgLnBsYXlsaXN0LWl0ZW0uYWN0aXZlIHsKICAgICAgYmFja2dyb3VuZDogbGluZWFyLWdyYWRpZW50KDEzNWRlZywgI2ViZDE4OSAwJSwgI2M5YTQ0OSA2MCUsICM5NjczMjAgMTAwJSk7CiAgICAgIGNvbG9yOiAjMDAwOyBib3JkZXItY29sb3I6ICNmZmY7IGZvbnQtd2VpZ2h0OiA5MDA7CiAgICB9CiAgICAucGxheWxpc3QtaWR4IHsKICAgICAgd2lkdGg6IDI0cHg7IGhlaWdodDogMjRweDsgYm9yZGVyLXJhZGl1czogN3B4OyBmb250LXNpemU6IDExcHg7IGZvbnQtd2VpZ2h0OiA5MDA7CiAgICAgIGJhY2tncm91bmQ6IHJnYmEoMjU1LDI1NSwyNTUsMC4wOCk7IGNvbG9yOiB2YXIoLS1nb2xkLWJyaWdodCk7CiAgICAgIGRpc3BsYXk6IGZsZXg7IGFsaWduLWl0ZW1zOiBjZW50ZXI7IGp1c3RpZnktY29udGVudDogY2VudGVyOyBmbGV4LXNocmluazogMDsKICAgIH0KICAgIC5wbGF5bGlzdC1pdGVtLmFjdGl2ZSAucGxheWxpc3QtaWR4IHsgYmFja2dyb3VuZDogcmdiYSgwLDAsMCwwLjIyKTsgY29sb3I6ICMwMDA7IH0KICAgIC5wbGF5bGlzdC1oaW50IHsgZm9udC1zaXplOiAxMHB4OyBjb2xvcjogdmFyKC0tc2lsdmVyKTsgbWFyZ2luLXRvcDogOHB4OyB9CgogICAgLmhvbHlyaWNzLWdyaWQgeyBkaXNwbGF5OiBncmlkOyBncmlkLXRlbXBsYXRlLWNvbHVtbnM6IHJlcGVhdCg0LCAxZnIpOyBnYXA6IDhweDsgbWFyZ2luLWJvdHRvbTogMTBweDsgfQogICAgQG1lZGlhIChtYXgtd2lkdGg6IDYwMHB4KSB7IC5ob2x5cmljcy1ncmlkIHsgZ3JpZC10ZW1wbGF0ZS1jb2x1bW5zOiByZXBlYXQoMiwgMWZyKTsgfSB9CiAgICAuaG9seXJpY3MtY2ZnIHsKICAgICAgZGlzcGxheTogbm9uZTsgZ3JpZC10ZW1wbGF0ZS1jb2x1bW5zOiByZXBlYXQoYXV0by1maWxsLCBtaW5tYXgoMTUwcHgsIDFmcikpOyBnYXA6IDhweDsKICAgICAgYmFja2dyb3VuZDogdmFyKC0tZWxldmF0ZWQpOyBib3JkZXI6IDFweCBzb2xpZCB2YXIoLS1nb2xkLWJvcmRlcik7IGJvcmRlci1yYWRpdXM6IDEycHg7CiAgICAgIHBhZGRpbmc6IDEwcHg7IG1hcmdpbi10b3A6IDhweDsgZm9udC1zaXplOiAxMXB4OwogICAgfQogICAgLmhvbHlyaWNzLWNmZy5vcGVuIHsgZGlzcGxheTogZ3JpZDsgfQogICAgLmNmZy1maWVsZCB7IGRpc3BsYXk6IGZsZXg7IGZsZXgtZGlyZWN0aW9uOiBjb2x1bW47IGdhcDogNHB4OyBjb2xvcjogdmFyKC0tc2lsdmVyKTsgZm9udC13ZWlnaHQ6IDcwMDsgfQogICAgLmNmZy1maWVsZCBpbnB1dCB7CiAgICAgIGJhY2tncm91bmQ6ICMwNTA1MDc7IGJvcmRlcjogMXB4IHNvbGlkIHJnYmEoMjU1LDI1NSwyNTUsMC4xOCk7IGJvcmRlci1yYWRpdXM6IDhweDsKICAgICAgY29sb3I6IHZhcigtLWdvbGQtYnJpZ2h0KTsgcGFkZGluZzogNnB4IDhweDsgZm9udC13ZWlnaHQ6IDgwMDsgZm9udC1zaXplOiAxMnB4OyB3aWR0aDogMTAwJTsKICAgIH0KICAgIC5taWRpLXRvYXN0IHsKICAgICAgZm9udC1zaXplOiAxMXB4OyBmb250LXdlaWdodDogODAwOyBjb2xvcjogdmFyKC0tZ29sZC1icmlnaHQpOwogICAgICBiYWNrZ3JvdW5kOiB2YXIoLS1nb2xkLXNvZnQpOyBib3JkZXI6IDFweCBzb2xpZCB2YXIoLS1nb2xkLWJvcmRlcik7CiAgICAgIHBhZGRpbmc6IDRweCAxMHB4OyBib3JkZXItcmFkaXVzOiA4cHg7IGRpc3BsYXk6IG5vbmU7CiAgICB9CgogICAgLyogUmVnaW9ucyAqLwogICAgLnJlZ2lvbi1oZXJvIHsgZGlzcGxheTogZ3JpZDsgZ3JpZC10ZW1wbGF0ZS1jb2x1bW5zOiAxZnIgMS42ZnIgMWZyOyBnYXA6IDEwcHg7IG1hcmdpbi1ib3R0b206IDEycHg7IH0KICAgIEBtZWRpYSAobWF4LXdpZHRoOiA2MDBweCkgeyAucmVnaW9uLWhlcm8geyBncmlkLXRlbXBsYXRlLWNvbHVtbnM6IDFmcjsgfSB9CiAgICAucmVnaW9uLWJveCB7CiAgICAgIGJhY2tncm91bmQ6IHZhcigtLWVsZXZhdGVkKTsgYm9yZGVyOiAxcHggc29saWQgcmdiYSgyNTUsMjU1LDI1NSwwLjEwKTsKICAgICAgYm9yZGVyLXJhZGl1czogMTJweDsgcGFkZGluZzogMTJweDsgdGV4dC1hbGlnbjogY2VudGVyOyBjdXJzb3I6IHBvaW50ZXI7CiAgICB9CiAgICAucmVnaW9uLWJveC5jdXJyZW50IHsgYmFja2dyb3VuZDogdmFyKC0tZ29sZC1zb2Z0KTsgYm9yZGVyOiAycHggc29saWQgdmFyKC0tZ29sZC1icmlnaHQpOyB9CiAgICAucmVnaW9uLWxhYmVsIHsgZm9udC1zaXplOiAxMHB4OyB0ZXh0LXRyYW5zZm9ybTogdXBwZXJjYXNlOyBsZXR0ZXItc3BhY2luZzogMXB4OyBjb2xvcjogdmFyKC0tc2lsdmVyKTsgZGlzcGxheTogYmxvY2s7IH0KICAgIC5yZWdpb24tbmFtZSB7IGZvbnQtc2l6ZTogMTVweDsgZm9udC13ZWlnaHQ6IDkwMDsgY29sb3I6IHZhcigtLXdoaXRlKTsgbWFyZ2luLXRvcDogNHB4OyBkaXNwbGF5OiBibG9jazsgd29yZC1icmVhazogYnJlYWstd29yZDsgfQogICAgLnJlZ2lvbi1ib3guY3VycmVudCAucmVnaW9uLW5hbWUgeyBjb2xvcjogdmFyKC0tZ29sZC1icmlnaHQpOyB9CiAgICAucHJvZ3Jlc3Mtd3JhcCB7CiAgICAgIHdpZHRoOiAxMDAlOyBoZWlnaHQ6IDhweDsgYmFja2dyb3VuZDogdmFyKC0tZWxldmF0ZWQpOyBib3JkZXItcmFkaXVzOiA5OTlweDsKICAgICAgb3ZlcmZsb3c6IGhpZGRlbjsgYm9yZGVyOiAxcHggc29saWQgcmdiYSgyNTUsMjU1LDI1NSwwLjA4KTsgbWFyZ2luLWJvdHRvbTogMTJweDsKICAgIH0KICAgIC5wcm9ncmVzcy1maWxsIHsgaGVpZ2h0OiAxMDAlOyB3aWR0aDogMCU7IGJhY2tncm91bmQ6IGxpbmVhci1ncmFkaWVudCg5MGRlZywgI2M5YTQ0OSwgI2ViZDE4OSk7IHRyYW5zaXRpb246IHdpZHRoIDAuMTVzIGxpbmVhcjsgfQogICAgLnJlZ2lvbi1waWxscyB7IGRpc3BsYXk6IGZsZXg7IGZsZXgtd3JhcDogd3JhcDsgZ2FwOiA4cHg7IH0KICAgIC5yZWdpb24tcGlsbCB7CiAgICAgIHBhZGRpbmc6IDhweCAxMnB4OyBib3JkZXItcmFkaXVzOiAxMHB4OyBmb250LXNpemU6IDEycHg7IGZvbnQtd2VpZ2h0OiA3MDA7CiAgICAgIGJhY2tncm91bmQ6IHZhcigtLWVsZXZhdGVkKTsgYm9yZGVyOiAxcHggc29saWQgcmdiYSgyNTUsMjU1LDI1NSwwLjEwKTsgY29sb3I6IHZhcigtLXdoaXRlKTsgY3Vyc29yOiBwb2ludGVyOwogICAgfQogICAgLnJlZ2lvbi1waWxsLmFjdGl2ZSB7CiAgICAgIGJhY2tncm91bmQ6IGxpbmVhci1ncmFkaWVudCgxMzVkZWcsICNlYmQxODksICNjOWE0NDkpOyBjb2xvcjogIzAwMDsgYm9yZGVyLWNvbG9yOiAjZmZmOyBmb250LXdlaWdodDogOTAwOwogICAgfQoKICAgIC8qIFF1aWNrIEJhbmQgTXV0ZXMgJiBWb2ljZXMgT25seSAqLwogICAgLnZvaWNlLW9ubHktYmFyIHsKICAgICAgZGlzcGxheTogZmxleDsgZmxleC13cmFwOiB3cmFwOyBhbGlnbi1pdGVtczogY2VudGVyOyBqdXN0aWZ5LWNvbnRlbnQ6IHNwYWNlLWJldHdlZW47IGdhcDogMTBweDsKICAgICAgYmFja2dyb3VuZDogdmFyKC0tZWxldmF0ZWQpOyBib3JkZXI6IDFweCBzb2xpZCB2YXIoLS1nb2xkLWJvcmRlcik7IGJvcmRlci1yYWRpdXM6IDEycHg7CiAgICAgIHBhZGRpbmc6IDEwcHggMTJweDsgbWFyZ2luLWJvdHRvbTogMTBweDsKICAgIH0KICAgIC52b2ljZS1vbmx5LWNoZWNrIHsKICAgICAgZGlzcGxheTogZmxleDsgYWxpZ24taXRlbXM6IGNlbnRlcjsgZ2FwOiA2cHg7IGZvbnQtc2l6ZTogMTFweDsgY29sb3I6IHZhcigtLXNpbHZlcik7IGZvbnQtd2VpZ2h0OiA3MDA7IGN1cnNvcjogcG9pbnRlcjsKICAgIH0KICAgIC5xdWljay1ncmlkIHsgZGlzcGxheTogZ3JpZDsgZ3JpZC10ZW1wbGF0ZS1jb2x1bW5zOiByZXBlYXQoYXV0by1maWxsLCBtaW5tYXgoMTMwcHgsIDFmcikpOyBnYXA6IDhweDsgfQogICAgLnF1aWNrLWJ0biB7CiAgICAgIHBhZGRpbmc6IDEwcHg7IGJvcmRlci1yYWRpdXM6IDEwcHg7IGZvbnQtc2l6ZTogMTFweDsgZm9udC13ZWlnaHQ6IDgwMDsgdGV4dC10cmFuc2Zvcm06IHVwcGVyY2FzZTsKICAgICAgYmFja2dyb3VuZDogdmFyKC0tZWxldmF0ZWQpOyBib3JkZXI6IDFweCBzb2xpZCB2YXIoLS1nb2xkLWJvcmRlcik7IGNvbG9yOiB2YXIoLS13aGl0ZSk7IGN1cnNvcjogcG9pbnRlcjsKICAgICAgZGlzcGxheTogZmxleDsgZmxleC1kaXJlY3Rpb246IGNvbHVtbjsgYWxpZ24taXRlbXM6IGNlbnRlcjsgZ2FwOiA0cHg7CiAgICB9CiAgICAucXVpY2stYnRuLm11dGVkIHsgb3BhY2l0eTogMC40NTsgYm9yZGVyLWNvbG9yOiByZ2JhKDI1NSwyNTUsMjU1LDAuMTIpOyBjb2xvcjogdmFyKC0tc2lsdmVyKTsgdGV4dC1kZWNvcmF0aW9uOiBsaW5lLXRocm91Z2g7IH0KICAgIC5xdWljay1zdWIgeyBmb250LXNpemU6IDlweDsgY29sb3I6IHZhcigtLWdvbGQtYnJpZ2h0KTsgfQoKICAgIC8qIE1peGVyICovCiAgICAudHJhY2stcm93IHsKICAgICAgYmFja2dyb3VuZDogdmFyKC0tZWxldmF0ZWQpOyBib3JkZXI6IDFweCBzb2xpZCByZ2JhKDI1NSwyNTUsMjU1LDAuMDgpOwogICAgICBib3JkZXItbGVmdDogNHB4IHNvbGlkIHZhcigtLWdvbGQpOyBib3JkZXItcmFkaXVzOiAxMnB4OyBwYWRkaW5nOiAxMHB4IDEycHg7CiAgICAgIG1hcmdpbi1ib3R0b206IDhweDsgZGlzcGxheTogZmxleDsgZmxleC1kaXJlY3Rpb246IGNvbHVtbjsgZ2FwOiA4cHg7CiAgICB9CiAgICAudHJhY2stcm93LmZvbGRlciB7CiAgICAgIGJhY2tncm91bmQ6IHJnYmEoMjAxLCAxNjQsIDczLCAwLjA4KTsgYm9yZGVyLWNvbG9yOiB2YXIoLS1nb2xkLWJvcmRlcik7IGJvcmRlci1sZWZ0LXdpZHRoOiA1cHg7CiAgICB9CiAgICAudHJhY2stdG9wIHsgZGlzcGxheTogZmxleDsgYWxpZ24taXRlbXM6IGNlbnRlcjsganVzdGlmeS1jb250ZW50OiBzcGFjZS1iZXR3ZWVuOyBnYXA6IDhweDsgZmxleC13cmFwOiB3cmFwOyB9CiAgICAudHJhY2stdGl0bGUgeyBmb250LXNpemU6IDEzcHg7IGZvbnQtd2VpZ2h0OiA4MDA7IGNvbG9yOiB2YXIoLS13aGl0ZSk7IG92ZXJmbG93OiBoaWRkZW47IHRleHQtb3ZlcmZsb3c6IGVsbGlwc2lzOyB3aGl0ZS1zcGFjZTogbm93cmFwOyBmbGV4OiAxOyBtaW4td2lkdGg6IDEyMHB4OyB9CiAgICAudHJhY2stbnVtIHsgZm9udC1zaXplOiAxMXB4OyBjb2xvcjogdmFyKC0tZ29sZC1icmlnaHQpOyBmb250LXdlaWdodDogODAwOyBtYXJnaW4tcmlnaHQ6IDZweDsgfQogICAgLnRyYWNrLWNvbnRyb2xzIHsgZGlzcGxheTogZmxleDsgYWxpZ24taXRlbXM6IGNlbnRlcjsgZ2FwOiA2cHg7IGZsZXgtd3JhcDogd3JhcDsgfQogICAgLnBhbi1ncm91cCB7CiAgICAgIGRpc3BsYXk6IGlubGluZS1mbGV4OyBiYWNrZ3JvdW5kOiAjMDUwNTA3OyBib3JkZXI6IDFweCBzb2xpZCByZ2JhKDI1NSwyNTUsMjU1LDAuMTQpOwogICAgICBib3JkZXItcmFkaXVzOiA4cHg7IHBhZGRpbmc6IDJweDsgZ2FwOiAycHg7CiAgICB9CiAgICAucGFuLWJ0biB7CiAgICAgIHdpZHRoOiAyOHB4OyBoZWlnaHQ6IDI2cHg7IGJvcmRlcjogbm9uZTsgYm9yZGVyLXJhZGl1czogNnB4OyBmb250LXNpemU6IDExcHg7IGZvbnQtd2VpZ2h0OiA5MDA7CiAgICAgIGJhY2tncm91bmQ6IHRyYW5zcGFyZW50OyBjb2xvcjogdmFyKC0tc2lsdmVyKTsgY3Vyc29yOiBwb2ludGVyOwogICAgfQogICAgLnBhbi1idG4uYWN0aXZlIHsgYmFja2dyb3VuZDogdmFyKC0tZ29sZC1icmlnaHQpOyBjb2xvcjogIzAwMDsgfQogICAgLm1pbmktYnRuIHsKICAgICAgbWluLXdpZHRoOiA0NHB4OyBoZWlnaHQ6IDMwcHg7IHBhZGRpbmc6IDAgMTBweDsgYm9yZGVyLXJhZGl1czogOHB4OyBmb250LXNpemU6IDExcHg7IGZvbnQtd2VpZ2h0OiA5MDA7CiAgICAgIGJhY2tncm91bmQ6ICMwNTA1MDc7IGJvcmRlcjogMXB4IHNvbGlkIHJnYmEoMjU1LDI1NSwyNTUsMC4xNSk7IGNvbG9yOiB2YXIoLS1zaWx2ZXIpOyBjdXJzb3I6IHBvaW50ZXI7CiAgICB9CiAgICAubWluaS1idG4uc29sby1vbiB7IGJhY2tncm91bmQ6IHZhcigtLWdvbGQtYnJpZ2h0KTsgY29sb3I6ICMwMDA7IGJvcmRlci1jb2xvcjogI2ZmZjsgfQogICAgLm1pbmktYnRuLm11dGUtb24geyBiYWNrZ3JvdW5kOiAjMjcyNzJhOyBjb2xvcjogdmFyKC0tZ29sZC1icmlnaHQpOyBib3JkZXItY29sb3I6IHZhcigtLWdvbGQtYnJpZ2h0KTsgfQogICAgLnZvbC1yb3cgeyBkaXNwbGF5OiBmbGV4OyBhbGlnbi1pdGVtczogY2VudGVyOyBnYXA6IDEwcHg7IHBvc2l0aW9uOiByZWxhdGl2ZTsgfQogICAgLnZvbC1zbGlkZXItd3JhcCB7IHBvc2l0aW9uOiByZWxhdGl2ZTsgZmxleDogMTsgZGlzcGxheTogZmxleDsgYWxpZ24taXRlbXM6IGNlbnRlcjsgfQogICAgLnZvbC16ZXJvLW1hcmsgewogICAgICBwb3NpdGlvbjogYWJzb2x1dGU7IGxlZnQ6IDcwLjglOyB0b3A6IDJweDsgYm90dG9tOiAycHg7IHdpZHRoOiAycHg7CiAgICAgIGJhY2tncm91bmQ6IHJnYmEoMjMyLCAyMDAsIDExNCwgMC41NSk7IHBvaW50ZXItZXZlbnRzOiBub25lOyBib3JkZXItcmFkaXVzOiAycHg7CiAgICB9CiAgICAudm9sLXNsaWRlciB7IGZsZXg6IDE7IHdpZHRoOiAxMDAlOyBhY2NlbnQtY29sb3I6IHZhcigtLWdvbGQpOyBoZWlnaHQ6IDIycHg7IGN1cnNvcjogcG9pbnRlcjsgdG91Y2gtYWN0aW9uOiBub25lOyBwb3NpdGlvbjogcmVsYXRpdmU7IHotaW5kZXg6IDI7IH0KICAgIC52b2wtZGIgewogICAgICB3aWR0aDogNjhweDsgdGV4dC1hbGlnbjogcmlnaHQ7IGZvbnQtZmFtaWx5OiBtb25vc3BhY2U7IGZvbnQtc2l6ZTogMTFweDsgY29sb3I6IHZhcigtLWdvbGQtYnJpZ2h0KTsKICAgICAgYmFja2dyb3VuZDogIzA1MDUwNzsgYm9yZGVyOiAxcHggc29saWQgcmdiYSgyNTUsMjU1LDI1NSwwLjEyKTsgYm9yZGVyLXJhZGl1czogNnB4OwogICAgICBwYWRkaW5nOiA0cHggNnB4OyBjdXJzb3I6IHBvaW50ZXI7IGZvbnQtd2VpZ2h0OiA4MDA7CiAgICB9CgogICAgLyogTGl2ZSBMeXJpY3MgVGVsZXByb21wdGVyICovCiAgICAubHlyaWNzLWJveCB7CiAgICAgIGJhY2tncm91bmQ6ICMwNTA1MDc7IGJvcmRlcjogMXB4IHNvbGlkIHZhcigtLWdvbGQtYm9yZGVyKTsgYm9yZGVyLXJhZGl1czogMTRweDsKICAgICAgcGFkZGluZzogMThweCAxNnB4OyB0ZXh0LWFsaWduOiBjZW50ZXI7IG1pbi1oZWlnaHQ6IDExMnB4OwogICAgICBkaXNwbGF5OiBmbGV4OyBmbGV4LWRpcmVjdGlvbjogY29sdW1uOyBhbGlnbi1pdGVtczogY2VudGVyOyBqdXN0aWZ5LWNvbnRlbnQ6IGNlbnRlcjsgZ2FwOiAxMHB4OwogICAgfQogICAgLmx5cmljcy1jdXIgewogICAgICBmb250LXNpemU6IDIycHg7IGZvbnQtd2VpZ2h0OiA5MDA7IGNvbG9yOiB2YXIoLS13aGl0ZSk7IGxpbmUtaGVpZ2h0OiAxLjM7CiAgICAgIHdoaXRlLXNwYWNlOiBwcmUtbGluZTsgd29yZC1icmVhazogYnJlYWstd29yZDsKICAgIH0KICAgIC5seXJpY3MtbmV4dCB7CiAgICAgIGZvbnQtc2l6ZTogMTNweDsgZm9udC13ZWlnaHQ6IDYwMDsgY29sb3I6IHZhcigtLXNpbHZlcik7IG9wYWNpdHk6IDAuNzI7IGxpbmUtaGVpZ2h0OiAxLjM7CiAgICAgIHdoaXRlLXNwYWNlOiBwcmUtbGluZTsgd29yZC1icmVhazogYnJlYWstd29yZDsKICAgICAgYm9yZGVyLXRvcDogMXB4IHNvbGlkIHJnYmEoMjU1LDI1NSwyNTUsMC4wOCk7IHBhZGRpbmctdG9wOiA4cHg7IHdpZHRoOiAxMDAlOwogICAgfQogICAgLmx5cmljcy1mcy1vdmVybGF5IHsKICAgICAgZGlzcGxheTogbm9uZTsgcG9zaXRpb246IGZpeGVkOyBpbnNldDogMDsgei1pbmRleDogOTk5OyBiYWNrZ3JvdW5kOiAjMDAwMDAwOwogICAgICBmbGV4LWRpcmVjdGlvbjogY29sdW1uOyBqdXN0aWZ5LWNvbnRlbnQ6IHNwYWNlLWJldHdlZW47IHBhZGRpbmc6IDIwcHg7CiAgICB9CiAgICAubHlyaWNzLWZzLW92ZXJsYXkub3BlbiB7IGRpc3BsYXk6IGZsZXg7IH0KICAgIC5seXJpY3MtZnMtdG9wIHsKICAgICAgZGlzcGxheTogZmxleDsgYWxpZ24taXRlbXM6IGNlbnRlcjsganVzdGlmeS1jb250ZW50OiBzcGFjZS1iZXR3ZWVuOyBnYXA6IDEwcHg7CiAgICAgIGJvcmRlci1ib3R0b206IDFweCBzb2xpZCB2YXIoLS1nb2xkLWJvcmRlcik7IHBhZGRpbmctYm90dG9tOiAxMnB4OwogICAgfQogICAgLmx5cmljcy1mcy1ib2R5IHsKICAgICAgZmxleDogMTsgZGlzcGxheTogZmxleDsgZmxleC1kaXJlY3Rpb246IGNvbHVtbjsgYWxpZ24taXRlbXM6IGNlbnRlcjsganVzdGlmeS1jb250ZW50OiBjZW50ZXI7CiAgICAgIHRleHQtYWxpZ246IGNlbnRlcjsgZ2FwOiAyMnB4OyBwYWRkaW5nOiAxNnB4OwogICAgfQogICAgLmx5cmljcy1mcy1jdXIgewogICAgICBmb250LXNpemU6IGNsYW1wKDI4cHgsIDZ2dywgNTZweCk7IGZvbnQtd2VpZ2h0OiA5MDA7IGNvbG9yOiAjZmZmZmZmOwogICAgICBsaW5lLWhlaWdodDogMS4yNTsgd2hpdGUtc3BhY2U6IHByZS1saW5lOwogICAgfQogICAgLmx5cmljcy1mcy1uZXh0IHsKICAgICAgZm9udC1zaXplOiBjbGFtcCgxNnB4LCAzdncsIDI4cHgpOyBmb250LXdlaWdodDogNjAwOyBjb2xvcjogdmFyKC0tZ29sZC1icmlnaHQpOwogICAgICBvcGFjaXR5OiAwLjY1OyBsaW5lLWhlaWdodDogMS4zOyB3aGl0ZS1zcGFjZTogcHJlLWxpbmU7CiAgICAgIGJvcmRlci10b3A6IDFweCBzb2xpZCByZ2JhKDIwMSwxNjQsNzMsMC4yOCk7IHBhZGRpbmctdG9wOiAxNnB4OyBtYXgtd2lkdGg6IDkwMHB4OyB3aWR0aDogMTAwJTsKICAgIH0KCiAgICAvKiBDb250aW51b3VzIFBhZHMgKi8KICAgIC5wYWQtZ3JpZCB7IGRpc3BsYXk6IGdyaWQ7IGdyaWQtdGVtcGxhdGUtY29sdW1uczogcmVwZWF0KDYsIDFmcik7IGdhcDogOHB4OyBtYXJnaW4tYm90dG9tOiAxMnB4OyB9CiAgICBAbWVkaWEgKG1heC13aWR0aDogNjAwcHgpIHsgLnBhZC1ncmlkIHsgZ3JpZC10ZW1wbGF0ZS1jb2x1bW5zOiByZXBlYXQoNCwgMWZyKTsgfSB9CiAgICAucGFkLWtleSB7CiAgICAgIHBhZGRpbmc6IDEycHggNnB4OyBib3JkZXItcmFkaXVzOiAxMnB4OyB0ZXh0LWFsaWduOiBjZW50ZXI7IGN1cnNvcjogcG9pbnRlcjsKICAgICAgYmFja2dyb3VuZDogdmFyKC0tZWxldmF0ZWQpOyBib3JkZXI6IDFweCBzb2xpZCByZ2JhKDI1NSwyNTUsMjU1LDAuMTIpOyBjb2xvcjogdmFyKC0td2hpdGUpOwogICAgICBkaXNwbGF5OiBmbGV4OyBmbGV4LWRpcmVjdGlvbjogY29sdW1uOyBhbGlnbi1pdGVtczogY2VudGVyOyBqdXN0aWZ5LWNvbnRlbnQ6IGNlbnRlcjsgZ2FwOiAycHg7CiAgICAgIHRyYW5zaXRpb246IHRyYW5zZm9ybSAwLjA4cyBlYXNlLCBiYWNrZ3JvdW5kIDAuMTVzIGVhc2U7CiAgICB9CiAgICAucGFkLWtleTphY3RpdmUgeyB0cmFuc2Zvcm06IHNjYWxlKDAuOTUpOyB9CiAgICAucGFkLWtleSBzdHJvbmcgeyBmb250LXNpemU6IDE2cHg7IGZvbnQtd2VpZ2h0OiA5MDA7IH0KICAgIC5wYWQta2V5IHNwYW4geyBmb250LXNpemU6IDlweDsgY29sb3I6IHZhcigtLXNpbHZlcik7IGZvbnQtd2VpZ2h0OiA3MDA7IH0KICAgIC5wYWQta2V5LmFjdGl2ZSB7CiAgICAgIGJhY2tncm91bmQ6IGxpbmVhci1ncmFkaWVudCgxMzVkZWcsICNlYmQxODkgMCUsICNjOWE0NDkgNTglLCAjOTY3MzIwIDEwMCUpOwogICAgICBjb2xvcjogIzAwMDsgYm9yZGVyLWNvbG9yOiAjZmZmOyBib3gtc2hhZG93OiAwIDAgMTZweCByZ2JhKDIwMSwxNjQsNzMsMC40NSk7CiAgICB9CiAgICAucGFkLWtleS5hY3RpdmUgc3BhbiB7IGNvbG9yOiByZ2JhKDAsMCwwLDAuNzIpOyB9CiAgICAucGFkLWNvbnRyb2xzIHsKICAgICAgZGlzcGxheTogZ3JpZDsgZ3JpZC10ZW1wbGF0ZS1jb2x1bW5zOiByZXBlYXQoYXV0by1maXQsIG1pbm1heCgxODBweCwgMWZyKSk7IGdhcDogMTBweDsKICAgICAgYmFja2dyb3VuZDogIzA1MDUwNzsgYm9yZGVyOiAxcHggc29saWQgcmdiYSgyNTUsMjU1LDI1NSwwLjA4KTsgYm9yZGVyLXJhZGl1czogMTJweDsgcGFkZGluZzogMTBweCAxMnB4OwogICAgfQogICAgLnBhZC1jdHJsLWl0ZW0geyBkaXNwbGF5OiBmbGV4OyBmbGV4LWRpcmVjdGlvbjogY29sdW1uOyBnYXA6IDRweDsgZm9udC1zaXplOiAxMXB4OyBjb2xvcjogdmFyKC0tc2lsdmVyKTsgZm9udC13ZWlnaHQ6IDcwMDsgfQogICAgLnBhZC1jdHJsLWl0ZW0gc2VsZWN0IHsKICAgICAgYmFja2dyb3VuZDogdmFyKC0tZWxldmF0ZWQpOyBib3JkZXI6IDFweCBzb2xpZCB2YXIoLS1nb2xkLWJvcmRlcik7IGJvcmRlci1yYWRpdXM6IDhweDsKICAgICAgY29sb3I6IHZhcigtLWdvbGQtYnJpZ2h0KTsgcGFkZGluZzogNnB4IDhweDsgZm9udC13ZWlnaHQ6IDgwMDsgZm9udC1zaXplOiAxMXB4OwogICAgfQogICAgLnBhZC1jdHJsLWl0ZW0gaW5wdXRbdHlwZT0icmFuZ2UiXSB7IHdpZHRoOiAxMDAlOyBhY2NlbnQtY29sb3I6IHZhcigtLWdvbGQpOyBoZWlnaHQ6IDIwcHg7IH0KCiAgICAvKiBQaW5uZWQgVHJhbnNwb3J0IEJhciAqLwogICAgLmNhcmQucGlubmVkLXRyYW5zcG9ydCB7CiAgICAgIHBvc2l0aW9uOiBzdGlja3k7IHRvcDogNjFweDsgei1pbmRleDogMTg7CiAgICAgIGJhY2tncm91bmQ6IHJnYmEoMTAsIDEwLCAxMywgMC45Nyk7IGJhY2tkcm9wLWZpbHRlcjogYmx1cigxMnB4KTsKICAgICAgYm9yZGVyLWNvbG9yOiB2YXIoLS1nb2xkKTsgYm94LXNoYWRvdzogMCAxMnB4IDI4cHggcmdiYSgwLDAsMCwwLjkyKTsKICAgIH0KCiAgICAvKiBDb2xsYXBzaWJsZSBDYXJkcyAqLwogICAgLmNhcmQtaGVhZGVyLmNvbGxhcHNpYmxlLWhkciB7IGN1cnNvcjogcG9pbnRlcjsgfQogICAgLmNhcmQuY29sbGFwc2VkIC5jYXJkLWhlYWRlciB7IG1hcmdpbi1ib3R0b206IDA7IHBhZGRpbmctYm90dG9tOiAwOyBib3JkZXItYm90dG9tOiBub25lOyB9CiAgICAuY2FyZC5jb2xsYXBzZWQgLmNhcmQtYm9keSB7IGRpc3BsYXk6IG5vbmUgIWltcG9ydGFudDsgfQogICAgLmNvbGxhcHNlLWJ0biB7CiAgICAgIHdpZHRoOiAzMHB4OyBoZWlnaHQ6IDMwcHg7IGJvcmRlci1yYWRpdXM6IDhweDsKICAgICAgYmFja2dyb3VuZDogIzA1MDUwNzsgYm9yZGVyOiAxcHggc29saWQgcmdiYSgyNTUsMjU1LDI1NSwwLjE2KTsKICAgICAgY29sb3I6IHZhcigtLWdvbGQtYnJpZ2h0KTsgZm9udC1zaXplOiAxM3B4OyBmb250LXdlaWdodDogOTAwOwogICAgICBjdXJzb3I6IHBvaW50ZXI7IGRpc3BsYXk6IGlubGluZS1mbGV4OyBhbGlnbi1pdGVtczogY2VudGVyOyBqdXN0aWZ5LWNvbnRlbnQ6IGNlbnRlcjsKICAgIH0KCiAgICAvKiBUZWxlcHJvbXB0ZXIgTW9kZSBUYWJzICYgQ2hvcmQgVmlld2VyICovCiAgICAudHAtdGFicyB7IGRpc3BsYXk6IGlubGluZS1mbGV4OyBiYWNrZ3JvdW5kOiAjMDUwNTA3OyBib3JkZXI6IDFweCBzb2xpZCB2YXIoLS1nb2xkLWJvcmRlcik7IGJvcmRlci1yYWRpdXM6IDEwcHg7IHBhZGRpbmc6IDJweDsgZ2FwOiAycHg7IH0KICAgIC50cC10YWIgewogICAgICBib3JkZXI6IG5vbmU7IGJvcmRlci1yYWRpdXM6IDhweDsgcGFkZGluZzogNnB4IDEwcHg7IGZvbnQtc2l6ZTogMTFweDsgZm9udC13ZWlnaHQ6IDgwMDsKICAgICAgYmFja2dyb3VuZDogdHJhbnNwYXJlbnQ7IGNvbG9yOiB2YXIoLS1zaWx2ZXIpOyBjdXJzb3I6IHBvaW50ZXI7CiAgICB9CiAgICAudHAtdGFiLmFjdGl2ZSB7IGJhY2tncm91bmQ6IHZhcigtLWdvbGQtYnJpZ2h0KTsgY29sb3I6ICMwMDA7IH0KICAgIC5jaG9yZC10b29sYmFyIHsKICAgICAgZGlzcGxheTogZmxleDsgZmxleC13cmFwOiB3cmFwOyBhbGlnbi1pdGVtczogY2VudGVyOyBqdXN0aWZ5LWNvbnRlbnQ6IHNwYWNlLWJldHdlZW47IGdhcDogOHB4OwogICAgICBtYXJnaW4tYm90dG9tOiAxMHB4OyBiYWNrZ3JvdW5kOiAjMDUwNTA3OyBib3JkZXI6IDFweCBzb2xpZCByZ2JhKDI1NSwyNTUsMjU1LDAuMDgpOwogICAgICBib3JkZXItcmFkaXVzOiAxMHB4OyBwYWRkaW5nOiA4cHggMTBweDsKICAgIH0KICAgIC5jaG9yZC12aWV3ZXIgewogICAgICBiYWNrZ3JvdW5kOiAjMDUwNTA3OyBib3JkZXI6IDFweCBzb2xpZCB2YXIoLS1nb2xkLWJvcmRlcik7IGJvcmRlci1yYWRpdXM6IDE0cHg7CiAgICAgIHBhZGRpbmc6IDE0cHggMTZweDsgbWF4LWhlaWdodDogMzkwcHg7IG92ZXJmbG93LXk6IGF1dG87IHRleHQtYWxpZ246IGxlZnQ7CiAgICAgIGZvbnQtZmFtaWx5OiB1aS1tb25vc3BhY2UsIFNGTW9uby1SZWd1bGFyLCBNZW5sbywgQ29uc29sYXMsIG1vbm9zcGFjZTsKICAgICAgZm9udC1zaXplOiAxNHB4OyBsaW5lLWhlaWdodDogMS40NTsgd2hpdGUtc3BhY2U6IHByZS13cmFwOyBjb2xvcjogI2Y0ZjRmNTsKICAgICAgdXNlci1zZWxlY3Q6IHRleHQ7CiAgICB9CiAgICAuY2gtY2hvcmQgeyBjb2xvcjogI2VmNDQ0NDsgZm9udC13ZWlnaHQ6IDkwMDsgfQogICAgLmNoLXNlYyB7CiAgICAgIGRpc3BsYXk6IGlubGluZS1ibG9jazsgY29sb3I6ICNlOGM4NzI7IGZvbnQtd2VpZ2h0OiA5MDA7IHRleHQtdHJhbnNmb3JtOiB1cHBlcmNhc2U7CiAgICAgIGJhY2tncm91bmQ6IHJnYmEoMjAxLDE2NCw3MywwLjE0KTsgYm9yZGVyLWxlZnQ6IDNweCBzb2xpZCAjYzlhNDQ5OwogICAgICBwYWRkaW5nOiAxcHggN3B4OyBtYXJnaW4tdG9wOiA4cHg7IGJvcmRlci1yYWRpdXM6IDAgNHB4IDRweCAwOwogICAgfQogICAgLmNoLXNlYy1saXZlIHsKICAgICAgYmFja2dyb3VuZDogbGluZWFyLWdyYWRpZW50KDEzNWRlZywgI2ViZDE4OSwgI2M5YTQ0OSkgIWltcG9ydGFudDsKICAgICAgY29sb3I6ICMwMDAwMDAgIWltcG9ydGFudDsKICAgICAgYm9yZGVyLWxlZnQ6IDRweCBzb2xpZCAjZmZmZmZmICFpbXBvcnRhbnQ7CiAgICAgIGJveC1zaGFkb3c6IDAgMCAxNHB4IHJnYmEoMjMyLCAyMDAsIDExNCwgMC41NSk7CiAgICAgIHBhZGRpbmc6IDJweCAxMHB4ICFpbXBvcnRhbnQ7CiAgICB9CiAgICAuY2hvcmQtZnMtYm9keSB7CiAgICAgIGZsZXg6IDE7IG92ZXJmbG93LXk6IGF1dG87IHBhZGRpbmc6IDE4cHggMjJweDsgdGV4dC1hbGlnbjogbGVmdDsKICAgICAgZm9udC1mYW1pbHk6IHVpLW1vbm9zcGFjZSwgU0ZNb25vLVJlZ3VsYXIsIE1lbmxvLCBDb25zb2xhcywgbW9ub3NwYWNlOwogICAgICBmb250LXNpemU6IDE4cHg7IGxpbmUtaGVpZ2h0OiAxLjU7IHdoaXRlLXNwYWNlOiBwcmUtd3JhcDsgY29sb3I6ICNmZmZmZmY7CiAgICAgIG1heC13aWR0aDogMTA1MHB4OyB3aWR0aDogMTAwJTsgbWFyZ2luOiAwIGF1dG87IHVzZXItc2VsZWN0OiB0ZXh0OwogICAgfQogIDwvc3R5bGU+CjwvaGVhZD4KPGJvZHk+CiAgPGhlYWRlcj4KICAgIDxkaXYgY2xhc3M9ImJyYW5kIj4KICAgICAgPGRpdiBjbGFzcz0iYnJhbmQtYmFkZ2UiPkRYPC9kaXY+CiAgICAgIDxkaXY+CiAgICAgICAgPGRpdiBjbGFzcz0iYnJhbmQtdGl0bGUiPkRPWEEgUkVNT1RFPC9kaXY+CiAgICAgICAgPGRpdiBjbGFzcz0iYnJhbmQtc3ViIj5SRUFQRVIgTGl2ZSBDb250cm9sIHYyLjcg4oCiIEJsYWNrICYgR29sZDwvZGl2PgogICAgICA8L2Rpdj4KICAgIDwvZGl2PgogICAgPGRpdiBzdHlsZT0iZGlzcGxheTpmbGV4O2FsaWduLWl0ZW1zOmNlbnRlcjtnYXA6OHB4OyI+CiAgICAgIDxidXR0b24gY2xhc3M9Im1pbmktYnRuIiBpZD0iYnRuLWNvbGxhcHNlLWFsbCIgb25jbGljaz0idG9nZ2xlQ29sbGFwc2VBbGxDYXJkcygpIiB0aXRsZT0iTWluaW1pemFyIG91IGV4cGFuZGlyIHRvZGFzIGFzIHNlw6fDtWVzIj7ilr4gU2XDp8O1ZXM8L2J1dHRvbj4KICAgICAgPGRpdiBjbGFzcz0ic3RhdHVzLXBpbGwiPgogICAgICAgIDxzcGFuIGNsYXNzPSJkb3Qgb2ZmbGluZSIgaWQ9ImNvbm4tZG90Ij48L3NwYW4+CiAgICAgICAgPHNwYW4gaWQ9ImNvbm4tdGV4dCI+Q29uZWN0YW5kby4uLjwvc3Bhbj4KICAgICAgPC9kaXY+CiAgICA8L2Rpdj4KICA8L2hlYWRlcj4KCiAgPG1haW4+CiAgICA8IS0tIDEuIFRSQU5TUE9SVEUgUFJJTkNJUEFMICYgTE9PUCAoRklYw4FWRUwgTk8gVE9QTykgLS0+CiAgICA8c2VjdGlvbiBjbGFzcz0iY2FyZCBwaW5uZWQtdHJhbnNwb3J0IiBpZD0iY2FyZC10cmFuc3BvcnQiPgogICAgICA8ZGl2IGNsYXNzPSJjYXJkLWhlYWRlciI+CiAgICAgICAgPGRpdiBzdHlsZT0iZGlzcGxheTpmbGV4O2FsaWduLWl0ZW1zOmNlbnRlcjtnYXA6OHB4OyI+CiAgICAgICAgICA8c3BhbiBjbGFzcz0iY2FyZC10aXRsZSI+VHJhbnNwb3J0ZSBBbyBWaXZvPC9zcGFuPgogICAgICAgICAgPGJ1dHRvbiBjbGFzcz0ibWluaS1idG4iIGlkPSJidG4tcGluLXRyYW5zcG9ydCIgb25jbGljaz0idG9nZ2xlUGluVHJhbnNwb3J0KCkiIHN0eWxlPSJib3JkZXItY29sb3I6dmFyKC0tZ29sZC1icmlnaHQpO2NvbG9yOnZhcigtLWdvbGQtYnJpZ2h0KTsiIHRpdGxlPSJGaXhhciBvdSBzb2x0YXIgYSBiYXJyYSBkZSBQbGF5IG5vIHRvcG8iPvCfk4wgRml4bzwvYnV0dG9uPgogICAgICAgIDwvZGl2PgogICAgICAgIDxkaXYgc3R5bGU9ImRpc3BsYXk6ZmxleDthbGlnbi1pdGVtczpjZW50ZXI7Z2FwOjEwcHg7Ij4KICAgICAgICAgIDxzcGFuIGNsYXNzPSJiZWF0LWRpc3BsYXkiIGlkPSJiZWF0LXBvcyI+Q29tcC4gMS4xPC9zcGFuPgogICAgICAgICAgPHNwYW4gY2xhc3M9ImNsb2NrLWRpc3BsYXkiIGlkPSJ0aW1lLXBvcyI+MDA6MDA8L3NwYW4+CiAgICAgICAgPC9kaXY+CiAgICAgIDwvZGl2PgogICAgICA8ZGl2IGNsYXNzPSJ0cmFuc3BvcnQtZ3JpZCI+CiAgICAgICAgPGJ1dHRvbiBjbGFzcz0iYnRuIGJ0bi1nb2xkIiBpZD0iYnRuLXBsYXkiIG9uY2xpY2s9InNlbmRDbWQoJzEwMDcnKSI+4pa2IFBMQVk8L2J1dHRvbj4KICAgICAgICA8YnV0dG9uIGNsYXNzPSJidG4iIGlkPSJidG4tcGF1c2UiIG9uY2xpY2s9InNlbmRDbWQoJzEwMDgnKSI+4p2a4p2aIFBBVVNFPC9idXR0b24+CiAgICAgICAgPGJ1dHRvbiBjbGFzcz0iYnRuIiBpZD0iYnRuLXN0b3AiIG9uY2xpY2s9InNlbmRDbWQoJzEwMTYnKSI+4pagIFNUT1A8L2J1dHRvbj4KICAgICAgICA8YnV0dG9uIGNsYXNzPSJidG4iIGlkPSJidG4tZmFkZW91dCIgb25jbGljaz0idHJpZ2dlckZhZGVPdXQ1cygpIj7ihpggRkFERSBPVVQgKDVzKTwvYnV0dG9uPgogICAgICAgIDxidXR0b24gY2xhc3M9ImJ0biIgb25jbGljaz0ic2VuZENtZCgnNDAwNDInKSI+fOKXgCBJTsONQ0lPPC9idXR0b24+CiAgICAgICAgPGJ1dHRvbiBjbGFzcz0iYnRuIiBpZD0iYnRuLXJlcGVhdCIgb25jbGljaz0idG9nZ2xlTG9vcCgpIj7in7MgTE9PUDwvYnV0dG9uPgogICAgICAgIDxidXR0b24gY2xhc3M9ImJ0biIgaWQ9ImJ0bi1sb29wLXJnbiIgb25jbGljaz0ibG9vcEN1cnJlbnRSZWdpb24oKSI+4p+zIExPT1AgUkVHScODTzwvYnV0dG9uPgogICAgICA8L2Rpdj4KICAgIDwvc2VjdGlvbj4KCiAgICA8IS0tIDFCLiBURUxFUFJPTVBURVIgKExFVFJBIEFPIFZJVk8gJiBDSUZSQSAuVFhUKSAtLT4KICAgIDxzZWN0aW9uIGNsYXNzPSJjYXJkIiBpZD0iY2FyZC10ZWxlcHJvbXB0ZXIiIGRhdGEtY29sbGFwc2libGU9InRlbGVwcm9tcHRlciI+CiAgICAgIDxkaXYgY2xhc3M9ImNhcmQtaGVhZGVyIGNvbGxhcHNpYmxlLWhkciIgb25jbGljaz0idG9nZ2xlQ2FyZENvbGxhcHNlKCd0ZWxlcHJvbXB0ZXInKSI+CiAgICAgICAgPHNwYW4gY2xhc3M9ImNhcmQtdGl0bGUiPlRlbGVwcm9tcHRlciDigJQgTGV0cmEgJiBDaWZyYSAoLlRYVCk8L3NwYW4+CiAgICAgICAgPGRpdiBzdHlsZT0iZGlzcGxheTpmbGV4O2FsaWduLWl0ZW1zOmNlbnRlcjtnYXA6NnB4O2ZsZXgtd3JhcDp3cmFwOyIgb25jbGljaz0iZXZlbnQuc3RvcFByb3BhZ2F0aW9uKCkiPgogICAgICAgICAgPGRpdiBjbGFzcz0idHAtdGFicyI+CiAgICAgICAgICAgIDxidXR0b24gY2xhc3M9InRwLXRhYiBhY3RpdmUiIGlkPSJ0cC10YWItbHlyaWNzIiBvbmNsaWNrPSJzd2l0Y2hUZWxlcHJvbXB0ZXJUYWIoJ2x5cmljcycpIj7wn46kIExldHJhPC9idXR0b24+CiAgICAgICAgICAgIDxidXR0b24gY2xhc3M9InRwLXRhYiIgaWQ9InRwLXRhYi1jaG9yZHMiIG9uY2xpY2s9InN3aXRjaFRlbGVwcm9tcHRlclRhYignY2hvcmRzJykiPvCfjrggQ2lmcmEgKC5UWFQpPC9idXR0b24+CiAgICAgICAgICA8L2Rpdj4KICAgICAgICAgIDxidXR0b24gY2xhc3M9Im1pbmktYnRuIiBvbmNsaWNrPSJ0b2dnbGVMeXJpY3NGdWxsc2NyZWVuKHRydWUpIj7im7YgVGVsYSBDaGVpYTwvYnV0dG9uPgogICAgICAgICAgPGJ1dHRvbiBjbGFzcz0iY29sbGFwc2UtYnRuIiBpZD0iY29sYnRuLXRlbGVwcm9tcHRlciIgb25jbGljaz0idG9nZ2xlQ2FyZENvbGxhcHNlKCd0ZWxlcHJvbXB0ZXInKSI+4pa+PC9idXR0b24+CiAgICAgICAgPC9kaXY+CiAgICAgIDwvZGl2PgogICAgICA8ZGl2IGNsYXNzPSJjYXJkLWJvZHkiPgogICAgICAgIDxkaXYgaWQ9InRwLXBhbmVsLWx5cmljcyI+CiAgICAgICAgICA8ZGl2IGNsYXNzPSJseXJpY3MtYm94Ij4KICAgICAgICAgICAgPGRpdiBjbGFzcz0ibHlyaWNzLWN1ciIgaWQ9Imx5cmljcy1jdXItdGV4dCI+QWd1YXJkYW5kbyBsZXRyYSBkYSB0cmFjayAiTHlyaWNzIi4uLjwvZGl2PgogICAgICAgICAgICA8ZGl2IGNsYXNzPSJseXJpY3MtbmV4dCIgaWQ9Imx5cmljcy1uZXh0LXRleHQiPjwvZGl2PgogICAgICAgICAgPC9kaXY+CiAgICAgICAgPC9kaXY+CiAgICAgICAgPGRpdiBpZD0idHAtcGFuZWwtY2hvcmRzIiBzdHlsZT0iZGlzcGxheTpub25lOyI+CiAgICAgICAgICA8ZGl2IGNsYXNzPSJjaG9yZC10b29sYmFyIj4KICAgICAgICAgICAgPGRpdiBzdHlsZT0iZGlzcGxheTpmbGV4O2FsaWduLWl0ZW1zOmNlbnRlcjtnYXA6NnB4O2ZsZXgtd3JhcDp3cmFwOyI+CiAgICAgICAgICAgICAgPGJ1dHRvbiBjbGFzcz0ibWluaS1idG4iIG9uY2xpY2s9InNoaWZ0UmVtb3RlQ2hvcmRLZXkoLTEpIiB0aXRsZT0iQmFpeGFyIG1laW8gdG9tIj5Ub20gLTwvYnV0dG9uPgogICAgICAgICAgICAgIDxzcGFuIGNsYXNzPSJiZWF0LWRpc3BsYXkiIGlkPSJjaG9yZC1zaGlmdC1sYmwiPk9yaWdpbmFsPC9zcGFuPgogICAgICAgICAgICAgIDxidXR0b24gY2xhc3M9Im1pbmktYnRuIiBvbmNsaWNrPSJzaGlmdFJlbW90ZUNob3JkS2V5KDEpIiB0aXRsZT0iU3ViaXIgbWVpbyB0b20iPlRvbSArPC9idXR0b24+CiAgICAgICAgICAgICAgPGJ1dHRvbiBjbGFzcz0ibWluaS1idG4iIG9uY2xpY2s9ImNoYW5nZVJlbW90ZUNob3JkRm9udCgtMSkiPkEtPC9idXR0b24+CiAgICAgICAgICAgICAgPGJ1dHRvbiBjbGFzcz0ibWluaS1idG4iIG9uY2xpY2s9ImNoYW5nZVJlbW90ZUNob3JkRm9udCgxKSI+QSs8L2J1dHRvbj4KICAgICAgICAgICAgICA8YnV0dG9uIGNsYXNzPSJtaW5pLWJ0biIgaWQ9ImJ0bi1jaG9yZC1zY3JvbGwiIG9uY2xpY2s9InRvZ2dsZVJlbW90ZUNob3JkQXV0b1Njcm9sbCgpIj7ih6MgU2Nyb2xsOiBPRkY8L2J1dHRvbj4KICAgICAgICAgICAgICA8YnV0dG9uIGNsYXNzPSJtaW5pLWJ0biIgaWQ9ImJ0bi1jaG9yZC1mb2xsb3ctcmduIiBvbmNsaWNrPSJ0b2dnbGVDaG9yZEZvbGxvd1JlZ2lvbigpIiBzdHlsZT0iYm9yZGVyLWNvbG9yOnZhcigtLWdvbGQtYnJpZ2h0KTtjb2xvcjp2YXIoLS1nb2xkLWJyaWdodCk7IiB0aXRsZT0iUm9sYXIgZSBkZXN0YWNhciBhIHNlw6fDo28gZGEgY2lmcmEgY29uZm9ybWUgYSBSZWdpw6NvIGRvIFJFQVBFUiI+4pqhIFJlZ2nDo286IE9OPC9idXR0b24+CiAgICAgICAgICAgIDwvZGl2PgogICAgICAgICAgICA8ZGl2IHN0eWxlPSJkaXNwbGF5OmZsZXg7YWxpZ24taXRlbXM6Y2VudGVyO2dhcDo2cHg7ZmxleC13cmFwOndyYXA7Ij4KICAgICAgICAgICAgICA8aW5wdXQgdHlwZT0iZmlsZSIgaWQ9InJlbW90ZS1jaG9yZC1maWxlIiBhY2NlcHQ9Ii50eHQsdGV4dC9wbGFpbiIgc3R5bGU9ImRpc3BsYXk6bm9uZTsiIG9uY2hhbmdlPSJsb2FkUmVtb3RlQ2hvcmRUeHRGaWxlKHRoaXMpIiAvPgogICAgICAgICAgICAgIDxidXR0b24gY2xhc3M9Im1pbmktYnRuIiBvbmNsaWNrPSJkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgncmVtb3RlLWNob3JkLWZpbGUnKS5jbGljaygpIj7wn5OCIEFicmlyIC5UWFQ8L2J1dHRvbj4KICAgICAgICAgICAgICA8YnV0dG9uIGNsYXNzPSJtaW5pLWJ0biIgb25jbGljaz0icGFzdGVSZW1vdGVDaG9yZFR4dCgpIj7wn5OLIENvbGFyIENpZnJhPC9idXR0b24+CiAgICAgICAgICAgIDwvZGl2PgogICAgICAgICAgPC9kaXY+CiAgICAgICAgICA8ZGl2IGNsYXNzPSJjaG9yZC12aWV3ZXIiIGlkPSJyZW1vdGUtY2hvcmQtdmlld2VyIj5OZW5odW1hIGNpZnJhIC5UWFQgY2FycmVnYWRhIHBhcmEgZXN0YSBtw7pzaWNhLiBDb2xvcXVlIHVtIGFycXVpdm8gLnR4dCBjb20gbyBub21lIGRhIG3DunNpY2EgbmEgcGFzdGEgZG8gcHJvamV0by9DaWZyYXMgb3UgdG9xdWUgZW0gIvCfk4IgQWJyaXIgLlRYVCIgLyAi8J+TiyBDb2xhciBDaWZyYSIuPC9kaXY+CiAgICAgICAgPC9kaXY+CiAgICAgIDwvZGl2PgogICAgPC9zZWN0aW9uPgoKCiAgICA8IS0tIDFDLiBDT05UUk9MRSBETyBURUzDg08gKElOVEVHUkHDh8ODTyBDT00gRE9YQSBQUk9KRcOHw4NPKSAtLT4KICAgIDxzZWN0aW9uIGNsYXNzPSJjYXJkIiBpZD0iY2FyZC1wcm9qZWNhbyIgZGF0YS1jb2xsYXBzaWJsZT0icHJvamVjYW8iPgogICAgICA8ZGl2IGNsYXNzPSJjYXJkLWhlYWRlciBjb2xsYXBzaWJsZS1oZHIiIG9uY2xpY2s9InRvZ2dsZUNhcmRDb2xsYXBzZSgncHJvamVjYW8nKSI+CiAgICAgICAgPHNwYW4gY2xhc3M9ImNhcmQtdGl0bGUiPlByb2plw6fDo28gLyBUZWzDo28gKERPWEEpPC9zcGFuPgogICAgICAgIDxkaXYgc3R5bGU9ImRpc3BsYXk6ZmxleDthbGlnbi1pdGVtczpjZW50ZXI7Z2FwOjZweDsiIG9uY2xpY2s9ImV2ZW50LnN0b3BQcm9wYWdhdGlvbigpIj4KICAgICAgICAgIDxzcGFuIGNsYXNzPSJiZWF0LWRpc3BsYXkiIGlkPSJyZW0tcHJvai1saXZlLWJhZGdlIiBzdHlsZT0iZm9udC1zaXplOjEwcHg7Ij5BZ3VhcmRhbmRvIFByb2plw6fDo288L3NwYW4+CiAgICAgICAgICA8YnV0dG9uIGNsYXNzPSJjb2xsYXBzZS1idG4iIGlkPSJjb2xidG4tcHJvamVjYW8iIG9uY2xpY2s9InRvZ2dsZUNhcmRDb2xsYXBzZSgncHJvamVjYW8nKSI+4pa+PC9idXR0b24+CiAgICAgICAgPC9kaXY+CiAgICAgIDwvZGl2PgogICAgICA8ZGl2IGNsYXNzPSJjYXJkLWJvZHkiPgogICAgICAgIDxkaXYgc3R5bGU9ImZvbnQtc2l6ZToxMnB4O2NvbG9yOiNlNGU0ZTc7YmFja2dyb3VuZDojMDUwNTA3O2JvcmRlcjoxcHggc29saWQgcmdiYSgyNTUsMjU1LDI1NSwwLjA4KTtib3JkZXItcmFkaXVzOjEwcHg7cGFkZGluZzo4cHggMTBweDttYXJnaW4tYm90dG9tOjEwcHg7d2hpdGUtc3BhY2U6bm93cmFwO292ZXJmbG93OmhpZGRlbjt0ZXh0LW92ZXJmbG93OmVsbGlwc2lzOyIgaWQ9InJlbS1wcm9qLWxpdmUtcHJldmlldyI+CiAgICAgICAgICBBYnJhIGEgYWJhICJQcm9qZcOnw6NvIiBubyBET1hBIGRvIG5vdGVib29rIChjb25lY3RhZG8gYW8gUkVBUEVSKSBwYXJhIGNvbWFuZGFyIG8gVGVsw6NvIGRhcXVpLgogICAgICAgIDwvZGl2PgogICAgICAgIDxkaXYgY2xhc3M9InRyYW5zcG9ydC1ncmlkIiBzdHlsZT0ibWFyZ2luLWJvdHRvbToxMHB4OyI+CiAgICAgICAgICA8YnV0dG9uIGNsYXNzPSJidG4iIG9uY2xpY2s9InNlbmRQcm9qQ21kKCdQUkVWJykiPuKXgCBGcmFzZSBBbnQuPC9idXR0b24+CiAgICAgICAgICA8YnV0dG9uIGNsYXNzPSJidG4gYnRuLWdvbGQiIG9uY2xpY2s9InNlbmRQcm9qQ21kKCdORVhUJykiPuKWtiBQcsOzeC4gRnJhc2U8L2J1dHRvbj4KICAgICAgICAgIDxidXR0b24gY2xhc3M9ImJ0biIgb25jbGljaz0ic2VuZFByb2pDbWQoJ0xPR08nKSI+UyDigKIgTG9nbzwvYnV0dG9uPgogICAgICAgICAgPGJ1dHRvbiBjbGFzcz0iYnRuIiBvbmNsaWNrPSJzZW5kUHJvakNtZCgnQkxBQ0snKSI+QiDigKIgUHJldG88L2J1dHRvbj4KICAgICAgICAgIDxidXR0b24gY2xhc3M9ImJ0biIgaWQ9InJlbS1wcm9qLWJ0bi1yZWFwZXIiIG9uY2xpY2s9InNlbmRQcm9qQ21kKCdSRUFQRVJfTFlSSUNTJykiPuKaoSBMZXRyYSBSRUFQRVI8L2J1dHRvbj4KICAgICAgICAgIDxidXR0b24gY2xhc3M9ImJ0biIgaWQ9InJlbS1wcm9qLWJ0bi1leHAiIG9uY2xpY2s9InNlbmRQcm9qQ21kKCdFWFBMT1NJT04nKSI+8J+SpSBFeHBsb3PDo288L2J1dHRvbj4KICAgICAgICA8L2Rpdj4KICAgICAgICA8ZGl2IGNsYXNzPSJyZWdpb24tcGlsbHMiPgogICAgICAgICAgPGJ1dHRvbiBjbGFzcz0icmVnaW9uLXBpbGwiIG9uY2xpY2s9InNlbmRQcm9qQ21kKCdUSEVNRTpvdXJvX2xpcXVpZG8nKSI+T3VybyBMw61xdWlkbzwvYnV0dG9uPgogICAgICAgICAgPGJ1dHRvbiBjbGFzcz0icmVnaW9uLXBpbGwiIG9uY2xpY2s9InNlbmRQcm9qQ21kKCdUSEVNRTpvcmJpdGEnKSI+w5NyYml0YTwvYnV0dG9uPgogICAgICAgICAgPGJ1dHRvbiBjbGFzcz0icmVnaW9uLXBpbGwiIG9uY2xpY2s9InNlbmRQcm9qQ21kKCdUSEVNRTplY2xpcHNlJykiPkVjbGlwc2U8L2J1dHRvbj4KICAgICAgICAgIDxidXR0b24gY2xhc3M9InJlZ2lvbi1waWxsIiBvbmNsaWNrPSJzZW5kUHJvakNtZCgnVEhFTUU6bHV6ZXNfcGFsY28nKSI+THV6ZXMgUGFsY288L2J1dHRvbj4KICAgICAgICAgIDxidXR0b24gY2xhc3M9InJlZ2lvbi1waWxsIiBvbmNsaWNrPSJzZW5kUHJvakNtZCgnVEhFTUU6YXVyb3JhX3RlYWwnKSI+QXVyb3JhPC9idXR0b24+CiAgICAgICAgICA8YnV0dG9uIGNsYXNzPSJyZWdpb24tcGlsbCIgb25jbGljaz0ic2VuZFByb2pDbWQoJ1RIRU1FOm5lb25fZmVzdGEnKSI+RmVzdGE8L2J1dHRvbj4KICAgICAgICAgIDxidXR0b24gY2xhc3M9InJlZ2lvbi1waWxsIiBvbmNsaWNrPSJzZW5kUHJvakNtZCgnVEhFTUU6Zm9nb19hdml2YW1lbnRvJykiPkZvZ288L2J1dHRvbj4KICAgICAgICAgIDxidXR0b24gY2xhc3M9InJlZ2lvbi1waWxsIiBvbmNsaWNrPSJzZW5kUHJvakNtZCgnVEhFTUU6Y3J1el9jYWx2YXJpbycpIj5DYWx2w6FyaW88L2J1dHRvbj4KICAgICAgICAgIDxidXR0b24gY2xhc3M9InJlZ2lvbi1waWxsIiBvbmNsaWNrPSJzZW5kUHJvakNtZCgnVEhFTUU6bmF0YWxfb3VybycpIj7wn46EIE5hdGFsIEJlbMOpbTwvYnV0dG9uPgogICAgICAgICAgPGJ1dHRvbiBjbGFzcz0icmVnaW9uLXBpbGwiIG9uY2xpY2s9InNlbmRQcm9qQ21kKCdUSEVNRTpuYXRhbF92ZXJtZWxobycpIj7wn46EIE5hdGFsIFBhejwvYnV0dG9uPgogICAgICAgICAgPGJ1dHRvbiBjbGFzcz0icmVnaW9uLXBpbGwiIG9uY2xpY2s9InNlbmRQcm9qQ21kKCdUSEVNRTphbm9fbm92b19mb2dvcycpIj7wn46GIEFubyBOb3ZvIEZvZ29zPC9idXR0b24+CiAgICAgICAgICA8YnV0dG9uIGNsYXNzPSJyZWdpb24tcGlsbCIgb25jbGljaz0ic2VuZFByb2pDbWQoJ1RIRU1FOmFub19ub3ZvX2x1eicpIj7inKggTm92byBUZW1wbzwvYnV0dG9uPgogICAgICAgIDwvZGl2PgogICAgICA8L2Rpdj4KICAgIDwvc2VjdGlvbj4KCiAgICA8IS0tIDIuIFBMQVlMSVNUIChQUk9KRVRPUyBBQkVSVE9TKSArIEFVVE9NQcOHw4NPIERFIE3DmlNJQ0EgTk8gSE9MWVJJQ1MgLS0+CiAgICA8c2VjdGlvbiBjbGFzcz0iY2FyZCIgaWQ9ImNhcmQtcGxheWxpc3QiIGRhdGEtY29sbGFwc2libGU9InBsYXlsaXN0Ij4KICAgICAgPGRpdiBjbGFzcz0iY2FyZC1oZWFkZXIgY29sbGFwc2libGUtaGRyIiBvbmNsaWNrPSJ0b2dnbGVDYXJkQ29sbGFwc2UoJ3BsYXlsaXN0JykiPgogICAgICAgIDxzcGFuIGNsYXNzPSJjYXJkLXRpdGxlIj5QbGF5bGlzdCDigJQgUHJvamV0b3MgQWJlcnRvcyAoPHNwYW4gaWQ9InRhYnMtY291bnQiPjA8L3NwYW4+KTwvc3Bhbj4KICAgICAgICA8ZGl2IHN0eWxlPSJkaXNwbGF5OmZsZXg7YWxpZ24taXRlbXM6Y2VudGVyO2dhcDo2cHg7IiBvbmNsaWNrPSJldmVudC5zdG9wUHJvcGFnYXRpb24oKSI+CiAgICAgICAgICA8c3BhbiBjbGFzcz0ibWlkaS10b2FzdCIgaWQ9Im1pZGktdG9hc3QiPk1JREkgZW52aWFkbzwvc3Bhbj4KICAgICAgICAgIDxidXR0b24gY2xhc3M9Im1pbmktYnRuIiBvbmNsaWNrPSJ0b2dnbGVIb2x5cmljc0NmZygpIj7impkgTUlESSBIb2x5cmljczwvYnV0dG9uPgogICAgICAgICAgPGJ1dHRvbiBjbGFzcz0ibWluaS1idG4iIG9uY2xpY2s9InJlZnJlc2hBbGwoKSI+4oa7IEF0dWFsaXphcjwvYnV0dG9uPgogICAgICAgICAgPGJ1dHRvbiBjbGFzcz0iY29sbGFwc2UtYnRuIiBpZD0iY29sYnRuLXBsYXlsaXN0IiBvbmNsaWNrPSJ0b2dnbGVDYXJkQ29sbGFwc2UoJ3BsYXlsaXN0JykiPuKWvjwvYnV0dG9uPgogICAgICAgIDwvZGl2PgogICAgICA8L2Rpdj4KICAgICAgPGRpdiBjbGFzcz0iY2FyZC1ib2R5Ij4KCiAgICAgIDwhLS0gQ09OVFJPTEUgRElSRVRPIERFIE3DmlNJQ0FTIE5PIEhPTFlSSUNTIFZJQSBNSURJIC0tPgogICAgICA8ZGl2IGNsYXNzPSJob2x5cmljcy1ncmlkIj4KICAgICAgICA8YnV0dG9uIGNsYXNzPSJidG4iIG9uY2xpY2s9InNlbmRIb2x5cmljc0FjdGlvbignUFJFVicpIj7il4AgTcO6c2ljYSBBbnQuIChIb2x5cmljcyk8L2J1dHRvbj4KICAgICAgICA8YnV0dG9uIGNsYXNzPSJidG4gYnRuLWdvbGQiIG9uY2xpY2s9InNlbmRIb2x5cmljc0FjdGlvbignTkVYVCcpIj5QcsOzeGltYSBNw7pzaWNhIChIb2x5cmljcykg4pa2PC9idXR0b24+CiAgICAgICAgPGJ1dHRvbiBjbGFzcz0iYnRuIiBvbmNsaWNrPSJzZW5kSG9seXJpY3NBY3Rpb24oJ0NVUlJFTlQnKSI+4pa2IEFicmlyIEFiYSBubyBIb2x5cmljczwvYnV0dG9uPgogICAgICAgIDxidXR0b24gY2xhc3M9ImJ0biIgb25jbGljaz0ic2VuZEhvbHlyaWNzQWN0aW9uKCdCTEFDS09VVCcpIj7irJsgTGltcGFyIFRlbGE8L2J1dHRvbj4KICAgICAgPC9kaXY+CgogICAgICA8ZGl2IGNsYXNzPSJ2b2ljZS1vbmx5LWJhciIgc3R5bGU9Im1hcmdpbi1ib3R0b206MTBweDsiPgogICAgICAgIDxsYWJlbCBjbGFzcz0idm9pY2Utb25seS1jaGVjayI+CiAgICAgICAgICA8aW5wdXQgdHlwZT0iY2hlY2tib3giIGlkPSJjaGstYXV0by1ob2x5cmljcyIgb25jaGFuZ2U9InNhdmVIb2x5cmljc0NmZygpIiBzdHlsZT0iYWNjZW50LWNvbG9yOiNjOWE0NDk7d2lkdGg6MTZweDtoZWlnaHQ6MTZweDsiIC8+CiAgICAgICAgICA8c3BhbiBzdHlsZT0iY29sb3I6I2ZmZmZmZjsiPuKaoSBUcm9jYXIgbcO6c2ljYSBubyBIb2x5cmljcyBhdXRvbWF0aWNhbWVudGUgYW8gY2xpY2FyIGVtIHVtYSBhYmEgYWJhaXhvPC9zcGFuPgogICAgICAgIDwvbGFiZWw+CiAgICAgICAgPHNwYW4gc3R5bGU9ImZvbnQtc2l6ZToxMHB4O2NvbG9yOiNhMWExYWE7IiBpZD0iaG9seXJpY3MtY2ZnLXN1bW1hcnkiPkNhbmFsIDE2IOKAoiBNw7pzaWNhczogTm90YSAxKzwvc3Bhbj4KICAgICAgPC9kaXY+CgogICAgICA8ZGl2IGNsYXNzPSJob2x5cmljcy1jZmciIGlkPSJob2x5cmljcy1jZmctcGFuZWwiPgogICAgICAgIDxsYWJlbCBjbGFzcz0iY2ZnLWZpZWxkIj5DYW5hbCBNSURJICgx4oCTMTYpCiAgICAgICAgICA8aW5wdXQgdHlwZT0ibnVtYmVyIiBpZD0iY2ZnLW1pZGktY2giIG1pbj0iMSIgbWF4PSIxNiIgdmFsdWU9IjE2IiBvbmNoYW5nZT0ic2F2ZUhvbHlyaWNzQ2ZnKCkiIC8+CiAgICAgICAgPC9sYWJlbD4KICAgICAgICA8bGFiZWwgY2xhc3M9ImNmZy1maWVsZCI+Tm90YSBCYXNlIEFiYSAxICgw4oCTMTI3KQogICAgICAgICAgPGlucHV0IHR5cGU9Im51bWJlciIgaWQ9ImNmZy1taWRpLWJhc2UiIG1pbj0iMCIgbWF4PSIxMjciIHZhbHVlPSIxIiBvbmNoYW5nZT0ic2F2ZUhvbHlyaWNzQ2ZnKCkiIC8+CiAgICAgICAgPC9sYWJlbD4KICAgICAgICA8bGFiZWwgY2xhc3M9ImNmZy1maWVsZCI+Tm90YSBNw7pzaWNhIEFudGVyaW9yCiAgICAgICAgICA8aW5wdXQgdHlwZT0ibnVtYmVyIiBpZD0iY2ZnLW1pZGktcHJldiIgbWluPSIwIiBtYXg9IjEyNyIgdmFsdWU9IjEyNCIgb25jaGFuZ2U9InNhdmVIb2x5cmljc0NmZygpIiAvPgogICAgICAgIDwvbGFiZWw+CiAgICAgICAgPGxhYmVsIGNsYXNzPSJjZmctZmllbGQiPk5vdGEgUHLDs3hpbWEgTcO6c2ljYQogICAgICAgICAgPGlucHV0IHR5cGU9Im51bWJlciIgaWQ9ImNmZy1taWRpLW5leHQiIG1pbj0iMCIgbWF4PSIxMjciIHZhbHVlPSIxMjUiIG9uY2hhbmdlPSJzYXZlSG9seXJpY3NDZmcoKSIgLz4KICAgICAgICA8L2xhYmVsPgogICAgICAgIDxsYWJlbCBjbGFzcz0iY2ZnLWZpZWxkIj5Ob3RhIExpbXBhciBUZWxhCiAgICAgICAgICA8aW5wdXQgdHlwZT0ibnVtYmVyIiBpZD0iY2ZnLW1pZGktYmxhY2siIG1pbj0iMCIgbWF4PSIxMjciIHZhbHVlPSIxMjYiIG9uY2hhbmdlPSJzYXZlSG9seXJpY3NDZmcoKSIgLz4KICAgICAgICA8L2xhYmVsPgogICAgICA8L2Rpdj4KCiAgICAgIDxkaXYgY2xhc3M9InBsYXlsaXN0LW5hdiIgc3R5bGU9Im1hcmdpbi10b3A6MTBweDsiPgogICAgICAgIDxidXR0b24gY2xhc3M9ImJ0biIgb25jbGljaz0ic3dpdGNoUHJvamVjdFRhYlJlbGF0aXZlKC0xKSI+4peAIEFiYSBBbnRlcmlvcjwvYnV0dG9uPgogICAgICAgIDxidXR0b24gY2xhc3M9ImJ0biIgb25jbGljaz0ic3dpdGNoUHJvamVjdFRhYlJlbGF0aXZlKDEpIj5QcsOzeGltYSBBYmEg4pa2PC9idXR0b24+CiAgICAgIDwvZGl2PgogICAgICA8ZGl2IGNsYXNzPSJwbGF5bGlzdC1saXN0IiBpZD0icGxheWxpc3QtdGFicyI+PC9kaXY+CiAgICAgIDxkaXYgY2xhc3M9InBsYXlsaXN0LWhpbnQiIGlkPSJwbGF5bGlzdC1oaW50Ij48L2Rpdj4KICAgICAgPC9kaXY+CiAgICA8L3NlY3Rpb24+CgogICAgPCEtLSAzLiBSRUdJw5VFUyAvIFNFw4fDlUVTIERPIFBST0pFVE8gQVRVQUwgLS0+CiAgICA8c2VjdGlvbiBjbGFzcz0iY2FyZCIgaWQ9ImNhcmQtcmVnaW9ucyIgZGF0YS1jb2xsYXBzaWJsZT0icmVnaW9ucyI+CiAgICAgIDxkaXYgY2xhc3M9ImNhcmQtaGVhZGVyIGNvbGxhcHNpYmxlLWhkciIgb25jbGljaz0idG9nZ2xlQ2FyZENvbGxhcHNlKCdyZWdpb25zJykiPgogICAgICAgIDxzcGFuIGNsYXNzPSJjYXJkLXRpdGxlIj5SZWdpw7VlcyAmIFNlw6fDtWVzICg8c3BhbiBpZD0icmVnaW9ucy1jb3VudCI+MDwvc3Bhbj4pPC9zcGFuPgogICAgICAgIDxidXR0b24gY2xhc3M9ImNvbGxhcHNlLWJ0biIgaWQ9ImNvbGJ0bi1yZWdpb25zIiBvbmNsaWNrPSJldmVudC5zdG9wUHJvcGFnYXRpb24oKTt0b2dnbGVDYXJkQ29sbGFwc2UoJ3JlZ2lvbnMnKSI+4pa+PC9idXR0b24+CiAgICAgIDwvZGl2PgogICAgICA8ZGl2IGNsYXNzPSJjYXJkLWJvZHkiPgogICAgICA8ZGl2IGNsYXNzPSJyZWdpb24taGVybyI+CiAgICAgICAgPGRpdiBjbGFzcz0icmVnaW9uLWJveCIgaWQ9InJnbi1wcmV2IiBvbmNsaWNrPSJqdW1wUmVsYXRpdmVSZWdpb24oLTEpIj4KICAgICAgICAgIDxzcGFuIGNsYXNzPSJyZWdpb24tbGFiZWwiPuKXgCBBbnRlcmlvcjwvc3Bhbj4KICAgICAgICAgIDxzcGFuIGNsYXNzPSJyZWdpb24tbmFtZSIgaWQ9InJnbi1wcmV2LW5hbWUiPuKAlDwvc3Bhbj4KICAgICAgICA8L2Rpdj4KICAgICAgICA8ZGl2IGNsYXNzPSJyZWdpb24tYm94IGN1cnJlbnQiIGlkPSJyZ24tY3VyIj4KICAgICAgICAgIDxzcGFuIGNsYXNzPSJyZWdpb24tbGFiZWwiPkVtIEV4ZWN1w6fDo28gLyBBdHVhbDwvc3Bhbj4KICAgICAgICAgIDxzcGFuIGNsYXNzPSJyZWdpb24tbmFtZSIgaWQ9InJnbi1jdXItbmFtZSI+TmVuaHVtYSByZWdpw6NvPC9zcGFuPgogICAgICAgIDwvZGl2PgogICAgICAgIDxkaXYgY2xhc3M9InJlZ2lvbi1ib3giIGlkPSJyZ24tbmV4dCIgb25jbGljaz0ianVtcFJlbGF0aXZlUmVnaW9uKDEpIj4KICAgICAgICAgIDxzcGFuIGNsYXNzPSJyZWdpb24tbGFiZWwiPlByw7N4aW1hIOKWtjwvc3Bhbj4KICAgICAgICAgIDxzcGFuIGNsYXNzPSJyZWdpb24tbmFtZSIgaWQ9InJnbi1uZXh0LW5hbWUiPuKAlDwvc3Bhbj4KICAgICAgICA8L2Rpdj4KICAgICAgPC9kaXY+CiAgICAgIDxkaXYgY2xhc3M9InByb2dyZXNzLXdyYXAiPjxkaXYgY2xhc3M9InByb2dyZXNzLWZpbGwiIGlkPSJyZ24tcHJvZ3Jlc3MiPjwvZGl2PjwvZGl2PgogICAgICA8ZGl2IGNsYXNzPSJyZWdpb24tcGlsbHMiIGlkPSJyZ24tcGlsbHMiPjwvZGl2PgogICAgICA8L2Rpdj4KICAgIDwvc2VjdGlvbj4KCiAgICA8IS0tIDQuIFPDkyBWT1ogKE1VVEFSIFRVRE8pICYgTVVURVMgUsOBUElET1MgLS0+CiAgICA8c2VjdGlvbiBjbGFzcz0iY2FyZCIgaWQ9ImNhcmQtcXVpY2siIGRhdGEtY29sbGFwc2libGU9InF1aWNrIj4KICAgICAgPGRpdiBjbGFzcz0iY2FyZC1oZWFkZXIgY29sbGFwc2libGUtaGRyIiBvbmNsaWNrPSJ0b2dnbGVDYXJkQ29sbGFwc2UoJ3F1aWNrJykiPgogICAgICAgIDxzcGFuIGNsYXNzPSJjYXJkLXRpdGxlIj5BdGFsaG9zIGRlIFBhbGNvIChTw7MgVm96ICYgQmFuZGEpPC9zcGFuPgogICAgICAgIDxidXR0b24gY2xhc3M9ImNvbGxhcHNlLWJ0biIgaWQ9ImNvbGJ0bi1xdWljayIgb25jbGljaz0iZXZlbnQuc3RvcFByb3BhZ2F0aW9uKCk7dG9nZ2xlQ2FyZENvbGxhcHNlKCdxdWljaycpIj7ilr48L2J1dHRvbj4KICAgICAgPC9kaXY+CiAgICAgIDxkaXYgY2xhc3M9ImNhcmQtYm9keSI+CiAgICAgIDxkaXYgY2xhc3M9InZvaWNlLW9ubHktYmFyIj4KICAgICAgICA8YnV0dG9uIGNsYXNzPSJidG4gYnRuLWdvbGQiIGlkPSJidG4tdm9pY2Utb25seSIgb25jbGljaz0idG9nZ2xlVm9pY2VPbmx5TW9kZSgpIiBzdHlsZT0iZmxleDoxO21pbi13aWR0aDoyMTBweDsiPgogICAgICAgICAg8J+OpCBTw5MgVk9aIChNVVRBUiBCQU5EQSkKICAgICAgICA8L2J1dHRvbj4KICAgICAgICA8bGFiZWwgY2xhc3M9InZvaWNlLW9ubHktY2hlY2siPgogICAgICAgICAgPGlucHV0IHR5cGU9ImNoZWNrYm94IiBpZD0iY2hrLWtlZXAtY2xpY2siIGNoZWNrZWQgc3R5bGU9ImFjY2VudC1jb2xvcjojYzlhNDQ5O3dpZHRoOjE2cHg7aGVpZ2h0OjE2cHg7IiAvPgogICAgICAgICAgPHNwYW4+TWFudGVyIENsaWNrIC8gR3VpYTwvc3Bhbj4KICAgICAgICA8L2xhYmVsPgogICAgICA8L2Rpdj4KICAgICAgPGRpdiBjbGFzcz0icXVpY2stZ3JpZCIgaWQ9InF1aWNrLW11dGVzIj48L2Rpdj4KICAgICAgPC9kaXY+CiAgICA8L3NlY3Rpb24+CgogICAgPCEtLSA0Qi4gQ09OVElOVU9VUyBQQURTIChBTUJJw4pOQ0lBIEUgVFJBTlNJw4fDlUVTIEVNIDEyIFRPTlMpIC0tPgogICAgPHNlY3Rpb24gY2xhc3M9ImNhcmQiIGlkPSJjYXJkLXBhZHMiIGRhdGEtY29sbGFwc2libGU9InBhZHMiPgogICAgICA8ZGl2IGNsYXNzPSJjYXJkLWhlYWRlciBjb2xsYXBzaWJsZS1oZHIiIG9uY2xpY2s9InRvZ2dsZUNhcmRDb2xsYXBzZSgncGFkcycpIj4KICAgICAgICA8c3BhbiBjbGFzcz0iY2FyZC10aXRsZSI+Q29udGludW91cyBQYWRzIOKAlCBBbWJpw6puY2lhICYgVHJhbnNpw6fDo28gKDxzcGFuIGlkPSJwYWQtc3RhdHVzLXR4dCI+T0ZGPC9zcGFuPik8L3NwYW4+CiAgICAgICAgPGRpdiBzdHlsZT0iZGlzcGxheTpmbGV4O2FsaWduLWl0ZW1zOmNlbnRlcjtnYXA6NnB4OyIgb25jbGljaz0iZXZlbnQuc3RvcFByb3BhZ2F0aW9uKCkiPgogICAgICAgICAgPGJ1dHRvbiBjbGFzcz0ibWluaS1idG4iIHN0eWxlPSJib3JkZXItY29sb3I6dmFyKC0tZ29sZC1icmlnaHQpO2NvbG9yOnZhcigtLWdvbGQtYnJpZ2h0KTsiIG9uY2xpY2s9InN0b3BSZW1vdGVQYWQoKSI+4pagIEZhZGUtT3V0IFBhZDwvYnV0dG9uPgogICAgICAgICAgPGJ1dHRvbiBjbGFzcz0iY29sbGFwc2UtYnRuIiBpZD0iY29sYnRuLXBhZHMiIG9uY2xpY2s9InRvZ2dsZUNhcmRDb2xsYXBzZSgncGFkcycpIj7ilr48L2J1dHRvbj4KICAgICAgICA8L2Rpdj4KICAgICAgPC9kaXY+CiAgICAgIDxkaXYgY2xhc3M9ImNhcmQtYm9keSI+CiAgICAgIDxkaXYgY2xhc3M9InBhZC1ncmlkIiBpZD0icmVtb3RlLXBhZC1ncmlkIj48L2Rpdj4KICAgICAgPGRpdiBjbGFzcz0icGFkLWNvbnRyb2xzIj4KICAgICAgICA8bGFiZWwgY2xhc3M9InBhZC1jdHJsLWl0ZW0iPlRpbWJyZSBkbyBQYWQKICAgICAgICAgIDxzZWxlY3QgaWQ9InJlbW90ZS1wYWQtdGltYnJlIiBvbmNoYW5nZT0ib25DaGFuZ2VSZW1vdGVQYWRUaW1icmUodGhpcy52YWx1ZSkiPgogICAgICAgICAgICA8b3B0aW9uIHZhbHVlPSJ3YXJtIj7wn4yMIFdhcm0gV29yc2hpcCBQYWQ8L29wdGlvbj4KICAgICAgICAgICAgPG9wdGlvbiB2YWx1ZT0ic2hpbW1lciI+4pyoIFNoaW1tZXIgQ2VsZXN0aWFsPC9vcHRpb24+CiAgICAgICAgICAgIDxvcHRpb24gdmFsdWU9ImRlZXAiPvCfjIogRGVlcCBBbmFsb2cgU3ViPC9vcHRpb24+CiAgICAgICAgICA8L3NlbGVjdD4KICAgICAgICA8L2xhYmVsPgogICAgICAgIDxsYWJlbCBjbGFzcz0icGFkLWN0cmwtaXRlbSI+Vm9sdW1lIGRvIFBhZCAoPHNwYW4gaWQ9InBhZC12b2wtcGN0Ij43NSU8L3NwYW4+KQogICAgICAgICAgPGlucHV0IHR5cGU9InJhbmdlIiBpZD0icmVtb3RlLXBhZC12b2wiIG1pbj0iMCIgbWF4PSIxMDAiIHZhbHVlPSI3NSIgb25pbnB1dD0ic2V0UmVtb3RlUGFkVm9sdW1lKHRoaXMudmFsdWUpIiAvPgogICAgICAgIDwvbGFiZWw+CiAgICAgICAgPGxhYmVsIGNsYXNzPSJwYWQtY3RybC1pdGVtIj5CcmlsaG8gLyBGaWx0cm8gKE9yYcOnw6NvIOKHhCBMb3V2b3IpCiAgICAgICAgICA8aW5wdXQgdHlwZT0icmFuZ2UiIGlkPSJyZW1vdGUtcGFkLWN1dG9mZiIgbWluPSIyNTAiIG1heD0iNDIwMCIgc3RlcD0iNTAiIHZhbHVlPSIxMTAwIiBvbmlucHV0PSJzZXRSZW1vdGVQYWRDdXRvZmYodGhpcy52YWx1ZSkiIC8+CiAgICAgICAgPC9sYWJlbD4KICAgICAgPC9kaXY+CiAgICAgIDwvZGl2PgogICAgPC9zZWN0aW9uPgoKICAgIDwhLS0gNS4gTUlYRVIgQ09NUExFVE8gKE1BU1RFUiArIFRSQUNLUyBDT00gTC9DL1IsIFNPTE8sIE1VVEUgRSBWT0xVTUUgLeKIniBBICsxMmRCKSAtLT4KICAgIDxzZWN0aW9uIGNsYXNzPSJjYXJkIiBpZD0iY2FyZC1taXhlciIgZGF0YS1jb2xsYXBzaWJsZT0ibWl4ZXIiPgogICAgICA8ZGl2IGNsYXNzPSJjYXJkLWhlYWRlciBjb2xsYXBzaWJsZS1oZHIiIG9uY2xpY2s9InRvZ2dsZUNhcmRDb2xsYXBzZSgnbWl4ZXInKSI+CiAgICAgICAgPHNwYW4gY2xhc3M9ImNhcmQtdGl0bGUiPk1peGVyIFJFQVBFUiAoLeKIniBhICsxMiBkQiDigKIgVG9xdWUgbm8gZEIgcC8gMC4wIGRCKTwvc3Bhbj4KICAgICAgICA8ZGl2IHN0eWxlPSJkaXNwbGF5OmZsZXg7Z2FwOjZweDtmbGV4LXdyYXA6d3JhcDsiIG9uY2xpY2s9ImV2ZW50LnN0b3BQcm9wYWdhdGlvbigpIj4KICAgICAgICAgIDxidXR0b24gY2xhc3M9Im1pbmktYnRuIiBzdHlsZT0iYm9yZGVyLWNvbG9yOnZhcigtLWdvbGQtYnJpZ2h0KTtjb2xvcjp2YXIoLS1nb2xkLWJyaWdodCk7IiBvbmNsaWNrPSJhcHBseURveGFTdGFuZGFyZE5vdygpIj7imqEgUGFkcsOjbyBSL0wgKyBNSURJPC9idXR0b24+CiAgICAgICAgICA8YnV0dG9uIGNsYXNzPSJtaW5pLWJ0biIgaWQ9ImJ0bi10b2dnbGUtdHJhY2tzIiBvbmNsaWNrPSJ0b2dnbGVUcmFja3NMaXN0KCkiPuKWsiBPY3VsdGFyIFRyYWNrczwvYnV0dG9uPgogICAgICAgICAgPGJ1dHRvbiBjbGFzcz0iY29sbGFwc2UtYnRuIiBpZD0iY29sYnRuLW1peGVyIiBvbmNsaWNrPSJ0b2dnbGVDYXJkQ29sbGFwc2UoJ21peGVyJykiPuKWvjwvYnV0dG9uPgogICAgICAgIDwvZGl2PgogICAgICA8L2Rpdj4KICAgICAgPGRpdiBjbGFzcz0iY2FyZC1ib2R5Ij4KICAgICAgPGRpdiBpZD0ibWFzdGVyLWNvbnRhaW5lciI+PC9kaXY+CiAgICAgIDxkaXYgaWQ9InRyYWNrcy1jb250YWluZXIiIHN0eWxlPSJkaXNwbGF5OmJsb2NrO21hcmdpbi10b3A6OHB4OyI+PC9kaXY+CiAgICAgIDwvZGl2PgogICAgPC9zZWN0aW9uPgogIDwvbWFpbj4KCiAgPGRpdiBjbGFzcz0ibHlyaWNzLWZzLW92ZXJsYXkiIGlkPSJseXJpY3MtZnMtb3ZlcmxheSI+CiAgICA8ZGl2IGNsYXNzPSJseXJpY3MtZnMtdG9wIiBzdHlsZT0iZmxleC13cmFwOndyYXA7Ij4KICAgICAgPGRpdiBzdHlsZT0iZGlzcGxheTpmbGV4O2FsaWduLWl0ZW1zOmNlbnRlcjtnYXA6OHB4O2ZsZXgtd3JhcDp3cmFwOyI+CiAgICAgICAgPHNwYW4gY2xhc3M9ImNhcmQtdGl0bGUiIGlkPSJseXJpY3MtZnMtdGl0bGUiPkRPWEEgVEVMRVBST01QVEVSPC9zcGFuPgogICAgICAgIDxkaXYgY2xhc3M9InRwLXRhYnMiPgogICAgICAgICAgPGJ1dHRvbiBjbGFzcz0idHAtdGFiIGFjdGl2ZSIgaWQ9ImZzLXRhYi1seXJpY3MiIG9uY2xpY2s9InN3aXRjaFRlbGVwcm9tcHRlclRhYignbHlyaWNzJykiPvCfjqQgTGV0cmE8L2J1dHRvbj4KICAgICAgICAgIDxidXR0b24gY2xhc3M9InRwLXRhYiIgaWQ9ImZzLXRhYi1jaG9yZHMiIG9uY2xpY2s9InN3aXRjaFRlbGVwcm9tcHRlclRhYignY2hvcmRzJykiPvCfjrggQ2lmcmE8L2J1dHRvbj4KICAgICAgICA8L2Rpdj4KICAgICAgPC9kaXY+CiAgICAgIDxkaXYgc3R5bGU9ImRpc3BsYXk6ZmxleDtnYXA6NnB4O2ZsZXgtd3JhcDp3cmFwO2FsaWduLWl0ZW1zOmNlbnRlcjsiPgogICAgICAgIDxzcGFuIGlkPSJmcy1jaG9yZC1jb250cm9scyIgc3R5bGU9ImRpc3BsYXk6bm9uZTtnYXA6NnB4O2FsaWduLWl0ZW1zOmNlbnRlcjsiPgogICAgICAgICAgPGJ1dHRvbiBjbGFzcz0ibWluaS1idG4iIG9uY2xpY2s9InNoaWZ0UmVtb3RlQ2hvcmRLZXkoLTEpIj5Ub20gLTwvYnV0dG9uPgogICAgICAgICAgPGJ1dHRvbiBjbGFzcz0ibWluaS1idG4iIG9uY2xpY2s9InNoaWZ0UmVtb3RlQ2hvcmRLZXkoMSkiPlRvbSArPC9idXR0b24+CiAgICAgICAgICA8YnV0dG9uIGNsYXNzPSJtaW5pLWJ0biIgaWQ9ImJ0bi1mcy1jaG9yZC1zY3JvbGwiIG9uY2xpY2s9InRvZ2dsZVJlbW90ZUNob3JkQXV0b1Njcm9sbCgpIj7ih6MgU2Nyb2xsPC9idXR0b24+CiAgICAgICAgPC9zcGFuPgogICAgICAgIDxidXR0b24gY2xhc3M9Im1pbmktYnRuIiBvbmNsaWNrPSJzZW5kQ21kKCcxMDA3JykiPuKWtiBQTEFZPC9idXR0b24+CiAgICAgICAgPGJ1dHRvbiBjbGFzcz0ibWluaS1idG4iIG9uY2xpY2s9InNlbmRDbWQoJzEwMDgnKSI+4p2a4p2aPC9idXR0b24+CiAgICAgICAgPGJ1dHRvbiBjbGFzcz0ibWluaS1idG4iIG9uY2xpY2s9InNlbmRDbWQoJzEwMTYnKSI+4pagIFNUT1A8L2J1dHRvbj4KICAgICAgICA8YnV0dG9uIGNsYXNzPSJtaW5pLWJ0biIgb25jbGljaz0idHJpZ2dlckZhZGVPdXQ1cygpIj7ihpggNXM8L2J1dHRvbj4KICAgICAgICA8YnV0dG9uIGNsYXNzPSJtaW5pLWJ0biIgc3R5bGU9ImJhY2tncm91bmQ6I2M5YTQ0OTtjb2xvcjojMDAwO2JvcmRlci1jb2xvcjojZmZmOyIgb25jbGljaz0idG9nZ2xlTHlyaWNzRnVsbHNjcmVlbihmYWxzZSkiPuKclSBGZWNoYXI8L2J1dHRvbj4KICAgICAgPC9kaXY+CiAgICA8L2Rpdj4KICAgIDxkaXYgY2xhc3M9Imx5cmljcy1mcy1ib2R5IiBpZD0iZnMtYm9keS1seXJpY3MiPgogICAgICA8ZGl2IGNsYXNzPSJseXJpY3MtZnMtY3VyIiBpZD0ibHlyaWNzLWZzLWN1ci10ZXh0Ij5BZ3VhcmRhbmRvIGxldHJhLi4uPC9kaXY+CiAgICAgIDxkaXYgY2xhc3M9Imx5cmljcy1mcy1uZXh0IiBpZD0ibHlyaWNzLWZzLW5leHQtdGV4dCI+PC9kaXY+CiAgICA8L2Rpdj4KICAgIDxkaXYgY2xhc3M9ImNob3JkLWZzLWJvZHkiIGlkPSJmcy1ib2R5LWNob3JkcyIgc3R5bGU9ImRpc3BsYXk6bm9uZTsiPjwvZGl2PgogIDwvZGl2PgoKICA8c2NyaXB0PgogICAgY29uc3QgVU5JVFlfU0xJREVSID0gNzA4OyAvLyBDdXJ2YSBxdcOhcnRpY2EgZmllbCBhbyBSRUFQRVI6IDcwOCA9IDAuMCBkQiwgMTAwMCA9ICsxMi4wIGRCCiAgICBsZXQgcGxheVN0YXRlID0gMCwgcGxheVBvcyA9IDAsIHJlcGVhdFN0YXRlID0gMDsKICAgIGxldCByZWdpb25zID0gW10sIHRyYWNrcyA9IFtdLCBwcm9qZWN0VGFicyA9IFtdOwogICAgbGV0IHRyYWNrc0V4cGFuZGVkID0gdHJ1ZTsKICAgIGxldCBsYXN0VHJhY2tTaWduYXR1cmUgPSAnJzsKICAgIGxldCBkcmFnZ2luZ1RyYWNrSWQgPSBudWxsOwogICAgbGV0IGxhc3RWb2xTZW50QXQgPSAwOwogICAgbGV0IHZvaWNlT25seUFjdGl2ZSA9IGZhbHNlOwogICAgbGV0IHNhdmVkTXV0ZVN0YXRlID0gbnVsbDsKCiAgICBsZXQgaG9seXJpY3NDZmcgPSB7CiAgICAgIGF1dG9TeW5jOiB0cnVlLAogICAgICBjaDogMTYsCiAgICAgIGJhc2VOb3RlOiAxLAogICAgICBwcmV2Tm90ZTogMTI0LAogICAgICBuZXh0Tm90ZTogMTI1LAogICAgICBibGFja05vdGU6IDEyNgogICAgfTsKCiAgICBmdW5jdGlvbiBsb2FkSG9seXJpY3NDZmcoKSB7CiAgICAgIHRyeSB7CiAgICAgICAgY29uc3QgcmF3ID0gbG9jYWxTdG9yYWdlLmdldEl0ZW0oJ2RveGFfcmVtb3RlX2hvbHlyaWNzX2NmZycpOwogICAgICAgIGlmIChyYXcpIGhvbHlyaWNzQ2ZnID0gT2JqZWN0LmFzc2lnbihob2x5cmljc0NmZywgSlNPTi5wYXJzZShyYXcpKTsKICAgICAgfSBjYXRjaCAoZSkge30KICAgICAgZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2Noay1hdXRvLWhvbHlyaWNzJykuY2hlY2tlZCA9ICEhaG9seXJpY3NDZmcuYXV0b1N5bmM7CiAgICAgIGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdjZmctbWlkaS1jaCcpLnZhbHVlID0gaG9seXJpY3NDZmcuY2g7CiAgICAgIGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdjZmctbWlkaS1iYXNlJykudmFsdWUgPSBob2x5cmljc0NmZy5iYXNlTm90ZTsKICAgICAgZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2NmZy1taWRpLXByZXYnKS52YWx1ZSA9IGhvbHlyaWNzQ2ZnLnByZXZOb3RlOwogICAgICBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnY2ZnLW1pZGktbmV4dCcpLnZhbHVlID0gaG9seXJpY3NDZmcubmV4dE5vdGU7CiAgICAgIGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdjZmctbWlkaS1ibGFjaycpLnZhbHVlID0gaG9seXJpY3NDZmcuYmxhY2tOb3RlOwogICAgICB1cGRhdGVIb2x5cmljc1N1bW1hcnkoKTsKICAgIH0KCiAgICBmdW5jdGlvbiBzYXZlSG9seXJpY3NDZmcoKSB7CiAgICAgIGhvbHlyaWNzQ2ZnLmF1dG9TeW5jID0gISFkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnY2hrLWF1dG8taG9seXJpY3MnKS5jaGVja2VkOwogICAgICBob2x5cmljc0NmZy5jaCA9IE1hdGgubWF4KDEsIE1hdGgubWluKDE2LCBwYXJzZUludChkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnY2ZnLW1pZGktY2gnKS52YWx1ZSwgMTApIHx8IDE2KSk7CiAgICAgIGhvbHlyaWNzQ2ZnLmJhc2VOb3RlID0gTWF0aC5tYXgoMCwgTWF0aC5taW4oMTI3LCBwYXJzZUludChkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnY2ZnLW1pZGktYmFzZScpLnZhbHVlLCAxMCkgfHwgMSkpOwogICAgICBob2x5cmljc0NmZy5wcmV2Tm90ZSA9IE1hdGgubWF4KDAsIE1hdGgubWluKDEyNywgcGFyc2VJbnQoZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2NmZy1taWRpLXByZXYnKS52YWx1ZSwgMTApIHx8IDEyNCkpOwogICAgICBob2x5cmljc0NmZy5uZXh0Tm90ZSA9IE1hdGgubWF4KDAsIE1hdGgubWluKDEyNywgcGFyc2VJbnQoZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2NmZy1taWRpLW5leHQnKS52YWx1ZSwgMTApIHx8IDEyNSkpOwogICAgICBob2x5cmljc0NmZy5ibGFja05vdGUgPSBNYXRoLm1heCgwLCBNYXRoLm1pbigxMjcsIHBhcnNlSW50KGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdjZmctbWlkaS1ibGFjaycpLnZhbHVlLCAxMCkgfHwgMTI2KSk7CiAgICAgIHRyeSB7IGxvY2FsU3RvcmFnZS5zZXRJdGVtKCdkb3hhX3JlbW90ZV9ob2x5cmljc19jZmcnLCBKU09OLnN0cmluZ2lmeShob2x5cmljc0NmZykpOyB9IGNhdGNoIChlKSB7fQogICAgICB1cGRhdGVIb2x5cmljc1N1bW1hcnkoKTsKICAgIH0KCiAgICBmdW5jdGlvbiB1cGRhdGVIb2x5cmljc1N1bW1hcnkoKSB7CiAgICAgIGNvbnN0IGVsID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2hvbHlyaWNzLWNmZy1zdW1tYXJ5Jyk7CiAgICAgIGlmIChlbCkgewogICAgICAgIGVsLnRleHRDb250ZW50ID0gYENoICR7aG9seXJpY3NDZmcuY2h9IOKAoiBBYmFzOiAke2hvbHlyaWNzQ2ZnLmJhc2VOb3RlfSsgfCBBbnQ6ICR7aG9seXJpY3NDZmcucHJldk5vdGV9IHwgUHLDs3g6ICR7aG9seXJpY3NDZmcubmV4dE5vdGV9IHwgTGltcGFyOiAke2hvbHlyaWNzQ2ZnLmJsYWNrTm90ZX1gOwogICAgICB9CiAgICB9CgogICAgZnVuY3Rpb24gdG9nZ2xlSG9seXJpY3NDZmcoKSB7CiAgICAgIGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdob2x5cmljcy1jZmctcGFuZWwnKS5jbGFzc0xpc3QudG9nZ2xlKCdvcGVuJyk7CiAgICB9CgogICAgZnVuY3Rpb24gc2hvd01pZGlUb2FzdChtc2cpIHsKICAgICAgY29uc3QgdCA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdtaWRpLXRvYXN0Jyk7CiAgICAgIGlmICghdCkgcmV0dXJuOwogICAgICB0LnRleHRDb250ZW50ID0gbXNnOwogICAgICB0LnN0eWxlLmRpc3BsYXkgPSAnaW5saW5lLWJsb2NrJzsKICAgICAgY2xlYXJUaW1lb3V0KHdpbmRvdy5fbWlkaVRvYXN0VGltZXIpOwogICAgICB3aW5kb3cuX21pZGlUb2FzdFRpbWVyID0gc2V0VGltZW91dCgoKSA9PiB7IHQuc3R5bGUuZGlzcGxheSA9ICdub25lJzsgfSwgMTgwMCk7CiAgICB9CgogICAgZnVuY3Rpb24gZmlyZU1pZGlUcmlnZ2VyKG5vdGUsIGxhYmVsKSB7CiAgICAgIGNvbnN0IGNoID0gaG9seXJpY3NDZmcuY2ggfHwgMTY7CiAgICAgIGNvbnN0IG4gPSBNYXRoLm1heCgwLCBNYXRoLm1pbigxMjcsIHBhcnNlSW50KG5vdGUsIDEwKSB8fCAwKSk7CiAgICAgIHNlbmRDbWQoYFNFVC9FWFRTVEFURS9ET1hBX1BMQVlMSVNUL01JRElfVFJJRy8ke2NofToke259OjEwMGAsIGZhbHNlKTsKICAgICAgc2hvd01pZGlUb2FzdChgJHtsYWJlbH0gKENoICR7Y2h9IOKAoiBOb3RhICR7bn0pYCk7CiAgICB9CgogICAgZnVuY3Rpb24gZ2V0QWN0aXZlVGFiSW5kZXgoKSB7CiAgICAgIGNvbnN0IGFjdGl2ZSA9IHByb2plY3RUYWJzLmZpbmQodCA9PiB0LmFjdGl2ZSk7CiAgICAgIHJldHVybiBhY3RpdmUgPyBhY3RpdmUuaWR4IDogMDsKICAgIH0KCiAgICBmdW5jdGlvbiBzZW5kSG9seXJpY3NBY3Rpb24oYWN0aW9uKSB7CiAgICAgIGlmIChhY3Rpb24gPT09ICdQUkVWJykgZmlyZU1pZGlUcmlnZ2VyKGhvbHlyaWNzQ2ZnLnByZXZOb3RlLCAn4peAIE3DunNpY2EgQW50LicpOwogICAgICBlbHNlIGlmIChhY3Rpb24gPT09ICdORVhUJykgZmlyZU1pZGlUcmlnZ2VyKGhvbHlyaWNzQ2ZnLm5leHROb3RlLCAnUHLDs3hpbWEgTcO6c2ljYSDilrYnKTsKICAgICAgZWxzZSBpZiAoYWN0aW9uID09PSAnQkxBQ0tPVVQnKSBmaXJlTWlkaVRyaWdnZXIoaG9seXJpY3NDZmcuYmxhY2tOb3RlLCAn4qybIFRlbGEgTGltcGEnKTsKICAgICAgZWxzZSBpZiAoYWN0aW9uID09PSAnQ1VSUkVOVCcpIHsKICAgICAgICBjb25zdCBpZHggPSBnZXRBY3RpdmVUYWJJbmRleCgpOwogICAgICAgIGZpcmVNaWRpVHJpZ2dlcihob2x5cmljc0NmZy5iYXNlTm90ZSArIGlkeCwgYOKWtiBNw7pzaWNhICR7aWR4ICsgMX1gKTsKICAgICAgfQogICAgfQoKICAgIGZ1bmN0aW9uIHNlbmRDbWQoY29tbWFuZFN0ciwgcmVmcmVzaEFmdGVyID0gdHJ1ZSkgewogICAgICBmZXRjaCgnL18vJyArIGNvbW1hbmRTdHIsIHsgY2FjaGU6ICduby1zdG9yZScgfSkKICAgICAgICAudGhlbigoKSA9PiB7IGlmIChyZWZyZXNoQWZ0ZXIpIHNldFRpbWVvdXQocmVmcmVzaEFsbCwgOTApOyB9KQogICAgICAgIC5jYXRjaCgoKSA9PiB7fSk7CiAgICB9CgogICAgZnVuY3Rpb24gZm10VGltZShzZWMpIHsKICAgICAgaWYgKCFzZWMgfHwgc2VjIDwgMCkgcmV0dXJuICcwMDowMCc7CiAgICAgIGNvbnN0IG0gPSBNYXRoLmZsb29yKHNlYyAvIDYwKSwgcyA9IE1hdGguZmxvb3Ioc2VjICUgNjApOwogICAgICByZXR1cm4gU3RyaW5nKG0pLnBhZFN0YXJ0KDIsICcwJykgKyAnOicgKyBTdHJpbmcocykucGFkU3RhcnQoMiwgJzAnKTsKICAgIH0KCiAgICBmdW5jdGlvbiB2b2xUb0RiKHYpIHsKICAgICAgaWYgKHYgPD0gMC4wMDAwMSkgcmV0dXJuICct4oieIGRCJzsKICAgICAgY29uc3QgZGIgPSAyMCAqIE1hdGgubG9nMTAodik7CiAgICAgIHJldHVybiAoZGIgPiAwID8gJysnIDogJycpICsgZGIudG9GaXhlZCgxKSArICcgZEInOwogICAgfQoKICAgIC8vIEN1cnZhIHF1w6FydGljYSBmaWVsIGFvIFJFQVBFUjogMCAtPiAt4oieIGRCIHwgNzA4IC0+IDAuMCBkQiB8IDEwMDAgLT4gKzEyLjAgZEIgKHZvbCB+My45ODEpCiAgICBmdW5jdGlvbiB2b2xUb1NsaWRlcih2KSB7CiAgICAgIGlmICghdiB8fCB2IDw9IDApIHJldHVybiAwOwogICAgICByZXR1cm4gTWF0aC5taW4oMTAwMCwgTWF0aC5tYXgoMCwgTWF0aC5yb3VuZChNYXRoLnBvdyh2LCAwLjI1KSAqIFVOSVRZX1NMSURFUikpKTsKICAgIH0KICAgIGZ1bmN0aW9uIHNsaWRlclRvVm9sKHMpIHsKICAgICAgY29uc3QgbnVtID0gcGFyc2VGbG9hdChzKSB8fCAwOwogICAgICBpZiAobnVtIDw9IDApIHJldHVybiAwOwogICAgICByZXR1cm4gTWF0aC5wb3cobnVtIC8gVU5JVFlfU0xJREVSLCA0KTsKICAgIH0KCiAgICBmdW5jdGlvbiByZXNldFRyYWNrVm9sdW1lWmVyb0RiKHRyYWNrSWQpIHsKICAgICAgc2VuZENtZChgU0VUL1RSQUNLLyR7dHJhY2tJZH0vVk9MLzEuMDAwMDBgLCB0cnVlKTsKICAgIH0KCiAgICBmdW5jdGlvbiBqdW1wVG9TZWMoc2VjKSB7IHNlbmRDbWQoJ1NFVC9QT1MvJyArIE51bWJlcihzZWMpLnRvRml4ZWQoNCkpOyB9CgogICAgZnVuY3Rpb24gdG9nZ2xlTG9vcCgpIHsKICAgICAgc2VuZENtZCgnU0VUL1JFUEVBVC8tMScpOwogICAgfQoKICAgIGZ1bmN0aW9uIGxvb3BDdXJyZW50UmVnaW9uKCkgewogICAgICBjb25zdCBjdXJJZHggPSBnZXRDdXJyZW50UmVnaW9uSW5kZXgoKTsKICAgICAgaWYgKGN1cklkeCA8IDAgfHwgIXJlZ2lvbnNbY3VySWR4XSkgewogICAgICAgIHNlbmRDbWQoJ1NFVC9SRVBFQVQvLTEnKTsKICAgICAgICByZXR1cm47CiAgICAgIH0KICAgICAgY29uc3QgciA9IHJlZ2lvbnNbY3VySWR4XTsKICAgICAgLy8gRGVmaW5lIG9zIHBvbnRvcyBkZSBsb29wIGRhIHJlZ2nDo28gYXR1YWwgdmlhIEx1YSBTRU0gdm9sdGFyIG8gY3Vyc29yIGRlIHJlcHJvZHXDp8OjbyEKICAgICAgc2VuZENtZChgU0VUL0VYVFNUQVRFL0RPWEFfUExBWUxJU1QvTE9PUF9SR04vJHtyLnN0YXJ0LnRvRml4ZWQoNCl9OiR7ci5lbmQudG9GaXhlZCg0KX1gLCB0cnVlKTsKICAgICAgc2hvd01pZGlUb2FzdChg4p+zIExvb3AgYXRpdmFkbzogJHtyLm5hbWV9YCk7CiAgICB9CgogICAgZnVuY3Rpb24gc3dpdGNoUHJvamVjdFRhYlJlbGF0aXZlKGRpcikgewogICAgICBzZW5kQ21kKGRpciA8IDAgPyAnNDA4NjInIDogJzQwODYxJyk7CiAgICAgIGlmIChob2x5cmljc0NmZy5hdXRvU3luYykgewogICAgICAgIHNldFRpbWVvdXQoKCkgPT4gewogICAgICAgICAgZmlyZU1pZGlUcmlnZ2VyKGRpciA8IDAgPyBob2x5cmljc0NmZy5wcmV2Tm90ZSA6IGhvbHlyaWNzQ2ZnLm5leHROb3RlLCBkaXIgPCAwID8gJ+KXgCBIb2x5cmljcyBBbnQuJyA6ICdIb2x5cmljcyBQcsOzeC4g4pa2Jyk7CiAgICAgICAgfSwgMTgwKTsKICAgICAgfQogICAgfQoKICAgIGZ1bmN0aW9uIHN3aXRjaFByb2plY3RUYWJCeUluZGV4KGlkeCkgewogICAgICBpZiAoaWR4IDwgMCB8fCBpZHggPiAxOSkgcmV0dXJuOwogICAgICBzZW5kQ21kKFN0cmluZyg0NTAwMCArIGlkeCkpOwogICAgICBpZiAoaG9seXJpY3NDZmcuYXV0b1N5bmMpIHsKICAgICAgICBzZXRUaW1lb3V0KCgpID0+IHsKICAgICAgICAgIGZpcmVNaWRpVHJpZ2dlcihob2x5cmljc0NmZy5iYXNlTm90ZSArIGlkeCwgYOKWtiBIb2x5cmljcyBNw7pzaWNhICR7aWR4ICsgMX1gKTsKICAgICAgICB9LCAyMDApOwogICAgICB9CiAgICB9CgogICAgZnVuY3Rpb24gaXNWb2NhbFRyYWNrTmFtZShuYW1lKSB7CiAgICAgIHJldHVybiAvXGIodm9jYWxzfHZvY2FsfGxlYWRccyp2b2NhbHxiYWNrZ3JvdW5kXHMqdm9jYWxzfGJhY2tpbmd8Ymd2fHZvenx2b3plc3xjb3JvfGNob2lyKVxiL2kudGVzdChTdHJpbmcobmFtZSB8fCAnJykpOwogICAgfQoKICAgIGZ1bmN0aW9uIGlzQ2xpY2tHdWlkZVRyYWNrTmFtZShuYW1lKSB7CiAgICAgIHJldHVybiAvXGIobWV0cm9ub21lfG1ldHJvbm9tb3xjbGlja3xndWlhfGd1aWRlfGN1ZSlcYi9pLnRlc3QoU3RyaW5nKG5hbWUgfHwgJycpKTsKICAgIH0KCiAgICBmdW5jdGlvbiBpc0F1dG9tYXRpb25UcmFja05hbWUobmFtZSkgewogICAgICByZXR1cm4gLyhob2x5cmljc3xtaWRpfGx5cmljc3xsZXRyYSkvaS50ZXN0KFN0cmluZyhuYW1lIHx8ICcnKSk7CiAgICB9CgogICAgZnVuY3Rpb24gdG9nZ2xlVm9pY2VPbmx5TW9kZSgpIHsKICAgICAgY29uc3QgYnRuID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2J0bi12b2ljZS1vbmx5Jyk7CiAgICAgIGNvbnN0IGtlZXBDbGljayA9ICEhZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2Noay1rZWVwLWNsaWNrJyk/LmNoZWNrZWQ7CiAgICAgIGNvbnN0IHJlZ3VsYXJzID0gdHJhY2tzLmZpbHRlcih0ID0+IHQuaWQgPiAwKTsKICAgICAgaWYgKCFyZWd1bGFycy5sZW5ndGgpIHJldHVybjsKCiAgICAgIGlmICghdm9pY2VPbmx5QWN0aXZlKSB7CiAgICAgICAgc2F2ZWRNdXRlU3RhdGUgPSB7fTsKICAgICAgICBjb25zdCBjbWRzID0gW107CiAgICAgICAgcmVndWxhcnMuZm9yRWFjaCh0ID0+IHsKICAgICAgICAgIGNvbnN0IGlzTXV0ZWQgPSAodC5mbGFncyAmIDgpICE9PSAwOwogICAgICAgICAgc2F2ZWRNdXRlU3RhdGVbdC5pZF0gPSBpc011dGVkID8gMSA6IDA7CiAgICAgICAgICAvLyBOVU5DQSBtdXRhciBIb2x5cmljcyBNSURJIG5lbSBMeXJpY3MgKG1hbnRlbSBvcyBzbGlkZXMgcGFzc2FuZG8gbm9ybWFsbWVudGUhKQogICAgICAgICAgY29uc3Qga2VlcE9wZW4gPSBpc1ZvY2FsVHJhY2tOYW1lKHQubmFtZSkgfHwgaXNBdXRvbWF0aW9uVHJhY2tOYW1lKHQubmFtZSkgfHwgKGtlZXBDbGljayAmJiBpc0NsaWNrR3VpZGVUcmFja05hbWUodC5uYW1lKSk7CiAgICAgICAgICBjbWRzLnB1c2goYFNFVC9UUkFDSy8ke3QuaWR9L01VVEUvJHtrZWVwT3BlbiA/IDAgOiAxfWApOwogICAgICAgIH0pOwogICAgICAgIHZvaWNlT25seUFjdGl2ZSA9IHRydWU7CiAgICAgICAgYnRuLnRleHRDb250ZW50ID0gJ/CflIogUkVTVEFVUkFSIEJBTkRBIChTQUlSIERFIFPDkyBWT1opJzsKICAgICAgICBidG4uY2xhc3NOYW1lID0gJ2J0biBidG4tYWN0aXZlJzsKICAgICAgICBzZW5kQ21kKGNtZHMuam9pbignOycpKTsKICAgICAgfSBlbHNlIHsKICAgICAgICBjb25zdCBjbWRzID0gW107CiAgICAgICAgcmVndWxhcnMuZm9yRWFjaCh0ID0+IHsKICAgICAgICAgIGNvbnN0IHByZXYgPSAoc2F2ZWRNdXRlU3RhdGUgJiYgc2F2ZWRNdXRlU3RhdGVbdC5pZF0gIT09IHVuZGVmaW5lZCkgPyBzYXZlZE11dGVTdGF0ZVt0LmlkXSA6IDA7CiAgICAgICAgICBjbWRzLnB1c2goYFNFVC9UUkFDSy8ke3QuaWR9L01VVEUvJHtwcmV2fWApOwogICAgICAgIH0pOwogICAgICAgIHZvaWNlT25seUFjdGl2ZSA9IGZhbHNlOwogICAgICAgIHNhdmVkTXV0ZVN0YXRlID0gbnVsbDsKICAgICAgICBidG4udGV4dENvbnRlbnQgPSAn8J+OpCBTw5MgVk9aIChNVVRBUiBCQU5EQSknOwogICAgICAgIGJ0bi5jbGFzc05hbWUgPSAnYnRuIGJ0bi1nb2xkJzsKICAgICAgICBzZW5kQ21kKGNtZHMuam9pbignOycpKTsKICAgICAgfQogICAgfQoKICAgIGZ1bmN0aW9uIGdldEN1cnJlbnRSZWdpb25JbmRleCgpIHsKICAgICAgaWYgKCFyZWdpb25zLmxlbmd0aCkgcmV0dXJuIC0xOwogICAgICBmb3IgKGxldCBpID0gMDsgaSA8IHJlZ2lvbnMubGVuZ3RoOyBpKyspIHsKICAgICAgICBpZiAocGxheVBvcyA+PSByZWdpb25zW2ldLnN0YXJ0IC0gMC4wNSAmJiBwbGF5UG9zIDw9IHJlZ2lvbnNbaV0uZW5kICsgMC4wNSkgcmV0dXJuIGk7CiAgICAgIH0KICAgICAgZm9yIChsZXQgaSA9IHJlZ2lvbnMubGVuZ3RoIC0gMTsgaSA+PSAwOyBpLS0pIHsKICAgICAgICBpZiAocGxheVBvcyA+PSByZWdpb25zW2ldLnN0YXJ0KSByZXR1cm4gaTsKICAgICAgfQogICAgICByZXR1cm4gMDsKICAgIH0KCiAgICBmdW5jdGlvbiBqdW1wUmVsYXRpdmVSZWdpb24oZGVsdGEpIHsKICAgICAgaWYgKCFyZWdpb25zLmxlbmd0aCkgcmV0dXJuOwogICAgICBjb25zdCBjdXIgPSBnZXRDdXJyZW50UmVnaW9uSW5kZXgoKTsKICAgICAgY29uc3QgdGFyZ2V0ID0gTWF0aC5tYXgoMCwgTWF0aC5taW4ocmVnaW9ucy5sZW5ndGggLSAxLCBjdXIgKyBkZWx0YSkpOwogICAgICBqdW1wVG9TZWMocmVnaW9uc1t0YXJnZXRdLnN0YXJ0KTsKICAgIH0KCiAgICBmdW5jdGlvbiB0b2dnbGVUcmFja3NMaXN0KCkgewogICAgICB0cmFja3NFeHBhbmRlZCA9ICF0cmFja3NFeHBhbmRlZDsKICAgICAgZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3RyYWNrcy1jb250YWluZXInKS5zdHlsZS5kaXNwbGF5ID0gdHJhY2tzRXhwYW5kZWQgPyAnYmxvY2snIDogJ25vbmUnOwogICAgICBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnYnRuLXRvZ2dsZS10cmFja3MnKS50ZXh0Q29udGVudCA9IHRyYWNrc0V4cGFuZGVkID8gJ+KWsiBPY3VsdGFyIFRyYWNrcycgOiAn4pa8IE1vc3RyYXIgVHJhY2tzJzsKICAgIH0KCiAgICBmdW5jdGlvbiByZW5kZXJQbGF5bGlzdFRhYnMoKSB7CiAgICAgIGNvbnN0IGNvbnRhaW5lciA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdwbGF5bGlzdC10YWJzJyk7CiAgICAgIGNvbnN0IGNvdW50RWwgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgndGFicy1jb3VudCcpOwogICAgICBjb25zdCBoaW50RWwgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgncGxheWxpc3QtaGludCcpOwoKICAgICAgaWYgKHByb2plY3RUYWJzLmxlbmd0aCA+IDApIHsKICAgICAgICBjb3VudEVsLnRleHRDb250ZW50ID0gcHJvamVjdFRhYnMubGVuZ3RoOwogICAgICAgIGNvbnRhaW5lci5pbm5lckhUTUwgPSBwcm9qZWN0VGFicy5tYXAodGFiID0+IGAKICAgICAgICAgIDxidXR0b24gY2xhc3M9InBsYXlsaXN0LWl0ZW0gJHt0YWIuYWN0aXZlID8gJ2FjdGl2ZScgOiAnJ30iIG9uY2xpY2s9InN3aXRjaFByb2plY3RUYWJCeUluZGV4KCR7dGFiLmlkeH0pIj4KICAgICAgICAgICAgPHNwYW4gY2xhc3M9InBsYXlsaXN0LWlkeCI+JHt0YWIuaWR4ICsgMX08L3NwYW4+CiAgICAgICAgICAgIDxzcGFuIHN0eWxlPSJvdmVyZmxvdzpoaWRkZW47dGV4dC1vdmVyZmxvdzplbGxpcHNpczt3aGl0ZS1zcGFjZTpub3dyYXA7Ij4ke3RhYi5uYW1lfTwvc3Bhbj4KICAgICAgICAgIDwvYnV0dG9uPgogICAgICAgIGApLmpvaW4oJycpOwogICAgICAgIGhpbnRFbC50ZXh0Q29udGVudCA9ICfinJMgU2luY3Jvbml6YWRvIGNvbSBhcyBhYmFzIGFiZXJ0YXMgZG8gUkVBUEVSICsgZ2F0aWxob3MgTUlESSBwcm9udG9zIHAvIEhvbHlyaWNzLic7CiAgICAgIH0gZWxzZSB7CiAgICAgICAgY291bnRFbC50ZXh0Q29udGVudCA9ICcx4oCTOCc7CiAgICAgICAgbGV0IGh0bWwgPSAnJzsKICAgICAgICBmb3IgKGxldCBpID0gMDsgaSA8IDg7IGkrKykgewogICAgICAgICAgaHRtbCArPSBgCiAgICAgICAgICAgIDxidXR0b24gY2xhc3M9InBsYXlsaXN0LWl0ZW0iIG9uY2xpY2s9InN3aXRjaFByb2plY3RUYWJCeUluZGV4KCR7aX0pIj4KICAgICAgICAgICAgICA8c3BhbiBjbGFzcz0icGxheWxpc3QtaWR4Ij4ke2kgKyAxfTwvc3Bhbj4KICAgICAgICAgICAgICA8c3Bhbj5Qcm9qZXRvIC8gQWJhICR7aSArIDF9PC9zcGFuPgogICAgICAgICAgICA8L2J1dHRvbj5gOwogICAgICAgIH0KICAgICAgICBjb250YWluZXIuaW5uZXJIVE1MID0gaHRtbDsKICAgICAgICBoaW50RWwudGV4dENvbnRlbnQgPSAnRGljYTogcm9kZSBvIHNjcmlwdCBET1hBX1BsYXlsaXN0X1N5bmMubHVhICh2Mi4wKSBubyBSRUFQRVIgcGFyYSBleGliaXIgbm9tZXMgZGFzIG3DunNpY2FzIGUgZGlzcGFyYXIgTUlESSBhbyBIb2x5cmljcy4nOwogICAgICB9CiAgICB9CgogICAgZnVuY3Rpb24gcmVuZGVyUmVnaW9ucygpIHsKICAgICAgZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3JlZ2lvbnMtY291bnQnKS50ZXh0Q29udGVudCA9IHJlZ2lvbnMubGVuZ3RoOwogICAgICBjb25zdCBjdXJJZHggPSBnZXRDdXJyZW50UmVnaW9uSW5kZXgoKTsKICAgICAgY29uc3QgcHJldiA9IGN1cklkeCA+IDAgPyByZWdpb25zW2N1cklkeCAtIDFdIDogbnVsbDsKICAgICAgY29uc3QgY3VyID0gY3VySWR4ID49IDAgPyByZWdpb25zW2N1cklkeF0gOiBudWxsOwogICAgICBjb25zdCBuZXh0ID0gKGN1cklkeCA+PSAwICYmIGN1cklkeCA8IHJlZ2lvbnMubGVuZ3RoIC0gMSkgPyByZWdpb25zW2N1cklkeCArIDFdIDogbnVsbDsKCiAgICAgIGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdyZ24tcHJldi1uYW1lJykudGV4dENvbnRlbnQgPSBwcmV2ID8gcHJldi5uYW1lIDogJ+KAlCc7CiAgICAgIGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdyZ24tY3VyLW5hbWUnKS50ZXh0Q29udGVudCA9IGN1ciA/IGN1ci5uYW1lIDogJ1NlbSByZWdpw7VlcyBubyBwcm9qZXRvJzsKICAgICAgZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3Jnbi1uZXh0LW5hbWUnKS50ZXh0Q29udGVudCA9IG5leHQgPyBuZXh0Lm5hbWUgOiAn4oCUJzsKCiAgICAgIGxldCBwY3QgPSAwOwogICAgICBpZiAoY3VyICYmIGN1ci5lbmQgPiBjdXIuc3RhcnQpIHsKICAgICAgICBwY3QgPSBNYXRoLm1heCgwLCBNYXRoLm1pbigxMDAsICgocGxheVBvcyAtIGN1ci5zdGFydCkgLyAoY3VyLmVuZCAtIGN1ci5zdGFydCkpICogMTAwKSk7CiAgICAgIH0KICAgICAgZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3Jnbi1wcm9ncmVzcycpLnN0eWxlLndpZHRoID0gcGN0LnRvRml4ZWQoMSkgKyAnJSc7CgogICAgICBjb25zdCBwaWxsc0VsID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3Jnbi1waWxscycpOwogICAgICBwaWxsc0VsLmlubmVySFRNTCA9IHJlZ2lvbnMubWFwKChyLCBpKSA9PiBgCiAgICAgICAgPGJ1dHRvbiBjbGFzcz0icmVnaW9uLXBpbGwgJHtpID09PSBjdXJJZHggPyAnYWN0aXZlJyA6ICcnfSIgb25jbGljaz0ianVtcFRvU2VjKCR7ci5zdGFydH0pIj4ke3IubmFtZX08L2J1dHRvbj4KICAgICAgYCkuam9pbignJyk7CiAgICAgIGlmIChjdXIgJiYgdHlwZW9mIHN5bmNDaG9yZFRlbGVwcm9tcHRlclRvUmVnaW9uID09PSAnZnVuY3Rpb24nKSB7CiAgICAgICAgc3luY0Nob3JkVGVsZXByb21wdGVyVG9SZWdpb24oY3VySWR4LCBjdXIubmFtZSk7CiAgICAgIH0KICAgIH0KCiAgICBmdW5jdGlvbiByZW5kZXJRdWlja011dGVzKCkgewogICAgICBjb25zdCBxdWlja0VsID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3F1aWNrLW11dGVzJyk7CiAgICAgIGNvbnN0IHRhcmdldHMgPSB0cmFja3MuZmlsdGVyKHQgPT4KICAgICAgICB0LmlkID4gMCAmJiAvXihCQVRFUklBfElOU1RSVU1FTlRPUyBDT00gVFJBU1RFU3xURUNMQURPU3xNZXRyb25vbWV8R3VpYXxWb2NhbHN8QmFja2dyb3VuZCBWb2NhbHN8Q29udGludW91cyBQYWR8QmFzc3xBY291c3RpYyBHdWl0YXJzfEVsZWN0cmljIEd1aXRhcnN8UGlhbm98S2V5cykkL2kudGVzdCh0Lm5hbWUudHJpbSgpKQogICAgICApOwogICAgICBpZiAoIXRhcmdldHMubGVuZ3RoKSB7CiAgICAgICAgcXVpY2tFbC5pbm5lckhUTUwgPSAnPGRpdiBzdHlsZT0iZm9udC1zaXplOjExcHg7Y29sb3I6IzcxNzE3YTsiPkFicmEgdW0gcHJvamV0byBET1hBIG5vIFJFQVBFUiBwYXJhIGF0aXZhciBvcyBhdGFsaG9zIGRlIGJhbmRhLjwvZGl2Pic7CiAgICAgICAgcmV0dXJuOwogICAgICB9CiAgICAgIHF1aWNrRWwuaW5uZXJIVE1MID0gdGFyZ2V0cy5tYXAodCA9PiB7CiAgICAgICAgY29uc3QgaXNNdXRlZCA9ICh0LmZsYWdzICYgOCkgIT09IDA7CiAgICAgICAgcmV0dXJuIGAKICAgICAgICAgIDxidXR0b24gY2xhc3M9InF1aWNrLWJ0biAke2lzTXV0ZWQgPyAnbXV0ZWQnIDogJyd9IiBvbmNsaWNrPSJzZW5kQ21kKCdTRVQvVFJBQ0svJHt0LmlkfS9NVVRFLy0xJykiPgogICAgICAgICAgICA8c3Bhbj4ke3QubmFtZX08L3NwYW4+CiAgICAgICAgICAgIDxzcGFuIGNsYXNzPSJxdWljay1zdWIiPiR7aXNNdXRlZCA/ICdNVVRBRE8nIDogJ0FUSVZPJ308L3NwYW4+CiAgICAgICAgICA8L2J1dHRvbj5gOwogICAgICB9KS5qb2luKCcnKTsKICAgIH0KCiAgICBmdW5jdGlvbiBzZXRUcmFja1Bhbih0cmFja0lkLCBwYW5WYWwpIHsKICAgICAgc2VuZENtZChgU0VUL1RSQUNLLyR7dHJhY2tJZH0vUEFOLyR7cGFuVmFsfWApOwogICAgfQoKICAgIGZ1bmN0aW9uIG9uVm9sU3RhcnQodHJhY2tJZCkgewogICAgICBkcmFnZ2luZ1RyYWNrSWQgPSB0cmFja0lkOwogICAgfQoKICAgIGZ1bmN0aW9uIG9uVm9sSW5wdXQodHJhY2tJZCwgc2xpZGVyVmFsKSB7CiAgICAgIGRyYWdnaW5nVHJhY2tJZCA9IHRyYWNrSWQ7CiAgICAgIGNvbnN0IHYgPSBzbGlkZXJUb1ZvbChzbGlkZXJWYWwpOwogICAgICBjb25zdCBsYmwgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgndHJrLWRiLScgKyB0cmFja0lkKTsKICAgICAgaWYgKGxibCkgbGJsLnRleHRDb250ZW50ID0gdm9sVG9EYih2KTsKICAgICAgY29uc3Qgbm93ID0gRGF0ZS5ub3coKTsKICAgICAgaWYgKG5vdyAtIGxhc3RWb2xTZW50QXQgPj0gNTApIHsKICAgICAgICBsYXN0Vm9sU2VudEF0ID0gbm93OwogICAgICAgIHNlbmRDbWQoJ1NFVC9UUkFDSy8nICsgdHJhY2tJZCArICcvVk9MLycgKyB2LnRvRml4ZWQoNSksIGZhbHNlKTsKICAgICAgfQogICAgfQoKICAgIGZ1bmN0aW9uIG9uVm9sRW5kKHRyYWNrSWQsIHNsaWRlclZhbCkgewogICAgICBjb25zdCB2ID0gc2xpZGVyVG9Wb2woc2xpZGVyVmFsKTsKICAgICAgc2VuZENtZCgnU0VUL1RSQUNLLycgKyB0cmFja0lkICsgJy9WT0wvJyArIHYudG9GaXhlZCg1KSwgdHJ1ZSk7CiAgICAgIHNldFRpbWVvdXQoKCkgPT4geyBpZiAoZHJhZ2dpbmdUcmFja0lkID09PSB0cmFja0lkKSBkcmFnZ2luZ1RyYWNrSWQgPSBudWxsOyB9LCAyMjApOwogICAgfQoKICAgIGZ1bmN0aW9uIGJ1aWxkVHJhY2tIdG1sKHQpIHsKICAgICAgY29uc3QgaXNGb2xkZXIgPSAodC5mbGFncyAmIDEpICE9PSAwOwogICAgICBjb25zdCBzbGlkZXJWYWwgPSB2b2xUb1NsaWRlcih0LnZvbCk7CiAgICAgIHJldHVybiBgCiAgICAgICAgPGRpdiBjbGFzcz0idHJhY2stcm93ICR7aXNGb2xkZXIgPyAnZm9sZGVyJyA6ICcnfSIgaWQ9InRyay1yb3ctJHt0LmlkfSI+CiAgICAgICAgICA8ZGl2IGNsYXNzPSJ0cmFjay10b3AiPgogICAgICAgICAgICA8ZGl2IGNsYXNzPSJ0cmFjay10aXRsZSI+PHNwYW4gY2xhc3M9InRyYWNrLW51bSI+JHt0LmlkID09PSAwID8gJ00nIDogdC5pZH08L3NwYW4+JHtpc0ZvbGRlciA/ICfwn5OBICcgOiAnJ30ke3QubmFtZX08L2Rpdj4KICAgICAgICAgICAgPGRpdiBjbGFzcz0idHJhY2stY29udHJvbHMiPgogICAgICAgICAgICAgICR7dC5pZCA+IDAgPyBgCiAgICAgICAgICAgICAgICA8ZGl2IGNsYXNzPSJwYW4tZ3JvdXAiPgogICAgICAgICAgICAgICAgICA8YnV0dG9uIGNsYXNzPSJwYW4tYnRuIiBpZD0idHJrLXBhbkwtJHt0LmlkfSIgb25jbGljaz0ic2V0VHJhY2tQYW4oJHt0LmlkfSwgLTEpIj5MPC9idXR0b24+CiAgICAgICAgICAgICAgICAgIDxidXR0b24gY2xhc3M9InBhbi1idG4iIGlkPSJ0cmstcGFuQy0ke3QuaWR9IiBvbmNsaWNrPSJzZXRUcmFja1Bhbigke3QuaWR9LCAwKSI+QzwvYnV0dG9uPgogICAgICAgICAgICAgICAgICA8YnV0dG9uIGNsYXNzPSJwYW4tYnRuIiBpZD0idHJrLXBhblItJHt0LmlkfSIgb25jbGljaz0ic2V0VHJhY2tQYW4oJHt0LmlkfSwgMSkiPlI8L2J1dHRvbj4KICAgICAgICAgICAgICAgIDwvZGl2PgogICAgICAgICAgICAgICAgPGJ1dHRvbiBjbGFzcz0ibWluaS1idG4iIGlkPSJ0cmstc29sby0ke3QuaWR9IiBvbmNsaWNrPSJzZW5kQ21kKCdTRVQvVFJBQ0svJHt0LmlkfS9TT0xPLy0xJykiPlNPTE88L2J1dHRvbj4KICAgICAgICAgICAgICBgIDogJyd9CiAgICAgICAgICAgICAgPGJ1dHRvbiBjbGFzcz0ibWluaS1idG4iIGlkPSJ0cmstbXV0ZS0ke3QuaWR9IiBvbmNsaWNrPSJzZW5kQ21kKCdTRVQvVFJBQ0svJHt0LmlkfS9NVVRFLy0xJykiPk1VVEU8L2J1dHRvbj4KICAgICAgICAgICAgPC9kaXY+CiAgICAgICAgICA8L2Rpdj4KICAgICAgICAgIDxkaXYgY2xhc3M9InZvbC1yb3ciPgogICAgICAgICAgICA8ZGl2IGNsYXNzPSJ2b2wtc2xpZGVyLXdyYXAiPgogICAgICAgICAgICAgIDxkaXYgY2xhc3M9InZvbC16ZXJvLW1hcmsiIHRpdGxlPSIwLjAgZEIiPjwvZGl2PgogICAgICAgICAgICAgIDxpbnB1dCB0eXBlPSJyYW5nZSIgY2xhc3M9InZvbC1zbGlkZXIiIGlkPSJ0cmstdm9sLSR7dC5pZH0iIG1pbj0iMCIgbWF4PSIxMDAwIiBzdGVwPSIxIiB2YWx1ZT0iJHtzbGlkZXJWYWx9IgogICAgICAgICAgICAgICAgb25wb2ludGVyZG93bj0ib25Wb2xTdGFydCgke3QuaWR9KSIKICAgICAgICAgICAgICAgIG9udG91Y2hzdGFydD0ib25Wb2xTdGFydCgke3QuaWR9KSIKICAgICAgICAgICAgICAgIG9uaW5wdXQ9Im9uVm9sSW5wdXQoJHt0LmlkfSwgdGhpcy52YWx1ZSkiCiAgICAgICAgICAgICAgICBvbmNoYW5nZT0ib25Wb2xFbmQoJHt0LmlkfSwgdGhpcy52YWx1ZSkiCiAgICAgICAgICAgICAgICBvbnBvaW50ZXJ1cD0ib25Wb2xFbmQoJHt0LmlkfSwgdGhpcy52YWx1ZSkiIC8+CiAgICAgICAgICAgIDwvZGl2PgogICAgICAgICAgICA8YnV0dG9uIGNsYXNzPSJ2b2wtZGIiIGlkPSJ0cmstZGItJHt0LmlkfSIgb25jbGljaz0icmVzZXRUcmFja1ZvbHVtZVplcm9EYigke3QuaWR9KSIgdGl0bGU9IlRvcXVlIHBhcmEgdm9sdGFyIGEgMC4wIGRCIj4ke3ZvbFRvRGIodC52b2wpfTwvYnV0dG9uPgogICAgICAgICAgPC9kaXY+CiAgICAgICAgPC9kaXY+YDsKICAgIH0KCiAgICBmdW5jdGlvbiByZW5kZXJNaXhlckluUGxhY2UoKSB7CiAgICAgIGNvbnN0IHNpZyA9IHRyYWNrcy5tYXAodCA9PiBgJHt0LmlkfToke3QubmFtZX06JHt0LmZsYWdzICYgMX1gKS5qb2luKCd8Jyk7CiAgICAgIGlmIChzaWcgIT09IGxhc3RUcmFja1NpZ25hdHVyZSkgewogICAgICAgIGxhc3RUcmFja1NpZ25hdHVyZSA9IHNpZzsKICAgICAgICBjb25zdCBtYXN0ZXIgPSB0cmFja3MuZmluZCh0ID0+IHQuaWQgPT09IDApOwogICAgICAgIGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdtYXN0ZXItY29udGFpbmVyJykuaW5uZXJIVE1MID0gbWFzdGVyID8gYnVpbGRUcmFja0h0bWwobWFzdGVyKSA6ICcnOwogICAgICAgIGNvbnN0IHJlZ3VsYXJzID0gdHJhY2tzLmZpbHRlcih0ID0+IHQuaWQgPiAwKTsKICAgICAgICBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgndHJhY2tzLWNvbnRhaW5lcicpLmlubmVySFRNTCA9IHJlZ3VsYXJzLm1hcChidWlsZFRyYWNrSHRtbCkuam9pbignJyk7CiAgICAgIH0KCiAgICAgIHRyYWNrcy5mb3JFYWNoKHQgPT4gewogICAgICAgIGNvbnN0IGlzTXV0ZWQgPSAodC5mbGFncyAmIDgpICE9PSAwOwogICAgICAgIGNvbnN0IGlzU29sbyA9ICh0LmZsYWdzICYgMTYpICE9PSAwOwoKICAgICAgICBjb25zdCBtdXRlQnRuID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3Ryay1tdXRlLScgKyB0LmlkKTsKICAgICAgICBpZiAobXV0ZUJ0bikgbXV0ZUJ0bi5jbGFzc05hbWUgPSAnbWluaS1idG4gJyArIChpc011dGVkID8gJ211dGUtb24nIDogJycpOwoKICAgICAgICBpZiAodC5pZCA+IDApIHsKICAgICAgICAgIGNvbnN0IHNvbG9CdG4gPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgndHJrLXNvbG8tJyArIHQuaWQpOwogICAgICAgICAgaWYgKHNvbG9CdG4pIHNvbG9CdG4uY2xhc3NOYW1lID0gJ21pbmktYnRuICcgKyAoaXNTb2xvID8gJ3NvbG8tb24nIDogJycpOwoKICAgICAgICAgIGNvbnN0IHBMID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3Ryay1wYW5MLScgKyB0LmlkKTsKICAgICAgICAgIGNvbnN0IHBDID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3Ryay1wYW5DLScgKyB0LmlkKTsKICAgICAgICAgIGNvbnN0IHBSID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3Ryay1wYW5SLScgKyB0LmlkKTsKICAgICAgICAgIGlmIChwTCAmJiBwQyAmJiBwUikgewogICAgICAgICAgICBwTC5jbGFzc05hbWUgPSAncGFuLWJ0biAnICsgKHQucGFuIDw9IC0wLjUgPyAnYWN0aXZlJyA6ICcnKTsKICAgICAgICAgICAgcEMuY2xhc3NOYW1lID0gJ3Bhbi1idG4gJyArICh0LnBhbiA+IC0wLjUgJiYgdC5wYW4gPCAwLjUgPyAnYWN0aXZlJyA6ICcnKTsKICAgICAgICAgICAgcFIuY2xhc3NOYW1lID0gJ3Bhbi1idG4gJyArICh0LnBhbiA+PSAwLjUgPyAnYWN0aXZlJyA6ICcnKTsKICAgICAgICAgIH0KICAgICAgICB9CgogICAgICAgIGlmIChkcmFnZ2luZ1RyYWNrSWQgIT09IHQuaWQpIHsKICAgICAgICAgIGNvbnN0IHNsaWRlciA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCd0cmstdm9sLScgKyB0LmlkKTsKICAgICAgICAgIGNvbnN0IGRiTGJsID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3Ryay1kYi0nICsgdC5pZCk7CiAgICAgICAgICBpZiAoc2xpZGVyKSBzbGlkZXIudmFsdWUgPSB2b2xUb1NsaWRlcih0LnZvbCk7CiAgICAgICAgICBpZiAoZGJMYmwpIGRiTGJsLnRleHRDb250ZW50ID0gdm9sVG9EYih0LnZvbCk7CiAgICAgICAgfQogICAgICB9KTsKICAgIH0KCiAgICBmdW5jdGlvbiBwYXJzZVJlYXBlclJlc3BvbnNlKHRleHQpIHsKICAgICAgY29uc3QgbGluZXMgPSB0ZXh0LnNwbGl0KCdcbicpOwogICAgICBjb25zdCBuZXdUcmFja3MgPSBbXSwgbmV3UmVnaW9ucyA9IFtdOwogICAgICBsZXQgZ290UmVnaW9ucyA9IGZhbHNlLCBnb3RUcmFja3MgPSBmYWxzZSwgZ290RXh0VGFicyA9IGZhbHNlOwoKICAgICAgbGluZXMuZm9yRWFjaChsaW5lID0+IHsKICAgICAgICBjb25zdCBwID0gbGluZS5zcGxpdCgnXHQnKTsKICAgICAgICBpZiAocFswXSA9PT0gJ1RSQU5TUE9SVCcpIHsKICAgICAgICAgIHBsYXlTdGF0ZSA9IHBhcnNlSW50KHBbMV0sIDEwKSB8fCAwOwogICAgICAgICAgcGxheVBvcyA9IHBhcnNlRmxvYXQocFsyXSkgfHwgMDsKICAgICAgICAgIHJlcGVhdFN0YXRlID0gcGFyc2VJbnQocFszXSwgMTApIHx8IDA7CiAgICAgICAgICBjb25zdCBiZWF0U3RyID0gcFs0XSB8fCAnMS4xJzsKICAgICAgICAgIGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCd0aW1lLXBvcycpLnRleHRDb250ZW50ID0gZm10VGltZShwbGF5UG9zKTsKICAgICAgICAgIGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdiZWF0LXBvcycpLnRleHRDb250ZW50ID0gJ0NvbXAuICcgKyBiZWF0U3RyLnNwbGl0KCcuJykuc2xpY2UoMCwgMikuam9pbignLicpOwogICAgICAgICAgY29uc3QgZG90ID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2Nvbm4tZG90Jyk7CiAgICAgICAgICBjb25zdCBpc1BsYXlpbmcgPSAocGxheVN0YXRlICYgMSkgIT09IDA7CiAgICAgICAgICBjb25zdCBpc1BhdXNlZCA9IChwbGF5U3RhdGUgJiAyKSAhPT0gMDsKICAgICAgICAgIGRvdC5jbGFzc05hbWUgPSAnZG90ICcgKyAoaXNQbGF5aW5nID8gJ3BsYXlpbmcnIDogJycpOwogICAgICAgICAgZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2Nvbm4tdGV4dCcpLnRleHRDb250ZW50ID0gaXNQbGF5aW5nID8gJ1RPQ0FORE8nIDogKGlzUGF1c2VkID8gJ1BBVVNBRE8nIDogJ0NPTkVDVEFETycpOwogICAgICAgICAgY29uc3QgYnRuUGF1c2UgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnYnRuLXBhdXNlJyk7CiAgICAgICAgICBpZiAoYnRuUGF1c2UpIHsKICAgICAgICAgICAgYnRuUGF1c2UuY2xhc3NOYW1lID0gJ2J0biAnICsgKGlzUGF1c2VkID8gJ2J0bi1hY3RpdmUnIDogJycpOwogICAgICAgICAgICBidG5QYXVzZS50ZXh0Q29udGVudCA9IGlzUGF1c2VkID8gJ+KdmuKdmiBQQVVTQURPJyA6ICfinZrinZogUEFVU0UnOwogICAgICAgICAgfQogICAgICAgICAgY29uc3QgYnRuUmVwID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2J0bi1yZXBlYXQnKTsKICAgICAgICAgIGJ0blJlcC5jbGFzc05hbWUgPSAnYnRuICcgKyAocmVwZWF0U3RhdGUgPyAnYnRuLWFjdGl2ZScgOiAnJyk7CiAgICAgICAgICBidG5SZXAudGV4dENvbnRlbnQgPSByZXBlYXRTdGF0ZSA/ICfin7MgTE9PUDogT04nIDogJ+KfsyBMT09QJzsKICAgICAgICB9IGVsc2UgaWYgKHBbMF0gPT09ICdUUkFDSycpIHsKICAgICAgICAgIGdvdFRyYWNrcyA9IHRydWU7CiAgICAgICAgICBuZXdUcmFja3MucHVzaCh7CiAgICAgICAgICAgIGlkOiBwYXJzZUludChwWzFdLCAxMCkgfHwgMCwKICAgICAgICAgICAgbmFtZTogcFsyXSB8fCAoJ1RyYWNrICcgKyBwWzFdKSwKICAgICAgICAgICAgZmxhZ3M6IHBhcnNlSW50KHBbM10sIDEwKSB8fCAwLAogICAgICAgICAgICB2b2w6IHBhcnNlRmxvYXQocFs0XSkgfHwgMCwKICAgICAgICAgICAgcGFuOiBwYXJzZUZsb2F0KHBbNV0pIHx8IDAKICAgICAgICAgIH0pOwogICAgICAgIH0gZWxzZSBpZiAocFswXSA9PT0gJ1JFR0lPTicpIHsKICAgICAgICAgIGdvdFJlZ2lvbnMgPSB0cnVlOwogICAgICAgICAgbmV3UmVnaW9ucy5wdXNoKHsKICAgICAgICAgICAgbmFtZTogcFsxXSB8fCAoJ1JlZ2nDo28gJyArIHBbMl0pLAogICAgICAgICAgICBpZDogcGFyc2VJbnQocFsyXSwgMTApIHx8IDAsCiAgICAgICAgICAgIHN0YXJ0OiBwYXJzZUZsb2F0KHBbM10pIHx8IDAsCiAgICAgICAgICAgIGVuZDogcGFyc2VGbG9hdChwWzRdKSB8fCAwCiAgICAgICAgICB9KTsKICAgICAgICB9IGVsc2UgaWYgKHBbMF0gPT09ICdFWFRTVEFURScgJiYgcFsxXSA9PT0gJ0RPWEFfUExBWUxJU1QnICYmIHBbMl0gPT09ICdGQURFT1VUX1NUQVRFJykgewogICAgICAgICAgY29uc3QgaXNGYWRpbmcgPSAocFszXSB8fCAnJykudHJpbSgpID09PSAnMSc7CiAgICAgICAgICBjb25zdCBidG5GYWRlID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2J0bi1mYWRlb3V0Jyk7CiAgICAgICAgICBpZiAoYnRuRmFkZSkgewogICAgICAgICAgICBidG5GYWRlLmNsYXNzTmFtZSA9ICdidG4gJyArIChpc0ZhZGluZyA/ICdidG4tYWN0aXZlJyA6ICcnKTsKICAgICAgICAgICAgYnRuRmFkZS50ZXh0Q29udGVudCA9IGlzRmFkaW5nID8gJ+KGmCBGQURJTkcgKDVzKS4uLicgOiAn4oaYIEZBREUgT1VUICg1cyknOwogICAgICAgICAgfQogICAgICAgIH0gZWxzZSBpZiAocFswXSA9PT0gJ0VYVFNUQVRFJyAmJiBwWzFdID09PSAnRE9YQV9QTEFZTElTVCcgJiYgcFsyXSA9PT0gJ1BST0pfU1RBVEUnKSB7CiAgICAgICAgICB1cGRhdGVSZW1vdGVQcm9qU3RhdGVVaShkZWNvZGVVUklDb21wb25lbnQocFszXSB8fCAnJykpOwogICAgICAgIH0gZWxzZSBpZiAocFswXSA9PT0gJ0VYVFNUQVRFJyAmJiBwWzFdID09PSAnRE9YQV9QTEFZTElTVCcgJiYgcFsyXSA9PT0gJ0NIT1JEX1RYVCcpIHsKICAgICAgICAgIGNvbnN0IHJhd0MgPSAocFszXSB8fCAnJykucmVwbGFjZSgvXFxuL2csICdcbicpOwogICAgICAgICAgb25SZWNlaXZlTHVhQ2hvcmRUeHQocmF3Qyk7CiAgICAgICAgfSBlbHNlIGlmIChwWzBdID09PSAnRVhUU1RBVEUnICYmIHBbMV0gPT09ICdET1hBX1BMQVlMSVNUJyAmJiBwWzJdID09PSAnTFlSSUNTJykgewogICAgICAgICAgY29uc3QgcmF3THlyID0gKHBbM10gfHwgJycpOwogICAgICAgICAgY29uc3QgcGFydHNMeXIgPSByYXdMeXIuc3BsaXQoJ3x8fCcpOwogICAgICAgICAgY29uc3QgY3VyVHh0ID0gKHBhcnRzTHlyWzBdIHx8ICcnKS5yZXBsYWNlKC9cXG4vZywgJ1xuJykudHJpbSgpOwogICAgICAgICAgY29uc3Qgbnh0VHh0ID0gKHBhcnRzTHlyWzFdIHx8ICcnKS5yZXBsYWNlKC9cXG4vZywgJ1xuJykudHJpbSgpOwogICAgICAgICAgdXBkYXRlTHlyaWNzRGlzcGxheShjdXJUeHQsIG54dFR4dCk7CiAgICAgICAgfSBlbHNlIGlmIChwWzBdID09PSAnRVhUU1RBVEUnICYmIHBbMV0gPT09ICdET1hBX1BMQVlMSVNUJyAmJiBwWzJdID09PSAnVEFCUycpIHsKICAgICAgICAgIGdvdEV4dFRhYnMgPSB0cnVlOwogICAgICAgICAgY29uc3QgcmF3ID0gKHBbM10gfHwgJycpLnRyaW0oKTsKICAgICAgICAgIGlmIChyYXcpIHsKICAgICAgICAgICAgcHJvamVjdFRhYnMgPSByYXcuc3BsaXQoJ3wnKS5tYXAoaXRlbSA9PiB7CiAgICAgICAgICAgICAgY29uc3QgcGFydHMgPSBpdGVtLnNwbGl0KCc6Jyk7CiAgICAgICAgICAgICAgcmV0dXJuIHsKICAgICAgICAgICAgICAgIGlkeDogcGFyc2VJbnQocGFydHNbMF0sIDEwKSB8fCAwLAogICAgICAgICAgICAgICAgYWN0aXZlOiBwYXJ0c1sxXSA9PT0gJzEnLAogICAgICAgICAgICAgICAgbmFtZTogcGFydHMuc2xpY2UoMikuam9pbignOicpIHx8ICdQcm9qZXRvJwogICAgICAgICAgICAgIH07CiAgICAgICAgICAgIH0pOwogICAgICAgICAgfSBlbHNlIHsKICAgICAgICAgICAgcHJvamVjdFRhYnMgPSBbXTsKICAgICAgICAgIH0KICAgICAgICB9CiAgICAgIH0pOwoKICAgICAgaWYgKGdvdFRyYWNrcykgeyB0cmFja3MgPSBuZXdUcmFja3M7IHJlbmRlclF1aWNrTXV0ZXMoKTsgcmVuZGVyTWl4ZXJJblBsYWNlKCk7IH0KICAgICAgaWYgKGdvdFJlZ2lvbnMpIHsgcmVnaW9ucyA9IG5ld1JlZ2lvbnMuc29ydCgoYSwgYikgPT4gYS5zdGFydCAtIGIuc3RhcnQpOyB9CiAgICAgIGlmIChnb3RFeHRUYWJzKSB7IHJlbmRlclBsYXlsaXN0VGFicygpOyB9CiAgICAgIHJlbmRlclJlZ2lvbnMoKTsKICAgIH0KCiAgICBmdW5jdGlvbiB1cGRhdGVMeXJpY3NEaXNwbGF5KGN1clR4dCwgbnh0VHh0KSB7CiAgICAgIGNvbnN0IGRpc3BsYXlDdXIgPSBjdXJUeHQgfHwgKG54dFR4dCA/ICfigJQgKEFndWFyZGFuZG8gZW50cmFkYSkg4oCUJyA6ICdTZW0gbGV0cmEgbmEgdHJhY2sgIkx5cmljcyInKTsKICAgICAgY29uc3QgZGlzcGxheU54dCA9IG54dFR4dCA/ICgnUHLDs3hpbWE6ICcgKyBueHRUeHQpIDogJyc7CiAgICAgIGNvbnN0IGVsQ3VyID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2x5cmljcy1jdXItdGV4dCcpOwogICAgICBjb25zdCBlbE54dCA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdseXJpY3MtbmV4dC10ZXh0Jyk7CiAgICAgIGlmIChlbEN1cikgZWxDdXIudGV4dENvbnRlbnQgPSBkaXNwbGF5Q3VyOwogICAgICBpZiAoZWxOeHQpIHsKICAgICAgICBlbE54dC50ZXh0Q29udGVudCA9IGRpc3BsYXlOeHQ7CiAgICAgICAgZWxOeHQuc3R5bGUuZGlzcGxheSA9IGRpc3BsYXlOeHQgPyAnYmxvY2snIDogJ25vbmUnOwogICAgICB9CiAgICAgIGNvbnN0IGZzQ3VyID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2x5cmljcy1mcy1jdXItdGV4dCcpOwogICAgICBjb25zdCBmc054dCA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdseXJpY3MtZnMtbmV4dC10ZXh0Jyk7CiAgICAgIGlmIChmc0N1cikgZnNDdXIudGV4dENvbnRlbnQgPSBkaXNwbGF5Q3VyOwogICAgICBpZiAoZnNOeHQpIHsKICAgICAgICBmc054dC50ZXh0Q29udGVudCA9IGRpc3BsYXlOeHQ7CiAgICAgICAgZnNOeHQuc3R5bGUuZGlzcGxheSA9IGRpc3BsYXlOeHQgPyAnYmxvY2snIDogJ25vbmUnOwogICAgICB9CiAgICB9CgogICAgZnVuY3Rpb24gdG9nZ2xlTHlyaWNzRnVsbHNjcmVlbihvcGVuKSB7CiAgICAgIGNvbnN0IG92ID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2x5cmljcy1mcy1vdmVybGF5Jyk7CiAgICAgIGlmICghb3YpIHJldHVybjsKICAgICAgb3YuY2xhc3NMaXN0LnRvZ2dsZSgnb3BlbicsICEhb3Blbik7CiAgICAgIGlmIChvcGVuICYmIGRvY3VtZW50LmRvY3VtZW50RWxlbWVudC5yZXF1ZXN0RnVsbHNjcmVlbikgewogICAgICAgIGRvY3VtZW50LmRvY3VtZW50RWxlbWVudC5yZXF1ZXN0RnVsbHNjcmVlbigpLmNhdGNoKCgpID0+IHt9KTsKICAgICAgfSBlbHNlIGlmICghb3BlbiAmJiBkb2N1bWVudC5mdWxsc2NyZWVuRWxlbWVudCAmJiBkb2N1bWVudC5leGl0RnVsbHNjcmVlbikgewogICAgICAgIGRvY3VtZW50LmV4aXRGdWxsc2NyZWVuKCkuY2F0Y2goKCkgPT4ge30pOwogICAgICB9CiAgICB9CgogICAgZnVuY3Rpb24gYXBwbHlEb3hhU3RhbmRhcmROb3coKSB7CiAgICAgIHNlbmRDbWQoJ1NFVC9FWFRTVEFURS9ET1hBX1BMQVlMSVNUL0FQUExZX1NURC8xJywgdHJ1ZSk7CiAgICAgIHNob3dNaWRpVG9hc3QoJ+KaoSBQYWRyw6NvIFIvTCArIGxvb3BNSURJIGFwbGljYWRvIScpOwogICAgfQoKICAgIGxldCBwb2xsVGljayA9IDA7CiAgICBmdW5jdGlvbiByZWZyZXNoQWxsKCkgewogICAgICBmZXRjaCgnL18vVFJBTlNQT1JUO1RSQUNLO1JFR0lPTjtHRVQvRVhUU1RBVEUvRE9YQV9QTEFZTElTVC9UQUJTO0dFVC9FWFRTVEFURS9ET1hBX1BMQVlMSVNUL0xZUklDUztHRVQvRVhUU1RBVEUvRE9YQV9QTEFZTElTVC9GQURFT1VUX1NUQVRFO0dFVC9FWFRTVEFURS9ET1hBX1BMQVlMSVNUL0NIT1JEX1RYVDtHRVQvRVhUU1RBVEUvRE9YQV9QTEFZTElTVC9QUk9KX1NUQVRFJywgeyBjYWNoZTogJ25vLXN0b3JlJyB9KQogICAgICAgIC50aGVuKHIgPT4geyBpZiAoIXIub2spIHRocm93IG5ldyBFcnJvcignSFRUUCAnICsgci5zdGF0dXMpOyByZXR1cm4gci50ZXh0KCk7IH0pCiAgICAgICAgLnRoZW4odHh0ID0+IHsgY29uc2VjdXRpdmVQb2xsRXJyb3JzID0gMDsgdHJ5IHsgcGFyc2VSZWFwZXJSZXNwb25zZSh0eHQpOyB9IGNhdGNoIChlKSB7IGNvbnNvbGUuZXJyb3IoZSk7IH0gfSkKICAgICAgICAuY2F0Y2goKCkgPT4gewogICAgICAgICAgY29uc2VjdXRpdmVQb2xsRXJyb3JzKys7CiAgICAgICAgICBpZiAoY29uc2VjdXRpdmVQb2xsRXJyb3JzID49IDMpIHsKICAgICAgICAgICAgZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2Nvbm4tZG90JykuY2xhc3NOYW1lID0gJ2RvdCBvZmZsaW5lJzsKICAgICAgICAgICAgZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2Nvbm4tdGV4dCcpLnRleHRDb250ZW50ID0gJ0Rlc2NvbmVjdGFkbyc7CiAgICAgICAgICB9CiAgICAgICAgfSk7CiAgICB9CgogICAgbGV0IGNvbnNlY3V0aXZlUG9sbEVycm9ycyA9IDA7CiAgICBmdW5jdGlvbiBwb2xsTG9vcCgpIHsKICAgICAgcG9sbFRpY2srKzsKICAgICAgY29uc3QgcmVxID0gKHBvbGxUaWNrICUgNSA9PT0gMSkKICAgICAgICA/ICcvXy9UUkFOU1BPUlQ7VFJBQ0s7UkVHSU9OO0dFVC9FWFRTVEFURS9ET1hBX1BMQVlMSVNUL1RBQlM7R0VUL0VYVFNUQVRFL0RPWEFfUExBWUxJU1QvTFlSSUNTO0dFVC9FWFRTVEFURS9ET1hBX1BMQVlMSVNUL0ZBREVPVVRfU1RBVEU7R0VUL0VYVFNUQVRFL0RPWEFfUExBWUxJU1QvQ0hPUkRfVFhUO0dFVC9FWFRTVEFURS9ET1hBX1BMQVlMSVNUL1BST0pfU1RBVEUnCiAgICAgICAgOiAnL18vVFJBTlNQT1JUO1RSQUNLO0dFVC9FWFRTVEFURS9ET1hBX1BMQVlMSVNUL0xZUklDUztHRVQvRVhUU1RBVEUvRE9YQV9QTEFZTElTVC9GQURFT1VUX1NUQVRFJzsKICAgICAgZmV0Y2gocmVxLCB7IGNhY2hlOiAnbm8tc3RvcmUnIH0pCiAgICAgICAgLnRoZW4ociA9PiB7CiAgICAgICAgICBpZiAoIXIub2spIHRocm93IG5ldyBFcnJvcignSFRUUCAnICsgci5zdGF0dXMpOwogICAgICAgICAgcmV0dXJuIHIudGV4dCgpOwogICAgICAgIH0pCiAgICAgICAgLnRoZW4odHh0ID0+IHsKICAgICAgICAgIGNvbnNlY3V0aXZlUG9sbEVycm9ycyA9IDA7CiAgICAgICAgICB0cnkgeyBwYXJzZVJlYXBlclJlc3BvbnNlKHR4dCk7IH0gY2F0Y2ggKGUpIHsgY29uc29sZS5lcnJvcignRE9YQSBSZW1vdGUgcGFyc2UgZXJyb3I6JywgZSk7IH0KICAgICAgICB9KQogICAgICAgIC5jYXRjaCgoKSA9PiB7CiAgICAgICAgICBjb25zZWN1dGl2ZVBvbGxFcnJvcnMrKzsKICAgICAgICAgIGlmIChjb25zZWN1dGl2ZVBvbGxFcnJvcnMgPj0gMykgewogICAgICAgICAgICBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnY29ubi1kb3QnKS5jbGFzc05hbWUgPSAnZG90IG9mZmxpbmUnOwogICAgICAgICAgICBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnY29ubi10ZXh0JykudGV4dENvbnRlbnQgPSAnRGVzY29uZWN0YWRvJzsKICAgICAgICAgIH0KICAgICAgICB9KQogICAgICAgIC5maW5hbGx5KCgpID0+IHNldFRpbWVvdXQocG9sbExvb3AsIDI1MCkpOwogICAgfQoKCiAgICBmdW5jdGlvbiBzZW5kUHJvakNtZChjbWQpIHsKICAgICAgY29uc3QgcGF5bG9hZCA9IERhdGUubm93KCkgKyAnOicgKyBjbWQ7CiAgICAgIHNlbmRDbWQoJ1NFVC9FWFRTVEFURS9ET1hBX1BMQVlMSVNUL1BST0pfQ01ELycgKyBlbmNvZGVVUklDb21wb25lbnQocGF5bG9hZCksIGZhbHNlKTsKICAgICAgc2hvd01pZGlUb2FzdCgn8J+TuiBUZWzDo286ICcgKyBjbWQucmVwbGFjZSgnVEhFTUU6JywgJ1RlbWEgJykpOwogICAgfQoKICAgIGZ1bmN0aW9uIHVwZGF0ZVJlbW90ZVByb2pTdGF0ZVVpKHJhd1ZhbCkgewogICAgICBpZiAoIXJhd1ZhbCkgcmV0dXJuOwogICAgICBjb25zdCBwYXJ0cyA9IFN0cmluZyhyYXdWYWwpLnNwbGl0KCd8Jyk7CiAgICAgIGNvbnN0IG1vZGUgPSAocGFydHNbMF0gfHwgJycpLnRvVXBwZXJDYXNlKCk7CiAgICAgIGNvbnN0IGZvbGxvd0x5ciA9IHBhcnRzWzJdID09PSAnMSc7CiAgICAgIGNvbnN0IGlzRXhwID0gcGFydHNbM10gPT09ICcxJzsKICAgICAgY29uc3QgcHJldmlldyA9IHBhcnRzLnNsaWNlKDQpLmpvaW4oJ3wnKTsKCiAgICAgIGNvbnN0IGJhZGdlID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3JlbS1wcm9qLWxpdmUtYmFkZ2UnKTsKICAgICAgY29uc3QgcHJldkVsID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3JlbS1wcm9qLWxpdmUtcHJldmlldycpOwogICAgICBjb25zdCBiUmVhcGVyID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3JlbS1wcm9qLWJ0bi1yZWFwZXInKTsKICAgICAgY29uc3QgYkV4cCA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdyZW0tcHJvai1idG4tZXhwJyk7CiAgICAgIGlmIChiYWRnZSkgYmFkZ2UudGV4dENvbnRlbnQgPSBtb2RlIHx8ICdDT05FQ1RBRE8nOwogICAgICBpZiAocHJldkVsICYmIHByZXZpZXcpIHByZXZFbC50ZXh0Q29udGVudCA9ICfwn5O6IE5vIFRlbMOjbzogJyArIHByZXZpZXc7CiAgICAgIGlmIChiUmVhcGVyKSBiUmVhcGVyLmNsYXNzTmFtZSA9ICdidG4gJyArIChmb2xsb3dMeXIgPyAnYnRuLWFjdGl2ZScgOiAnJyk7CiAgICAgIGlmIChiRXhwKSBiRXhwLmNsYXNzTmFtZSA9ICdidG4gJyArIChpc0V4cCA/ICdidG4tYWN0aXZlJyA6ICcnKTsKICAgIH0KCiAgICBmdW5jdGlvbiB0cmlnZ2VyRmFkZU91dDVzKCkgewogICAgICBzZW5kQ21kKCdTRVQvRVhUU1RBVEUvRE9YQV9QTEFZTElTVC9GQURFT1VULzUnLCB0cnVlKTsKICAgICAgc2hvd01pZGlUb2FzdCgn4oaYIEZhZGUgT3V0IDVzIGluaWNpYWRvLi4uJyk7CiAgICB9CgogICAgLy8gPT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PQogICAgLy8gQ09OVElOVU9VUyBQQURTICgxMiBUT05TIENST03DgVRJQ09TIOKAlCBXRUIgQVVESU8gQVBJIDEwMCUgT0ZGTElORSkKICAgIC8vID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0KICAgIGNvbnN0IFBBRF9LRVlTID0gWwogICAgICB7IGs6ICdDJywgIHJlbDogJ0FtJywgIGY6IDEzMC44MSB9LCB7IGs6ICdDIycsIHJlbDogJ0JibScsIGY6IDEzOC41OSB9LAogICAgICB7IGs6ICdEJywgIHJlbDogJ0JtJywgIGY6IDE0Ni44MyB9LCB7IGs6ICdFYicsIHJlbDogJ0NtJywgIGY6IDE1NS41NiB9LAogICAgICB7IGs6ICdFJywgIHJlbDogJ0MjbScsIGY6IDE2NC44MSB9LCB7IGs6ICdGJywgIHJlbDogJ0RtJywgIGY6IDE3NC42MSB9LAogICAgICB7IGs6ICdGIycsIHJlbDogJ0VibScsIGY6IDE4NS4wMCB9LCB7IGs6ICdHJywgIHJlbDogJ0VtJywgIGY6IDE5Ni4wMCB9LAogICAgICB7IGs6ICdBYicsIHJlbDogJ0ZtJywgIGY6IDIwNy42NSB9LCB7IGs6ICdBJywgIHJlbDogJ0YjbScsIGY6IDIyMC4wMCB9LAogICAgICB7IGs6ICdCYicsIHJlbDogJ0dtJywgIGY6IDIzMy4wOCB9LCB7IGs6ICdCJywgIHJlbDogJ0cjbScsIGY6IDI0Ni45NCB9CiAgICBdOwogICAgbGV0IHBhZEN0eCA9IG51bGwsIHBhZEZpbHRlciA9IG51bGwsIHBhZE1hc3RlckdhaW4gPSBudWxsLCBwYWRDdXJyZW50Vm9pY2UgPSBudWxsOwogICAgbGV0IHBhZEFjdGl2ZUtleSA9IG51bGwsIHBhZFZvbCA9IDAuNzUsIHBhZEN1dG9mZiA9IDExMDAsIHBhZFRpbWJyZSA9ICd3YXJtJzsKCiAgICBmdW5jdGlvbiByZW5kZXJSZW1vdGVQYWRHcmlkKCkgewogICAgICBjb25zdCBncmlkID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3JlbW90ZS1wYWQtZ3JpZCcpOwogICAgICBpZiAoIWdyaWQpIHJldHVybjsKICAgICAgZ3JpZC5pbm5lckhUTUwgPSBQQURfS0VZUy5tYXAoaXRlbSA9PiBgCiAgICAgICAgPGJ1dHRvbiBjbGFzcz0icGFkLWtleSAke3BhZEFjdGl2ZUtleSA9PT0gaXRlbS5rID8gJ2FjdGl2ZScgOiAnJ30iIGlkPSJycGFkLSR7aXRlbS5rLnJlcGxhY2UoJyMnLCdzJyl9IiBvbmNsaWNrPSJ0b2dnbGVSZW1vdGVQYWRLZXkoJyR7aXRlbS5rfScpIj4KICAgICAgICAgIDxzdHJvbmc+JHtpdGVtLmt9PC9zdHJvbmc+CiAgICAgICAgICA8c3Bhbj4ke2l0ZW0ucmVsfTwvc3Bhbj4KICAgICAgICA8L2J1dHRvbj4KICAgICAgYCkuam9pbignJyk7CiAgICAgIGNvbnN0IHN0ID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3BhZC1zdGF0dXMtdHh0Jyk7CiAgICAgIGlmIChzdCkgc3QudGV4dENvbnRlbnQgPSBwYWRBY3RpdmVLZXkgPyAoJ1RPQ0FORE86ICcgKyBwYWRBY3RpdmVLZXkpIDogJ09GRic7CiAgICB9CgogICAgZnVuY3Rpb24gZW5zdXJlUmVtb3RlUGFkQXVkaW8oKSB7CiAgICAgIGlmICghcGFkQ3R4KSB7CiAgICAgICAgY29uc3QgQUMgPSB3aW5kb3cuQXVkaW9Db250ZXh0IHx8IHdpbmRvdy53ZWJraXRBdWRpb0NvbnRleHQ7CiAgICAgICAgaWYgKCFBQykgcmV0dXJuIG51bGw7CiAgICAgICAgcGFkQ3R4ID0gbmV3IEFDKCk7CiAgICAgICAgcGFkRmlsdGVyID0gcGFkQ3R4LmNyZWF0ZUJpcXVhZEZpbHRlcigpOwogICAgICAgIHBhZEZpbHRlci50eXBlID0gJ2xvd3Bhc3MnOwogICAgICAgIHBhZEZpbHRlci5mcmVxdWVuY3kudmFsdWUgPSBwYWRDdXRvZmY7CiAgICAgICAgcGFkRmlsdGVyLlEudmFsdWUgPSAwLjc7CiAgICAgICAgcGFkTWFzdGVyR2FpbiA9IHBhZEN0eC5jcmVhdGVHYWluKCk7CiAgICAgICAgcGFkTWFzdGVyR2Fpbi5nYWluLnZhbHVlID0gcGFkVm9sOwogICAgICAgIHBhZEZpbHRlci5jb25uZWN0KHBhZE1hc3RlckdhaW4pOwogICAgICAgIHBhZE1hc3RlckdhaW4uY29ubmVjdChwYWRDdHguZGVzdGluYXRpb24pOwogICAgICB9CiAgICAgIGlmIChwYWRDdHguc3RhdGUgPT09ICdzdXNwZW5kZWQnKSBwYWRDdHgucmVzdW1lKCkuY2F0Y2goKCkgPT4ge30pOwogICAgICByZXR1cm4gcGFkQ3R4OwogICAgfQoKICAgIGZ1bmN0aW9uIGZhZGVPdXRSZW1vdGVWb2ljZSh2b2ljZSwgZHVyU2VjKSB7CiAgICAgIGlmICghdm9pY2UgfHwgIXBhZEN0eCkgcmV0dXJuOwogICAgICBjb25zdCBub3cgPSBwYWRDdHguY3VycmVudFRpbWU7CiAgICAgIGNvbnN0IGQgPSBNYXRoLm1heCgwLjMsIGR1clNlYyB8fCAzLjApOwogICAgICB0cnkgewogICAgICAgIHZvaWNlLmdhaW4uZ2Fpbi5jYW5jZWxTY2hlZHVsZWRWYWx1ZXMobm93KTsKICAgICAgICB2b2ljZS5nYWluLmdhaW4uc2V0VmFsdWVBdFRpbWUoTWF0aC5tYXgoMC4wMDAxLCB2b2ljZS5nYWluLmdhaW4udmFsdWUpLCBub3cpOwogICAgICAgIHZvaWNlLmdhaW4uZ2Fpbi5saW5lYXJSYW1wVG9WYWx1ZUF0VGltZSgwLjAwMDEsIG5vdyArIGQpOwogICAgICAgIHNldFRpbWVvdXQoKCkgPT4gewogICAgICAgICAgKHZvaWNlLm9zY3MgfHwgW10pLmZvckVhY2gobyA9PiB7IHRyeSB7IG8uc3RvcCgpOyBvLmRpc2Nvbm5lY3QoKTsgfSBjYXRjaCAoZSkge30gfSk7CiAgICAgICAgICB0cnkgeyB2b2ljZS5nYWluLmRpc2Nvbm5lY3QoKTsgfSBjYXRjaCAoZSkge30KICAgICAgICB9LCBkICogMTAwMCArIDE1MCk7CiAgICAgIH0gY2F0Y2ggKGUpIHt9CiAgICB9CgogICAgZnVuY3Rpb24gdG9nZ2xlUmVtb3RlUGFkS2V5KGtleU5hbWUpIHsKICAgICAgaWYgKHBhZEFjdGl2ZUtleSA9PT0ga2V5TmFtZSkgewogICAgICAgIHN0b3BSZW1vdGVQYWQoKTsKICAgICAgICByZXR1cm47CiAgICAgIH0KICAgICAgY29uc3QgY3R4ID0gZW5zdXJlUmVtb3RlUGFkQXVkaW8oKTsKICAgICAgaWYgKCFjdHgpIHJldHVybjsKICAgICAgY29uc3QgaXRlbSA9IFBBRF9LRVlTLmZpbmQoeCA9PiB4LmsgPT09IGtleU5hbWUpOwogICAgICBpZiAoIWl0ZW0pIHJldHVybjsKCiAgICAgIGNvbnN0IHByZXZWb2ljZSA9IHBhZEN1cnJlbnRWb2ljZTsKICAgICAgY29uc3Qgdm9pY2VHYWluID0gY3R4LmNyZWF0ZUdhaW4oKTsKICAgICAgY29uc3Qgbm93ID0gY3R4LmN1cnJlbnRUaW1lOwogICAgICBjb25zdCBmYWRlU2VjID0gMy4yOwogICAgICB2b2ljZUdhaW4uZ2Fpbi5zZXRWYWx1ZUF0VGltZSgwLjAwMDEsIG5vdyk7CiAgICAgIHZvaWNlR2Fpbi5nYWluLmxpbmVhclJhbXBUb1ZhbHVlQXRUaW1lKDEuMCwgbm93ICsgZmFkZVNlYyk7CiAgICAgIHZvaWNlR2Fpbi5jb25uZWN0KHBhZEZpbHRlcik7CgogICAgICBjb25zdCBzaGltbWVyQW10ID0gcGFkVGltYnJlID09PSAnc2hpbW1lcicgPyAwLjY1IDogKHBhZFRpbWJyZSA9PT0gJ2RlZXAnID8gMC4wOCA6IDAuMjUpOwogICAgICBjb25zdCByYXRpb3MgPSBbMC41LCAxLjAsIDEuNDk4MywgMi4wLCAyLjUxOThdOwogICAgICBjb25zdCBkZXR1bmVzID0gWy04LCA3LCAtNSwgOSwgLTExXTsKICAgICAgY29uc3Qgb3NjcyA9IFtdOwoKICAgICAgcmF0aW9zLmZvckVhY2goKHIsIGlkeCkgPT4gewogICAgICAgIGNvbnN0IG8xID0gY3R4LmNyZWF0ZU9zY2lsbGF0b3IoKTsKICAgICAgICBjb25zdCBvMiA9IGN0eC5jcmVhdGVPc2NpbGxhdG9yKCk7CiAgICAgICAgY29uc3QgZyA9IGN0eC5jcmVhdGVHYWluKCk7CiAgICAgICAgbzEudHlwZSA9IGlkeCA9PT0gMCA/ICdzaW5lJyA6ICdzYXd0b290aCc7CiAgICAgICAgbzIudHlwZSA9IGlkeCA+PSAzID8gJ3RyaWFuZ2xlJyA6ICdzYXd0b290aCc7CiAgICAgICAgbzEuZnJlcXVlbmN5LnZhbHVlID0gaXRlbS5mICogcjsKICAgICAgICBvMi5mcmVxdWVuY3kudmFsdWUgPSBpdGVtLmYgKiByOwogICAgICAgIG8xLmRldHVuZS52YWx1ZSA9IGRldHVuZXNbaWR4XTsKICAgICAgICBvMi5kZXR1bmUudmFsdWUgPSAtZGV0dW5lc1tpZHhdOwogICAgICAgIGcuZ2Fpbi52YWx1ZSA9IGlkeCA9PT0gMCA/IDAuMjggOiAoaWR4ID49IDMgPyAwLjE0ICogKDAuNCArIHNoaW1tZXJBbXQpIDogMC4yMCk7CiAgICAgICAgbzEuY29ubmVjdChnKTsgbzIuY29ubmVjdChnKTsgZy5jb25uZWN0KHZvaWNlR2Fpbik7CiAgICAgICAgbzEuc3RhcnQobm93KTsgbzIuc3RhcnQobm93KTsKICAgICAgICBvc2NzLnB1c2gobzEsIG8yKTsKICAgICAgfSk7CgogICAgICBwYWRDdXJyZW50Vm9pY2UgPSB7IGtleToga2V5TmFtZSwgZ2Fpbjogdm9pY2VHYWluLCBvc2NzIH07CiAgICAgIHBhZEFjdGl2ZUtleSA9IGtleU5hbWU7CiAgICAgIGlmIChwcmV2Vm9pY2UpIGZhZGVPdXRSZW1vdGVWb2ljZShwcmV2Vm9pY2UsIGZhZGVTZWMpOwogICAgICByZW5kZXJSZW1vdGVQYWRHcmlkKCk7CiAgICB9CgogICAgZnVuY3Rpb24gc3RvcFJlbW90ZVBhZCgpIHsKICAgICAgaWYgKHBhZEN1cnJlbnRWb2ljZSkgewogICAgICAgIGZhZGVPdXRSZW1vdGVWb2ljZShwYWRDdXJyZW50Vm9pY2UsIDMuMCk7CiAgICAgICAgcGFkQ3VycmVudFZvaWNlID0gbnVsbDsKICAgICAgfQogICAgICBwYWRBY3RpdmVLZXkgPSBudWxsOwogICAgICByZW5kZXJSZW1vdGVQYWRHcmlkKCk7CiAgICB9CgogICAgZnVuY3Rpb24gc2V0UmVtb3RlUGFkVm9sdW1lKHYpIHsKICAgICAgcGFkVm9sID0gTWF0aC5tYXgoMCwgTWF0aC5taW4oMSwgTnVtYmVyKHYpIC8gMTAwKSk7CiAgICAgIGNvbnN0IGxibCA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdwYWQtdm9sLXBjdCcpOwogICAgICBpZiAobGJsKSBsYmwudGV4dENvbnRlbnQgPSBNYXRoLnJvdW5kKHBhZFZvbCAqIDEwMCkgKyAnJSc7CiAgICAgIGlmIChwYWRNYXN0ZXJHYWluICYmIHBhZEN0eCkgcGFkTWFzdGVyR2Fpbi5nYWluLnNldFRhcmdldEF0VGltZShwYWRWb2wsIHBhZEN0eC5jdXJyZW50VGltZSwgMC4wNSk7CiAgICB9CgogICAgZnVuY3Rpb24gc2V0UmVtb3RlUGFkQ3V0b2ZmKGh6KSB7CiAgICAgIHBhZEN1dG9mZiA9IE1hdGgubWF4KDI1MCwgTWF0aC5taW4oNDUwMCwgTnVtYmVyKGh6KSB8fCAxMTAwKSk7CiAgICAgIGlmIChwYWRGaWx0ZXIgJiYgcGFkQ3R4KSBwYWRGaWx0ZXIuZnJlcXVlbmN5LnNldFRhcmdldEF0VGltZShwYWRDdXRvZmYsIHBhZEN0eC5jdXJyZW50VGltZSwgMC4wNSk7CiAgICB9CgogICAgZnVuY3Rpb24gb25DaGFuZ2VSZW1vdGVQYWRUaW1icmUodmFsKSB7CiAgICAgIHBhZFRpbWJyZSA9IHZhbDsKICAgICAgY29uc3QgZGVmYXVsdEN1dCA9IHZhbCA9PT0gJ3NoaW1tZXInID8gMjEwMCA6ICh2YWwgPT09ICdkZWVwJyA/IDUyMCA6IDExMDApOwogICAgICBjb25zdCBzbCA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdyZW1vdGUtcGFkLWN1dG9mZicpOwogICAgICBpZiAoc2wpIHNsLnZhbHVlID0gZGVmYXVsdEN1dDsKICAgICAgc2V0UmVtb3RlUGFkQ3V0b2ZmKGRlZmF1bHRDdXQpOwogICAgICBpZiAocGFkQWN0aXZlS2V5KSB7CiAgICAgICAgY29uc3QgayA9IHBhZEFjdGl2ZUtleTsKICAgICAgICBwYWRBY3RpdmVLZXkgPSBudWxsOwogICAgICAgIHRvZ2dsZVJlbW90ZVBhZEtleShrKTsKICAgICAgfQogICAgfQoKICAgICAgLy8gPT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PQogICAgLy8gRklYQVIgVFJBTlNQT1JURSArIE1JTklNSVpBUiBTRcOHw5VFUyArIFRFTEVQUk9NUFRFUiBERSBDSUZSQVMgKC5UWFQpCiAgICAvLyA9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09CiAgICBsZXQgdHJhbnNwb3J0UGlubmVkID0gdHJ1ZTsKICAgIGxldCBjb2xsYXBzZWRDYXJkcyA9IHt9OwogICAgbGV0IGFjdGl2ZVRwVGFiID0gJ2x5cmljcyc7CiAgICBsZXQgcmVtb3RlQ2hvcmRSYXdUeHQgPSAnJzsKICAgIGxldCByZW1vdGVDaG9yZEx1YVR4dCA9ICcnOwogICAgbGV0IHJlbW90ZUNob3JkU2hpZnQgPSAwOwogICAgbGV0IHJlbW90ZUNob3JkRm9udFNpemUgPSAxNDsKICAgIGxldCByZW1vdGVDaG9yZFNjcm9sbFRpbWVyID0gbnVsbDsKICAgIGxldCBsYXN0QWN0aXZlU29uZ0tleSA9ICcnOwoKICAgIGNvbnN0IFJfTk9URVNfU0hBUlAgPSBbJ0MnLCdDIycsJ0QnLCdEIycsJ0UnLCdGJywnRiMnLCdHJywnRyMnLCdBJywnQSMnLCdCJ107CiAgICBjb25zdCBSX05PVEVTX0ZMQVQgID0gWydDJywnRGInLCdEJywnRWInLCdFJywnRicsJ0diJywnRycsJ0FiJywnQScsJ0JiJywnQiddOwogICAgY29uc3QgUl9FTkhBUk1PTklDICA9IHsgJ0IjJzonQycsICdFIyc6J0YnLCAnQ2InOidCJywgJ0ZiJzonRScgfTsKCiAgICBmdW5jdGlvbiBsb2FkTGF5b3V0UHJlZnMoKSB7CiAgICAgIHRyeSB7CiAgICAgICAgY29uc3QgcCA9IGxvY2FsU3RvcmFnZS5nZXRJdGVtKCdkb3hhX3JlbW90ZV9waW5fdHJhbnNwb3J0Jyk7CiAgICAgICAgaWYgKHAgIT09IG51bGwpIHRyYW5zcG9ydFBpbm5lZCA9IChwID09PSAnMScpOwogICAgICAgIGNvbnN0IGMgPSBsb2NhbFN0b3JhZ2UuZ2V0SXRlbSgnZG94YV9yZW1vdGVfY29sbGFwc2VkX2NhcmRzJyk7CiAgICAgICAgaWYgKGMpIGNvbGxhcHNlZENhcmRzID0gSlNPTi5wYXJzZShjKSB8fCB7fTsKICAgICAgfSBjYXRjaCAoZSkge30KICAgICAgYXBwbHlQaW5UcmFuc3BvcnRVaSgpOwogICAgICBPYmplY3Qua2V5cyhjb2xsYXBzZWRDYXJkcykuZm9yRWFjaChrID0+IGFwcGx5Q2FyZENvbGxhcHNlVWkoaykpOwogICAgfQoKICAgIGZ1bmN0aW9uIHRvZ2dsZVBpblRyYW5zcG9ydCgpIHsKICAgICAgdHJhbnNwb3J0UGlubmVkID0gIXRyYW5zcG9ydFBpbm5lZDsKICAgICAgdHJ5IHsgbG9jYWxTdG9yYWdlLnNldEl0ZW0oJ2RveGFfcmVtb3RlX3Bpbl90cmFuc3BvcnQnLCB0cmFuc3BvcnRQaW5uZWQgPyAnMScgOiAnMCcpOyB9IGNhdGNoIChlKSB7fQogICAgICBhcHBseVBpblRyYW5zcG9ydFVpKCk7CiAgICB9CgogICAgZnVuY3Rpb24gYXBwbHlQaW5UcmFuc3BvcnRVaSgpIHsKICAgICAgY29uc3QgY2FyZCA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdjYXJkLXRyYW5zcG9ydCcpOwogICAgICBjb25zdCBidG4gPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnYnRuLXBpbi10cmFuc3BvcnQnKTsKICAgICAgaWYgKGNhcmQpIGNhcmQuY2xhc3NMaXN0LnRvZ2dsZSgncGlubmVkLXRyYW5zcG9ydCcsIHRyYW5zcG9ydFBpbm5lZCk7CiAgICAgIGlmIChidG4pIHsKICAgICAgICBidG4udGV4dENvbnRlbnQgPSB0cmFuc3BvcnRQaW5uZWQgPyAn8J+TjCBGaXhvJyA6ICfwn5OMIFNvbHRvJzsKICAgICAgICBidG4uc3R5bGUuYm9yZGVyQ29sb3IgPSB0cmFuc3BvcnRQaW5uZWQgPyAndmFyKC0tZ29sZC1icmlnaHQpJyA6ICdyZ2JhKDI1NSwyNTUsMjU1LDAuMTgpJzsKICAgICAgICBidG4uc3R5bGUuY29sb3IgPSB0cmFuc3BvcnRQaW5uZWQgPyAndmFyKC0tZ29sZC1icmlnaHQpJyA6ICd2YXIoLS1zaWx2ZXIpJzsKICAgICAgfQogICAgfQoKICAgIGZ1bmN0aW9uIHRvZ2dsZUNhcmRDb2xsYXBzZShrZXkpIHsKICAgICAgY29sbGFwc2VkQ2FyZHNba2V5XSA9ICFjb2xsYXBzZWRDYXJkc1trZXldOwogICAgICB0cnkgeyBsb2NhbFN0b3JhZ2Uuc2V0SXRlbSgnZG94YV9yZW1vdGVfY29sbGFwc2VkX2NhcmRzJywgSlNPTi5zdHJpbmdpZnkoY29sbGFwc2VkQ2FyZHMpKTsgfSBjYXRjaCAoZSkge30KICAgICAgYXBwbHlDYXJkQ29sbGFwc2VVaShrZXkpOwogICAgfQoKICAgIGZ1bmN0aW9uIGFwcGx5Q2FyZENvbGxhcHNlVWkoa2V5KSB7CiAgICAgIGNvbnN0IGNhcmQgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnY2FyZC0nICsga2V5KTsKICAgICAgY29uc3QgYnRuID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2NvbGJ0bi0nICsga2V5KTsKICAgICAgY29uc3QgaXNDb2wgPSAhIWNvbGxhcHNlZENhcmRzW2tleV07CiAgICAgIGlmIChjYXJkKSBjYXJkLmNsYXNzTGlzdC50b2dnbGUoJ2NvbGxhcHNlZCcsIGlzQ29sKTsKICAgICAgaWYgKGJ0bikgYnRuLnRleHRDb250ZW50ID0gaXNDb2wgPyAn4pa4JyA6ICfilr4nOwogICAgfQoKICAgIGZ1bmN0aW9uIHRvZ2dsZUNvbGxhcHNlQWxsQ2FyZHMoKSB7CiAgICAgIGNvbnN0IGtleXMgPSBbJ3RlbGVwcm9tcHRlcicsICdwcm9qZWNhbycsICdwbGF5bGlzdCcsICdyZWdpb25zJywgJ3F1aWNrJywgJ3BhZHMnLCAnbWl4ZXInXTsKICAgICAgY29uc3QgYW55T3BlbiA9IGtleXMuc29tZShrID0+ICFjb2xsYXBzZWRDYXJkc1trXSk7CiAgICAgIGtleXMuZm9yRWFjaChrID0+IHsKICAgICAgICBjb2xsYXBzZWRDYXJkc1trXSA9IGFueU9wZW47CiAgICAgICAgYXBwbHlDYXJkQ29sbGFwc2VVaShrKTsKICAgICAgfSk7CiAgICAgIHRyeSB7IGxvY2FsU3RvcmFnZS5zZXRJdGVtKCdkb3hhX3JlbW90ZV9jb2xsYXBzZWRfY2FyZHMnLCBKU09OLnN0cmluZ2lmeShjb2xsYXBzZWRDYXJkcykpOyB9IGNhdGNoIChlKSB7fQogICAgICBjb25zdCBiID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2J0bi1jb2xsYXBzZS1hbGwnKTsKICAgICAgaWYgKGIpIGIudGV4dENvbnRlbnQgPSBhbnlPcGVuID8gJ+KWuCBFeHBhbmRpcicgOiAn4pa+IFNlw6fDtWVzJzsKICAgIH0KCiAgICBmdW5jdGlvbiBzd2l0Y2hUZWxlcHJvbXB0ZXJUYWIodGFiKSB7CiAgICAgIGFjdGl2ZVRwVGFiID0gdGFiOwogICAgICBjb25zdCBpc0Nob3JkcyA9ICh0YWIgPT09ICdjaG9yZHMnKTsKICAgICAgZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3RwLXRhYi1seXJpY3MnKT8uY2xhc3NMaXN0LnRvZ2dsZSgnYWN0aXZlJywgIWlzQ2hvcmRzKTsKICAgICAgZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3RwLXRhYi1jaG9yZHMnKT8uY2xhc3NMaXN0LnRvZ2dsZSgnYWN0aXZlJywgaXNDaG9yZHMpOwogICAgICBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnZnMtdGFiLWx5cmljcycpPy5jbGFzc0xpc3QudG9nZ2xlKCdhY3RpdmUnLCAhaXNDaG9yZHMpOwogICAgICBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnZnMtdGFiLWNob3JkcycpPy5jbGFzc0xpc3QudG9nZ2xlKCdhY3RpdmUnLCBpc0Nob3Jkcyk7CgogICAgICBjb25zdCBwTHlyID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3RwLXBhbmVsLWx5cmljcycpOwogICAgICBjb25zdCBwQ2hkID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3RwLXBhbmVsLWNob3JkcycpOwogICAgICBpZiAocEx5cikgcEx5ci5zdHlsZS5kaXNwbGF5ID0gaXNDaG9yZHMgPyAnbm9uZScgOiAnYmxvY2snOwogICAgICBpZiAocENoZCkgcENoZC5zdHlsZS5kaXNwbGF5ID0gaXNDaG9yZHMgPyAnYmxvY2snIDogJ25vbmUnOwoKICAgICAgY29uc3QgZnNMeXIgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnZnMtYm9keS1seXJpY3MnKTsKICAgICAgY29uc3QgZnNDaGQgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnZnMtYm9keS1jaG9yZHMnKTsKICAgICAgY29uc3QgZnNDdHJscyA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdmcy1jaG9yZC1jb250cm9scycpOwogICAgICBpZiAoZnNMeXIpIGZzTHlyLnN0eWxlLmRpc3BsYXkgPSBpc0Nob3JkcyA/ICdub25lJyA6ICdmbGV4JzsKICAgICAgaWYgKGZzQ2hkKSBmc0NoZC5zdHlsZS5kaXNwbGF5ID0gaXNDaG9yZHMgPyAnYmxvY2snIDogJ25vbmUnOwogICAgICBpZiAoZnNDdHJscykgZnNDdHJscy5zdHlsZS5kaXNwbGF5ID0gaXNDaG9yZHMgPyAnaW5saW5lLWZsZXgnIDogJ25vbmUnOwoKICAgICAgaWYgKGlzQ2hvcmRzKSByZW5kZXJSZW1vdGVDaG9yZFZpZXdlcigpOwogICAgfQoKICAgIGZ1bmN0aW9uIGdldEN1cnJlbnRBY3RpdmVTb25nU3RvcmFnZUtleSgpIHsKICAgICAgY29uc3QgYWN0aXZlID0gcHJvamVjdFRhYnMuZmluZCh0ID0+IHQuYWN0aXZlKTsKICAgICAgY29uc3QgbmFtZSA9IGFjdGl2ZSA/IGFjdGl2ZS5uYW1lIDogJ2RlZmF1bHQnOwogICAgICByZXR1cm4gJ2RveGFfcmVtb3RlX2Nob3JkXycgKyBuYW1lLnRvTG93ZXJDYXNlKCkucmVwbGFjZSgvW15hLXowLTldL2csICcnKTsKICAgIH0KCiAgICBmdW5jdGlvbiBvblJlY2VpdmVMdWFDaG9yZFR4dCh0eHQpIHsKICAgICAgY29uc3QgY3VyS2V5ID0gZ2V0Q3VycmVudEFjdGl2ZVNvbmdTdG9yYWdlS2V5KCk7CiAgICAgIGNvbnN0IHNvbmdDaGFuZ2VkID0gKGN1cktleSAhPT0gbGFzdEFjdGl2ZVNvbmdLZXkpOwogICAgICBpZiAoc29uZ0NoYW5nZWQpIHsKICAgICAgICBsYXN0QWN0aXZlU29uZ0tleSA9IGN1cktleTsKICAgICAgICByZW1vdGVDaG9yZFNoaWZ0ID0gMDsKICAgICAgICBsZXQgc2F2ZWRMb2NhbCA9ICcnOwogICAgICAgIHRyeSB7IHNhdmVkTG9jYWwgPSBsb2NhbFN0b3JhZ2UuZ2V0SXRlbShjdXJLZXkpIHx8ICcnOyB9IGNhdGNoIChlKSB7fQogICAgICAgIHJlbW90ZUNob3JkTHVhVHh0ID0gdHh0IHx8ICcnOwogICAgICAgIHJlbW90ZUNob3JkUmF3VHh0ID0gc2F2ZWRMb2NhbCB8fCByZW1vdGVDaG9yZEx1YVR4dDsKICAgICAgICByZW5kZXJSZW1vdGVDaG9yZFZpZXdlcigpOwogICAgICB9IGVsc2UgaWYgKHR4dCAmJiB0eHQgIT09IHJlbW90ZUNob3JkTHVhVHh0KSB7CiAgICAgICAgcmVtb3RlQ2hvcmRMdWFUeHQgPSB0eHQ7CiAgICAgICAgbGV0IHNhdmVkTG9jYWwgPSAnJzsKICAgICAgICB0cnkgeyBzYXZlZExvY2FsID0gbG9jYWxTdG9yYWdlLmdldEl0ZW0oY3VyS2V5KSB8fCAnJzsgfSBjYXRjaCAoZSkge30KICAgICAgICBpZiAoIXNhdmVkTG9jYWwpIHsKICAgICAgICAgIHJlbW90ZUNob3JkUmF3VHh0ID0gdHh0OwogICAgICAgICAgcmVuZGVyUmVtb3RlQ2hvcmRWaWV3ZXIoKTsKICAgICAgICB9CiAgICAgIH0KICAgIH0KCiAgICBmdW5jdGlvbiBsb2FkUmVtb3RlQ2hvcmRUeHRGaWxlKGlucHV0KSB7CiAgICAgIGlmICghaW5wdXQuZmlsZXMgfHwgIWlucHV0LmZpbGVzWzBdKSByZXR1cm47CiAgICAgIGNvbnN0IHJlYWRlciA9IG5ldyBGaWxlUmVhZGVyKCk7CiAgICAgIHJlYWRlci5vbmxvYWQgPSAoZSkgPT4gewogICAgICAgIGNvbnN0IGNvbnRlbnQgPSBTdHJpbmcoZS50YXJnZXQucmVzdWx0IHx8ICcnKS50cmltKCk7CiAgICAgICAgaWYgKCFjb250ZW50KSByZXR1cm47CiAgICAgICAgcmVtb3RlQ2hvcmRSYXdUeHQgPSBjb250ZW50OwogICAgICAgIHJlbW90ZUNob3JkU2hpZnQgPSAwOwogICAgICAgIHRyeSB7IGxvY2FsU3RvcmFnZS5zZXRJdGVtKGdldEN1cnJlbnRBY3RpdmVTb25nU3RvcmFnZUtleSgpLCBjb250ZW50KTsgfSBjYXRjaCAoZXJyKSB7fQogICAgICAgIHN3aXRjaFRlbGVwcm9tcHRlclRhYignY2hvcmRzJyk7CiAgICAgICAgcmVuZGVyUmVtb3RlQ2hvcmRWaWV3ZXIoKTsKICAgICAgICBzaG93TWlkaVRvYXN0KCfwn464IENpZnJhIC5UWFQgY2FycmVnYWRhIScpOwogICAgICB9OwogICAgICByZWFkZXIucmVhZEFzVGV4dChpbnB1dC5maWxlc1swXSwgJ1VURi04Jyk7CiAgICAgIGlucHV0LnZhbHVlID0gJyc7CiAgICB9CgogICAgZnVuY3Rpb24gcGFzdGVSZW1vdGVDaG9yZFR4dCgpIHsKICAgICAgY29uc3QgdHh0ID0gcHJvbXB0KCdDb2xlIGEgY2lmcmEgZW0gdGV4dG8gKC5UWFQpIHBhcmEgZXN0YSBtw7pzaWNhOicsIHJlbW90ZUNob3JkUmF3VHh0IHx8ICcnKTsKICAgICAgaWYgKHR4dCA9PT0gbnVsbCkgcmV0dXJuOwogICAgICByZW1vdGVDaG9yZFJhd1R4dCA9IHR4dC50cmltKCk7CiAgICAgIHJlbW90ZUNob3JkU2hpZnQgPSAwOwogICAgICB0cnkgeyBsb2NhbFN0b3JhZ2Uuc2V0SXRlbShnZXRDdXJyZW50QWN0aXZlU29uZ1N0b3JhZ2VLZXkoKSwgcmVtb3RlQ2hvcmRSYXdUeHQpOyB9IGNhdGNoIChlKSB7fQogICAgICBzd2l0Y2hUZWxlcHJvbXB0ZXJUYWIoJ2Nob3JkcycpOwogICAgICByZW5kZXJSZW1vdGVDaG9yZFZpZXdlcigpOwogICAgfQoKICAgIGZ1bmN0aW9uIHJJc0Nob3JkVG9rZW4odykgewogICAgICBjb25zdCBjID0gU3RyaW5nKHcgfHwgJycpLnJlcGxhY2UoL15bKFxbXSt8WylcXSwuOzpdKyQvZywgJycpOwogICAgICByZXR1cm4gL15bQS1HXVsjYl0/KD86bXxtYWp8bWlufGRpbXxhdWd8c3VzfGFkZHxNfFwrfMKwfMK6KT8oPzoyfDR8NXw2fDd8OXwxMXwxM3xNfFwrfC0pKj8oPzpcKFsjYistXT9cZCsoPzpcL1sjYistXT9cZCspKlwpKT8oPzpcL1tBLUddWyNiXT8pPyQvLnRlc3QoYyk7CiAgICB9CgogICAgZnVuY3Rpb24gcklzQ2hvcmRMaW5lKGxpbmUpIHsKICAgICAgY29uc3QgdHIgPSBsaW5lLnRyaW0oKTsKICAgICAgaWYgKCF0cikgcmV0dXJuIGZhbHNlOwogICAgICBjb25zdCBjbGVhbiA9IHRyLnJlcGxhY2UoL1xbLio/XF18XCguKj94XCkvZ2ksICcgJykudHJpbSgpOwogICAgICBpZiAoIWNsZWFuKSByZXR1cm4gZmFsc2U7CiAgICAgIGNvbnN0IHRva3MgPSBjbGVhbi5zcGxpdCgvXHMrLykuZmlsdGVyKEJvb2xlYW4pOwogICAgICBpZiAoIXRva3MubGVuZ3RoKSByZXR1cm4gZmFsc2U7CiAgICAgIHJldHVybiAodG9rcy5maWx0ZXIocklzQ2hvcmRUb2tlbikubGVuZ3RoIC8gdG9rcy5sZW5ndGgpID49IDAuNjsKICAgIH0KCiAgICBmdW5jdGlvbiByVHJhbnNwb3NlTm90ZShub3RlLCBzZW1pKSB7CiAgICAgIGNvbnN0IGNsID0gUl9FTkhBUk1PTklDW25vdGVdIHx8IG5vdGU7CiAgICAgIGxldCBpZHggPSBSX05PVEVTX1NIQVJQLmluZGV4T2YoY2wpOwogICAgICBpZiAoaWR4ID09PSAtMSkgaWR4ID0gUl9OT1RFU19GTEFULmluZGV4T2YoY2wpOwogICAgICBpZiAoaWR4ID09PSAtMSkgcmV0dXJuIG5vdGU7CiAgICAgIGNvbnN0IG5pID0gKGlkeCArIChzZW1pICUgMTIpICsgMTIpICUgMTI7CiAgICAgIHJldHVybiAobm90ZS5pbmNsdWRlcygnYicpIHx8IFsxLDMsOCwxMF0uaW5jbHVkZXMobmkpKSA/IFJfTk9URVNfRkxBVFtuaV0gOiBSX05PVEVTX1NIQVJQW25pXTsKICAgIH0KCiAgICBmdW5jdGlvbiByVHJhbnNwb3NlQ2hvcmQodG9rLCBzZW1pKSB7CiAgICAgIGlmICghc2VtaSkgcmV0dXJuIHRvazsKICAgICAgcmV0dXJuIFN0cmluZyh0b2spLnJlcGxhY2UoL14oW0EtR11bI2JdPykoLio/KShcL1tBLUddWyNiXT8pPyQvLCAoXywgcm9vdCwgc3VmLCBiYXNzKSA9PiB7CiAgICAgICAgcmV0dXJuIHJUcmFuc3Bvc2VOb3RlKHJvb3QsIHNlbWkpICsgKHN1ZiB8fCAnJykgKyAoYmFzcyA/ICcvJyArIHJUcmFuc3Bvc2VOb3RlKGJhc3Muc2xpY2UoMSksIHNlbWkpIDogJycpOwogICAgICB9KTsKICAgIH0KCiAgICBmdW5jdGlvbiBub3JtYWxpemVTZWN0aW9uS2V5UmVtb3RlKHMpIHsKICAgICAgbGV0IG4gPSBTdHJpbmcocyB8fCAnJykKICAgICAgICAudG9Mb3dlckNhc2UoKQogICAgICAgIC5ub3JtYWxpemUoJ05GRCcpLnJlcGxhY2UoL1tcdTAzMDAtXHUwMzZmXS9nLCAnJykKICAgICAgICAucmVwbGFjZSgvW1xbXF0oKTpcLV8uLC9dL2csICcgJykKICAgICAgICAucmVwbGFjZSgvXGIoMnh8M3h8NHh8NXh8Nnh8cGFydGUpXGIvZywgJyAnKQogICAgICAgIC5yZXBsYWNlKC9ccysvZywgJyAnKQogICAgICAgIC50cmltKCk7CiAgICAgIC8vIE1hcGVpYSBzaW7DtG5pbW9zIGNvbXVucyBlbnRyZSBSRUFQRVIgUmVnaW9ucyBlIENpZnJhcyAuVFhUCiAgICAgIG4gPSBuLnJlcGxhY2UoL1xiaW50cm9kdWNhb1xiL2csICdpbnRybycpOwogICAgICBuID0gbi5yZXBsYWNlKC9cYnByZVxzKig/OnJlZnJhb3xjb3JvfGNob3J1cylcYi9nLCAncHJlcmVmJyk7CiAgICAgIG4gPSBuLnJlcGxhY2UoL1xiKD86cmVmcmFvfGNvcm98Y2hvcnVzKVxiL2csICdyZWZyYW8nKTsKICAgICAgbiA9IG4ucmVwbGFjZSgvXGIoPzpwcmltZWlyYXwxYSlcYi9nLCAndmVyc28gMScpOwogICAgICBuID0gbi5yZXBsYWNlKC9cYig/OnNlZ3VuZGF8MmEpXGIvZywgJ3ZlcnNvIDInKTsKICAgICAgbiA9IG4ucmVwbGFjZSgvXGIoPzp0ZXJjZWlyYXwzYSlcYi9nLCAndmVyc28gMycpOwogICAgICBuID0gbi5yZXBsYWNlKC9cYig/OmVzdHJvZmV8dmVyc2UpXGIvZywgJ3ZlcnNvJyk7CiAgICAgIG4gPSBuLnJlcGxhY2UoL1xiYnJpZGdlXGIvZywgJ3BvbnRlJyk7CiAgICAgIG4gPSBuLnJlcGxhY2UoL1xiKD86aW50ZXJsdWRpb3x0dXJuYXJvdW5kfGVzcG9udGFuZW98bWluaXN0cmFjYW8pXGIvZywgJ2luc3RydW1lbnRhbCcpOwogICAgICBuID0gbi5yZXBsYWNlKC9cYig/Om91dHJvfGVuY2VycmFtZW50b3xmaW18ZW5kaW5nKVxiL2csICdmaW5hbCcpOwogICAgICByZXR1cm4gbi5yZXBsYWNlKC9ccysvZywgJyAnKS50cmltKCk7CiAgICB9CgogICAgZnVuY3Rpb24gZm9ybWF0UmVtb3RlQ2hvcmRIdG1sKHJhdywgc2VtaSkgewogICAgICBpZiAoIXJhdykgcmV0dXJuICdOZW5odW1hIGNpZnJhIC5UWFQgY2FycmVnYWRhIHBhcmEgZXN0YSBtw7pzaWNhLiBDb2xvcXVlIHVtIGFycXVpdm8gLnR4dCBuYSBwYXN0YSBkbyBwcm9qZXRvL0NpZnJhcyBvdSB1c2UgIvCfk4IgQWJyaXIgLlRYVCIgLyAi8J+TiyBDb2xhciBDaWZyYSIuJzsKICAgICAgcmV0dXJuIHJhdy5yZXBsYWNlKC9cclxuL2csICdcbicpLnJlcGxhY2UoL1xyL2csICdcbicpLnNwbGl0KCdcbicpLm1hcChsaW5lID0+IHsKICAgICAgICBjb25zdCBlc2MgPSBsaW5lLnJlcGxhY2UoLyYvZywnJmFtcDsnKS5yZXBsYWNlKC88L2csJyZsdDsnKS5yZXBsYWNlKC8+L2csJyZndDsnKTsKICAgICAgICBjb25zdCBwbGFpblNlY0NoZWNrID0gbGluZS50cmltKCkubm9ybWFsaXplKCdORkQnKS5yZXBsYWNlKC9bXHUwMzAwLVx1MDM2Zl0vZywgJycpOwogICAgICAgIGlmICgvXihcWy4qP1xdfCg/OmludHJvfGludHJvZHVjYW98dmVyc298dmVyc2V8ZXN0cm9mZXxwcmltZWlyYVxzK3BhcnRlfHNlZ3VuZGFccytwYXJ0ZXx0ZXJjZWlyYVxzK3BhcnRlfHByZVtccy1dKnJlZnJhb3xwcmVbXHMtXSpjb3JvfHByZVtccy1dKmNob3J1c3xyZWZyYW98Y29yb3xjaG9ydXN8cG9udGV8YnJpZGdlfGluc3RydW1lbnRhbHxzb2xvfGludGVybHVkaW98dHVybmFyb3VuZHxlc3BvbnRhbmVvfG1pbmlzdHJhY2FvfGZpbmFsfG91dHJvfGVuY2VycmFtZW50bykoPzpccypcZCt8XHMrZmluYWx8XHMqXCguKj9cKSk/XHMqOj8pJC9pLnRlc3QocGxhaW5TZWNDaGVjaykpIHsKICAgICAgICAgIGNvbnN0IGNsZWFuU2VjID0gZXNjLnJlcGxhY2UoL1tcW1xdXS9nLCAnJykudHJpbSgpOwogICAgICAgICAgY29uc3Qgc2VjTm9ybSA9IG5vcm1hbGl6ZVNlY3Rpb25LZXlSZW1vdGUoY2xlYW5TZWMpOwogICAgICAgICAgcmV0dXJuIGA8c3BhbiBjbGFzcz0iY2gtc2VjIiBkYXRhLXNlYy1ub3JtPSIke3NlY05vcm19Ij4ke2NsZWFuU2VjfTwvc3Bhbj5gOwogICAgICAgIH0KICAgICAgICBpZiAocklzQ2hvcmRMaW5lKGxpbmUpKSB7CiAgICAgICAgICByZXR1cm4gZXNjLnJlcGxhY2UoLyhbQS1HXVsjYl0/KD86bXxtYWp8bWlufGRpbXxhdWd8c3VzfGFkZHxNfFwrfMKwfMK6KT8oPzoyfDR8NXw2fDd8OXwxMXwxM3xNfFwrfC0pKj8oPzpcKFsjYistXT9cZCsoPzpcL1sjYistXT9cZCspKlwpKT8oPzpcL1tBLUddWyNiXT8pPykoPz1cc3wkfFspXF0sL3wtXSkvZywgbSA9PiB7CiAgICAgICAgICAgIGlmICghcklzQ2hvcmRUb2tlbihtKSkgcmV0dXJuIG07CiAgICAgICAgICAgIHJldHVybiBgPHNwYW4gY2xhc3M9ImNoLWNob3JkIj4ke3JUcmFuc3Bvc2VDaG9yZChtLCBzZW1pKX08L3NwYW4+YDsKICAgICAgICAgIH0pOwogICAgICAgIH0KICAgICAgICByZXR1cm4gZXNjOwogICAgICB9KS5qb2luKCdcbicpOwogICAgfQoKICAgIGZ1bmN0aW9uIHJlbmRlclJlbW90ZUNob3JkVmlld2VyKCkgewogICAgICBjb25zdCBsYmwgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnY2hvcmQtc2hpZnQtbGJsJyk7CiAgICAgIGlmIChsYmwpIGxibC50ZXh0Q29udGVudCA9IHJlbW90ZUNob3JkU2hpZnQgPT09IDAgPyAnT3JpZ2luYWwnIDogKChyZW1vdGVDaG9yZFNoaWZ0ID4gMCA/ICcrJyA6ICcnKSArIHJlbW90ZUNob3JkU2hpZnQgKyAnIHN0Jyk7CiAgICAgIGNvbnN0IGh0bWwgPSBmb3JtYXRSZW1vdGVDaG9yZEh0bWwocmVtb3RlQ2hvcmRSYXdUeHQsIHJlbW90ZUNob3JkU2hpZnQpOwogICAgICBjb25zdCBib3ggPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgncmVtb3RlLWNob3JkLXZpZXdlcicpOwogICAgICBjb25zdCBmc0JveCA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdmcy1ib2R5LWNob3JkcycpOwogICAgICBpZiAoYm94KSB7IGJveC5zdHlsZS5mb250U2l6ZSA9IHJlbW90ZUNob3JkRm9udFNpemUgKyAncHgnOyBib3guaW5uZXJIVE1MID0gaHRtbDsgfQogICAgICBpZiAoZnNCb3gpIHsgZnNCb3guc3R5bGUuZm9udFNpemUgPSAocmVtb3RlQ2hvcmRGb250U2l6ZSArIDQpICsgJ3B4JzsgZnNCb3guaW5uZXJIVE1MID0gaHRtbDsgfQogICAgfQoKICAgIGZ1bmN0aW9uIHNoaWZ0UmVtb3RlQ2hvcmRLZXkoZGVsdGEpIHsKICAgICAgcmVtb3RlQ2hvcmRTaGlmdCArPSBkZWx0YTsKICAgICAgcmVuZGVyUmVtb3RlQ2hvcmRWaWV3ZXIoKTsKICAgIH0KCiAgICBmdW5jdGlvbiBjaGFuZ2VSZW1vdGVDaG9yZEZvbnQoZGVsdGEpIHsKICAgICAgcmVtb3RlQ2hvcmRGb250U2l6ZSA9IE1hdGgubWF4KDEwLCBNYXRoLm1pbigyOCwgcmVtb3RlQ2hvcmRGb250U2l6ZSArIGRlbHRhKSk7CiAgICAgIHJlbmRlclJlbW90ZUNob3JkVmlld2VyKCk7CiAgICB9CgogICAgZnVuY3Rpb24gdG9nZ2xlUmVtb3RlQ2hvcmRBdXRvU2Nyb2xsKCkgewogICAgICBjb25zdCBiMSA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdidG4tY2hvcmQtc2Nyb2xsJyk7CiAgICAgIGNvbnN0IGIyID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2J0bi1mcy1jaG9yZC1zY3JvbGwnKTsKICAgICAgaWYgKHJlbW90ZUNob3JkU2Nyb2xsVGltZXIpIHsKICAgICAgICBjbGVhckludGVydmFsKHJlbW90ZUNob3JkU2Nyb2xsVGltZXIpOwogICAgICAgIHJlbW90ZUNob3JkU2Nyb2xsVGltZXIgPSBudWxsOwogICAgICAgIGlmIChiMSkgYjEudGV4dENvbnRlbnQgPSAn4oejIFNjcm9sbDogT0ZGJzsKICAgICAgICBpZiAoYjIpIGIyLnRleHRDb250ZW50ID0gJ+KHoyBTY3JvbGwnOwogICAgICB9IGVsc2UgewogICAgICAgIHJlbW90ZUNob3JkU2Nyb2xsVGltZXIgPSBzZXRJbnRlcnZhbCgoKSA9PiB7CiAgICAgICAgICBjb25zdCBvdiA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdseXJpY3MtZnMtb3ZlcmxheScpOwogICAgICAgICAgY29uc3QgdGFyZ2V0ID0gKG92ICYmIG92LmNsYXNzTGlzdC5jb250YWlucygnb3BlbicpKQogICAgICAgICAgICA/IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdmcy1ib2R5LWNob3JkcycpCiAgICAgICAgICAgIDogZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3JlbW90ZS1jaG9yZC12aWV3ZXInKTsKICAgICAgICAgIGlmICh0YXJnZXQpIHRhcmdldC5zY3JvbGxCeSh7IHRvcDogMSwgYmVoYXZpb3I6ICdhdXRvJyB9KTsKICAgICAgICB9LCA1NSk7CiAgICAgICAgaWYgKGIxKSBiMS50ZXh0Q29udGVudCA9ICfih6MgU2Nyb2xsOiBPTic7CiAgICAgICAgaWYgKGIyKSBiMi50ZXh0Q29udGVudCA9ICfih6MgU2Nyb2xsOiBPTic7CiAgICAgIH0KICAgIH0KCgogICAgbGV0IGNob3JkRm9sbG93UmVnaW9uRW5hYmxlZCA9IHRydWU7CiAgICBsZXQgbGFzdEd1aWRlZFJlZ2lvbktleSA9ICcnOwoKICAgIGZ1bmN0aW9uIHRvZ2dsZUNob3JkRm9sbG93UmVnaW9uKCkgewogICAgICBjaG9yZEZvbGxvd1JlZ2lvbkVuYWJsZWQgPSAhY2hvcmRGb2xsb3dSZWdpb25FbmFibGVkOwogICAgICBjb25zdCBiID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2J0bi1jaG9yZC1mb2xsb3ctcmduJyk7CiAgICAgIGlmIChiKSB7CiAgICAgICAgYi50ZXh0Q29udGVudCA9IGNob3JkRm9sbG93UmVnaW9uRW5hYmxlZCA/ICfimqEgUmVnacOjbzogT04nIDogJ+KaoSBSZWdpw6NvOiBPRkYnOwogICAgICAgIGIuc3R5bGUuYm9yZGVyQ29sb3IgPSBjaG9yZEZvbGxvd1JlZ2lvbkVuYWJsZWQgPyAndmFyKC0tZ29sZC1icmlnaHQpJyA6ICdyZ2JhKDI1NSwyNTUsMjU1LDAuMTYpJzsKICAgICAgICBiLnN0eWxlLmNvbG9yID0gY2hvcmRGb2xsb3dSZWdpb25FbmFibGVkID8gJ3ZhcigtLWdvbGQtYnJpZ2h0KScgOiAndmFyKC0tc2lsdmVyKSc7CiAgICAgIH0KICAgIH0KCiAgICBmdW5jdGlvbiBzeW5jQ2hvcmRUZWxlcHJvbXB0ZXJUb1JlZ2lvbihjdXJJZHgsIHJlZ2lvbk5hbWUpIHsKICAgICAgaWYgKCFjaG9yZEZvbGxvd1JlZ2lvbkVuYWJsZWQgfHwgYWN0aXZlVHBUYWIgIT09ICdjaG9yZHMnIHx8ICFyZW1vdGVDaG9yZFJhd1R4dCkgcmV0dXJuOwogICAgICBjb25zdCByS2V5ID0gY3VySWR4ICsgJzonICsgcmVnaW9uTmFtZTsKICAgICAgaWYgKHJLZXkgPT09IGxhc3RHdWlkZWRSZWdpb25LZXkpIHJldHVybjsKICAgICAgbGFzdEd1aWRlZFJlZ2lvbktleSA9IHJLZXk7CgogICAgICBjb25zdCB0YXJnZXROb3JtID0gbm9ybWFsaXplU2VjdGlvbktleVJlbW90ZShyZWdpb25OYW1lKTsKICAgICAgaWYgKCF0YXJnZXROb3JtKSByZXR1cm47CiAgICAgIGNvbnN0IGhhc0V4cGxpY2l0TnVtID0gL1xkKyQvLnRlc3QodGFyZ2V0Tm9ybSk7CiAgICAgIGNvbnN0IGJhc2VOb3JtID0gdGFyZ2V0Tm9ybS5yZXBsYWNlKC9ccypcZCskLywgJycpLnRyaW0oKTsKCiAgICAgIC8vIENvbnRhIHF1YWwgb2NvcnLDqm5jaWEgKDHCqiwgMsKqLCAzwqouLi4pIGRlc3RhIHJlZ2nDo28gw6kgbmEgdGltZWxpbmUgZG8gUkVBUEVSCiAgICAgIGxldCBvY2N1cnJlbmNlSWR4ID0gMDsKICAgICAgZm9yIChsZXQgaSA9IDA7IGkgPCBjdXJJZHg7IGkrKykgewogICAgICAgIGlmIChyZWdpb25zW2ldICYmIG5vcm1hbGl6ZVNlY3Rpb25LZXlSZW1vdGUocmVnaW9uc1tpXS5uYW1lKS5yZXBsYWNlKC9ccypcZCskLywgJycpLnRyaW0oKSA9PT0gYmFzZU5vcm0pIHsKICAgICAgICAgIG9jY3VycmVuY2VJZHgrKzsKICAgICAgICB9CiAgICAgIH0KCiAgICAgIFsncmVtb3RlLWNob3JkLXZpZXdlcicsICdmcy1ib2R5LWNob3JkcyddLmZvckVhY2goYm94SWQgPT4gewogICAgICAgIGNvbnN0IGJveCA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKGJveElkKTsKICAgICAgICBpZiAoIWJveCkgcmV0dXJuOwogICAgICAgIGNvbnN0IHNlY3MgPSBBcnJheS5mcm9tKGJveC5xdWVyeVNlbGVjdG9yQWxsKCcuY2gtc2VjJykpOwogICAgICAgIGlmICghc2Vjcy5sZW5ndGgpIHJldHVybjsKICAgICAgICBzZWNzLmZvckVhY2goZWwgPT4gZWwuY2xhc3NMaXN0LnJlbW92ZSgnY2gtc2VjLWxpdmUnKSk7CgogICAgICAgIGxldCBtYXRjaCA9IG51bGw7CiAgICAgICAgLy8gMS4gU2UgYSByZWdpw6NvIGrDoSB0ZW0gbsO6bWVybyAoZXg6ICJ2ZXJzbyAyIiksIGJ1c2NhIGNvcnJlc3BvbmTDqm5jaWEgZXhhdGEKICAgICAgICBpZiAoaGFzRXhwbGljaXROdW0pIHsKICAgICAgICAgIG1hdGNoID0gc2Vjcy5maW5kKGVsID0+IChlbC5nZXRBdHRyaWJ1dGUoJ2RhdGEtc2VjLW5vcm0nKSB8fCAnJykgPT09IHRhcmdldE5vcm0pOwogICAgICAgIH0KICAgICAgICAvLyAyLiBTZSBuw6NvIHRlbSBuw7ptZXJvIG91IG7Do28gYWNob3UgZXhhdG8sIGJ1c2NhIHBlbGEgTi3DqXNpbWEgb2NvcnLDqm5jaWEgKGV4OiAywrogInZlcnNvIiAtPiAiW1ZlcnNvIDJdIiBvdSAywrogIltWZXJzb10iKQogICAgICAgIGlmICghbWF0Y2gpIHsKICAgICAgICAgIGNvbnN0IG51bWJlcmVkVGFyZ2V0ID0gYmFzZU5vcm0gKyAnICcgKyAob2NjdXJyZW5jZUlkeCArIDEpOwogICAgICAgICAgbWF0Y2ggPSBzZWNzLmZpbmQoZWwgPT4gKGVsLmdldEF0dHJpYnV0ZSgnZGF0YS1zZWMtbm9ybScpIHx8ICcnKSA9PT0gbnVtYmVyZWRUYXJnZXQpOwogICAgICAgIH0KICAgICAgICBpZiAoIW1hdGNoKSB7CiAgICAgICAgICBjb25zdCBiYXNlTWF0Y2hlcyA9IHNlY3MuZmlsdGVyKGVsID0+IHsKICAgICAgICAgICAgY29uc3Qgc24gPSAoZWwuZ2V0QXR0cmlidXRlKCdkYXRhLXNlYy1ub3JtJykgfHwgJycpLnJlcGxhY2UoL1xzKlxkKyQvLCAnJykudHJpbSgpOwogICAgICAgICAgICByZXR1cm4gc24gJiYgKHNuID09PSBiYXNlTm9ybSB8fCBzbi5pbmNsdWRlcyhiYXNlTm9ybSkgfHwgYmFzZU5vcm0uaW5jbHVkZXMoc24pKTsKICAgICAgICAgIH0pOwogICAgICAgICAgaWYgKGJhc2VNYXRjaGVzLmxlbmd0aCA+IDApIHsKICAgICAgICAgICAgbWF0Y2ggPSBiYXNlTWF0Y2hlc1tNYXRoLm1pbihvY2N1cnJlbmNlSWR4LCBiYXNlTWF0Y2hlcy5sZW5ndGggLSAxKV07CiAgICAgICAgICB9CiAgICAgICAgfQogICAgICAgIGlmIChtYXRjaCkgewogICAgICAgICAgbWF0Y2guY2xhc3NMaXN0LmFkZCgnY2gtc2VjLWxpdmUnKTsKICAgICAgICAgIGNvbnN0IGJveFJlY3QgPSBib3guZ2V0Qm91bmRpbmdDbGllbnRSZWN0KCk7CiAgICAgICAgICBpZiAoYm94UmVjdC5oZWlnaHQgPiAwKSB7CiAgICAgICAgICAgIG1hdGNoLnNjcm9sbEludG9WaWV3KHsgYmVoYXZpb3I6ICdzbW9vdGgnLCBibG9jazogJ2NlbnRlcicgfSk7CiAgICAgICAgICB9CiAgICAgICAgfQogICAgICB9KTsKICAgIH0KCiAgICBsb2FkTGF5b3V0UHJlZnMoKTsKCiAgICByZW5kZXJSZW1vdGVQYWRHcmlkKCk7CiAgICBsb2FkSG9seXJpY3NDZmcoKTsKICAgIHJlbmRlclBsYXlsaXN0VGFicygpOwogICAgcG9sbExvb3AoKTsKICA8L3NjcmlwdD4KPC9ib2R5Pgo8L2h0bWw+Cg==";

    function downloadDoxaReaperRemoteHtml() {
      const bytes = base64ToUint8Array(DOXA_REAPER_REMOTE_B64);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([bytes], { type: "text/html;charset=utf-8" }));
      a.download = "doxa_reaper_remote.html";
      a.click();
    }

    function applyReaperMutePreset(preset) {
      const map = {
        BAND_FULL: ["mute-bateria", "mute-bass", "mute-acoustic", "mute-electric", "mute-piano-keys", "mute-vocals"],
        CLEAR: []
      };
      const activeSet = new Set(map[preset] || []);
      document.querySelectorAll(".reaper-mute-chk").forEach(chk => {
        chk.checked = activeSet.has(chk.id);
      });
    }

    function getReaperLiveMuteFlags() {
      return {
        BATERIA: !!document.getElementById("mute-bateria")?.checked,
        BASS: !!document.getElementById("mute-bass")?.checked,
        ACOUSTIC_GUITAR: !!document.getElementById("mute-acoustic")?.checked,
        ELECTRIC_GUITAR: !!document.getElementById("mute-electric")?.checked,
        PIANO_KEYS: !!document.getElementById("mute-piano-keys")?.checked,
        VOCALS: !!document.getElementById("mute-vocals")?.checked,
        BGV: !!document.getElementById("mute-bgv")?.checked
      };
    }

    function shouldMuteSlotInReaper(slotId, groupKey, muteFlags) {
      if (!muteFlags) return false;
      if (groupKey === "BATERIA" && muteFlags.BATERIA) return true;
      if (slotId === "BASS" && muteFlags.BASS) return true;
      if (slotId === "ACOUSTIC_GUITAR" && muteFlags.ACOUSTIC_GUITAR) return true;
      if (slotId === "ELECTRIC_GUITAR" && muteFlags.ELECTRIC_GUITAR) return true;
      if ((slotId === "PIANO" || slotId === "KEYS") && muteFlags.PIANO_KEYS) return true;
      if (slotId === "VOCALS" && muteFlags.VOCALS) return true;
      if (slotId === "BGV" && muteFlags.BGV) return true;
      return false;
    }

    function buildReaperRoutingLines(lane, routing) {
      if (lane.isMidi) return `    MAINSEND 1 0\n`;
      if (routing === "UMC404_C3G4") {
        if (lane.id === "METRONOME") return `    MAINSEND 0 0\n    HWOUT 1026 0 1 0 0 0 1 -1:U -1\n`;
        if (lane.id === "GUIA")      return `    MAINSEND 0 0\n    HWOUT 1027 0 1 0 0 0 1 -1:U -1\n`;
      } else if (routing === "UMC404_C4G3") {
        if (lane.id === "GUIA")      return `    MAINSEND 0 0\n    HWOUT 1026 0 1 0 0 0 1 -1:U -1\n`;
        if (lane.id === "METRONOME") return `    MAINSEND 0 0\n    HWOUT 1027 0 1 0 0 0 1 -1:U -1\n`;
      } else if (routing === "MULTI_OUT" && lane.isClickGuide) {
        return `    MAINSEND 0 0\n    HWOUT 2 0 1 0 0 0 1 -1:U -1\n`;
      }
      return `    MAINSEND 1 0\n`;
    }

    const V4_CUE_REGION_META = {
      INTRO:        { label: "Intro",        r: 96,  g: 165, b: 250 },
      VERSO:        { label: "Verso",        r: 74,  g: 222, b: 128 },
      PRE_REFRAO:   { label: "Pré-Refrão",   r: 250, g: 204, b: 21  },
      REFRAO:       { label: "Refrão",       r: 248, g: 113, b: 113 },
      INSTRUMENTAL: { label: "Instrumental", r: 192, g: 132, b: 252 },
      PONTE:        { label: "Ponte",        r: 251, g: 146, b: 60  },
      SUBIR:        { label: "Rampa",        r: 232, g: 121, b: 249 },
      DESCE:        { label: "Acapela",      r: 45,  g: 212, b: 191 },
      FINAL:        { label: "Final",        r: 148, g: 163, b: 184 }
    };

    function buildReaperLyricsTrackXml(slidesArr, songLenSec) {
      if (!Array.isArray(slidesArr) || slidesArr.length === 0) return "";
      const valid = slidesArr.filter(s => s && s.text && String(s.text).trim()).sort((a, b) => (Number(a.timeSec) || 0) - (Number(b.timeSec) || 0));
      if (!valid.length) return "";
      let itemsXml = "";
      valid.forEach((sl, idx) => {
        const pos = Math.max(0, Number(sl.timeSec) || 0);
        const nextPos = (idx < valid.length - 1) ? Math.max(pos + 1.0, Number(valid[idx + 1].timeSec) || (pos + 4)) : Math.max(pos + 2.0, songLenSec);
        const len = Math.max(1.0, nextPos - pos);
        const noteLines = String(sl.text).replace(/\r\n/g, "\n").split("\n").map(l => `        |${l}`).join("\n");
        itemsXml +=
          `    <ITEM\n` +
          `      POSITION ${pos.toFixed(6)}\n` +
          `      LENGTH ${len.toFixed(6)}\n` +
          `      NAME "Slide ${idx + 1}"\n` +
          `      <NOTES\n${noteLines}\n      >\n` +
          `    >\n`;
      });
      const col = rgbToReaperNative(201, 164, 73);
      return `  <TRACK\n    NAME "Lyrics"\n    PEAKCOL ${col}\n    VOLPAN 1 0 -1 -1 1\n    MUTESOLO 0 0 0\n    ISBUS 0 0\n    MAINSEND 0 0\n${itemsXml}  >\n`;
    }

    function buildReaperTracksXmlFromSlots(slotsList, routing, muteFlags) {
      const visibleLanes = slotsList.filter(lane => !lane.optional || lane.itemsRpp.length > 0);
      let tracksRpp = "";
      let activeGroupKey = null;

      visibleLanes.forEach((lane, idx) => {
        const grp = lane.group || null;
        const nextLane = visibleLanes[idx + 1] || null;
        const nextGrp = nextLane ? (nextLane.group || null) : null;

        if (grp && grp !== activeGroupKey) {
          const gMeta = REAPER_FOLDER_GROUPS[grp] || { name: grp, r: 201, g: 164, b: 73 };
          const gCol = rgbToReaperNative(gMeta.r, gMeta.g, gMeta.b);
          const gPan = (routing === "SPLIT_LR") ? 1 : 0;
          const grpMuted = (grp === "BATERIA" && muteFlags && muteFlags.BATERIA) ? 1 : 0;
          tracksRpp +=
            `  <TRACK\n` +
            `    NAME "${gMeta.name}"\n` +
            `    PEAKCOL ${gCol}\n` +
            `    VOLPAN 1 ${gPan} -1 -1 1\n` +
            `    MUTESOLO ${grpMuted} 0 0\n` +
            `    ISBUS 1 1\n` +
            `    MAINSEND 1 0\n` +
            `  >\n`;
          activeGroupKey = grp;
        }

        const isLastInGroup = !!(grp && nextGrp !== grp);
        const isBusLine = grp ? (isLastInGroup ? `    ISBUS 2 -1\n` : `    ISBUS 0 0\n`) : `    ISBUS 0 0\n`;
        const peakCol = rgbToReaperNative(lane.r, lane.g, lane.b);
        const panVal = grp ? 0 : ((routing === "SPLIT_LR" && !lane.isMidi) ? (lane.isClickGuide ? -1 : 1) : 0);
        const isMuted = (shouldMuteSlotInReaper(lane.id, grp, muteFlags) || /other/i.test(lane.name || lane.id || "")) ? 1 : 0;
        const routingLines = buildReaperRoutingLines(lane, routing);

        tracksRpp +=
          `  <TRACK\n` +
          `    NAME "${lane.name}"\n` +
          `    PEAKCOL ${peakCol}\n` +
          `    VOLPAN 1 ${panVal} -1 -1 1\n` +
          `    MUTESOLO ${isMuted} 0 0\n` +
          isBusLine +
          routingLines +
          lane.itemsRpp.join("") +
          `  >\n`;

        if (isLastInGroup) activeGroupKey = null;
      });
      return tracksRpp;
    }

    // Sobrescreve o gerador .RPP para aplicar Mutes Ao Vivo, UMC 404 e Modo Menu Automações V4 (1 .RPP por música)
    const _prevGenerateReaperRppFileV54 = generateReaperRppFile;
    generateReaperRppFile = async function(downloadFromCloudToDisk = false) {
      const exportLayout = document.getElementById("reaper-export-layout")?.value || "SINGLE_PROJECT";
      const muteFlags = getReaperLiveMuteFlags();
      const routing = document.getElementById("reaper-routing-mode")?.value || "STEREO_CENTER";

      if (exportLayout === "SINGLE_PROJECT") {
        // Reaproveita o motor principal e aplica UMC404 + Live Mutes no pós-processamento se necessário
        // Para máxima precisão, executamos diretamente com nossa função unificada quando há mutes ou UMC404
        const anyMute = Object.values(muteFlags).some(Boolean);
        if (!anyMute && routing !== "UMC404_C3G4" && routing !== "UMC404_C4G3") {
          return _prevGenerateReaperRppFileV54(downloadFromCloudToDisk);
        }
      }

      if (!reaperTargetPayload || !reaperTargetPayload.items.length) return;
      const basePath = document.getElementById("reaper-base-path").value.trim().replace(/[\\/]+$/, "");
      localStorage.setItem("doxa_reaper_base_path", basePath);
      const fallbackSec = Math.max(120, Number(document.getElementById("reaper-slot-sec").value) || 270);
      const autoStop = document.getElementById("reaper-auto-stop").checked;
      const autoBpm = document.getElementById("reaper-auto-bpm").checked;
      const includePad = document.getElementById("reaper-include-continuous-pad") ? document.getElementById("reaper-include-continuous-pad").checked : true;
      const chosenPackId = document.getElementById("reaper-pad-pack-select")?.value || padActivePackId;
      const padPack = getAllPadPacks().find(p => p.id === chosenPackId) || PAD_BUILTIN_PACKS[0];

      const savedMidis = (await dbGet("catalog", "midiAutomations")) || {};
      const savedGuides = (await dbGet("catalog", "guideAutomations")) || {};
      customMidiMemory = savedMidis;
      customGuideMemory = savedGuides;

      const statusBox = document.getElementById("reaper-export-status");
      const btn = document.getElementById("btn-run-reaper-export");
      const btnPack = document.getElementById("btn-download-reaper-pack");
      const progWrap = document.getElementById("reaper-progress-wrap");
      const progBar = document.getElementById("reaper-progress-bar");
      const progTxt = document.getElementById("reaper-progress-text");
      const progPct = document.getElementById("reaper-progress-pct");

      btn.disabled = true; if (btnPack) btnPack.disabled = true;
      statusBox.classList.remove("hidden");
      statusBox.innerHTML = `<p class="font-bold text-amber-300"><i class="fa-solid fa-spinner fa-spin mr-1.5"></i>Montando sessão REAPER Pro (${exportLayout === 'PER_SONG_V4' ? '1 .RPP por Música V4' : 'Culto Único'})...</p>`;

      try {
        if (vsFolders.length === 0 && localVsSubfolders.length === 0) await loadVsFolders(false);
        const sep = basePath.includes("/") ? "/" : "\\";
        const items = reaperTargetPayload.items;
        const folderList = getAvailableReaperFolderList();
        let logHtml = "";

        // Para SINGLE_PROJECT acumulamos tudo num único slotsList; para PER_SONG_V4 criamos um por música!
        const globalSlotsList = REAPER_FIXED_SLOTS.map(s => Object.assign({}, s, { itemsRpp: [] }));
        let globalMarkersRpp = "", globalTempoPoints = "", firstBpm = 120, cursorSec = 0;

        const makeLaneFinder = (targetSlots) => (slotId, usedMap) => {
          const count = (usedMap[slotId] || 0) + 1;
          usedMap[slotId] = count;
          const targetKey = count === 1 ? slotId : `${slotId}_${count}`;
          let lane = targetSlots.find(s => s.id === targetKey);
          if (!lane) {
            const base = targetSlots.find(s => s.id === slotId) || targetSlots[targetSlots.length - 1];
            lane = Object.assign({}, base, { id: targetKey, name: `${base.name} ${count}`, itemsRpp: [] });
            const lastIdx = targetSlots.map(s => s.id.replace(/_\d+$/, "")).lastIndexOf(slotId);
            if (lastIdx > -1) targetSlots.splice(lastIdx + 1, 0, lane);
            else targetSlots.push(lane);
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

        for (let i = 0; i < items.length; i++) {
          const it = items[i];
          const info = getResolvedSongDetails(it);
          const songKey = normalizeSongKey(info.musica);
          const bpmNum = extractNumericBpm(info.tempo) || 120;
          const chosenRef = it.selectedFolderRef !== undefined ? it.selectedFolderRef : (it.forcedFolderRef || findBestFolderMatch(info.musica, info.autor, folderList));

          let songFiles = [], songLenSec = fallbackSec;
          let folderTitleForPaths = sanitizeFileSystemName(info.musica, `Musica_${i + 1}`, "");
          let songDirHandle = null;

          if (chosenRef && String(chosenRef).startsWith("LOCAL::")) {
            const localFolder = localVsSubfolders.find(f => f.folderRef === chosenRef);
            if (localFolder) {
              folderTitleForPaths = localFolder.nome;
              songDirHandle = localFolder.handle;
              try { localFolder.files = await scanAudioFilesRecursive(localFolder.handle, ""); } catch (eRescan) {}
              const realDur = await getMaxDurationFromLocalFiles(localFolder.files);
              if (realDur > 15) songLenSec = Math.ceil(realDur) + 1;
              for (const entry of localFolder.files) {
                let inlineMidiBlock = null;
                if (/\.(mid|midi)$/i.test(entry.name)) {
                  try { inlineMidiBlock = parseStandardMidiBytesToReaperSource(new Uint8Array(await (await entry.handle.getFile()).arrayBuffer()), songLenSec, bpmNum); } catch (eM) {}
                }
                songFiles.push({
                  displayName: entry.name,
                  filePath: `${localFolder.nome}\\${entry.relPath}`,
                  srcTag: getReaperSourceTagByFilename(entry.name),
                  slotId: classifyTrackSlotForReaper(entry.name, localFolder.nome),
                  inlineMidiBlock
                });
              }
            }
          } else if (chosenRef) {
            const driveFolder = vsFolders.find(f => f.folderRef === chosenRef);
            if (driveFolder) {
              folderTitleForPaths = driveFolder.nome;
              let faixasData = await dbGet("catalog", "vsFolder_" + driveFolder.folderRef);
              if (navigator.onLine && scriptUrl) {
                try {
                  const res = await fetch(`${scriptUrl}?action=listarFaixasVs&folderRef=${encodeURIComponent(driveFolder.folderRef)}&t=${Date.now()}`);
                  const d = await res.json();
                  if (d && d.status === "ok") { faixasData = d; await dbPut("catalog", "vsFolder_" + driveFolder.folderRef, d); }
                } catch (eRef) {}
              }
              const faixas = (faixasData && faixasData.faixas) || [];
              const outrosArquivos = (faixasData && faixasData.outrosArquivos) || [];

              if (downloadFromCloudToDisk && localVsRootHandle) {
                const safeFolderName = sanitizeFileSystemName(driveFolder.nome, `Musica_${i + 1}`, "");
                folderTitleForPaths = safeFolderName;
                try { songDirHandle = await localVsRootHandle.getDirectoryHandle(safeFolderName, { create: true }); } catch (eDir) {}

                let maxMeasuredSec = 0;
                const totalFiles = Math.max(1, faixas.length + outrosArquivos.length);
                let completed = 0;
                progWrap?.classList.remove("hidden");

                const songFilesArr = new Array(faixas.length);
                await runWithPool(faixas, 5, async (fx, fIdx) => {
                  const realName = sanitizeFileSystemName(fx.nomeArquivo || fx.nomeFaixa, `Faixa_${fIdx + 1}`, fx.extensao || "m4a");
                  const isMidiFile = /\.(mid|midi)$/i.test(realName);
                  let wroteToDisk = false, fileBlob = null, fileBytes = null;

                  if (songDirHandle) {
                    try {
                      const eh = await songDirHandle.getFileHandle(realName);
                      const ef = await eh.getFile();
                      if (ef && ef.size > 0) { wroteToDisk = true; fileBlob = ef; if (isMidiFile) fileBytes = new Uint8Array(await ef.arrayBuffer()); }
                    } catch (eNo) {}
                  }
                  if (!wroteToDisk) {
                    const rawAudio = await fetchTrackCachedOrNetwork(fx.audioRef, false);
                    fileBytes = base64ToUint8Array(rawAudio.base64);
                    fileBlob = new Blob([fileBytes], { type: rawAudio.mimeType || "audio/mp4" });
                    if (songDirHandle) {
                      try {
                        const fh = await songDirHandle.getFileHandle(realName, { create: true });
                        const w = await fh.createWritable(); await w.write(fileBlob); await w.close();
                        wroteToDisk = true;
                      } catch (eW) {}
                    }
                  }
                  let inlineMidiBlock = null;
                  if (isMidiFile && fileBytes) inlineMidiBlock = parseStandardMidiBytesToReaperSource(fileBytes, fallbackSec, bpmNum);
                  else if (!isMidiFile && fileBlob) {
                    const dur = await measureBlobAudioDuration(fileBlob);
                    if (dur > maxMeasuredSec) maxMeasuredSec = dur;
                  }
                  const finalPath = wroteToDisk ? `${safeFolderName}\\${realName}` : (basePath ? `${basePath}${sep}${driveFolder.nome}${sep}${realName}` : `${driveFolder.nome}${sep}${realName}`);
                  songFilesArr[fIdx] = { displayName: realName, filePath: finalPath, srcTag: getReaperSourceTagByFilename(realName), slotId: classifyTrackSlotForReaper(realName, driveFolder.nome), inlineMidiBlock };
                  completed++;
                  const pct = Math.round(((i + (completed / totalFiles)) / items.length) * 100);
                  if (progBar) progBar.style.width = `${pct}%`;
                  if (progPct) progPct.textContent = `${pct}%`;
                  if (progTxt) progTxt.textContent = `⚡ (${i + 1}/${items.length}) ${completed}/${totalFiles}: ${realName}`;
                });
                songFilesArr.filter(Boolean).forEach(sf => songFiles.push(sf));

                if (songDirHandle && outrosArquivos.length > 0) {
                  await runWithPool(outrosArquivos, 5, async (extra, eIdx) => {
                    const extraName = sanitizeFileSystemName(extra.nomeArquivo, `Arquivo_${eIdx + 1}`, extra.extensao || "");
                    let exists = false;
                    try { const ef = await (await songDirHandle.getFileHandle(extraName)).getFile(); if (ef && ef.size > 0) exists = true; } catch (eNo) {}
                    if (!exists) {
                      try {
                        const rawExtra = await fetchTrackCachedOrNetwork(extra.audioRef, false);
                        const eb = new Blob([base64ToUint8Array(rawExtra.base64)], { type: rawExtra.mimeType || "application/octet-stream" });
                        const fh = await songDirHandle.getFileHandle(extraName, { create: true });
                        const w = await fh.createWritable(); await w.write(eb); await w.close();
                      } catch (eEx) {}
                    }
                    completed++;
                  });
                }
                if (maxMeasuredSec > 15) songLenSec = Math.ceil(maxMeasuredSec) + 1;
              } else {
                const refTrk = faixas.find(fx => !/\.(mid|midi)$/i.test(fx.nomeArquivo || "") && /(click|metronom|bateria|drum|bass|baixo|guia|piano|keys)/i.test(fx.nomeArquivo || "")) || faixas.find(fx => !/\.(mid|midi)$/i.test(fx.nomeArquivo || ""));
                if (refTrk && navigator.onLine && refTrk.audioRef) {
                  try {
                    const rawRef = await fetchTrackCachedOrNetwork(refTrk.audioRef, false);
                    const rd = await measureBlobAudioDuration(new Blob([base64ToUint8Array(rawRef.base64)], { type: rawRef.mimeType || "audio/mp4" }));
                    if (rd > 15) songLenSec = Math.ceil(rd) + 1;
                  } catch (eRefD) {}
                }
                for (let fIdx = 0; fIdx < faixas.length; fIdx++) {
                  const fx = faixas[fIdx];
                  const realName = fx.nomeArquivo || `${fx.nomeFaixa || "Faixa_" + (fIdx + 1)}.m4a`;
                  let inlineMidiBlock = null;
                  if (/\.(mid|midi)$/i.test(realName) && navigator.onLine && scriptUrl && fx.audioRef) {
                    try {
                      const rawMid = await fetchTrackCachedOrNetwork(fx.audioRef, false);
                      if (rawMid && rawMid.base64) {
                        inlineMidiBlock = parseStandardMidiBytesToReaperSource(base64ToUint8Array(rawMid.base64), songLenSec, bpmNum);
                      }
                    } catch (eMid) {}
                  }
                  songFiles.push({
                    displayName: realName,
                    filePath: basePath ? `${basePath}${sep}${driveFolder.nome}${sep}${realName}` : `${driveFolder.nome}${sep}${realName}`,
                    srcTag: getReaperSourceTagByFilename(realName),
                    slotId: classifyTrackSlotForReaper(realName, driveFolder.nome),
                    inlineMidiBlock
                  });
                }
              }
            }
          } else if (downloadFromCloudToDisk && localVsRootHandle) {
            try { songDirHandle = await localVsRootHandle.getDirectoryHandle(folderTitleForPaths, { create: true }); } catch (e) {}
          }

          // Injeta Guia.wav se gerada no app
          const appGuide = customGuideMemory[songKey];
          if (appGuide && appGuide.wavBase64 && !songFiles.some(sf => sf.slotId === "GUIA")) {
            const safeGuideName = sanitizeFileSystemName(`${info.musica} - Guia.wav`, "Guia.wav", "wav");
            let guidePath = basePath ? `${basePath}${sep}${folderTitleForPaths}${sep}${safeGuideName}` : `${folderTitleForPaths}${sep}${safeGuideName}`;
            if (songDirHandle) {
              try {
                const gh = await songDirHandle.getFileHandle(safeGuideName, { create: true });
                const w = await gh.createWritable(); await w.write(new Blob([base64ToUint8Array(appGuide.wavBase64)], { type: "audio/wav" })); await w.close();
                guidePath = `${folderTitleForPaths}\\${safeGuideName}`;
              } catch (eG) {}
            }
            songFiles.push({ displayName: safeGuideName, filePath: guidePath, srcTag: "WAVE", slotId: "GUIA", inlineMidiBlock: null });
          }

          // Injeta Continuous Pad se ativado
          if (includePad && !songFiles.some(sf => sf.slotId === "CONTINUOUS_PAD")) {
            const padNote = resolvePadRootKeyFromSongTom(info.tom);
            let padExt = "wav", padBlobToSave = null;
            if (!padPack.isBuiltin && padPack.tons && padPack.tons[padNote]) {
              padExt = padPack.tons[padNote].extensao || "mp3";
              if (songDirHandle) {
                try { const rp = await fetchTrackCachedOrNetwork(padPack.tons[padNote].audioRef, true); padBlobToSave = new Blob([base64ToUint8Array(rp.base64)], { type: rp.mimeType || "audio/mpeg" }); } catch (eP) {}
              }
            } else if (songDirHandle) {
              padBlobToSave = buildSynthesizedPadLoopWavBytes(padNote, padPack);
            }
            const padFileName = `Continuous_Pad_${padNote.replace("#", "s")}.${padExt}`;
            let padFilePath = basePath ? `${basePath}${sep}${folderTitleForPaths}${sep}${padFileName}` : `${folderTitleForPaths}${sep}${padFileName}`;
            if (songDirHandle && padBlobToSave) {
              try {
                const ph = await songDirHandle.getFileHandle(padFileName, { create: true });
                const w = await ph.createWritable(); await w.write(padBlobToSave); await w.close();
                padFilePath = `${folderTitleForPaths}\\${padFileName}`;
              } catch (ePW) {}
            }
            songFiles.push({ displayName: `Pad (${padNote}) - ${info.musica}`, filePath: padFilePath, srcTag: getReaperSourceTagByFilename(padFileName), slotId: "CONTINUOUS_PAD", isContinuousPadLoop: true, inlineMidiBlock: null });
          }

          // Injeta Holyrics MIDI se salvo no app
          const appMidi = customMidiMemory[songKey];
          if (appMidi && appMidi.base64 && !songFiles.some(sf => sf.slotId === "HOLYRICS_MIDI")) {
            const inlineMidiBlock = parseStandardMidiBytesToReaperSource(base64ToUint8Array(appMidi.base64), songLenSec, bpmNum);
            if (inlineMidiBlock) songFiles.push({ displayName: `${info.musica}_Holyrics.mid`, filePath: "", srcTag: "MIDI", slotId: "HOLYRICS_MIDI", inlineMidiBlock });
          }

          if (exportLayout === "PER_SONG_V4") {
            // MODO COMPATÍVEL COM MENU AUTOMAÇÕES V4: 1 .RPP POR MÚSICA (COM TOM NO NOME, LYRICS E REGIÕES COLORIDAS!)
            const songSlots = REAPER_FIXED_SLOTS.map(s => Object.assign({}, s, { itemsRpp: [] }));
            const getLane = makeLaneFinder(songSlots);
            const usedMap = {};

            songFiles.forEach(sf => {
              const lane = getLane(sf.slotId, usedMap);
              const srcBlock = sf.inlineMidiBlock ? sf.inlineMidiBlock : `      <SOURCE ${sf.srcTag}\n        FILE "${sf.filePath}"\n      >\n`;
              lane.itemsRpp.push(
                `    <ITEM\n      POSITION 0.000000\n      LENGTH ${songLenSec.toFixed(6)}\n      LOOP ${sf.isContinuousPadLoop ? 1 : 0}\n` +
                `      FADEIN 1 ${sf.isContinuousPadLoop ? "3.00" : "0.01"} 0 1 0 0 0\n      FADEOUT 1 ${sf.isContinuousPadLoop ? "4.00" : "0.05"} 0 1 0 0 0\n` +
                `      NAME "${sf.displayName.replace(/"/g, "'")}"\n${srcBlock}    >\n`
              );
            });

            // Busca marcações (slides + cues) do HD local (doxa_automacao.json) ou da Nuvem (Drive) se não estiverem no aparelho
            let effectiveSlides = (appMidi && Array.isArray(appMidi.slides) && appMidi.slides.length > 0) ? appMidi.slides : [];
            let effectiveCues = (appGuide && Array.isArray(appGuide.cues) && appGuide.cues.length > 0) ? appGuide.cues : [];

            if (effectiveSlides.length === 0 || effectiveCues.length === 0) {
              let cloudAuto = null;
              if (songDirHandle) {
                try {
                  const jHandle = await songDirHandle.getFileHandle("doxa_automacao.json");
                  const jTxt = await (await jHandle.getFile()).text();
                  cloudAuto = JSON.parse(jTxt);
                } catch (eLocJson) {}
              }
              if (!cloudAuto && navigator.onLine && scriptUrl) {
                try {
                  const driveRefParam = (chosenRef && !String(chosenRef).startsWith("LOCAL::")) ? chosenRef : "";
                  const rAuto = await fetch(`${scriptUrl}?action=obterAutomacaoMusica&folderRef=${encodeURIComponent(driveRefParam)}&musica=${encodeURIComponent(info.musica)}`);
                  const dAuto = await rAuto.json();
                  if (dAuto && dAuto.status === "ok" && dAuto.found && dAuto.automacao) {
                    cloudAuto = dAuto.automacao;
                  }
                } catch (eCloudJson) {}
              }
              if (cloudAuto) {
                if (effectiveSlides.length === 0 && Array.isArray(cloudAuto.slides)) effectiveSlides = cloudAuto.slides;
                if (effectiveCues.length === 0 && Array.isArray(cloudAuto.cues)) effectiveCues = cloudAuto.cues;
                if (effectiveCues.length === 0 && effectiveSlides.length > 0) {
                  effectiveCues = effectiveSlides.filter(s => s.cueType && Number(s.timeSec) > 0).map(s => ({ cueType: s.cueType, timeSec: s.timeSec }));
                }
              }
            }

            // Monta Regiões Coloridas a partir das marcações de Guia/MIDI (se existirem)
            let songMarkersRpp = "";
            const cues = effectiveCues;
            if (cues.length > 0) {
              cues.forEach((c, cIdx) => {
                const startS = Math.max(0, Number(c.timeSec) || 0);
                const endS = (cIdx < cues.length - 1) ? Math.max(startS + 1, Number(cues[cIdx + 1].timeSec) || (startS + 16)) : songLenSec;
                const meta = V4_CUE_REGION_META[c.cueType] || { label: c.cueType || `Seção ${cIdx + 1}`, r: 201, g: 164, b: 73 };
                const col = rgbToReaperNative(meta.r, meta.g, meta.b);
                songMarkersRpp += `  MARKER ${cIdx + 1} ${startS.toFixed(6)} "${meta.label}" 1 ${col} 1 R\n  MARKER ${cIdx + 1} ${endS.toFixed(6)} "" 1\n`;
              });
            } else {
              const col = rgbToReaperNative(201, 164, 73);
              songMarkersRpp += `  MARKER 1 0.000000 "Intro" 1 ${col} 1 R\n  MARKER 1 ${songLenSec.toFixed(6)} "" 1\n`;
            }

            const lyricsXml = buildReaperLyricsTrackXml(effectiveSlides, songLenSec);
            const tracksXml = buildReaperTracksXmlFromSlots(songSlots, routing, muteFlags) + lyricsXml;
            const rppSongContent = `<REAPER_PROJECT 0.1 "7.0" 1730000000\n  TEMPO ${bpmNum} 4 4\n${songMarkersRpp}${tracksXml}>\n`;

            const tomClean = (info.tom && info.tom !== "-") ? info.tom.replace(/[\\/:*?"<>|]/g, "") : "C";
            const rppSongName = sanitizeFileSystemName(`${String(i + 1).padStart(2, "0")} - ${info.musica} (${tomClean}).rpp`, `Musica_${i + 1} (${tomClean}).rpp`, "rpp");

            if (localVsRootHandle) {
              try {
                const fh = await localVsRootHandle.getFileHandle(rppSongName, { create: true });
                const w = await fh.createWritable(); await w.write(rppSongContent); await w.close();
              } catch (eW) {}
            } else {
              const a = document.createElement("a");
              a.href = URL.createObjectURL(new Blob([rppSongContent], { type: "application/octet-stream" }));
              a.download = rppSongName; a.click();
              await new Promise(r => setTimeout(r, 250));
            }
            logHtml += `<div class="text-emerald-400">✓ <strong>${rppSongName}</strong> (${songFiles.length} pistas${lyricsXml ? ' + Lyrics' : ''} • ${bpmNum} BPM)</div>`;
          } else {
            // MODO PROJETO ÚNICO COM MUTES AO VIVO & UMC 404
            if (autoBpm && bpmNum >= 40 && bpmNum <= 240) {
              if (i === 0) firstBpm = bpmNum;
              globalTempoPoints += `    PT ${cursorSec.toFixed(6)} ${bpmNum} 1\n`;
            }
            const regionTitle = `${i + 1}. ${info.musica} (${info.tom})`.replace(/"/g, "'");
            const endSec = cursorSec + songLenSec;
            const regionColor = rgbToReaperNative(201, 164, 73);
            globalMarkersRpp += `  MARKER ${i + 1} ${cursorSec.toFixed(6)} "${regionTitle}" 1 ${regionColor} 1 R\n  MARKER ${i + 1} ${endSec.toFixed(6)} "" 1\n`;
            if (autoStop) globalMarkersRpp += `  MARKER ${100 + i} ${(endSec + 0.5).toFixed(6)} "!1016" 0 0 1 R\n`;

            const getLane = makeLaneFinder(globalSlotsList);
            const usedMap = {};
            songFiles.forEach(sf => {
              const lane = getLane(sf.slotId, usedMap);
              const srcBlock = sf.inlineMidiBlock ? sf.inlineMidiBlock : `      <SOURCE ${sf.srcTag}\n        FILE "${sf.filePath}"\n      >\n`;
              lane.itemsRpp.push(
                `    <ITEM\n      POSITION ${cursorSec.toFixed(6)}\n      LENGTH ${songLenSec.toFixed(6)}\n      LOOP ${sf.isContinuousPadLoop ? 1 : 0}\n` +
                `      FADEIN 1 ${sf.isContinuousPadLoop ? "3.00" : "0.01"} 0 1 0 0 0\n      FADEOUT 1 ${sf.isContinuousPadLoop ? "4.00" : "0.05"} 0 1 0 0 0\n` +
                `      NAME "${sf.displayName.replace(/"/g, "'")}"\n${srcBlock}    >\n`
              );
            });
            logHtml += `<div class="text-emerald-400">✓ <strong>Região ${i + 1} (${info.musica}):</strong> ${songFiles.length} pistas • <strong>${formatSeconds(songLenSec)}</strong></div>`;
            cursorSec = endSec + 20;
          }
        }

        if (exportLayout === "PER_SONG_V4") {
          statusBox.innerHTML = `<p class="font-bold text-amber-300 mb-1">✅ ${items.length} projetos individuais (.RPP) gerados no padrão Menu Automações V4!</p>${logHtml}`;
        } else {
          const tracksXml = buildReaperTracksXmlFromSlots(globalSlotsList, routing, muteFlags);
          const tempoEnv = globalTempoPoints ? `  <TEMPOENVEX\n${globalTempoPoints}  >\n` : "";
          const rppContent = `<REAPER_PROJECT 0.1 "7.0" 1730000000\n  TEMPO ${firstBpm} 4 4\n${tempoEnv}${globalMarkersRpp}${tracksXml}>\n`;
          const safeRppName = sanitizeFileSystemName(reaperTargetPayload.fileName, "Culto_DOXA.rpp", "rpp");
          let savedDirectly = false;
          if (localVsRootHandle) {
            try {
              const fh = await localVsRootHandle.getFileHandle(safeRppName, { create: true });
              const w = await fh.createWritable(); await w.write(rppContent); await w.close();
              savedDirectly = true;
              statusBox.innerHTML = `<p class="font-bold text-amber-300 mb-1">✅ Projeto salvo em "${localVsRootHandle.name}\\${safeRppName}" com roteamento ${routing} e mutes aplicados!</p>${logHtml}`;
            } catch (eS) {}
          }
          if (!savedDirectly) {
            const a = document.createElement("a");
            a.href = URL.createObjectURL(new Blob([rppContent], { type: "application/octet-stream" }));
            a.download = safeRppName; a.click();
            statusBox.innerHTML = `<p class="font-bold text-white mb-1">✅ Arquivo "${safeRppName}" gerado com sucesso!</p>${logHtml}`;
          }
        }
      } catch (e) {
        statusBox.innerHTML = `<div class="text-rose-400">Erro ao gerar projeto: ${e.message || e}</div>`;
      } finally {
        progWrap?.classList.add("hidden");
        btn.disabled = false; if (btnPack) btnPack.disabled = false;
      }
    };

  
    // ============================================================================
    // 18. SINCRONIZAÇÃO NA NUVEM (GOOGLE DRIVE) DO ESTÚDIO MIDI / HOLYRICS / GUIA
    //     Salva doxa_automacao.json + .MID + Guia.wav direto na pasta VS da música!
    // ============================================================================
    function injectMidiCloudSyncButton() {
      const midiTopHeader = document.querySelector("#view-midi > div:first-child > div:last-child");
      if (midiTopHeader && !document.getElementById("btn-midi-save-cloud")) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.id = "btn-midi-save-cloud";
        btn.onclick = () => saveMidiAutomationToCloudDrive();
        btn.className = "px-4 py-2 rounded-xl bg-amber-500 text-black text-xs font-extrabold flex items-center gap-1.5 shadow";
        btn.title = "Salva doxa_automacao.json, o arquivo .MID e a Guia.wav direto na subpasta desta música na pasta VS do Google Drive";
        btn.innerHTML = `<i class="fa-brands fa-google-drive"></i><span>Salvar na Nuvem (Drive)</span>`;
        midiTopHeader.prepend(btn);
      }
    }

    async function saveMidiAutomationToCloudDrive() {
      if (midiSlides.length === 0) {
        alert("Gere os slides e marque os tempos primeiro antes de salvar no Google Drive.");
        return;
      }
      if (!navigator.onLine || !scriptUrl) {
        alert("Conecte-se à internet para salvar as marcações na pasta VS do Google Drive.");
        return;
      }

      const title = midiStudioSong ? midiStudioSong.musica : prompt("Digite o nome da música para salvar na pasta VS do Drive:");
      if (!title) return;

      const btn = document.getElementById("btn-midi-save-cloud");
      const origHtml = btn ? btn.innerHTML : "";
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i><span>Salvando no Drive...</span>`;
      }

      try {
        const key = normalizeSongKey(title);
        const bpm = Math.max(40, Math.min(240, Number(document.getElementById("midi-bpm-input")?.value) || 120));
        const triggerMode = document.getElementById("midi-trigger-mode")?.value || "SLIDE_NOTE";
        const rawLyrics = document.getElementById("midi-raw-lyrics")?.value || "";
        const midiBytes = buildHolyricsStandardMidiBytes();
        const midiBase64 = uint8ArrayToBase64(midiBytes);

        const slidesClean = midiSlides.map(sl => ({
          text: sl.text,
          timeSec: Number(sl.timeSec) || 0,
          midiNote: sl.midiNote || 60,
          cueType: sl.cueType || "",
          skipped: !!sl.skipped
        }));
        const cutsClean = (typeof computeNonDestructiveCutsFromSlides === "function")
          ? computeNonDestructiveCutsFromSlides(slidesClean, bpm)
          : [];
        const cuesClean = slidesClean
          .filter(sl => sl.cueType && sl.timeSec > 0)
          .map(sl => ({ cueType: sl.cueType, timeSec: sl.timeSec }));

        // 1. Atualiza memória local (IndexedDB)
        const savedMidis = (await dbGet("catalog", "midiAutomations")) || {};
        savedMidis[key] = { musica: title, bpm, base64: midiBase64, slides: slidesClean, cuts: cutsClean, updatedAt: Date.now() };
        await dbPut("catalog", "midiAutomations", savedMidis);
        customMidiMemory = savedMidis;

        const savedGuides = (await dbGet("catalog", "guideAutomations")) || {};
        const guideWavB64 = (savedGuides[key] && savedGuides[key].wavBase64) ? savedGuides[key].wavBase64 : "";
        if (!savedGuides[key]) {
          savedGuides[key] = { musica: title, bpm, wavBase64: "", cues: cuesClean, updatedAt: Date.now() };
        } else {
          savedGuides[key].cues = cuesClean;
          savedGuides[key].bpm = bpm;
        }
        await dbPut("catalog", "guideAutomations", savedGuides);
        customGuideMemory = savedGuides;

        // 2. Localiza a subpasta correspondente dentro de VS (se já existir)
        if (vsFolders.length === 0) await loadVsFolders(false);
        const matchedFolderRef = findBestFolderMatch(title, midiStudioSong ? midiStudioSong.autor : "", vsFolders);

        const automacaoObj = {
          version: "7.0",
          musica: title,
          bpm,
          triggerMode,
          rawLyrics,
          slides: slidesClean,
          cues: cuesClean,
          cuts: cutsClean,
          updatedAt: new Date().toISOString()
        };

        const payload = {
          action: "salvarAutomacaoMusicaDrive",
          folderRef: matchedFolderRef || "",
          musica: title,
          automacao: automacaoObj,
          midiBase64: midiBase64,
          guideWavBase64: guideWavB64
        };

        await fetch(scriptUrl, {
          method: "POST",
          mode: "no-cors",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify(payload)
        });

        // Limpa cache da pasta VS para refletir os novos arquivos imediatamente
        if (matchedFolderRef) await dbPut("catalog", "vsFolder_" + matchedFolderRef, null);

        alert(
          `✅ Marcações salvas na nuvem (Google Drive) dentro da pasta VS de "${title}"!\n\n` +
          `• doxa_automacao.json (Slides, Cues e Letra)\n` +
          `• ${title}_Holyrics.mid` +
          (guideWavB64 ? `\n• ${title} - Guia.wav` : "") +
          `\n\nAgora qualquer computador/tablet carrega essas marcações automaticamente e o Exportador REAPER V4 já cria as Regiões + Lyrics!`
        );
      } catch (err) {
        alert("Erro ao salvar no Google Drive: " + (err.message || err));
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = origHtml;
        }
      }
    }

    // Ao selecionar uma música no Estúdio MIDI, carrega automaticamente doxa_automacao.json do Google Drive (ou cache local)
    const _origSelectSongForMidiStudioCloud = selectSongForMidiStudio;
    selectSongForMidiStudio = async function(songId) {
      _origSelectSongForMidiStudioCloud(songId);
      if (!midiStudioSong) return;

      const songKey = normalizeSongKey(midiStudioSong.musica);
      let loadedAuto = null;

      // 1. Tenta carregar da Nuvem (Google Drive -> pasta VS da música)
      if (navigator.onLine && scriptUrl) {
        try {
          if (vsFolders.length === 0) await loadVsFolders(false);
          const fRef = findBestFolderMatch(midiStudioSong.musica, midiStudioSong.autor, vsFolders);
          const res = await fetch(`${scriptUrl}?action=obterAutomacaoMusica&folderRef=${encodeURIComponent(fRef || "")}&musica=${encodeURIComponent(midiStudioSong.musica)}&t=${Date.now()}`);
          const data = await res.json();
          if (data && data.status === "ok" && data.found && data.automacao) {
            loadedAuto = data.automacao;
          }
        } catch (e) {}
      }

      // 2. Fallback para memória local se não houver na nuvem ou estiver offline
      if (!loadedAuto) {
        const localMidis = (await dbGet("catalog", "midiAutomations")) || {};
        if (localMidis[songKey] && Array.isArray(localMidis[songKey].slides) && localMidis[songKey].slides.length > 0) {
          loadedAuto = {
            bpm: localMidis[songKey].bpm,
            slides: localMidis[songKey].slides,
            rawLyrics: localMidis[songKey].slides.map(s => s.text).join("\n\n")
          };
        }
      }

      if (loadedAuto && Array.isArray(loadedAuto.slides) && loadedAuto.slides.length > 0) {
        if (loadedAuto.bpm) {
          const bpmInp = document.getElementById("midi-bpm-input");
          if (bpmInp) bpmInp.value = loadedAuto.bpm;
        }
        if (loadedAuto.triggerMode) {
          const modeSel = document.getElementById("midi-trigger-mode");
          if (modeSel) modeSel.value = loadedAuto.triggerMode;
        }
        const rawTa = document.getElementById("midi-raw-lyrics");
        if (rawTa) {
          rawTa.value = loadedAuto.rawLyrics || loadedAuto.slides.map(s => s.text).join("\n\n");
        }
        midiSlides = loadedAuto.slides.map((sl, idx) => ({
          text: sl.text || "",
          timeSec: Number(sl.timeSec) || 0,
          midiNote: sl.midiNote || computeMidiNoteForSlide(idx),
          cueType: sl.cueType || ""
        }));
        midiTapIndex = 0;
        renderMidiSlidesList();
      }
    };

    injectMidiCloudSyncButton();

  
    // ============================================================================
    // 19. CONSTRUTOR DE MEDLEYS DOXA (SUBPASTA 'VS/_Medleys' + EMENDA NO REAPER)
    //     - BIBLIOTECA DE MEDLEYS SALVOS EM JSON NA SUBPASTA '_Medleys' DO DRIVE
    //     - RECORTE NÃO-DESTRUTIVO (SOFFS/LENGTH), PITCH MELÓDICO (ELASTIQUE PRO)
    //     - TRANSIÇÕES: CORTE SECO, PONTE CONTINUOUS PAD (4/8 COMP.), CROSSFADE
    //     - EMENDA RÁPIDA ("UNIR C/ PRÓXIMA") DIRETO NO MODAL DO REAPER (.RPP)
    // ============================================================================
    let medleysLibrary = [];
    let medleysFolderUrl = "";
    let activeMedley = null; // { id, fileId, fileName, nome, targetKey, bpmMode, targetBpm, blocks: [...] }
    let medleySectionsCache = {}; // folderRef/songKey -> [{ cueType, timeSec, text }]

    const MEDLEY_MELODIC_SLOTS = new Set([
      "VOCALS", "BGV", "BASS", "ACOUSTIC_GUITAR", "ELECTRIC_GUITAR",
      "PIANO", "KEYS", "CONTINUOUS_PAD", "STRINGS", "WINDS", "OTHERS"
    ]);

    function createEmptyMedleyDraft() {
      return {
        id: "medley_" + Date.now(),
        fileId: "",
        fileName: "",
        nome: "Novo Medley DOXA",
        targetKey: "",
        bpmMode: "PER_SONG",
        targetBpm: 120,
        blocks: []
      };
    }

    function computeShortestSemitoneShift(fromTom, toTom) {
      if (!fromTom || !toTom || fromTom === "-" || toTom === "-") return 0;
      const fromKey = resolvePadRootKeyFromSongTom(fromTom);
      const toKey = resolvePadRootKeyFromSongTom(toTom);
      const i1 = PAD_CHROMATIC_KEYS.indexOf(fromKey);
      const i2 = PAD_CHROMATIC_KEYS.indexOf(toKey);
      if (i1 === -1 || i2 === -1) return 0;
      let diff = (i2 - i1 + 12) % 12;
      if (diff > 6) diff -= 12;
      return diff;
    }

    function parseMmSsToSec(str) {
      if (str === null || str === undefined) return 0;
      const s = String(str).trim();
      if (!s) return 0;
      if (s.includes(":")) {
        const parts = s.split(":");
        const m = parseInt(parts[0], 10) || 0;
        const sec = parseFloat(String(parts[1] || "0").replace(",", ".")) || 0;
        return Math.max(0, m * 60 + sec);
      }
      return Math.max(0, parseFloat(s.replace(",", ".")) || 0);
    }

    function formatSecToMmSs(sec) {
      if (!sec || sec <= 0 || isNaN(sec)) return "";
      const m = Math.floor(sec / 60);
      const s = Math.floor(sec % 60);
      return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    }

    function ensureMedleysDomAndNav() {
      const mainEl = document.querySelector("main");
      if (mainEl && !document.getElementById("view-medleys")) {
        const sec = document.createElement("section");
        sec.id = "view-medleys";
        sec.className = "hidden space-y-4 pb-20";
        sec.innerHTML = `
          <div class="bg-slate-900 border border-amber-500/40 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-xl">
            <div class="flex items-center gap-3">
              <div class="w-11 h-11 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-300 text-xl">
                <i class="fa-solid fa-link"></i>
              </div>
              <div>
                <h2 class="text-base sm:text-lg font-black text-white tracking-tight">Construtor de Medley</h2>
                <p class="text-xs text-slate-400">Salvo na subpasta <code>VS/_Medleys</code> do Drive • Zero duplicação de áudio • Exportação .RPP com élastique Pro</p>
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <a id="btn-open-medleys-drive" href="#" target="_blank" class="hidden px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-amber-300 text-xs font-bold items-center gap-1.5">
                <i class="fa-brands fa-google-drive"></i><span>Subpasta _Medleys</span>
              </a>
              <button type="button" onclick="loadMedleysFromDrive(true)" class="px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5">
                <i class="fa-solid fa-arrows-rotate" id="medleys-sync-icon"></i><span>Sincronizar</span>
              </button>
              <button type="button" onclick="openActiveMedleyInVsSetlist()" class="px-3 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-extrabold flex items-center gap-1.5 shadow" title="Carrega as músicas deste medley no Setlist ao vivo do DOXA VS">
                <i class="fa-solid fa-sliders"></i><span>Abrir no DOXA VS</span>
              </button>
              <button type="button" onclick="startNewMedleyDraft()" class="px-3.5 py-2 rounded-xl bg-amber-500 text-black text-xs font-extrabold flex items-center gap-1.5 shadow">
                <i class="fa-solid fa-plus"></i><span>Novo Medley</span>
              </button>
            </div>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <!-- COLUNA ESQUERDA: BIBLIOTECA DE MEDLEYS (SUBPASTA _Medleys) -->
            <div class="lg:col-span-4 bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3 shadow-lg flex flex-col max-h-[76vh]">
              <div class="flex items-center justify-between">
                <span class="text-xs font-extrabold uppercase tracking-wider text-amber-300">Subpasta _Medleys (<span id="medleys-count">0</span>)</span>
              </div>
              <input type="text" id="medleys-search-input" oninput="renderMedleysLibraryList()" placeholder="Buscar medley salvo..." class="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white" />
              <div id="medleys-library-list" class="flex-1 overflow-y-auto custom-scroll space-y-2 pr-1"></div>
            </div>

            <!-- COLUNA DIREITA: EDITOR DO MEDLEY ATIVO -->
            <div class="lg:col-span-8 bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4 shadow-lg">
              <div class="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end border-b border-slate-800 pb-4">
                <div class="sm:col-span-5">
                  <label class="block text-[11px] font-bold text-amber-300 uppercase mb-1">Nome do Medley</label>
                  <input type="text" id="medley-name-input" oninput="if(activeMedley) activeMedley.nome=this.value" placeholder="Ex: Medley Adoração em G" class="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white font-bold" />
                </div>
                <div class="sm:col-span-2">
                  <label class="block text-[11px] font-bold text-slate-300 uppercase mb-1">Tom Alvo</label>
                  <select id="medley-target-key" onchange="onChangeMedleyTargetKey(this.value)" class="w-full px-2.5 py-2 bg-slate-800 border border-slate-700 rounded-xl text-xs text-amber-300 font-bold">
                    <option value="">Original</option>
                    ${PAD_CHROMATIC_KEYS.map(k => `<option value="${k}">${k}</option>`).join("")}
                  </select>
                </div>
                <div class="sm:col-span-3">
                  <label class="block text-[11px] font-bold text-slate-300 uppercase mb-1">Andamento (BPM)</label>
                  <select id="medley-bpm-mode" onchange="onChangeMedleyBpmMode(this.value)" class="w-full px-2.5 py-2 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white font-semibold">
                    <option value="PER_SONG">Mapa de Tempo (Original)</option>
                    <option value="LOCK_BPM">Travar BPM Único</option>
                  </select>
                </div>
                <div class="sm:col-span-2" id="medley-lock-bpm-wrap">
                  <label class="block text-[11px] font-bold text-slate-300 uppercase mb-1">BPM Fixo</label>
                  <input type="number" id="medley-target-bpm" value="74" min="40" max="220" oninput="if(activeMedley) activeMedley.targetBpm=Number(this.value)||74" class="w-full px-2.5 py-2 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white font-bold text-center" />
                </div>
              </div>

              <!-- ADICIONAR MÚSICA AO MEDLEY -->
              <div class="bg-slate-800/60 border border-slate-700 rounded-xl p-3 space-y-2">
                <label class="block text-[11px] font-extrabold uppercase text-amber-300">Adicionar Música ao Medley (Puxa VS, Tom, BPM e Seções Salvas)</label>
                <div class="flex flex-wrap gap-2 relative">
                  <div class="flex-1 min-w-[200px] relative">
                    <input type="text" id="medley-add-song-search" autocomplete="off" onfocus="filterMedleySongPicker()" oninput="filterMedleySongPicker()" placeholder="Digite o nome da música ou pasta VS..." class="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-xs text-white" />
                    <div id="medley-song-picker-drop" class="hidden absolute left-0 right-0 mt-1 bg-slate-950 border border-amber-500/50 rounded-xl shadow-2xl max-h-56 overflow-y-auto z-40 custom-scroll"></div>
                  </div>
                </div>
              </div>

              <!-- BLOCOS DO MEDLEY -->
              <div id="medley-blocks-container" class="space-y-2.5"></div>

              <!-- BARRA DE PROGRESSO / LOG DO EXPORTADOR MEDLEY -->
              <div id="medley-export-status" class="hidden p-3 bg-slate-950 border border-amber-500/40 rounded-xl text-xs text-slate-200 space-y-1 max-h-44 overflow-y-auto custom-scroll"></div>

              <!-- BOTÕES FINAIS DO MEDLEY -->
              <div class="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-800">
                <button type="button" onclick="saveActiveMedleyToDrive()" id="btn-save-medley-drive" class="px-4 py-2.5 rounded-xl bg-amber-500 text-black text-xs font-extrabold flex items-center gap-1.5 shadow">
                  <i class="fa-brands fa-google-drive"></i><span>Salvar na Subpasta _Medleys (Drive)</span>
                </button>
                <div class="flex flex-wrap items-center gap-2">
                  <button type="button" onclick="exportActiveMedleyHolyricsTxt()" class="px-3.5 py-2.5 rounded-xl bg-cyan-600/25 hover:bg-cyan-600/40 border border-cyan-500/40 text-cyan-200 text-xs font-extrabold flex items-center gap-1.5" title="Gera um arquivo .TXT com o mapa exato da letra do medley para o Holyrics">
                    <i class="fa-solid fa-file-lines"></i><span>Letra .TXT (Holyrics)</span>
                  </button>
                  <button type="button" onclick="openActiveMedleyChordInStage()" class="px-3.5 py-2.5 rounded-xl bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-500/40 text-emerald-200 text-xs font-extrabold flex items-center gap-1.5" title="Abre a cifra unificada, cortada e transposta do medley no Modo Palco / ChartBuilder">
                    <i class="fa-solid fa-guitar"></i><span>Cifra (Palco)</span>
                  </button>
                  <button type="button" onclick="downloadActiveMedleyChordTxt()" class="px-3 py-2.5 rounded-xl bg-slate-800 border border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center gap-1.5" title="Baixa a cifra unificada do medley em .TXT">
                    <i class="fa-solid fa-download"></i><span>Cifra .TXT</span>
                  </button>
                  <button type="button" onclick="exportActiveMedleyPdf()" class="px-3.5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold flex items-center gap-1.5 shadow" title="Exporta o PDF Oficial DOXA com roteiro, tons, transições e cifra do medley">
                    <i class="fa-solid fa-file-pdf"></i><span>PDF do Medley</span>
                  </button>
                  <button type="button" onclick="exportActiveMedleyToReaper(true)" id="btn-export-medley-offline" class="px-4 py-2.5 rounded-xl bg-slate-800 border border-amber-500/40 text-amber-300 text-xs font-extrabold flex items-center gap-1.5">
                    <i class="fa-solid fa-cloud-arrow-down"></i><span>Baixar VS + Gerar .RPP</span>
                  </button>
                  <button type="button" onclick="exportActiveMedleyToReaper(false)" id="btn-export-medley-rpp" class="px-4 py-2.5 rounded-xl bg-slate-800 border border-slate-600 text-white text-xs font-extrabold flex items-center gap-1.5">
                    <i class="fa-solid fa-sliders"></i><span>Gerar Só .RPP</span>
                  </button>
                </div>
              </div>
            </div>
          </div>`;
        mainEl.appendChild(sec);
      }

      // Botões de navegação (Topo, Drawer e atalho dentro da aba VS)
      const topVs = document.getElementById("tab-vs");
      if (topVs && !document.getElementById("tab-medleys")) {
        const b = document.createElement("button");
        b.id = "tab-medleys";
        b.type = "button";
        b.onclick = () => switchTab("medleys");
        b.className = "px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 text-slate-300 hover:text-white";
        b.innerHTML = `<i class="fa-solid fa-link text-amber-400"></i><span>Construtor de Medley</span>`;
        topVs.insertAdjacentElement("afterend", b);
      }

      const drawerVs = document.getElementById("drawer-tab-vs");
      if (drawerVs && !document.getElementById("drawer-tab-medleys")) {
        const db = document.createElement("button");
        db.id = "drawer-tab-medleys";
        db.type = "button";
        db.onclick = () => { if (typeof closeSideDrawer === "function") closeSideDrawer(); switchTab("medleys"); };
        db.className = "w-full px-3.5 py-2.5 rounded-xl text-left text-sm font-semibold flex items-center justify-between text-slate-300 hover:bg-slate-800";
        db.innerHTML = `<span class="flex items-center gap-3"><i class="fa-solid fa-link w-5 text-center text-amber-400"></i><span>Construtor de Medley</span></span><span id="drawer-badge-medleys" class="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-bold">Novo</span>`;
        drawerVs.insertAdjacentElement("afterend", db);
      }

      const vsHeaderBtns = document.querySelector("#view-vs > div:first-child > div:last-child");
      if (vsHeaderBtns && !document.getElementById("btn-vs-open-medleys")) {
        const mb = document.createElement("button");
        mb.id = "btn-vs-open-medleys";
        mb.type = "button";
        mb.onclick = () => switchTab("medleys");
        mb.className = "px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-extrabold flex items-center gap-1.5";
        mb.innerHTML = `<i class="fa-solid fa-link"></i><span>Construtor de Medley</span>`;
        vsHeaderBtns.prepend(mb);
      }
    }

    async function loadMedleysFromDrive(forceRefresh = false) {
      ensureMedleysDomAndNav();
      const icon = document.getElementById("medleys-sync-icon");
      icon?.classList.add("fa-spin");
      try {
        const cached = await dbGet("catalog", "medleysLibrary_v1");
        if (cached && Array.isArray(cached) && !forceRefresh) {
          medleysLibrary = cached;
          renderMedleysLibraryList();
        }
        if (!navigator.onLine || !scriptUrl) return;
        const res = await fetch(`${scriptUrl}?action=listarMedleys&t=${Date.now()}`);
        const data = await res.json();
        if (data && data.status === "ok" && Array.isArray(data.medleys)) {
          medleysLibrary = data.medleys;
          if (data.folderUrl) {
            medleysFolderUrl = data.folderUrl;
            const linkBtn = document.getElementById("btn-open-medleys-drive");
            if (linkBtn) {
              linkBtn.href = medleysFolderUrl;
              linkBtn.classList.remove("hidden");
              linkBtn.classList.add("inline-flex");
            }
          }
          await dbPut("catalog", "medleysLibrary_v1", medleysLibrary);
          const badge = document.getElementById("drawer-badge-medleys");
          if (badge) badge.textContent = medleysLibrary.length;
          renderMedleysLibraryList();
        }
      } catch (e) {} finally {
        icon?.classList.remove("fa-spin");
      }
    }

    function renderMedleysLibraryList() {
      const listEl = document.getElementById("medleys-library-list");
      const countEl = document.getElementById("medleys-count");
      if (!listEl) return;
      const q = (document.getElementById("medleys-search-input")?.value || "").toLowerCase().trim();
      const filtered = medleysLibrary.filter(m => !q || String(m.nome || "").toLowerCase().includes(q));
      if (countEl) countEl.textContent = filtered.length;

      if (filtered.length === 0) {
        listEl.innerHTML = `<div class="text-center py-8 text-xs text-slate-400">Nenhum medley salvo em <code>VS/_Medleys</code>.<br>Monte seu primeiro medley ao lado e clique em <strong>Salvar na Subpasta _Medleys</strong>.</div>`;
        return;
      }

      listEl.innerHTML = filtered.map((m, idx) => {
        const isAct = activeMedley && activeMedley.id === m.id;
        const nSongs = (m.blocks || []).length;
        const keyBadge = m.targetKey ? `Tom: ${m.targetKey}` : "Tons Originais";
        const bpmBadge = m.bpmMode === "LOCK_BPM" ? `${m.targetBpm || 120} BPM fixo` : "Mapa de BPM";
        return `
          <div class="p-3 rounded-xl border transition ${isAct ? 'bg-amber-500/15 border-amber-400' : 'bg-slate-800/70 border-slate-800 hover:bg-slate-800'} space-y-2">
            <div class="flex items-start justify-between gap-2 cursor-pointer" onclick="openSavedMedleyInEditor('${m.id}')">
              <div class="min-w-0">
                <h4 class="text-xs sm:text-sm font-extrabold text-white truncate">${m.nome}</h4>
                <p class="text-[10px] text-slate-400">${nSongs} música(s) • ${keyBadge} • ${bpmBadge}</p>
              </div>
              <button type="button" onclick="event.stopPropagation(); deleteSavedMedley('${m.id}')" class="w-7 h-7 rounded-lg bg-slate-900 text-rose-400 text-xs shrink-0" title="Excluir medley">×</button>
            </div>
            <div class="text-[10px] text-slate-300 truncate">${(m.blocks || []).map(b => b.musica).join(" → ")}</div>
          </div>`;
      }).join("");
    }

    function startNewMedleyDraft() {
      activeMedley = createEmptyMedleyDraft();
      syncMedleyEditorUi();
      renderMedleysLibraryList();
    }

    function openSavedMedleyInEditor(medleyId) {
      const found = medleysLibrary.find(m => m.id === medleyId);
      if (!found) return;
      activeMedley = JSON.parse(JSON.stringify(found));
      syncMedleyEditorUi();
      renderMedleysLibraryList();
    }

    async function deleteSavedMedley(medleyId) {
      const found = medleysLibrary.find(m => m.id === medleyId);
      if (!found || !confirm(`Excluir o medley "${found.nome}" da subpasta _Medleys?`)) return;
      medleysLibrary = medleysLibrary.filter(m => m.id !== medleyId);
      await dbPut("catalog", "medleysLibrary_v1", medleysLibrary);
      if (activeMedley && activeMedley.id === medleyId) activeMedley = createEmptyMedleyDraft();
      renderMedleysLibraryList();
      syncMedleyEditorUi();
      if (navigator.onLine && scriptUrl) {
        fetch(scriptUrl, {
          method: "POST", mode: "no-cors",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({ action: "excluirMedleyDrive", fileId: found.fileId || "", fileName: found.fileName || "" })
        }).catch(() => {});
      }
    }

    function syncMedleyEditorUi() {
      if (!activeMedley) activeMedley = createEmptyMedleyDraft();
      const nameInp = document.getElementById("medley-name-input");
      const keySel = document.getElementById("medley-target-key");
      const bpmModeSel = document.getElementById("medley-bpm-mode");
      const bpmInp = document.getElementById("medley-target-bpm");
      const bpmWrap = document.getElementById("medley-lock-bpm-wrap");

      if (nameInp) nameInp.value = activeMedley.nome || "";
      if (keySel) keySel.value = activeMedley.targetKey || "";
      if (bpmModeSel) bpmModeSel.value = activeMedley.bpmMode || "PER_SONG";
      if (bpmInp) bpmInp.value = activeMedley.targetBpm || 74;
      if (bpmWrap) bpmWrap.classList.toggle("opacity-40", (activeMedley.bpmMode || "PER_SONG") !== "LOCK_BPM");

      renderMedleyBlocksList();
    }

    function onChangeMedleyTargetKey(val) {
      if (!activeMedley) return;
      activeMedley.targetKey = val;
      activeMedley.blocks.forEach(b => {
        b.semitones = val ? computeShortestSemitoneShift(b.origKey, val) : 0;
      });
      renderMedleyBlocksList();
    }

    function onChangeMedleyBpmMode(val) {
      if (!activeMedley) return;
      activeMedley.bpmMode = val;
      syncMedleyEditorUi();
    }

    function filterMedleySongPicker() {
      const q = (document.getElementById("medley-add-song-search")?.value || "").toLowerCase().trim();
      const drop = document.getElementById("medley-song-picker-drop");
      if (!drop) return;

      const folderList = getAvailableReaperFolderList();
      const results = [];
      const seenNorm = new Set();

      songs.forEach(s => {
        if (q && !(String(s.musica || "").toLowerCase().includes(q) || String(s.autor || "").toLowerCase().includes(q))) return;
        const norm = normalizeSongKey(s.musica);
        seenNorm.add(norm);
        const fRef = findBestFolderMatch(s.musica, s.autor, folderList);
        results.push({ musica: s.musica, autor: s.autor || "", tom: s.tom || "C", bpm: extractNumericBpm(s.tempo) || 120, folderRef: fRef });
      });

      folderList.forEach(f => {
        if (q && !String(f.nome || "").toLowerCase().includes(q)) return;
        const norm = normalizeSongKey(f.nome);
        if (seenNorm.has(norm)) return;
        results.push({ musica: f.nome, autor: "Pasta VS", tom: "C", bpm: 120, folderRef: f.folderRef || f.nome });
      });

      drop.innerHTML = results.slice(0, 35).map(r => {
        const payload = encodeURIComponent(JSON.stringify(r));
        return `
          <button type="button" onclick="addSongBlockToMedley('${payload}')" class="w-full text-left px-3 py-2 text-xs text-white hover:bg-amber-500/20 flex items-center justify-between gap-2 border-b border-slate-800/60">
            <span class="truncate"><strong>${r.musica}</strong> <span class="text-slate-400">(${r.autor || "DOXA"})</span></span>
            <span class="text-[10px] font-bold ${r.folderRef ? 'text-amber-300' : 'text-slate-500'} shrink-0">${r.tom} • ${r.bpm} BPM ${r.folderRef ? '✓ VS' : ''}</span>
          </button>`;
      }).join("");
      drop.classList.remove("hidden");
    }

    async function addSongBlockToMedley(encodedPayload) {
      document.getElementById("medley-song-picker-drop")?.classList.add("hidden");
      const inp = document.getElementById("medley-add-song-search");
      if (inp) inp.value = "";
      if (!activeMedley) activeMedley = createEmptyMedleyDraft();

      const item = JSON.parse(decodeURIComponent(encodedPayload));
      const semi = activeMedley.targetKey ? computeShortestSemitoneShift(item.tom, activeMedley.targetKey) : 0;
      const block = {
        musica: item.musica,
        autor: item.autor || "",
        folderRef: item.folderRef || "",
        origKey: item.tom || "C",
        semitones: semi,
        origBpm: item.bpm || 120,
        startSec: 0,
        endSec: 0,
        transitionType: "PAD_4"
      };
      activeMedley.blocks.push(block);
      renderMedleyBlocksList();

      // Busca seções do doxa_automacao.json no Drive em background para facilitar o recorte
      const cacheKey = normalizeSongKey(block.musica);
      if (!medleySectionsCache[cacheKey] && navigator.onLine && scriptUrl) {
        try {
          const res = await fetch(`${scriptUrl}?action=obterAutomacaoMusica&folderRef=${encodeURIComponent(block.folderRef || "")}&musica=${encodeURIComponent(block.musica)}`);
          const data = await res.json();
          if (data && data.status === "ok" && data.found && data.automacao) {
            const cues = (data.automacao.cues && data.automacao.cues.length > 0)
              ? data.automacao.cues
              : (data.automacao.slides || []).filter(s => s.cueType && Number(s.timeSec) > 0);
            if (cues.length > 0) {
              medleySectionsCache[cacheKey] = cues;
              renderMedleyBlocksList();
            }
          }
        } catch (e) {}
      }
    }

    function moveMedleyBlock(idx, dir) {
      if (!activeMedley) return;
      const target = idx + dir;
      if (target < 0 || target >= activeMedley.blocks.length) return;
      const tmp = activeMedley.blocks[idx];
      activeMedley.blocks[idx] = activeMedley.blocks[target];
      activeMedley.blocks[target] = tmp;
      renderMedleyBlocksList();
    }

    function renderMedleyBlocksList() {
      const container = document.getElementById("medley-blocks-container");
      if (!container) return;
      if (!activeMedley || !activeMedley.blocks || activeMedley.blocks.length === 0) {
        container.innerHTML = `<div class="text-center py-8 bg-slate-950/60 border border-dashed border-slate-800 rounded-xl text-xs text-slate-400">Adicione 2 ou mais músicas acima para montar a sequência do medley.</div>`;
        return;
      }

      const folderList = getAvailableReaperFolderList();
      container.innerHTML = activeMedley.blocks.map((b, idx) => {
        const isLast = idx === activeMedley.blocks.length - 1;
        const folderOpts = `<option value="">-- Sem VS vinculado --</option>` + folderList.map(f => {
          const val = f.folderRef || f.nome;
          return `<option value="${String(val).replace(/"/g, '&quot;')}" ${val === b.folderRef ? 'selected' : ''}>${f.nome}</option>`;
        }).join("");

        const cachedCues = medleySectionsCache[normalizeSongKey(b.musica)] || [];
        const sectionStartOpts = cachedCues.length > 0
          ? `<select onchange="if(this.value!==''){activeMedley.blocks[${idx}].startSec=Number(this.value);renderMedleyBlocksList();}" class="px-2 py-1 bg-slate-950 border border-slate-700 rounded-lg text-[10px] text-amber-300"><option value="">Seção...</option><option value="0">Início (00:00)</option>${cachedCues.map(c => `<option value="${c.timeSec}">${c.cueType} (${formatSecToMmSs(c.timeSec)})</option>`).join("")}</select>`
          : "";
        const sectionEndOpts = cachedCues.length > 0
          ? `<select onchange="if(this.value!==''){activeMedley.blocks[${idx}].endSec=Number(this.value);renderMedleyBlocksList();}" class="px-2 py-1 bg-slate-950 border border-slate-700 rounded-lg text-[10px] text-amber-300"><option value="">Seção...</option><option value="0">Fim da música</option>${cachedCues.map(c => `<option value="${c.timeSec}">Até ${c.cueType} (${formatSecToMmSs(c.timeSec)})</option>`).join("")}</select>`
          : "";

        const resultingKey = transposeChordToken(b.origKey || "C", b.semitones || 0);

        return `
          <div class="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-2.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0">
                <span class="w-6 h-6 rounded-lg bg-amber-500 text-black font-black text-xs flex items-center justify-center shrink-0">${idx + 1}</span>
                <div class="min-w-0">
                  <span class="text-xs sm:text-sm font-extrabold text-white truncate block">${b.musica}</span>
                  <span class="text-[10px] text-slate-400">Orig: ${b.origKey} → <strong class="text-amber-300">${resultingKey}</strong> (${b.semitones > 0 ? '+' + b.semitones : b.semitones} st) • ${b.origBpm} BPM</span>
                  ${Math.abs(b.semitones || 0) > 3 ? `<div class="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-500/40 text-rose-300 text-[10px] font-bold"><i class="fa-solid fa-triangle-exclamation"></i><span>Acima de ±3 semitons (${b.semitones > 0 ? '+' + b.semitones : b.semitones} st): risco de distorção no áudio — prefira tom intermediário ou transição com Pad.</span></div>` : ""}
                </div>
              </div>
              <div class="flex items-center gap-1">
                <button type="button" onclick="activeMedley.blocks[${idx}].semitones=(activeMedley.blocks[${idx}].semitones||0)-1;renderMedleyBlocksList();" class="px-2 py-1 rounded bg-slate-800 text-xs font-bold text-white" title="Baixar meio tom">-1 st</button>
                <button type="button" onclick="activeMedley.blocks[${idx}].semitones=(activeMedley.blocks[${idx}].semitones||0)+1;renderMedleyBlocksList();" class="px-2 py-1 rounded bg-slate-800 text-xs font-bold text-white" title="Subir meio tom">+1 st</button>
                <button type="button" onclick="moveMedleyBlock(${idx},-1)" class="w-7 h-7 rounded bg-slate-800 text-slate-300 text-xs">↑</button>
                <button type="button" onclick="moveMedleyBlock(${idx},1)" class="w-7 h-7 rounded bg-slate-800 text-slate-300 text-xs">↓</button>
                <button type="button" onclick="activeMedley.blocks.splice(${idx},1);renderMedleyBlocksList();" class="w-7 h-7 rounded bg-rose-600/20 text-rose-400 text-xs">×</button>
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-12 gap-2 text-[11px] items-center">
              <div class="sm:col-span-5">
                <select onchange="activeMedley.blocks[${idx}].folderRef=this.value" class="w-full px-2 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-[11px] text-slate-200">${folderOpts}</select>
              </div>
              <div class="sm:col-span-3 flex items-center gap-1">
                <span class="text-slate-400 shrink-0">Início:</span>
                <input type="text" value="${formatSecToMmSs(b.startSec)}" placeholder="00:00" onchange="activeMedley.blocks[${idx}].startSec=parseMmSsToSec(this.value)" class="w-16 px-2 py-1 bg-slate-900 border border-slate-700 rounded-lg text-center font-mono text-white" />
                ${sectionStartOpts}
              </div>
              <div class="sm:col-span-4 flex items-center gap-1">
                <span class="text-slate-400 shrink-0">Fim:</span>
                <input type="text" value="${formatSecToMmSs(b.endSec)}" placeholder="Final" onchange="activeMedley.blocks[${idx}].endSec=parseMmSsToSec(this.value)" class="w-16 px-2 py-1 bg-slate-900 border border-slate-700 rounded-lg text-center font-mono text-white" />
                ${sectionEndOpts}
              </div>
            </div>
          </div>
          ${!isLast ? `
            <div class="flex items-center justify-center gap-2 py-0.5">
              <span class="text-[10px] font-extrabold uppercase text-amber-400">↓ Transição p/ Música ${idx + 2}:</span>
              <select onchange="activeMedley.blocks[${idx}].transitionType=this.value" class="px-2.5 py-1 bg-slate-900 border border-amber-500/40 rounded-lg text-[11px] text-amber-200 font-bold">
                <option value="DRY_CUT" ${b.transitionType === 'DRY_CUT' ? 'selected' : ''}>⚡ Corte Seco no Tempo 1</option>
                <option value="PAD_4" ${b.transitionType === 'PAD_4' ? 'selected' : ''}>🎹 Ponte Continuous Pad (4 compassos)</option>
                <option value="PAD_8" ${b.transitionType === 'PAD_8' ? 'selected' : ''}>🎹 Ponte Continuous Pad (8 compassos)</option>
                <option value="CROSSFADE_4" ${b.transitionType === 'CROSSFADE_4' ? 'selected' : ''}>🌊 Crossfade Direto (4s)</option>
              </select>
            </div>
          ` : ""}`;
      }).join("");
    }

    async function saveActiveMedleyToDrive() {
      if (!activeMedley || !activeMedley.blocks || activeMedley.blocks.length < 2) {
        alert("Adicione pelo menos 2 músicas para salvar um medley na subpasta _Medleys.");
        return;
      }
      if (!activeMedley.nome || !activeMedley.nome.trim()) {
        activeMedley.nome = activeMedley.blocks.map(b => b.musica).slice(0, 2).join(" + ");
      }

      const btn = document.getElementById("btn-save-medley-drive");
      const orig = btn ? btn.innerHTML : "";
      if (btn) { btn.disabled = true; btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i><span>Salvando em VS/_Medleys...</span>`; }

      try {
        activeMedley.updatedAt = new Date().toISOString();
        const existingIdx = medleysLibrary.findIndex(m => m.id === activeMedley.id);
        if (existingIdx > -1) medleysLibrary[existingIdx] = JSON.parse(JSON.stringify(activeMedley));
        else medleysLibrary.unshift(JSON.parse(JSON.stringify(activeMedley)));
        await dbPut("catalog", "medleysLibrary_v1", medleysLibrary);
        renderMedleysLibraryList();

        if (navigator.onLine && scriptUrl) {
          await fetch(scriptUrl, {
            method: "POST", mode: "no-cors",
            headers: { "Content-Type": "text/plain;charset=utf-8" },
            body: JSON.stringify({ action: "salvarMedleyDrive", medley: activeMedley })
          });
          setTimeout(() => loadMedleysFromDrive(true), 1500);
        }
        alert(`✅ Medley "${activeMedley.nome}" salvo na subpasta VS/_Medleys do Google Drive!`);
      } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = orig; }
      }
    }

    // ============================================================================
    // MOTOR .RPP DE MEDLEY (SOFFS + LENGTH + PLAYRATE ELASTIQUE PRO + PAD BRIDGE)
    // ============================================================================
    async function openActiveMedleyInVsSetlist() {
      if (!activeMedley || !Array.isArray(activeMedley.blocks) || activeMedley.blocks.length === 0) {
        alert("Adicione pelo menos 1 música ao Medley primeiro.");
        return;
      }
      if (vsFolders.length === 0) await loadVsFolders(false);
      const setItems = activeMedley.blocks.map((b, idx) => {
        const effTom = transposeChordToken(b.origKey || "C", b.semitones || 0);
        const ref = b.folderRef && !String(b.folderRef).startsWith("LOCAL::")
          ? b.folderRef
          : findBestFolderMatch(b.musica, b.autor || "", vsFolders);
        const fObj = vsFolders.find(f => f.folderRef === ref);
        return {
          ordem: idx + 1,
          musica: b.musica,
          autor: b.autor || "",
          tom: effTom,
          tempo: String(b.origBpm || 120),
          momento: "Medley",
          folderRef: fObj ? fObj.folderRef : "",
          folderName: fObj ? fObj.nome : b.musica
        };
      });
      const firstValid = setItems.find(x => x.folderRef);
      if (!firstValid) {
        alert("Nenhuma música deste medley possui pasta VS vinculada no Google Drive.");
        return;
      }
      switchTab("vs");
      if (typeof window.doxaVsLoadCustomSetlist === "function") {
        window.doxaVsLoadCustomSetlist(setItems, activeMedley.nome || "Medley");
      } else {
        window.selectVsSongFolder(firstValid.folderRef, firstValid.folderName);
      }
    }

    async function exportActiveMedleyToReaper(downloadOffline = false) {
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
          if (!localVsRootHandle) localVsRootHandle = await window.showDirectoryPicker({ mode: "readwrite" });
        } catch (e) { return; }
      }

      const statusBox = document.getElementById("medley-export-status");
      statusBox.classList.remove("hidden");
      statusBox.innerHTML = `<p class="font-bold text-amber-300"><i class="fa-solid fa-spinner fa-spin mr-1.5"></i>Montando projeto REAPER do Medley "${activeMedley.nome}"...</p>`;

      try {
        if (vsFolders.length === 0 && localVsSubfolders.length === 0) await loadVsFolders(false);
        const routing = document.getElementById("reaper-routing-mode")?.value || "STEREO_CENTER";
        const muteFlags = getReaperLiveMuteFlags();
        const basePath = (localStorage.getItem("doxa_reaper_base_path") || "").trim().replace(/[\\/]+$/, "");
        const sep = basePath.includes("/") ? "/" : "\\";
        const padPack = getAllPadPacks().find(p => p.id === padActivePackId) || PAD_BUILTIN_PACKS[0];

        const slotsList = REAPER_FIXED_SLOTS.map(s => Object.assign({}, s, { itemsRpp: [] }));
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

        let cursorSec = 0, markersRpp = "", tempoPoints = "", firstBpm = 120, logHtml = "";
        const blocks = activeMedley.blocks;

        for (let i = 0; i < blocks.length; i++) {
          const b = blocks[i];
          const origBpm = Math.max(40, Math.min(240, Number(b.origBpm) || 120));
          const targetBpm = activeMedley.bpmMode === "LOCK_BPM"
            ? Math.max(40, Math.min(240, Number(activeMedley.targetBpm) || origBpm))
            : origBpm;
          const playRate = targetBpm / origBpm;
          const semitones = Number(b.semitones) || 0;
          const effectiveTom = transposeChordToken(b.origKey || "C", semitones);

          if (i === 0) firstBpm = targetBpm;
          tempoPoints += `    PT ${cursorSec.toFixed(6)} ${targetBpm} 1\n`;

          let songFiles = [], fullDurSec = 240;
          let folderTitle = sanitizeFileSystemName(b.musica, `Medley_${i + 1}`, "");
          let songDirHandle = null;

          if (b.folderRef && String(b.folderRef).startsWith("LOCAL::")) {
            const lf = localVsSubfolders.find(f => f.folderRef === b.folderRef);
            if (lf) {
              folderTitle = lf.nome; songDirHandle = lf.handle;
              const d = await getMaxDurationFromLocalFiles(lf.files);
              if (d > 15) fullDurSec = d;
              lf.files.forEach(entry => {
                if (!/\.(mid|midi)$/i.test(entry.name)) {
                  songFiles.push({ displayName: entry.name, filePath: `${lf.nome}\\${entry.relPath}`, srcTag: getReaperSourceTagByFilename(entry.name), slotId: classifyTrackSlotForReaper(entry.name, lf.nome) });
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
                  if (d && d.status === "ok") { faixasData = d; await dbPut("catalog", "vsFolder_" + df.folderRef, d); }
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
                    try { const ef = await (await songDirHandle.getFileHandle(realName)).getFile(); if (ef && ef.size > 0) { wrote = true; blob = ef; } } catch (eN) {}
                  }
                  if (!wrote) {
                    const raw = await fetchTrackCachedOrNetwork(fx.audioRef, false);
                    blob = new Blob([base64ToUint8Array(raw.base64)], { type: raw.mimeType || "audio/mp4" });
                    if (songDirHandle) {
                      try { const fh = await songDirHandle.getFileHandle(realName, { create: true }); const w = await fh.createWritable(); await w.write(blob); await w.close(); wrote = true; } catch (eW) {}
                    }
                  }
                  if (blob) { const d = await measureBlobAudioDuration(blob); if (d > measured) measured = d; }
                  arr[fIdx] = { displayName: realName, filePath: wrote ? `${safeFolder}\\${realName}` : (basePath ? `${basePath}${sep}${df.nome}${sep}${realName}` : `${df.nome}${sep}${realName}`), srcTag: getReaperSourceTagByFilename(realName), slotId: classifyTrackSlotForReaper(realName, df.nome) };
                });
                if (measured > 15) fullDurSec = measured;
                arr.filter(Boolean).forEach(sf => songFiles.push(sf));
              } else {
                faixas.forEach((fx, fIdx) => {
                  const realName = fx.nomeArquivo || `Faixa_${fIdx + 1}.m4a`;
                  songFiles.push({ displayName: realName, filePath: basePath ? `${basePath}${sep}${df.nome}${sep}${realName}` : `${df.nome}${sep}${realName}`, srcTag: getReaperSourceTagByFilename(realName), slotId: classifyTrackSlotForReaper(realName, df.nome) });
                });
              }
            }
          }

          const startSoffs = Math.max(0, Number(b.startSec) || 0);
          const rawEndSec = (Number(b.endSec) && Number(b.endSec) > startSoffs) ? Number(b.endSec) : fullDurSec;
          const clipOrigLen = Math.max(4, rawEndSec - startSoffs);
          const clipTimelineLen = clipOrigLen / playRate;

          const transType = b.transitionType || "PAD_4";
          const isLast = i === blocks.length - 1;
          const prevTrans = i > 0 ? (blocks[i - 1].transitionType || "PAD_4") : "DRY_CUT";

          const fadeInSec = (prevTrans === "CROSSFADE_4") ? "4.00" : (prevTrans.startsWith("PAD_") ? "1.50" : "0.02");
          const fadeOutSec = (!isLast && transType === "CROSSFADE_4") ? "4.00" : ((!isLast && transType.startsWith("PAD_")) ? "2.50" : "0.05");

          // Região colorida para esta parte do medley
          const rgnCol = rgbToReaperNative(201, 164, 73);
          markersRpp += `  MARKER ${i + 1} ${cursorSec.toFixed(6)} "${i + 1}. ${b.musica.replace(/"/g, "'")} (${effectiveTom})" 1 ${rgnCol} 1 R\n`;
          markersRpp += `  MARKER ${i + 1} ${(cursorSec + clipTimelineLen).toFixed(6)} "" 1\n`;

          // Continuous Pad durante a música + ponte (se PAD_4 ou PAD_8)
          const padNote = resolvePadRootKeyFromSongTom(effectiveTom);
          const bridgeBars = (!isLast && transType === "PAD_8") ? 8 : ((!isLast && transType === "PAD_4") ? 4 : 0);
          const bridgeSec = bridgeBars > 0 ? (bridgeBars * 4 * (60 / targetBpm)) : 0;

          if (!songFiles.some(sf => sf.slotId === "CONTINUOUS_PAD")) {
            let padExt = "wav", padBlob = null;
            let targetPadDir = songDirHandle;
            if (!targetPadDir && localVsRootHandle) {
              try { targetPadDir = await localVsRootHandle.getDirectoryHandle(folderTitle, { create: true }); } catch (ePD) { targetPadDir = localVsRootHandle; }
            }
            if (!padPack.isBuiltin && padPack.tons && padPack.tons[padNote]) {
              try {
                const rp = await fetchTrackCachedOrNetwork(padPack.tons[padNote].audioRef, true);
                if (rp && rp.base64) {
                  padExt = padPack.tons[padNote].extensao || "mp3";
                  padBlob = new Blob([base64ToUint8Array(rp.base64)], { type: rp.mimeType || "audio/mpeg" });
                }
              } catch (eP) {}
            }
            // Fallback garantido: sintetiza Continuous Pad WAV quente se Drive falhar ou for pack nativo
            if (!padBlob) {
              padExt = "wav";
              padBlob = buildSynthesizedPadLoopWavBytes(padNote, padPack);
            }
            const padFileName = `Continuous_Pad_${padNote.replace("#", "s")}.${padExt}`;
            let padFilePath = basePath ? `${basePath}${sep}${folderTitle}${sep}${padFileName}` : `${folderTitle}${sep}${padFileName}`;
            if (targetPadDir && padBlob) {
              try {
                const ph = await targetPadDir.getFileHandle(padFileName, { create: true });
                const w = await ph.createWritable(); await w.write(padBlob); await w.close();
                padFilePath = (targetPadDir === localVsRootHandle) ? padFileName : `${folderTitle}\\${padFileName}`;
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
            songFiles.push({
              displayName: `Pad (${padNote}) - ${b.musica}`,
              filePath: padFilePath,
              srcTag: getReaperSourceTagByFilename(padFileName),
              slotId: "CONTINUOUS_PAD",
              isContinuousPadLoop: true,
              extraBridgeSec: bridgeSec
            });
          }

          const usedMap = {};
          songFiles.forEach(sf => {
            const lane = makeLane(sf.slotId, usedMap);
            const isMelodic = MEDLEY_MELODIC_SLOTS.has(sf.slotId) && !sf.isContinuousPadLoop;
            const pitchSt = isMelodic ? semitones : 0;
            const itemLen = sf.isContinuousPadLoop ? (clipTimelineLen + (sf.extraBridgeSec || 0)) : clipTimelineLen;
            const itemSoffs = sf.isContinuousPadLoop ? 0 : startSoffs;
            const playRateLine = (!sf.isContinuousPadLoop && (Math.abs(playRate - 1) > 0.001 || pitchSt !== 0))
              ? `      PLAYRATE ${playRate.toFixed(6)} 1 ${pitchSt.toFixed(6)} 589824 0 0.0025\n`
              : "";

            lane.itemsRpp.push(
              `    <ITEM\n` +
              `      POSITION ${cursorSec.toFixed(6)}\n` +
              `      LENGTH ${itemLen.toFixed(6)}\n` +
              `      LOOP ${sf.isContinuousPadLoop ? 1 : 0}\n` +
              `      SOFFS ${itemSoffs.toFixed(6)}\n` +
              playRateLine +
              `      FADEIN 1 ${sf.isContinuousPadLoop ? "3.00" : fadeInSec} 0 1 0 0 0\n` +
              `      FADEOUT 1 ${sf.isContinuousPadLoop ? "4.00" : fadeOutSec} 0 1 0 0 0\n` +
              `      NAME "${sf.displayName.replace(/"/g, "'")}"\n` +
              `      <SOURCE ${sf.srcTag}\n` +
              `        FILE "${sf.filePath}"\n` +
              `      >\n` +
              `    >\n`
            );
          });

          logHtml += `<div class="text-amber-300">✓ <strong>${i + 1}. ${b.musica}</strong> (${effectiveTom}, ${semitones >= 0 ? '+' + semitones : semitones} st, ${targetBpm} BPM) • Corte: ${formatSecToMmSs(startSoffs) || '00:00'} → ${formatSecToMmSs(rawEndSec)}</div>`;

          // Avança cursor conforme transição escolhida
          if (!isLast) {
            if (transType === "CROSSFADE_4") cursorSec += Math.max(2, clipTimelineLen - 4.0);
            else if (transType === "PAD_4" || transType === "PAD_8") cursorSec += clipTimelineLen + bridgeSec;
            else cursorSec += clipTimelineLen; // DRY_CUT
          }
        }

        const tracksXml = buildReaperTracksXmlFromSlots(slotsList, routing, muteFlags);
        const tempoEnv = tempoPoints ? `  <TEMPOENVEX\n${tempoPoints}  >\n` : "";
        const rppContent = `<REAPER_PROJECT 0.1 "7.0" 1730000000\n  TEMPO ${firstBpm} 4 4\n${tempoEnv}${markersRpp}${tracksXml}>\n`;
        const safeRppName = sanitizeFileSystemName(`Medley_DOXA_${activeMedley.nome}.rpp`, "Medley_DOXA.rpp", "rpp");

        let savedDirectly = false;
        if (localVsRootHandle) {
          try {
            const fh = await localVsRootHandle.getFileHandle(safeRppName, { create: true });
            const w = await fh.createWritable(); await w.write(rppContent); await w.close();
            savedDirectly = true;
            statusBox.innerHTML = `<p class="font-bold text-white mb-1">✅ Medley salvo em "${localVsRootHandle.name}\\${safeRppName}"!</p>${logHtml}`;
          } catch (eS) {}
        }
        if (!savedDirectly) {
          const a = document.createElement("a");
          a.href = URL.createObjectURL(new Blob([rppContent], { type: "application/octet-stream" }));
          a.download = safeRppName; a.click();
          statusBox.innerHTML = `<p class="font-bold text-white mb-1">✅ Arquivo "${safeRppName}" gerado com sucesso!</p>${logHtml}`;
        }
      } catch (err) {
        statusBox.innerHTML = `<div class="text-rose-400">Erro ao exportar medley: ${err.message || err}</div>`;
      }
    }

    // ============================================================================
    // EMENDA RÁPIDA ("🔗 UNIR C/ PRÓXIMA") DIRETO NO MODAL EXPORTAR REAPER (.RPP)
    // ============================================================================
    const _prevRenderReaperSongMappingListV57 = renderReaperSongMappingList;
    renderReaperSongMappingList = function() {
      _prevRenderReaperSongMappingListV57();
      const listEl = document.getElementById("reaper-song-mapping-list");
      if (!listEl || !reaperTargetPayload || reaperTargetPayload.items.length < 2) return;

      const rows = Array.from(listEl.children);
      rows.forEach((row, idx) => {
        if (idx >= reaperTargetPayload.items.length - 1) return;
        const it = reaperTargetPayload.items[idx];
        const linked = !!it.medleyLinkNext;

        const btn = document.createElement("button");
        btn.type = "button";
        btn.onclick = () => {
          it.medleyLinkNext = !it.medleyLinkNext;
          if (!it.medleyTransition) it.medleyTransition = "PAD_4";
          renderReaperSongMappingList();
        };
        btn.className = linked
          ? "px-2 py-1 rounded bg-amber-500 text-black text-[10px] font-black shrink-0"
          : "px-2 py-1 rounded bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-bold shrink-0";
        btn.textContent = linked ? "🔗 Emendada" : "🔗 Unir próx.";
        row.appendChild(btn);

        if (linked) {
          const bar = document.createElement("div");
          bar.className = "bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[10px]";
          bar.innerHTML = `
            <span class="font-extrabold text-amber-300">↓ Transição p/ Música ${idx + 2}:</span>
            <select onchange="reaperTargetPayload.items[${idx}].medleyTransition=this.value" class="px-2 py-0.5 bg-slate-900 border border-slate-700 rounded text-amber-200 font-bold">
              <option value="DRY_CUT" ${it.medleyTransition === 'DRY_CUT' ? 'selected' : ''}>Corte Seco</option>
              <option value="PAD_4" ${it.medleyTransition === 'PAD_4' ? 'selected' : ''}>Pad 4 comp.</option>
              <option value="PAD_8" ${it.medleyTransition === 'PAD_8' ? 'selected' : ''}>Pad 8 comp.</option>
              <option value="CROSSFADE_4" ${it.medleyTransition === 'CROSSFADE_4' ? 'selected' : ''}>Crossfade 4s</option>
            </select>
            <button type="button" onclick="openLinkedReaperItemsInMedleyBuilder()" class="px-2 py-0.5 rounded bg-amber-500 text-black font-extrabold">Abrir no Construtor / Salvar em _Medleys</button>`;
          row.insertAdjacentElement("afterend", bar);
        }
      });
    };

    function openLinkedReaperItemsInMedleyBuilder() {
      if (!reaperTargetPayload || !reaperTargetPayload.items.length) return;
      const items = reaperTargetPayload.items;
      const folderList = getAvailableReaperFolderList();
      const blocks = [];

      items.forEach((it, idx) => {
        const prevLinked = idx > 0 && !!items[idx - 1].medleyLinkNext;
        const currLinked = !!it.medleyLinkNext;
        if (prevLinked || currLinked) {
          const info = getResolvedSongDetails(it);
          const fRef = it.selectedFolderRef || findBestFolderMatch(info.musica, info.autor, folderList);
          blocks.push({
            musica: info.musica,
            autor: info.autor || "",
            folderRef: fRef || "",
            origKey: info.tom || "C",
            semitones: 0,
            origBpm: extractNumericBpm(info.tempo) || 120,
            startSec: 0,
            endSec: 0,
            transitionType: it.medleyTransition || "PAD_4"
          });
        }
      });

      if (blocks.length < 2) return;
      activeMedley = createEmptyMedleyDraft();
      activeMedley.nome = `Medley — ${blocks.map(b => b.musica).slice(0, 2).join(" + ")}`;
      activeMedley.blocks = blocks;
      closeReaperModal();
      switchTab("medleys");
      syncMedleyEditorUi();
    }

    // Estende switchTab para abrir a aba 'medleys'
    const _prevSwitchTabBeforeMedleys = switchTab;
    switchTab = function(tab) {
      ensureMedleysDomAndNav();
      if (tab === "medleys") {
        ["musicas", "repertorios", "midi", "vs", "pedidos", "relatorios", "gdrum", "pads", "partituras", "medleys"].forEach(t => {
          document.getElementById(`view-${t}`)?.classList.toggle("hidden", t !== "medleys");
        });
        const pill = document.getElementById("active-tab-pill");
        if (pill) pill.textContent = "Construtor de Medley";
        document.getElementById("stage-pro-toolbar")?.classList.add("hidden");
        if (!activeMedley) activeMedley = createEmptyMedleyDraft();
        syncMedleyEditorUi();
        loadMedleysFromDrive(false);
        if (vsFolders.length === 0) loadVsFolders(false);
        window.scrollTo({ top: 0 });
        return;
      }
      document.getElementById("view-medleys")?.classList.add("hidden");
      _prevSwitchTabBeforeMedleys(tab);
    };

    document.addEventListener("click", (e) => {
      const inp = document.getElementById("medley-add-song-search");
      const drop = document.getElementById("medley-song-picker-drop");
      if (inp && drop && !inp.contains(e.target) && !drop.contains(e.target)) drop.classList.add("hidden");
    });

    ensureMedleysDomAndNav();


// ============================================================================


// ============================================================================
// DOXA v7.0.0 — CORTE NÃO-DESTRUTIVO (JSON -> DOXA VS + REAPER .RPP)
//               + EXPORTAÇÃO DO MEDLEY (LETRA HOLYRICS .TXT, CIFRA E PDF)
// ============================================================================
function snapSecToBar(sec, bpm) {
  const b = Math.max(40, Math.min(240, Number(bpm) || 120));
  const beatSec = 60 / b;
  return Math.max(0, Math.round(sec / beatSec) * beatSec);
}

function computeNonDestructiveCutsFromSlides(slidesArr, bpm, totalDurSec = 0) {
  if (!Array.isArray(slidesArr) || slidesArr.length === 0) return [];
  const sorted = slidesArr
    .map((sl, i) => ({ idx: i, timeSec: Number(sl.timeSec) || 0, cueType: sl.cueType || "", skipped: !!sl.skipped, text: sl.text || "" }))
    .sort((a, b) => a.timeSec - b.timeSec);

  const cuts = [];
  for (let i = 0; i < sorted.length; i++) {
    const sl = sorted[i];
    if (!sl.skipped) continue;
    const startSec = sl.timeSec;
    let endSec = 0;
    for (let j = i + 1; j < sorted.length; j++) {
      if (sorted[j].timeSec > startSec + 0.2) {
        endSec = sorted[j].timeSec;
        break;
      }
    }
    if (endSec <= startSec) endSec = totalDurSec > startSec ? totalDurSec : (startSec + 8);
    if (cuts.length > 0 && Math.abs(cuts[cuts.length - 1].endSec - startSec) < 0.35) {
      cuts[cuts.length - 1].endSec = endSec;
    } else {
      cuts.push({
        startSec: Number(snapSecToBar(startSec, bpm).toFixed(3)),
        endSec: Number(snapSecToBar(endSec, bpm).toFixed(3)),
        label: sl.cueType || ("Slide " + (sl.idx + 1))
      });
    }
  }
  return cuts.filter(c => c.endSec > c.startSec + 0.25);
}

function buildKeptSegmentsFromCuts(totalLenSec, cutsArr) {
  const total = Math.max(1, Number(totalLenSec) || 0);
  if (!Array.isArray(cutsArr) || cutsArr.length === 0) {
    return [{ srcStart: 0, len: total, outOffset: 0 }];
  }
  const sortedCuts = cutsArr
    .map(c => ({ startSec: Math.max(0, Number(c.startSec) || 0), endSec: Math.min(total, Number(c.endSec) || 0) }))
    .filter(c => c.endSec > c.startSec + 0.2)
    .sort((a, b) => a.startSec - b.startSec);

  const segs = [];
  let cursor = 0;
  let outOffset = 0;
  sortedCuts.forEach(c => {
    if (c.startSec > cursor + 0.15) {
      const len = c.startSec - cursor;
      segs.push({ srcStart: cursor, len, outOffset });
      outOffset += len;
    }
    cursor = Math.max(cursor, c.endSec);
  });
  if (total > cursor + 0.15) {
    segs.push({ srcStart: cursor, len: total - cursor, outOffset });
  }
  return segs.length > 0 ? segs : [{ srcStart: 0, len: total, outOffset: 0 }];
}

function toggleMidiSlideSkip(idx) {
  if (!Array.isArray(midiSlides) || !midiSlides[idx]) return;
  const newState = !midiSlides[idx].skipped;
  midiSlides[idx].skipped = newState;
  // Se este slide inicia uma seção (cueType), aplica o mesmo estado aos slides seguintes até a próxima seção!
  if (midiSlides[idx].cueType) {
    for (let j = idx + 1; j < midiSlides.length; j++) {
      if (midiSlides[j].cueType) break;
      midiSlides[j].skipped = newState;
    }
  }
  renderMidiSlidesList();
}

// Injeta o botão "✓ Manter / ✕ Cortar" em cada slide da aba Construtor de VS & Mapa
const _prevRenderMidiSlidesV700 = renderMidiSlidesList;
renderMidiSlidesList = function () {
  _prevRenderMidiSlidesV700();
  if (!Array.isArray(midiSlides) || midiSlides.length === 0) return;

  midiSlides.forEach((sl, idx) => {
    const row = document.getElementById(`midi-slide-row-${idx}`);
    if (!row) return;
    row.classList.toggle("opacity-45", !!sl.skipped);
    const txtDiv = row.querySelector("div.text-xs.text-white");
    if (txtDiv) txtDiv.classList.toggle("line-through", !!sl.skipped);

    const rightBox = row.querySelector("div.flex.items-center.gap-1\\.5.shrink-0");
    if (rightBox && !rightBox.querySelector(".btn-cut-slide")) {
      const btnCut = document.createElement("button");
      btnCut.type = "button";
      btnCut.onclick = (ev) => { ev.stopPropagation(); toggleMidiSlideSkip(idx); };
      btnCut.className = sl.skipped
        ? "btn-cut-slide px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-black shadow"
        : "btn-cut-slide px-2 py-1 rounded-lg bg-slate-900 hover:bg-rose-600/30 border border-slate-700 text-emerald-300 text-[10px] font-bold";
      btnCut.title = "Corte Não-Destrutivo: salva no JSON para pular este trecho no DOXA VS e fatiar no REAPER sem alterar o áudio original";
      btnCut.textContent = sl.skipped ? "✂️ Cortado" : "✓ Manter";
      rightBox.prepend(btnCut);
    }
  });
};

// Ignora slides cortados no .TXT do Holyrics
const _prevBuildHolyricsTxtV700 = buildHolyricsSlidesTxtContent;
buildHolyricsSlidesTxtContent = function () {
  if (Array.isArray(midiSlides) && midiSlides.length > 0 && midiSlides.some(s => s.skipped)) {
    const mode = document.getElementById("midi-trigger-mode")?.value || "HOLYRICS_C2_D2_36";
    const isC2D2Mode = mode.startsWith("HOLYRICS_C2_D2");
    const blocks = [];
    midiSlides.forEach(sl => {
      if (sl.skipped) return;
      const raw = String(sl.text || "").trim();
      if (!raw) return;
      if (isInstrumentalOrBlackoutSlide(sl) && isC2D2Mode) return;
      blocks.push(raw);
    });
    return blocks.join("\r\n\r\n");
  }
  return _prevBuildHolyricsTxtV700();
};

// ============================================================================
// EXPORTAÇÃO DO CONSTRUTOR DE MEDLEY: HOLYRICS .TXT + CIFRA UNIFICADA + PDF
// ============================================================================
function getMedleyTransitionLabel(transType) {
  if (transType === "PAD_8") return "Transição: Ponte Continuous Pad (8 compassos)";
  if (transType === "PAD_4") return "Transição: Ponte Continuous Pad (4 compassos)";
  if (transType === "CROSSFADE_4") return "Transição: Crossfade suave (4 segundos)";
  return "Transição: Corte seco / Emenda direta";
}

function stripChordsToCleanLyricBlocks(rawTxt) {
  const decoded = (typeof decodeHtmlEntitiesClean === "function") ? decodeHtmlEntitiesClean(rawTxt) : String(rawTxt || "");
  const lines = decoded.replace(/\r\n/g, "\n").replace(/\{\{C:|\}\}/g, "").split("\n");
  const blocks = [];
  let cur = [];
  lines.forEach(ln => {
    const tr = ln.trim();
    if (!tr) {
      if (cur.length) { blocks.push(cur.join("\n")); cur = []; }
      return;
    }
    if (/^\[.*\]$/.test(tr)) {
      if (cur.length) { blocks.push(cur.join("\n")); cur = []; }
      return;
    }
    if (typeof isChordLine === "function" && isChordLine(ln)) return;
    cur.push(tr);
    if (cur.length >= 2) { blocks.push(cur.join("\n")); cur = []; }
  });
  if (cur.length) blocks.push(cur.join("\n"));
  return blocks;
}

function transposeRawChordTextLines(rawTxt, semitones) {
  const decoded = (typeof decodeHtmlEntitiesClean === "function") ? decodeHtmlEntitiesClean(rawTxt) : String(rawTxt || "");
  const clean = decoded.replace(/\r\n/g, "\n").replace(/\{\{C:|\}\}/g, "");
  if (!semitones) return clean;
  return clean.split("\n").map(line => {
    if (typeof isChordLine === "function" && isChordLine(line)) {
      return line.replace(/([A-G][#b]?(?:m|maj|min|dim|aug|sus|add|M|\+|°|º)?(?:2|4|5|6|7|9|11|13|M|\+|-)*?(?:\([#b+-]?\d+(?:\/[#b+-]?\d+)*\))?(?:\/[A-G][#b]?)?)(?=\s|$|[)\],/|-])/g, m => {
        if (typeof isMusicalChordToken === "function" && !isMusicalChordToken(m)) return m;
        return transposeChordToken(m, semitones);
      });
    }
    return line;
  }).join("\n");
}

function findCueLabelAtSec(songName, secVal) {
  if (!secVal || secVal <= 0) return "";
  const cues = medleySectionsCache[normalizeSongKey(songName)] || [];
  const hit = cues.find(c => Math.abs((Number(c.timeSec) || 0) - Number(secVal)) < 0.8);
  return hit ? String(hit.cueType || "") : "";
}

function sliceChordTextByCueLabels(rawTxt, startCue, endCue) {
  if (!rawTxt || (!startCue && !endCue)) return rawTxt || "";
  const lines = String(rawTxt).replace(/\r\n/g, "\n").split("\n");
  const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
  const secRe = /^\s*(\[.*?\]|(?:intro|introducao|verso|primeira\s+parte|segunda\s+parte|terceira\s+parte|pre[\s-]*refrao|refrao|coro|ponte|bridge|instrumental|solo|final|fim).*?):?\s*$/i;

  const sNorm = norm(startCue);
  const eNorm = norm(endCue);
  let startLine = 0;
  let endLine = lines.length;

  if (sNorm) {
    const idx = lines.findIndex(ln => {
      const m = ln.trim().match(secRe);
      if (!m) return false;
      const n = norm(m[1]);
      return n === sNorm || n.includes(sNorm) || sNorm.includes(n);
    });
    if (idx >= 0) startLine = idx;
  }
  if (eNorm) {
    for (let i = startLine + 1; i < lines.length; i++) {
      const m = lines[i].trim().match(secRe);
      if (!m) continue;
      const n = norm(m[1]);
      if (n === eNorm || n.includes(eNorm) || eNorm.includes(n)) {
        endLine = i;
        break;
      }
    }
  }
  return lines.slice(startLine, endLine).join("\n").trim() || rawTxt;
}

async function buildActiveMedleyUnifiedArtifacts() {
  if (!activeMedley || !Array.isArray(activeMedley.blocks) || activeMedley.blocks.length === 0) {
    alert("Adicione pelo menos 1 música no Construtor de Medley primeiro.");
    return null;
  }
  const savedMidis = (await dbGet("catalog", "midiAutomations")) || {};
  const holyricsSections = [];
  const chordSections = [];
  const routeSummary = [];

  for (let i = 0; i < activeMedley.blocks.length; i++) {
    const b = activeMedley.blocks[i];
    const isLast = i === activeMedley.blocks.length - 1;
    const effKey = transposeChordToken(b.origKey || "C", b.semitones || 0);
    const startSec = Math.max(0, Number(b.startSec) || 0);
    const endSec = Math.max(0, Number(b.endSec) || 0);
    const startCue = findCueLabelAtSec(b.musica, startSec);
    const endCue = findCueLabelAtSec(b.musica, endSec);
    const catSong = findFullSongByName(b.musica);
    const info = getResolvedSongDetails(catSong || { musica: b.musica, autor: b.autor || "", tom: b.origKey || "-" });

    routeSummary.push({
      ordem: i + 1,
      musica: b.musica,
      autor: info.autor || b.autor || "",
      origKey: b.origKey || "-",
      effKey,
      semitones: b.semitones || 0,
      bpm: b.origBpm || 120,
      corte: (startSec > 0 || endSec > 0) ? `${startCue || formatSecToMmSs(startSec)} -> ${endCue || (endSec > 0 ? formatSecToMmSs(endSec) : "Fim")}` : "Completa",
      transicao: isLast ? "Final do Medley" : getMedleyTransitionLabel(b.transitionType || "PAD_4")
    });

    // 1. Cifra recortada e transposta para o Tom Final
    let rawChord = "";
    if (typeof extractAndCacheSongChordText === "function") {
      try { rawChord = await extractAndCacheSongChordText(info); } catch (e) {}
    }
    const slicedChord = sliceChordTextByCueLabels(rawChord, startCue, endCue);
    const transposedChord = slicedChord
      ? transposeRawChordTextLines(slicedChord, b.semitones || 0)
      : "(Cifra .TXT não encontrada no banco para esta música)";

    let chordHeader = `============================================================\n` +
      `${i + 1}. ${b.musica.toUpperCase()}  |  Tom: ${effKey} (${b.semitones >= 0 ? "+" + b.semitones : b.semitones} st)  |  ${b.origBpm || 120} BPM\n` +
      `============================================================\n`;
    let chordFooter = !isLast ? `\n\n>>> [${getMedleyTransitionLabel(b.transitionType || "PAD_4")}] <<<\n` : "";
    chordSections.push(chordHeader + transposedChord + chordFooter);

    // 2. Slides da Letra para o Holyrics (.TXT)
    let autoData = null;
    if (b.folderRef && !String(b.folderRef).startsWith("LOCAL::")) {
      autoData = await dbGet("catalog", "vsAuto_" + b.folderRef);
      if (!autoData && navigator.onLine && scriptUrl) {
        try {
          const r = await fetch(`${scriptUrl}?action=obterAutomacaoMusica&folderRef=${encodeURIComponent(b.folderRef)}&musica=${encodeURIComponent(b.musica)}`);
          const d = await r.json();
          if (d && d.status === "ok" && d.found && d.automacao) {
            autoData = d.automacao;
            await dbPut("catalog", "vsAuto_" + b.folderRef, autoData);
          }
        } catch (e) {}
      }
    }
    if (!autoData) autoData = savedMidis[normalizeSongKey(b.musica)] || null;

    let lyricBlocks = [];
    if (autoData && Array.isArray(autoData.slides) && autoData.slides.length > 0) {
      lyricBlocks = autoData.slides
        .filter(sl => {
          if (sl.skipped) return false;
          const t = Number(sl.timeSec) || 0;
          if (startSec > 0 && t < startSec - 0.5) return false;
          if (endSec > startSec && t >= endSec - 0.2) return false;
          const txt = String(sl.text || "").trim();
          if (!txt || /^\[\s*(instrumental|solo|interl[uú]dio|tela\s*preta)\s*\]$/i.test(txt)) return false;
          return true;
        })
        .map(sl => String(sl.text || "").trim());
    }
    if (lyricBlocks.length === 0 && slicedChord) {
      lyricBlocks = stripChordsToCleanLyricBlocks(slicedChord);
    }
    if (lyricBlocks.length > 0) {
      holyricsSections.push(lyricBlocks.join("\r\n\r\n"));
    }
  }

  return {
    nome: activeMedley.nome || "Medley_DOXA",
    holyricsTxt: holyricsSections.join("\r\n\r\n"),
    unifiedChordTxt: chordSections.join("\n\n"),
    routeSummary
  };
}

async function exportActiveMedleyHolyricsTxt() {
  const art = await buildActiveMedleyUnifiedArtifacts();
  if (!art) return;
  if (!art.holyricsTxt.trim()) {
    alert("Nenhuma letra encontrada nas músicas deste medley (salve a letra no Construtor de VS & Mapa ou a cifra .TXT no Banco).");
    return;
  }
  const safeName = sanitizeFileSystemName(`Medley_${art.nome}_Holyrics.txt`, "Medley_Holyrics.txt", "txt");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([art.holyricsTxt], { type: "text/plain;charset=utf-8" }));
  a.download = safeName;
  a.click();
}

async function downloadActiveMedleyChordTxt() {
  const art = await buildActiveMedleyUnifiedArtifacts();
  if (!art) return;
  const safeName = sanitizeFileSystemName(`Medley_${art.nome}_Cifra.txt`, "Medley_Cifra.txt", "txt");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([art.unifiedChordTxt], { type: "text/plain;charset=utf-8" }));
  a.download = safeName;
  a.click();
}

async function openActiveMedleyChordInStage() {
  const art = await buildActiveMedleyUnifiedArtifacts();
  if (!art) return;
  ensureBankStageModalExists();
  const firstTom = art.routeSummary[0] ? art.routeSummary[0].effKey : "C";
  bankStageActiveSong = {
    musica: `Medley: ${art.nome}`,
    autor: art.routeSummary.map(r => r.musica).join(" + "),
    tom: activeMedley.targetKey || firstTom,
    tempo: String(activeMedley.targetBpm || (art.routeSummary[0] ? art.routeSummary[0].bpm : 120))
  };
  bankStageToneOffset = 0;
  bankStageRawText = art.unifiedChordTxt;

  document.getElementById("bank-stage-title").textContent = bankStageActiveSong.musica;
  document.getElementById("bank-stage-subtitle").textContent = bankStageActiveSong.autor;
  document.getElementById("bank-stage-tom-badge").textContent = `Tom: ${bankStageActiveSong.tom}`;

  const modal = document.getElementById("bank-stage-modal");
  modal.classList.remove("hidden");
  modal.classList.add("flex");
  renderBankStageChordContent();
}

async function exportActiveMedleyPdf() {
  const art = await buildActiveMedleyUnifiedArtifacts();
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

    const W = 595.28, H = 841.89;
    let page = pdfDoc.addPage([W, H]);

    // Cabeçalho Preto & Dourado DOXA
    page.drawRectangle({ x: 0, y: H - 92, width: W, height: 92, color: PDFLib.rgb(0.05, 0.05, 0.07) });
    page.drawRectangle({ x: 0, y: H - 96, width: W, height: 4, color: PDFLib.rgb(0.83, 0.68, 0.22) });
    page.drawText("DOXA - MEDLEY OFICIAL (ROTEIRO & CIFRA)", { x: 36, y: H - 36, size: 15, font: fontBold, color: PDFLib.rgb(0.91, 0.78, 0.45) });
    page.drawText(sanitizePdfWinAnsi(art.nome), { x: 36, y: H - 58, size: 13, font: fontBold, color: PDFLib.rgb(1, 1, 1) });
    page.drawText(sanitizePdfWinAnsi(`Tom Alvo: ${activeMedley.targetKey || "Original/Modulado"}  |  ${art.routeSummary.length} musicas`), { x: 36, y: H - 78, size: 10, font: fontReg, color: PDFLib.rgb(0.82, 0.82, 0.85) });

    // Mapa / Roteiro do Medley
    let y = H - 122;
    art.routeSummary.forEach(item => {
      if (y < 90) { page = pdfDoc.addPage([W, H]); y = H - 48; }
      page.drawRectangle({ x: 36, y: y - 28, width: W - 72, height: 40, color: PDFLib.rgb(0.97, 0.96, 0.93), borderColor: PDFLib.rgb(0.83, 0.68, 0.22), borderWidth: 0.7 });
      const l1 = sanitizePdfWinAnsi(`${item.ordem}. ${item.musica}   |   Tom: ${item.origKey} -> ${item.effKey} (${item.semitones >= 0 ? "+" + item.semitones : item.semitones} st)   |   ${item.bpm} BPM`);
      const l2 = sanitizePdfWinAnsi(`Corte: ${item.corte}   |   ${item.transicao}`);
      page.drawText(l1.slice(0, 92), { x: 44, y: y - 4, size: 10, font: fontBold, color: PDFLib.rgb(0.08, 0.08, 0.1) });
      page.drawText(l2.slice(0, 100), { x: 44, y: y - 19, size: 8.5, font: fontReg, color: PDFLib.rgb(0.4, 0.3, 0.08) });
      y -= 48;
    });

    // Cifra Unificada Cortada e Transposta
    page = pdfDoc.addPage([W, H]);
    y = H - 42;
    const lines = art.unifiedChordTxt.replace(/\r\n/g, "\n").split("\n");
    lines.forEach(rawLn => {
      if (y < 44) {
        page = pdfDoc.addPage([W, H]);
        y = H - 42;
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

      page.drawText(cleanLn.slice(0, 90), { x: 36, y, size: isHeader ? 9.5 : 9, font: fnt, color: col });
      y -= isHeader ? 14 : 12;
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
}
