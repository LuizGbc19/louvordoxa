// ============================================================================
// DOXA v6.3.1 — MÓDULO DOXA PROJEÇÃO (PAINEL + TELÃO + REAPER BATERIA + REMOTE)
// ============================================================================
const PROJ_CHANNEL = ("BroadcastChannel" in window) ? new BroadcastChannel("doxa_projecao_v1") : null;

let projState = {
  mode: "logo",          // "title" | "lyric" | "bible" | "pix" | "timer" | "logo" | "black"
  themeId: "ouro_liquido",
  customBgUrl: "",
  customBgType: "",      // "image" | "video"
  customLogoUrl: "",
  hideLogoText: false,
  logoText: "DOXA • LOUVOR E ADORAÇÃO",
  position: "center",    // "center" | "bottom"
  textStyle: "conferencia", // "conferencia" | "impacto" | "adoracao" | "minimal" | "doxa_gold"
  textAnim: "blur",      // "blur" | "slide" | "zoom" | "instant"
  uppercase: false,
  fontScale: 1.0,
  songTitle: "",
  songAuthor: "",
  text: "",
  nextText: "",
  ref: "",
  timerLabel: "O CULTO COMEÇA EM",
  timerFormatted: "05:00",
  pixTitle: "CONTRIBUIÇÃO / PIX",
  pixKey: "",
  pixMsg: "",
  pixQrUrl: ""
};

let projQueue = [];          // [{ musica, autor, tom, momento }]
let projActiveSongIdx = -1;
let projSlides = [];         // string[]
let projSlideIdx = -1;
let projLinesPerSlide = 2;
let projPreviewRenderer = null;

// Ponte Unificada com o REAPER (Letra + Áudio Reativo Bateria + Comandos do DOXA Remote)
let projReaperUrl = "";
let projReaperConnected = false;
let projReaperPollTimer = null;
let projReaperConsecErr = 0;
let projFollowReaperLyrics = true;
let projAudioReaperActive = true; // Padrão: pega Kick/Snare/Bateria direto do REAPER (0 conflito de áudio!)
let projLastReaperLyric = "";
let projLastRemoteCmdTs = "";
let projLastPushedStateStr = "";

// Áudio Reativo via Microfone/Mesa (Opcional)
let projMicActive = false;
let projMicStream = null;
let projMicCtx = null;
let projMicAnalyser = null;
let projMicRaf = null;
let projAudioSens = 1.25;
let projAudioExplosion = false;
let projLastAudioPushMs = 0;

// Cronômetro
let projTimerSeconds = 300;
let projTimerRunning = false;
let projTimerInterval = null;

// Bíblia rápida (base embutida + suporte a JSON completo importado no IndexedDB)
let projImportedBible = null;
const PROJ_BOOK_ALIASES = {
  gn: "Gênesis", genesis: "Gênesis", ex: "Êxodo", exodo: "Êxodo", lv: "Levítico", nm: "Números", dt: "Deuteronômio",
  js: "Josué", jz: "Juízes", rt: "Rute", "1sm": "1 Samuel", "2sm": "2 Samuel", "1rs": "1 Reis", "2rs": "2 Reis",
  sl: "Salmos", salmo: "Salmos", salmos: "Salmos", pv: "Provérbios", ec: "Eclesiastes", is: "Isaías", isaias: "Isaías",
  jr: "Jeremias", lm: "Lamentações", ez: "Ezequiel", dn: "Daniel", jl: "Joel", mq: "Miquéias", hc: "Habacuque", ml: "Malaquias",
  mt: "Mateus", mateus: "Mateus", mc: "Marcos", marcos: "Marcos", lc: "Lucas", lucas: "Lucas", jo: "João", joao: "João",
  at: "Atos", atos: "Atos", rm: "Romanos", romanos: "Romanos", "1co": "1 Coríntios", "2co": "2 Coríntios",
  gl: "Gálatas", ef: "Efésios", efesios: "Efésios", fp: "Filipenses", filipenses: "Filipenses", cl: "Colossenses",
  "1ts": "1 Tessalonicenses", "2ts": "2 Tessalonicenses", "1tm": "1 Timóteo", "2tm": "2 Timóteo", hb: "Hebreus", hebreus: "Hebreus",
  tg: "Tiago", tiago: "Tiago", "1pe": "1 Pedro", "2pe": "2 Pedro", "1jo": "1 João", ap: "Apocalipse", apocalipse: "Apocalipse"
};

const PROJ_BUILTIN_VERSES = {
  "jo 3 16": { ref: "João 3:16", text: "Porque Deus tanto amou o mundo que deu o seu Filho Unigênito, para que todo o que nele crer não pereça, mas tenha a vida eterna." },
  "jo 14 6": { ref: "João 14:6", text: "Respondeu Jesus: Eu sou o caminho, a verdade e a vida. Ninguém vem ao Pai, a não ser por mim." },
  "jo 4 23": { ref: "João 4:23", text: "No entanto, está chegando a hora, e de fato já chegou, em que os verdadeiros adoradores adorarão o Pai em espírito e em verdade." },
  "sl 23 1": { ref: "Salmos 23:1", text: "O Senhor é o meu pastor; de nada terei falta." },
  "sl 27 1": { ref: "Salmos 27:1", text: "O Senhor é a minha luz e a minha salvação; de quem terei temor? O Senhor é o meu forte refúgio; de quem terei medo?" },
  "sl 46 1": { ref: "Salmos 46:1", text: "Deus é o nosso refúgio e a nossa fortaleza, auxílio sempre presente na adversidade." },
  "sl 91 1": { ref: "Salmos 91:1", text: "Aquele que habita no abrigo do Altíssimo e descansa à sombra do Todo-poderoso pode dizer ao Senhor: Tu és o meu refúgio e a minha fortaleza." },
  "sl 100 4": { ref: "Salmos 100:4", text: "Entrem por suas portas com ações de graças e em seus átrios com louvor; deem-lhe graças e bendigam o seu nome." },
  "sl 121 1": { ref: "Salmos 121:1-2", text: "Levanto os meus olhos para os montes e pergunto: De onde me vem o socorro? O meu socorro vem do Senhor, que fez os céus e a terra." },
  "sl 150 6": { ref: "Salmos 150:6", text: "Tudo o que tem vida louve o Senhor! Aleluia!" },
  "rm 8 28": { ref: "Romanos 8:28", text: "Sabemos que Deus age em todas as coisas para o bem daqueles que o amam, dos que foram chamados de acordo com o seu propósito." },
  "rm 8 31": { ref: "Romanos 8:31", text: "Que diremos, pois, diante dessas coisas? Se Deus é por nós, quem será contra nós?" },
  "rm 12 2": { ref: "Romanos 12:2", text: "Não se amoldem ao padrão deste mundo, mas transformem-se pela renovação da sua mente, para que sejam capazes de experimentar e comprovar a boa, agradável e perfeita vontade de Deus." },
  "fp 4 6":  { ref: "Filipenses 4:6-7", text: "Não andem ansiosos por coisa alguma, mas em tudo, pela oração e súplicas, e com ação de graças, apresentem seus pedidos a Deus." },
  "fp 4 13": { ref: "Filipenses 4:13", text: "Tudo posso naquele que me fortalece." },
  "is 40 31":{ ref: "Isaías 40:31", text: "Mas aqueles que esperam no Senhor renovam as suas forças. Voam alto como águias; correm e não ficam exaustos, andam e não se cansam." },
  "is 41 10":{ ref: "Isaías 41:10", text: "Por isso não tema, pois estou com você; não tenha medo, pois sou o seu Deus. Eu o fortalecerei e o ajudarei." },
  "jr 29 11":{ ref: "Jeremias 29:11", text: "Porque sou eu que conheço os planos que tenho para vocês, diz o Senhor, planos de fazê-los prosperar e não de causar dano, planos de dar a vocês esperança e um futuro." },
  "mt 11 28":{ ref: "Mateus 11:28", text: "Venham a mim, todos os que estão cansados e sobrecarregados, e eu darei descanso a vocês." },
  "mt 6 33": { ref: "Mateus 6:33", text: "Busquem, pois, em primeiro lugar o Reino de Deus e a sua justiça, e todas essas coisas lhes serão acrescentadas." },
  "2co 5 17":{ ref: "2 Coríntios 5:17", text: "Portanto, se alguém está em Cristo, é nova criação. As coisas antigas já passaram; eis que surgiram coisas novas!" },
  "ef 2 8":  { ref: "Efésios 2:8", text: "Pois vocês são salvos pela graça, por meio da fé, e isto não vem de vocês, é dom de Deus." },
  "hb 11 1": { ref: "Hebreus 11:1", text: "Ora, a fé é a certeza daquilo que esperamos e a prova das coisas que não vemos." },
  "ap 4 8":  { ref: "Apocalipse 4:8", text: "Santo, santo, santo é o Senhor, o Deus todo-poderoso, que era, que é e que há de vir." }
};

