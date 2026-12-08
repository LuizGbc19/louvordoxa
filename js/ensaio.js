
// ============================================================================
// DOXA v6.0.0 — ABA ENSAIO (CHECKLIST + TERMÔMETRO DE FLUXO + ANOTAÇÕES NO PDF)
//               + CADASTRO DE INTEGRANTES + RELATÓRIO MENSAL + PEDIDOS -> BANCO
// ============================================================================
let ensaioNotesStore = {}; // repKey -> { generalNotes: "", songNotes: { idx: "" }, updatedAt }
let teamMembersList = [];  // [{ id, nome, funcao, whatsapp }]
let selectedEnsaioRepId = null;

async function loadEnsaioAndTeamData() {
  try {
    const n = await dbGet("catalog", "doxaEnsaioNotes_v1");
    if (n && typeof n === "object") ensaioNotesStore = n;
    const m = await dbGet("catalog", "doxaTeamMembers_v1");
    if (Array.isArray(m)) teamMembersList = m;
  } catch (e) {}
}

function getEnsaioKey(rep) {
  if (!rep) return "";
  return "ENSAIO_" + getRepRosterKey(rep);
}

function getEnsaioDataForRep(rep) {
  if (!rep) return { generalNotes: "", songNotes: {} };
  const k = getEnsaioKey(rep);
  if (!ensaioNotesStore[k]) ensaioNotesStore[k] = { generalNotes: "", songNotes: {}, updatedAt: Date.now() };
  return ensaioNotesStore[k];
}

async function saveEnsaioDataStore() {
  try { await dbPut("catalog", "doxaEnsaioNotes_v1", ensaioNotesStore); } catch (e) {}
}

async function saveTeamMembersStore() {
  try { await dbPut("catalog", "doxaTeamMembers_v1", teamMembersList); } catch (e) {}
}

function updateEnsaioGeneralNote(repId, textVal) {
  const rep = repertorios.find(r => Number(r.id) === Number(repId));
  if (!rep) return;
  const data = getEnsaioDataForRep(rep);
  data.generalNotes = textVal;
  data.updatedAt = Date.now();
  saveEnsaioDataStore();
}

function updateEnsaioSongNote(repId, songIdx, textVal) {
  const rep = repertorios.find(r => Number(r.id) === Number(repId));
  if (!rep) return;
  const data = getEnsaioDataForRep(rep);
  if (!data.songNotes) data.songNotes = {};
  data.songNotes[songIdx] = textVal;
  data.updatedAt = Date.now();
  saveEnsaioDataStore();
}

// ----------------------------------------------------------------------------
// TERMÔMETRO DE FLUXO DO REPERTÓRIO (HARMONIA + CURVA DE BPM)
// ----------------------------------------------------------------------------
const FIFTHS_CIRCLE_POS = {
  "C": 0, "G": 1, "D": 2, "A": 3, "E": 4, "B": 5, "F#": 6, "Gb": 6,
  "C#": 7, "Db": 7, "Ab": 8, "G#": 8, "Eb": 9, "D#": 9, "Bb": 10, "A#": 10, "F": 11
};

