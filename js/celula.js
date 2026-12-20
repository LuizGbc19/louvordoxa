// 13. DOXA v5.8.1 — ABA CÉLULA / REPERTÓRIO ALEATÓRIO (5 MÚSICAS: 2 BAÚ + 3 ALEATÓRIAS)
//     + GATILHO DE MIGRAÇÃO DOCX -> TXT NO GOOGLE DRIVE (MODO ADMIN)
// ============================================================================
let celulaGeneratedList = []; // [{ song, role: 'BAU' | 'RANDOM', daysAgo, lastDiaStr }]

// Histórico anti-repetição dos sorteios da Célula (evita repetir músicas até rodar o catálogo)
let celulaRecentHistoryIds = [];
try {
  celulaRecentHistoryIds = JSON.parse(localStorage.getItem("doxa_celula_recent_ids_v1") || "[]") || [];
} catch (e) { celulaRecentHistoryIds = []; }

function rememberCelulaDrawnIds(idList) {
  const maxMem = Math.max(15, Math.floor(songs.length * 0.45));
  idList.forEach(id => {
    const n = Number(id);
    if (!n) return;
    celulaRecentHistoryIds = celulaRecentHistoryIds.filter(x => x !== n);
    celulaRecentHistoryIds.push(n);
  });
  if (celulaRecentHistoryIds.length > maxMem) {
    celulaRecentHistoryIds = celulaRecentHistoryIds.slice(-maxMem);
  }
  try { localStorage.setItem("doxa_celula_recent_ids_v1", JSON.stringify(celulaRecentHistoryIds)); } catch (e) {}
}

function addSingleCelulaSongToRepertorio(songId) {
  if (!isAdmin) { handleAdminButtonClick(); return; }
  const s = songs.find(x => Number(x.id) === Number(songId));
  if (!s) return;
  const targetRep = repertorios.find(r => Number(r.id) === Number(selectedRepertorioId)) || findNextUpcomingRepertorio();
  if (!targetRep) {
    openRepertorioModal(null);
    draftRepertorioItems = [{ momento: "Célula", musica: s.musica, autor: s.autor || "", tom: s.tom || "", ref: s.ref || "", fileId: s.fileId || "" }];
    renderDraftRepertorioItems();
    return;
  }
  if ((targetRep.itens || []).some(it => normalizeSongKey(it.musica) === normalizeSongKey(s.musica))) {
    alert(`"${s.musica}" já está no repertório ${targetRep.dia} (${targetRep.culto}).`);
    return;
  }
  if (!confirm(`Adicionar "${s.musica}" ao repertório ${targetRep.dia} (${targetRep.culto} — ${targetRep.tema})?`)) return;
  targetRep.itens = targetRep.itens || [];
  targetRep.itens.push({ momento: "Louvor", musica: s.musica, autor: s.autor || "", tom: s.tom || "", ref: s.ref || "", fileId: s.fileId || "" });
  dbPut("catalog", "mainData", { songs, repertorios, constantes: sheetConstants, folderUrl: fixedFolderUrl });
  pushToGoogleSheet({ action: "updateRepertorio", original: { id: targetRep.id, dia: targetRep.dia, tema: targetRep.tema, culto: targetRep.culto }, repertorio: targetRep });
  renderRepertorios();
  alert(`✓ "${s.musica}" adicionada ao repertório ${targetRep.dia} (${targetRep.culto})! O Baú foi atualizado.`);
}

async function saveAllCelulaAsRepertorio() {
  if (!isAdmin) { handleAdminButtonClick(); return; }
  if (!celulaGeneratedList.length) return;
  const hoje = formatDatePtBr(new Date());
  const dia = prompt("Data deste repertório de Célula (DD/MM/AAAA):", hoje);
  if (!dia || !dia.trim()) return;
  const tema = prompt("Tema da Célula:", "Célula DOXA") || "Célula DOXA";
  const novoRep = {
    id: Date.now(),
    dia: dia.trim(),
    culto: "Célula",
    tema: tema.trim(),
    itens: celulaGeneratedList.map(entry => {
      const s = entry.song;
      return { momento: entry.role === "BAU" ? "Baú" : "Louvor", musica: s.musica, autor: s.autor || "", tom: s.tom || "", ref: s.ref || "", fileId: s.fileId || "" };
    })
  };
  repertorios.unshift(novoRep);
  selectedRepertorioId = novoRep.id;
  await dbPut("catalog", "mainData", { songs, repertorios, constantes: sheetConstants, folderUrl: fixedFolderUrl });
  pushToGoogleSheet({ action: "saveRepertorio", original: null, repertorio: novoRep });
  renderRepertorios();
  alert(`✅ Repertório de Célula (${novoRep.dia}) salvo com as ${novoRep.itens.length} músicas! O histórico do Baú já foi atualizado.`);
}



