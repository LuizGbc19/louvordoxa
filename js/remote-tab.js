
// ============================================================================
// DOXA v6.2.0 — ABA INTEGRADA 'REAPER REMOTE' DENTRO DO APP DOXA
// Unifica no mesmo lugar: Controle do REAPER + Cifras .TXT do DOXA + Regiões
// Guiando a Cifra + Troca Automática de Timbres (USB-MIDI Program Change)!
// ============================================================================
let rtabBaseUrl = "";
let rtabConnected = false;
let rtabPollingTimer = null;
let rtabPollTick = 0;
let rtabMode = "NATIVE"; // "NATIVE" | "IFRAME"
let rtabPinned = true;
let rtabCollapsed = {};
let rtabTpMode = "chords"; // "chords" | "lyrics"
let rtabPlayState = 0, rtabPlayPos = 0, rtabRepeatState = 0;
let rtabRegions = [], rtabTracks = [], rtabTabs = [];
let rtabLastTrackSig = "";
let rtabDraggingTrackId = null;
let rtabLastVolSentAt = 0;
let rtabVoiceOnlyActive = false;
let rtabSavedMuteState = null;

// Estado da cifra no Remote Integrado
let rtabActiveSongTitle = "";
let rtabActiveSongObj = null;
let rtabChordRawTxt = "";
let rtabChordLuaTxt = "";
let rtabChordShift = 0;
let rtabChordFontSize = 14;
let rtabChordScrollTimer = null;
let rtabFollowRegion = true;
let rtabLastGuidedRgnKey = "";
let rtabAutoSendMidiPc = true;

const RTAB_UNITY_SLIDER = 708;

function loadRemoteTabPrefs() {
  try {
    rtabBaseUrl = (localStorage.getItem("doxa_reaper_remote_url") || "").trim().replace(/\/+$/, "");
    const p = localStorage.getItem("doxa_rtab_pin");
    if (p !== null) rtabPinned = (p === "1");
    const c = localStorage.getItem("doxa_rtab_collapsed");
    if (c) rtabCollapsed = JSON.parse(c) || {};
    const pc = localStorage.getItem("doxa_rtab_auto_pc");
    if (pc !== null) rtabAutoSendMidiPc = (pc === "1");
  } catch (e) {}
}

function saveRemoteTabUrlAndConnect() {
  const inp = document.getElementById("rtab-url-input");
  if (!inp) return;
  let val = inp.value.trim().replace(/\/+$/, "");
  if (val && !/^https?:\/\//i.test(val)) val = "http://" + val;
  // Remove /doxa_reaper_remote.html caso o usuário cole o link completo do remote
  val = val.replace(/\/doxa_reaper_remote\.html.*$/i, "");
  rtabBaseUrl = val;
  inp.value = rtabBaseUrl;
  try { localStorage.setItem("doxa_reaper_remote_url", rtabBaseUrl); } catch (e) {}

  if (!rtabBaseUrl) {
    stopRemoteTabPolling();
    updateRemoteTabConnUi(false, "Cole o link do REAPER");
    return;
  }

  if (rtabMode === "IFRAME") {
    loadRemoteTabIframe();
  } else {
    startRemoteTabPolling();
  }
}

function setRemoteTabViewMode(mode) {
  rtabMode = mode;
  document.getElementById("rtab-mode-native-btn")?.classList.toggle("active", mode === "NATIVE");
  document.getElementById("rtab-mode-iframe-btn")?.classList.toggle("active", mode === "IFRAME");
  document.getElementById("rtab-native-wrap")?.classList.toggle("hidden", mode !== "NATIVE");
  document.getElementById("rtab-iframe-wrap")?.classList.toggle("hidden", mode !== "IFRAME");

  if (mode === "IFRAME") {
    stopRemoteTabPolling();
    loadRemoteTabIframe();
  } else if (rtabBaseUrl) {
    startRemoteTabPolling();
  }
}

function loadRemoteTabIframe() {
  const iframe = document.getElementById("rtab-iframe-el");
  if (!iframe || !rtabBaseUrl) return;
  iframe.src = `${rtabBaseUrl}/doxa_reaper_remote.html`;
}

function openRemoteExternalLink() {
  if (!rtabBaseUrl) { alert("Cole o endereço do REAPER primeiro (ex: http://192.168.0.15:8080)."); return; }
  window.open(`${rtabBaseUrl}/doxa_reaper_remote.html`, "_blank");
}

function updateRemoteTabConnUi(ok, labelTxt, isMixedContentHint = false) {
  rtabConnected = ok;
  const dot = document.getElementById("rtab-conn-dot");
  const txt = document.getElementById("rtab-conn-text");
  const warn = document.getElementById("rtab-mixed-warning");
  if (dot) dot.className = "w-2.5 h-2.5 rounded-full inline-block " + (ok ? "bg-amber-400" : "bg-zinc-600");
  if (txt) txt.textContent = labelTxt;
  if (warn) warn.classList.toggle("hidden", !isMixedContentHint);
}

function rtabSendCmd(cmd, refreshAfter = true) {
  if (!rtabBaseUrl) return;
  fetch(`${rtabBaseUrl}/_/${cmd}`, { cache: "no-store" })
    .then(() => { if (refreshAfter) setTimeout(rtabRefreshAll, 90); })
    .catch(() => {});
}

function rtabFmtTime(sec) {
  if (!sec || sec < 0) return "00:00";
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
}

function rtabVolToDb(v) {
  if (v <= 0.00001) return "-∞ dB";
  const db = 20 * Math.log10(v);
  return (db > 0 ? "+" : "") + db.toFixed(1) + " dB";
}

function rtabVolToSlider(v) {
  if (!v || v <= 0) return 0;
  return Math.min(1000, Math.max(0, Math.round(Math.pow(v, 0.25) * RTAB_UNITY_SLIDER)));
}

function rtabSliderToVol(s) {
  const num = parseFloat(s) || 0;
  return num <= 0 ? 0 : Math.pow(num / RTAB_UNITY_SLIDER, 4);
}

let rtabConsecErrors = 0;

function rtabRefreshAll() {
  if (!rtabBaseUrl) return;
  fetch(`${rtabBaseUrl}/_/TRANSPORT;TRACK;REGION;GET/EXTSTATE/DOXA_PLAYLIST/TABS;GET/EXTSTATE/DOXA_PLAYLIST/LYRICS;GET/EXTSTATE/DOXA_PLAYLIST/FADEOUT_STATE;GET/EXTSTATE/DOXA_PLAYLIST/CHORD_TXT`, { cache: "no-store" })
    .then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); })
    .then(txt => { rtabConsecErrors = 0; try { rtabParseResponse(txt); } catch (e) { console.error(e); } })
    .catch(() => {
      rtabConsecErrors++;
      if (rtabConsecErrors >= 3) {
        const mixed = (window.location.protocol === "https:" && rtabBaseUrl.startsWith("http://"));
        updateRemoteTabConnUi(false, "Desconectado", mixed);
      }
    });
}

