// ============================================================================
// DOXA v6.5.0 — ABA BÍBLIA SAGRADA (NBV COMPLETA OFFLINE + PROJEÇÃO NO TELÃO)
// ============================================================================
let doxaBibleBooks = null;
let doxaBibleBookIdx = 42; // João por padrão (índice 42)
let doxaBibleChapIdx = 2;  // Capítulo 3 por padrão
let doxaBibleLoading = false;

async function loadDoxaBibleNbv() {
  if (doxaBibleBooks && doxaBibleBooks.length) return doxaBibleBooks;
  if (doxaBibleLoading) return null;
  doxaBibleLoading = true;
  const statusEl = document.getElementById("biblia-status-pill");
  if (statusEl) statusEl.textContent = "Carregando Bíblia NBV...";

  try {
    const cached = await dbGet("catalog", "doxaBibleNbv_v1");
    if (cached && Array.isArray(cached) && cached.length >= 60) {
      doxaBibleBooks = cached;
      if (statusEl) statusEl.textContent = `✓ NBV Offline (${cached.length} livros)`;
      return doxaBibleBooks;
    }
    const res = await fetch("./data/pt_nbv.json");
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json) && json.length >= 60) {
        doxaBibleBooks = json;
        await dbPut("catalog", "doxaBibleNbv_v1", json);
        if (statusEl) statusEl.textContent = `✓ NBV Completa (${json.length} livros)`;
        return doxaBibleBooks;
      }
    }
  } catch (e) {
    if (statusEl) statusEl.textContent = "Erro ao carregar pt_nbv.json";
  } finally {
    doxaBibleLoading = false;
  }
  return doxaBibleBooks;
}

let doxaBibleProjectedVerseIdx = -1;

function sendBibleToReaperTelao(refLabel, verseText) {
  try {
    const base = (typeof doxaActiveRouterUrl === "string" && doxaActiveRouterUrl)
      ? doxaActiveRouterUrl.replace(/\/+$/, "")
      : (localStorage.getItem("doxa_reaper_remote_url") || "http://127.0.0.1:8080").replace(/\/+$/, "").replace(/\/doxa_.*$/i, "");
    const cmdVal = Date.now() + ":BIBLE:" + refLabel + "|||" + verseText;
    fetch(base + "/_/SET/EXTSTATE/DOXA_PLAYLIST/PROJ_CMD/" + encodeURIComponent(cmdVal), { mode: "no-cors", cache: "no-store" }).catch(() => {});
  } catch (e) {}
}

function projectBibleVerseFromTab(refLabel, verseText, verseIdxOpt) {
  if (typeof verseIdxOpt === "number") doxaBibleProjectedVerseIdx = verseIdxOpt;
  const payload = {
    mode: "bible",
    themeId: (typeof projState !== "undefined" && projState.themeId) ? projState.themeId : "ouro_liquido",
    position: "center",
    textStyle: "conferencia",
    textAnim: "blur",
    fontScale: 1.0,
    text: verseText,
    ref: refLabel,
    nextText: ""
  };
  try { localStorage.setItem("doxa_proj_state_v1", JSON.stringify(payload)); } catch (e) {}
  try {
    const ch = ("BroadcastChannel" in window) ? new BroadcastChannel("doxa_projecao_v1") : null;
    if (ch) { ch.postMessage({ type: "STATE", payload }); ch.close(); }
  } catch (e) {}
  // Envia também para o Telão Local do REAPER (mesmo telão das músicas!)
  sendBibleToReaperTelao(refLabel, verseText);

  const navBar = document.getElementById("biblia-live-nav-bar");
  const navLbl = document.getElementById("biblia-live-ref-lbl");
  if (navBar) navBar.classList.remove("hidden");
  if (navLbl) navLbl.textContent = refLabel;

  document.querySelectorAll("[data-bible-vidx]").forEach(el => {
    const active = Number(el.getAttribute("data-bible-vidx")) === doxaBibleProjectedVerseIdx;
    el.classList.toggle("border-amber-400", active);
    el.classList.toggle("bg-amber-500/10", active);
  });

  const toast = document.getElementById("single-download-toast");
  const icon = document.getElementById("single-download-icon");
  const text = document.getElementById("single-download-text");
  if (toast) {
    toast.classList.remove("hidden");
    if (icon) icon.className = "fa-solid fa-tv text-amber-400 text-base";
    if (text) text.textContent = `Projetado no Telão: ${refLabel}`;
    setTimeout(() => toast.classList.add("hidden"), 1800);
  }
}