function isHymnSongName(name) {
  if (!name) return false;
  const s = String(name).trim();
  // Exclui hinos que começam com números ou parênteses com números: "(12)", "(12a)", "123 -", "045 ", "5."
  return /^\s*(?:\(\s*\d+[a-z]?\s*\)|\d+[a-z]?(?:[\s\-–—.)]|$))/i.test(s);
}

function getEligibleCelulaSongs() {
  const catFilter = (document.getElementById("celula-cat-filter")?.value || "").trim();
  return songs.filter(s => {
    if (!s || !s.musica || isHymnSongName(s.musica)) return false;
    if (catFilter && !parseTags(s.categoria).includes(catFilter)) return false;
    return true;
  });
}

function shuffleArrayCopy(arr) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i]; copy[i] = copy[j]; copy[j] = tmp;
  }
  return copy;
}

function getBauRankedPool(eligibleSongs, excludeIdsSet) {
  const scored = eligibleSongs
    .filter(s => !excludeIdsSet.has(Number(s.id)))
    .map(s => {
      const st = getSongLastPlayedStats(s.musica) || { daysAgo: null, lastDiaStr: "", totalInReps: 0 };
      const vezes = Number(s.vezes) || 0;
      // Prioriza músicas já cantadas que estão há muito tempo sem tocar; se não houver data, coloca no topo se vezes > 0
      const effectiveDays = st.daysAgo !== null ? st.daysAgo : (vezes > 0 ? 400 : 250);
      return { song: s, daysAgo: st.daysAgo, lastDiaStr: st.lastDiaStr, effectiveDays, vezes };
    });

  // Filtra primeiro quem está há >= 45 dias sem cantar (ou sem registro recente)
  let oldOnes = scored.filter(x => x.daysAgo === null || x.daysAgo >= 45);
  if (oldOnes.length < 4) oldOnes = scored;

  // Ordena pelas que fazem MAIS tempo que não cantamos
  oldOnes.sort((a, b) => {
    if (b.effectiveDays !== a.effectiveDays) return b.effectiveDays - a.effectiveDays;
    return b.vezes - a.vezes;
  });

  // Pega o Top 25 mais antigas e embaralha para variar a cada geração sem perder o critério do Baú
  return shuffleArrayCopy(oldOnes.slice(0, Math.min(25, oldOnes.length)));
}

function generateCelulaRandomSetlist() {
  populateCelulaCategoryFilter();
  const eligible = getEligibleCelulaSongs();
  if (eligible.length === 0) {
    celulaGeneratedList = [];
    renderCelulaSetlist();
    return;
  }

  const recentSet = new Set(celulaRecentHistoryIds);
  let freshEligible = eligible.filter(s => !recentSet.has(Number(s.id)));
  if (freshEligible.length < 5) {
    celulaRecentHistoryIds = [];
    try { localStorage.setItem("doxa_celula_recent_ids_v1", "[]"); } catch (e) {}
    freshEligible = eligible;
  }

  const usedIds = new Set();
  const result = [];

  // 1. Escolhe 2 músicas do Baú (muito tempo sem cantar, sem repetir sorteios recentes)
  const bauPool = getBauRankedPool(freshEligible, usedIds);
  for (let i = 0; i < Math.min(2, bauPool.length); i++) {
    const pick = bauPool[i];
    usedIds.add(Number(pick.song.id));
    result.push({
      song: pick.song,
      role: "BAU",
      daysAgo: pick.daysAgo,
      lastDiaStr: pick.lastDiaStr
    });
  }

  // 2. Escolhe 3 músicas aleatórias dentre as restantes (sem hinos e sem repetir recentes)
  const randomPool = shuffleArrayCopy(freshEligible.filter(s => !usedIds.has(Number(s.id))));
  for (let i = 0; i < Math.min(3, randomPool.length); i++) {
    const s = randomPool[i];
    const st = getSongLastPlayedStats(s.musica) || { daysAgo: null, lastDiaStr: "" };
    usedIds.add(Number(s.id));
    result.push({
      song: s,
      role: "RANDOM",
      daysAgo: st.daysAgo,
      lastDiaStr: st.lastDiaStr
    });
  }

  rememberCelulaDrawnIds(result.map(x => x.song.id));
  celulaGeneratedList = result;
  renderCelulaSetlist();
}