function projPushStateToReaperRemote() {
  if (!projReaperConnected || !projReaperUrl) return;
  const preview = (projState.mode === "lyric" || projState.mode === "bible")
    ? (projState.text || "").replace(/\s+/g, " ").trim().slice(0, 72)
    : (projState.mode === "timer" ? `TIMER ${projState.timerFormatted}` : (projState.mode === "pix" ? "PIX / AVISO" : (projState.mode === "black" ? "TELA PRETA" : "LOGO / DESCANSO")));
  const packed = `${projState.mode}|${projState.themeId}|${projFollowReaperLyrics ? 1 : 0}|${projAudioExplosion ? 1 : 0}|${preview}`;
  if (packed === projLastPushedStateStr) return;
  projLastPushedStateStr = packed;
  fetch(`${projReaperUrl}/_/SET/EXTSTATE/DOXA_PLAYLIST/PROJ_STATE/${encodeURIComponent(packed)}`, { cache: "no-store" }).catch(() => {});
}


function projHandleCustomLogoUpload(input) {
  if (!input.files || !input.files[0]) return;
  const f = input.files[0];
  const reader = new FileReader();
  reader.onload = (ev) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 680;
      let w = img.width, h = img.height;
      if (w > maxDim || h > maxDim) {
        const ratio = Math.min(maxDim / w, maxDim / h);
        w = Math.round(w * ratio); h = Math.round(h * ratio);
      }
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      c.getContext("2d").drawImage(img, 0, 0, w, h);
      const dataUrl = c.toDataURL("image/png");
      projState.customLogoUrl = dataUrl;
      projState.mode = "logo";
      try { localStorage.setItem("doxa_proj_custom_logo_v1", dataUrl); } catch (e) {}
      projBroadcastState();
      projRenderSlides();
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(f);
  input.value = "";
}

function projBuildSlidesWithCover(songTitle, songAuthor, rawSlides) {
  const arr = [];
  if (songTitle) {
    arr.push({ type: "title", title: songTitle, author: (songAuthor && songAuthor !== "Autor não informado") ? songAuthor : "" });
  }
  (rawSlides || []).forEach(s => {
    if (typeof s === "string") {
      if (s.trim()) arr.push({ type: "lyric", text: s.trim() });
    } else if (s && s.type === "title") {
      // avoid duplicating cover
    } else if (s && s.text) {
      arr.push({ type: "lyric", text: String(s.text).trim() });
    }
  });
  return arr;
}

function projBroadcastState() {
  const payload = Object.assign({}, projState);
  try { localStorage.setItem("doxa_proj_state_v1", JSON.stringify(payload)); } catch (e) {}
  if (PROJ_CHANNEL) {
    try { PROJ_CHANNEL.postMessage({ type: "STATE", payload }); } catch (e) {}
  }
  projUpdateMiniPreview();
  projPushStateToReaperRemote();
}

if (PROJ_CHANNEL) {
  PROJ_CHANNEL.onmessage = (ev) => {
    if (ev.data && ev.data.type === "REQUEST_STATE") projBroadcastState();
  };
}

function projOpenTelaoWindow() {
  const win = window.open("./telao.html", "DOXA_TELAO_LIVE", "width=1280,height=720,menubar=no,toolbar=no,location=no");
  if (!win) alert("Permita pop-ups para abrir a janela do Telão na segunda tela.");
  setTimeout(projBroadcastState, 450);
}

function projOpenObsWindow(mode = "obs") {
  const url = mode === "retorno" ? "./obs.html?mode=retorno" : "./obs.html";
  const name = mode === "retorno" ? "DOXA_RETORNO_PALCO" : "DOXA_OBS_LOWER";
  window.open(url, name, "width=1100,height=620,menubar=no,toolbar=no");
  setTimeout(projBroadcastState, 450);
}

function projUpdateMiniPreview() {
  if (projPreviewRenderer) projPreviewRenderer.setTheme(projState.themeId);
  const txtEl = document.getElementById("proj-mini-text");
  const refEl = document.getElementById("proj-mini-ref");
  const modePill = document.getElementById("proj-live-mode-pill");
  const blackEl = document.getElementById("proj-mini-black");
  if (!txtEl) return;

  if (blackEl) blackEl.classList.toggle("hidden", projState.mode !== "black");
  if (modePill) {
    const map = { lyric: "LETRA NO TELÃO", bible: "BÍBLIA NO TELÃO", timer: "CRONÔMETRO", pix: "PIX / AVISO", logo: "LOGO / DESCANSO", black: "TELA LIMPA (PRETO)" };
    modePill.textContent = map[projState.mode] || "AO VIVO";
  }

  const logoImgEl = document.getElementById("proj-mini-logo-img");
  if (logoImgEl) logoImgEl.classList.add("hidden");
  if (modePill && projState.mode === "title") modePill.textContent = "CAPA DA MÚSICA";

  if (projState.mode === "title") {
    txtEl.textContent = projState.songTitle || "";
    if (refEl) {
      refEl.textContent = projState.songAuthor || "";
      refEl.classList.toggle("hidden", !projState.songAuthor);
    }
  } else if (projState.mode === "lyric" || projState.mode === "bible") {
    txtEl.textContent = projState.text || "";
    if (refEl) {
      refEl.textContent = (projState.mode === "bible" && projState.ref) ? projState.ref : "";
      refEl.classList.toggle("hidden", !(projState.mode === "bible" && projState.ref));
    }
  } else if (projState.mode === "timer") {
    txtEl.textContent = `${projState.timerLabel}\n${projState.timerFormatted}`;
    if (refEl) refEl.classList.add("hidden");
  } else if (projState.mode === "pix") {
    txtEl.textContent = `${projState.pixTitle}\n${projState.pixKey || projState.pixMsg}`;
    if (refEl) refEl.classList.add("hidden");
  } else if (projState.mode === "logo") {
    const srcLogo = projState.customLogoUrl || localStorage.getItem("doxa_proj_custom_logo_v1") || (typeof DOXA_LOGO_EMBEDDED_URI !== "undefined" ? DOXA_LOGO_EMBEDDED_URI : "");
    if (logoImgEl && srcLogo) { logoImgEl.src = srcLogo; logoImgEl.classList.remove("hidden"); }
    txtEl.textContent = projState.hideLogoText ? "" : (projState.logoText || "");
    if (refEl) refEl.classList.add("hidden");
  } else {
    txtEl.textContent = "";
    if (refEl) refEl.classList.add("hidden");
  }
}

// ============================================================================
// PONTE UNIFICADA REAPER (LETRA + ÁUDIO REATIVO BATERIA + COMANDOS REMOTE)
// ============================================================================
function projUpdateReaperConnUi(ok, msg, showMixedHint = false) {
  projReaperConnected = ok;
  const dot = document.getElementById("proj-reaper-dot");
  const lbl = document.getElementById("proj-reaper-status");
  const warn = document.getElementById("proj-reaper-mixed-warn");
  if (dot) dot.className = "w-2.5 h-2.5 rounded-full inline-block " + (ok ? "bg-amber-400" : "bg-zinc-600");
  if (lbl) lbl.textContent = msg;
  if (warn) warn.classList.toggle("hidden", !showMixedHint);
}