function startRemoteTabPolling() {
  stopRemoteTabPolling();
  if (!rtabBaseUrl) return;
  rtabConsecErrors = 0;
  rtabRefreshAll();
  const loop = () => {
    const view = document.getElementById("view-remote");
    if (!view || view.classList.contains("hidden") || rtabMode !== "NATIVE" || !rtabBaseUrl) {
      rtabPollingTimer = null;
      return;
    }
    rtabPollTick++;
    const req = (rtabPollTick % 5 === 1)
      ? "/_/TRANSPORT;TRACK;REGION;GET/EXTSTATE/DOXA_PLAYLIST/TABS;GET/EXTSTATE/DOXA_PLAYLIST/LYRICS;GET/EXTSTATE/DOXA_PLAYLIST/FADEOUT_STATE;GET/EXTSTATE/DOXA_PLAYLIST/CHORD_TXT"
      : "/_/TRANSPORT;TRACK;GET/EXTSTATE/DOXA_PLAYLIST/LYRICS;GET/EXTSTATE/DOXA_PLAYLIST/FADEOUT_STATE";
    fetch(rtabBaseUrl + req, { cache: "no-store" })
      .then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); })
      .then(txt => { rtabConsecErrors = 0; try { rtabParseResponse(txt); } catch (e) { console.error(e); } })
      .catch(() => {
        rtabConsecErrors++;
        if (rtabConsecErrors >= 3) {
          const mixed = (window.location.protocol === "https:" && rtabBaseUrl.startsWith("http://"));
          updateRemoteTabConnUi(false, "Desconectado", mixed);
        }
      })
      .finally(() => {
        rtabPollingTimer = setTimeout(loop, 320);
      });
  };
  rtabPollingTimer = setTimeout(loop, 350);
}

function stopRemoteTabPolling() {
  if (rtabPollingTimer) { clearTimeout(rtabPollingTimer); rtabPollingTimer = null; }
}

function rtabParseResponse(text) {
  const lines = text.split("\n");
  const newTracks = [], newRegions = [];
  let gotTracks = false, gotRegions = false, gotTabs = false;

  lines.forEach(line => {
    const p = line.split("\t");
    if (p[0] === "TRANSPORT") {
      rtabPlayState = parseInt(p[1], 10) || 0;
      rtabPlayPos = parseFloat(p[2]) || 0;
      rtabRepeatState = parseInt(p[3], 10) || 0;
      const beatStr = p[4] || "1.1";
      const timeEl = document.getElementById("rtab-time-pos");
      const beatEl = document.getElementById("rtab-beat-pos");
      if (timeEl) timeEl.textContent = rtabFmtTime(rtabPlayPos);
      if (beatEl) beatEl.textContent = "Comp. " + beatStr.split(".").slice(0, 2).join(".");
      const isPlaying = (rtabPlayState & 1) !== 0;
      const isPaused = (rtabPlayState & 2) !== 0;
      updateRemoteTabConnUi(true, isPlaying ? "TOCANDO" : (isPaused ? "PAUSADO" : "CONECTADO"), false);
      const bRep = document.getElementById("rtab-btn-repeat");
      if (bRep) bRep.textContent = rtabRepeatState ? "⟳ LOOP: ON" : "⟳ LOOP";
    } else if (p[0] === "TRACK") {
      gotTracks = true;
      newTracks.push({
        id: parseInt(p[1], 10) || 0,
        name: p[2] || ("Track " + p[1]),
        flags: parseInt(p[3], 10) || 0,
        vol: parseFloat(p[4]) || 0,
        pan: parseFloat(p[5]) || 0
      });
    } else if (p[0] === "REGION") {
      gotRegions = true;
      newRegions.push({
        name: p[1] || ("Região " + p[2]),
        id: parseInt(p[2], 10) || 0,
        start: parseFloat(p[3]) || 0,
        end: parseFloat(p[4]) || 0
      });
    } else if (p[0] === "EXTSTATE" && p[1] === "DOXA_PLAYLIST" && p[2] === "FADEOUT_STATE") {
      const fading = (p[3] || "").trim() === "1";
      const bf = document.getElementById("rtab-btn-fadeout");
      if (bf) bf.textContent = fading ? "↘ FADING..." : "↘ FADE 5s";
    } else if (p[0] === "EXTSTATE" && p[1] === "DOXA_PLAYLIST" && p[2] === "CHORD_TXT") {
      const rawC = (p[3] || "").replace(/\\n/g, "\n");
      if (rawC && rawC !== rtabChordLuaTxt) {
        rtabChordLuaTxt = rawC;
        if (!rtabChordRawTxt) {
          rtabChordRawTxt = rawC;
          rtabRenderChordViewer();
        }
      }
    } else if (p[0] === "EXTSTATE" && p[1] === "DOXA_PLAYLIST" && p[2] === "LYRICS") {
      const parts = (p[3] || "").split("|||");
      const cur = (parts[0] || "").replace(/\\n/g, "\n").trim();
      const nxt = (parts[1] || "").replace(/\\n/g, "\n").trim();
      const elC = document.getElementById("rtab-lyrics-cur");
      const elN = document.getElementById("rtab-lyrics-next");
      if (elC) elC.textContent = cur || (nxt ? "— (Aguardando entrada) —" : 'Sem letra na track "Lyrics"');
      if (elN) { elN.textContent = nxt ? ("Próxima: " + nxt) : ""; elN.style.display = nxt ? "block" : "none"; }
    } else if (p[0] === "EXTSTATE" && p[1] === "DOXA_PLAYLIST" && p[2] === "TABS") {
      gotTabs = true;
      const raw = (p[3] || "").trim();
      rtabTabs = raw ? raw.split("|").map(item => {
        const pp = item.split(":");
        return { idx: parseInt(pp[0], 10) || 0, active: pp[1] === "1", name: pp.slice(2).join(":") || "Projeto" };
      }) : [];
    }
  });

  if (gotTracks) { rtabTracks = newTracks; rtabRenderQuickMutes(); rtabRenderMixer(); }
  if (gotRegions) { rtabRegions = newRegions.sort((a, b) => a.start - b.start); }
  if (gotTabs) { rtabRenderPlaylistTabs(); rtabCheckActiveSongChanged(); }
  rtabRenderRegions();
}

// Quando muda de música/aba no REAPER: puxa a Cifra .TXT direto do DOXA + dispara Patch MIDI USB!
async function rtabCheckActiveSongChanged() {
  const active = rtabTabs.find(t => t.active);
  const tabName = active ? active.name : "";
  if (!tabName || tabName === rtabActiveSongTitle) return;

  rtabActiveSongTitle = tabName;
  rtabChordShift = 0;
  rtabLastGuidedRgnKey = "";

  const cleanName = tabName.replace(/^VS_DOXA_/i, "").replace(/^\d+[\s\-_.]+/, "").trim();
  const matchedSong = findFullSongByName(cleanName) || songs.find(s => normalizeSongKey(s.musica).includes(normalizeSongKey(cleanName)) || normalizeSongKey(cleanName).includes(normalizeSongKey(s.musica)));
  rtabActiveSongObj = matchedSong || null;

  const titleBadge = document.getElementById("rtab-active-song-lbl");
  if (titleBadge) titleBadge.textContent = matchedSong ? `${matchedSong.musica} (${matchedSong.tom || "-"})` : cleanName;

  // 1. Dispara automaticamente o Patch MIDI USB (Program Change) se configurado!
  const patchSongName = matchedSong ? matchedSong.musica : cleanName;
  rtabUpdateMidiPatchBtn(patchSongName);
  if (rtabAutoSendMidiPc && typeof sendMidiProgramChangeForSong === "function") {
    sendMidiProgramChangeForSong(patchSongName, true);
  }

  // 2. Carrega a cifra .TXT direto do catálogo/IndexedDB do DOXA (ou fallback do Lua)
  if (matchedSong) {
    const info = getResolvedSongDetails(matchedSong);
    const txt = await extractAndCacheSongChordText(info);
    rtabChordRawTxt = (txt && txt.trim()) ? decodeHtmlEntitiesClean(txt).replace(/\{\{C:|\}\}/g, "") : (rtabChordLuaTxt || "");
  } else {
    rtabChordRawTxt = rtabChordLuaTxt || "";
  }
  rtabRenderChordViewer();
}