function rerollSingleCelulaSlot(slotIdx) {
  if (!celulaGeneratedList[slotIdx]) return;
  const role = celulaGeneratedList[slotIdx].role;
  const eligible = getEligibleCelulaSongs();
  const usedIds = new Set(celulaGeneratedList.map(x => Number(x.song.id)));

  if (role === "BAU") {
    const pool = getBauRankedPool(eligible, usedIds);
    if (!pool.length) return;
    const pick = pool[0];
    celulaGeneratedList[slotIdx] = {
      song: pick.song,
      role: "BAU",
      daysAgo: pick.daysAgo,
      lastDiaStr: pick.lastDiaStr
    };
  } else {
    const pool = shuffleArrayCopy(eligible.filter(s => !usedIds.has(Number(s.id))));
    if (!pool.length) return;
    const s = pool[0];
    const st = getSongLastPlayedStats(s.musica) || { daysAgo: null, lastDiaStr: "" };
    celulaGeneratedList[slotIdx] = {
      song: s,
      role: "RANDOM",
      daysAgo: st.daysAgo,
      lastDiaStr: st.lastDiaStr
    };
  }
  renderCelulaSetlist();
}

function populateCelulaCategoryFilter() {
  const sel = document.getElementById("celula-cat-filter");
  if (!sel) return;
  const cur = sel.value;
  const tagSet = new Set();
  songs.forEach(s => {
    if (s && s.musica && !isHymnSongName(s.musica)) {
      parseTags(s.categoria).forEach(t => tagSet.add(t));
    }
  });
  const tags = Array.from(tagSet).sort();
  sel.innerHTML = `<option value="">Todas as Categorias (sem hinos)</option>` + tags.map(t => `<option value="${t}">${t}</option>`).join("");
  if (cur && tags.includes(cur)) sel.value = cur;
}

