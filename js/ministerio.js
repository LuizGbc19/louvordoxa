// ============================================================================
// DOXA v7.0.8 — MÓDULO MINISTÉRIO (ESCALA MENSAL + MINISTRAÇÃO & GUIA DA EQUIPE)
// 1. Escala Mensal da Equipe (sincronizada na Planilha aba "Escalas" + WhatsApp)
// 2. Ministração & Guia da Equipe:
//    - Aberturas de Culto Prontas (com clique para abrir na Bíblia NBV / Telão)
//    - Devocionais para Equipe de Louvor (5-10 min para o ensaio)
//    - Campo Harmônico Interativo (12 tons) + Sinais de Palco + Glossário
// ============================================================================

(function () {
  "use strict";

  const ESCALA_STORAGE_KEY = "doxa_escala_mensal_v708";
  const ESCALA_MEMBERS_KEY = "doxa_escala_membros_v708";
  const CUSTOM_ABERTURAS_KEY = "doxa_custom_aberturas_v708";

  const ESCALA_ROLES = [
    { key: "ministro", label: "Ministro(a)", icon: "fa-microphone-lines" },
    { key: "backing", label: "Backing Vocals", icon: "fa-users" },
    { key: "teclado", label: "Teclado / VS", icon: "fa-keyboard" },
    { key: "violao", label: "Violão", icon: "fa-guitar" },
    { key: "guitarra", label: "Guitarra", icon: "fa-bolt" },
    { key: "baixo", label: "Baixo", icon: "fa-wave-square" },
    { key: "bateria", label: "Bateria", icon: "fa-drum" },
    { key: "som", label: "Mesa de Som", icon: "fa-sliders" },
    { key: "midia", label: "Projeção / Mídia", icon: "fa-tv" }
  ];

  let escalaItems = []; // [{ id, data, culto, tema, funcoes: { ministro, backing, ... }, obs }]
  let escalaViewDate = new Date();
  let ministerioSubTab = "aberturas";
  let selectedHarmonicRoot = "C";
  let selectedHarmonicMode = "MAIOR";

  // --------------------------------------------------------------------------
  // BASE DE CONTEÚDO: ABERTURAS, DEVOCIONAIS, CAMPO HARMÔNICO & SINAIS
  // --------------------------------------------------------------------------
  const DEFAULT_ABERTURAS = [
    {
      tema: "Adoração & Entrega",
      titulo: "Entrando com Gratidão e Reverência",
      ref: "Salmos 100:2-4",
      texto: "Igreja, boa noite/bom dia! A Palavra nos convida a entrar pelas portas do Senhor com ações de graças e nos seus átrios com louvor. Antes de pedir qualquer coisa hoje, vamos reconhecer quem Ele é — fiel, santo e presente neste lugar. Coloque-se de pé e adore conosco!"
    },
    {
      tema: "Fé & Confiança",
      titulo: "Descansando nas Promessas",
      ref: "Salmos 46:1",
      texto: "Talvez você tenha chegado hoje carregando preocupações da semana. A Bíblia declara que Deus é o nosso refúgio e fortaleza, socorro bem presente na angústia. Enquanto cantamos, entregue o controle nas mãos dEle e declare que Ele continua no trono!"
    },
    {
      tema: "Santa Ceia",
      titulo: "Memória da Cruz e Aliança",
      ref: "1 Coríntios 11:26",
      texto: "Hoje nos reunimos ao redor da mesa do Senhor para anunciar a Sua morte até que Ele venha. Que o nosso louvor prepare o nosso coração em gratidão pelo sacrifício perfeito de Jesus na cruz."
    },
    {
      tema: "Gratidão & Celebração",
      titulo: "Alegria na Presença de Deus",
      ref: "Salmos 122:1",
      texto: "Alegrei-me quando me disseram: Vamos à casa do Senhor! Não estamos aqui por obrigação, mas porque fomos alcançados pela graça. Vamos celebrar com palmas, alegria e voz alta aquilo que Deus tem feito!"
    },
    {
      tema: "Avivamento & Espírito Santo",
      titulo: "Clamor por Renovação",
      ref: "Atos 1:8",
      texto: "Senhor, nós não queremos apenas cumprir uma programação — queremos a Tua presença real. Sopra o Teu Espírito sobre cada família aqui hoje. Igreja, abra o coração e clame conosco!"
    },
    {
      tema: "Consagração & Santidade",
      titulo: "Adoradores em Espírito e em Verdade",
      ref: "João 4:23-24",
      texto: "O Pai procura verdadeiros adoradores — pessoas cujo louvor nasce de uma vida rendida. Vamos aquietar os pensamentos, desligar das distrações e oferecer a Deus o nosso melhor sacrifício de louvor."
    },
    {
      tema: "Família & Comunhão",
      titulo: "A Bênção da Unidade",
      ref: "Salmos 133:1",
      texto: "Oh, quão bom e suave é que os irmãos vivam em união! É ali que o Senhor ordena a bênção e a vida para sempre. Olhe para quem está ao seu lado, sorria e vamos adorar em uma só voz!"
    },
    {
      tema: "Cura & Consolo",
      titulo: "Deus Perto dos Quebrantados",
      ref: "Salmos 34:18",
      texto: "Perto está o Senhor dos que têm o coração quebrantado. Se hoje você precisa de renovo emocional, físico ou espiritual, receba esse momento de louvor como um abraço do Pai sobre a sua vida."
    }
  ];

  const DEVOCIONAIS_EQUIPE = [
    {
      titulo: "1. Excelência não substitui Consagração",
      ref: "Salmos 33:3",
      tempo: "5 min",
      reflexao: "Tocar bem e ensaiar com seriedade honra a Deus, mas técnica sem coração vira apenas performance. Antes de abrir o REAPER ou afinar o instrumento, alinhe o coração com o Senhor.",
      oracao: "Senhor, que a nossa técnica sirva à Tua unção, e nunca ao nosso ego."
    },
    {
      titulo: "2. Servir nos Bastidores tem o Mesmo Valor",
      ref: "Colossenses 3:23-24",
      tempo: "5 min",
      reflexao: "Quem passa slides, opera a mesa de som ou chega cedo para passar cabos está ministrando tanto quanto quem segura o microfone. Tudo o que fazemos é para o Senhor, não para aplausos.",
      oracao: "Pai, abençoa cada pessoa da mídia, som e apoio; recompensa a fidelidade de cada um."
    },
    {
      titulo: "3. Unidade Antes do Primeiro Acorde",
      ref: "Salmos 133:1",
      tempo: "7 min",
      reflexao: "Quando há mágoa, fofoca ou competição na equipe, a igreja sente o peso espiritual. Resolva pendências antes de subir ao altar — a harmonia entre nós prepara o ambiente para Deus agir.",
      oracao: "Espírito Santo, guarda a nossa equipe em amor, perdão e humildade."
    },
    {
      titulo: "4. Sensibilidade ao Espontâneo e à Liderança",
      ref: "1 Coríntios 14:40",
      tempo: "6 min",
      reflexao: "Planejamento (click, VS, medley) não apaga o Espírito — ele traz paz e liberdade para ouvir a direção do culto sem pânico. Esteja atento aos sinais do ministro e do pastor.",
      oracao: "Dá-nos discernimento para fluir com ordem, sensibilidade e obediência."
    },
    {
      titulo: "5. Adorador no Palco, Adorador na Segunda-Feira",
      ref: "Romanos 12:1",
      tempo: "6 min",
      reflexao: "O culto de domingo é o transbordar da nossa semana com Deus. Cultive seu devocional pessoal fora do ensaio para não ministrar com o tanque vazio.",
      oracao: "Renova nossa fome pela Tua Palavra e pela oração todos os dias da semana."
    },
    {
      titulo: "6. Quando o Erro Acontece Ao Vivo",
      ref: "2 Coríntios 12:9",
      tempo: "5 min",
      reflexao: "Um acorde errado ou um atraso no slide não cancela o agir de Deus. Sorria, ajuste com calma, cubra o colega em amor e continue conduzindo a igreja a olhar para Cristo.",
      oracao: "Tira de nós o medo e o perfeccionismo ansioso; Tua graça nos basta."
    }
  ];

  const SINAIS_PALCO = [
    { sinal: "☝️ Dedo girando para cima", significado: "Repetir a seção atual (Refrão / Ponte)" },
    { sinal: "⬆️ Mão subindo aberta", significado: "Crescer dinâmica (Subir intensidade / Bateria cheia)" },
    { sinal: "⬇️ Mão descendo devagar", significado: "Baixar dinâmica (Só Piano/Pad e Voz)" },
    { sinal: "✊ Punho fechado / Corte", significado: "Parada seca (Break) no próximo tempo 1" },
    { sinal: "✋ Palma aberta parada", significado: "Segurar o acorde / Sustentar no Pad (Espontâneo)" },
    { sinal: "👉 Mão apontando para frente", significado: "Seguir para a próxima seção ou próxima música do Medley" },
    { sinal: "🔄 Dois dedos em círculo", significado: "Voltar ao início / Turnaround (Intro)" },
    { sinal: "🙏 Mãos abertas / Olhar pro líder", significado: "Encerrar a música suavemente no acorde final" }
  ];

  const GLOSSARIO_MUSICOS = [
    { termo: "VS (Virtual Sound)", desc: "Faixas gravadas (stems) que acompanham a banda ao vivo (pads, strings, percussão, guia)." },
    { termo: "Click / Metrônomo", desc: "Pulso rítmico no fone para manter toda a banda cravada no mesmo BPM." },
    { termo: "Guia (Cue)", desc: "Voz no fone anunciando a próxima parte da música ('Refrão, 1, 2, 3, 4') antes de entrar." },
    { termo: "Pad Contínuo", desc: "Cama harmônica sustentada no tom da música que preenche vazios e une transições." },
    { termo: "Dinâmica", desc: "Controle de volume e intensidade (verso suave → pré-refrão crescendo → refrão cheio)." },
    { termo: "Transposição (st)", desc: "Mudança de tom da música em semitons (+1 = meio tom acima, -2 = um tom abaixo)." },
    { termo: "Headroom / Gain", desc: "Folga de volume antes de distorcer; manter faders equilibrados evita saturar a mesa." },
    { termo: "Turnaround", desc: "Sequência curta de acordes no fim do refrão para voltar ao verso ou repetir." }
  ];

  const CHROMATIC_SHARP = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const HARMONIC_MAJOR_INTERVALS = [0, 2, 4, 5, 7, 9, 11];
  const HARMONIC_MAJOR_QUALITIES = ["", "m", "m", "", "", "m", "m7(b5)"];
  const HARMONIC_MAJOR_ROMAN = ["I", "ii", "iii", "IV", "V", "vi", "vii°"];
  const HARMONIC_MINOR_INTERVALS = [0, 2, 3, 5, 7, 8, 10];
  const HARMONIC_MINOR_QUALITIES = ["m", "m7(b5)", "", "m", "m", "", ""];
  const HARMONIC_MINOR_ROMAN = ["i", "ii°", "III", "iv", "v", "VI", "VII"];

  function getHarmonicFieldChords(rootNote, mode) {
    const idx = CHROMATIC_SHARP.indexOf(rootNote);
    if (idx < 0) return [];
    const intervals = mode === "MENOR" ? HARMONIC_MINOR_INTERVALS : HARMONIC_MAJOR_INTERVALS;
    const quals = mode === "MENOR" ? HARMONIC_MINOR_QUALITIES : HARMONIC_MAJOR_QUALITIES;
    const romans = mode === "MENOR" ? HARMONIC_MINOR_ROMAN : HARMONIC_MAJOR_ROMAN;
    return intervals.map((semi, i) => ({
      roman: romans[i],
      chord: CHROMATIC_SHARP[(idx + semi) % 12] + quals[i]
    }));
  }

  // --------------------------------------------------------------------------
  // STORAGE & SYNC DA ESCALA MENSAL
  // --------------------------------------------------------------------------
  function loadLocalEscala() {
    try {
      const raw = localStorage.getItem(ESCALA_STORAGE_KEY);
      if (raw) escalaItems = JSON.parse(raw) || [];
    } catch (e) { escalaItems = []; }
  }

  function saveLocalEscala() {
    try {
      localStorage.setItem(ESCALA_STORAGE_KEY, JSON.stringify(escalaItems));
    } catch (e) {}
  }

  function loadMembersList() {
    try {
      const raw = localStorage.getItem(ESCALA_MEMBERS_KEY);
      if (raw) return JSON.parse(raw) || [];
    } catch (e) {}
    return [];
  }

  function saveMembersList(list) {
    try {
      localStorage.setItem(ESCALA_MEMBERS_KEY, JSON.stringify(list));
    } catch (e) {}
  }

  function parseBrDateToObj(brDate) {
    const m = String(brDate || "").trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (!m) return null;
    return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  }

  window.doxaEscalaSyncFromSheet = async function (showAlert = false) {
    const icon = document.getElementById("escala-sync-icon");
    if (icon) icon.classList.add("fa-spin");
    loadLocalEscala();

    if (navigator.onLine && typeof scriptUrl !== "undefined" && scriptUrl) {
      try {
        const res = await fetch(`${scriptUrl}?action=listarEscalas&t=${Date.now()}`);
        const d = await res.json();
        if (d && d.status === "ok" && Array.isArray(d.escalas)) {
          escalaItems = d.escalas;
          saveLocalEscala();
          if (showAlert) alert(`✅ Escala sincronizada (${escalaItems.length} cultos)!`);
        }
      } catch (e) {
        if (showAlert) alert("Usando escala local (adicione o PATCH_Codigo_gs_v7.0.8.txt no Apps Script para sincronizar na planilha).");
      }
    }
    if (icon) icon.classList.remove("fa-spin");
    renderEscalaView();
  };

  window.doxaEscalaImportFromRepertorios = function () {
    if (typeof repertorios === "undefined" || !Array.isArray(repertorios) || !repertorios.length) {
      alert("Nenhum repertório carregado no calendário ainda.");
      return;
    }
    const y = escalaViewDate.getFullYear();
    const m = escalaViewDate.getMonth();
    let added = 0;

    repertorios.forEach(rep => {
      const dt = parseBrDateToObj(rep.dia);
      if (!dt || dt.getFullYear() !== y || dt.getMonth() !== m) return;
      const exists = escalaItems.some(e => e.data === rep.dia && (e.culto || "").toLowerCase() === (rep.culto || "").toLowerCase());
      if (!exists) {
        escalaItems.push({
          id: "esc_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
          data: rep.dia,
          culto: rep.culto || "Domingo",
          tema: rep.tema || "",
          funcoes: {},
          obs: ""
        });
        added++;
      }
    });

    saveLocalEscala();
    renderEscalaView();
    if (added > 0) {
      alert(`✅ ${added} culto(s) importado(s) do Calendário de Repertórios para este mês!`);
    } else {
      alert("Todos os cultos deste mês já estão na Escala.");
    }
  };

  window.doxaEscalaChangeMonth = function (delta) {
    escalaViewDate = new Date(escalaViewDate.getFullYear(), escalaViewDate.getMonth() + delta, 1);
    renderEscalaView();
  };

  window.doxaEscalaAddCulto = function () {
    const dataStr = (document.getElementById("escala-new-data")?.value || "").trim();
    const cultoStr = (document.getElementById("escala-new-culto")?.value || "Domingo").trim();
    const temaStr = (document.getElementById("escala-new-tema")?.value || "").trim();
    if (!dataStr) {
      alert("Informe a data no formato DD/MM/AAAA (ex: 28/12/2026).");
      return;
    }
    const item = {
      id: "esc_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      data: dataStr,
      culto: cultoStr,
      tema: temaStr,
      funcoes: {},
      obs: ""
    };
    escalaItems.push(item);
    saveLocalEscala();
    const dt = parseBrDateToObj(dataStr);
    if (dt) escalaViewDate = new Date(dt.getFullYear(), dt.getMonth(), 1);
    renderEscalaView();
    window.doxaEscalaSaveItemToSheet(item.id, false);
  };

  window.doxaEscalaUpdateField = function (id, roleKey, val) {
    const item = escalaItems.find(x => x.id === id);
    if (!item) return;
    if (!item.funcoes) item.funcoes = {};
    if (roleKey === "__obs") item.obs = val;
    else item.funcoes[roleKey] = val;
    saveLocalEscala();

    // Memoriza nomes digitados para autocomplete rápido
    if (roleKey !== "__obs" && val && val.trim().length >= 2) {
      const mem = loadMembersList();
      val.split(/[,/]/).map(s => s.trim()).filter(Boolean).forEach(n => {
        if (!mem.includes(n)) mem.push(n);
      });
      saveMembersList(mem.sort());
    }
  };

  window.doxaEscalaSaveItemToSheet = async function (id, showFeedback = true) {
    const item = escalaItems.find(x => x.id === id);
    if (!item) return;
    saveLocalEscala();

    if (!navigator.onLine || typeof scriptUrl === "undefined" || !scriptUrl) {
      if (showFeedback) alert("Salvo localmente (sem conexão com o Apps Script).");
      return;
    }
    try {
      const res = await fetch(scriptUrl, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ action: "salvarEscala", escala: item })
      });
      const d = await res.json();
      if (showFeedback) {
        if (d && d.status === "ok") alert(`✅ Escala de ${item.data} (${item.culto}) salva na planilha Google!`);
        else alert("Salvo localmente. Para gravar na planilha Google, aplique o PATCH_Codigo_gs_v7.0.8.txt no Apps Script.");
      }
    } catch (e) {
      if (showFeedback) alert("Salvo localmente no navegador.");
    }
  };

  window.doxaEscalaDeleteItem = async function (id) {
    if (!confirm("Remover esta data da escala?")) return;
    escalaItems = escalaItems.filter(x => x.id !== id);
    saveLocalEscala();
    renderEscalaView();
    if (navigator.onLine && typeof scriptUrl !== "undefined" && scriptUrl) {
      try {
        await fetch(scriptUrl, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({ action: "excluirEscala", id })
        });
      } catch (e) {}
    }
  };

  function formatEscalaWhatsAppText(items, headerTitle) {
    const lines = [`📅 *ESCALA DOXA — ${headerTitle.toUpperCase()}*`, ""];
    items.forEach(it => {
      lines.push(`*${it.data} — ${it.culto}*${it.tema ? ` (${it.tema})` : ""}`);
      ESCALA_ROLES.forEach(r => {
        const v = (it.funcoes && it.funcoes[r.key]) ? String(it.funcoes[r.key]).trim() : "";
        if (v) lines.push(`• ${r.label}: ${v}`);
      });
      if (it.obs && it.obs.trim()) lines.push(`_Obs: ${it.obs.trim()}_`);
      lines.push("");
    });
    lines.push("🙏 _Qualquer imprevisto, avise a liderança com antecedência._");
    return lines.join("\n");
  }

  window.doxaEscalaSendWhatsApp = function (singleId = "") {
    const y = escalaViewDate.getFullYear();
    const m = escalaViewDate.getMonth();
    const monthLabel = escalaViewDate.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });

    let targets = [];
    if (singleId) {
      const f = escalaItems.find(x => x.id === singleId);
      if (f) targets = [f];
    } else {
      targets = escalaItems.filter(it => {
        const dt = parseBrDateToObj(it.data);
        return dt && dt.getFullYear() === y && dt.getMonth() === m;
      }).sort((a, b) => (parseBrDateToObj(a.data) || 0) - (parseBrDateToObj(b.data) || 0));
    }

    if (!targets.length) {
      alert("Nenhuma escala cadastrada neste mês para compartilhar.");
      return;
    }

    const txt = formatEscalaWhatsAppText(targets, singleId ? `${targets[0].data}` : monthLabel);
    try { navigator.clipboard.writeText(txt); } catch (e) {}
    window.open(`https://wa.me/?text=${encodeURIComponent(txt)}`, "_blank");
  };

  function renderEscalaView() {
    const monthLbl = document.getElementById("escala-month-label");
    const grid = document.getElementById("escala-cards-list");
    const dl = document.getElementById("escala-members-datalist");
    if (!grid) return;

    const y = escalaViewDate.getFullYear();
    const m = escalaViewDate.getMonth();
    if (monthLbl) {
      monthLbl.textContent = escalaViewDate.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
    }
    if (dl) {
      dl.innerHTML = loadMembersList().map(n => `<option value="${n.replace(/"/g, "&quot;")}"></option>`).join("");
    }

    const monthItems = escalaItems
      .filter(it => {
        const dt = parseBrDateToObj(it.data);
        return !dt || (dt.getFullYear() === y && dt.getMonth() === m);
      })
      .sort((a, b) => (parseBrDateToObj(a.data) || 0) - (parseBrDateToObj(b.data) || 0));

    if (!monthItems.length) {
      grid.innerHTML = `
        <div class="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center space-y-2">
          <i class="fa-solid fa-calendar-check text-3xl text-amber-400/70"></i>
          <p class="text-sm font-bold text-white">Nenhum culto escalado neste mês</p>
          <p class="text-xs text-slate-400">Clique em <strong>Puxar Datas do Calendário</strong> acima ou adicione uma nova data manualmente.</p>
        </div>`;
      return;
    }

    grid.innerHTML = monthItems.map(it => `
      <div class="bg-slate-900 border border-amber-500/30 rounded-2xl p-4 space-y-3 shadow-lg">
        <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
          <div>
            <span class="text-xs font-black px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40">${it.data}</span>
            <span class="ml-2 text-sm font-extrabold text-white">${it.culto || "Culto"}</span>
            ${it.tema ? `<span class="ml-1.5 text-xs text-slate-400">• ${it.tema}</span>` : ""}
          </div>
          <div class="flex items-center gap-1.5">
            <button type="button" onclick="window.doxaEscalaSaveItemToSheet('${it.id}', true)" class="px-2.5 py-1.5 rounded-lg bg-emerald-600/25 border border-emerald-500/40 text-emerald-300 text-xs font-bold"><i class="fa-solid fa-cloud-arrow-up mr-1"></i>Salvar Planilha</button>
            <button type="button" onclick="window.doxaEscalaSendWhatsApp('${it.id}')" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold"><i class="fa-brands fa-whatsapp mr-1"></i>WhatsApp</button>
            <button type="button" onclick="window.doxaEscalaDeleteItem('${it.id}')" class="px-2 py-1.5 rounded-lg bg-rose-900/40 text-rose-300 text-xs font-bold">✕</button>
          </div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          ${ESCALA_ROLES.map(r => `
            <div class="bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-2 space-y-1">
              <label class="text-[10px] font-bold uppercase text-amber-300/90 flex items-center gap-1.5">
                <i class="fa-solid ${r.icon} w-3.5 text-center"></i><span>${r.label}</span>
              </label>
              <input type="text" list="escala-members-datalist" value="${String((it.funcoes && it.funcoes[r.key]) || "").replace(/"/g, "&quot;")}" onchange="window.doxaEscalaUpdateField('${it.id}','${r.key}',this.value)" placeholder="Nome..." class="w-full px-2 py-1 bg-black border border-slate-800 rounded-lg text-xs text-white" />
            </div>
          `).join("")}
        </div>
        <input type="text" value="${String(it.obs || "").replace(/"/g, "&quot;")}" onchange="window.doxaEscalaUpdateField('${it.id}','__obs',this.value)" placeholder="Observações (ex: Ensaio às 17h30, uniforme preto...)" class="w-full px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-200" />
      </div>
    `).join("");
  }

  // --------------------------------------------------------------------------
  // ABA MINISTRAÇÃO & GUIA DA EQUIPE
  // --------------------------------------------------------------------------
  function loadAllAberturas() {
    let custom = [];
    try {
      const raw = localStorage.getItem(CUSTOM_ABERTURAS_KEY);
      if (raw) custom = JSON.parse(raw) || [];
    } catch (e) {}
    return [...custom, ...DEFAULT_ABERTURAS];
  }

  window.doxaMinAddCustomAbertura = function () {
    const tema = (document.getElementById("min-ab-tema")?.value || "Adoração").trim();
    const titulo = (document.getElementById("min-ab-titulo")?.value || "").trim();
    const ref = (document.getElementById("min-ab-ref")?.value || "").trim();
    const texto = (document.getElementById("min-ab-texto")?.value || "").trim();
    if (!titulo || !texto) {
      alert("Preencha o título e o texto da abertura.");
      return;
    }
    let custom = [];
    try { custom = JSON.parse(localStorage.getItem(CUSTOM_ABERTURAS_KEY) || "[]"); } catch (e) {}
    custom.unshift({ tema, titulo, ref, texto, custom: true });
    localStorage.setItem(CUSTOM_ABERTURAS_KEY, JSON.stringify(custom));
    renderMinisterioContent();
  };

  window.doxaMinOpenVerseInBible = function (ref) {
    if (typeof switchTab === "function") switchTab("biblia");
    setTimeout(() => {
      const search = document.getElementById("biblia-search-input") || document.querySelector("#view-biblia input[type='text']");
      if (search) {
        search.value = ref;
        search.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }, 150);
  };

  window.doxaMinSwitchSubTab = function (sub) {
    ministerioSubTab = sub;
    ["aberturas", "devocionais", "guia"].forEach(id => {
      const btn = document.getElementById("min-subtab-" + id);
      if (!btn) return;
      if (id === sub) {
        btn.className = "px-3.5 py-2 rounded-xl bg-amber-500 text-black text-xs font-black";
      } else {
        btn.className = "px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 text-xs font-bold";
      }
    });
    renderMinisterioContent();
  };

  window.doxaMinSelectHarmonic = function (root, mode) {
    if (root) selectedHarmonicRoot = root;
    if (mode) selectedHarmonicMode = mode;
    renderMinisterioContent();
  };

  function renderMinisterioContent() {
    const body = document.getElementById("ministerio-body");
    if (!body) return;

    if (ministerioSubTab === "aberturas") {
      const list = loadAllAberturas();
      body.innerHTML = `
        <div class="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2.5">
          <div class="text-xs font-extrabold uppercase text-amber-300">+ Nova Ficha de Abertura de Culto</div>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input type="text" id="min-ab-tema" placeholder="Tema (ex: Adoração, Ceia)" class="px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white" />
            <input type="text" id="min-ab-titulo" placeholder="Título da abertura" class="px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white" />
            <input type="text" id="min-ab-ref" placeholder="Versículo (ex: Salmos 100:2)" class="px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white" />
          </div>
          <textarea id="min-ab-texto" rows="2" placeholder="Escreva o roteiro curto de abertura..." class="w-full p-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white"></textarea>
          <div class="flex justify-end">
            <button type="button" onclick="window.doxaMinAddCustomAbertura()" class="px-3.5 py-1.5 rounded-xl bg-amber-500 text-black text-xs font-black">Salvar Abertura</button>
          </div>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          ${list.map(ab => `
            <div class="bg-slate-900 border border-amber-500/25 rounded-2xl p-4 space-y-2 shadow">
              <div class="flex items-center justify-between gap-2">
                <span class="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300">${ab.tema}</span>
                ${ab.ref ? `<button type="button" onclick="window.doxaMinOpenVerseInBible('${ab.ref.replace(/'/g, "\\'")}')" class="text-[11px] font-bold text-cyan-300 hover:text-cyan-200"><i class="fa-solid fa-book-bible mr-1"></i>${ab.ref}</button>` : ""}
              </div>
              <h4 class="text-sm font-extrabold text-white">${ab.titulo}</h4>
              <p class="text-xs text-slate-300 leading-relaxed">${ab.texto}</p>
            </div>
          `).join("")}
        </div>`;
      return;
    }

    if (ministerioSubTab === "devocionais") {
      body.innerHTML = `
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          ${DEVOCIONAIS_EQUIPE.map(d => `
            <div class="bg-slate-900 border border-emerald-500/25 rounded-2xl p-4 space-y-2.5 shadow">
              <div class="flex items-center justify-between gap-2">
                <span class="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300">⏱ ${d.tempo} • Ensaio</span>
                <button type="button" onclick="window.doxaMinOpenVerseInBible('${d.ref.replace(/'/g, "\\'")}')" class="text-[11px] font-bold text-cyan-300 hover:text-cyan-200"><i class="fa-solid fa-book-bible mr-1"></i>${d.ref}</button>
              </div>
              <h4 class="text-sm font-extrabold text-white">${d.titulo}</h4>
              <p class="text-xs text-slate-300 leading-relaxed">${d.reflexao}</p>
              <div class="bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-xs text-amber-200 italic">🙏 ${d.oracao}</div>
            </div>
          `).join("")}
        </div>`;
      return;
    }

    // Guia da Equipe (Campo Harmônico Interativo + Sinais de Palco + Glossário)
    const chords = getHarmonicFieldChords(selectedHarmonicRoot, selectedHarmonicMode);
    const prog1 = chords.length >= 6 ? `${chords[0].chord} → ${chords[4].chord} → ${chords[5].chord} → ${chords[3].chord}` : "";
    const prog2 = chords.length >= 6 ? `${chords[3].chord} → ${chords[0].chord} → ${chords[4].chord} → ${chords[5].chord}` : "";

    body.innerHTML = `
      <div class="bg-slate-900 border border-amber-500/35 rounded-2xl p-4 space-y-3 shadow">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h4 class="text-sm font-extrabold text-amber-300"><i class="fa-solid fa-music mr-1.5"></i>Campo Harmônico Interativo (${selectedHarmonicRoot} ${selectedHarmonicMode === "MENOR" ? "Menor" : "Maior"})</h4>
          <div class="flex items-center gap-1.5">
            <button type="button" onclick="window.doxaMinSelectHarmonic(null,'MAIOR')" class="px-2.5 py-1 rounded-lg text-xs font-black ${selectedHarmonicMode === "MAIOR" ? "bg-amber-500 text-black" : "bg-slate-800 text-slate-300"}">Maior</button>
            <button type="button" onclick="window.doxaMinSelectHarmonic(null,'MENOR')" class="px-2.5 py-1 rounded-lg text-xs font-black ${selectedHarmonicMode === "MENOR" ? "bg-amber-500 text-black" : "bg-slate-800 text-slate-300"}">Menor</button>
          </div>
        </div>
        <div class="flex flex-wrap gap-1.5">
          ${CHROMATIC_SHARP.map(n => `
            <button type="button" onclick="window.doxaMinSelectHarmonic('${n}',null)" class="w-9 h-9 rounded-xl text-xs font-black ${selectedHarmonicRoot === n ? "bg-amber-500 text-black shadow" : "bg-slate-950 border border-slate-800 text-slate-200 hover:border-amber-500/40"}">${n}</button>
          `).join("")}
        </div>
        <div class="grid grid-cols-7 gap-1.5 text-center">
          ${chords.map(c => `
            <div class="bg-slate-950 border border-slate-800 rounded-xl p-2">
              <div class="text-[10px] font-bold text-slate-400">${c.roman}</div>
              <div class="text-sm font-black text-amber-300 mt-0.5">${c.chord}</div>
            </div>
          `).join("")}
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          <div class="bg-slate-950 border border-slate-800 rounded-xl p-2.5"><span class="text-slate-400">Progressão I–V–vi–IV:</span> <strong class="text-white font-mono">${prog1}</strong></div>
          <div class="bg-slate-950 border border-slate-800 rounded-xl p-2.5"><span class="text-slate-400">Progressão IV–I–V–vi:</span> <strong class="text-white font-mono">${prog2}</strong></div>
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2.5">
          <h4 class="text-sm font-extrabold text-cyan-300"><i class="fa-solid fa-hand mr-1.5"></i>Sinais de Palco da Equipe</h4>
          <div class="space-y-1.5">
            ${SINAIS_PALCO.map(s => `
              <div class="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs">
                <span class="font-bold text-white">${s.sinal}</span>
                <span class="text-slate-300 text-right">${s.significado}</span>
              </div>
            `).join("")}
          </div>
        </div>

        <div class="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2.5">
          <h4 class="text-sm font-extrabold text-emerald-300"><i class="fa-solid fa-book mr-1.5"></i>Linguagem dos Músicos (Glossário)</h4>
          <div class="space-y-1.5">
            ${GLOSSARIO_MUSICOS.map(g => `
              <div class="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs space-y-0.5">
                <div class="font-extrabold text-amber-300">${g.termo}</div>
                <div class="text-slate-300">${g.desc}</div>
              </div>
            `).join("")}
          </div>
        </div>
      </div>`;
  }

  // --------------------------------------------------------------------------
  // REGISTRO DAS 2 NOVAS ABAS NO DOM & MENU LATERAL
  // --------------------------------------------------------------------------
  function ensureMinisterioDomAndNav() {
    const main = document.getElementById("main-scroll-container");
    if (main && !document.getElementById("view-escala")) {
      const secEscala = document.createElement("section");
      secEscala.id = "view-escala";
      secEscala.className = "hidden space-y-4";
      secEscala.innerHTML = `
        <datalist id="escala-members-datalist"></datalist>
        <div class="bg-slate-900 border border-amber-500/35 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-lg">
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-300 text-lg">
              <i class="fa-solid fa-calendar-check"></i>
            </div>
            <div>
              <h2 class="text-base sm:text-lg font-extrabold text-white">Escala Mensal da Equipe</h2>
              <p class="text-xs text-slate-400">Organize músicos, vocais, som e mídia por culto, sincronize na planilha Google e envie no WhatsApp</p>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" onclick="window.doxaEscalaSyncFromSheet(true)" class="px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-amber-300 text-xs font-bold flex items-center gap-1.5">
              <i class="fa-solid fa-arrows-rotate" id="escala-sync-icon"></i><span>Sincronizar</span>
            </button>
            <button type="button" onclick="window.doxaEscalaImportFromRepertorios()" class="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold">
              <i class="fa-solid fa-calendar-plus mr-1"></i>Puxar Datas do Calendário
            </button>
            <button type="button" onclick="window.doxaEscalaSendWhatsApp('')" class="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold">
              <i class="fa-brands fa-whatsapp mr-1"></i>Enviar Mês no WhatsApp
            </button>
          </div>
        </div>

        <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-2">
            <button type="button" onclick="window.doxaEscalaChangeMonth(-1)" class="w-8 h-8 rounded-xl bg-slate-800 text-slate-200 flex items-center justify-center"><i class="fa-solid fa-chevron-left text-xs"></i></button>
            <span id="escala-month-label" class="text-sm font-black text-white capitalize min-w-[140px] text-center"></span>
            <button type="button" onclick="window.doxaEscalaChangeMonth(1)" class="w-8 h-8 rounded-xl bg-slate-800 text-slate-200 flex items-center justify-center"><i class="fa-solid fa-chevron-right text-xs"></i></button>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <input type="text" id="escala-new-data" placeholder="DD/MM/AAAA" class="w-28 px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white" />
            <input type="text" id="escala-new-culto" value="Domingo" placeholder="Culto" class="w-28 px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white" />
            <input type="text" id="escala-new-tema" placeholder="Tema (opcional)" class="w-36 px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white" />
            <button type="button" onclick="window.doxaEscalaAddCulto()" class="px-3 py-1.5 rounded-xl bg-amber-500 text-black text-xs font-black">+ Adicionar Data</button>
          </div>
        </div>

        <div id="escala-cards-list" class="space-y-3"></div>
      `;
      main.appendChild(secEscala);
    }

    if (main && !document.getElementById("view-ministerio")) {
      const secMin = document.createElement("section");
      secMin.id = "view-ministerio";
      secMin.className = "hidden space-y-4";
      secMin.innerHTML = `
        <div class="bg-slate-900 border border-amber-500/35 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-lg">
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-300 text-lg">
              <i class="fa-solid fa-hands-praying"></i>
            </div>
            <div>
              <h2 class="text-base sm:text-lg font-extrabold text-white">Ministração &amp; Guia da Equipe</h2>
              <p class="text-xs text-slate-400">Aberturas de culto prontas, devocionais para o ensaio, campo harmônico e sinais de palco</p>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-1.5">
            <button type="button" id="min-subtab-aberturas" onclick="window.doxaMinSwitchSubTab('aberturas')" class="px-3.5 py-2 rounded-xl bg-amber-500 text-black text-xs font-black">🙏 Aberturas</button>
            <button type="button" id="min-subtab-devocionais" onclick="window.doxaMinSwitchSubTab('devocionais')" class="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 text-xs font-bold">📖 Devocionais</button>
            <button type="button" id="min-subtab-guia" onclick="window.doxaMinSwitchSubTab('guia')" class="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 text-xs font-bold">🎸 Guia &amp; Campo Harmônico</button>
          </div>
        </div>
        <div id="ministerio-body" class="space-y-4"></div>
      `;
      main.appendChild(secMin);
    }

    const drawerList = document.querySelector("#side-drawer .space-y-1\\.5");
    const drawerDivider = drawerList ? drawerList.querySelector(".pt-2.border-t") : null;
    if (drawerList && !document.getElementById("drawer-tab-escala")) {
      const bEsc = document.createElement("button");
      bEsc.id = "drawer-tab-escala";
      bEsc.type = "button";
      bEsc.onclick = () => { if (typeof closeSideDrawer === "function") closeSideDrawer(); switchTab("escala"); };
      bEsc.className = "w-full px-3.5 py-2.5 rounded-xl text-left text-sm font-semibold flex items-center justify-between text-slate-300 hover:bg-slate-800";
      bEsc.innerHTML = `<span class="flex items-center gap-3"><i class="fa-solid fa-calendar-check w-5 text-center text-emerald-400"></i><span>Escala Mensal</span></span><span class="text-[10px] px-2 py-0.5 rounded-full bg-emerald-900/60 text-emerald-200 font-bold">Equipe</span>`;
      if (drawerDivider) drawerList.insertBefore(bEsc, drawerDivider);
      else drawerList.appendChild(bEsc);
    }

    if (drawerList && !document.getElementById("drawer-tab-ministerio")) {
      const bMin = document.createElement("button");
      bMin.id = "drawer-tab-ministerio";
      bMin.type = "button";
      bMin.onclick = () => { if (typeof closeSideDrawer === "function") closeSideDrawer(); switchTab("ministerio"); };
      bMin.className = "w-full px-3.5 py-2.5 rounded-xl text-left text-sm font-semibold flex items-center justify-between text-slate-300 hover:bg-slate-800";
      bMin.innerHTML = `<span class="flex items-center gap-3"><i class="fa-solid fa-hands-praying w-5 text-center text-amber-400"></i><span>Ministração &amp; Guia</span></span>`;
      if (drawerDivider) drawerList.insertBefore(bMin, drawerDivider);
      else drawerList.appendChild(bMin);
    }
  }

  const _origSwitchTabMin = window.switchTab;
  window.switchTab = function (tab) {
    ensureMinisterioDomAndNav();
    if (_origSwitchTabMin) _origSwitchTabMin(tab);

    const vEsc = document.getElementById("view-escala");
    const vMin = document.getElementById("view-ministerio");
    if (vEsc) vEsc.classList.toggle("hidden", tab !== "escala");
    if (vMin) vMin.classList.toggle("hidden", tab !== "ministerio");

    if (tab === "escala" || tab === "ministerio") {
      // Garante que as demais views fiquem ocultas
      document.querySelectorAll("#main-scroll-container > section").forEach(sec => {
        if (sec.id !== "view-" + tab) sec.classList.add("hidden");
      });
      const pill = document.getElementById("active-tab-pill");
      if (pill) pill.textContent = tab === "escala" ? "Escala" : "Ministração";
    }

    if (tab === "escala") {
      loadLocalEscala();
      renderEscalaView();
      window.doxaEscalaSyncFromSheet(false);
    } else if (tab === "ministerio") {
      renderMinisterioContent();
    }
  };

  loadLocalEscala();
  ensureMinisterioDomAndNav();
  console.log("[DOXA] Módulo Ministério (Escala Mensal + Ministração & Guia) v7.0.8 carregado.");
})();