function rtabUpdateMidiPatchBtn(songName) {
  const btn = document.getElementById("rtab-btn-midi-patch");
  if (!btn) return;
  const patch = (typeof getSongMidiPatch === "function") ? getSongMidiPatch(songName) : null;
  btn.textContent = patch ? `🎹 PC ${patch.pc}${patch.msb !== null ? ` (${patch.msb}/${patch.lsb ?? 0})` : ""}` : "🎹 Patch MIDI";
  btn.onclick = () => {
    if (!songName) return;
    if (patch && typeof sendMidiProgramChangeForSong === "function") sendMidiProgramChangeForSong(songName, false);
    else if (typeof openSongMidiPatchPrompt === "function") { openSongMidiPatchPrompt(songName); rtabUpdateMidiPatchBtn(songName); }
  };
  btn.oncontextmenu = (ev) => {
    ev.preventDefault();
    if (songName && typeof openSongMidiPatchPrompt === "function") { openSongMidiPatchPrompt(songName); rtabUpdateMidiPatchBtn(songName); }
  };
}

function rtabEditCurrentMidiPatch() {
  const name = rtabActiveSongObj ? rtabActiveSongObj.musica : rtabActiveSongTitle;
  if (!name || typeof openSongMidiPatchPrompt !== "function") return;
  openSongMidiPatchPrompt(name);
  rtabUpdateMidiPatchBtn(name);
}

function rtabNormalizeSecKey(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[\[\]():\-]/g, " ")
    .replace(/\b(2x|3x|4x|final|parte)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function rtabFormatChordHtml(raw, semi) {
  if (!raw) return 'Selecione uma música na Playlist do REAPER acima (ou na busca de cifra) para carregar a cifra .TXT automaticamente do catálogo do DOXA.';
  return raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n").map(line => {
    const esc = line.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    if (/^\s*(\[.*?\]|(?:intro|introducao|introdução|verso\s*\d*|primeira\s+parte|segunda\s+parte|terceira\s+parte|pré-refrão|pre-refrao|refrão|refrao|coro|ponte|bridge|instrumental|solo|interl[uú]dio|final)\s*:?)\s*$/i.test(esc)) {
      const cleanSec = esc.replace(/[\[\]]/g, "").trim();
      return `<span class="rtab-ch-sec inline-block text-amber-300 font-black uppercase bg-amber-500/15 border-l-2 border-amber-400 px-2 mt-2 rounded-r" data-sec-norm="${rtabNormalizeSecKey(cleanSec)}">${cleanSec}</span>`;
    }
    if (isChordLine(line)) {
      return esc.replace(/([A-G][#b]?(?:m|maj|min|dim|aug|sus|add|M|\+|°|º)?(?:2|4|5|6|7|9|11|13|M|\+|-)*?(?:\([#b+-]?\d+(?:\/[#b+-]?\d+)*\))?(?:\/[A-G][#b]?)?)(?=\s|$|[)\],/|-])/g, m => {
        if (!isMusicalChordToken(m)) return m;
        return `<strong class="text-red-500 font-black">${transposeChordToken(m, semi)}</strong>`;
      });
    }
    return esc;
  }).join("\n");
}

function rtabRenderChordViewer() {
  const lbl = document.getElementById("rtab-chord-shift-lbl");
  if (lbl) {
    const baseTom = rtabActiveSongObj ? (rtabActiveSongObj.tom || "") : "";
    lbl.textContent = baseTom ? transposeChordToken(baseTom, rtabChordShift) : (rtabChordShift === 0 ? "Orig." : ((rtabChordShift > 0 ? "+" : "") + rtabChordShift + "st"));
  }
  const box = document.getElementById("rtab-chord-viewer");
  if (box) {
    box.style.fontSize = rtabChordFontSize + "px";
    box.innerHTML = rtabFormatChordHtml(rtabChordRawTxt, rtabChordShift);
  }
}

function rtabShiftChordKey(delta) { rtabChordShift += delta; rtabRenderChordViewer(); }
function rtabChangeChordFont(delta) { rtabChordFontSize = Math.max(10, Math.min(28, rtabChordFontSize + delta)); rtabRenderChordViewer(); }

function rtabToggleFollowRegion() {
  rtabFollowRegion = !rtabFollowRegion;
  const b = document.getElementById("rtab-btn-follow-rgn");
  if (b) b.textContent = rtabFollowRegion ? "⚡ Região: ON" : "⚡ Região: OFF";
}

function rtabToggleAutoScroll() {
  const b = document.getElementById("rtab-btn-scroll");
  if (rtabChordScrollTimer) {
    clearInterval(rtabChordScrollTimer); rtabChordScrollTimer = null;
    if (b) b.textContent = "⇣ Scroll: OFF";
  } else {
    rtabChordScrollTimer = setInterval(() => {
      document.getElementById("rtab-chord-viewer")?.scrollBy({ top: 1, behavior: "auto" });
    }, 55);
    if (b) b.textContent = "⇣ Scroll: ON";
  }
}

function rtabSwitchTpTab(tab) {
  rtabTpMode = tab;
  const isChords = (tab === "chords");
  document.getElementById("rtab-tp-chords")?.classList.toggle("hidden", !isChords);
  document.getElementById("rtab-tp-lyrics")?.classList.toggle("hidden", isChords);
  document.getElementById("rtab-tptab-chords")?.classList.toggle("active", isChords);
  document.getElementById("rtab-tptab-lyrics")?.classList.toggle("active", !isChords);
  if (isChords) rtabRenderChordViewer();
}

function rtabGetCurrentRegionIdx() {
  if (!rtabRegions.length) return -1;
  for (let i = 0; i < rtabRegions.length; i++) {
    if (rtabPlayPos >= rtabRegions[i].start - 0.05 && rtabPlayPos <= rtabRegions[i].end + 0.05) return i;
  }
  for (let i = rtabRegions.length - 1; i >= 0; i--) {
    if (rtabPlayPos >= rtabRegions[i].start) return i;
  }
  return 0;
}

function rtabLoopCurrentRegion() {
  const idx = rtabGetCurrentRegionIdx();
  if (idx < 0 || !rtabRegions[idx]) { rtabSendCmd("SET/REPEAT/-1"); return; }
  const r = rtabRegions[idx];
  rtabSendCmd(`SET/EXTSTATE/DOXA_PLAYLIST/LOOP_RGN/${r.start.toFixed(4)}:${r.end.toFixed(4)}`, true);
}