function renderCelulaSetlist() {
  const container = document.getElementById("celula-songs-list");
  const summaryEl = document.getElementById("celula-eligible-summary");
  if (!container) return;

  const eligibleCount = getEligibleCelulaSongs().length;
  const totalHymnsExcluded = songs.filter(s => s && isHymnSongName(s.musica)).length;
  if (summaryEl) {
    summaryEl.textContent = `${eligibleCount} músicas elegíveis (${totalHymnsExcluded} hinos numerados excluídos automaticamente)`;
  }

  if (celulaGeneratedList.length === 0) {
    container.innerHTML = `<div class="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-400">Nenhuma música encontrada para o filtro atual. Clique em <strong>Gerar Novo Repertório</strong>.</div>`;
    return;
  }

  container.innerHTML = celulaGeneratedList.map((entry, idx) => {
    const info = getResolvedSongDetails(entry.song);
    const isBau = entry.role === "BAU";
    const bauText = entry.daysAgo !== null
      ? `💎 Baú • Há ${entry.daysAgo} dias`
      : `💎 Baú • Muito tempo sem cantar`;
    const roleBadge = isBau
      ? `<span class="text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300">${bauText}</span>`
      : `<span class="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-300">🎲 Aleatória${entry.daysAgo !== null ? ` • Há ${entry.daysAgo}d` : ""}</span>`;
    const tempoStr = info.tempo ? (/bpm/i.test(info.tempo) ? info.tempo : `${info.tempo} BPM`) : "";

    return `
      <div class="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg">
        <div class="space-y-1.5 min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-2">
            <span class="w-6 h-6 rounded-lg bg-amber-500 text-black font-black text-xs flex items-center justify-center shrink-0">${idx + 1}</span>
            ${roleBadge}
            ${tempoStr ? `<span class="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-800 text-slate-300">${tempoStr}</span>` : ""}
          </div>
          <h3 class="text-base sm:text-lg font-black text-white leading-tight">${info.musica}</h3>
          <p class="text-xs text-slate-400">${info.autor || "DOXA"}${info.categoria ? ` • ${info.categoria}` : ""}</p>
          ${(info.ref && info.ref !== "-") ? `<p class="text-[11px] text-amber-300/90 font-medium"><i class="fa-solid fa-book-bible mr-1"></i>${info.ref}</p>` : ""}
        </div>

        <div class="flex flex-wrap items-center gap-2 shrink-0">
          <div class="px-3.5 py-1.5 rounded-xl bg-black border border-amber-500/40 text-center">
            <span class="text-[9px] uppercase text-slate-400 block leading-none">Tom</span>
            <span class="text-base font-black text-amber-400">${info.tom || "-"}</span>
          </div>
          <button type="button" onclick="openSongFromBankInStageMode(${entry.song.id})" class="px-3 py-2 rounded-xl bg-indigo-600 text-black text-xs font-extrabold flex items-center gap-1.5 shadow">
            <i class="fa-solid fa-guitar"></i><span>Palco</span>
          </button>
          <button type="button" onclick="gerarPdfDoxaIndividual(${entry.song.id}, 0)" class="px-3 py-2 rounded-xl bg-slate-800 border border-amber-500/40 text-amber-300 text-xs font-extrabold flex items-center gap-1.5">
            <i class="fa-solid fa-file-pdf"></i><span>PDF</span>
          </button>
          ${info.audio ? `<a href="${info.audio}" target="_blank" class="w-9 h-9 rounded-xl bg-slate-800 border border-slate-700 text-amber-300 flex items-center justify-center" title="Ouvir no YouTube"><i class="fa-brands fa-youtube"></i></a>` : ""}
          <button type="button" onclick="addSingleCelulaSongToRepertorio(${entry.song.id})" class="px-2.5 py-2 rounded-xl bg-slate-800 border border-amber-500/40 text-amber-300 text-xs font-extrabold flex items-center gap-1" title="Adicionar ao repertório atual e atualizar Baú">
            <i class="fa-solid fa-calendar-plus"></i><span>+ Rep</span>
          </button>
          <button type="button" onclick="rerollSingleCelulaSlot(${idx})" class="px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1" title="Sortear outra música neste slot">
            <i class="fa-solid fa-shuffle"></i><span>Trocar</span>
          </button>
        </div>
      </div>`;
  }).join("");
}

async function copyCelulaSetlistWhatsApp() {
  if (!celulaGeneratedList.length) return;
  const hoje = formatDatePtBr(new Date());
  let txt = `*REPERTÓRIO CÉLULA — DOXA (${hoje})*\n\n`;
  celulaGeneratedList.forEach((entry, i) => {
    const info = getResolvedSongDetails(entry.song);
    const tag = entry.role === "BAU" ? " _(Baú)_" : "";
    txt += `${i + 1}. *${info.musica}* (${info.autor || "DOXA"}) — *Tom: ${info.tom || "-"}*${tag}\n`;
    if (info.ref && info.ref !== "-") txt += `   📖 ${info.ref}\n`;
    if (info.audio) txt += `   ▶️ ${info.audio}\n`;
  });
  try {
    if (navigator.clipboard) await navigator.clipboard.writeText(txt);
    alert("Repertório da Célula copiado para colar no WhatsApp!");
  } catch (e) {
    prompt("Copie o repertório abaixo:", txt);
  }
}