function stepProjectedBibleVerse(delta) {
  if (!doxaBibleBooks) return;
  const book = doxaBibleBooks[doxaBibleBookIdx];
  if (!book) return;
  const verses = book.chapters[doxaBibleChapIdx] || [];
  if (!verses.length) return;

  let nextIdx = (doxaBibleProjectedVerseIdx < 0 ? 0 : doxaBibleProjectedVerseIdx + delta);
  if (nextIdx < 0) {
    if (doxaBibleChapIdx > 0) {
      doxaBibleChapIdx--;
      renderDoxaBibleSelectors();
      renderDoxaBibleChapter();
      const prevVerses = book.chapters[doxaBibleChapIdx] || [];
      nextIdx = Math.max(0, prevVerses.length - 1);
    } else {
      nextIdx = 0;
    }
  } else if (nextIdx >= verses.length) {
    if (doxaBibleChapIdx < book.chapters.length - 1) {
      doxaBibleChapIdx++;
      renderDoxaBibleSelectors();
      renderDoxaBibleChapter();
      nextIdx = 0;
    } else {
      nextIdx = verses.length - 1;
    }
  }
  const curVerses = book.chapters[doxaBibleChapIdx] || [];
  if (!curVerses[nextIdx]) return;
  const ref = `${book.name} ${doxaBibleChapIdx + 1}:${nextIdx + 1}`;
  projectBibleVerseFromTab(ref, curVerses[nextIdx], nextIdx);
  const rowEl = document.querySelector(`[data-bible-vidx="${nextIdx}"]`);
  if (rowEl) rowEl.scrollIntoView({ behavior: "smooth", block: "center" });
}

document.addEventListener("keydown", (e) => {
  const view = document.getElementById("view-biblia");
  if (!view || view.classList.contains("hidden")) return;
  const tag = (e.target && e.target.tagName || "").toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") return;
  if (e.key === "ArrowRight") { e.preventDefault(); stepProjectedBibleVerse(1); }
  else if (e.key === "ArrowLeft") { e.preventDefault(); stepProjectedBibleVerse(-1); }
});

function copyBibleVerseText(refLabel, verseText) {
  const full = `"${verseText}" (${refLabel} — NBV)`;
  if (navigator.clipboard) navigator.clipboard.writeText(full).catch(() => {});
  const toast = document.getElementById("single-download-toast");
  const icon = document.getElementById("single-download-icon");
  const text = document.getElementById("single-download-text");
  if (toast) {
    toast.classList.remove("hidden");
    if (icon) icon.className = "fa-solid fa-copy text-emerald-400 text-base";
    if (text) text.textContent = `Copiado: ${refLabel}`;
    setTimeout(() => toast.classList.add("hidden"), 1800);
  }
}

function renderDoxaBibleSelectors() {
  if (!doxaBibleBooks) return;
  const bookSel = document.getElementById("biblia-book-select");
  const chapSel = document.getElementById("biblia-chap-select");
  if (bookSel) {
    bookSel.innerHTML = doxaBibleBooks.map((b, i) => `<option value="${i}" ${i === doxaBibleBookIdx ? "selected" : ""}>${i + 1}. ${b.name}</option>`).join("");
  }
  const book = doxaBibleBooks[doxaBibleBookIdx] || doxaBibleBooks[0];
  if (chapSel && book) {
    chapSel.innerHTML = book.chapters.map((_, cIdx) => `<option value="${cIdx}" ${cIdx === doxaBibleChapIdx ? "selected" : ""}>Capítulo ${cIdx + 1}</option>`).join("");
  }
}

function renderDoxaBibleChapter() {
  const listEl = document.getElementById("biblia-verses-list");
  const titleEl = document.getElementById("biblia-chapter-title");
  if (!listEl || !doxaBibleBooks) return;
  const book = doxaBibleBooks[doxaBibleBookIdx] || doxaBibleBooks[0];
  const verses = (book && book.chapters[doxaBibleChapIdx]) || [];
  if (titleEl) titleEl.textContent = `${book.name} ${doxaBibleChapIdx + 1} (${verses.length} versículos — NBV)`;

  listEl.innerHTML = verses.map((vTxt, vIdx) => {
    const ref = `${book.name} ${doxaBibleChapIdx + 1}:${vIdx + 1}`;
    const safeRef = ref.replace(/'/g, "\\'");
    const safeTxt = String(vTxt).replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\n/g, " ");
    return `
      <div data-bible-vidx="${vIdx}" class="p-3 rounded-xl bg-black border border-slate-800 hover:border-amber-500/40 flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 transition">
        <div class="text-xs sm:text-sm text-slate-100 leading-relaxed flex-1">
          <span class="inline-block px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-black text-[11px] mr-2">${vIdx + 1}</span>${vTxt.replace(/</g, "&lt;")}
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <button type="button" onclick="copyBibleVerseText('${safeRef}', '${safeTxt}')" class="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:text-white text-[11px] font-bold" title="Copiar versículo">📋</button>
          <button type="button" onclick="projectBibleVerseFromTab('${safeRef}', '${safeTxt}', ${vIdx})" class="px-2.5 py-1.5 rounded-lg bg-amber-500 text-black text-[11px] font-black flex items-center gap-1" title="Projetar no Telão">📺 Projetar</button>
        </div>
      </div>`;
  }).join("");
}