function projConnectReaperBridge() {
  const inp = document.getElementById("proj-reaper-url-inp");
  let val = (inp ? inp.value : projReaperUrl || "").trim().replace(/\/+$/, "");
  if (!val) val = "http://127.0.0.1:8080";
  if (!/^https?:\/\//i.test(val)) val = "http://" + val;
  val = val.replace(/\/doxa_reaper_remote\.html.*$/i, "");
  projReaperUrl = val;
  if (inp) inp.value = val;
  try { localStorage.setItem("doxa_reaper_remote_url", val); } catch (e) {}

  projStopReaperBridge(false);
  projReaperConsecErr = 0;
  projUpdateReaperConnUi(false, "Conectando...", false);
  projStartReaperPollLoop();
}

function projStopReaperBridge(updateUi = true) {
  if (projReaperPollTimer) { clearTimeout(projReaperPollTimer); projReaperPollTimer = null; }
  if (updateUi) projUpdateReaperConnUi(false, "Desconectado", false);
}

function projToggleReaperLyrics(forceVal) {
  projFollowReaperLyrics = (typeof forceVal === "boolean") ? forceVal : !projFollowReaperLyrics;
  const btn = document.getElementById("proj-btn-reaper-lyrics");
  if (btn) {
    btn.textContent = projFollowReaperLyrics ? "⚡ Letra REAPER: ON" : "⚡ Letra REAPER: OFF";
    btn.className = projFollowReaperLyrics
      ? "px-2.5 py-1.5 rounded-xl bg-amber-500 text-black text-xs font-black"
      : "px-2.5 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-slate-300 text-xs font-bold";
  }
  if (projFollowReaperLyrics && !projReaperPollTimer && projReaperUrl) {
    projStartReaperPollLoop();
  }
  projPushStateToReaperRemote();
}

function projToggleAudioReaper(forceVal) {
  projAudioReaperActive = (typeof forceVal === "boolean") ? forceVal : !projAudioReaperActive;
  if (projAudioReaperActive && projMicActive) projToggleMicAudioReactive(); // Nunca deixa Mic conflitando com REAPER
  const btn = document.getElementById("proj-btn-audio-reaper");
  if (btn) {
    btn.textContent = projAudioReaperActive ? "🥁 Bateria REAPER: ON" : "🥁 Bateria REAPER: OFF";
    btn.className = projAudioReaperActive
      ? "px-3 py-2 rounded-xl bg-amber-500 text-black text-xs font-black flex-1"
      : "px-3 py-2 rounded-xl bg-slate-800 border border-amber-500/40 text-amber-300 text-xs font-extrabold flex-1";
  }
  if (!projAudioReaperActive) {
    projSendAudioMeters(0, 0, 0);
  } else if (!projReaperPollTimer && projReaperUrl) {
    projStartReaperPollLoop();
  }
}

function projSendAudioMeters(kick, snare, energy) {
  const kb = document.getElementById("proj-vu-kick");
  const sb = document.getElementById("proj-vu-snare");
  if (kb) kb.style.width = Math.round(Math.min(1, kick) * 100) + "%";
  if (sb) sb.style.width = Math.round(Math.min(1, snare) * 100) + "%";

  const payload = { kick, snare, energy, explosion: projAudioExplosion };
  if (projPreviewRenderer) projPreviewRenderer.setAudio(payload);
  if (PROJ_CHANNEL) PROJ_CHANNEL.postMessage({ type: "AUDIO", payload });
}

function projExecuteRemoteCmd(rawCmd) {
  if (!rawCmd) return;
  const parts = rawCmd.split(":");
  const ts = parts[0];
  const action = (parts[1] || "").toUpperCase();
  const val = parts.slice(2).join(":");
  if (!ts || ts === projLastRemoteCmdTs) return;
  projLastRemoteCmdTs = ts;

  if (action === "NEXT") projStepSlide(1);
  else if (action === "PREV") projStepSlide(-1);
  else if (action === "LOGO") projToggleStandbyLogo();
  else if (action === "BLACK") projToggleBlackout();
  else if (action === "EXPLOSION") {
    projAudioExplosion = !projAudioExplosion;
    const b = document.getElementById("proj-btn-explosion");
    if (b) { b.classList.toggle("bg-amber-500", projAudioExplosion); b.classList.toggle("text-black", projAudioExplosion); }
    projPushStateToReaperRemote();
  } else if (action === "REAPER_LYRICS") {
    projToggleReaperLyrics();
  } else if (action === "THEME" && val) {
    projSelectTheme(val);
  }
}

function projStartReaperPollLoop() {
  if (!projReaperUrl) return;
  const tick = () => {
    if (!projReaperUrl) { projReaperPollTimer = null; return; }
    const req = `${projReaperUrl}/_/TRANSPORT;GET/EXTSTATE/DOXA_PLAYLIST/LYRICS;GET/EXTSTATE/DOXA_PLAYLIST/DRUM_PEAKS;GET/EXTSTATE/DOXA_PLAYLIST/PROJ_CMD`;
    fetch(req, { cache: "no-store" })
      .then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); })
      .then(txt => {
        projReaperConsecErr = 0;
        let isPlaying = false;
        const lines = txt.split("\n");
        lines.forEach(line => {
          const p = line.split("\t");
          if (p[0] === "TRANSPORT") {
            const ps = parseInt(p[1], 10) || 0;
            isPlaying = (ps & 1) !== 0;
          } else if (p[0] === "EXTSTATE" && p[1] === "DOXA_PLAYLIST" && p[2] === "LYRICS") {
            const rawVal = p[3] || "";
            if (projFollowReaperLyrics && rawVal !== projLastReaperLyric) {
              projLastReaperLyric = rawVal;
              const segs = rawVal.split("|||");
              const cur = (segs[0] || "").replace(/\\n/g, "\n").trim();
              const nxt = (segs[1] || "").replace(/\\n/g, "\n").trim();
              if (cur) {
                projState.mode = "lyric";
                projState.text = cur;
                projState.nextText = nxt;
                projState.ref = "";
                projBroadcastState();
              } else if (isPlaying && projState.mode === "lyric" && projState.text) {
                // Entre frases / instrumental: limpa o texto suavemente mantendo o fundo animado
                projState.text = "";
                projState.nextText = nxt;
                projBroadcastState();
              }
            }
          } else if (p[0] === "EXTSTATE" && p[1] === "DOXA_PLAYLIST" && p[2] === "DRUM_PEAKS") {
            if (projAudioReaperActive && !projMicActive) {
              const vals = (p[3] || "0:0:0").split(":");
              const k = Math.min(1, (parseFloat(vals[0]) || 0) * projAudioSens);
              const s = Math.min(1, (parseFloat(vals[1]) || 0) * projAudioSens);
              const e = Math.min(1, (parseFloat(vals[2]) || 0) * projAudioSens);
              projSendAudioMeters(k, s, e);
            }
          } else if (p[0] === "EXTSTATE" && p[1] === "DOXA_PLAYLIST" && p[2] === "PROJ_CMD") {
            if (p[3]) projExecuteRemoteCmd(p[3].trim());
          }
        });
        projUpdateReaperConnUi(true, isPlaying ? "REAPER: TOCANDO" : "REAPER: CONECTADO", false);
        projPushStateToReaperRemote();
      })
      .catch(() => {
        projReaperConsecErr++;
        if (projReaperConsecErr >= 3) {
          const isMixed = (window.location.protocol === "https:" && projReaperUrl.startsWith("http://"));
          projUpdateReaperConnUi(false, "REAPER: Desconectado", isMixed);
        }
      })
      .finally(() => {
        const delay = projAudioReaperActive ? 85 : 220;
        projReaperPollTimer = setTimeout(tick, delay);
      });
  };
  tick();
}

// ============================================================================
// EXTRAÇÃO DE LETRA, ROTEIRO E SLIDES MANUAIS
// ============================================================================
function projExtractPureLyricsFromText(rawText) {
  if (!rawText) return [];
  const clean = decodeHtmlEntitiesClean(rawText).replace(/\{\{C:|\}\}/g, "").replace(/\r\n/g, "\n");
  const lines = clean.split("\n");
  const kept = [];
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i].trim();
    if (!ln) {
      if (kept.length > 0 && kept[kept.length - 1] !== "") kept.push("");
      continue;
    }
    if (/^(\[.*?\]|(?:intro|introducao|introdução|verso\s*\d*|primeira\s+parte|segunda\s+parte|pré-refrão|pre-refrao|refrão|refrao|coro|ponte|bridge|instrumental|solo|interl[uú]dio|final|tom\s*:.*)\s*:?)$/i.test(ln)) {
      if (kept.length > 0 && kept[kept.length - 1] !== "") kept.push("");
      continue;
    }
    if (typeof isChordLine === "function" && isChordLine(ln)) continue;
    kept.push(ln);
  }

  const rawBlocks = kept.join("\n").split(/\n\s*\n/).map(b => b.trim()).filter(Boolean);
  const slides = [];
  rawBlocks.forEach(block => {
    const bLines = block.split("\n").map(x => x.trim()).filter(Boolean);
    if (projLinesPerSlide <= 0 || bLines.length <= projLinesPerSlide) {
      slides.push(bLines.join("\n"));
    } else {
      for (let i = 0; i < bLines.length; i += projLinesPerSlide) {
        slides.push(bLines.slice(i, i + projLinesPerSlide).join("\n"));
      }
    }
  });
  return slides;
}

function projPopulateRepertoriosSelect() {
  const sel = document.getElementById("proj-rep-select");
  if (!sel) return;
  const cur = sel.value;
  sel.innerHTML = `<option value="">-- Carregar Culto do DOXA --</option>` +
    repertorios.map(r => `<option value="${r.id}">${r.dia} (${r.culto}) — ${r.tema}</option>`).join("");
  if (cur) sel.value = cur;
  else {
    const nxt = findNextUpcomingRepertorio();
    if (nxt) {
      sel.value = nxt.id;
      projLoadRepertorioIntoQueue(nxt.id);
    }
  }
}

function projLoadRepertorioIntoQueue(repId) {
  const rep = repertorios.find(r => r.id === Number(repId));
  if (!rep) return;
  projQueue = (rep.itens || []).map(it => {
    const info = getResolvedSongDetails(it);
    return { musica: info.musica, autor: info.autor, tom: info.tom, momento: it.momento || "Louvor", fileId: info.fileId, viewUrl: info.viewUrl };
  });
  projRenderQueue();
  if (projQueue.length > 0) projSelectSongFromQueue(0);
}