async function gerarPdfMescladoCelula() {
  if (!celulaGeneratedList.length) return;
  const modal = document.getElementById("pdf-modal"), statusEl = document.getElementById("pdf-merge-status"), btn = document.getElementById("btn-download-merged-pdf");
  btn.classList.add("hidden"); modal.classList.remove("hidden"); modal.classList.add("flex");
  statusEl.innerHTML = `<div class="p-4 bg-slate-800 rounded-xl"><i class="fa-solid fa-spinner fa-spin mr-2 text-amber-400"></i>Gerando PDF oficial DOXA da Célula (5 músicas)...</div>`;

  try {
    const merged = await PDFLib.PDFDocument.create();
    const fontBold = await merged.embedFont(PDFLib.StandardFonts.HelveticaBold);
    const fontReg = await merged.embedFont(PDFLib.StandardFonts.Helvetica);
    let logoImg = null;
    try { logoImg = await merged.embedPng(base64ToUint8Array(DOXA_LOGO_TRIMMED_B64)); } catch (eL) {}

    // Capa da Célula
    const cover = merged.addPage([595.28, 841.89]);
    const cw = cover.getWidth(), ch = cover.getHeight();
    cover.drawRectangle({ x: 0, y: ch - 104, width: cw, height: 104, color: PDFLib.rgb(0.04, 0.04, 0.05) });
    cover.drawRectangle({ x: 0, y: ch - 108, width: cw, height: 4, color: PDFLib.rgb(0.79, 0.64, 0.29) });
    if (logoImg) {
      const sc = Math.min(115 / logoImg.width, 48 / logoImg.height);
      const lw = logoImg.width * sc, lh = logoImg.height * sc;
      cover.drawImage(logoImg, { x: cw - 36 - lw, y: ch - 104 + (104 - lh) / 2, width: lw, height: lh });
    }
    const dateLabel = formatDatePtBr(new Date());
    cover.drawText("DOXA - REPERTORIO CELULA (ALEATORIO)", { x: 38, y: ch - 42, size: 15, font: fontBold, color: PDFLib.rgb(0.91, 0.78, 0.45) });
    cover.drawText(sanitizePdfWinAnsi(`${dateLabel}  |  5 Musicas (2 Bau + 3 Aleatorias)`), { x: 38, y: ch - 68, size: 11, font: fontBold, color: PDFLib.rgb(1, 1, 1) });

    let yCur = ch - 144;
    celulaGeneratedList.forEach((entry, idx) => {
      const info = getResolvedSongDetails(entry.song);
      const roleTag = entry.role === "BAU" ? "BAU" : "ALEATORIA";
      const refText = (info.ref && info.ref !== "-") ? info.ref : "";
      cover.drawRectangle({ x: 36, y: yCur - (refText ? 34 : 18), width: cw - 72, height: refText ? 52 : 34, color: PDFLib.rgb(0.98, 0.97, 0.94), borderColor: PDFLib.rgb(0.79, 0.64, 0.29), borderWidth: 0.8 });
      cover.drawText(sanitizePdfWinAnsi(`${idx + 1}. [${roleTag}] ${info.musica}  (Tom: ${info.tom || "-"})`).slice(0, 86), { x: 46, y: yCur + 2, size: 10.5, font: fontBold, color: PDFLib.rgb(0.08, 0.08, 0.10) });
      if (refText) {
        const refLines = wrapPdfTextLines(`Versiculo proposto: ${refText}`, 86).slice(0, 2);
        refLines.forEach((ln, li) => cover.drawText(ln, { x: 46, y: yCur - 14 - (li * 12), size: 9, font: fontReg, color: PDFLib.rgb(0.45, 0.34, 0.10) }));
        yCur -= 64;
      } else {
        cover.drawText(sanitizePdfWinAnsi(`Autor: ${info.autor || "DOXA"}`), { x: 46, y: yCur - 13, size: 9, font: fontReg, color: PDFLib.rgb(0.42, 0.42, 0.48) });
        yCur -= 46;
      }
    });

    let count = 0;
    for (let i = 0; i < celulaGeneratedList.length; i++) {
      const info = getResolvedSongDetails(celulaGeneratedList[i].song);
      const txt = await extractAndCacheSongChordText(info);
      if (txt && txt.trim()) {
        await addDoxaStyledSongPagesToPdfDoc(merged, info, txt, 0, { momento: "CELULA", dia: dateLabel });
        count++;
      }
    }

    if (count > 0) {
      btn.href = URL.createObjectURL(new Blob([await merged.save()], { type: "application/pdf" }));
      btn.download = `DOXA_Celula_${dateLabel.replace(/\//g, "-")}.pdf`;
      btn.classList.remove("hidden"); btn.classList.add("inline-flex"); btn.click();
    }
    statusEl.innerHTML = `<div class="p-4 bg-slate-800 rounded-xl font-bold text-white">${count} de 5 cifras renderizadas no PDF da Célula!</div>`;
  } catch (e) {
    statusEl.innerHTML = `<div class="p-4 bg-rose-500/20 text-rose-300 rounded-xl">Erro ao gerar PDF da Célula: ${e.message || e}</div>`;
  }
}