function onDoxaBibleBookChange(val) {
  doxaBibleBookIdx = Math.max(0, Math.min((doxaBibleBooks?.length || 1) - 1, parseInt(val, 10) || 0));
  doxaBibleChapIdx = 0;
  renderDoxaBibleSelectors();
  renderDoxaBibleChapter();
}

function onDoxaBibleChapChange(val) {
  doxaBibleChapIdx = Math.max(0, parseInt(val, 10) || 0);
  renderDoxaBibleChapter();
}

function stepDoxaBibleChapter(delta) {
  if (!doxaBibleBooks) return;
  const book = doxaBibleBooks[doxaBibleBookIdx];
  if (!book) return;
  let nextChap = doxaBibleChapIdx + delta;
  if (nextChap < 0 && doxaBibleBookIdx > 0) {
    doxaBibleBookIdx--;
    doxaBibleChapIdx = doxaBibleBooks[doxaBibleBookIdx].chapters.length - 1;
  } else if (nextChap >= book.chapters.length && doxaBibleBookIdx < doxaBibleBooks.length - 1) {
    doxaBibleBookIdx++;
    doxaBibleChapIdx = 0;
  } else {
    doxaBibleChapIdx = Math.max(0, Math.min(book.chapters.length - 1, nextChap));
  }
  renderDoxaBibleSelectors();
  renderDoxaBibleChapter();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function searchDoxaBibleTab() {
  const inp = document.getElementById("biblia-search-input");
  const listEl = document.getElementById("biblia-verses-list");
  const titleEl = document.getElementById("biblia-chapter-title");
  if (!inp || !doxaBibleBooks || !listEl) return;

  const raw = inp.value.trim();
  if (!raw) { renderDoxaBibleChapter(); return; }

  const norm = raw.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  // 1. Verifica se é referência rápida (ex: "jo 3 16" ou "sl 23 1-6")
  const m = norm.match(/^([1-3]?\s?[a-z]+)\s+(\d+)(?:[\s:.]+(\d+)(?:\s*-\s*(\d+))?)?$/);
  if (m) {
    const bk = m[1].replace(/\s+/g, "");
    const cap = parseInt(m[2], 10);
    const v1 = m[3] ? parseInt(m[3], 10) : null;
    const v2 = m[4] ? parseInt(m[4], 10) : v1;
    const bIdx = doxaBibleBooks.findIndex(b => {
      const ab = String(b.abbrev || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      const nm = String(b.name || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, "");
      return ab === bk || nm.startsWith(bk);
    });
    if (bIdx > -1 && doxaBibleBooks[bIdx].chapters[cap - 1]) {
      doxaBibleBookIdx = bIdx;
      doxaBibleChapIdx = cap - 1;
      renderDoxaBibleSelectors();
      if (!v1) { renderDoxaBibleChapter(); return; }
      const verses = doxaBibleBooks[bIdx].chapters[cap - 1];
      const slice = [];
      for (let v = v1; v <= Math.min(v2, verses.length); v++) if (verses[v - 1]) slice.push(verses[v - 1]);
      if (slice.length) {
        const ref = `${doxaBibleBooks[bIdx].name} ${cap}:${v1}${v2 > v1 ? "-" + v2 : ""}`;
        const joined = slice.join(" ");
        const safeRef = ref.replace(/'/g, "\\'");
        const safeTxt = joined.replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\n/g, " ");
        if (titleEl) titleEl.textContent = `Referência Encontrada: ${ref}`;
        listEl.innerHTML = `
          <div class="p-4 rounded-2xl bg-amber-500/15 border border-amber-400 space-y-3">
            <div class="text-sm sm:text-base font-bold text-white leading-relaxed">${joined.replace(/</g, "&lt;")}</div>
            <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-amber-500/30">
              <span class="text-xs font-black text-amber-300 uppercase">${ref} (NBV)</span>
              <div class="flex gap-2">
                <button type="button" onclick="copyBibleVerseText('${safeRef}','${safeTxt}')" class="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs font-bold">📋 Copiar</button>
                <button type="button" onclick="projectBibleVerseFromTab('${safeRef}','${safeTxt}')" class="px-4 py-1.5 rounded-xl bg-amber-500 text-black text-xs font-black">📺 Projetar no Telão</button>
              </div>
            </div>
          </div>`;
        return;
      }
    }
  }

  // 2. Busca por palavra-chave em toda a Bíblia (até 60 resultados)
  const hits = [];
  for (let bi = 0; bi < doxaBibleBooks.length && hits.length < 60; bi++) {
    const b = doxaBibleBooks[bi];
    for (let ci = 0; ci < b.chapters.length && hits.length < 60; ci++) {
      const ch = b.chapters[ci];
      for (let vi = 0; vi < ch.length && hits.length < 60; vi++) {
        const txtNorm = ch[vi].toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        if (txtNorm.includes(norm)) {
          hits.push({ ref: `${b.name} ${ci + 1}:${vi + 1}`, text: ch[vi] });
        }
      }
    }
  }
  if (titleEl) titleEl.textContent = `Busca por "${raw}" (${hits.length} resultado${hits.length === 1 ? "" : "s"})`;
  if (!hits.length) {
    listEl.innerHTML = `<div class="p-6 text-center text-xs text-slate-400">Nenhum versículo encontrado para "${raw}".</div>`;
    return;
  }
  listEl.innerHTML = hits.map(h => {
    const safeRef = h.ref.replace(/'/g, "\\'");
    const safeTxt = h.text.replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\n/g, " ");
    return `
      <div class="p-3 rounded-xl bg-black border border-slate-800 hover:border-amber-500/40 flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
        <div class="text-xs sm:text-sm text-slate-100 leading-relaxed flex-1">
          <strong class="text-amber-300 mr-1.5">${h.ref}</strong>${h.text.replace(/</g, "&lt;")}
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <button type="button" onclick="copyBibleVerseText('${safeRef}', '${safeTxt}')" class="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 text-[11px] font-bold">📋</button>
          <button type="button" onclick="projectBibleVerseFromTab('${safeRef}', '${safeTxt}')" class="px-2.5 py-1.5 rounded-lg bg-amber-500 text-black text-[11px] font-black">📺 Projetar</button>
        </div>
      </div>`;
  }).join("");
}

function ensureBibliaDomAndNav() {
  const mainEl = document.querySelector("main");
  if (mainEl && !document.getElementById("view-biblia")) {
    const sec = document.createElement("section");
    sec.id = "view-biblia";
    sec.className = "hidden space-y-4 pb-20";
    sec.innerHTML = `
      <div class="bg-slate-900 border border-amber-500/40 rounded-2xl p-4 space-y-3 shadow-xl">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-300 text-lg shrink-0">
              <i class="fa-solid fa-book-bible"></i>
            </div>
            <div>
              <h2 class="text-base sm:text-lg font-black text-white leading-tight">Bíblia Sagrada (NBV — Nova Bíblia Viva)</h2>
              <p class="text-xs text-slate-400">Leitura completa offline, busca rápida por referência ou palavra-chave e envio direto ao Telão</p>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <span id="biblia-status-pill" class="text-[11px] px-2.5 py-1 rounded-full bg-black border border-amber-500/40 text-amber-300 font-bold">Pronta</span>
            <button type="button" onclick="window.open('./telao.html','DOXA_TELAO_ONLINE','width=1280,height=720')" class="px-3 py-1.5 rounded-xl bg-amber-500 text-black text-xs font-black">🖥️ Abrir Telão</button>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-12 gap-2">
          <div class="md:col-span-4">
            <select id="biblia-book-select" onchange="onDoxaBibleBookChange(this.value)" class="w-full px-3 py-2 bg-black border border-slate-700 rounded-xl text-xs text-white font-bold"></select>
          </div>
          <div class="md:col-span-3 flex gap-1.5">
            <button type="button" onclick="stepDoxaBibleChapter(-1)" class="px-2.5 py-2 rounded-xl bg-black border border-slate-700 text-white text-xs font-black">◀</button>
            <select id="biblia-chap-select" onchange="onDoxaBibleChapChange(this.value)" class="flex-1 px-2.5 py-2 bg-black border border-slate-700 rounded-xl text-xs text-amber-300 font-bold"></select>
            <button type="button" onclick="stepDoxaBibleChapter(1)" class="px-2.5 py-2 rounded-xl bg-black border border-slate-700 text-white text-xs font-black">▶</button>
          </div>
          <div class="md:col-span-5 flex gap-1.5">
            <input type="text" id="biblia-search-input" onkeydown="if(event.key==='Enter')searchDoxaBibleTab()" placeholder="Referência (ex: jo 3 16, sl 23 1-3) ou palavra..." class="flex-1 px-3 py-2 bg-black border border-slate-700 rounded-xl text-xs text-white" />
            <button type="button" onclick="searchDoxaBibleTab()" class="px-3.5 py-2 rounded-xl bg-amber-500 text-black text-xs font-black">Buscar</button>
          </div>
        </div>
      </div>

      <div class="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3 shadow-lg">
        <div class="flex items-center justify-between border-b border-slate-800 pb-2">
          <h3 id="biblia-chapter-title" class="text-sm font-black text-amber-300">Carregando Bíblia NBV...</h3>
          <button type="button" onclick="document.getElementById('biblia-search-input').value='';renderDoxaBibleChapter();" class="text-[11px] text-slate-400 hover:text-white font-bold">Voltar ao Capítulo</button>
        </div>
        <div id="biblia-live-nav-bar" class="hidden bg-black border border-amber-500/50 rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-2 mb-2">
          <span class="text-xs font-black text-amber-300">📺 No Telão: <span id="biblia-live-ref-lbl" class="text-white">—</span></span>
          <div class="flex items-center gap-1.5">
            <button type="button" onclick="stepProjectedBibleVerse(-1)" class="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white text-xs font-black">◀ Versículo Ant. (←)</button>
            <button type="button" onclick="stepProjectedBibleVerse(1)" class="px-3 py-1.5 rounded-lg bg-amber-500 text-black text-xs font-black">Próx. Versículo (→) ▶</button>
          </div>
        </div>
        <div id="biblia-verses-list" class="space-y-2"></div>
      </div>
    `;
    mainEl.appendChild(sec);
  }

  const topNav = document.querySelector("header nav");
  if (topNav && !document.getElementById("tab-biblia")) {
    const b = document.createElement("button");
    b.id = "tab-biblia";
    b.type = "button";
    b.onclick = () => switchTab("biblia");
    b.className = "px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 text-slate-300 hover:text-white";
    b.innerHTML = `<i class="fa-solid fa-book-bible text-amber-400"></i><span>Bíblia</span>`;
    topNav.appendChild(b);
  }

  const drawerList = document.querySelector("#side-drawer .space-y-1\\.5");
  const drawerDivider = drawerList ? drawerList.querySelector(".pt-2.border-t") : null;
  if (drawerList && !document.getElementById("drawer-tab-biblia")) {
    const db = document.createElement("button");
    db.id = "drawer-tab-biblia";
    db.type = "button";
    db.onclick = () => { if (typeof closeSideDrawer === "function") closeSideDrawer(); switchTab("biblia"); };
    db.className = "w-full px-3.5 py-2.5 rounded-xl text-left text-sm font-semibold flex items-center justify-between text-slate-300 hover:bg-slate-800";
    db.innerHTML = `<span class="flex items-center gap-3"><i class="fa-solid fa-book-bible w-5 text-center text-amber-400"></i><span>Bíblia (NBV)</span></span>`;
    if (drawerDivider) drawerList.insertBefore(db, drawerDivider);
    else drawerList.appendChild(db);
  }
}

const _prevSwitchTabBeforeBiblia = switchTab;
switchTab = function(tab) {
  ensureBibliaDomAndNav();
  if (tab === "biblia") {
    ["musicas", "repertorios", "midi", "vs", "pedidos", "relatorios", "gdrum", "pads", "partituras", "medleys", "celula", "ensaio", "remote", "projecao", "leiame", "paineis", "fundos", "biblia"].forEach(t => {
      document.getElementById(`view-${t}`)?.classList.toggle("hidden", t !== "biblia");
    });
    const pill = document.getElementById("active-tab-pill");
    if (pill) pill.textContent = "Bíblia NBV";
    document.getElementById("stage-pro-toolbar")?.classList.add("hidden");
    loadDoxaBibleNbv().then(() => {
      renderDoxaBibleSelectors();
      renderDoxaBibleChapter();
    });
    window.scrollTo({ top: 0 });
    return;
  }
  document.getElementById("view-biblia")?.classList.add("hidden");
  _prevSwitchTabBeforeBiblia(tab);
};

ensureBibliaDomAndNav();