function rtabJumpRelativeRegion(delta) {
  if (!rtabRegions.length) return;
  const target = Math.max(0, Math.min(rtabRegions.length - 1, rtabGetCurrentRegionIdx() + delta));
  rtabSendCmd("SET/POS/" + Number(rtabRegions[target].start).toFixed(4));
}

function rtabSyncChordToRegion(curIdx, regionName) {
  if (!rtabFollowRegion || rtabTpMode !== "chords" || !rtabChordRawTxt) return;
  const rKey = curIdx + ":" + regionName;
  if (rKey === rtabLastGuidedRgnKey) return;
  rtabLastGuidedRgnKey = rKey;

  const targetNorm = rtabNormalizeSecKey(regionName);
  if (!targetNorm) return;
  const hasExplicitNum = /\d+$/.test(targetNorm);
  const baseNorm = targetNorm.replace(/\s*\d+$/, "").trim();

  let occurrenceIdx = 0;
  for (let i = 0; i < curIdx; i++) {
    if (rtabRegions[i] && rtabNormalizeSecKey(rtabRegions[i].name).replace(/\s*\d+$/, "").trim() === baseNorm) {
      occurrenceIdx++;
    }
  }

  const box = document.getElementById("rtab-chord-viewer");
  if (!box) return;
  const secs = Array.from(box.querySelectorAll(".rtab-ch-sec"));
  if (!secs.length) return;
  secs.forEach(el => {
    el.style.background = "";
    el.style.color = "";
    el.style.borderLeftColor = "";
  });

  let match = null;
  if (hasExplicitNum) match = secs.find(el => (el.getAttribute("data-sec-norm") || "") === targetNorm);
  if (!match) {
    const numberedTarget = baseNorm + " " + (occurrenceIdx + 1);
    match = secs.find(el => (el.getAttribute("data-sec-norm") || "") === numberedTarget);
  }
  if (!match) {
    const baseMatches = secs.filter(el => {
      const sn = (el.getAttribute("data-sec-norm") || "").replace(/\s*\d+$/, "").trim();
      return sn && (sn === baseNorm || sn.includes(baseNorm) || baseNorm.includes(sn));
    });
    if (baseMatches.length > 0) match = baseMatches[Math.min(occurrenceIdx, baseMatches.length - 1)];
  }
  if (match) {
    match.style.background = "linear-gradient(135deg, #ebd189, #c9a449)";
    match.style.color = "#000000";
    match.style.borderLeftColor = "#ffffff";
    match.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

function rtabRenderPlaylistTabs() {
  const el = document.getElementById("rtab-playlist-tabs");
  const cnt = document.getElementById("rtab-tabs-count");
  if (!el) return;
  if (cnt) cnt.textContent = rtabTabs.length;
  if (!rtabTabs.length) {
    el.innerHTML = `<div class="text-xs text-slate-400">Abra os projetos no REAPER e rode o script <code>DOXA_Playlist_Sync.lua</code>.</div>`;
    return;
  }
  el.innerHTML = rtabTabs.map(t => `
    <button type="button" onclick="rtabSendCmd('${45000 + t.idx}')" class="px-3 py-2 rounded-xl border text-left text-xs font-bold flex items-center gap-2 transition ${t.active ? 'bg-amber-500 text-black border-white font-black' : 'bg-black border-slate-800 text-white hover:border-amber-500/40'}">
      <span class="w-5 h-5 rounded-md ${t.active ? 'bg-black/25 text-black' : 'bg-slate-800 text-amber-300'} flex items-center justify-center text-[10px] font-black shrink-0">${t.idx + 1}</span>
      <span class="truncate">${t.name}</span>
    </button>`).join("");
}

function rtabRenderRegions() {
  const cnt = document.getElementById("rtab-regions-count");
  if (cnt) cnt.textContent = rtabRegions.length;
  const curIdx = rtabGetCurrentRegionIdx();
  const prev = curIdx > 0 ? rtabRegions[curIdx - 1] : null;
  const cur = curIdx >= 0 ? rtabRegions[curIdx] : null;
  const next = (curIdx >= 0 && curIdx < rtabRegions.length - 1) ? rtabRegions[curIdx + 1] : null;

  const elP = document.getElementById("rtab-rgn-prev"), elC = document.getElementById("rtab-rgn-cur"), elN = document.getElementById("rtab-rgn-next");
  if (elP) elP.textContent = prev ? prev.name : "—";
  if (elC) elC.textContent = cur ? cur.name : "Sem regiões";
  if (elN) elN.textContent = next ? next.name : "—";

  const prog = document.getElementById("rtab-rgn-progress");
  if (prog) {
    const pct = (cur && cur.end > cur.start) ? Math.max(0, Math.min(100, ((rtabPlayPos - cur.start) / (cur.end - cur.start)) * 100)) : 0;
    prog.style.width = pct.toFixed(1) + "%";
  }

  const pills = document.getElementById("rtab-rgn-pills");
  if (pills) {
    pills.innerHTML = rtabRegions.map((r, i) => `
      <button type="button" onclick="rtabSendCmd('SET/POS/${Number(r.start).toFixed(4)}')" class="px-2.5 py-1.5 rounded-lg text-xs font-bold border ${i === curIdx ? 'bg-amber-500 text-black border-white font-black' : 'bg-black border-slate-800 text-slate-200'}">${r.name}</button>`).join("");
  }
  if (cur) rtabSyncChordToRegion(curIdx, cur.name);
}

function rtabToggleVoiceOnly() {
  const regs = rtabTracks.filter(t => t.id > 0);
  if (!regs.length) return;
  const keepClick = !!document.getElementById("rtab-chk-keep-click")?.checked;
  const btn = document.getElementById("rtab-btn-voice-only");
  if (!rtabVoiceOnlyActive) {
    rtabSavedMuteState = {};
    const cmds = regs.map(t => {
      rtabSavedMuteState[t.id] = (t.flags & 8) ? 1 : 0;
      const isVoc = /\b(vocals|vocal|backing|bgv|voz|vozes|coro|choir)\b/i.test(t.name);
      const isAuto = /(holyrics|midi|lyrics|letra)/i.test(t.name);
      const isClk = /\b(metronome|metronomo|click|guia|guide|cue)\b/i.test(t.name);
      return `SET/TRACK/${t.id}/MUTE/${(isVoc || isAuto || (keepClick && isClk)) ? 0 : 1}`;
    });
    rtabVoiceOnlyActive = true;
    if (btn) btn.textContent = "🔊 RESTAURAR BANDA";
    rtabSendCmd(cmds.join(";"));
  } else {
    const cmds = regs.map(t => `SET/TRACK/${t.id}/MUTE/${rtabSavedMuteState?.[t.id] ?? 0}`);
    rtabVoiceOnlyActive = false; rtabSavedMuteState = null;
    if (btn) btn.textContent = "🎤 SÓ VOZ (MUTAR BANDA)";
    rtabSendCmd(cmds.join(";"));
  }
}

function rtabRenderQuickMutes() {
  const el = document.getElementById("rtab-quick-mutes");
  if (!el) return;
  const targets = rtabTracks.filter(t => t.id > 0 && /^(BATERIA|INSTRUMENTOS COM TRASTES|TECLADOS|Metronome|Guia|Vocals|Background Vocals|Continuous Pad|Bass|Acoustic Guitars|Electric Guitars|Piano|Keys)$/i.test(t.name.trim()));
  el.innerHTML = targets.map(t => {
    const m = (t.flags & 8) !== 0;
    return `<button type="button" onclick="rtabSendCmd('SET/TRACK/${t.id}/MUTE/-1')" class="px-2.5 py-2 rounded-xl border text-[11px] font-extrabold uppercase ${m ? 'opacity-45 line-through bg-black border-slate-800 text-slate-400' : 'bg-black border-amber-500/40 text-white'}">${t.name}</button>`;
  }).join("");
}

function rtabBuildTrackRowHtml(t) {
  const isFolder = (t.flags & 1) !== 0;
  return `
    <div class="bg-black border border-slate-800 rounded-xl p-2.5 space-y-1.5 ${isFolder ? 'border-l-4 border-l-amber-400' : ''}">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="text-xs font-extrabold text-white truncate flex-1"><span class="text-amber-300 mr-1.5">${t.id === 0 ? "M" : t.id}</span>${isFolder ? "📁 " : ""}${t.name}</span>
        <div class="flex items-center gap-1">
          ${t.id > 0 ? `
            <button type="button" id="rtab-pL-${t.id}" onclick="rtabSendCmd('SET/TRACK/${t.id}/PAN/-1')" class="w-6 h-6 rounded text-[10px] font-black bg-slate-900 text-slate-400">L</button>
            <button type="button" id="rtab-pC-${t.id}" onclick="rtabSendCmd('SET/TRACK/${t.id}/PAN/0')" class="w-6 h-6 rounded text-[10px] font-black bg-slate-900 text-slate-400">C</button>
            <button type="button" id="rtab-pR-${t.id}" onclick="rtabSendCmd('SET/TRACK/${t.id}/PAN/1')" class="w-6 h-6 rounded text-[10px] font-black bg-slate-900 text-slate-400">R</button>
            <button type="button" id="rtab-s-${t.id}" onclick="rtabSendCmd('SET/TRACK/${t.id}/SOLO/-1')" class="px-2 h-6 rounded text-[10px] font-black bg-slate-900 text-slate-400">S</button>
          ` : ""}
          <button type="button" id="rtab-m-${t.id}" onclick="rtabSendCmd('SET/TRACK/${t.id}/MUTE/-1')" class="px-2 h-6 rounded text-[10px] font-black bg-slate-900 text-slate-400">M</button>
        </div>
      </div>
      <div class="flex items-center gap-2">
        <input type="range" id="rtab-v-${t.id}" min="0" max="1000" value="${rtabVolToSlider(t.vol)}" class="flex-1 h-2 cursor-pointer"
          onpointerdown="rtabDraggingTrackId=${t.id}"
          oninput="rtabOnVolInput(${t.id}, this.value)"
          onchange="rtabOnVolEnd(${t.id}, this.value)" />
        <button type="button" id="rtab-db-${t.id}" onclick="rtabSendCmd('SET/TRACK/${t.id}/VOL/1.00000', true)" class="w-16 text-right font-mono text-[10px] font-bold text-amber-300 bg-slate-900 px-1.5 py-0.5 rounded">${rtabVolToDb(t.vol)}</button>
      </div>
    </div>`;
}

function rtabOnVolInput(id, val) {
  rtabDraggingTrackId = id;
  const v = rtabSliderToVol(val);
  const lbl = document.getElementById("rtab-db-" + id);
  if (lbl) lbl.textContent = rtabVolToDb(v);
  const now = Date.now();
  if (now - rtabLastVolSentAt >= 55) {
    rtabLastVolSentAt = now;
    rtabSendCmd(`SET/TRACK/${id}/VOL/${v.toFixed(5)}`, false);
  }
}

function rtabOnVolEnd(id, val) {
  rtabSendCmd(`SET/TRACK/${id}/VOL/${rtabSliderToVol(val).toFixed(5)}`, true);
  setTimeout(() => { if (rtabDraggingTrackId === id) rtabDraggingTrackId = null; }, 220);
}

function rtabRenderMixer() {
  const sig = rtabTracks.map(t => `${t.id}:${t.name}:${t.flags & 1}`).join("|");
  if (sig !== rtabLastTrackSig) {
    rtabLastTrackSig = sig;
    const box = document.getElementById("rtab-mixer-list");
    if (box) box.innerHTML = rtabTracks.map(rtabBuildTrackRowHtml).join("");
  }
  rtabTracks.forEach(t => {
    const m = (t.flags & 8) !== 0, s = (t.flags & 16) !== 0;
    const bm = document.getElementById("rtab-m-" + t.id);
    if (bm) bm.className = "px-2 h-6 rounded text-[10px] font-black " + (m ? "bg-amber-500 text-black" : "bg-slate-900 text-slate-400");
    if (t.id > 0) {
      const bs = document.getElementById("rtab-s-" + t.id);
      if (bs) bs.className = "px-2 h-6 rounded text-[10px] font-black " + (s ? "bg-amber-400 text-black" : "bg-slate-900 text-slate-400");
      ["L", "C", "R"].forEach(dir => {
        const bp = document.getElementById(`rtab-p${dir}-${t.id}`);
        if (!bp) return;
        const active = (dir === "L" && t.pan <= -0.5) || (dir === "C" && t.pan > -0.5 && t.pan < 0.5) || (dir === "R" && t.pan >= 0.5);
        bp.className = "w-6 h-6 rounded text-[10px] font-black " + (active ? "bg-amber-400 text-black" : "bg-slate-900 text-slate-400");
      });
    }
    if (rtabDraggingTrackId !== t.id) {
      const sl = document.getElementById("rtab-v-" + t.id);
      const db = document.getElementById("rtab-db-" + t.id);
      if (sl) sl.value = rtabVolToSlider(t.vol);
      if (db) db.textContent = rtabVolToDb(t.vol);
    }
  });
}

function rtabTogglePin() {
  rtabPinned = !rtabPinned;
  try { localStorage.setItem("doxa_rtab_pin", rtabPinned ? "1" : "0"); } catch (e) {}
  const card = document.getElementById("rtab-card-transport");
  const btn = document.getElementById("rtab-btn-pin");
  if (card) card.classList.toggle("sticky", rtabPinned);
  if (card) card.classList.toggle("top-[60px]", rtabPinned);
  if (card) card.classList.toggle("z-20", rtabPinned);
  if (btn) btn.textContent = rtabPinned ? "📌 Fixo" : "📌 Solto";
}

function rtabToggleCollapse(key) {
  rtabCollapsed[key] = !rtabCollapsed[key];
  try { localStorage.setItem("doxa_rtab_collapsed", JSON.stringify(rtabCollapsed)); } catch (e) {}
  const body = document.getElementById("rtab-body-" + key);
  const btn = document.getElementById("rtab-colbtn-" + key);
  const isCol = !!rtabCollapsed[key];
  if (body) body.classList.toggle("hidden", isCol);
  if (btn) btn.textContent = isCol ? "▸" : "▾";
}

function ensureRemoteTabDomAndNav() {
  loadRemoteTabPrefs();
  const mainEl = document.querySelector("main");
  if (mainEl && !document.getElementById("view-remote")) {
    const sec = document.createElement("section");
    sec.id = "view-remote";
    sec.className = "hidden space-y-3.5 pb-20";
    sec.innerHTML = `
      <!-- BARRA DE CONEXÃO DO REAPER -->
      <div class="bg-slate-900 border border-amber-500/40 rounded-2xl p-3.5 space-y-2.5 shadow-xl">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2.5">
            <div class="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-300 text-base shrink-0">
              <i class="fa-solid fa-tablet-screen-button"></i>
            </div>
            <div>
              <h2 class="text-sm sm:text-base font-black text-white leading-tight">REAPER Remote Integrado (VS + Cifras + Timbres MIDI)</h2>
              <span class="text-[11px] text-slate-400">Cole o link do REAPER Web Control para controlar tudo sem sair do DOXA</span>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <span class="px-2.5 py-1 rounded-full bg-black border border-amber-500/40 text-[11px] font-extrabold text-amber-300 flex items-center gap-1.5">
              <span id="rtab-conn-dot" class="w-2.5 h-2.5 rounded-full bg-zinc-600 inline-block"></span>
              <span id="rtab-conn-text">Desconectado</span>
            </span>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <input type="url" id="rtab-url-input" value="${rtabBaseUrl}" placeholder="Cole o link do REAPER (ex: http://192.168.0.15:8080)" class="flex-1 min-w-[200px] px-3 py-2 bg-black border border-slate-700 rounded-xl text-xs text-white font-mono" />
          <button type="button" onclick="saveRemoteTabUrlAndConnect()" class="px-4 py-2 rounded-xl bg-amber-500 text-black text-xs font-black">Conectar</button>
          <div class="inline-flex bg-black border border-slate-700 rounded-xl p-0.5 gap-0.5">
            <button type="button" id="rtab-mode-native-btn" onclick="setRemoteTabViewMode('NATIVE')" class="doxa-chip active text-[10px] py-1 px-2.5">⚡ Unificado</button>
            <button type="button" id="rtab-mode-iframe-btn" onclick="setRemoteTabViewMode('IFRAME')" class="doxa-chip text-[10px] py-1 px-2.5">🌐 Iframe</button>
          </div>
          <button type="button" onclick="openRemoteExternalLink()" class="px-2.5 py-2 rounded-xl bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold" title="Abrir Remote em nova aba"><i class="fa-solid fa-up-right-from-square"></i></button>
        </div>

        <div id="rtab-mixed-warning" class="hidden p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-[11px] text-amber-200 space-y-1">
          <strong class="text-amber-300 block">⚠️ Bloqueio de navegador (HTTPS → HTTP local do REAPER):</strong>
          <span>Como o DOXA está em <code>https://</code> e o REAPER usa <code>http://</code> na rede local, libere 1 única vez no navegador: toque no ícone de <strong>Cadeado / Ajustes</strong> na barra de endereço → <strong>Configurações do site</strong> → <strong>Conteúdo não seguro</strong> → <strong>Permitir</strong>, e clique em <strong>Conectar</strong> novamente.</span>
        </div>
      </div>

      <!-- MODO IFRAME ALTERNATIVO -->
      <div id="rtab-iframe-wrap" class="hidden bg-black border border-amber-500/40 rounded-2xl overflow-hidden shadow-xl">
        <iframe id="rtab-iframe-el" src="" class="w-full h-[76vh] border-0 bg-black"></iframe>
      </div>

      <!-- MODO NATIVO UNIFICADO (CONTROLE REAPER + CIFRA DOXA + PATCH MIDI USB) -->
      <div id="rtab-native-wrap" class="space-y-3.5">
        <!-- 1. TRANSPORTE FIXÁVEL -->
        <div id="rtab-card-transport" class="bg-slate-900 border border-amber-500/50 rounded-2xl p-3.5 space-y-2.5 shadow-2xl ${rtabPinned ? 'sticky top-[60px] z-20' : ''}">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <span class="text-[11px] font-black uppercase tracking-wider text-amber-300">Transporte Ao Vivo</span>
              <button type="button" id="rtab-btn-pin" onclick="rtabTogglePin()" class="px-2 py-0.5 rounded-lg bg-black border border-amber-500/40 text-[10px] font-bold text-amber-300">${rtabPinned ? '📌 Fixo' : '📌 Solto'}</button>
              <span id="rtab-active-song-lbl" class="text-xs font-extrabold text-white truncate max-w-[200px] sm:max-w-xs"></span>
            </div>
            <div class="flex items-center gap-2">
              <span id="rtab-beat-pos" class="px-2 py-0.5 rounded bg-black border border-amber-500/30 font-mono text-xs font-bold text-amber-300">Comp. 1.1</span>
              <span id="rtab-time-pos" class="font-mono text-lg font-black text-white">00:00</span>
            </div>
          </div>
          <div class="grid grid-cols-3 sm:grid-cols-7 gap-1.5">
            <button type="button" onclick="rtabSendCmd('1007')" class="py-2.5 rounded-xl bg-amber-500 text-black text-xs font-black">▶ PLAY</button>
            <button type="button" onclick="rtabSendCmd('1008')" class="py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs font-extrabold">❚❚ PAUSE</button>
            <button type="button" onclick="rtabSendCmd('1016')" class="py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs font-extrabold">■ STOP</button>
            <button type="button" id="rtab-btn-fadeout" onclick="rtabSendCmd('SET/EXTSTATE/DOXA_PLAYLIST/FADEOUT/5', true)" class="py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-amber-300 text-xs font-extrabold">↘ FADE 5s</button>
            <button type="button" onclick="rtabSendCmd('40042')" class="py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs font-bold">|◀ INÍCIO</button>
            <button type="button" id="rtab-btn-repeat" onclick="rtabSendCmd('SET/REPEAT/-1')" class="py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs font-bold">⟳ LOOP</button>
            <button type="button" onclick="rtabLoopCurrentRegion()" class="py-2.5 rounded-xl bg-slate-800 border border-amber-500/40 text-amber-300 text-xs font-extrabold col-span-3 sm:col-span-1">⟳ LOOP RGN</button>
          </div>
        </div>

        <!-- 2. TELEPROMPTER UNIFICADO (CIFRA .TXT DO DOXA + LETRA LYRICS + PATCH MIDI USB) -->
        <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 space-y-2.5 shadow-lg">
          <div class="flex flex-wrap items-center justify-between gap-2 cursor-pointer" onclick="rtabToggleCollapse('tp')">
            <span class="text-xs font-black uppercase tracking-wider text-amber-300">Teleprompter — Cifra (.TXT DOXA) & Letra Ao Vivo</span>
            <div class="flex items-center gap-1.5 flex-wrap" onclick="event.stopPropagation()">
              <button type="button" id="rtab-tptab-chords" onclick="rtabSwitchTpTab('chords')" class="doxa-chip active text-[10px] py-1 px-2.5">🎸 Cifra .TXT</button>
              <button type="button" id="rtab-tptab-lyrics" onclick="rtabSwitchTpTab('lyrics')" class="doxa-chip text-[10px] py-1 px-2.5">🎤 Letra</button>
              <button type="button" id="rtab-btn-midi-patch" class="px-2.5 py-1 rounded-lg bg-black border border-amber-500/40 text-amber-300 text-[11px] font-extrabold" title="Enviar/Configurar Patch MIDI USB (clique direito para editar)">🎹 Patch MIDI</button>
              <button type="button" onclick="rtabEditCurrentMidiPatch()" class="px-2 py-1 rounded-lg bg-slate-800 text-slate-300 text-[10px]" title="Editar Patch MIDI">✏️</button>
              <button type="button" id="rtab-colbtn-tp" onclick="rtabToggleCollapse('tp')" class="w-7 h-7 rounded-lg bg-black border border-slate-700 text-amber-300 text-xs font-black">▾</button>
            </div>
          </div>
          <div id="rtab-body-tp" class="space-y-2">
            <div id="rtab-tp-chords" class="space-y-2">
              <div class="flex flex-wrap items-center justify-between gap-2 bg-black border border-slate-800 rounded-xl px-2.5 py-1.5">
                <div class="flex flex-wrap items-center gap-1.5">
                  <button type="button" onclick="rtabShiftChordKey(-1)" class="px-2 py-1 rounded bg-slate-800 text-white text-xs font-black">Tom -</button>
                  <span id="rtab-chord-shift-lbl" class="px-2 py-1 rounded bg-amber-500/20 text-amber-300 text-xs font-black">Orig.</span>
                  <button type="button" onclick="rtabShiftChordKey(1)" class="px-2 py-1 rounded bg-slate-800 text-white text-xs font-black">Tom +</button>
                  <button type="button" onclick="rtabChangeChordFont(-1)" class="px-2 py-1 rounded bg-slate-800 text-white text-xs font-bold">A-</button>
                  <button type="button" onclick="rtabChangeChordFont(1)" class="px-2 py-1 rounded bg-slate-800 text-white text-xs font-bold">A+</button>
                  <button type="button" id="rtab-btn-scroll" onclick="rtabToggleAutoScroll()" class="px-2 py-1 rounded bg-slate-800 text-slate-200 text-xs font-bold">⇣ Scroll: OFF</button>
                  <button type="button" id="rtab-btn-follow-rgn" onclick="rtabToggleFollowRegion()" class="px-2 py-1 rounded bg-slate-800 border border-amber-500/40 text-amber-300 text-xs font-bold">⚡ Região: ON</button>
                </div>
                <label class="flex items-center gap-1.5 text-[11px] text-slate-300 font-semibold cursor-pointer">
                  <input type="checkbox" ${rtabAutoSendMidiPc ? 'checked' : ''} onchange="rtabAutoSendMidiPc=this.checked;try{localStorage.setItem('doxa_rtab_auto_pc',this.checked?'1':'0')}catch(e){}" class="w-3.5 h-3.5" />
                  <span>Auto-Patch USB</span>
                </label>
              </div>
              <pre id="rtab-chord-viewer" class="bg-black border border-amber-500/30 rounded-xl p-4 max-h-[380px] overflow-y-auto custom-scroll font-mono text-sm leading-relaxed whitespace-pre-wrap text-slate-100 select-text">Conecte ao REAPER acima para carregar as cifras automaticamente.</pre>
            </div>
            <div id="rtab-tp-lyrics" class="hidden bg-black border border-amber-500/30 rounded-xl p-5 text-center space-y-2 min-h-[110px]">
              <div id="rtab-lyrics-cur" class="text-xl font-black text-white whitespace-pre-line">Aguardando letra da track "Lyrics"...</div>
              <div id="rtab-lyrics-next" class="text-xs text-slate-400 border-t border-slate-800 pt-2 whitespace-pre-line"></div>
            </div>
          </div>
        </div>


        <!-- 2B. CONTROLE RÁPIDO DO TELÃO (DOXA PROJEÇÃO) -->
        <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 space-y-2.5 shadow-lg">
          <div class="flex items-center justify-between cursor-pointer" onclick="rtabToggleCollapse('proj')">
            <span class="text-xs font-black uppercase tracking-wider text-amber-300">Projeção / Telão (DOXA)</span>
            <button type="button" id="rtab-colbtn-proj" onclick="event.stopPropagation();rtabToggleCollapse('proj')" class="w-7 h-7 rounded-lg bg-black border border-slate-700 text-amber-300 text-xs font-black">▾</button>
          </div>
          <div id="rtab-body-proj" class="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
            <button type="button" onclick="rtabSendCmd('SET/EXTSTATE/DOXA_PLAYLIST/PROJ_CMD/' + encodeURIComponent(Date.now()+':PREV'), false)" class="py-2 rounded-xl bg-black border border-slate-700 text-white text-xs font-bold">◀ Ant</button>
            <button type="button" onclick="rtabSendCmd('SET/EXTSTATE/DOXA_PLAYLIST/PROJ_CMD/' + encodeURIComponent(Date.now()+':NEXT'), false)" class="py-2 rounded-xl bg-amber-500 text-black text-xs font-black">▶ Próx</button>
            <button type="button" onclick="rtabSendCmd('SET/EXTSTATE/DOXA_PLAYLIST/PROJ_CMD/' + encodeURIComponent(Date.now()+':LOGO'), false)" class="py-2 rounded-xl bg-black border border-amber-500/40 text-amber-300 text-xs font-bold">S • Logo</button>
            <button type="button" onclick="rtabSendCmd('SET/EXTSTATE/DOXA_PLAYLIST/PROJ_CMD/' + encodeURIComponent(Date.now()+':BLACK'), false)" class="py-2 rounded-xl bg-black border border-slate-700 text-slate-300 text-xs font-bold">B • Preto</button>
            <button type="button" onclick="rtabSendCmd('SET/EXTSTATE/DOXA_PLAYLIST/PROJ_CMD/' + encodeURIComponent(Date.now()+':REAPER_LYRICS'), false)" class="py-2 rounded-xl bg-black border border-slate-700 text-amber-300 text-xs font-bold">⚡ REAPER</button>
            <button type="button" onclick="rtabSendCmd('SET/EXTSTATE/DOXA_PLAYLIST/PROJ_CMD/' + encodeURIComponent(Date.now()+':EXPLOSION'), false)" class="py-2 rounded-xl bg-black border border-slate-700 text-amber-300 text-xs font-bold">💥 Explosão</button>
          </div>
        </div>

        <!-- 3. PLAYLIST (PROJETOS ABERTOS NO REAPER) -->
        <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 space-y-2.5 shadow-lg">
          <div class="flex items-center justify-between cursor-pointer" onclick="rtabToggleCollapse('playlist')">
            <span class="text-xs font-black uppercase tracking-wider text-amber-300">Playlist — Abas do REAPER (<span id="rtab-tabs-count">0</span>)</span>
            <div class="flex items-center gap-1.5" onclick="event.stopPropagation()">
              <button type="button" onclick="rtabSendCmd('40862')" class="px-2.5 py-1 rounded-lg bg-black border border-slate-700 text-xs font-bold text-white">◀ Ant</button>
              <button type="button" onclick="rtabSendCmd('40861')" class="px-2.5 py-1 rounded-lg bg-black border border-slate-700 text-xs font-bold text-white">Próx ▶</button>
              <button type="button" id="rtab-colbtn-playlist" onclick="rtabToggleCollapse('playlist')" class="w-7 h-7 rounded-lg bg-black border border-slate-700 text-amber-300 text-xs font-black">▾</button>
            </div>
          </div>
          <div id="rtab-body-playlist">
            <div id="rtab-playlist-tabs" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2"></div>
          </div>
        </div>

        <!-- 4. REGIÕES & SEÇÕES -->
        <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 space-y-2.5 shadow-lg">
          <div class="flex items-center justify-between cursor-pointer" onclick="rtabToggleCollapse('regions')">
            <span class="text-xs font-black uppercase tracking-wider text-amber-300">Regiões & Seções (<span id="rtab-regions-count">0</span>)</span>
            <button type="button" id="rtab-colbtn-regions" onclick="event.stopPropagation();rtabToggleCollapse('regions')" class="w-7 h-7 rounded-lg bg-black border border-slate-700 text-amber-300 text-xs font-black">▾</button>
          </div>
          <div id="rtab-body-regions" class="space-y-2.5">
            <div class="grid grid-cols-3 gap-2 text-center">
              <button type="button" onclick="rtabJumpRelativeRegion(-1)" class="p-2.5 rounded-xl bg-black border border-slate-800"><span class="text-[9px] uppercase text-slate-400 block">◀ Anterior</span><strong id="rtab-rgn-prev" class="text-xs text-white truncate block">—</strong></button>
              <div class="p-2.5 rounded-xl bg-amber-500/15 border-2 border-amber-400"><span class="text-[9px] uppercase text-amber-300 block">Atual</span><strong id="rtab-rgn-cur" class="text-sm text-amber-300 truncate block">—</strong></div>
              <button type="button" onclick="rtabJumpRelativeRegion(1)" class="p-2.5 rounded-xl bg-black border border-slate-800"><span class="text-[9px] uppercase text-slate-400 block">Próxima ▶</span><strong id="rtab-rgn-next" class="text-xs text-white truncate block">—</strong></button>
            </div>
            <div class="w-full h-2 bg-black rounded-full overflow-hidden border border-slate-800"><div id="rtab-rgn-progress" class="h-full bg-amber-400 transition-all" style="width:0%"></div></div>
            <div id="rtab-rgn-pills" class="flex flex-wrap gap-1.5"></div>
          </div>
        </div>

        <!-- 5. SÓ VOZ & MUTES RÁPIDOS -->
        <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 space-y-2.5 shadow-lg">
          <div class="flex items-center justify-between cursor-pointer" onclick="rtabToggleCollapse('quick')">
            <span class="text-xs font-black uppercase tracking-wider text-amber-300">Atalhos de Palco (Só Voz & Banda)</span>
            <button type="button" id="rtab-colbtn-quick" onclick="event.stopPropagation();rtabToggleCollapse('quick')" class="w-7 h-7 rounded-lg bg-black border border-slate-700 text-amber-300 text-xs font-black">▾</button>
          </div>
          <div id="rtab-body-quick" class="space-y-2">
            <div class="flex flex-wrap items-center justify-between gap-2 bg-black border border-slate-800 rounded-xl p-2">
              <button type="button" id="rtab-btn-voice-only" onclick="rtabToggleVoiceOnly()" class="px-4 py-2 rounded-xl bg-amber-500 text-black text-xs font-black flex-1">🎤 SÓ VOZ (MUTAR BANDA)</button>
              <label class="flex items-center gap-1.5 text-xs text-slate-300 font-bold cursor-pointer"><input type="checkbox" id="rtab-chk-keep-click" checked class="w-4 h-4" /><span>Manter Click/Guia</span></label>
            </div>
            <div id="rtab-quick-mutes" class="grid grid-cols-2 sm:grid-cols-4 gap-1.5"></div>
          </div>
        </div>

        <!-- 6. MIXER REAPER -->
        <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 space-y-2.5 shadow-lg">
          <div class="flex items-center justify-between cursor-pointer" onclick="rtabToggleCollapse('mixer')">
            <span class="text-xs font-black uppercase tracking-wider text-amber-300">Mixer REAPER (Master + Tracks)</span>
            <div class="flex items-center gap-1.5" onclick="event.stopPropagation()">
              <button type="button" onclick="rtabSendCmd('SET/EXTSTATE/DOXA_PLAYLIST/APPLY_STD/1', true)" class="px-2.5 py-1 rounded-lg bg-black border border-amber-500/40 text-amber-300 text-[10px] font-bold">⚡ Padrão R/L</button>
              <button type="button" id="rtab-colbtn-mixer" onclick="rtabToggleCollapse('mixer')" class="w-7 h-7 rounded-lg bg-black border border-slate-700 text-amber-300 text-xs font-black">▾</button>
            </div>
          </div>
          <div id="rtab-body-mixer">
            <div id="rtab-mixer-list" class="space-y-1.5"></div>
          </div>
        </div>
      </div>
    `;
    mainEl.appendChild(sec);

    // Restaura seções minimizadas salvas
    Object.keys(rtabCollapsed).forEach(k => {
      if (rtabCollapsed[k]) {
        document.getElementById("rtab-body-" + k)?.classList.add("hidden");
        const b = document.getElementById("rtab-colbtn-" + k);
        if (b) b.textContent = "▸";
      }
    });
  }

  // Botão na barra desktop (2xl)
  const topVs = document.getElementById("tab-vs");
  if (topVs && !document.getElementById("tab-remote")) {
    const b = document.createElement("button");
    b.id = "tab-remote";
    b.type = "button";
    b.onclick = () => switchTab("remote");
    b.className = "px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 text-slate-300 hover:text-white";
    b.innerHTML = `<i class="fa-solid fa-tablet-screen-button text-amber-400"></i><span>REAPER</span>`;
    topVs.insertAdjacentElement("afterend", b);
  }

  // Botão no Menu Lateral (Drawer)
  const drawerVs = document.getElementById("drawer-tab-vs");
  if (drawerVs && !document.getElementById("drawer-tab-remote")) {
    const db = document.createElement("button");
    db.id = "drawer-tab-remote";
    db.type = "button";
    db.onclick = () => { if (typeof closeSideDrawer === "function") closeSideDrawer(); switchTab("remote"); };
    db.className = "w-full px-3.5 py-2.5 rounded-xl text-left text-sm font-semibold flex items-center justify-between text-slate-300 hover:bg-slate-800";
    db.innerHTML = `<span class="flex items-center gap-3"><i class="fa-solid fa-tablet-screen-button w-5 text-center text-amber-400"></i><span>REAPER Remote</span></span><span class="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-bold">Ao Vivo</span>`;
    drawerVs.insertAdjacentElement("afterend", db);
  }
}

const _prevSwitchTabBeforeRemote = switchTab;
switchTab = function(tab) {
  ensureRemoteTabDomAndNav();
  if (tab === "remote") {
    ["musicas", "repertorios", "midi", "vs", "pedidos", "relatorios", "gdrum", "pads", "partituras", "medleys", "celula", "ensaio", "remote"].forEach(t => {
      document.getElementById(`view-${t}`)?.classList.toggle("hidden", t !== "remote");
    });
    const pill = document.getElementById("active-tab-pill");
    if (pill) pill.textContent = "REAPER Remote";
    document.getElementById("stage-pro-toolbar")?.classList.remove("hidden");
    if (rtabBaseUrl && rtabMode === "NATIVE") startRemoteTabPolling();
    window.scrollTo({ top: 0 });
    return;
  }
  stopRemoteTabPolling();
  document.getElementById("view-remote")?.classList.add("hidden");
  _prevSwitchTabBeforeRemote(tab);
};

ensureRemoteTabDomAndNav();