async function runDriveDocxToTxtMigration() {
  if (!isAdmin) { handleAdminButtonClick(); return; }
  if (!scriptUrl || !navigator.onLine) { alert("Conecte-se à internet para rodar a migração no Google Drive."); return; }
  if (!confirm("Isso vai converter os arquivos .DOCX da pasta 'Cifras' para .TXT limpos e mover os originais para a pasta 'Backup_Cifras_DOCX' no Drive. Continuar?")) return;

  const modal = document.getElementById("pdf-modal"), statusEl = document.getElementById("pdf-merge-status"), btn = document.getElementById("btn-download-merged-pdf");
  btn.classList.add("hidden"); modal.classList.remove("hidden"); modal.classList.add("flex");
  statusEl.innerHTML = `<div class="p-4 bg-slate-800 rounded-xl"><i class="fa-solid fa-spinner fa-spin mr-2 text-amber-400"></i>Convertendo DOCX → TXT no Google Drive (pode levar até 4 min em lotes)...</div>`;
  try {
    const res = await fetch(`${scriptUrl}?action=migrarDocxParaTxt&t=${Date.now()}`);
    const data = await res.json();
    if (data && (data.status === "ok" || data.status === "partial")) {
      statusEl.innerHTML = `
        <div class="p-4 bg-slate-800 rounded-xl space-y-2">
          <p class="font-bold text-amber-300">${data.message}</p>
          <p class="text-xs text-slate-300">Convertidos neste lote: <strong>${data.convertidos}</strong> | Pulados: <strong>${data.pulados}</strong> | Erros: <strong>${data.erros}</strong></p>
          ${data.status === "partial" ? `<button type="button" onclick="runDriveDocxToTxtMigration()" class="px-3 py-2 rounded-xl bg-amber-500 text-black font-extrabold text-xs">▶ Continuar Próximo Lote</button>` : ""}
        </div>`;
    } else {
      statusEl.innerHTML = `<div class="p-4 bg-rose-500/20 text-rose-300 rounded-xl">${(data && data.message) || "Erro na migração."}</div>`;
    }
  } catch (e) {
    statusEl.innerHTML = `<div class="p-4 bg-rose-500/20 text-rose-300 rounded-xl">Erro ao chamar o Apps Script: ${e.message || e}. Dica: você também pode rodar <code>migrarCifrasDocxParaTxtNoDrive()</code> direto no editor do Apps Script.</div>`;
  }
}