function projRenderQueue() {
  const box = document.getElementById("proj-queue-list");
  if (!box) return;
  if (!projQueue.length) {
    box.innerHTML = `<div class="text-xs text-slate-500 text-center py-4">Escolha um culto acima ou busque uma música abaixo.</div>`;
    return;
  }
  box.innerHTML = projQueue.map((item, idx) => `
    <div onclick="projSelectSongFromQueue(${idx})" class="px-3 py-2 rounded-xl border cursor-pointer flex items-center justify-between gap-2 transition ${idx === projActiveSongIdx ? 'bg-amber-500 text-black border-white font-black' : 'bg-black border-slate-800 text-slate-200 hover:border-amber-500/40'}">
      <div class="min-w-0">
        <span class="text-[10px] uppercase block ${idx === projActiveSongIdx ? 'text-black/75 font-bold' : 'text-amber-400'}">${idx + 1}. ${item.momento || 'Louvor'}</span>
        <span class="text-xs font-extrabold truncate block">${item.musica}</span>
      </div>
      <span class="text-[10px] px-1.5 py-0.5 rounded ${idx === projActiveSongIdx ? 'bg-black/20 text-black' : 'bg-slate-800 text-amber-300'} font-bold shrink-0">${item.tom || '-'}</span>
    </div>`).join("");
}

async function projSelectSongFromQueue(idx) {
  const item = projQueue[idx];
  if (!item) return;
  projActiveSongIdx = idx;
  projSlideIdx = -1;
  projState.songTitle = item.musica;
  projState.songAuthor = (item.autor && item.autor !== "Autor não informado") ? item.autor : "";
  projRenderQueue();

  const listEl = document.getElementById("proj-slides-list");
  if (listEl) listEl.innerHTML = `<div class="text-center py-8 text-xs text-amber-300"><i class="fa-solid fa-spinner fa-spin mr-1.5"></i>Carregando letra de "${item.musica}"...</div>`;

  const key = normalizeSongKey(item.musica);
  let rawLyrics = [];

  const savedProj = await dbGet("catalog", "projLyrics_" + key);
  if (savedProj && Array.isArray(savedProj) && savedProj.length > 0) {
    rawLyrics = savedProj;
  } else {
    const savedMidis = await dbGet("catalog", "midiAutomations");
    if (savedMidis && savedMidis[key] && Array.isArray(savedMidis[key].slides) && savedMidis[key].slides.length > 0) {
      rawLyrics = savedMidis[key].slides.map(s => String(s.text || "").trim()).filter(Boolean);
    } else {
      const info = getResolvedSongDetails(item);
      const rawChordTxt = await extractAndCacheSongChordText(info);
      if (rawChordTxt && rawChordTxt.trim()) {
        rawLyrics = projExtractPureLyricsFromText(rawChordTxt);
      }
    }
  }

  projSlides = projBuildSlidesWithCover(projState.songTitle, projState.songAuthor, rawLyrics);
  projRenderSlides();
}

function projRenderSlides() {
  const listEl = document.getElementById("proj-slides-list");
  const titleEl = document.getElementById("proj-current-song-title");
  if (titleEl) titleEl.textContent = projState.songTitle ? `${projState.songTitle} (${projSlides.length} frases)` : "Nenhuma música carregada";
  if (!listEl) return;

  if (!projSlides.length) {
    listEl.innerHTML = `
      <div class="p-6 text-center bg-black border border-slate-800 rounded-2xl space-y-3">
        <p class="text-xs text-slate-400">Nenhuma letra carregada ainda para esta música.</p>
        <button type="button" onclick="projPasteLyricsModal()" class="px-4 py-2 rounded-xl bg-amber-500 text-black text-xs font-black">📋 Colar Letra Agora</button>
      </div>`;
    return;
  }

  listEl.innerHTML = projSlides.map((sl, i) => {
    const isCover = (sl && typeof sl === "object" && sl.type === "title");
    const displayTxt = isCover ? `${sl.title}${sl.author ? "\n" + sl.author : ""}` : (typeof sl === "string" ? sl : (sl.text || ""));
    const isLive = (i === projSlideIdx && (projState.mode === "lyric" || projState.mode === "title"));
    const isNext = (i === projSlideIdx + 1 && projSlideIdx >= 0);
    return `
      <div id="proj-slide-card-${i}" onclick="projGoToSlide(${i})" class="p-3 rounded-xl border cursor-pointer transition flex items-start justify-between gap-3 ${isLive ? 'bg-amber-500/20 border-amber-400 ring-1 ring-amber-400' : (isNext ? 'bg-slate-900 border-amber-500/40' : 'bg-black border-slate-800 hover:border-slate-600')}">
        <div class="flex items-start gap-2.5 min-w-0 flex-1">
          <span class="px-1.5 min-w-[24px] h-6 rounded-lg ${isLive ? 'bg-amber-400 text-black' : (isCover ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40' : 'bg-slate-800 text-slate-300')} font-black text-[10px] flex items-center justify-center shrink-0 mt-0.5">${isCover ? "CAPA" : (i + 1)}</span>
          <div class="text-xs sm:text-sm font-bold ${isLive ? 'text-white' : 'text-slate-200'} whitespace-pre-line leading-snug">${displayTxt.replace(/</g, "&lt;")}</div>
        </div>
        <div class="flex items-center gap-1 shrink-0" onclick="event.stopPropagation()">
          ${isLive ? `<span class="text-[9px] px-2 py-0.5 rounded-full bg-amber-400 text-black font-black">NO TELÃO</span>` : (isNext ? `<span class="text-[9px] px-2 py-0.5 rounded-full bg-slate-800 text-amber-300 font-bold">PRÓXIMA</span>` : "")}
          ${!isCover ? `<button type="button" onclick="projEditSlide(${i})" class="w-7 h-7 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:text-white text-[10px]" title="Editar frase (E)">✏️</button>` : ""}
        </div>
      </div>`;
  }).join("");
}

