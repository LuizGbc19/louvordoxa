// ============================================================================
// DOXA gDRUM PRO v6.7.0 — MOTOR ACÚSTICO REALISTA + REVERB DE SALA + HUMANIZE
// + VIRADAS SINCRONIZADAS AO FIM DO COMPASSO + FILA DE DOWNLOAD DO DRIVE
// ============================================================================
(function () {
  let proDrumBus = null;
  let proDrumComp = null;
  let proDrumReverb = null;
  let proDrumReverbGain = null;
  let proNoiseBuf = null;
  let proRoomAmbience = 0.28;
  let proHumanizeOn = true;
  let proFillCountdownSteps = 0;
  let proActiveFillType = null;

  function buildShortRoomImpulse(ctx, seconds = 0.65, decay = 2.8) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const imp = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const ch = imp.getChannelData(c);
      for (let i = 0; i < len; i++) {
        const env = Math.pow(1 - i / len, decay);
        ch[i] = (Math.random() * 2 - 1) * env * 0.45;
      }
    }
    return imp;
  }

  function ensureProDrumGraph() {
    const ctx = ensureAudioContext();
    if (!ctx) return null;
    if (!proDrumBus || proDrumBus.context !== ctx) {
      proDrumBus = ctx.createGain();
      proDrumBus.gain.value = 1.0;

      // Compressor de cola (Bus Glue) — faz a bateria soar coesa e profissional!
      proDrumComp = ctx.createDynamicsCompressor();
      proDrumComp.threshold.value = -14;
      proDrumComp.knee.value = 12;
      proDrumComp.ratio.value = 3.5;
      proDrumComp.attack.value = 0.005;
      proDrumComp.release.value = 0.12;

      proDrumReverb = ctx.createConvolver();
      proDrumReverb.buffer = buildShortRoomImpulse(ctx, 0.72, 2.9);

      proDrumReverbGain = ctx.createGain();
      proDrumReverbGain.gain.value = proRoomAmbience;

      proDrumBus.connect(proDrumComp);
      proDrumComp.connect(ctx.destination);
      proDrumReverb.connect(proDrumReverbGain);
      proDrumReverbGain.connect(proDrumComp);

      const nLen = Math.floor(ctx.sampleRate * 1.5);
      proNoiseBuf = ctx.createBuffer(1, nLen, ctx.sampleRate);
      const nd = proNoiseBuf.getChannelData(0);
      for (let i = 0; i < nLen; i++) nd[i] = Math.random() * 2 - 1;
    }
    return ctx;
  }

  function routeOut(node, sendReverbAmt = 0) {
    node.connect(proDrumBus);
    if (sendReverbAmt > 0 && proDrumReverb && vsAudioCtx) {
      const s = vsAudioCtx.createGain();
      s.gain.value = sendReverbAmt;
      node.connect(s);
      s.connect(proDrumReverb);
    }
  }

  // Sobrescreve playGDrumPiece com síntese acústica multicamada (ou sample real do Drive)
  window.playGDrumPiece = function (piece, accent = 1.0) {
    const ctx = ensureProDrumGraph();
    if (!ctx) return;

    const st = getAllGDrumStyles().find(x => x.id === gdrumActiveStyleId);
    const hum = proHumanizeOn ? (0.92 + Math.random() * 0.16) : 1.0;
    const vol = Math.max(0.05, Math.min(1.4, gdrumMasterVol * accent * hum));

    // Se o estilo do Drive tem sample real para esta peça, toca o sample com reverb de sala!
    if (st && st.slots && st.slots[piece] && gdrumDecodedBuffers[st.slots[piece].audioRef]) {
      const src = ctx.createBufferSource();
      src.buffer = gdrumDecodedBuffers[st.slots[piece].audioRef];
      const g = ctx.createGain();
      g.gain.value = vol;
      src.connect(g);
      routeOut(g, piece === "kick" ? 0.08 : 0.25);
      src.start(0);
      return;
    }

    const now = ctx.currentTime;

    if (piece === "kick") {
      // Camada 1: Sub-corpo profundo (115Hz -> 44Hz)
      const osc = ctx.createOscillator();
      const gBody = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(128, now);
      osc.frequency.exponentialRampToValueAtTime(45, now + 0.065);
      osc.frequency.exponentialRampToValueAtTime(34, now + 0.26);
      gBody.gain.setValueAtTime(vol * 1.15, now);
      gBody.gain.exponentialRampToValueAtTime(0.001, now + 0.30);
      osc.connect(gBody);
      routeOut(gBody, 0.06);
      osc.start(now); osc.stop(now + 0.31);

      // Camada 2: Ataque do batedor (Beater Click curto em 2.4kHz)
      const clickSrc = ctx.createBufferSource();
      clickSrc.buffer = proNoiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass"; bp.frequency.value = 2400; bp.Q.value = 1.6;
      const gClick = ctx.createGain();
      gClick.gain.setValueAtTime(vol * 0.32, now);
      gClick.gain.exponentialRampToValueAtTime(0.001, now + 0.018);
      clickSrc.connect(bp); bp.connect(gClick);
      routeOut(gClick, 0.05);
      clickSrc.start(now); clickSrc.stop(now + 0.022);

    } else if (piece === "snare" || piece === "ghostSnare") {
      const isGhost = (piece === "ghostSnare");
      const v = isGhost ? vol * 0.32 : vol;
      // Camada 1: Casco da caixa (dois modos ressonantes 195Hz + 330Hz)
      [195, 335].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, now);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.72, now + 0.09);
        g.gain.setValueAtTime(v * (idx === 0 ? 0.48 : 0.22), now);
        g.gain.exponentialRampToValueAtTime(0.001, now + (isGhost ? 0.08 : 0.14));
        osc.connect(g);
        routeOut(g, 0.28);
        osc.start(now); osc.stop(now + 0.15);
      });
      // Camada 2: Esteira metálica da caixa (bandpass 1.8kHz + highpass 3.5kHz)
      const nSrc = ctx.createBufferSource();
      nSrc.buffer = proNoiseBuf;
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass"; hp.frequency.value = 1400;
      const pk = ctx.createBiquadFilter();
      pk.type = "peaking"; pk.frequency.value = 3800; pk.gain.value = 4.5;
      const gN = ctx.createGain();
      gN.gain.setValueAtTime(v * 0.62, now);
      gN.gain.exponentialRampToValueAtTime(0.001, now + (isGhost ? 0.09 : 0.21));
      nSrc.connect(hp); hp.connect(pk); pk.connect(gN);
      routeOut(gN, isGhost ? 0.18 : 0.42);
      nSrc.start(now); nSrc.stop(now + 0.22);

    } else if (piece === "tom" || piece === "tomHigh" || piece === "tomFloor") {
      const startF = piece === "tomHigh" ? 185 : (piece === "tomFloor" ? 96 : 138);
      const endF = startF * 0.56;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(startF, now);
      osc.frequency.exponentialRampToValueAtTime(endF, now + 0.22);
      g.gain.setValueAtTime(vol * 0.78, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(g);
      routeOut(g, 0.30);
      osc.start(now); osc.stop(now + 0.29);

    } else if (piece === "hat" || piece === "openHat" || piece === "acabamento" || piece === "final") {
      const isCrash = (piece === "acabamento" || piece === "final");
      const dur = isCrash ? 1.55 : (piece === "openHat" ? 0.34 : 0.055);
      // Mistura de ruído filtrado + parciais metálicos inarmônicos (som real de bronze/prato!)
      const nSrc = ctx.createBufferSource();
      nSrc.buffer = proNoiseBuf;
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass"; hp.frequency.value = isCrash ? 3400 : 7200;
      const g = ctx.createGain();
      g.gain.setValueAtTime(vol * (isCrash ? 0.46 : 0.24), now);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      nSrc.connect(hp); hp.connect(g);
      routeOut(g, isCrash ? 0.55 : 0.14);
      nSrc.start(now); nSrc.stop(now + dur + 0.02);

      // Parciais metálicos discretos
      const freqs = isCrash ? [420, 610, 890, 1240] : [800, 1180, 1520];
      freqs.forEach(f => {
        const osc = ctx.createOscillator();
        const og = ctx.createGain();
        osc.type = "square";
        osc.frequency.value = f;
        const bp = ctx.createBiquadFilter();
        bp.type = "highpass"; bp.frequency.value = isCrash ? 3800 : 6800;
        og.gain.setValueAtTime(vol * (isCrash ? 0.055 : 0.03), now);
        og.gain.exponentialRampToValueAtTime(0.0005, now + dur * 0.85);
        osc.connect(bp); bp.connect(og);
        routeOut(og, isCrash ? 0.35 : 0.1);
        osc.start(now); osc.stop(now + dur);
      });
    }
  };

  // Viradas sincronizadas ao fim do compasso + ghost notes naturais no groove!
  window.triggerGDrumPad = function (padKey) {
    if (padKey === "var1" || padKey === "var2" || padKey === "var3") {
      gdrumActiveVar = padKey;
      updateGDrumPadsVisual();
      if (!gdrumIsPlaying) toggleGDrumMasterPlay();
      else startOrSwitchDriveLoop(padKey);
      return;
    }
    if (padKey === "fill1" || padKey === "fill2" || padKey === "fill3") {
      gdrumQueuedFill = padKey;
      proActiveFillType = padKey;
      const qLbl = document.getElementById("gdrum-queued-lbl");
      if (qLbl) qLbl.textContent = `${padKey.toUpperCase()} (no fim do compasso)`;
      if (!gdrumIsPlaying) {
        // Se estiver parado, faz a virada curta na hora e inicia!
        playGDrumPiece("snare", 0.9);
        setTimeout(() => playGDrumPiece("tomHigh", 0.95), 110);
        setTimeout(() => playGDrumPiece("tomFloor", 1.0), 220);
        setTimeout(() => toggleGDrumMasterPlay(), 340);
      }
      return;
    }
    if (padKey === "acabamento") { playGDrumPiece("kick", 1.15); playGDrumPiece("acabamento", 1.05); return; }
    if (padKey === "parada") { playGDrumPiece("kick", 1.15); playGDrumPiece("acabamento", 0.9); if (gdrumIsPlaying) toggleGDrumMasterPlay(); return; }
    if (padKey === "final") {
      playGDrumPiece("snare", 1.05);
      setTimeout(() => { playGDrumPiece("kick", 1.25); playGDrumPiece("final", 1.2); if (gdrumIsPlaying) toggleGDrumMasterPlay(); }, 160);
    }
  };

  window.startGDrumEngineTimer = function () {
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
        // Dispara virada sincronizada nos últimos 4 steps do compasso!
        const inFillZone = proActiveFillType && (stepIdx >= totalSteps - 4);
        if (inFillZone) {
          const fillPos = stepIdx - (totalSteps - 4); // 0, 1, 2, 3
          if (proActiveFillType === "fill1") {
            if (fillPos === 0) playGDrumPiece("snare", 0.85);
            if (fillPos === 2) playGDrumPiece("snare", 1.0);
            if (fillPos === 3) playGDrumPiece("tomFloor", 1.05);
          } else if (proActiveFillType === "fill2") {
            const seq = ["snare", "tomHigh", "tom", "tomFloor"];
            playGDrumPiece(seq[fillPos], 0.9 + fillPos * 0.08);
          } else {
            // fill3 crescente
            playGDrumPiece("kick", 0.85);
            playGDrumPiece(fillPos < 2 ? "snare" : "tomFloor", 0.85 + fillPos * 0.12);
          }
          if (stepIdx === totalSteps - 1) {
            // Promove variação se for fill2/fill3
            if (proActiveFillType === "fill2" && gdrumActiveVar === "var1") { gdrumActiveVar = "var2"; updateGDrumPadsVisual(); }
            else if (proActiveFillType === "fill3") { gdrumActiveVar = "var3"; updateGDrumPadsVisual(); }
          }
        } else {
          // Tempo 1 logo após uma virada: Crash + Kick forte!
          if (stepIdx === 0 && proActiveFillType) {
            playGDrumPiece("acabamento", 1.05);
            proActiveFillType = null;
            gdrumQueuedFill = null;
            const qLbl = document.getElementById("gdrum-queued-lbl");
            if (qLbl) qLbl.textContent = "-";
          }
          if (pat.kick[stepIdx]) playGDrumPiece("kick", stepIdx === 0 ? 1.15 : 0.92);
          if (pat.snare[stepIdx]) playGDrumPiece("snare", 1.0);
          else if (gdrumActiveVar !== "var1" && (stepIdx === 7 || stepIdx === 15) && Math.random() < 0.55) {
            playGDrumPiece("ghostSnare", 0.75);
          }
          if (pat.openHat && pat.openHat[stepIdx]) playGDrumPiece("openHat", 0.85);
          else if (pat.hat[stepIdx]) playGDrumPiece("hat", stepIdx % 4 === 0 ? 0.92 : (stepIdx % 2 === 0 ? 0.75 : 0.52));
        }
      }
      gdrumCurrentStep++;
    }, stepMs);
  };

  // Controle de Reverb de Sala & Humanize na aba gDrum
  function injectGDrumProControls() {
    const volSlider = document.getElementById("gdrum-master-vol");
    if (!volSlider || document.getElementById("gdrum-pro-room-wrap")) return;
    const bar = document.createElement("div");
    bar.id = "gdrum-pro-room-wrap";
    bar.className = "w-full flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-800 text-[11px]";
    bar.innerHTML = `
      <div class="flex items-center gap-2 flex-1 min-w-[160px]">
        <span class="text-amber-300 font-extrabold shrink-0">🏛️ Sala (Reverb):</span>
        <input type="range" min="0" max="75" value="28" oninput="window.doxaGdrumSetRoom(this.value)" class="flex-1 accent-amber-500" />
      </div>
      <label class="flex items-center gap-1.5 text-zinc-200 font-bold cursor-pointer">
        <input type="checkbox" checked onchange="window.doxaGdrumSetHumanize(this.checked)" class="w-3.5 h-3.5 accent-amber-500" />
        <span>Humanize + Ghost Notes</span>
      </label>`;
    volSlider.closest("div.pt-3")?.appendChild(bar);
  }

  window.doxaGdrumSetRoom = function (val) {
    proRoomAmbience = Math.max(0, Math.min(0.75, Number(val) / 100));
    if (proDrumReverbGain && vsAudioCtx) {
      proDrumReverbGain.gain.setTargetAtTime(proRoomAmbience, vsAudioCtx.currentTime, 0.05);
    }
  };
  window.doxaGdrumSetHumanize = function (on) { proHumanizeOn = !!on; };

  const _origInitGDrum = window.initGDrumTab;
  window.initGDrumTab = async function () {
    if (typeof _origInitGDrum === "function") await _origInitGDrum();
    injectGDrumProControls();
    const lbl = document.getElementById("gdrum-engine-mode-lbl");
    if (lbl) lbl.textContent = "Acústico Pro + Sala";
  };
})();