function ensureCelulaDomAndNav() {
  const mainEl = document.querySelector("main");
  if (mainEl && !document.getElementById("view-celula")) {
    const sec = document.createElement("section");
    sec.id = "view-celula";
    sec.className = "hidden space-y-4 pb-20";
    sec.innerHTML = `
      <div class="bg-slate-900 border border-amber-500/40 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 shadow-xl">
        <div class="flex items-center gap-3">
          <div class="w-11 h-11 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-300 text-xl shrink-0">
            <i class="fa-solid fa-dice"></i>
          </div>
          <div>
            <h2 class="text-base sm:text-lg font-black text-white tracking-tight">Repertório Aleatório — Célula</h2>
            <p class="text-xs text-slate-400">5 músicas sem hinos numerados: <strong class="text-amber-300">2 do Baú</strong> (há muito tempo sem cantar) + <strong class="text-white">3 Aleatórias</strong></p>
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button type="button" onclick="generateCelulaRandomSetlist()" class="px-4 py-2.5 rounded-xl bg-indigo-600 text-black text-xs font-black uppercase tracking-wider shadow flex items-center gap-2">
            <i class="fa-solid fa-dice"></i><span>Gerar 5 Músicas</span>
          </button>
          <button type="button" onclick="gerarPdfMescladoCelula()" class="px-3.5 py-2.5 rounded-xl bg-slate-800 border border-amber-500/40 text-amber-300 text-xs font-extrabold flex items-center gap-1.5">
            <i class="fa-solid fa-file-pdf"></i><span>PDF das 5</span>
          </button>
          <button type="button" onclick="saveAllCelulaAsRepertorio()" class="px-3.5 py-2.5 rounded-xl bg-slate-800 border border-amber-500/40 text-amber-300 text-xs font-extrabold flex items-center gap-1.5" title="Salva estas 5 músicas como um Repertório de Célula na planilha (atualiza o Baú)">
            <i class="fa-solid fa-calendar-check"></i><span>Salvar como Repertório</span>
          </button>
          <button type="button" onclick="copyCelulaSetlistWhatsApp()" class="px-3.5 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5">
            <i class="fa-brands fa-whatsapp"></i><span>Copiar WA</span>
          </button>
        </div>
      </div>

      <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span id="celula-eligible-summary" class="text-slate-400 font-medium">Carregando catálogo...</span>
        <div class="flex items-center gap-2">
          <select id="celula-cat-filter" onchange="generateCelulaRandomSetlist()" class="px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white font-semibold">
            <option value="">Todas as Categorias (sem hinos)</option>
          </select>
        </div>
      </div>

      <div id="celula-songs-list" class="space-y-3"></div>
    `;
    mainEl.appendChild(sec);
  }

  // Botão na barra desktop (2xl)
  const topRep = document.getElementById("tab-repertorios");
  if (topRep && !document.getElementById("tab-celula")) {
    const b = document.createElement("button");
    b.id = "tab-celula";
    b.type = "button";
    b.onclick = () => switchTab("celula");
    b.className = "px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 text-slate-300 hover:text-white";
    b.innerHTML = `<i class="fa-solid fa-dice text-amber-400"></i><span>Célula</span>`;
    topRep.insertAdjacentElement("afterend", b);
  }

  // Botão no menu lateral (Drawer)
  const drawerRep = document.getElementById("drawer-tab-repertorios");
  if (drawerRep && !document.getElementById("drawer-tab-celula")) {
    const db = document.createElement("button");
    db.id = "drawer-tab-celula";
    db.type = "button";
    db.onclick = () => { if (typeof closeSideDrawer === "function") closeSideDrawer(); switchTab("celula"); };
    db.className = "w-full px-3.5 py-2.5 rounded-xl text-left text-sm font-semibold flex items-center justify-between text-slate-300 hover:bg-slate-800";
    db.innerHTML = `<span class="flex items-center gap-3"><i class="fa-solid fa-dice w-5 text-center text-amber-400"></i><span>Célula (Aleatório)</span></span><span class="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-bold">5 Músicas</span>`;
    drawerRep.insertAdjacentElement("afterend", db);
  }
}

const _prevSwitchTabBeforeCelula = switchTab;
switchTab = function(tab) {
  ensureCelulaDomAndNav();
  if (tab === "celula") {
    ["musicas", "repertorios", "midi", "vs", "pedidos", "relatorios", "gdrum", "pads", "partituras", "medleys", "celula", "ensaio", "remote"].forEach(t => {
      document.getElementById(`view-${t}`)?.classList.toggle("hidden", t !== "celula");
    });
    const pill = document.getElementById("active-tab-pill");
    if (pill) pill.textContent = "Célula • Aleatório";
    document.getElementById("stage-pro-toolbar")?.classList.add("hidden");
    populateCelulaCategoryFilter();
    if (celulaGeneratedList.length === 0 && songs.length > 0) {
      generateCelulaRandomSetlist();
    } else {
      renderCelulaSetlist();
    }
    window.scrollTo({ top: 0 });
    return;
  }
  document.getElementById("view-celula")?.classList.add("hidden");
  _prevSwitchTabBeforeCelula(tab);
};

ensureCelulaDomAndNav();