function projGoToSlide(idx) {
  if (idx < 0 || idx >= projSlides.length) return;
  if (projFollowReaperLyrics) projToggleReaperLyrics(false);
  projSlideIdx = idx;
  const sl = projSlides[idx];
  const nxt = projSlides[idx + 1];
  const nxtTxt = nxt ? (typeof nxt === "string" ? nxt : (nxt.text || nxt.title || "")) : "";
  if (sl && typeof sl === "object" && sl.type === "title") {
    projState.mode = "title";
    projState.songTitle = sl.title || projState.songTitle;
    projState.songAuthor = sl.author || "";
    projState.text = sl.title || "";
    projState.nextText = nxtTxt;
    projState.ref = "";
  } else {
    projState.mode = "lyric";
    projState.text = typeof sl === "string" ? sl : (sl.text || "");
    projState.nextText = nxtTxt;
    projState.ref = "";
  }
  projBroadcastState();
  projRenderSlides();
  document.getElementById(`proj-slide-card-${idx}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function projStepSlide(delta) {
  if (!projSlides.length) return;
  const next = projSlideIdx < 0 ? 0 : Math.max(0, Math.min(projSlides.length - 1, projSlideIdx + delta));
  projGoToSlide(next);
}

function projToggleStandbyLogo() {
  projState.mode = (projState.mode === "logo") ? "lyric" : "logo";
  projBroadcastState();
  projRenderSlides();
}

function projToggleBlackout() {
  projState.mode = (projState.mode === "black") ? "lyric" : "black";
  projBroadcastState();
  projRenderSlides();
}

async function projEditSlide(idx) {
  const targetIdx = (typeof idx === "number") ? idx : Math.max(0, projSlideIdx);
  const sl = projSlides[targetIdx];
  if (!sl || sl.type === "title") return;
  const cur = typeof sl === "string" ? sl : (sl.text || "");
  const edited = prompt(`Corrigir frase ${targetIdx + 1} (atalho E):`, cur);
  if (edited === null) return;
  projSlides[targetIdx] = { type: "lyric", text: edited.trim() };
  if (projState.songTitle) {
    const onlyLyrics = projSlides.filter(x => x.type !== "title").map(x => typeof x === "string" ? x : x.text);
    await dbPut("catalog", "projLyrics_" + normalizeSongKey(projState.songTitle), onlyLyrics);
  }
  if (targetIdx === projSlideIdx && projState.mode === "lyric") {
    projState.text = edited.trim();
    projBroadcastState();
  }
  projRenderSlides();
}

async function projPasteLyricsModal() {
  const onlyLyrics = projSlides.filter(x => x.type !== "title").map(x => typeof x === "string" ? x : x.text);
  const pasted = prompt("Cole a letra completa (separe blocos com linha em branco):", onlyLyrics.join("\n\n"));
  if (pasted === null) return;
  const parsed = projExtractPureLyricsFromText(pasted);
  projSlides = projBuildSlidesWithCover(projState.songTitle, projState.songAuthor, parsed);
  projSlideIdx = -1;
  if (projState.songTitle) {
    await dbPut("catalog", "projLyrics_" + normalizeSongKey(projState.songTitle), parsed);
  }
  projRenderSlides();
}

function projChangeLinesSplit(val) {
  projLinesPerSlide = parseInt(val, 10) || 2;
  const onlyLyrics = projSlides.filter(x => x.type !== "title").map(x => typeof x === "string" ? x : x.text);
  if (onlyLyrics.length > 0) {
    const parsed = projExtractPureLyricsFromText(onlyLyrics.join("\n\n"));
    projSlides = projBuildSlidesWithCover(projState.songTitle, projState.songAuthor, parsed);
    projSlideIdx = -1;
    projRenderSlides();
  }
}

function projSearchCatalogInput(val) {
  const drop = document.getElementById("proj-quick-search-drop");
  if (!drop) return;
  const q = String(val || "").toLowerCase().trim();
  if (!q) { drop.classList.add("hidden"); return; }
  const found = songs.filter(s => (s.musica && s.musica.toLowerCase().includes(q)) || (s.autor && s.autor.toLowerCase().includes(q))).slice(0, 15);
  drop.innerHTML = found.length
    ? found.map(s => `
      <button type="button" onclick="projAddAndSelectSongFromCatalog(${s.id})" class="w-full text-left px-3 py-2 text-xs text-white hover:bg-amber-500/20 border-b border-slate-800 flex justify-between gap-2">
        <span class="truncate font-bold">${s.musica}</span>
        <span class="text-amber-300 font-bold shrink-0">${s.tom || '-'}</span>
      </button>`).join("")
    : `<div class="p-3 text-xs text-slate-400">Nenhuma música encontrada.</div>`;
  drop.classList.remove("hidden");
}

function projAddAndSelectSongFromCatalog(songId) {
  const s = songs.find(x => Number(x.id) === Number(songId));
  if (!s) return;
  document.getElementById("proj-quick-search-drop")?.classList.add("hidden");
  const inp = document.getElementById("proj-quick-search-inp");
  if (inp) inp.value = "";
  const info = getResolvedSongDetails(s);
  projQueue.push({ musica: info.musica, autor: info.autor, tom: info.tom, momento: "Improviso", fileId: info.fileId, viewUrl: info.viewUrl });
  projSelectSongFromQueue(projQueue.length - 1);
}

// Temas & Mídia Customizada
function projSelectTheme(id) {
  projState.themeId = id;
  projState.customBgUrl = "";
  projState.customBgType = "";
  projBroadcastState();
  projRenderThemesGrid();
}

function projRenderThemesGrid() {
  const grid = document.getElementById("proj-themes-grid");
  if (!grid || !window.DOXA_PROJ_THEMES) return;
  grid.innerHTML = window.DOXA_PROJ_THEMES.map(th => {
    const active = (projState.themeId === th.id && !projState.customBgUrl);
    return `
      <button type="button" onclick="projSelectTheme('${th.id}')" class="rounded-xl p-2 text-left border transition relative overflow-hidden ${active ? 'border-amber-400 ring-2 ring-amber-400' : 'border-slate-800 hover:border-amber-500/50'}" style="background:${th.preview};">
        <span class="block text-[10px] font-black text-white drop-shadow">${th.nome}</span>
        <span class="block text-[9px] text-amber-200/90 font-semibold">${th.cat}</span>
      </button>`;
  }).join("");
}

function projHandleCustomBgUpload(input) {
  if (!input.files || !input.files[0]) return;
  const f = input.files[0];
  if (f.type.startsWith("video/")) {
    projState.customBgUrl = URL.createObjectURL(f);
    projState.customBgType = "video";
    projBroadcastState();
  } else {
    const reader = new FileReader();
    reader.onload = (e) => {
      projState.customBgUrl = e.target.result;
      projState.customBgType = "image";
      projBroadcastState();
    };
    reader.readAsDataURL(f);
  }
  input.value = "";
}

// ============================================================================
// ÁUDIO REATIVO OPCIONAL VIA MICROFONE (DESLIGADO POR PADRÃO PARA NÃO CONFLITAR)
// ============================================================================
async function projToggleMicAudioReactive() {
  const btn = document.getElementById("proj-btn-audio-mic");
  if (projMicActive) {
    projMicActive = false;
    if (projMicRaf) { cancelAnimationFrame(projMicRaf); projMicRaf = null; }
    if (projMicStream) { projMicStream.getTracks().forEach(t => t.stop()); projMicStream = null; }
    if (btn) { btn.textContent = "🎙️ Mic"; btn.className = "px-2.5 py-2 rounded-xl bg-slate-800 border border-slate-700 text-slate-300 text-xs font-bold"; }
    projSendAudioMeters(0, 0, 0);
    return;
  }

  try {
    if (projAudioReaperActive) projToggleAudioReaper(false);
    projMicStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const AC = window.AudioContext || window.webkitAudioContext;
    projMicCtx = new AC();
    const src = projMicCtx.createMediaStreamSource(projMicStream);
    projMicAnalyser = projMicCtx.createAnalyser();
    projMicAnalyser.fftSize = 512;
    projMicAnalyser.smoothingTimeConstant = 0.65;
    src.connect(projMicAnalyser);

    projMicActive = true;
    if (btn) { btn.textContent = "🔴 Mic"; btn.className = "px-2.5 py-2 rounded-xl bg-amber-500 text-black text-xs font-black"; }

    const data = new Uint8Array(projMicAnalyser.frequencyBinCount);
    const loop = (now) => {
      if (!projMicActive || !projMicAnalyser) return;
      projMicAnalyser.getByteFrequencyData(data);
      let kSum = 0, sSum = 0, eSum = 0;
      for (let i = 1; i <= 6; i++) kSum += data[i];
      for (let i = 8; i <= 42; i++) sSum += data[i];
      for (let i = 1; i < 64; i++) eSum += data[i];

      const kick = Math.min(1, (kSum / (6 * 255)) * projAudioSens * 1.45);
      const snare = Math.min(1, (sSum / (35 * 255)) * projAudioSens * 1.65);
      const energy = Math.min(1, (eSum / (63 * 255)) * projAudioSens * 1.35);

      if (now - projLastAudioPushMs > 34) {
        projLastAudioPushMs = now;
        projSendAudioMeters(kick, snare, energy);
      }
      projMicRaf = requestAnimationFrame(loop);
    };
    projMicRaf = requestAnimationFrame(loop);
  } catch (e) {
    alert("Permita o acesso ao microfone para usar o modo Mic (ou use '🥁 Bateria REAPER', que não usa microfone).");
  }
}

// ============================================================================
// BÍBLIA RÁPIDA ("jo 3 16") + IMPORTAÇÃO DE BÍBLIA JSON OFFLINE
// ============================================================================
async function projLoadImportedBibleFromDb() {
  try {
    const saved = await dbGet("catalog", "doxaBibleJson_v1");
    if (saved) {
      projImportedBible = saved;
      const st = document.getElementById("proj-bible-status");
      if (st) st.textContent = `✓ Bíblia completa offline (${saved.length} livros)`;
    }
  } catch (e) {}
}

function projImportBibleJson(input) {
  if (!input.files || !input.files[0]) return;
  const reader = new FileReader();
  reader.onload = async (e) => {
    try {
      const parsed = JSON.parse(String(e.target.result || "").replace(/^\uFEFF/, ""));
      if (!Array.isArray(parsed) || !parsed[0]?.chapters) {
        alert("Formato JSON não reconhecido. Use uma Bíblia JSON padrão (ex: abbrev, name, chapters).");
        return;
      }
      projImportedBible = parsed;
      await dbPut("catalog", "doxaBibleJson_v1", parsed);
      const st = document.getElementById("proj-bible-status");
      if (st) st.textContent = `✓ Bíblia completa importada (${parsed.length} livros offline)`;
      alert(`Bíblia importada com sucesso (${parsed.length} livros salvos offline)!`);
    } catch (err) {
      alert("Erro ao ler arquivo JSON da Bíblia: " + err.message);
    }
  };
  reader.readAsText(input.files[0], "UTF-8");
  input.value = "";
}

function projSearchAndProjectBible(autoProject = true) {
  const inp = document.getElementById("proj-bible-input");
  const out = document.getElementById("proj-bible-preview");
  if (!inp) return;
  const raw = inp.value.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const m = raw.match(/^([1-3]?\s?[a-z]+)\s+(\d+)[\s:.]+(\d+)(?:\s*-\s*(\d+))?$/);
  if (!m) {
    if (out) out.textContent = "Digite no formato: jo 3 16  ou  sl 23 1  ou  rm 8 28";
    return;
  }
  const bookKey = m[1].replace(/\s+/g, "");
  const cap = parseInt(m[2], 10);
  const vStart = parseInt(m[3], 10);
  const vEnd = m[4] ? parseInt(m[4], 10) : vStart;

  let foundText = "", foundRef = "";
  if (Array.isArray(projImportedBible)) {
    const book = projImportedBible.find(b => {
      const ab = String(b.abbrev || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      const nm = String(b.name || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, "");
      return ab === bookKey || nm.startsWith(bookKey);
    });
    if (book && book.chapters && book.chapters[cap - 1]) {
      const verses = book.chapters[cap - 1];
      const slice = [];
      for (let v = vStart; v <= Math.min(vEnd, verses.length); v++) {
        if (verses[v - 1]) slice.push(verses[v - 1]);
      }
      if (slice.length) {
        foundText = slice.join(" ");
        foundRef = `${book.name || PROJ_BOOK_ALIASES[bookKey] || bookKey.toUpperCase()} ${cap}:${vStart}${vEnd > vStart ? "-" + vEnd : ""}`;
      }
    }
  }
  if (!foundText) {
    const built = PROJ_BUILTIN_VERSES[`${bookKey} ${cap} ${vStart}`];
    if (built) { foundText = built.text; foundRef = built.ref; }
  }
  if (!foundText) {
    if (out) out.textContent = `Versículo não encontrado na base rápida. Importe um JSON da Bíblia acima.`;
    return;
  }
  if (out) out.innerHTML = `<strong class="text-amber-300">${foundRef}:</strong> ${foundText}`;
  if (autoProject) {
    projState.mode = "bible";
    projState.text = foundText;
    projState.ref = foundRef;
    projState.nextText = "";
    projBroadcastState();
  }
}

// ============================================================================
// CRONÔMETRO & PIX / AVISOS
// ============================================================================
function projFormatTimer(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function projSetTimerPreset(mins) {
  projTimerSeconds = Math.max(10, Math.round(Number(mins) * 60));
  projState.timerFormatted = projFormatTimer(projTimerSeconds);
  const el = document.getElementById("proj-timer-display");
  if (el) el.textContent = projState.timerFormatted;
  if (projState.mode === "timer") projBroadcastState();
}

function projToggleTimerRun() {
  const btn = document.getElementById("proj-btn-timer-run");
  if (projTimerRunning) {
    projTimerRunning = false;
    clearInterval(projTimerInterval); projTimerInterval = null;
    if (btn) btn.textContent = "▶ Iniciar";
  } else {
    projTimerRunning = true;
    if (btn) btn.textContent = "❚❚ Pausar";
    projTimerInterval = setInterval(() => {
      if (projTimerSeconds > 0) projTimerSeconds--;
      else projToggleTimerRun();
      projState.timerFormatted = projFormatTimer(projTimerSeconds);
      const el = document.getElementById("proj-timer-display");
      if (el) el.textContent = projState.timerFormatted;
      if (projState.mode === "timer") projBroadcastState();
    }, 1000);
  }
}

function projSendTimerToTelao() {
  projState.timerLabel = (document.getElementById("proj-timer-label-inp")?.value || "O CULTO COMEÇA EM").trim();
  projState.timerFormatted = projFormatTimer(projTimerSeconds);
  projState.mode = "timer";
  projBroadcastState();
}

function projSendPixToTelao() {
  const title = (document.getElementById("proj-pix-title-inp")?.value || "CONTRIBUIÇÃO / PIX").trim();
  const key = (document.getElementById("proj-pix-key-inp")?.value || "").trim();
  const msg = (document.getElementById("proj-pix-msg-inp")?.value || "").trim();
  projState.pixTitle = title;
  projState.pixKey = key;
  projState.pixMsg = msg;
  projState.pixQrUrl = key ? `https://api.qrserver.com/v1/create-qr-code/?size=360x360&data=${encodeURIComponent(key)}` : "";
  projState.mode = "pix";
  try { localStorage.setItem("doxa_proj_pix_cfg", JSON.stringify({ title, key, msg })); } catch (e) {}
  projBroadcastState();
}

function projSwitchExtraTab(tab) {
  ["bible", "timer", "pix"].forEach(t => {
    document.getElementById(`proj-extra-${t}`)?.classList.toggle("hidden", t !== tab);
    document.getElementById(`proj-extratab-${t}`)?.classList.toggle("active", t === tab);
  });
}

// ============================================================================
// MONTAGEM DO DOM DA ABA 'PROJEÇÃO' + ATALHOS DE TECLADO
// ============================================================================
function ensureProjecaoDomAndNav() {
  try { projReaperUrl = (localStorage.getItem("doxa_reaper_remote_url") || "http://127.0.0.1:8080").trim().replace(/\/+$/, ""); } catch (e) {}
  const mainEl = document.querySelector("main");
  if (mainEl && !document.getElementById("view-projecao")) {
    const sec = document.createElement("section");
    sec.id = "view-projecao";
    sec.className = "hidden space-y-3.5 pb-20";
    sec.innerHTML = `
      <!-- TOPO DO OPERADOR + PONTE REAPER -->
      <div class="bg-slate-900 border border-amber-500/40 rounded-2xl p-3.5 space-y-3 shadow-xl">
        <div class="flex flex-wrap items-center justify-between gap-2.5">
          <div class="flex items-center gap-2.5">
            <div class="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-300 text-lg shrink-0">
              <i class="fa-solid fa-tv"></i>
            </div>
            <div>
              <h2 class="text-sm sm:text-base font-black text-white leading-tight">DOXA Projeção v1.1 — Telão + Bateria REAPER + Remote</h2>
              <p class="text-[11px] text-slate-400">Atalhos: <strong>Espaço</strong> (Avançar) • <strong>S</strong> (Logo) • <strong>B</strong> (Preto) • <strong>E</strong> (Editar)</p>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-1.5">
            <button type="button" onclick="projOpenTelaoWindow()" class="px-3.5 py-2 rounded-xl bg-amber-500 text-black text-xs font-black flex items-center gap-1.5 shadow">
              <i class="fa-solid fa-display"></i><span>Abrir Telão (2ª Tela)</span>
            </button>
            <button type="button" onclick="projOpenObsWindow('retorno')" class="px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-amber-300 text-xs font-bold">🎤 Retorno</button>
            <button type="button" onclick="projOpenObsWindow('obs')" class="px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold">📡 OBS</button>
          </div>
        </div>

        <!-- BARRA DIRETA DE CONEXÃO COM O REAPER -->
        <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800">
          <span class="px-2.5 py-1.5 rounded-xl bg-black border border-amber-500/40 text-[11px] font-extrabold text-amber-300 flex items-center gap-1.5 shrink-0">
            <span id="proj-reaper-dot" class="w-2.5 h-2.5 rounded-full bg-zinc-600 inline-block"></span>
            <span id="proj-reaper-status">REAPER: Offline</span>
          </span>
          <input type="url" id="proj-reaper-url-inp" value="${projReaperUrl}" placeholder="http://127.0.0.1:8080 ou http://IP:8080" class="flex-1 min-w-[180px] px-3 py-1.5 bg-black border border-slate-700 rounded-xl text-xs text-white font-mono" />
          <button type="button" onclick="projConnectReaperBridge()" class="px-3 py-1.5 rounded-xl bg-amber-500 text-black text-xs font-black">🔌 Conectar REAPER</button>
          <button type="button" id="proj-btn-reaper-lyrics" onclick="projToggleReaperLyrics()" class="px-2.5 py-1.5 rounded-xl bg-amber-500 text-black text-xs font-black">⚡ Letra REAPER: ON</button>
        </div>

        <div id="proj-reaper-mixed-warn" class="hidden p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-[11px] text-amber-200">
          <strong class="text-amber-300">⚠️ Bloqueio HTTPS → HTTP no navegador:</strong> clique no ícone de <strong>Cadeado/Ajustes</strong> ao lado do endereço do site → <strong>Configurações do site</strong> → <strong>Conteúdo não seguro</strong> → <strong>Permitir</strong>, e clique em <strong>Conectar REAPER</strong>. Certifique-se também de rodar <code>DOXA_Playlist_Sync.lua (v3.4)</code> no REAPER.
        </div>
      </div>

      <!-- GRADE PRINCIPAL DE 3 COLUNAS -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">

        <!-- COLUNA 1: ROTEIRO DO CULTO & BUSCA FORA DO ROTEIRO -->
        <div class="lg:col-span-3 bg-slate-900 border border-slate-800 rounded-2xl p-3.5 space-y-3 shadow-lg">
          <span class="text-[11px] font-black uppercase tracking-wider text-amber-300 block">1. Roteiro & Improviso</span>
          <select id="proj-rep-select" onchange="projLoadRepertorioIntoQueue(this.value)" class="w-full px-2.5 py-2 bg-black border border-slate-700 rounded-xl text-xs text-white font-bold"></select>
          <div class="relative">
            <input type="text" id="proj-quick-search-inp" oninput="projSearchCatalogInput(this.value)" placeholder="Buscar música fora do roteiro..." class="w-full px-3 py-2 bg-black border border-slate-700 rounded-xl text-xs text-white" />
            <div id="proj-quick-search-drop" class="hidden absolute left-0 right-0 mt-1 bg-slate-950 border border-amber-500/40 rounded-xl shadow-2xl max-h-56 overflow-y-auto z-30"></div>
          </div>
          <div id="proj-queue-list" class="space-y-1.5 max-h-[420px] overflow-y-auto custom-scroll pr-1"></div>
        </div>

        <!-- COLUNA 2: SLIDES DA MÚSICA (OPERAÇÃO NA BARRA DE ESPAÇO) -->
        <div class="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-3.5 space-y-3 shadow-lg">
          <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
            <span id="proj-current-song-title" class="text-xs font-black uppercase text-amber-300 truncate">2. Frases no Telão</span>
            <div class="flex items-center gap-1.5">
              <select onchange="projChangeLinesSplit(this.value)" class="px-2 py-1 bg-black border border-slate-700 rounded-lg text-[10px] text-white font-bold">
                <option value="2" selected>2 linhas</option>
                <option value="4">4 linhas</option>
                <option value="1">1 linha</option>
              </select>
              <button type="button" onclick="projPasteLyricsModal()" class="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-amber-300 text-[11px] font-bold">📋 Colar Letra</button>
            </div>
          </div>

          <div class="grid grid-cols-5 gap-1.5">
            <button type="button" onclick="projStepSlide(-1)" class="py-2 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs font-black">◀ Ant</button>
            <button type="button" onclick="projStepSlide(1)" class="col-span-2 py-2 rounded-xl bg-amber-500 text-black text-xs font-black">▶ Próximo (Espaço)</button>
            <button type="button" onclick="projToggleStandbyLogo()" class="py-2 rounded-xl bg-slate-800 border border-amber-500/40 text-amber-300 text-xs font-extrabold" title="Atalho S">S • Logo</button>
            <button type="button" onclick="projToggleBlackout()" class="py-2 rounded-xl bg-black border border-slate-700 text-slate-300 text-xs font-extrabold" title="Atalho B">B • Preto</button>
          </div>

          <div id="proj-slides-list" class="space-y-2 max-h-[500px] overflow-y-auto custom-scroll pr-1"></div>
        </div>

        <!-- COLUNA 3: PRÉVIA AO VIVO + ÁUDIO REATIVO REAPER + TEMAS + BÍBLIA/PIX/TIMER -->
        <div class="lg:col-span-4 space-y-3.5">

          <!-- PRÉVIA AO VIVO DO TELÃO -->
          <div class="bg-slate-900 border border-amber-500/40 rounded-2xl p-3 space-y-2.5 shadow-xl">
            <div class="flex items-center justify-between">
              <span class="text-[11px] font-black uppercase text-amber-300">Prévia Ao Vivo (Telão)</span>
              <span id="proj-live-mode-pill" class="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-black">LOGO / DESCANSO</span>
            </div>
            <div class="relative w-full aspect-video rounded-xl overflow-hidden border border-amber-500/40 bg-black">
              <canvas id="proj-mini-canvas" class="w-full h-full block"></canvas>
              <div class="absolute inset-0 flex flex-col items-center justify-center p-4 text-center pointer-events-none">
                <img id="proj-mini-logo-img" class="hidden max-h-[55%] max-w-[65%] object-contain mb-1 drop-shadow" alt="Logo" />
                <div id="proj-mini-text" class="text-sm sm:text-base font-black text-white drop-shadow whitespace-pre-line leading-snug">DOXA • LOUVOR E ADORAÇÃO</div>
                <div id="proj-mini-ref" class="hidden text-[10px] font-extrabold text-amber-300 uppercase mt-1"></div>
              </div>
              <div id="proj-mini-black" class="hidden absolute inset-0 bg-black flex items-center justify-center text-[10px] text-zinc-500 font-bold">TELA LIMPA (PRETO)</div>
            </div>

            <!-- CONTROLES DE ÁUDIO REATIVO (DIRETO DA TRACK DE BATERIA DO REAPER — ZERO CONFLITO!) -->
            <div class="bg-black border border-slate-800 rounded-xl p-2.5 space-y-2">
              <div class="flex items-center gap-1.5">
                <button type="button" id="proj-btn-audio-reaper" onclick="projToggleAudioReaper()" class="px-3 py-2 rounded-xl bg-amber-500 text-black text-xs font-black flex-1" title="Lê os picos de Kick, Snare e Bateria direto do REAPER sem usar microfone">🥁 Bateria REAPER: ON</button>
                <button type="button" id="proj-btn-explosion" onclick="projAudioExplosion=!projAudioExplosion;this.classList.toggle('bg-amber-500',projAudioExplosion);this.classList.toggle('text-black',projAudioExplosion);projPushStateToReaperRemote();" class="px-2.5 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs font-extrabold text-amber-300" title="Aumenta a intensidade visual nos refrões">💥 Explosão</button>
                <button type="button" id="proj-btn-audio-mic" onclick="projToggleMicAudioReactive()" class="px-2.5 py-2 rounded-xl bg-slate-800 border border-slate-700 text-slate-300 text-xs font-bold" title="Opcional: usar microfone externo caso não esteja rodando o REAPER">🎙️ Mic</button>
              </div>
              <div class="flex items-center gap-2 text-[10px] text-slate-400 font-bold">
                <span>Ganho Visual:</span>
                <input type="range" min="0.5" max="2.5" step="0.1" value="1.25" oninput="projAudioSens=Number(this.value)" class="flex-1 h-1.5" />
              </div>
              <div class="grid grid-cols-2 gap-2 text-[10px] text-slate-400 font-bold">
                <div>Kick / Bumbo<div class="h-1.5 bg-slate-800 rounded-full overflow-hidden mt-0.5"><div id="proj-vu-kick" class="h-full bg-amber-400 transition-all duration-75" style="width:0%"></div></div></div>
                <div>Snare / Caixa<div class="h-1.5 bg-slate-800 rounded-full overflow-hidden mt-0.5"><div id="proj-vu-snare" class="h-full bg-white transition-all duration-75" style="width:0%"></div></div></div>
              </div>
            </div>
          </div>

          <!-- TEMAS ANIMADOS & VISUAL -->
          <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3 space-y-2.5 shadow-lg">
            <div class="flex items-center justify-between gap-2">
              <span class="text-[11px] font-black uppercase text-amber-300">Temas Animados (60fps)</span>
              <label class="px-2 py-1 rounded-lg bg-black border border-slate-700 text-[10px] font-bold text-amber-300 cursor-pointer">
                📂 Vídeo/Img Local
                <input type="file" accept="video/*,image/*" class="hidden" onchange="projHandleCustomBgUpload(this)" />
              </label>
            </div>
            <div id="proj-themes-grid" class="grid grid-cols-2 gap-1.5"></div>
            <div class="grid grid-cols-2 gap-1.5 pt-1.5 border-t border-slate-800 text-[11px]">
              <select onchange="projState.textStyle=this.value;projBroadcastState();" class="px-2 py-1 bg-black border border-slate-700 rounded-lg text-amber-300 font-bold" title="Estilo da Letra">
                <option value="conferencia" selected>Estilo: Conferência</option>
                <option value="impacto">Estilo: Impacto LED</option>
                <option value="adoracao">Estilo: Adoração Serif</option>
                <option value="minimal">Estilo: Minimalista</option>
                <option value="doxa_gold">Estilo: DOXA Gold</option>
              </select>
              <select onchange="projState.textAnim=this.value;projBroadcastState();" class="px-2 py-1 bg-black border border-slate-700 rounded-lg text-white font-bold" title="Animação de Entrada">
                <option value="blur" selected>Anim: Glow / Blur</option>
                <option value="slide">Anim: Subir Suave</option>
                <option value="zoom">Anim: Zoom Cinema</option>
                <option value="instant">Anim: Instantâneo (0ms)</option>
              </select>
            </div>
            <div class="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
              <div class="flex items-center gap-1.5">
                <span class="text-slate-400 font-bold">Fonte:</span>
                <input type="range" min="0.7" max="1.45" step="0.05" value="1" oninput="projState.fontScale=Number(this.value);projBroadcastState();" class="w-20" />
              </div>
              <label class="flex items-center gap-1 text-slate-300 font-bold cursor-pointer">
                <input type="checkbox" onchange="projState.uppercase=this.checked;projBroadcastState();" /><span>CAIXA ALTA</span>
              </label>
              <button type="button" onclick="projState.position=projState.position==='center'?'bottom':'center';this.textContent=projState.position==='center'?'Pos: Centro':'Pos: Baixo';projBroadcastState();" class="px-2 py-0.5 rounded bg-black border border-slate-700 text-amber-300 font-bold">Pos: Centro</button>
            </div>
            <div class="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-800 text-[11px]">
              <label class="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 font-extrabold cursor-pointer">
                🖼️ Carregar Logo
                <input type="file" accept="image/*" class="hidden" onchange="projHandleCustomLogoUpload(this)" />
              </label>
              <label class="flex items-center gap-1 text-slate-300 font-bold cursor-pointer">
                <input type="checkbox" onchange="projState.hideLogoText=this.checked;projBroadcastState();" /><span>Só a imagem (sem texto)</span>
              </label>
            </div>
          </div>

          <!-- FERRAMENTAS DE CULTO: BÍBLIA / CRONÔMETRO / PIX -->
          <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3 space-y-2.5 shadow-lg">
            <div class="flex items-center gap-1 bg-black p-1 rounded-xl border border-slate-800">
              <button type="button" id="proj-extratab-bible" onclick="projSwitchExtraTab('bible')" class="doxa-chip active flex-1 text-[11px] py-1">📖 Bíblia</button>
              <button type="button" id="proj-extratab-timer" onclick="projSwitchExtraTab('timer')" class="doxa-chip flex-1 text-[11px] py-1">⏱️ Timer</button>
              <button type="button" id="proj-extratab-pix" onclick="projSwitchExtraTab('pix')" class="doxa-chip flex-1 text-[11px] py-1">💳 Pix/Aviso</button>
            </div>

            <div id="proj-extra-bible" class="space-y-2">
              <div class="flex gap-1.5">
                <input type="text" id="proj-bible-input" onkeydown="if(event.key==='Enter')projSearchAndProjectBible(true)" placeholder="Ex: jo 3 16  ou  sl 23 1" class="flex-1 px-2.5 py-1.5 bg-black border border-slate-700 rounded-xl text-xs text-white font-bold" />
                <button type="button" onclick="projSearchAndProjectBible(true)" class="px-3 py-1.5 rounded-xl bg-amber-500 text-black text-xs font-black">Projetar</button>
              </div>
              <div id="proj-bible-preview" class="text-[11px] text-slate-300 bg-black border border-slate-800 rounded-xl p-2 min-h-[42px]">Digite a referência (ex: <code>jo 3 16</code>) e aperte Enter.</div>
              <div class="flex items-center justify-between text-[10px]">
                <span id="proj-bible-status" class="text-slate-400">Base rápida ativa (24 versículos)</span>
                <label class="text-amber-300 font-bold cursor-pointer underline">
                  Importar Bíblia .JSON
                  <input type="file" accept=".json,application/json" class="hidden" onchange="projImportBibleJson(this)" />
                </label>
              </div>
            </div>

            <div id="proj-extra-timer" class="hidden space-y-2">
              <input type="text" id="proj-timer-label-inp" value="O CULTO COMEÇA EM" class="w-full px-2.5 py-1.5 bg-black border border-slate-700 rounded-xl text-xs text-white font-bold" />
              <div class="flex items-center justify-between bg-black border border-slate-800 rounded-xl px-3 py-2">
                <span id="proj-timer-display" class="font-mono text-2xl font-black text-amber-300">05:00</span>
                <div class="flex gap-1">
                  <button type="button" onclick="projSetTimerPreset(5)" class="px-2 py-1 rounded bg-slate-800 text-[10px] font-bold text-white">5m</button>
                  <button type="button" onclick="projSetTimerPreset(10)" class="px-2 py-1 rounded bg-slate-800 text-[10px] font-bold text-white">10m</button>
                  <button type="button" onclick="projSetTimerPreset(15)" class="px-2 py-1 rounded bg-slate-800 text-[10px] font-bold text-white">15m</button>
                </div>
              </div>
              <div class="grid grid-cols-2 gap-1.5">
                <button type="button" id="proj-btn-timer-run" onclick="projToggleTimerRun()" class="py-2 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs font-extrabold">▶ Iniciar</button>
                <button type="button" onclick="projSendTimerToTelao()" class="py-2 rounded-xl bg-amber-500 text-black text-xs font-black">📺 Projetar Timer</button>
              </div>
            </div>

            <div id="proj-extra-pix" class="hidden space-y-2">
              <input type="text" id="proj-pix-title-inp" value="CONTRIBUIÇÃO / PIX" placeholder="Título do aviso ou Pix" class="w-full px-2.5 py-1.5 bg-black border border-slate-700 rounded-xl text-xs text-white font-bold" />
              <input type="text" id="proj-pix-key-inp" placeholder="Chave Pix (gera QR Code automático)" class="w-full px-2.5 py-1.5 bg-black border border-slate-700 rounded-xl text-xs text-amber-300 font-mono" />
              <textarea id="proj-pix-msg-inp" rows="2" placeholder="Mensagem / Titular / Aviso do culto..." class="w-full px-2.5 py-1.5 bg-black border border-slate-700 rounded-xl text-xs text-white"></textarea>
              <button type="button" onclick="projSendPixToTelao()" class="w-full py-2 rounded-xl bg-amber-500 text-black text-xs font-black">📺 Projetar Pix / Aviso</button>
            </div>
          </div>

        </div>
      </div>
    `;
    mainEl.appendChild(sec);

    try {
      const savedPix = JSON.parse(localStorage.getItem("doxa_proj_pix_cfg") || "null");
      if (savedPix) {
        document.getElementById("proj-pix-title-inp").value = savedPix.title || "CONTRIBUIÇÃO / PIX";
        document.getElementById("proj-pix-key-inp").value = savedPix.key || "";
        document.getElementById("proj-pix-msg-inp").value = savedPix.msg || "";
      }
    } catch (e) {}

    const miniCanvas = document.getElementById("proj-mini-canvas");
    if (miniCanvas && window.createDoxaThemeRenderer) {
      projPreviewRenderer = window.createDoxaThemeRenderer(miniCanvas, { maxWidth: 480, fps: 24 });
      projPreviewRenderer.start();
    }
    projRenderThemesGrid();
    projLoadImportedBibleFromDb();
  }

  const topRemote = document.getElementById("tab-remote") || document.getElementById("tab-vs");
  if (topRemote && !document.getElementById("tab-projecao")) {
    const b = document.createElement("button");
    b.id = "tab-projecao";
    b.type = "button";
    b.onclick = () => switchTab("projecao");
    b.className = "px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 text-slate-300 hover:text-white";
    b.innerHTML = `<i class="fa-solid fa-tv text-amber-400"></i><span>Projeção</span>`;
    topRemote.insertAdjacentElement("afterend", b);
  }

  const drawerRemote = document.getElementById("drawer-tab-remote") || document.getElementById("drawer-tab-vs");
  if (drawerRemote && !document.getElementById("drawer-tab-projecao")) {
    const db = document.createElement("button");
    db.id = "drawer-tab-projecao";
    db.type = "button";
    db.onclick = () => { if (typeof closeSideDrawer === "function") closeSideDrawer(); switchTab("projecao"); };
    db.className = "w-full px-3.5 py-2.5 rounded-xl text-left text-sm font-semibold flex items-center justify-between text-slate-300 hover:bg-slate-800";
    db.innerHTML = `<span class="flex items-center gap-3"><i class="fa-solid fa-tv w-5 text-center text-amber-400"></i><span>DOXA Projeção (Telão)</span></span><span class="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-bold">v1.1</span>`;
    drawerRemote.insertAdjacentElement("afterend", db);
  }
}

document.addEventListener("keydown", (e) => {
  const v = document.getElementById("view-projecao");
  if (!v || v.classList.contains("hidden")) return;
  const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : "";
  if (tag === "input" || tag === "textarea" || tag === "select") return;

  if (e.code === "Space" || e.key === "ArrowRight" || e.key === "ArrowDown") {
    e.preventDefault();
    projStepSlide(1);
  } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
    e.preventDefault();
    projStepSlide(-1);
  } else if (e.key === "s" || e.key === "S") {
    e.preventDefault();
    projToggleStandbyLogo();
  } else if (e.key === "b" || e.key === "B") {
    e.preventDefault();
    projToggleBlackout();
  } else if (e.key === "e" || e.key === "E") {
    e.preventDefault();
    projEditSlide();
  }
});

const _prevSwitchTabBeforeProj = switchTab;
switchTab = function(tab) {
  ensureProjecaoDomAndNav();
  if (tab === "projecao") {
    ["musicas", "repertorios", "midi", "vs", "pedidos", "relatorios", "gdrum", "pads", "partituras", "medleys", "celula", "ensaio", "remote", "projecao"].forEach(t => {
      document.getElementById(`view-${t}`)?.classList.toggle("hidden", t !== "projecao");
    });
    const pill = document.getElementById("active-tab-pill");
    if (pill) pill.textContent = "DOXA Projeção";
    document.getElementById("stage-pro-toolbar")?.classList.add("hidden");
    projPopulateRepertoriosSelect();
    projBroadcastState();
    // Conecta automaticamente ao REAPER ao abrir a aba Projeção!
    if (!projReaperPollTimer && projReaperUrl) {
      projConnectReaperBridge();
    }
    window.scrollTo({ top: 0 });
    return;
  }
  document.getElementById("view-projecao")?.classList.add("hidden");
  _prevSwitchTabBeforeProj(tab);
};

ensureProjecaoDomAndNav();
