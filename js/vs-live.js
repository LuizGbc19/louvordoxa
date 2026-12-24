// ============================================================================
// DOXA VS LIVE (MOISES EDITION) — v6.7.0
// Motor Multitrack Web Audio API (0ms drift) + Fila de 3 Downloads + Cache Offline
// Faders Verticais Agrupados + Waveform com Marcadores (doxa_automacao.json)
// + Sub-abas integradas: Mixer | Cifra (.TXT) | Letra Sincronizada
// + Loop A-B / por Seção + Setlist + Fade 5s + Só Voz + Pad + MIDI Pedal
// ============================================================================
(function () {
  const VS_GROUP_DEFS = [
    { id: "CLICK",     nome: "Click",     icon: "fa-stopwatch",       color: "#a855f7", defPan: "R" },
    { id: "GUIA",      nome: "Guia",      icon: "fa-bullhorn",        color: "#ec4899", defPan: "R" },
    { id: "VOZES",     nome: "Vozes",     icon: "fa-microphone-lines",color: "#f59e0b", defPan: "R" },
    { id: "BATERIA",   nome: "Bateria",   icon: "fa-drum",            color: "#eab308", defPan: "L" },
    { id: "BAIXO",     nome: "Baixo",     icon: "fa-wave-square",     color: "#f97316", defPan: "L" },
    { id: "GUITARRAS", nome: "Guitarras", icon: "fa-guitar",          color: "#06b6d4", defPan: "L" },
    { id: "TECLADOS",  nome: "Teclados",  icon: "fa-keyboard",        color: "#8b5cf6", defPan: "L" },
    { id: "OUTROS",    nome: "Outros",    icon: "fa-music",           color: "#10b981", defPan: "L" }
  ];

  const CUE_LABELS = {
    INTRO: "Intro", VERSO_1: "Verso 1", VERSO_2: "Verso 2", VERSO_3: "Verso 3",
    VERSO: "Verso", PRE_REFRAO: "Pré-Refrão", REFRAO: "Refrão", REFRAO_FINAL: "Refrão Final",
    INSTRUMENTAL: "Instrumental", PONTE: "Ponte", SUBIR: "Subir", DESCE: "Desce", FINAL: "Final"
  };

  let liveBuffers = {};
  let liveTrackMeta = {};
  let liveGroups = {};
  let liveSources = {};
  let liveMasterGain = null;
  let liveMerger = null;
  let liveDuration = 0;
  let liveOffsetSec = 0;
  let liveStartedAtCtx = 0;
  let liveRafId = null;
  let liveWaveformPeaks = [];
  let liveExpandedGroupId = null;

  // Automação JSON + Cifra + Letra
  let liveActiveSubTab = "mixer"; // "mixer" | "cifra" | "letra"
  let liveAutoData = null;        // doxa_automacao.json
  let liveSections = [];          // [{ label, startSec, endSec, cueType }]
  let liveLyricSlides = [];       // [{ text, timeSec, cueType }]
  let liveLastSlideIdx = -1;
  let liveLastSectionIdx = -1;
  let liveChordRawTxt = "";
  let liveChordShift = 0;
  let liveChordFontPx = 14;
  let liveChordTwoCols = false;
  let liveMatchedSongObj = null;

  // Recursos de Palco
  let liveLoopOn = false;
  let liveLoopA = null;
  let liveLoopB = null;
  let liveVoiceOnly = false;
  let liveSavedGroupMutes = null;
  let liveFadeActive = false;
  let liveScreenLocked = false;
  let livePanPreset = "PALCO_DOXA";
  let liveBounceUrl = null;
  let liveMidiConnected = false;
  let liveLoadGeneration = 0;

  let liveSetlistItems = [];
  let liveSetlistIdx = -1;
  let liveCustomSetlistName = "";

  // Recursos estilo MultiTracks Playback (v6.9.0)
  let liveQuantizeJump = true;
  let liveDynamicGuide = true;
  let liveTelaoSync = false;
  let liveTransitionMode = "STOP"; // "STOP" | "CUE_PAD" | "STAY_PAD" | "AUTOLINK" | "CROSSFADE"
  let livePendingJump = null;      // { targetSec, jumpAtSec, label, cueType }
  let liveArmedLoopSecIdx = null;  // Infinite Loop Preset por seção
  let liveBandFaded = false;
  let liveCrossfadeTriggered = false;
  let liveSkippedSections = new Set(); // índices de seções ocultadas no Editor de Arranjo
  let _vsTelaoChannel = null;

  function classifyTrackToVsGroup(track) {
    const slot = (typeof classifyTrackSlotForReaper === "function")
      ? classifyTrackSlotForReaper(track.nomeArquivo || track.nomeFaixa || "", selectedVsFolderName || "")
      : "";
    if (slot === "METRONOME") return "CLICK";
    if (slot === "GUIA") return "GUIA";
    if (slot === "VOCALS" || slot === "BGV") return "VOZES";
    if (["KICK", "SNARE", "TOMS", "HIHAT", "CYMBALS", "OTHER_KIT"].includes(slot)) return "BATERIA";
    if (slot === "BASS") return "BAIXO";
    if (slot === "ACOUSTIC_GUITAR" || slot === "ELECTRIC_GUITAR") return "GUITARRAS";
    if (["PIANO", "KEYS", "CONTINUOUS_PAD", "STRINGS", "WINDS"].includes(slot)) return "TECLADOS";

    const cat = String(track.categoria || "").toLowerCase();
    if (cat.includes("click")) return "CLICK";
    if (cat.includes("guia")) return "GUIA";
    if (cat.includes("voz") || cat.includes("vocal")) return "VOZES";
    if (cat.includes("bater") || cat.includes("drum")) return "BATERIA";
    if (cat.includes("baix") || cat.includes("bass")) return "BAIXO";
    if (cat.includes("guit") || cat.includes("viol")) return "GUITARRAS";
    if (cat.includes("tecl") || cat.includes("pian") || cat.includes("key") || cat.includes("pad")) return "TECLADOS";
    return "OUTROS";
  }

  let _iosAudioUnlocked = false;
  function unlockIosAudioSync(ctx) {
    if (!ctx) return;
    try {
      if (navigator.audioSession && navigator.audioSession.type !== "playback") {
        navigator.audioSession.type = "playback";
      }
    } catch (e) {}
    try {
      if (ctx.state === "suspended" || ctx.state === "interrupted") {
        ctx.resume().catch(() => {});
      }
    } catch (e) {}
    if (!_iosAudioUnlocked) {
      try {
        const silentBuf = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = silentBuf;
        src.connect(ctx.destination);
        src.start(0);
        _iosAudioUnlocked = true;
      } catch (e) {}
    }
  }

  function ensureLiveAudioGraph() {
    const ctx = ensureAudioContext();
    if (!ctx) return null;
    unlockIosAudioSync(ctx);
    if (!liveMasterGain || liveMasterGain.context !== ctx) {
      liveMasterGain = ctx.createGain();
      liveMasterGain.gain.value = 1.0;
      liveMerger = ctx.createChannelMerger(2);
      liveMerger.connect(liveMasterGain);
      liveMasterGain.connect(ctx.destination);
    }
    return ctx;
  }

  function getCurrentLiveTime() {
    if (!vsIsPlaying || !vsAudioCtx) return liveOffsetSec;
    const elapsed = (vsAudioCtx.currentTime - liveStartedAtCtx) * vsPlaybackRate;
    return Math.max(0, Math.min(liveDuration || 9999, liveOffsetSec + elapsed));
  }

  async function fetchTrackResilientOffline(audioRef, retries = 2) {
    let cached = await dbGet("vsTracks", audioRef);
    if (cached && cached.base64) {
      offlineSavedVsRefs.add(audioRef);
      return cached;
    }
    let lastErr = null;
    for (let attempt = 0; attempt <= retries; attempt++) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 30000);
      try {
        const res = await fetch(
          `${scriptUrl}?action=obterAudioVsBase64&audioRef=${encodeURIComponent(audioRef)}`,
          { signal: ctrl.signal }
        );
        clearTimeout(timer);
        if (!res.ok) throw new Error("HTTP " + res.status);
        const data = await res.json();
        if (!data || data.status !== "ok" || !data.base64) {
          throw new Error((data && data.message) || "Sem áudio");
        }
        const entry = { base64: data.base64, mimeType: data.mimeType || "audio/mpeg" };
        await dbPut("vsTracks", audioRef, entry);
        offlineSavedVsRefs.add(audioRef);
        return entry;
      } catch (e) {
        clearTimeout(timer);
        lastErr = e;
        if (attempt < retries) await new Promise(r => setTimeout(r, 700 * (attempt + 1)));
      }
    }
    throw lastErr || new Error("Falha no download");
  }

  function getEffectiveTrackGains(audioRef) {
    const tm = liveTrackMeta[audioRef];
    if (!tm) return { gL: 0, gR: 0, audible: false };
    const grp = liveGroups[tm.groupId];
    if (!grp) return { gL: 0, gR: 0, audible: false };

    const anyGroupSolo = Object.values(liveGroups).some(g => g.solo);
    const anyTrackSolo = Object.values(liveTrackMeta).some(t => t.solo);

    let audible = true;
    if (grp.muted || tm.muted) audible = false;
    if (anyTrackSolo) audible = tm.solo && !tm.muted && !grp.muted;
    else if (anyGroupSolo) audible = grp.solo && !grp.muted && !tm.muted;
    if (!audible) return { gL: 0, gR: 0, audible: false };

    const vol = Math.max(0, Math.min(1.5, grp.volume * tm.volume));
    const pan = tm.panOverride || grp.pan || "C";
    return { gL: (pan === "L" || pan === "C") ? vol : 0, gR: (pan === "R" || pan === "C") ? vol : 0, audible: true };
  }

  function applyLiveMixerGains() {
    const ctx = vsAudioCtx;
    if (!ctx) return;
    const now = ctx.currentTime;
    Object.keys(liveSources).forEach(ref => {
      const node = liveSources[ref];
      if (!node) return;
      const { gL, gR } = getEffectiveTrackGains(ref);
      try {
        node.gainL.gain.setTargetAtTime(gL, now, 0.015);
        node.gainR.gain.setTargetAtTime(gR, now, 0.015);
      } catch (e) {}
    });
  }

  function stopLiveNodesOnly() {
    Object.values(liveSources).forEach(n => {
      try { n.src.stop(); n.src.disconnect(); } catch (e) {}
      try { n.gainL.disconnect(); n.gainR.disconnect(); } catch (e) {}
    });
    liveSources = {};
    if (liveRafId) { cancelAnimationFrame(liveRafId); liveRafId = null; }
  }

  function startLivePlaybackAt(offsetSec) {
    const ctx = ensureLiveAudioGraph();
    if (!ctx) return;
    stopLiveNodesOnly();

    const loadedRefs = Object.keys(liveBuffers);
    if (!loadedRefs.length) return;

    if (ctx.state === "suspended" || ctx.state === "interrupted") {
      ctx.resume().catch(() => {});
    }
    const safeOffset = Math.max(0, Math.min(Math.max(0, liveDuration - 0.05), Number(offsetSec) || 0));
    const startAt = ctx.currentTime + 0.08;

    if (liveMasterGain) {
      liveMasterGain.gain.cancelScheduledValues(ctx.currentTime);
      liveMasterGain.gain.setValueAtTime(1.0, ctx.currentTime);
    }
    liveFadeActive = false;

    loadedRefs.forEach(ref => {
      const buf = liveBuffers[ref];
      if (!buf || safeOffset >= buf.duration) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = vsPlaybackRate;

      const gainL = ctx.createGain();
      const gainR = ctx.createGain();
      try {
        gainL.channelCount = 1; gainL.channelCountMode = "explicit";
        gainR.channelCount = 1; gainR.channelCountMode = "explicit";
      } catch (e) {}

      const { gL, gR } = getEffectiveTrackGains(ref);
      gainL.gain.setValueAtTime(gL, ctx.currentTime);
      gainR.gain.setValueAtTime(gR, ctx.currentTime);

      src.connect(gainL); src.connect(gainR);
      gainL.connect(liveMerger, 0, 0);
      gainR.connect(liveMerger, 0, 1);

      src.start(startAt, safeOffset);
      liveSources[ref] = { src, gainL, gainR };
    });

    liveOffsetSec = safeOffset;
    liveStartedAtCtx = startAt;
    vsIsPlaying = true;
    updateTransportButtonsUi();
    startLiveUiLoop();
  }

  function getActiveSongBpm() {
    const autoBpm = liveAutoData && Number(liveAutoData.bpm);
    if (autoBpm >= 40 && autoBpm <= 240) return autoBpm;
    const catBpm = liveMatchedSongObj ? extractNumericBpm(liveMatchedSongObj.tempo) : 0;
    if (catBpm >= 40 && catBpm <= 240) return catBpm;
    return 120;
  }

  function getActiveSongEffectiveKey() {
    const curSetItem = liveSetlistIdx >= 0 ? liveSetlistItems[liveSetlistIdx] : null;
    if (curSetItem && curSetItem.tom && curSetItem.tom !== "-") return curSetItem.tom;
    if (liveMatchedSongObj && liveMatchedSongObj.tom && liveMatchedSongObj.tom !== "-") return liveMatchedSongObj.tom;
    const tomMatch = (selectedVsFolderName || "").match(/\(([A-G][#b]?m?)\)/i);
    return tomMatch ? tomMatch[1] : "C";
  }

  async function playDynamicGuideInEarR(cueType, fallbackText) {
    if (!liveDynamicGuide) return;
    const ctx = ensureLiveAudioGraph();
    if (ctx && liveMerger && typeof getOrFetchSpokenCueBuffer === "function" && cueType) {
      try {
        const buf = await getOrFetchSpokenCueBuffer(cueType);
        if (buf) {
          const src = ctx.createBufferSource();
          src.buffer = buf;
          const gR = ctx.createGain();
          gR.gain.value = 1.25;
          src.connect(gR);
          gR.connect(liveMerger, 0, 1); // Canal R (fone da banda!)
          src.start(0);
          return;
        }
      } catch (e) {}
    }
    if (typeof speakPortugueseCue === "function" && fallbackText) {
      speakPortugueseCue(fallbackText);
    }
  }

  function sendSlideToTelaoFromVs(slideText) {
    if (!liveTelaoSync) return;
    const cleanTxt = String(slideText || "").trim();
    const isInstr = !cleanTxt || /^\[\s*(instrumental|solo|interl[uú]dio|tela\s*preta)\s*\]$/i.test(cleanTxt);
    const payload = {
      mode: isInstr ? "black" : "lyric",
      themeId: (typeof androidCastState !== "undefined" && androidCastState.themeId) ? androidCastState.themeId : "ouro_liquido",
      textStyle: "conferencia",
      textAnim: "blur",
      fontScale: 1.0,
      textColor: "#ffffff",
      songTitle: selectedVsFolderName || "",
      text: isInstr ? "" : cleanTxt,
      ref: ""
    };
    try { localStorage.setItem("doxa_proj_state_v1", JSON.stringify(payload)); } catch (e) {}
    try {
      if (!_vsTelaoChannel && "BroadcastChannel" in window) _vsTelaoChannel = new BroadcastChannel("doxa_projecao_v1");
      if (_vsTelaoChannel) _vsTelaoChannel.postMessage({ type: "STATE", payload });
    } catch (e) {}
    // Se houver sala de Projeção Célula/TV Samsung ativa, sincroniza na nuvem também
    try {
      const room = (typeof androidCastRoom !== "undefined" && androidCastRoom) ? androidCastRoom : localStorage.getItem("doxa_android_cast_room");
      if (room) {
        const cleanRoom = String(room).replace(/[^A-Z0-9]/gi, "").replace(/^DOXA/i, "").toLowerCase();
        const packet = JSON.stringify({ type: "STATE", ts: Date.now(), payload });
        if (typeof scriptUrl !== "undefined" && scriptUrl && packet.length < 3500) {
          fetch(`${scriptUrl}?action=castSet&sala=${encodeURIComponent(cleanRoom.toUpperCase())}&data=${encodeURIComponent(packet)}`, { mode: "no-cors" }).catch(() => {});
        }
        fetch("https://ntfy.sh/doxa_celula_cast_v2_" + cleanRoom, { method: "POST", mode: "no-cors", body: packet }).catch(() => {});
      }
    } catch (e) {}
  }

  function handleEndOfSongTransition() {
    const mode = liveTransitionMode || "STOP";
    const nextIdx = liveSetlistItems.findIndex((x, idx) => idx > liveSetlistIdx && x.folderRef);
    const nextItem = nextIdx >= 0 ? liveSetlistItems[nextIdx] : null;
    const curTom = getActiveSongEffectiveKey();

    window.stopMasterVs();

    if (mode === "STAY_PAD") {
      if (typeof triggerPadKey === "function" && (!padIsPlaying || padActiveKey !== resolvePadRootKeyFromSongTom(curTom))) {
        triggerPadKey(curTom);
      }
      return;
    }

    if (mode === "CUE_PAD" && nextItem) {
      const nxtTom = (nextItem.tom && nextItem.tom !== "-") ? nextItem.tom : curTom;
      if (typeof triggerPadKey === "function") triggerPadKey(nxtTom);
      liveSetlistIdx = nextIdx;
      window.selectVsSongFolder(nextItem.folderRef, nextItem.folderName);
      return;
    }

    if ((mode === "AUTOLINK" || mode === "CROSSFADE") && nextItem) {
      const nxtTom = (nextItem.tom && nextItem.tom !== "-") ? nextItem.tom : curTom;
      if (mode === "CROSSFADE" && typeof triggerPadKey === "function") triggerPadKey(nxtTom);
      liveSetlistIdx = nextIdx;
      window.selectVsSongFolder(nextItem.folderRef, nextItem.folderName).then(() => {
        setTimeout(() => loadAllLiveStemsQueued(true), 350);
      });
    }
  }

  function startLiveUiLoop() {
    if (liveRafId) cancelAnimationFrame(liveRafId);
    const tick = () => {
      if (!vsIsPlaying) return;
      const cur = getCurrentLiveTime();

      // 1. Live ReOrder: executa pulo agendado na virada do compasso
      if (livePendingJump && cur >= livePendingJump.jumpAtSec - 0.04) {
        const target = livePendingJump.targetSec;
        livePendingJump = null;
        document.getElementById("vs-pending-jump-bar")?.classList.add("hidden");
        startLivePlaybackAt(target);
        return;
      }

      // 2. Editor de Arranjo: pula automaticamente seções marcadas como ocultas/puladas
      if (liveSkippedSections.size > 0 && liveSections.length) {
        for (let sIdx = 0; sIdx < liveSections.length; sIdx++) {
          const sec = liveSections[sIdx];
          if (liveSkippedSections.has(sIdx) && cur >= sec.startSec && cur < sec.endSec - 0.15) {
            const nextActive = liveSections.find((ns, ni) => ni > sIdx && !liveSkippedSections.has(ni));
            if (nextActive) { startLivePlaybackAt(nextActive.startSec); return; }
            else { handleEndOfSongTransition(); return; }
          }
        }
      }

      // 3. Infinite Loop Preset: arma loop automaticamente ao entrar na seção pré-marcada
      if (liveArmedLoopSecIdx !== null && liveSections[liveArmedLoopSecIdx]) {
        const aSec = liveSections[liveArmedLoopSecIdx];
        if (!liveLoopOn && cur >= aSec.startSec && cur < aSec.endSec - 0.25) {
          liveLoopA = aSec.startSec;
          liveLoopB = Math.max(aSec.startSec + 2, aSec.endSec);
          liveLoopOn = true;
          liveArmedLoopSecIdx = null;
          updateLoopUi();
          renderSectionPills();
        }
      }

      // 4. Loop A-B ativo
      if (liveLoopOn && liveLoopA !== null && liveLoopB !== null && liveLoopB > liveLoopA + 0.3) {
        if (cur >= liveLoopB) { startLivePlaybackAt(liveLoopA); return; }
      }

      // 5. Crossfade automático nos últimos 5 segundos (se modo CROSSFADE)
      if (liveTransitionMode === "CROSSFADE" && !liveCrossfadeTriggered && liveDuration > 10 && cur >= liveDuration - 5.2) {
        liveCrossfadeTriggered = true;
        if (liveMasterGain && vsAudioCtx) {
          const now = vsAudioCtx.currentTime;
          liveMasterGain.gain.cancelScheduledValues(now);
          liveMasterGain.gain.setValueAtTime(liveMasterGain.gain.value, now);
          liveMasterGain.gain.linearRampToValueAtTime(0.0001, now + 5.0);
        }
      }

      // 6. Fim da música -> executa transição escolhida
      if (liveDuration > 0 && cur >= liveDuration - 0.08) {
        handleEndOfSongTransition();
        return;
      }

      const nowMs = performance.now();
      if (nowMs - _lastUiDrawMs >= 55) {
        _lastUiDrawMs = nowMs;
        updateTimelineDisplay(cur);
        syncLyricsAndSectionsUi(cur);
      }
      liveRafId = requestAnimationFrame(tick);
    };
    _lastUiDrawMs = 0;
    liveRafId = requestAnimationFrame(tick);
  }

  let _lastUiDrawMs = 0;
  let _lastRenderedSecInt = -1;
  let _lastRenderedDurInt = -1;

  function updateTimelineDisplay(curSec) {
    const curInt = Math.floor(curSec || 0);
    const durInt = Math.floor(liveDuration || 0);
    if (curInt !== _lastRenderedSecInt || durInt !== _lastRenderedDurInt) {
      _lastRenderedSecInt = curInt;
      _lastRenderedDurInt = durInt;
      const elCur = document.getElementById("vs-current-time");
      const elRem = document.getElementById("vs-remaining-time");
      const elTot = document.getElementById("vs-total-duration");
      if (elCur) elCur.textContent = formatSeconds(curSec);
      if (elTot) elTot.textContent = formatSeconds(liveDuration);
      if (elRem) elRem.textContent = "-" + formatSeconds(Math.max(0, liveDuration - curSec));
    }
    const seek = document.getElementById("vs-master-seek");
    if (seek && liveDuration > 0) seek.value = Math.min(100, (curSec / liveDuration) * 100);
    drawVsWaveform(curSec);
  }

  // ==========================================================================
  // AUTOMAÇÃO JSON (MARCADORES NA WAVEFORM) + CIFRA .TXT + LETRA SINCRONIZADA
  // ==========================================================================
  function parseAutomationToSectionsAndLyrics(autoObj) {
    liveSections = [];
    liveLyricSlides = [];
    if (!autoObj || !Array.isArray(autoObj.slides)) return;

    const slides = autoObj.slides
      .filter(s => s && (typeof s.timeSec === "number" || !isNaN(parseFloat(s.timeSec))))
      .map(s => ({
        text: String(s.text || "").trim(),
        timeSec: Math.max(0, Number(s.timeSec) || 0),
        cueType: String(s.cueType || "").trim(),
        skipped: !!s.skipped
      }))
      .sort((a, b) => a.timeSec - b.timeSec);

    liveLyricSlides = slides;

    const rawSecs = [];
    slides.forEach(sl => {
      if (sl.cueType) {
        rawSecs.push({
          label: CUE_LABELS[sl.cueType] || sl.cueType,
          startSec: sl.timeSec,
          endSec: 0,
          cueType: sl.cueType,
          jsonSkipped: !!sl.skipped
        });
      }
    });
    for (let i = 0; i < rawSecs.length; i++) {
      rawSecs[i].endSec = (i + 1 < rawSecs.length)
        ? rawSecs[i + 1].startSec
        : Math.max(liveDuration || 0, rawSecs[i].startSec + 16);
      if (rawSecs[i].jsonSkipped) {
        liveSkippedSections.add(i);
      } else if (Array.isArray(autoObj.cuts) && autoObj.cuts.some(c => rawSecs[i].startSec >= (Number(c.startSec) - 0.5) && rawSecs[i].startSec < (Number(c.endSec) - 0.2))) {
        liveSkippedSections.add(i);
      }
    }
    liveSections = rawSecs;
  }

  async function loadSongAutomationAndChordAsync(folderRef, folderName, myGen) {
    liveAutoData = null;
    liveSections = [];
    liveLyricSlides = [];
    liveChordRawTxt = "";
    liveChordShift = 0;
    liveLastSlideIdx = -1;
    liveLastSectionIdx = -1;

    // Identifica música correspondente no catálogo DOXA
    const cleanName = String(folderName || "")
      .replace(/\s*\([A-G][#b]?m?[^)]*\)/gi, "")
      .replace(/\s*\(\d+\s*bpm\)/gi, "")
      .trim();
    const parts = cleanName.split(/\s*-\s*/);
    liveMatchedSongObj = findFullSongByName(cleanName)
      || (parts[0] ? findFullSongByName(parts[0]) : null)
      || (parts[1] ? findFullSongByName(parts[1]) : null)
      || null;

    const autoBadge = document.getElementById("vs-auto-badge");
    if (autoBadge) autoBadge.textContent = "Buscando JSON/Cifra...";

    // 1. Carrega doxa_automacao.json (cache local -> Drive)
    try {
      let autoCached = await dbGet("catalog", "vsAuto_" + folderRef);
      if (navigator.onLine && scriptUrl) {
        const res = await fetch(`${scriptUrl}?action=obterAutomacaoMusica&folderRef=${encodeURIComponent(folderRef)}&musica=${encodeURIComponent(liveMatchedSongObj ? liveMatchedSongObj.musica : cleanName)}`);
        const d = await res.json();
        if (d && d.status === "ok" && d.found && d.automacao) {
          autoCached = d.automacao;
          await dbPut("catalog", "vsAuto_" + folderRef, autoCached);
        }
      }
      if (myGen !== liveLoadGeneration) return;
      if (autoCached) {
        liveAutoData = autoCached;
        parseAutomationToSectionsAndLyrics(autoCached);
      }
    } catch (e) {}

    // 2. Carrega Cifra .TXT do catálogo/Drive/IndexedDB
    try {
      if (liveMatchedSongObj && typeof extractAndCacheSongChordText === "function") {
        const info = getResolvedSongDetails(liveMatchedSongObj);
        const txt = await extractAndCacheSongChordText(info);
        if (myGen !== liveLoadGeneration) return;
        if (txt && txt.trim()) liveChordRawTxt = txt;
      }
    } catch (e) {}

    if (autoBadge) {
      const tags = [];
      if (liveSections.length) tags.push(`${liveSections.length} seções`);
      if (liveLyricSlides.length) tags.push(`${liveLyricSlides.length} slides`);
      if (liveChordRawTxt) tags.push("Cifra .TXT");
      autoBadge.textContent = tags.length ? ("✓ " + tags.join(" • ")) : "Sem JSON/Cifra";
    }

    renderSectionPills();
    renderVsChordTab();
    renderVsLyricsTab(getCurrentLiveTime());
    drawVsWaveform(getCurrentLiveTime());
  }

  function renderSectionPills() {
    const wrap = document.getElementById("vs-sections-bar");
    if (!wrap) return;
    if (!liveSections.length) {
      wrap.classList.add("hidden");
      return;
    }
    wrap.classList.remove("hidden");
    wrap.innerHTML = `<span class="text-[10px] font-black uppercase text-slate-400 mr-1 shrink-0">Seções:</span>` +
      liveSections.map((sec, idx) => {
        const isSkipped = liveSkippedSections.has(idx);
        const isArmed = liveArmedLoopSecIdx === idx;
        const isCur = idx === liveLastSectionIdx;
        return `
        <div class="inline-flex items-center rounded-lg overflow-hidden border ${isSkipped ? 'opacity-40 line-through border-slate-800 bg-black text-slate-500' : (isCur ? 'border-amber-400 bg-amber-500 text-black' : 'border-slate-700 bg-slate-900 text-slate-200')} shrink-0">
          <button type="button" onclick="window.doxaVsJumpSection(${idx})" class="px-2.5 py-1 text-[11px] font-black">${sec.label}</button>
          <button type="button" onclick="window.doxaVsLoopSection(${idx})" class="px-1.5 py-1 text-[10px] border-l ${isCur ? 'border-black/20' : 'border-slate-700 text-amber-300'}" title="Dar Loop imediato nesta seção">⟳</button>
          <button type="button" onclick="window.doxaVsArmLoopPreset(${idx})" class="px-1.5 py-1 text-[10px] border-l ${isArmed ? 'bg-cyan-500 text-black font-black' : (isCur ? 'border-black/20' : 'border-slate-700 text-cyan-300')}" title="Infinite Loop Preset: arma loop automático ao chegar nesta seção">∞</button>
        </div>`;
      }).join("");
  }

  window.doxaVsArmLoopPreset = function (idx) {
    liveArmedLoopSecIdx = (liveArmedLoopSecIdx === idx) ? null : idx;
    renderSectionPills();
  };

  window.doxaVsJumpSection = function (idx) {
    const sec = liveSections[idx];
    if (!sec) return;
    if (vsIsPlaying && liveQuantizeJump) {
      const cur = getCurrentLiveTime();
      const bpm = getActiveSongBpm();
      const barSec = (60 / bpm) * 4;
      const nextBar = Math.ceil((cur + 0.55) / barSec) * barSec;
      const jumpAtSec = Math.min(liveDuration - 0.15, Math.max(cur + 0.65, nextBar));
      livePendingJump = { targetSec: sec.startSec, jumpAtSec, label: sec.label, cueType: sec.cueType };
      const bar = document.getElementById("vs-pending-jump-bar");
      const txt = document.getElementById("vs-pending-jump-text");
      if (bar && txt) {
        txt.textContent = `⏭ Agendado (No Compasso): ${sec.label} em ${Math.max(0.5, jumpAtSec - cur).toFixed(1)}s`;
        bar.classList.remove("hidden");
      }
      playDynamicGuideInEarR(sec.cueType, sec.label);
      return;
    }
    if (vsIsPlaying) {
      playDynamicGuideInEarR(sec.cueType, sec.label);
      startLivePlaybackAt(sec.startSec);
    } else {
      liveOffsetSec = sec.startSec;
      updateTimelineDisplay(sec.startSec);
      syncLyricsAndSectionsUi(sec.startSec);
    }
  };

  window.doxaVsCancelPendingJump = function () {
    livePendingJump = null;
    document.getElementById("vs-pending-jump-bar")?.classList.add("hidden");
  };

  window.doxaVsToggleQuantizeJump = function () {
    liveQuantizeJump = !liveQuantizeJump;
    const b = document.getElementById("btn-vs-quantize-jump");
    if (b) {
      b.className = liveQuantizeJump ? "px-2.5 py-1 rounded-lg bg-amber-500 text-black font-black" : "px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 font-bold";
      b.textContent = liveQuantizeJump ? "🎯 No Compasso: ON" : "🎯 No Compasso: OFF";
    }
  };

  window.doxaVsToggleDynamicGuide = function () {
    liveDynamicGuide = !liveDynamicGuide;
    const b = document.getElementById("btn-vs-dyn-guide");
    if (b) {
      b.className = liveDynamicGuide ? "px-2.5 py-1 rounded-lg bg-emerald-600/25 border border-emerald-500/40 text-emerald-300 font-bold" : "px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-400 font-bold";
      b.textContent = liveDynamicGuide ? "🗣️ Guia Dinâmica: ON" : "🗣️ Guia Dinâmica: OFF";
    }
  };

  window.doxaVsToggleTelaoSync = function () {
    liveTelaoSync = !liveTelaoSync;
    const b = document.getElementById("btn-vs-telao-sync");
    if (b) {
      b.className = liveTelaoSync ? "px-3 py-2 rounded-xl bg-cyan-500 text-black text-xs font-black shadow" : "px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-cyan-300 text-xs font-bold";
      b.textContent = liveTelaoSync ? "📺 Telão: ON" : "📺 Telão: OFF";
    }
    if (liveTelaoSync && liveLastSlideIdx >= 0 && liveLyricSlides[liveLastSlideIdx]) {
      sendSlideToTelaoFromVs(liveLyricSlides[liveLastSlideIdx].text);
    }
  };

  window.doxaVsSetTransitionMode = function (mode) {
    liveTransitionMode = mode || "STOP";
  };

  // Auto Fade só na Banda (mantendo Click + Guia no fone e Continuous Pad no tom!)
  window.doxaVsTriggerBandFade5s = function () {
    const ctx = vsAudioCtx;
    const btn = document.getElementById("btn-vs-fade-band");
    if (!vsIsPlaying || !ctx) return;

    const now = ctx.currentTime;
    if (!liveBandFaded) {
      liveBandFaded = true;
      Object.keys(liveSources).forEach(ref => {
        const tm = liveTrackMeta[ref];
        const node = liveSources[ref];
        if (!tm || !node) return;
        if (tm.groupId === "CLICK" || tm.groupId === "GUIA") return;
        try {
          node.gainL.gain.cancelScheduledValues(now);
          node.gainR.gain.cancelScheduledValues(now);
          node.gainL.gain.setValueAtTime(node.gainL.gain.value, now);
          node.gainR.gain.setValueAtTime(node.gainR.gain.value, now);
          node.gainL.gain.linearRampToValueAtTime(0.0001, now + 5.0);
          node.gainR.gain.linearRampToValueAtTime(0.0001, now + 5.0);
        } catch (e) {}
      });
      // Ativa Continuous Pad automaticamente no tom da música para segurar a cama
      const curTom = getActiveSongEffectiveKey();
      if (typeof triggerPadKey === "function" && (typeof padIsPlaying === "undefined" || !padIsPlaying)) {
        triggerPadKey(curTom);
      }
      if (btn) {
        btn.className = "px-3 py-2 rounded-xl bg-emerald-500 text-black text-xs font-black animate-pulse";
        btn.textContent = "🔊 Voltar Banda";
      }
    } else {
      liveBandFaded = false;
      Object.keys(liveSources).forEach(ref => {
        const tm = liveTrackMeta[ref];
        const node = liveSources[ref];
        if (!tm || !node || tm.groupId === "CLICK" || tm.groupId === "GUIA") return;
        const { gL, gR } = getEffectiveTrackGains(ref);
        try {
          node.gainL.gain.cancelScheduledValues(now);
          node.gainR.gain.cancelScheduledValues(now);
          node.gainL.gain.linearRampToValueAtTime(gL, now + 1.5);
          node.gainR.gain.linearRampToValueAtTime(gR, now + 1.5);
        } catch (e) {}
      });
      if (btn) {
        btn.className = "px-3 py-2 rounded-xl bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 text-xs font-black";
        btn.textContent = "↘ Fade Banda";
      }
    }
  };

  // Editor de Arranjo (ocultar/pular seções sem duplicar áudio)
  window.doxaVsOpenArrangementModal = function () {
    if (!liveSections.length) {
      alert("Esta música ainda não tem seções salvas no arquivo doxa_automacao.json (crie na aba Construtor de VS & Mapa).");
      return;
    }
    let m = document.getElementById("vs-arrangement-modal");
    if (!m) {
      m = document.createElement("div");
      m.id = "vs-arrangement-modal";
      m.className = "fixed inset-0 bg-black/85 z-50 flex items-center justify-center p-4";
      m.onclick = (ev) => { if (ev.target === m) m.classList.add("hidden"); };
      document.body.appendChild(m);
    }
    const rows = liveSections.map((sec, idx) => {
      const skipped = liveSkippedSections.has(idx);
      return `
        <label class="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-800/80 border ${skipped ? 'border-rose-500/40 opacity-60' : 'border-slate-700'} cursor-pointer text-xs">
          <div class="flex items-center gap-2">
            <input type="checkbox" ${!skipped ? "checked" : ""} onchange="window.doxaVsToggleArrangementSection(${idx}, !this.checked)" class="w-4 h-4 accent-amber-500" />
            <strong class="text-white">${idx + 1}. ${sec.label}</strong>
          </div>
          <span class="font-mono text-[11px] text-amber-300">${formatSeconds(sec.startSec)} → ${formatSeconds(sec.endSec)}</span>
        </label>`;
    }).join("");

    m.innerHTML = `
      <div class="bg-slate-900 border border-amber-500/40 rounded-2xl max-w-md w-full p-5 space-y-3 max-h-[85vh] overflow-y-auto custom-scroll">
        <div class="flex items-center justify-between border-b border-slate-800 pb-2">
          <div>
            <h3 class="text-sm font-black text-white"><i class="fa-solid fa-puzzle-piece text-cyan-400 mr-1.5"></i>Editor de Arranjo (Song Map)</h3>
            <p class="text-[11px] text-slate-400">Desmarque seções para pular automaticamente ao vivo (sem alterar o áudio original)</p>
          </div>
          <button type="button" onclick="document.getElementById('vs-arrangement-modal').classList.add('hidden')" class="text-slate-400 hover:text-white"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <div class="space-y-1.5">${rows}</div>
        <div class="flex justify-between pt-2 border-t border-slate-800">
          <button type="button" onclick="window.doxaVsResetArrangement()" class="px-3 py-1.5 rounded-xl bg-slate-800 text-amber-300 text-xs font-bold">Restaurar Todas</button>
          <button type="button" onclick="document.getElementById('vs-arrangement-modal').classList.add('hidden')" class="px-4 py-1.5 rounded-xl bg-amber-500 text-black text-xs font-black">Concluir</button>
        </div>
      </div>`;
    m.classList.remove("hidden");
  };

  window.doxaVsToggleArrangementSection = function (idx, skip) {
    if (skip) liveSkippedSections.add(idx);
    else liveSkippedSections.delete(idx);
    try {
      const store = JSON.parse(localStorage.getItem("doxa_song_arrangements_v1") || "{}");
      store[selectedVsFolderRef] = Array.from(liveSkippedSections);
      localStorage.setItem("doxa_song_arrangements_v1", JSON.stringify(store));
    } catch (e) {}
    renderSectionPills();
  };

  window.doxaVsResetArrangement = function () {
    liveSkippedSections.clear();
    try {
      const store = JSON.parse(localStorage.getItem("doxa_song_arrangements_v1") || "{}");
      delete store[selectedVsFolderRef];
      localStorage.setItem("doxa_song_arrangements_v1", JSON.stringify(store));
    } catch (e) {}
    renderSectionPills();
    window.doxaVsOpenArrangementModal();
  };

  // Carrega um Setlist customizado (ex: vindo da aba Medleys!)
  window.doxaVsLoadCustomSetlist = function (items, name) {
    liveSetlistItems = Array.isArray(items) ? items : [];
    liveCustomSetlistName = name || "Medley";
    const firstIdx = liveSetlistItems.findIndex(x => x.folderRef);
    if (firstIdx >= 0) {
      liveSetlistIdx = firstIdx;
      window.selectVsSongFolder(liveSetlistItems[firstIdx].folderRef, liveSetlistItems[firstIdx].folderName);
      const stEl = document.getElementById("vs-loaded-status");
      if (stEl) stEl.textContent = `🎛️ Medley "${liveCustomSetlistName}" carregado (${liveSetlistItems.length} músicas)`;
    }
  };

  // API leve para o ChartBuilder / RehearsalMix ler estado do VS
  window.doxaVsGetExternalState = function () {
    return {
      isPlaying: vsIsPlaying,
      folderRef: selectedVsFolderRef,
      folderName: selectedVsFolderName,
      currentSec: getCurrentLiveTime(),
      duration: liveDuration,
      activeSectionLabel: (liveLastSectionIdx >= 0 && liveSections[liveLastSectionIdx]) ? liveSections[liveLastSectionIdx].label : "",
      groups: liveGroups,
      loadedCount: Object.keys(liveBuffers).length,
      totalTracks: activeVsTracks.length
    };
  };

  window.doxaVsLoopSection = function (idx) {
    const sec = liveSections[idx];
    if (!sec) return;
    liveLoopA = sec.startSec;
    liveLoopB = Math.max(sec.startSec + 2, sec.endSec || (liveDuration || sec.startSec + 16));
    liveLoopOn = true;
    updateLoopUi();
    if (vsIsPlaying) startLivePlaybackAt(sec.startSec);
    else { liveOffsetSec = sec.startSec; updateTimelineDisplay(sec.startSec); }
  };

  function syncLyricsAndSectionsUi(curSec) {
    // Atualiza seção ativa
    if (liveSections.length) {
      let sIdx = -1;
      for (let i = 0; i < liveSections.length; i++) {
        if (curSec >= liveSections[i].startSec - 0.15) sIdx = i;
      }
      if (sIdx !== liveLastSectionIdx) {
        liveLastSectionIdx = sIdx;
        renderSectionPills();
        if (typeof window.doxaChartHighlightSection === "function" && sIdx >= 0 && liveSections[sIdx]) {
          window.doxaChartHighlightSection(liveSections[sIdx].label);
        }
      }
    }

    // Atualiza slide de letra ativo
    if (liveLyricSlides.length) {
      let lIdx = -1;
      for (let i = 0; i < liveLyricSlides.length; i++) {
        if (curSec >= liveLyricSlides[i].timeSec - 0.12) lIdx = i;
      }
      if (lIdx !== liveLastSlideIdx) {
        liveLastSlideIdx = lIdx;
        updateLiveLyricsHighlight();
        if (liveTelaoSync && lIdx >= 0 && liveLyricSlides[lIdx]) {
          sendSlideToTelaoFromVs(liveLyricSlides[lIdx].text);
        }
      }
    }
  }

  function updateLiveLyricsHighlight() {
    const curBox = document.getElementById("vs-live-lyric-cur");
    const nxtBox = document.getElementById("vs-live-lyric-next");
    if (curBox) {
      curBox.textContent = (liveLastSlideIdx >= 0 && liveLyricSlides[liveLastSlideIdx])
        ? liveLyricSlides[liveLastSlideIdx].text
        : (liveLyricSlides.length ? "— Aguardando entrada da letra —" : "Sem letra sincronizada (salve o JSON na aba Construtor de VS & Mapa).");
    }
    if (nxtBox) {
      const nxt = liveLyricSlides[liveLastSlideIdx + 1];
      nxtBox.textContent = nxt ? ("Próxima: " + nxt.text.replace(/\n/g, " / ")) : "";
    }
    document.querySelectorAll("[data-vs-lidx]").forEach(el => {
      const active = Number(el.getAttribute("data-vs-lidx")) === liveLastSlideIdx;
      el.className = active
        ? "p-2.5 rounded-xl bg-amber-500/20 border border-amber-400 text-white text-xs font-black cursor-pointer transition"
        : "p-2.5 rounded-xl bg-black border border-slate-800 hover:border-slate-600 text-slate-300 text-xs cursor-pointer transition";
      if (active && liveActiveSubTab === "letra") {
        el.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    });
  }

  function renderVsLyricsTab(curSec = 0) {
    const listEl = document.getElementById("vs-lyrics-slides-list");
    if (!listEl) return;
    if (!liveLyricSlides.length) {
      listEl.innerHTML = `<div class="p-6 text-center text-xs text-slate-400 bg-black rounded-xl border border-slate-800">Nenhum arquivo <code>doxa_automacao.json</code> encontrado nesta pasta VS. Sincronize a letra na aba <strong>Construtor de VS & Mapa</strong> e salve no Drive para ver a letra acompanhando o áudio aqui.</div>`;
      updateLiveLyricsHighlight();
      return;
    }
    listEl.innerHTML = liveLyricSlides.map((sl, idx) => `
      <div data-vs-lidx="${idx}" onclick="window.doxaVsJumpToSec(${sl.timeSec})" class="p-2.5 rounded-xl bg-black border border-slate-800 hover:border-slate-600 text-slate-300 text-xs cursor-pointer transition">
        <div class="flex items-center justify-between gap-2 mb-1">
          <span class="font-mono text-[10px] font-black text-amber-300">${formatSeconds(sl.timeSec)}${sl.cueType ? " • " + (CUE_LABELS[sl.cueType] || sl.cueType) : ""}</span>
          <span class="text-[10px] text-slate-500">#${idx + 1}</span>
        </div>
        <div class="whitespace-pre-line leading-snug">${sl.text.replace(/</g, "&lt;")}</div>
      </div>`).join("");
    syncLyricsAndSectionsUi(curSec);
    updateLiveLyricsHighlight();
  }

  window.doxaVsJumpToSec = function (sec) {
    const t = Math.max(0, Number(sec) || 0);
    if (vsIsPlaying) startLivePlaybackAt(t);
    else { liveOffsetSec = t; updateTimelineDisplay(t); syncLyricsAndSectionsUi(t); }
  };

  function renderVsChordTab() {
    const pre = document.getElementById("vs-chord-tab-pre");
    const tomLbl = document.getElementById("vs-chord-tom-lbl");
    if (!pre) return;
    const baseTom = liveMatchedSongObj ? (liveMatchedSongObj.tom || "-") : "-";
    if (tomLbl) {
      tomLbl.textContent = (baseTom && baseTom !== "-" && typeof transposeChordToken === "function")
        ? transposeChordToken(baseTom, liveChordShift)
        : (liveChordShift === 0 ? "Orig." : ((liveChordShift > 0 ? "+" : "") + liveChordShift + "st"));
    }
    if (!liveChordRawTxt) {
      pre.innerHTML = `<div class="text-center py-6 text-xs text-slate-400">Nenhuma cifra <code>.txt</code> vinculada a esta música no catálogo DOXA.</div>`;
      return;
    }
    pre.style.fontSize = liveChordFontPx + "px";
    pre.style.columnCount = liveChordTwoCols ? "2" : "1";
    pre.style.columnGap = "2rem";
    pre.innerHTML = (typeof renderTransposedChordHtml === "function")
      ? renderTransposedChordHtml(liveChordRawTxt, liveChordShift)
      : liveChordRawTxt.replace(/</g, "&lt;");
  }

  window.doxaVsSwitchSubTab = function (tab) {
    liveActiveSubTab = tab;
    ["mixer", "cifra", "letra"].forEach(t => {
      document.getElementById("vs-subview-" + t)?.classList.toggle("hidden", t !== tab);
      const b = document.getElementById("vs-subtab-" + t);
      if (b) {
        b.className = (t === tab)
          ? "px-3.5 py-2 rounded-xl bg-amber-500 text-black text-xs font-black"
          : "px-3.5 py-2 rounded-xl bg-black border border-slate-800 text-slate-300 text-xs font-bold";
      }
    });
    if (tab === "cifra") renderVsChordTab();
    if (tab === "letra") updateLiveLyricsHighlight();
  };

  window.doxaVsChordShift = function (d) { liveChordShift += d; renderVsChordTab(); };
  window.doxaVsChordFont = function (d) { liveChordFontPx = Math.max(10, Math.min(26, liveChordFontPx + d)); renderVsChordTab(); };
  window.doxaVsChordCols = function () { liveChordTwoCols = !liveChordTwoCols; renderVsChordTab(); };

  // Waveform leve + marcadores das seções do JSON
  function computeWaveformPeaks() {
    const BARS = 220;
    const peaks = new Float32Array(BARS);
    const refs = Object.keys(liveBuffers);
    if (!refs.length || liveDuration <= 0) {
      liveWaveformPeaks = [];
      drawVsWaveform(liveOffsetSec);
      return;
    }

    let bandRefs = refs.filter(r => {
      const tm = liveTrackMeta[r];
      return tm && tm.groupId !== "CLICK" && tm.groupId !== "GUIA";
    });
    if (!bandRefs.length) bandRefs = refs;
    bandRefs = bandRefs.slice(0, 6);

    bandRefs.forEach(ref => {
      const buf = liveBuffers[ref];
      if (!buf) return;
      const ch = buf.getChannelData(0);
      const len = ch.length;
      const step = Math.max(1, Math.floor(len / BARS));
      const stride = Math.max(1, Math.floor(step / 64));
      for (let b = 0; b < BARS; b++) {
        const start = b * step;
        const end = Math.min(len, start + step);
        let maxV = 0;
        for (let i = start; i < end; i += stride) {
          const v = Math.abs(ch[i]);
          if (v > maxV) maxV = v;
        }
        if (maxV > peaks[b]) peaks[b] = maxV;
      }
    });

    let globalMax = 0.05;
    for (let i = 0; i < BARS; i++) if (peaks[i] > globalMax) globalMax = peaks[i];
    liveWaveformPeaks = Array.from(peaks, v => Math.max(0.06, v / globalMax));
    drawVsWaveform(getCurrentLiveTime());
  }

  let _wfCacheCanvas = null;
  let _wfCachePlayedCanvas = null;
  let _wfCacheKey = "";

  function drawVsWaveform(curSec = 0) {
    const canvas = document.getElementById("vs-waveform-canvas");
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth || 600;
    const h = canvas.clientHeight || 82;
    const cw = Math.round(w * dpr);
    const ch = Math.round(h * dpr);
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }

    const skipSig = Array.from(liveSkippedSections).sort((a, b) => a - b).join(",");
    const cacheKey = `${cw}x${ch}|${liveDuration.toFixed(2)}|${liveWaveformPeaks.length}|${liveLoopA}|${liveLoopB}|${liveLoopOn}|${liveSections.length}|${skipSig}`;

    if (!_wfCacheCanvas || !_wfCachePlayedCanvas || _wfCacheKey !== cacheKey) {
      _wfCacheKey = cacheKey;
      if (!_wfCacheCanvas) _wfCacheCanvas = document.createElement("canvas");
      if (!_wfCachePlayedCanvas) _wfCachePlayedCanvas = document.createElement("canvas");
      _wfCacheCanvas.width = cw; _wfCacheCanvas.height = ch;
      _wfCachePlayedCanvas.width = cw; _wfCachePlayedCanvas.height = ch;

      const bars = liveWaveformPeaks.length ? liveWaveformPeaks : Array.from({ length: 120 }, (_, i) => 0.14 + 0.08 * Math.sin(i * 0.4));
      const barW = w / bars.length;
      const midY = h * 0.56;

      const renderLayer = (targetCtx, barColor) => {
        targetCtx.save();
        targetCtx.scale(dpr, dpr);
        targetCtx.fillStyle = "#060609";
        targetCtx.fillRect(0, 0, w, h);

        if (liveDuration > 0 && liveLoopA !== null && liveLoopB !== null && liveLoopB > liveLoopA) {
          const xA = (liveLoopA / liveDuration) * w;
          const xB = (liveLoopB / liveDuration) * w;
          targetCtx.fillStyle = liveLoopOn ? "rgba(234, 179, 8, 0.22)" : "rgba(234, 179, 8, 0.09)";
          targetCtx.fillRect(xA, 0, Math.max(2, xB - xA), h);
          targetCtx.fillStyle = "#facc15";
          targetCtx.fillRect(xA, 0, 2, h);
          targetCtx.fillRect(xB - 2, 0, 2, h);
        } else if (liveDuration > 0 && liveLoopA !== null) {
          targetCtx.fillStyle = "#facc15";
          targetCtx.fillRect((liveLoopA / liveDuration) * w, 0, 2, h);
        }

        targetCtx.fillStyle = barColor;
        const bw = Math.max(1.2, barW - 1.2);
        for (let i = 0; i < bars.length; i++) {
          const amp = bars[i] * (h * 0.36);
          targetCtx.fillRect(i * barW + 0.5, midY - amp, bw, amp * 2);
        }

        if (liveDuration > 0 && liveSections.length) {
          targetCtx.font = "bold 9px Inter, sans-serif";
          liveSections.forEach((sec, sIdx) => {
            const sx = (sec.startSec / liveDuration) * w;
            const ex = (Math.min(liveDuration, sec.endSec || liveDuration) / liveDuration) * w;
            const isCut = liveSkippedSections.has(sIdx);
            if (isCut) {
              targetCtx.fillStyle = "rgba(239, 68, 68, 0.28)";
              targetCtx.fillRect(sx, 0, Math.max(2, ex - sx), h);
            }
            targetCtx.fillStyle = isCut ? "rgba(248, 113, 113, 0.8)" : "rgba(56, 189, 248, 0.55)";
            targetCtx.fillRect(sx, 0, 1.5, h);
            const lbl = (isCut ? "✂ " : "") + sec.label.slice(0, 9);
            const tw = targetCtx.measureText(lbl).width + 6;
            targetCtx.fillStyle = isCut ? "rgba(127, 29, 29, 0.92)" : "rgba(15, 23, 42, 0.88)";
            targetCtx.fillRect(sx + 2, 2, tw, 13);
            targetCtx.fillStyle = isCut ? "#fca5a5" : "#38bdf8";
            targetCtx.fillText(lbl, sx + 5, 11.5);
          });
        }
        targetCtx.restore();
      };

      renderLayer(_wfCacheCanvas.getContext("2d"), "#334155");
      renderLayer(_wfCachePlayedCanvas.getContext("2d"), "#eab308");
    }

    const ctx = canvas.getContext("2d");
    const progRatio = liveDuration > 0 ? Math.max(0, Math.min(1, curSec / liveDuration)) : 0;
    const splitPx = Math.round(progRatio * cw);

    ctx.drawImage(_wfCacheCanvas, 0, 0);
    if (splitPx > 0) {
      ctx.drawImage(_wfCachePlayedCanvas, 0, 0, splitPx, ch, 0, 0, splitPx, ch);
    }
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(Math.max(0, splitPx - dpr), 0, Math.max(2, Math.round(2 * dpr)), ch);
  }

  function handleWaveformClick(ev) {
    if (!liveDuration || liveScreenLocked) return;
    const canvas = document.getElementById("vs-waveform-canvas");
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / Math.max(1, rect.width)));
    const targetSec = ratio * liveDuration;
    if (vsIsPlaying) startLivePlaybackAt(targetSec);
    else { liveOffsetSec = targetSec; updateTimelineDisplay(liveOffsetSec); syncLyricsAndSectionsUi(liveOffsetSec); }
  }

  function updateTransportButtonsUi() {
    const ic = document.getElementById("icon-vs-master-play");
    const btn = document.getElementById("btn-vs-master-play");
    if (ic) ic.className = vsIsPlaying ? "fa-solid fa-pause" : "fa-solid fa-play";
    if (btn) {
      btn.className = vsIsPlaying
        ? "w-14 h-14 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-black text-xl font-black shadow-lg flex items-center justify-center transition active:scale-95"
        : "w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-300 via-amber-500 to-amber-600 text-black text-xl font-black shadow-lg flex items-center justify-center transition active:scale-95";
    }
  }

  async function loadAllLiveStemsQueued(autoPlay = false) {
    if (!activeVsTracks.length) return;
    const myGen = liveLoadGeneration;
    const ctx = ensureLiveAudioGraph();
    if (!ctx) return;

    const pending = activeVsTracks.filter(t => !liveBuffers[t.audioRef]);
    if (!pending.length) {
      if (autoPlay && !vsIsPlaying) startLivePlaybackAt(liveOffsetSec);
      return;
    }

    const wrap = document.getElementById("vs-loading-bar-wrap");
    const bar = document.getElementById("vs-loading-bar");
    const txt = document.getElementById("vs-loading-text");
    const pct = document.getElementById("vs-loading-percent");
    if (wrap) wrap.classList.remove("hidden");

    const total = activeVsTracks.length;
    let done = total - pending.length;
    let failed = 0;

    const updateBar = (label) => {
      if (myGen !== liveLoadGeneration) return;
      const p = Math.round((done / Math.max(1, total)) * 100);
      if (bar) bar.style.width = `${Math.max(5, p)}%`;
      if (pct) pct.textContent = `${done}/${total}`;
      if (txt) txt.innerHTML = `<i class="fa-solid fa-bolt text-amber-400 mr-1.5"></i>${label}`;
    };

    const isIosSafe = (typeof isIOSDevice !== "undefined" && isIOSDevice);
    const CONCURRENCY = isIosSafe ? 1 : 3;
    updateBar(isIosSafe ? "Modo iPhone (1 por vez • economia de memória)..." : "Carregando em fila inteligente (3 por vez)...");

    function compactBufferForIos(audioCtx, srcBuf) {
      try {
        const targetRate = 22050;
        const outLen = Math.max(1, Math.ceil(srcBuf.duration * targetRate));
        const compact = audioCtx.createBuffer(1, outLen, targetRate);
        const dst = compact.getChannelData(0);
        const ch0 = srcBuf.getChannelData(0);
        const ch1 = srcBuf.numberOfChannels > 1 ? srcBuf.getChannelData(1) : null;
        const ratio = srcBuf.sampleRate / targetRate;
        const maxIdx = srcBuf.length - 1;
        if (ch1) {
          for (let i = 0; i < outLen; i++) {
            const idx = Math.min(maxIdx, Math.floor(i * ratio));
            dst[i] = (ch0[idx] + ch1[idx]) * 0.5;
          }
        } else {
          for (let i = 0; i < outLen; i++) {
            const idx = Math.min(maxIdx, Math.floor(i * ratio));
            dst[i] = ch0[idx];
          }
        }
        return compact;
      } catch (eCompact) {
        return srcBuf;
      }
    }

    let cursor = 0;
    const workers = Array.from({ length: Math.min(CONCURRENCY, pending.length) }, async () => {
      while (cursor < pending.length) {
        if (myGen !== liveLoadGeneration) return;
        const t = pending[cursor++];
        const tm = liveTrackMeta[t.audioRef];
        if (tm) { tm.status = "loading"; tm.error = ""; }
        updateBar(`Baixando: ${t.nomeFaixa}...`);

        try {
          let raw = await fetchTrackResilientOffline(t.audioRef, 2);
          if (myGen !== liveLoadGeneration) return;
          let bytes = base64ToUint8Array(raw.base64);
          raw = null;
          let ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
          bytes = null;
          let decoded = await decodeBufferCrossBrowser(ctx, ab);
          ab = null;
          if (myGen !== liveLoadGeneration) return;

          const finalBuf = isIosSafe ? compactBufferForIos(ctx, decoded) : decoded;
          decoded = null;

          liveBuffers[t.audioRef] = finalBuf;
          if (finalBuf.duration > liveDuration) { liveDuration = finalBuf.duration; vsMaxDuration = liveDuration; }
          if (tm) { tm.status = "ready"; tm.savedOffline = true; }
          if (isIosSafe) await new Promise(r => setTimeout(r, 45));
        } catch (err) {
          failed++;
          if (tm) { tm.status = "error"; tm.error = "Falha"; }
        }
        done++;
        updateBar(`Prontas: ${done}/${total} (${t.nomeFaixa})`);
        renderVsLiveMixer();
      }
    });

    await Promise.all(workers);
    if (myGen !== liveLoadGeneration) return;

    // Recalcula o fim da última seção agora que sabemos a duração real
    if (liveSections.length && liveDuration > 0) {
      liveSections[liveSections.length - 1].endSec = liveDuration;
    }

    await refreshOfflineKeysCache();
    computeWaveformPeaks();
    updateTimelineDisplay(liveOffsetSec);
    renderVsLiveMixer();

    const loadedCount = Object.keys(liveBuffers).length;
    const stEl = document.getElementById("vs-loaded-status");
    if (stEl) {
      stEl.textContent = failed > 0
        ? `${loadedCount}/${total} faixas prontas (${failed} falharam — toque em Carregar Stems)`
        : `✓ ${loadedCount}/${total} faixas prontas offline (0ms sync)`;
    }
    setTimeout(() => { if (myGen === liveLoadGeneration && wrap) wrap.classList.add("hidden"); }, 650);
    if (autoPlay && loadedCount > 0 && !vsIsPlaying) startLivePlaybackAt(liveOffsetSec);
  }

  function buildLiveGroupsFromTracks() {
    liveGroups = {};
    liveTrackMeta = {};
    VS_GROUP_DEFS.forEach(def => {
      liveGroups[def.id] = { def, trackRefs: [], volume: 1.0, muted: false, solo: false, pan: getPanForGroupByPreset(def.id, livePanPreset) };
    });
    activeVsTracks.forEach(t => {
      const gid = classifyTrackToVsGroup(t);
      const grp = liveGroups[gid] || liveGroups.OUTROS;
      grp.trackRefs.push(t.audioRef);
      liveTrackMeta[t.audioRef] = {
        track: t, groupId: grp.def.id, volume: 1.0, muted: false, solo: false, panOverride: null,
        status: liveBuffers[t.audioRef] ? "ready" : "idle", error: "", savedOffline: offlineSavedVsRefs.has(t.audioRef)
      };
    });
  }

  function getPanForGroupByPreset(groupId, preset) {
    if (preset === "ESTUDO") return "C";
    if (preset === "PALCO_INV") return (groupId === "CLICK" || groupId === "GUIA") ? "L" : "R";
    return (groupId === "CLICK" || groupId === "GUIA" || groupId === "VOZES") ? "R" : "L";
  }

  function renderVsLiveMixer() {
    const grid = document.getElementById("vs-moises-faders");
    if (!grid) return;
    const activeGroups = VS_GROUP_DEFS.map(d => liveGroups[d.id]).filter(g => g && g.trackRefs.length > 0);
    if (!activeGroups.length) {
      grid.innerHTML = `<div class="col-span-full text-center py-8 text-xs text-slate-400">Nenhuma faixa de áudio nesta pasta.</div>`;
      return;
    }
    const anyGroupSolo = activeGroups.some(g => g.solo);
    const disabledAttr = liveScreenLocked ? "disabled" : "";

    grid.innerHTML = activeGroups.map(g => {
      const readyCnt = g.trackRefs.filter(r => !!liveBuffers[r]).length;
      const errCnt = g.trackRefs.filter(r => liveTrackMeta[r]?.status === "error").length;
      const offCnt = g.trackRefs.filter(r => offlineSavedVsRefs.has(r)).length;
      const effMuted = g.muted || (anyGroupSolo && !g.solo);
      const pctVol = Math.round(g.volume * 100);
      const isExp = liveExpandedGroupId === g.def.id;

      return `
        <div class="bg-[#09090d] border ${isExp ? 'border-amber-400 ring-1 ring-amber-400' : 'border-slate-800'} rounded-2xl p-2.5 flex flex-col items-center gap-2 min-w-[96px] shrink-0 transition ${effMuted ? 'opacity-45' : ''}">
          <div class="text-center w-full">
            <div class="w-8 h-8 mx-auto rounded-xl bg-black border border-slate-800 flex items-center justify-center text-sm mb-1" style="color:${g.def.color}">
              <i class="fa-solid ${g.def.icon}"></i>
            </div>
            <div class="text-[11px] font-black text-white truncate">${g.def.nome}</div>
            <div class="text-[9px] font-bold ${errCnt ? 'text-rose-400' : (readyCnt === g.trackRefs.length ? 'text-emerald-400' : 'text-slate-400')}">
              ${readyCnt}/${g.trackRefs.length} ${offCnt === g.trackRefs.length ? '• Off' : ''}
            </div>
          </div>
          <div class="flex items-center bg-black p-0.5 rounded-lg border border-slate-800 w-full justify-between">
            ${["L", "C", "R"].map(p => `
              <button type="button" ${disabledAttr} onclick="window.doxaVsSetGroupPan('${g.def.id}','${p}')"
                class="flex-1 h-6 rounded text-[10px] font-black ${g.pan === p ? (p==='L' ? 'bg-cyan-500 text-black' : (p==='R' ? 'bg-amber-500 text-black' : 'bg-purple-600 text-white')) : 'text-slate-500'}">${p}</button>
            `).join("")}
          </div>
          <div class="relative h-36 w-full flex items-center justify-center my-0.5">
            <input type="range" ${disabledAttr} min="0" max="125" step="1" value="${pctVol}"
              oninput="window.doxaVsSetGroupVol('${g.def.id}', this.value)"
              class="vs-vertical-fader" aria-label="Volume ${g.def.nome}" />
          </div>
          <span id="vs-grp-vol-lbl-${g.def.id}" class="font-mono text-[10px] font-black text-amber-300">${pctVol}%</span>
          <div class="grid grid-cols-2 gap-1 w-full">
            <button type="button" ${disabledAttr} onclick="window.doxaVsToggleGroupMute('${g.def.id}')"
              class="h-8 rounded-lg font-black text-xs border ${g.muted ? 'bg-rose-600 text-white border-rose-400' : 'bg-black text-slate-300 border-slate-800'}">M</button>
            <button type="button" ${disabledAttr} onclick="window.doxaVsToggleGroupSolo('${g.def.id}')"
              class="h-8 rounded-lg font-black text-xs border ${g.solo ? 'bg-amber-400 text-black border-amber-300' : 'bg-black text-slate-300 border-slate-800'}">S</button>
          </div>
          <button type="button" onclick="window.doxaVsToggleExpandGroup('${g.def.id}')"
            class="w-full py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[10px] font-bold text-slate-300">
            ${isExp ? '▲ Fechar' : `▾ ${g.trackRefs.length} pista${g.trackRefs.length > 1 ? 's' : ''}`}
          </button>
        </div>`;
    }).join("");
    renderExpandedGroupTracks();
  }

  function renderExpandedGroupTracks() {
    const box = document.getElementById("vs-expanded-group-box");
    if (!box) return;
    if (!liveExpandedGroupId || !liveGroups[liveExpandedGroupId]) { box.classList.add("hidden"); return; }
    const g = liveGroups[liveExpandedGroupId];
    box.classList.remove("hidden");
    const disabledAttr = liveScreenLocked ? "disabled" : "";
    box.innerHTML = `
      <div class="flex items-center justify-between border-b border-slate-800 pb-2 mb-2">
        <span class="text-xs font-black uppercase text-amber-300"><i class="fa-solid ${g.def.icon} mr-1.5"></i>Pistas em ${g.def.nome} (${g.trackRefs.length})</span>
        <button type="button" onclick="window.doxaVsToggleExpandGroup(null)" class="text-xs text-slate-400 hover:text-white font-bold">✕ Fechar</button>
      </div>
      <div class="space-y-1.5">
        ${g.trackRefs.map(ref => {
          const tm = liveTrackMeta[ref], ready = !!liveBuffers[ref], pan = tm.panOverride || g.pan;
          return `
            <div class="bg-black border border-slate-800 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2">
              <div class="min-w-0 flex-1">
                <div class="text-xs font-bold text-white truncate">${tm.track.nomeFaixa}</div>
                <div class="text-[10px] ${tm.status === 'error' ? 'text-rose-400' : (ready ? 'text-emerald-400' : 'text-slate-500')}">
                  ${tm.status === 'error' ? 'Falha no download' : (ready ? '✓ Decodificada' : 'Aguardando carga')}
                </div>
              </div>
              <div class="flex items-center gap-1.5">
                <div class="flex bg-slate-900 p-0.5 rounded-lg border border-slate-800">
                  ${["L", "C", "R"].map(p => `<button type="button" ${disabledAttr} onclick="window.doxaVsSetTrackPan('${ref}','${p}')" class="w-6 h-6 rounded text-[10px] font-black ${pan === p ? 'bg-amber-500 text-black' : 'text-slate-500'}">${p}</button>`).join("")}
                </div>
                <button type="button" ${disabledAttr} onclick="window.doxaVsToggleTrackMute('${ref}')" class="w-7 h-7 rounded-lg font-black text-[11px] border ${tm.muted ? 'bg-rose-600 text-white border-rose-400' : 'bg-slate-900 text-slate-300 border-slate-700'}">M</button>
                <button type="button" ${disabledAttr} onclick="window.doxaVsToggleTrackSolo('${ref}')" class="w-7 h-7 rounded-lg font-black text-[11px] border ${tm.solo ? 'bg-amber-400 text-black border-amber-300' : 'bg-slate-900 text-slate-300 border-slate-700'}">S</button>
                <input type="range" ${disabledAttr} min="0" max="125" step="1" value="${Math.round(tm.volume * 100)}" oninput="window.doxaVsSetTrackVol('${ref}', this.value)" class="w-20 accent-amber-500" />
              </div>
            </div>`;
        }).join("")}
      </div>`;
  }

  async function generateBounceStereoWav() {
    if (!Object.keys(liveBuffers).length) await loadAllLiveStemsQueued(false);
    const refs = Object.keys(liveBuffers);
    if (!refs.length) return;
    const btn = document.getElementById("btn-vs-bounce-wav"), orig = btn ? btn.innerHTML : "";
    if (btn) { btn.disabled = true; btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin mr-1"></i>Mixando WAV...`; }
    try {
      const TARGET_RATE = 22050, outLen = Math.ceil(liveDuration * TARGET_RATE);
      const mixL = new Float32Array(outLen), mixR = new Float32Array(outLen);
      for (const ref of refs) {
        const buf = liveBuffers[ref], { gL, gR, audible } = getEffectiveTrackGains(ref);
        if (!buf || !audible || (gL === 0 && gR === 0)) continue;
        const ch0 = buf.getChannelData(0), ch1 = buf.numberOfChannels > 1 ? buf.getChannelData(1) : null;
        const ratio = buf.sampleRate / TARGET_RATE, limit = Math.min(outLen, Math.ceil(buf.duration * TARGET_RATE));
        for (let i = 0; i < limit; i++) {
          const idx = Math.min(buf.length - 1, Math.floor(i * ratio));
          const sample = ch1 ? (ch0[idx] + ch1[idx]) * 0.5 : ch0[idx];
          if (gL > 0) mixL[i] += sample * gL;
          if (gR > 0) mixR[i] += sample * gR;
        }
      }
      let peak = 0;
      for (let i = 0; i < outLen; i++) { const a = Math.max(Math.abs(mixL[i]), Math.abs(mixR[i])); if (a > peak) peak = a; }
      if (peak > 0.96) { const sc = 0.94 / peak; for (let i = 0; i < outLen; i++) { mixL[i] *= sc; mixR[i] *= sc; } }
      const wavBlob = encodeStereoWav16(mixL, mixR, TARGET_RATE);
      if (liveBounceUrl) URL.revokeObjectURL(liveBounceUrl);
      liveBounceUrl = URL.createObjectURL(wavBlob);
      window.stopMasterVs();
      const wrap = document.getElementById("vs-bounce-player-wrap"), audio = document.getElementById("vs-bounce-audio");
      if (wrap && audio) { wrap.classList.remove("hidden"); audio.src = liveBounceUrl; audio.playbackRate = vsPlaybackRate; audio.play().catch(() => {}); }
    } finally {
      if (btn) { btn.disabled = false; btn.innerHTML = orig; }
    }
  }

  window.doxaVsTriggerFadeOut5s = function () {
    if (!vsIsPlaying || !liveMasterGain || !vsAudioCtx) return;
    if (liveFadeActive) { window.stopMasterVs(); return; }
    liveFadeActive = true;
    const btn = document.getElementById("btn-vs-fade5s");
    if (btn) btn.textContent = "↘ Fading (5s)...";
    const now = vsAudioCtx.currentTime;
    liveMasterGain.gain.cancelScheduledValues(now);
    liveMasterGain.gain.setValueAtTime(liveMasterGain.gain.value, now);
    liveMasterGain.gain.linearRampToValueAtTime(0.0001, now + 5.0);
    setTimeout(() => { if (liveFadeActive) { window.stopMasterVs(); liveFadeActive = false; if (btn) btn.textContent = "↘ Fade 5s"; } }, 5100);
  };

  window.doxaVsToggleVoiceOnly = function () {
    const btn = document.getElementById("btn-vs-voice-only");
    if (!liveVoiceOnly) {
      liveSavedGroupMutes = {};
      Object.values(liveGroups).forEach(g => {
        liveSavedGroupMutes[g.def.id] = g.muted;
        g.muted = !(g.def.id === "CLICK" || g.def.id === "GUIA" || g.def.id === "VOZES");
      });
      liveVoiceOnly = true;
      if (btn) { btn.className = "px-3 py-2 rounded-xl bg-amber-500 text-black text-xs font-black"; btn.textContent = "🔊 Restaurar Banda"; }
    } else {
      Object.values(liveGroups).forEach(g => { g.muted = (liveSavedGroupMutes && liveSavedGroupMutes[g.def.id] !== undefined) ? liveSavedGroupMutes[g.def.id] : false; });
      liveVoiceOnly = false; liveSavedGroupMutes = null;
      if (btn) { btn.className = "px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-amber-300 text-xs font-extrabold"; btn.textContent = "🎤 Só Voz"; }
    }
    applyLiveMixerGains(); renderVsLiveMixer();
  };

  window.doxaVsSetLoopPoint = function (which) {
    const t = getCurrentLiveTime();
    if (which === "A") { liveLoopA = t; if (liveLoopB !== null && liveLoopB <= liveLoopA + 0.3) liveLoopB = null; }
    else if (which === "B") { if (liveLoopA === null) liveLoopA = Math.max(0, t - 8); if (t > liveLoopA + 0.3) { liveLoopB = t; liveLoopOn = true; } }
    else if (which === "CLEAR") { liveLoopA = null; liveLoopB = null; liveLoopOn = false; }
    else if (which === "TOGGLE") {
      if (liveLoopA !== null && liveLoopB !== null && liveLoopB > liveLoopA + 0.3) liveLoopOn = !liveLoopOn;
      else { liveLoopA = Math.max(0, t - 8); liveLoopB = Math.min(liveDuration || (t + 8), t + 8); liveLoopOn = true; }
    }
    updateLoopUi(); drawVsWaveform(t);
  };

  function updateLoopUi() {
    const lbl = document.getElementById("vs-loop-status"), btn = document.getElementById("btn-vs-loop-toggle");
    if (lbl) lbl.textContent = (liveLoopA !== null && liveLoopB !== null) ? `${formatSeconds(liveLoopA)} → ${formatSeconds(liveLoopB)}` : (liveLoopA !== null ? `A: ${formatSeconds(liveLoopA)} (marque B)` : "Sem loop");
    if (btn) {
      btn.className = liveLoopOn ? "px-2.5 py-1.5 rounded-lg bg-amber-500 text-black text-[11px] font-black" : "px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 text-[11px] font-bold";
      btn.textContent = liveLoopOn ? "⟳ Loop: ON" : "⟳ Loop: OFF";
    }
  }

  window.doxaVsToggleScreenLock = function () {
    liveScreenLocked = !liveScreenLocked;
    const btn = document.getElementById("btn-vs-lock");
    if (btn) {
      btn.className = liveScreenLocked ? "px-3 py-2 rounded-xl bg-rose-600 text-white text-xs font-black" : "px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-slate-300 text-xs font-bold";
      btn.textContent = liveScreenLocked ? "🔒 Tela Travada" : "🔓 Travar Tela";
    }
    renderVsLiveMixer();
  };

  window.doxaVsTriggerTransitionPad = function () {
    const tomMatch = (selectedVsFolderName || "").match(/\(([A-G][#b]?m?)\)/i);
    const curSetItem = liveSetlistIdx >= 0 ? liveSetlistItems[liveSetlistIdx] : null;
    const rawTom = (curSetItem && curSetItem.tom && curSetItem.tom !== "-") ? curSetItem.tom : (tomMatch ? tomMatch[1] : "C");
    if (typeof triggerPadKey === "function") {
      triggerPadKey(rawTom);
      const btn = document.getElementById("btn-vs-pad");
      if (btn) {
        const playing = (typeof padIsPlaying !== "undefined") && padIsPlaying;
        btn.className = playing ? "px-3 py-2 rounded-xl bg-emerald-500 text-black text-xs font-black" : "px-3 py-2 rounded-xl bg-slate-800 border border-emerald-500/40 text-emerald-300 text-xs font-bold";
        btn.textContent = playing ? `🎹 Pad: ${resolvePadRootKeyFromSongTom(rawTom)} (ON)` : `🎹 Pad (${resolvePadRootKeyFromSongTom(rawTom)})`;
      }
    }
  };

  function rebuildSetlistFromRep(repId) {
    if (liveCustomSetlistName && liveSetlistItems.length > 0 && liveSetlistItems.some(x => x.folderRef === selectedVsFolderRef)) {
      liveSetlistIdx = liveSetlistItems.findIndex(x => x.folderRef && x.folderRef === selectedVsFolderRef);
      const btn = document.getElementById("btn-vs-next-setlist");
      if (btn) {
        const nextItem = liveSetlistItems.find((x, idx) => idx > liveSetlistIdx && x.folderRef);
        if (nextItem) { btn.classList.remove("hidden"); btn.textContent = `Próx: ${nextItem.ordem}. ${nextItem.musica.slice(0, 18)} ▶`; }
        else btn.classList.add("hidden");
      }
      return;
    }
    liveCustomSetlistName = "";
    const rep = repertorios.find(r => r.id === Number(repId)) || findNextUpcomingRepertorio();
    liveSetlistItems = [];
    if (rep && Array.isArray(rep.itens)) {
      rep.itens.forEach((it, idx) => {
        const info = getResolvedSongDetails(it);
        const ref = findBestFolderMatch(info.musica, info.autor, vsFolders);
        const fObj = vsFolders.find(f => f.folderRef === ref);
        liveSetlistItems.push({ ordem: idx + 1, musica: info.musica, autor: info.autor, tom: info.tom || "-", tempo: info.tempo || "", momento: it.momento || "Louvor", folderRef: fObj ? fObj.folderRef : "", folderName: fObj ? fObj.nome : "" });
      });
    }
    liveSetlistIdx = liveSetlistItems.findIndex(x => x.folderRef && x.folderRef === selectedVsFolderRef);
    const btn = document.getElementById("btn-vs-next-setlist");
    if (!btn) return;
    const nextItem = liveSetlistItems.find((x, idx) => idx > liveSetlistIdx && x.folderRef);
    if (nextItem) { btn.classList.remove("hidden"); btn.textContent = `Próx: ${nextItem.ordem}. ${nextItem.musica.slice(0, 18)} ▶`; }
    else btn.classList.add("hidden");
  }

  window.doxaVsNextSetlistSong = function () {
    const nextIdx = liveSetlistItems.findIndex((x, idx) => idx > liveSetlistIdx && x.folderRef);
    if (nextIdx >= 0) { liveSetlistIdx = nextIdx; window.selectVsSongFolder(liveSetlistItems[nextIdx].folderRef, liveSetlistItems[nextIdx].folderName); }
  };

  window.doxaVsConnectMidiPedal = async function () {
    if (!navigator.requestMIDIAccess) { alert("Use Chrome ou Edge para Web MIDI USB, ou atalhos de teclado (Espaço, L, F, V, →)."); return; }
    try {
      const access = await navigator.requestMIDIAccess();
      let count = 0;
      access.inputs.forEach(inp => {
        count++;
        inp.onmidimessage = (msg) => {
          if (document.getElementById("view-vs")?.classList.contains("hidden")) return;
          const [status, d1, d2] = msg.data, cmd = status & 0xf0;
          const isPress = (cmd === 0x90 && d2 > 0) || (cmd === 0xb0 && d2 >= 64) || (cmd === 0xc0);
          if (!isPress) return;
          const idx = (cmd === 0xc0) ? d1 : (d1 % 4);
          if (idx === 0) window.toggleMasterVsPlay();
          else if (idx === 1) window.doxaVsSetLoopPoint("TOGGLE");
          else if (idx === 2) window.doxaVsTriggerFadeOut5s();
          else if (idx === 3) window.doxaVsNextSetlistSong();
        };
      });
      liveMidiConnected = count > 0;
      const btn = document.getElementById("btn-vs-midi-pedal");
      if (btn) {
        btn.className = liveMidiConnected ? "px-2.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-black" : "px-2.5 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-amber-300 text-xs font-bold";
        btn.textContent = liveMidiConnected ? `🎛️ MIDI ON (${count})` : "🎛️ Pedal MIDI";
      }
      if (!count) alert("Nenhum pedal MIDI USB detectado no momento.");
    } catch (e) { alert("Não foi possível acessar dispositivos MIDI."); }
  };

  window.doxaVsSetGroupVol = (gid, val) => { if (!liveGroups[gid]) return; liveGroups[gid].volume = Math.max(0, Math.min(1.25, Number(val) / 100)); const l = document.getElementById(`vs-grp-vol-lbl-${gid}`); if (l) l.textContent = Math.round(liveGroups[gid].volume * 100) + "%"; applyLiveMixerGains(); };
  window.doxaVsSetGroupPan = (gid, pan) => { if (!liveGroups[gid]) return; liveGroups[gid].pan = pan; liveGroups[gid].trackRefs.forEach(r => { if (liveTrackMeta[r]) liveTrackMeta[r].panOverride = null; }); applyLiveMixerGains(); renderVsLiveMixer(); };
  window.doxaVsToggleGroupMute = (gid) => { if (!liveGroups[gid]) return; liveGroups[gid].muted = !liveGroups[gid].muted; applyLiveMixerGains(); renderVsLiveMixer(); };
  window.doxaVsToggleGroupSolo = (gid) => { if (!liveGroups[gid]) return; liveGroups[gid].solo = !liveGroups[gid].solo; applyLiveMixerGains(); renderVsLiveMixer(); };
  window.doxaVsToggleExpandGroup = (gid) => { liveExpandedGroupId = (liveExpandedGroupId === gid) ? null : gid; renderVsLiveMixer(); };
  window.doxaVsSetTrackVol = (ref, val) => { if (!liveTrackMeta[ref]) return; liveTrackMeta[ref].volume = Math.max(0, Math.min(1.25, Number(val) / 100)); applyLiveMixerGains(); };
  window.doxaVsSetTrackPan = (ref, pan) => { if (!liveTrackMeta[ref]) return; liveTrackMeta[ref].panOverride = pan; applyLiveMixerGains(); renderExpandedGroupTracks(); };
  window.doxaVsToggleTrackMute = (ref) => { if (!liveTrackMeta[ref]) return; liveTrackMeta[ref].muted = !liveTrackMeta[ref].muted; applyLiveMixerGains(); renderExpandedGroupTracks(); };
  window.doxaVsToggleTrackSolo = (ref) => { if (!liveTrackMeta[ref]) return; liveTrackMeta[ref].solo = !liveTrackMeta[ref].solo; applyLiveMixerGains(); renderExpandedGroupTracks(); };
  window.doxaVsLoadAll = () => loadAllLiveStemsQueued(false);
  window.doxaVsBounceWav = () => generateBounceStereoWav();
  window.doxaVsWaveformClick = (ev) => handleWaveformClick(ev);

  window.setVsEngineMode = (mode) => { vsEngineMode = mode || "REALTIME"; const b = document.getElementById("vs-mode-badge"); if (b) b.textContent = "Moises WebAudio 0ms"; };
  window.applyVsPanPreset = function (preset) {
    livePanPreset = preset;
    Object.values(liveGroups).forEach(g => { g.pan = getPanForGroupByPreset(g.def.id, preset); g.trackRefs.forEach(r => { if (liveTrackMeta[r]) liveTrackMeta[r].panOverride = null; }); });
    ["PALCO_DOXA", "PALCO_INV", "ESTUDO"].forEach(p => {
      const b = document.getElementById("btn-preset-" + p);
      if (b) b.className = (p === preset) ? "px-2.5 py-1.5 rounded-lg bg-amber-500 text-black text-[11px] font-black" : "px-2.5 py-1.5 rounded-lg bg-black border border-slate-700 text-slate-300 text-[11px] font-bold";
    });
    applyLiveMixerGains(); renderVsLiveMixer();
  };
  window.resetVsSoloMute = function () {
    liveVoiceOnly = false; liveSavedGroupMutes = null;
    Object.values(liveGroups).forEach(g => { g.muted = false; g.solo = false; });
    Object.values(liveTrackMeta).forEach(t => { t.muted = false; t.solo = false; });
    const vb = document.getElementById("btn-vs-voice-only");
    if (vb) { vb.className = "px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-amber-300 text-xs font-extrabold"; vb.textContent = "🎤 Só Voz"; }
    applyLiveMixerGains(); renderVsLiveMixer();
  };
  window.stopMasterVs = function () {
    stopLiveNodesOnly(); vsIsPlaying = false; liveOffsetSec = 0; liveFadeActive = false;
    const ba = document.getElementById("vs-bounce-audio"); if (ba) { ba.pause(); try { ba.currentTime = 0; } catch (e) {} }
    updateTransportButtonsUi(); updateTimelineDisplay(0); syncLyricsAndSectionsUi(0);
  };
  window.toggleMasterVsPlay = async function () {
    ensureLiveAudioGraph();
    if (vsIsPlaying) { liveOffsetSec = getCurrentLiveTime(); stopLiveNodesOnly(); vsIsPlaying = false; updateTransportButtonsUi(); updateTimelineDisplay(liveOffsetSec); return; }
    if (!Object.keys(liveBuffers).length) { await loadAllLiveStemsQueued(true); return; }
    startLivePlaybackAt(liveOffsetSec);
  };
  window.seekMasterVs = function (pct) {
    if (!liveDuration || liveScreenLocked) return;
    const t = (Number(pct) / 100) * liveDuration;
    if (vsIsPlaying) startLivePlaybackAt(t);
    else { liveOffsetSec = t; updateTimelineDisplay(t); syncLyricsAndSectionsUi(t); }
  };
  window.setVsPlaybackRate = function (rate) {
    const cur = getCurrentLiveTime(); vsPlaybackRate = Number(rate) || 1.0;
    ["075", "090", "100"].forEach(id => { const b = document.getElementById("rate-" + id); if (b) b.className = "px-2 py-1 rounded-lg text-[11px] font-bold text-slate-400"; });
    const actBtn = document.getElementById("rate-" + (rate === 0.75 ? "075" : (rate === 0.9 ? "090" : "100")));
    if (actBtn) actBtn.className = "px-2 py-1 rounded-lg text-[11px] font-black bg-amber-500 text-black";
    if (vsIsPlaying) startLivePlaybackAt(cur);
    const ba = document.getElementById("vs-bounce-audio"); if (ba) ba.playbackRate = vsPlaybackRate;
  };
  window.saveCurrentVsFolderOffline = () => loadAllLiveStemsQueued(false);

  window.selectVsSongFolder = async function (folderRef, folderName) {
    liveLoadGeneration++;
    const myGen = liveLoadGeneration;
    window.stopMasterVs();
    liveBuffers = {}; liveDuration = 0; vsMaxDuration = 0; liveWaveformPeaks = [];
    liveLoopA = null; liveLoopB = null; liveLoopOn = false;
    livePendingJump = null; liveArmedLoopSecIdx = null; liveBandFaded = false; liveCrossfadeTriggered = false;
    document.getElementById("vs-pending-jump-bar")?.classList.add("hidden");
    const fbBtn = document.getElementById("btn-vs-fade-band");
    if (fbBtn) { fbBtn.className = "px-3 py-2 rounded-xl bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 text-xs font-black"; fbBtn.textContent = "↘ Fade Banda"; }
    liveSkippedSections = new Set();
    try {
      const store = JSON.parse(localStorage.getItem("doxa_song_arrangements_v1") || "{}");
      if (Array.isArray(store[folderRef])) liveSkippedSections = new Set(store[folderRef]);
    } catch (e) {}
    liveExpandedGroupId = null; liveVoiceOnly = false; liveSavedGroupMutes = null;

    selectedVsFolderRef = folderRef; selectedVsFolderName = folderName;
    rebuildSetlistFromRep(vsFilterRepId || selectedRepertorioId);
    renderVsFoldersList();

    document.getElementById("vs-mixer-empty")?.classList.add("hidden");
    document.getElementById("vs-mixer-container")?.classList.remove("hidden");
    document.getElementById("vs-bounce-player-wrap")?.classList.add("hidden");
    const titleEl = document.getElementById("vs-active-song-title");
    if (titleEl) titleEl.textContent = folderName;

    const driveBtn = document.getElementById("btn-open-drive-folder");
    if (driveBtn && folderRef && folderRef.length >= 15) { driveBtn.href = `https://drive.google.com/drive/folders/${folderRef}`; driveBtn.classList.remove("hidden"); driveBtn.classList.add("inline-flex"); }

    const stEl = document.getElementById("vs-loaded-status");
    if (stEl) stEl.textContent = `Lendo faixas de "${folderName}"...`;
    const grid = document.getElementById("vs-moises-faders");
    if (grid) grid.innerHTML = `<div class="col-span-full text-center py-8 text-xs text-amber-300"><i class="fa-solid fa-spinner fa-spin mr-2"></i>Listando pistas do Google Drive...</div>`;

    // Carrega em paralelo: doxa_automacao.json + Cifra .TXT!
    loadSongAutomationAndChordAsync(folderRef, folderName, myGen);

    try {
      let faixasData = await dbGet("catalog", "vsFolder_" + folderRef);
      if (navigator.onLine && scriptUrl) {
        const res = await fetch(`${scriptUrl}?action=listarFaixasVs&folderRef=${encodeURIComponent(folderRef)}`);
        const data = await res.json();
        if (data && data.status === "ok") { faixasData = data; await dbPut("catalog", "vsFolder_" + folderRef, data); }
      }
      if (myGen !== liveLoadGeneration) return;
      if (faixasData && Array.isArray(faixasData.faixas)) {
        activeVsTracks = faixasData.faixas.filter(t => !t.isMidi && !/\.(mid|midi)$/i.test(t.nomeArquivo || "") && t.categoria !== "Automação MIDI");
        await refreshOfflineKeysCache();
        buildLiveGroupsFromTracks();
        updateLoopUi(); updateTimelineDisplay(0); renderVsLiveMixer();
        const cachedCount = activeVsTracks.filter(t => offlineSavedVsRefs.has(t.audioRef)).length;
        if (stEl) stEl.textContent = (cachedCount === activeVsTracks.length && activeVsTracks.length > 0)
          ? `⚡ ${cachedCount}/${activeVsTracks.length} faixas já salvas offline — carregando...`
          : `${activeVsTracks.length} faixas (${cachedCount} offline) • Toque em Play ou Carregar Stems`;
        if (cachedCount > 0 && cachedCount === activeVsTracks.length) loadAllLiveStemsQueued(false);
      }
    } catch (e) { if (stEl) stEl.textContent = "Erro ao listar faixas desta pasta."; }
  };

  document.addEventListener("keydown", (e) => {
    const view = document.getElementById("view-vs");
    if (!view || view.classList.contains("hidden")) return;
    const tag = (e.target && e.target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select") return;
    if (e.code === "Space") { e.preventDefault(); window.toggleMasterVsPlay(); }
    else if (e.key === "l" || e.key === "L") { e.preventDefault(); window.doxaVsSetLoopPoint("TOGGLE"); }
    else if (e.key === "f" || e.key === "F") { e.preventDefault(); window.doxaVsTriggerFadeOut5s(); }
    else if (e.key === "v" || e.key === "V") { e.preventDefault(); window.doxaVsToggleVoiceOnly(); }
    else if (e.key === "ArrowRight") { e.preventDefault(); window.doxaVsNextSetlistSong(); }
  });
})();