function getMajorEquivalentRoot(tomStr) {
  if (!tomStr || tomStr === "-") return null;
  const clean = String(tomStr).trim().split("/")[0].trim();
  const m = clean.match(/^([A-G][#b]?)(m(?!aj))?/i);
  if (!m) return null;
  let root = m[1].charAt(0).toUpperCase() + (m[1].slice(1) || "");
  const isMinor = !!m[2];
  if (isMinor) root = transposeSingleNote(root, 3);
  return root;
}

function getHarmonicCircleDistance(tomA, tomB) {
  const rA = getMajorEquivalentRoot(tomA);
  const rB = getMajorEquivalentRoot(tomB);
  if (!rA || !rB || FIFTHS_CIRCLE_POS[rA] === undefined || FIFTHS_CIRCLE_POS[rB] === undefined) return 0;
  const diff = Math.abs(FIFTHS_CIRCLE_POS[rA] - FIFTHS_CIRCLE_POS[rB]);
  return Math.min(diff, 12 - diff); // 0 = mesmo tom/relativa, 1 = vizinho suave, 4..6 = salto brusco
}

function buildRepertoireFlowHtml(rep) {
  const items = (rep && rep.itens) ? rep.itens : [];
  if (items.length < 2) {
    return `<p class="text-xs text-slate-400">Adicione ao menos 2 músicas ao culto para analisar transições de tom e andamento.</p>`;
  }

  const alerts = [];
  const bpmCurve = [];
  let slowStreak = 0, fastStreak = 0;

  items.forEach((it, i) => {
    const info = getResolvedSongDetails(it);
    const bpm = extractNumericBpm(info.tempo) || 0;
    bpmCurve.push({ idx: i + 1, musica: info.musica, tom: info.tom || "-", bpm });

    if (bpm > 0 && bpm < 78) { slowStreak++; fastStreak = 0; }
    else if (bpm > 112) { fastStreak++; slowStreak = 0; }
    else { slowStreak = 0; fastStreak = 0; }

    if (slowStreak === 3) {
      alerts.push({ type: "BPM", msg: `Sequência de 3 músicas lentas seguidas até "${info.musica}" (${bpm} BPM). Avalie intercalar ou usar dinâmica crescente.` });
    }
    if (fastStreak === 3) {
      alerts.push({ type: "BPM", msg: `Sequência de 3 músicas rápidas seguidas até "${info.musica}" (${bpm} BPM). Cuide do fôlego vocal/congregacional.` });
    }

    if (i > 0) {
      const prevInfo = getResolvedSongDetails(items[i - 1]);
      const dist = getHarmonicCircleDistance(prevInfo.tom, info.tom);
      if (dist >= 4) {
        alerts.push({
          type: "TOM",
          msg: `Salto harmônico forte entre #${i} "${prevInfo.musica}" (${prevInfo.tom}) → #${i + 1} "${info.musica}" (${info.tom}). Sugestão: usar Continuous Pad de transição ou ajustar 1/2 tom.`
        });
      }
    }
  });

  const barsHtml = bpmCurve.map(b => {
    const pct = b.bpm ? Math.min(100, Math.max(18, Math.round(((b.bpm - 50) / 110) * 100))) : 30;
    return `
      <div class="flex flex-col items-center gap-1 flex-1 min-w-[64px]">
        <span class="text-[10px] font-black text-amber-300">${b.bpm ? b.bpm : "?"}</span>
        <div class="w-full h-16 bg-black border border-slate-800 rounded-lg flex items-end p-1">
          <div class="w-full rounded bg-amber-500" style="height:${pct}%"></div>
        </div>
        <span class="text-[10px] font-bold text-white truncate max-w-full" title="${b.musica}">${b.idx}. ${b.tom}</span>
      </div>`;
  }).join("");

  const alertsHtml = alerts.length > 0
    ? alerts.map(a => `<div class="px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-500/30 text-xs text-amber-200"><strong class="text-amber-300 mr-1">[${a.type}]</strong>${a.msg}</div>`).join("")
    : `<div class="px-3 py-2 rounded-xl bg-black border border-amber-500/30 text-xs text-amber-300 font-bold">✓ Fluxo equilibrado! Sem saltos bruscos de tonalidade ou excesso de músicas no mesmo andamento.</div>`;

  return `
    <div class="space-y-3">
      <div class="flex items-end gap-2 overflow-x-auto pb-1 custom-scroll">${barsHtml}</div>
      <div class="space-y-1.5">${alertsHtml}</div>
    </div>`;
}

// ----------------------------------------------------------------------------
// CADASTRO DE INTEGRANTES DA EQUIPE + ESCALA POR CHIPS + WHATSAPP INDIVIDUAL
// ----------------------------------------------------------------------------
function addOrUpdateTeamMember(e) {
  if (e) e.preventDefault();
  const nome = (document.getElementById("member-nome")?.value || "").trim();
  const funcao = (document.getElementById("member-funcao")?.value || "Vocal").trim();
  const whatsapp = (document.getElementById("member-whats")?.value || "").replace(/\D/g, "");
  if (!nome) return;

  const existing = teamMembersList.find(m => m.nome.toLowerCase() === nome.toLowerCase());
  if (existing) {
    existing.funcao = funcao;
    existing.whatsapp = whatsapp;
  } else {
    teamMembersList.push({ id: Date.now(), nome, funcao, whatsapp });
  }
  teamMembersList.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  saveTeamMembersStore();
  document.getElementById("member-nome").value = "";
  document.getElementById("member-whats").value = "";
  renderEnsaioTeamRosterPanel();
  renderRelatorios();
}

function deleteTeamMember(id) {
  teamMembersList = teamMembersList.filter(m => Number(m.id) !== Number(id));
  saveTeamMembersStore();
  renderEnsaioTeamRosterPanel();
  renderRelatorios();
}

function toggleMemberInRepRoster(repId, memberName, targetGroup) {
  const rep = repertorios.find(r => Number(r.id) === Number(repId));
  if (!rep) return;
  const rst = getRosterForRep(rep);
  const field = targetGroup === "VOCAL" ? "vocais" : "banda";
  const currentList = String(rst[field] || "").split(/[,;]+/).map(s => s.trim()).filter(Boolean);
  const idx = currentList.findIndex(x => x.toLowerCase() === memberName.toLowerCase());
  if (idx >= 0) currentList.splice(idx, 1);
  else currentList.push(memberName);

  rst[field] = currentList.join(", ");
  if (field === "vocais") rep.escalaVocais = rst.vocais;
  else rep.escalaBanda = rst.banda;

  rosterDirectory["ID_" + rep.id] = rst;
  rosterDirectory[getRepRosterKey(rep)] = rst;
  saveRosterDirectory();
  renderEnsaioTeamRosterPanel();
  renderFeaturedRepertorio();
  renderRelatorios();
}

function sendIndividualWhatsAppNotice(repId, memberId) {
  const rep = repertorios.find(r => Number(r.id) === Number(repId));
  const mem = teamMembersList.find(m => Number(m.id) === Number(memberId));
  if (!rep || !mem) return;
  const dObj = parseRepDate(rep.dia);
  const dateStr = dObj ? formatDatePtBr(dObj) : rep.dia;
  const songsLines = (rep.itens || []).map((it, i) => {
    const info = getResolvedSongDetails(it);
    return `${i + 1}. ${info.musica} (Tom: ${info.tom || "-"})`;
  }).join("\n");
  const msg = `Olá, *${mem.nome}*! 🙏\nVocê está escalado(a) no *DOXA* como *${mem.funcao}* para o culto de *${dateStr} (${rep.culto})*.\n*Tema:* ${rep.tema || "-"}\n\n*Repertório:*\n${songsLines}\n\nQualquer dúvida, nos avise!`;
  const phone = mem.whatsapp ? (mem.whatsapp.startsWith("55") ? mem.whatsapp : "55" + mem.whatsapp) : "";
  const url = phone
    ? `https://api.whatsapp.com/send?phone=${phone}&text=${encodeURIComponent(msg)}`
    : `https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`;
  window.open(url, "_blank");
}

function renderEnsaioTeamRosterPanel() {
  const box = document.getElementById("ensaio-team-panel");
  if (!box) return;
  const rep = repertorios.find(r => Number(r.id) === Number(selectedEnsaioRepId)) || findNextUpcomingRepertorio();
  if (!rep) return;
  const rst = getRosterForRep(rep);
  const vocaisSet = new Set(String(rst.vocais || "").split(/[,;]+/).map(s => s.trim().toLowerCase()).filter(Boolean));
  const bandaSet = new Set(String(rst.banda || "").split(/[,;]+/).map(s => s.trim().toLowerCase()).filter(Boolean));

  const chipsHtml = teamMembersList.length === 0
    ? `<p class="text-xs text-slate-400">Cadastre os integrantes da equipe abaixo para escalar com 1 clique e enviar aviso individual no WhatsApp.</p>`
    : `<div class="flex flex-wrap gap-2">${teamMembersList.map(m => {
        const isVocalRole = /vocal|ministro|cantor/i.test(m.funcao);
        const group = isVocalRole ? "VOCAL" : "BANDA";
        const isSelected = isVocalRole ? vocaisSet.has(m.nome.toLowerCase()) : bandaSet.has(m.nome.toLowerCase());
        const safeName = m.nome.replace(/'/g, "\\'");
        return `
          <div class="inline-flex items-center gap-1">
            <button type="button" onclick="toggleMemberInRepRoster(${rep.id}, '${safeName}', '${group}')" class="doxa-chip ${isSelected ? 'active' : ''}">
              <span>${m.nome}</span>
              <span class="text-[9px] opacity-75">(${m.funcao})</span>
            </button>
            ${isSelected ? `<button type="button" onclick="sendIndividualWhatsAppNotice(${rep.id}, ${m.id})" class="w-6 h-6 rounded-full bg-slate-800 border border-amber-500/40 text-amber-300 text-[10px] flex items-center justify-center" title="Enviar aviso individual no WhatsApp"><i class="fa-brands fa-whatsapp"></i></button>` : ""}
            ${isAdmin ? `<button type="button" onclick="deleteTeamMember(${m.id})" class="text-[10px] text-slate-500 hover:text-rose-400 px-1" title="Remover cadastro">×</button>` : ""}
          </div>`;
      }).join("")}</div>`;

  box.innerHTML = `
    <div class="space-y-3">
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs bg-black border border-slate-800 rounded-xl p-3">
        <div><span class="text-[10px] uppercase font-bold text-amber-300 block">Vocais Escalados</span><strong class="text-white">${rst.vocais || "Nenhum selecionado"}</strong></div>
        <div><span class="text-[10px] uppercase font-bold text-amber-300 block">Banda Escalada</span><strong class="text-white">${rst.banda || "Nenhum selecionado"}</strong></div>
      </div>
      ${chipsHtml}
      <form onsubmit="addOrUpdateTeamMember(event)" class="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2 border-t border-slate-800">
        <input type="text" id="member-nome" required placeholder="Nome do integrante..." class="sm:col-span-4 px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white" />
        <select id="member-funcao" class="sm:col-span-3 px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white">
          <option value="Vocal">Vocal</option>
          <option value="Teclado">Teclado</option>
          <option value="Violão">Violão</option>
          <option value="Guitarra">Guitarra</option>
          <option value="Baixo">Baixo</option>
          <option value="Bateria">Bateria</option>
          <option value="Mídia / Som">Mídia / Som</option>
        </select>
        <input type="text" id="member-whats" placeholder="WhatsApp (DDD+Nº)" class="sm:col-span-3 px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white" />
        <button type="submit" class="sm:col-span-2 py-1.5 px-3 rounded-xl bg-amber-500 text-black text-xs font-black">+ Salvar</button>
      </form>
    </div>`;
}

// ----------------------------------------------------------------------------
// RENDERIZAÇÃO PRINCIPAL DA ABA ENSAIO (CHECKLIST + FLUXO + ANOTAÇÕES + ESCALA)
// ----------------------------------------------------------------------------
async function renderEnsaioView() {
  ensureEnsaioDomAndNav();
  const sel = document.getElementById("ensaio-rep-select");
  if (sel) {
    sel.innerHTML = repertorios.map(r => `<option value="${r.id}">${r.dia} (${r.culto}) — ${r.tema}</option>`).join("");
    if (!selectedEnsaioRepId) {
      const next = findNextUpcomingRepertorio();
      if (next) selectedEnsaioRepId = next.id;
    }
    if (selectedEnsaioRepId) sel.value = selectedEnsaioRepId;
  }

  const rep = repertorios.find(r => Number(r.id) === Number(selectedEnsaioRepId)) || findNextUpcomingRepertorio();
  if (!rep) return;
  selectedEnsaioRepId = rep.id;

  // Carrega memórias de MIDI, Guia e VS para o Checklist de Prontidão
  const savedMidis = (await dbGet("catalog", "midiAutomations")) || customMidiMemory || {};
  const savedGuides = (await dbGet("catalog", "guideAutomations")) || customGuideMemory || {};
  const ensaioData = getEnsaioDataForRep(rep);

  const genTa = document.getElementById("ensaio-general-notes");
  if (genTa) {
    genTa.value = ensaioData.generalNotes || "";
    genTa.oninput = () => updateEnsaioGeneralNote(rep.id, genTa.value);
  }

  // 1. Checklist de Prontidão + Anotação por Música (lê também arquivos reais da pasta VS no Drive!)
  const items = rep.itens || [];
  if (vsFolders.length === 0 && navigator.onLine && scriptUrl) {
    try { await loadVsFolders(false); } catch (e) {}
  }

  // Carrega (do cache ou do Drive em paralelo) a lista de faixas de cada pasta VS do culto para detectar .mid e Guia reais
  const vsFolderTracksMap = {};
  await Promise.all(items.map(async (it) => {
    const info = getResolvedSongDetails(it);
    const fRef = findBestFolderMatch(info.musica, info.autor, vsFolders);
    if (!fRef) return;
    let fData = await dbGet("catalog", "vsFolder_" + fRef);
    if ((!fData || !Array.isArray(fData.faixas)) && navigator.onLine && scriptUrl) {
      try {
        const resF = await fetch(`${scriptUrl}?action=listarFaixasVs&folderRef=${encodeURIComponent(fRef)}`);
        const dF = await resF.json();
        if (dF && dF.status === "ok") {
          fData = dF;
          await dbPut("catalog", "vsFolder_" + fRef, dF);
        }
      } catch (eFetchVs) {}
    }
    if (fData) vsFolderTracksMap[fRef] = fData;
  }));

  let totalChecks = items.length * 4;
  let passedChecks = 0;

  const checklistHtml = items.map((it, idx) => {
    const info = getResolvedSongDetails(it);
    const sKey = normalizeSongKey(info.musica);
    const fRef = findBestFolderMatch(info.musica, info.autor, vsFolders);
    const fData = fRef ? vsFolderTracksMap[fRef] : null;
    const allFolderFiles = fData ? [...(fData.faixas || []), ...(fData.outrosArquivos || [])] : [];

    const hasMidiInDrive = allFolderFiles.some(fx => {
      const fn = String(fx.nomeArquivo || fx.nomeFaixa || "");
      return fx.isMidi || fx.categoria === "Automação MIDI" || /\.(mid|midi)$/i.test(fn) || /(holyrics|midi)/i.test(fn);
    });
    const hasGuideInDrive = allFolderFiles.some(fx => {
      const fn = String(fx.nomeArquivo || fx.nomeFaixa || "");
      const slot = (typeof classifyTrackSlotForReaper === "function") ? classifyTrackSlotForReaper(fn, "") : "";
      return fx.categoria === "Guia" || slot === "GUIA" || /(guia|guide|cue|cues|regencia)/i.test(fn);
    });

    const hasTxt = offlineSavedChordKeys.has("chordText_v2_" + sKey) || info.hasFile;
    const hasVs = !!fRef;
    const hasMidi = !!savedMidis[sKey] || hasMidiInDrive;
    const hasGuide = !!savedGuides[sKey] || hasGuideInDrive;

    if (hasTxt) passedChecks++;
    if (hasVs) passedChecks++;
    if (hasMidi) passedChecks++;
    if (hasGuide) passedChecks++;

    const noteVal = ((ensaioData.songNotes && ensaioData.songNotes[idx]) || "").replace(/"/g, "&quot;");
    const badge = (ok, label) => `<span class="px-2 py-0.5 rounded-md text-[10px] font-extrabold ${ok ? 'doxa-status-ok' : 'doxa-status-miss'}">${ok ? '✓' : '○'} ${label}</span>`;

    return `
      <div class="bg-black border border-slate-800 rounded-xl p-3 space-y-2">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="min-w-0">
            <span class="text-[10px] font-extrabold uppercase text-amber-300">${idx + 1}. ${it.momento || "Louvor"} • Tom: ${info.tom || "-"}${info.tempo ? ` • ${info.tempo} BPM` : ""}</span>
            <h4 class="text-sm font-black text-white truncate">${info.musica} <span class="text-xs font-normal text-slate-400">(${info.autor || "DOXA"})</span></h4>
          </div>
          <div class="flex flex-wrap items-center gap-1">
            ${badge(hasTxt, "Cifra .TXT")}
            ${badge(hasVs, "VS Drive")}
            ${badge(hasMidi, "MIDI")}
            ${badge(hasGuide, "Guia.wav")}
          </div>
        </div>
        <div class="flex items-center gap-2">
          <i class="fa-solid fa-pen-to-square text-amber-400 text-xs shrink-0"></i>
          <input type="text" value="${noteVal}" oninput="updateEnsaioSongNote(${rep.id}, ${idx}, this.value)" placeholder="Anotação de ensaio para esta música (sai no PDF mesclado — ex: Repetir ponte 2x, cair p/ piano)..." class="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white" />
        </div>
      </div>`;
  }).join("");

  const readyPct = totalChecks > 0 ? Math.round((passedChecks / totalChecks) * 100) : 0;
  const pctEl = document.getElementById("ensaio-ready-pct");
  if (pctEl) pctEl.textContent = `${readyPct}% pronto`;

  const clBox = document.getElementById("ensaio-checklist-list");
  if (clBox) clBox.innerHTML = checklistHtml || `<p class="text-xs text-slate-400">Nenhuma música cadastrada neste culto.</p>`;

  // 2. Termômetro de Fluxo
  const flowBox = document.getElementById("ensaio-flow-box");
  if (flowBox) flowBox.innerHTML = buildRepertoireFlowHtml(rep);

  // 3. Escala da Equipe
  renderEnsaioTeamRosterPanel();
}

function ensureEnsaioDomAndNav() {
  const mainEl = document.querySelector("main");
  if (mainEl && !document.getElementById("view-ensaio")) {
    const sec = document.createElement("section");
    sec.id = "view-ensaio";
    sec.className = "hidden space-y-4 pb-20";
    sec.innerHTML = `
      <div class="bg-slate-900 border border-amber-500/40 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 shadow-xl">
        <div class="flex items-center gap-3">
          <div class="w-11 h-11 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-300 text-xl shrink-0">
            <i class="fa-solid fa-clipboard-check"></i>
          </div>
          <div>
            <div class="flex items-center gap-2">
              <h2 class="text-base sm:text-lg font-black text-white tracking-tight">Central de Ensaio & Prontidão</h2>
              <span id="ensaio-ready-pct" class="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40">0% pronto</span>
            </div>
            <p class="text-xs text-slate-400">Checklist pré-ensaio, termômetro de transições, escala e anotações exportadas no PDF do culto</p>
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <select id="ensaio-rep-select" onchange="selectedEnsaioRepId=Number(this.value);renderEnsaioView();" class="px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white font-bold max-w-[240px]"></select>
          <button type="button" onclick="mesclarEBaixarPdfRepertorio(selectedEnsaioRepId, true)" class="px-4 py-2 rounded-xl bg-amber-500 text-black text-xs font-black flex items-center gap-1.5 shadow">
            <i class="fa-solid fa-file-pdf"></i><span>PDF do Culto + Anotações</span>
          </button>
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <!-- COLUNA ESQUERDA: CHECKLIST + ANOTAÇÕES POR MÚSICA -->
        <div class="lg:col-span-7 space-y-4">
          <div class="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3 shadow-lg">
            <h3 class="text-xs font-extrabold uppercase tracking-wider text-amber-300"><i class="fa-solid fa-list-check mr-1.5"></i>Checklist de Prontidão & Notas por Música</h3>
            <div id="ensaio-checklist-list" class="space-y-2.5"></div>
          </div>

          <div class="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2.5 shadow-lg">
            <div class="flex items-center justify-between">
              <h3 class="text-xs font-extrabold uppercase tracking-wider text-amber-300"><i class="fa-solid fa-book-open mr-1.5"></i>Anotações Gerais do Ensaio (Exportado na Capa do PDF)</h3>
              <span class="text-[10px] text-slate-400">Salvo automaticamente</span>
            </div>
            <textarea id="ensaio-general-notes" rows="5" placeholder="Anote direcionamentos do ensaio: dinâmica da ministração, transições entre músicas, entradas, horários, recados para a banda..." class="w-full p-3 bg-black border border-slate-700 rounded-xl text-xs text-white"></textarea>
          </div>
        </div>

        <!-- COLUNA DIREITA: TERMÔMETRO DE FLUXO + ESCALA DA EQUIPE -->
        <div class="lg:col-span-5 space-y-4">
          <div class="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3 shadow-lg">
            <h3 class="text-xs font-extrabold uppercase tracking-wider text-amber-300"><i class="fa-solid fa-wave-square mr-1.5"></i>Termômetro de Fluxo (Tom & BPM)</h3>
            <div id="ensaio-flow-box"></div>
          </div>

          <div class="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3 shadow-lg">
            <h3 class="text-xs font-extrabold uppercase tracking-wider text-amber-300"><i class="fa-solid fa-users mr-1.5"></i>Escala da Equipe & Integrantes</h3>
            <div id="ensaio-team-panel"></div>
          </div>
        </div>
      </div>`;
    mainEl.appendChild(sec);
  }

  const topRep = document.getElementById("tab-repertorios");
  if (topRep && !document.getElementById("tab-ensaio")) {
    const b = document.createElement("button");
    b.id = "tab-ensaio";
    b.type = "button";
    b.onclick = () => switchTab("ensaio");
    b.className = "px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 text-slate-300 hover:text-white";
    b.innerHTML = `<i class="fa-solid fa-clipboard-check text-amber-400"></i><span>Ensaio</span>`;
    topRep.insertAdjacentElement("afterend", b);
  }

  const drawerRep = document.getElementById("drawer-tab-repertorios");
  if (drawerRep && !document.getElementById("drawer-tab-ensaio")) {
    const db = document.createElement("button");
    db.id = "drawer-tab-ensaio";
    db.type = "button";
    db.onclick = () => { if (typeof closeSideDrawer === "function") closeSideDrawer(); switchTab("ensaio"); };
    db.className = "w-full px-3.5 py-2.5 rounded-xl text-left text-sm font-semibold flex items-center justify-between text-slate-300 hover:bg-slate-800";
    db.innerHTML = `<span class="flex items-center gap-3"><i class="fa-solid fa-clipboard-check w-5 text-center text-amber-400"></i><span>Central de Ensaio</span></span><span class="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-bold">Novo</span>`;
    drawerRep.insertAdjacentElement("afterend", db);
  }
}

const _prevSwitchTabBeforeEnsaio = switchTab;
switchTab = function(tab) {
  ensureEnsaioDomAndNav();
  if (tab === "ensaio") {
    ["musicas", "repertorios", "midi", "vs", "pedidos", "relatorios", "gdrum", "pads", "partituras", "medleys", "celula", "ensaio", "remote"].forEach(t => {
      document.getElementById(`view-${t}`)?.classList.toggle("hidden", t !== "ensaio");
    });
    const pill = document.getElementById("active-tab-pill");
    if (pill) pill.textContent = "Ensaio";
    document.getElementById("stage-pro-toolbar")?.classList.add("hidden");
    if (vsFolders.length === 0) loadVsFolders(false);
    renderEnsaioView();
    window.scrollTo({ top: 0 });
    return;
  }
  document.getElementById("view-ensaio")?.classList.add("hidden");
  _prevSwitchTabBeforeEnsaio(tab);
};

// ----------------------------------------------------------------------------
// RELATÓRIOS: PARTICIPAÇÕES DA EQUIPE NO MÊS
// ----------------------------------------------------------------------------
const _prevRenderRelatoriosV6 = renderRelatorios;
renderRelatorios = function() {
  _prevRenderRelatoriosV6();
  const relSec = document.getElementById("view-relatorios");
  if (!relSec) return;
  let teamCard = document.getElementById("report-team-participation-card");
  if (!teamCard) {
    teamCard = document.createElement("div");
    teamCard.id = "report-team-participation-card";
    teamCard.className = "bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3";
    relSec.appendChild(teamCard);
  }

  const now = new Date();
  const curMonth = now.getMonth(), curYear = now.getFullYear();
  const monthCounts = {}, totalCounts = {};

  repertorios.forEach(rep => {
    const d = parseRepDate(rep.dia);
    const isCurMonth = d && d.getMonth() === curMonth && d.getFullYear() === curYear;
    const rst = getRosterForRep(rep);
    const names = new Set([
      ...String(rst.vocais || "").split(/[,;]+/).map(s => s.trim()).filter(Boolean),
      ...String(rst.banda || "").split(/[,;]+/).map(s => s.trim()).filter(Boolean)
    ]);
    names.forEach(n => {
      totalCounts[n] = (totalCounts[n] || 0) + 1;
      if (isCurMonth) monthCounts[n] = (monthCounts[n] || 0) + 1;
    });
  });

  const allNames = Array.from(new Set([...teamMembersList.map(m => m.nome), ...Object.keys(totalCounts)])).sort((a, b) => (monthCounts[b] || 0) - (monthCounts[a] || 0) || (totalCounts[b] || 0) - (totalCounts[a] || 0));
  teamCard.innerHTML = `
    <div class="flex items-center justify-between">
      <h3 class="text-xs font-bold uppercase text-amber-300"><i class="fa-solid fa-users mr-1.5"></i>Participações da Equipe (Mês Atual / Total)</h3>
      <span class="text-[11px] text-slate-400">${now.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}</span>
    </div>
    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
      ${allNames.length ? allNames.map(n => `
        <div class="flex items-center justify-between bg-slate-800/70 px-3 py-2 rounded-xl text-xs">
          <span class="font-bold text-white truncate">${n}</span>
          <span class="text-amber-300 font-extrabold shrink-0">${monthCounts[n] || 0}x mês <span class="text-slate-400 font-normal">(${totalCounts[n] || 0}x total)</span></span>
        </div>`).join("") : `<p class="text-xs text-slate-400">Escale os integrantes na aba Ensaio ou nos Repertórios para ver o histórico de participações.</p>`}
    </div>`;
};

// ----------------------------------------------------------------------------
// PEDIDOS -> BANCO DE MÚSICAS (1 CLIQUE NO MODO ADMIN)
// ----------------------------------------------------------------------------
function prefillSongModalFromPedido(musica, autor) {
  if (!isAdmin) { handleAdminButtonClick(); return; }
  openSongModal(null);
  const mInp = document.getElementById("song-musica");
  const aInp = document.getElementById("song-autor");
  if (mInp) mInp.value = musica || "";
  if (aInp) aInp.value = autor || "";
}

const _prevLoadPedidosV6 = loadFormResponsesFromScript;
loadFormResponsesFromScript = async function() {
  await _prevLoadPedidosV6();
  const thead = document.getElementById("pedidos-thead");
  const tbody = document.getElementById("pedidos-tbody");
  if (!thead || !tbody) return;
  const headerRow = thead.querySelector("tr");
  if (headerRow && !headerRow.querySelector(".th-pedido-action")) {
    const th = document.createElement("th");
    th.className = "th-pedido-action py-2 px-3 text-right";
    th.textContent = "Ação";
    headerRow.appendChild(th);
  }
  const headers = headerRow ? Array.from(headerRow.querySelectorAll("th")).map(t => t.textContent.toLowerCase()) : [];
  const songColIdx = headers.findIndex(h => /m[uú]sica|louvor|can[cç][aã]o|nome/i.test(h));
  const autorColIdx = headers.findIndex(h => /cantor|autor|artista|banda|minist[eé]rio/i.test(h));

  tbody.querySelectorAll("tr").forEach(tr => {
    if (tr.querySelector(".td-pedido-action")) return;
    const tds = Array.from(tr.querySelectorAll("td"));
    const musicaVal = (tds[songColIdx >= 0 ? songColIdx : 1]?.textContent || "").trim();
    const autorVal = (tds[autorColIdx >= 0 ? autorColIdx : 2]?.textContent || "").trim();
    const td = document.createElement("td");
    td.className = "td-pedido-action py-2 px-3 text-right whitespace-nowrap";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "px-2.5 py-1 rounded-lg bg-amber-500 text-black text-[11px] font-extrabold";
    btn.innerHTML = `<i class="fa-solid fa-plus mr-1"></i>Cadastrar no Banco`;
    btn.onclick = () => prefillSongModalFromPedido(musicaVal, autorVal);
    td.appendChild(btn);
    tr.appendChild(td);
  });
};

loadEnsaioAndTeamData().then(() => {
  ensureEnsaioDomAndNav();
  if (repertorios && repertorios.length > 0) renderRelatorios();
});


// ============================================================================
// DOXA v6.1.0 — SINCRONIZAÇÃO NA NUVEM (PLANILHA MATRIZ) + INDISPONIBILIDADES
// Abas auto-criadas pelo Código.gs: 'Ensaios', 'Integrantes', 'Indisponibilidades'
// ============================================================================
let teamUnavailabilityList = []; // [{ id, nome, data, motivo, criadoEm }]
let ensaioCloudSaveTimers = {};

async function loadUnavailabilityLocal() {
  try {
    const u = await dbGet("catalog", "doxaTeamUnavailability_v1");
    if (Array.isArray(u)) teamUnavailabilityList = u;
  } catch (e) {}
}

async function saveUnavailabilityLocal() {
  try { await dbPut("catalog", "doxaTeamUnavailability_v1", teamUnavailabilityList); } catch (e) {}
}

async function postCloudEnsaioPayload(payload) {
  if (!scriptUrl || !navigator.onLine) return;
  try {
    await fetch(scriptUrl, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    });
  } catch (e) {}
}

function scheduleCloudSaveEnsaioForRep(rep) {
  if (!rep) return;
  const chave = getEnsaioKey(rep);
  if (ensaioCloudSaveTimers[chave]) clearTimeout(ensaioCloudSaveTimers[chave]);
  const stEl = document.getElementById("ensaio-cloud-sync-lbl");
  if (stEl) stEl.textContent = "Salvando na planilha...";

  ensaioCloudSaveTimers[chave] = setTimeout(async () => {
    const data = getEnsaioDataForRep(rep);
    const rst = getRosterForRep(rep);
    await postCloudEnsaioPayload({
      action: "salvarEnsaioPlanilha",
      chave,
      dia: rep.dia || "",
      culto: rep.culto || "",
      tema: rep.tema || "",
      vocais: rst.vocais || "",
      banda: rst.banda || "",
      generalNotes: data.generalNotes || "",
      songNotes: data.songNotes || {}
    });
    if (stEl) stEl.textContent = "✓ Sincronizado na Planilha";
  }, 1100);
}

async function forceSaveCurrentEnsaioToCloud() {
  const rep = repertorios.find(r => Number(r.id) === Number(selectedEnsaioRepId)) || findNextUpcomingRepertorio();
  if (!rep) return;
  const stEl = document.getElementById("ensaio-cloud-sync-lbl");
  if (stEl) stEl.textContent = "Enviando para Planilha...";
  const data = getEnsaioDataForRep(rep);
  const rst = getRosterForRep(rep);
  await postCloudEnsaioPayload({
    action: "salvarEnsaioPlanilha",
    chave: getEnsaioKey(rep),
    dia: rep.dia || "",
    culto: rep.culto || "",
    tema: rep.tema || "",
    vocais: rst.vocais || "",
    banda: rst.banda || "",
    generalNotes: data.generalNotes || "",
    songNotes: data.songNotes || {}
  });
  if (stEl) stEl.textContent = "✓ Salvo na aba 'Ensaios'";
}

async function syncEnsaioEquipeFromCloud(silent = true) {
  if (!scriptUrl || !navigator.onLine) return;
  const stEl = document.getElementById("ensaio-cloud-sync-lbl");
  if (stEl && !silent) stEl.textContent = "Sincronizando...";
  try {
    const res = await fetch(`${scriptUrl}?action=obterDadosEnsaioEquipe&t=${Date.now()}`);
    const data = await res.json();
    if (!data || data.status !== "ok") return;

    if (data.ensaios && typeof data.ensaios === "object") {
      Object.entries(data.ensaios).forEach(([chave, obj]) => {
        ensaioNotesStore[chave] = {
          generalNotes: obj.generalNotes || "",
          songNotes: obj.songNotes || {},
          updatedAt: obj.updatedAt || Date.now()
        };
        if (obj.vocais || obj.banda) {
          const rk = chave.replace(/^ENSAIO_/, "");
          const curRst = rosterDirectory[rk] || { vocais: "", banda: "", ministrosPorMusica: {} };
          if (obj.vocais) curRst.vocais = obj.vocais;
          if (obj.banda) curRst.banda = obj.banda;
          rosterDirectory[rk] = curRst;
        }
      });
      await saveEnsaioDataStore();
      await saveRosterDirectory();
    }

    if (Array.isArray(data.integrantes) && data.integrantes.length > 0) {
      teamMembersList = data.integrantes;
      teamMembersList.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
      await saveTeamMembersStore();
    }

    if (Array.isArray(data.indisponibilidades)) {
      teamUnavailabilityList = data.indisponibilidades;
      await saveUnavailabilityLocal();
    }

    if (stEl) stEl.textContent = "✓ Nuvem atualizada";
    const viewEns = document.getElementById("view-ensaio");
    if (viewEns && !viewEns.classList.contains("hidden")) renderEnsaioView();
  } catch (e) {}
}

// Hooks para salvar automaticamente na Planilha Matriz quando editar anotações, escala ou integrantes
const _prevUpdateGenNoteV61 = updateEnsaioGeneralNote;
updateEnsaioGeneralNote = function(repId, textVal) {
  _prevUpdateGenNoteV61(repId, textVal);
  const rep = repertorios.find(r => Number(r.id) === Number(repId));
  if (rep) scheduleCloudSaveEnsaioForRep(rep);
};

const _prevUpdateSongNoteV61 = updateEnsaioSongNote;
updateEnsaioSongNote = function(repId, songIdx, textVal) {
  _prevUpdateSongNoteV61(repId, songIdx, textVal);
  const rep = repertorios.find(r => Number(r.id) === Number(repId));
  if (rep) scheduleCloudSaveEnsaioForRep(rep);
};

const _prevToggleMemberRosterV61 = toggleMemberInRepRoster;
toggleMemberInRepRoster = function(repId, memberName, targetGroup) {
  _prevToggleMemberRosterV61(repId, memberName, targetGroup);
  const rep = repertorios.find(r => Number(r.id) === Number(repId));
  if (rep) scheduleCloudSaveEnsaioForRep(rep);
};

const _prevAddMemberV61 = addOrUpdateTeamMember;
addOrUpdateTeamMember = function(e) {
  const nome = (document.getElementById("member-nome")?.value || "").trim();
  _prevAddMemberV61(e);
  if (nome) {
    const saved = teamMembersList.find(m => m.nome.toLowerCase() === nome.toLowerCase());
    if (saved) postCloudEnsaioPayload({ action: "salvarIntegrantePlanilha", member: saved });
  }
};

const _prevDeleteMemberV61 = deleteTeamMember;
deleteTeamMember = function(id) {
  const mem = teamMembersList.find(m => Number(m.id) === Number(id));
  _prevDeleteMemberV61(id);
  if (mem) postCloudEnsaioPayload({ action: "excluirIntegrantePlanilha", id: mem.id, nome: mem.nome });
};

// ----------------------------------------------------------------------------
// INDISPONIBILIDADES DA EQUIPE (FOLGAS / BLOQUEIOS POR DATA)
// ----------------------------------------------------------------------------
function normalizeDateForCompare(dStr) {
  const d = parseRepDate(dStr);
  return d ? formatDatePtBr(d) : String(dStr || "").trim();
}

function getMemberUnavailabilityForDate(memberName, repDateStr) {
  if (!memberName || !repDateStr) return null;
  const targetDate = normalizeDateForCompare(repDateStr);
  return teamUnavailabilityList.find(u =>
    u.nome.toLowerCase() === memberName.toLowerCase() &&
    normalizeDateForCompare(u.data) === targetDate
  ) || null;
}

function addTeamUnavailability(e) {
  if (e) e.preventDefault();
  const nome = (document.getElementById("unavail-nome")?.value || "").trim();
  const dataStr = (document.getElementById("unavail-data")?.value || "").trim();
  const motivo = (document.getElementById("unavail-motivo")?.value || "").trim();
  if (!nome || !dataStr) return;

  const item = { id: Date.now(), nome, data: normalizeDateForCompare(dataStr), motivo, criadoEm: new Date().toISOString() };
  teamUnavailabilityList.unshift(item);
  saveUnavailabilityLocal();
  postCloudEnsaioPayload({ action: "salvarIndisponibilidadePlanilha", item });
  document.getElementById("unavail-motivo").value = "";
  renderEnsaioTeamRosterPanel();
}

function removeTeamUnavailability(id) {
  teamUnavailabilityList = teamUnavailabilityList.filter(u => Number(u.id) !== Number(id));
  saveUnavailabilityLocal();
  postCloudEnsaioPayload({ action: "excluirIndisponibilidadePlanilha", id });
  renderEnsaioTeamRosterPanel();
}

const _prevRenderEnsaioTeamPanelV61 = renderEnsaioTeamRosterPanel;
renderEnsaioTeamRosterPanel = function() {
  _prevRenderEnsaioTeamPanelV61();
  const box = document.getElementById("ensaio-team-panel");
  if (!box) return;
  const rep = repertorios.find(r => Number(r.id) === Number(selectedEnsaioRepId)) || findNextUpcomingRepertorio();
  const repDate = rep ? normalizeDateForCompare(rep.dia) : "";

  // Marca alerta de indisponibilidade diretamente nos chips dos integrantes
  box.querySelectorAll("button.doxa-chip").forEach(btn => {
    const nameSpan = btn.querySelector("span:first-child");
    const memName = nameSpan ? nameSpan.textContent.trim() : "";
    const conflict = getMemberUnavailabilityForDate(memName, repDate);
    if (conflict) {
      btn.title = `⚠️ Indisponível em ${repDate}${conflict.motivo ? ": " + conflict.motivo : ""}`;
      btn.style.borderColor = "#ef4444";
      if (!btn.querySelector(".unavail-tag")) {
        const tag = document.createElement("span");
        tag.className = "unavail-tag text-[9px] font-black text-rose-400";
        tag.textContent = "⚠️ Indisp.";
        btn.appendChild(tag);
      }
    }
  });

  // Adiciona o bloco de Indisponibilidades logo abaixo do cadastro de integrantes
  const memberOpts = teamMembersList.map(m => `<option value="${m.nome.replace(/"/g, '&quot;')}">${m.nome}</option>`).join("");
  const activeForDate = teamUnavailabilityList.filter(u => !repDate || normalizeDateForCompare(u.data) === repDate);
  const recentList = teamUnavailabilityList.slice(0, 8);

  const unavailBlock = document.createElement("div");
  unavailBlock.className = "pt-3 mt-3 border-t border-slate-800 space-y-2";
  unavailBlock.innerHTML = `
    <div class="flex items-center justify-between">
      <span class="text-[11px] font-extrabold uppercase text-amber-300"><i class="fa-solid fa-calendar-xmark mr-1"></i>Indisponibilidades / Folgas (${activeForDate.length} nesta data)</span>
    </div>
    <form onsubmit="addTeamUnavailability(event)" class="grid grid-cols-1 sm:grid-cols-12 gap-1.5">
      <input type="text" list="doxa-members-datalist" id="unavail-nome" required placeholder="Integrante..." class="sm:col-span-4 px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white" />
      <datalist id="doxa-members-datalist">${memberOpts}</datalist>
      <input type="text" id="unavail-data" required value="${repDate}" placeholder="DD/MM/AAAA" class="sm:col-span-3 px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white" />
      <input type="text" id="unavail-motivo" placeholder="Motivo (opcional)" class="sm:col-span-3 px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white" />
      <button type="submit" class="sm:col-span-2 py-1.5 px-2 rounded-xl bg-slate-800 border border-amber-500/40 text-amber-300 text-xs font-extrabold">+ Registrar</button>
    </form>
    <div class="space-y-1 max-h-32 overflow-y-auto custom-scroll">
      ${recentList.length ? recentList.map(u => `
        <div class="flex items-center justify-between bg-black border border-slate-800 px-2.5 py-1.5 rounded-lg text-[11px]">
          <span class="text-slate-200 truncate"><strong class="text-amber-300">${u.data}</strong> — ${u.nome}${u.motivo ? ` <span class="text-slate-400">(${u.motivo})</span>` : ""}</span>
          <button type="button" onclick="removeTeamUnavailability(${u.id})" class="text-slate-500 hover:text-rose-400 px-1">×</button>
        </div>`).join("") : `<p class="text-[11px] text-slate-500">Nenhuma indisponibilidade registrada.</p>`}
    </div>`;
  box.appendChild(unavailBlock);
};

// Injeta indicador e botões de sincronização na nuvem no topo da aba Ensaio
const _prevRenderEnsaioViewV61 = renderEnsaioView;
renderEnsaioView = async function() {
  await _prevRenderEnsaioViewV61();
  const topActions = document.querySelector("#view-ensaio > div:first-child > div:last-child");
  if (topActions && !document.getElementById("btn-ensaio-cloud-save")) {
    const lbl = document.createElement("span");
    lbl.id = "ensaio-cloud-sync-lbl";
    lbl.className = "text-[10px] font-bold text-amber-300 px-2";
    lbl.textContent = "Planilha conectada";
    topActions.prepend(lbl);

    const bSync = document.createElement("button");
    bSync.type = "button";
    bSync.id = "btn-ensaio-cloud-save";
    bSync.onclick = () => forceSaveCurrentEnsaioToCloud();
    bSync.className = "px-3 py-2 rounded-xl bg-slate-800 border border-amber-500/40 text-amber-300 text-xs font-extrabold flex items-center gap-1.5";
    bSync.innerHTML = `<i class="fa-solid fa-cloud-arrow-up"></i><span>Salvar na Planilha</span>`;
    topActions.prepend(bSync);
  }
};

// Puxa automaticamente da nuvem ao abrir o app
loadUnavailabilityLocal().then(() => {
  setTimeout(() => syncEnsaioEquipeFromCloud(true), 1500);
});
