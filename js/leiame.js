// ============================================================================
// DOXA v6.5.0 — ABA "GUIA / LEIA-ME" COMPLETO + ORGANIZAÇÃO ALFABÉTICA DO MENU
// ============================================================================
const DOXA_LEIAME_SECTIONS = [
  {
    id: "banco",
    icon: "fa-music",
    title: "1. Banco de Músicas, Caderno de Ensaio & Cifras .TXT",
    tags: "musicas catalogo filtros bpm vezes caderno ensaio cifra txt salvar editar drive pdf",
    html: `
      <p>Centraliza todo o catálogo de louvores sincronizado com a Planilha Google (Tom, BPM, Categorias, Dificuldade, Referência Bíblica, Vezes Cantadas, YouTube, Cifra Club e Letra).</p>
      <ul class="list-disc list-inside space-y-1 text-slate-200">
        <li><strong>Filtros Inteligentes:</strong> filtre por Categoria, Tom, Dificuldade, BPM (Lentas/Médias/Rápidas) ou Vezes Cantadas (Mais/Menos cantadas, Nunca cantadas).</li>
        <li><strong>Palco Avulso & PDF Oficial:</strong> abra qualquer música em tela cheia com transposição de tom (<code>- / +</code>) ou gere o PDF Preto & Dourado com 1 clique.</li>
        <li><strong>Caderno de Ensaio Rápido:</strong> marque as caixinhas ao lado das músicas desejadas e clique em <strong>Gerar PDF Mesclado</strong> na barra inferior para criar um caderno único.</li>
        <li><strong>Banco Offline Total:</strong> clique em <strong>Baixar Banco p/ Palco Offline</strong> para salvar todas as cifras na memória do aparelho.</li>
      </ul>
      <div class="bg-black border border-amber-500/40 rounded-xl p-3 space-y-1.5 mt-2">
        <strong class="text-amber-300 block">📄 Como salvar ou editar uma Cifra .TXT:</strong>
        <ol class="list-decimal list-inside space-y-1 text-slate-200">
          <li>Ative o cadeado <strong>Admin</strong> no topo (senha <code>doxa</code>).</li>
          <li>Clique no ícone de <strong>Lápis (Editar)</strong> na música — ou em <strong>+ Nova Música</strong>.</li>
          <li>Role até o bloco <strong>Cifra em Texto (.TXT)</strong>, cole a cifra (com <code>[Intro]</code>, <code>[Verso]</code>, <code>[Pré-Refrão]</code>, <code>[Refrão]</code>) ou use <strong>📂 Importar .TXT</strong>.</li>
          <li>Clique em <strong>✨ Limpar & Padronizar</strong> e depois em <strong>Salvar</strong>. A edição atualiza a linha original sem duplicar na planilha.</li>
        </ol>
      </div>`
  },
  {
    id: "repertorios",
    icon: "fa-calendar-days",
    title: "2. Repertórios / Cultos, Escala, Baú DOXA & Modo Palco",
    tags: "repertorios culto calendario escala ministro bau repeticao palco transpor pdf whatsapp",
    html: `
      <ul class="list-disc list-inside space-y-1 text-slate-200">
        <li><strong>Calendário de Cultos:</strong> dias com culto ficam marcados em dourado. Clique em qualquer data ou em <strong>Próximo Culto</strong>.</li>
        <li><strong>Escala & Alerta de Repetição:</strong> ao criar/editar um culto, defina Vocais, Banda e Ministro por música. A busca avisa automaticamente se a música foi tocada recentemente (últimos 21 dias).</li>
        <li><strong>Baú do DOXA:</strong> clique em <strong>💎 Sugerir do Baú</strong> no modal de repertório para resgatar músicas que estão há mais de 75–90 dias sem tocar.</li>
        <li><strong>Modo Palco Integrado:</strong> abre todas as cifras do culto com transposição real (<code>- / +</code>), acordes vermelhos, Auto-Scroll, Metrônomo, Tela Cheia e suporte a pedal Bluetooth (<code>←</code> / <code>→</code>).</li>
        <li><strong>PDF Mesclado Oficial:</strong> gera Capa de Ministração (com versículos propostos sem corte + anotações do ensaio) e todas as cifras alinhadas.</li>
        <li><strong>WhatsApp Pronto:</strong> gera lista formatada para a <strong>Equipe</strong> (com Escala + Cifras) ou para a <strong>Igreja</strong> (YouTube + Letras encurtados).</li>
      </ul>`
  },
  {
    id: "paineis",
    icon: "fa-table-cells-large",
    title: "3. Painéis Externos (REAPER Remote, Projeção, Telão, Retorno & OBS)",
    tags: "paineis reaper remote projecao telao obs retorno roteador ip html lua",
    html: `
      <p>Unifica todos os painéis locais em uma única central sem bloqueio de HTTPS:</p>
      <ul class="list-disc list-inside space-y-1 text-slate-200">
        <li><strong>Perfis de Roteador / IP:</strong> salve os IPs da Igreja, Casa ou Localhost (<code>127.0.0.1:8080</code>) e alterne entre eles com 1 clique quando trocar de roteador.</li>
        <li><strong>DOXA Projeção Local:</strong> painel completo para o notebook do Telão com Roteiro do culto, Capa (Nome+Autor), 14 Temas (incluindo Natal e Ano Novo), Fundos do Drive, Cronômetro (Timer), Bíblia NBV, Pix/Avisos, Bateria REAPER e Letra REAPER.</li>
        <li><strong>REAPER Remote:</strong> controle pelo tablet/celular com Play, Pause, Stop, Fade Out 5s, Loop na Região, Só Voz, Mixer L/C/R, Pads e Teleprompter de Letras + Cifra .TXT acompanhando as Regiões (incluindo <code>Pré-Refrão</code>).</li>
        <li><strong>Downloads Prontos:</strong> baixe os HTMLs (<code>reaper_www_root</code>), o script <code>DOXA_Playlist_Sync.lua</code> e a Bíblia <code>pt_nbv.json</code> direto pela aba.</li>
      </ul>`
  },
  {
    id: "biblia_fundos",
    icon: "fa-book-bible",
    title: "4. Bíblia Sagrada (NBV Offline) & Fundos de Projeção (Drive)",
    tags: "biblia nbv versiculo buscar projetar telao fundos drive imagem video",
    html: `
      <ul class="list-disc list-inside space-y-1 text-slate-200">
        <li><strong>Bíblia Completa (NBV):</strong> todos os 66 livros salvos offline no aparelho. Navegue por Livro/Capítulo, busque por referência rápida (ex: <code>jo 3 16</code>, <code>sl 23 1-3</code>) ou por palavra-chave, copie o texto ou clique em <strong>📺 Projetar</strong>.</li>
        <li><strong>Fundos (Google Drive):</strong> conecta automaticamente à pasta <code>Fundos</code> do seu Drive. Suba imagens e vídeos pelo app, visualize a galeria e envie para o Telão (também acessível dentro do <code>doxa_projecao_local.html</code> pelo botão <strong>☁️ Fundos Drive</strong>).</li>
      </ul>`
  },
  {
    id: "vs_reaper",
    icon: "fa-sliders",
    title: "5. VS / Mixer L-R & Exportador de Projetos REAPER (.RPP)",
    tags: "vs mixer multitrack iphone turbo rpp reaper exportar other others mute pad",
    html: `
      <ul class="list-disc list-inside space-y-1 text-slate-200">
        <li><strong>Filtro do Culto:</strong> ative <strong>📌 Só Culto Atual</strong> para listar apenas as pastas de VS das músicas escaladas no culto.</li>
        <li><strong>Mixer Turbo (PC/Android) & Modo iPhone:</strong> toque faixas em paralelo com Mute, Solo, Volume e Pan <code>L / C / R</code> (Click/Guia = L | Banda = R), ou gere 1 mix WAV sem engasgos no iPhone.</li>
        <li><strong>Exportação .RPP:</strong> baixa os VS/MIDI offline para o notebook e monta o projeto organizado em pastas (Bateria, Trastes, Teclados), Continuous Pad no tom, Guia e MIDI. Tracks com <code>Other</code> / <code>Others</code> já saem mutadas automaticamente.</li>
      </ul>`
  },
  {
    id: "midi_guia",
    icon: "fa-wand-magic-sparkles",
    title: "6. Estúdio MIDI & Holyrics + Gerador de Guia Falada (.WAV)",
    tags: "midi holyrics guia falada wav slides c2 d2 txt youtube moises",
    html: `
      <ul class="list-disc list-inside space-y-1 text-slate-200">
        <li><strong>Sincronização ao Vivo:</strong> carregue o YouTube ou puxe o <code>Vocals</code>/<code>Click</code> direto do VS, aperte <code>Espaço</code> em cada slide e baixe o <code>.MID</code> (padrão <code>C2</code> = avançar / <code>D2</code> = tela preta no Instrumental) + o <code>.TXT</code> formatado para o Holyrics.</li>
        <li><strong>Guia Falada (.WAV):</strong> gera uma faixa de áudio em português anunciando <em>Intro, Verso, Pré-Refrão, Refrão, Ponte, Final</em> com contagem 1 compasso antes — ou grave sua própria voz.</li>
      </ul>`
  },
  {
    id: "gdrum_pads",
    icon: "fa-drum",
    title: "7. Bateria Ao Vivo (gDrum) & Continuous Pads (12 Tons)",
    tags: "gdrum bateria ritmos viradas pads ambiencia crossfade filtro drive",
    html: `
      <ul class="list-disc list-inside space-y-1 text-slate-200">
        <li><strong>Bateria Ao Vivo (gDrum):</strong> ritmos 4/4, 6/8, Pop Rock, Forró, Country e Balada (ou loops da pasta <code>gDrum</code> do Drive) com 3 variações, 3 viradas, Acabamento, Final, Parada, Tap Tempo e BPM automático do repertório.</li>
        <li><strong>Continuous Pads:</strong> ambiência nos 12 tons (nativos, pasta <code>Pads</code> do Drive ou pasta local do PC) com crossfade suave, filtro Low-Pass e acompanhamento automático da transposição no Modo Palco.</li>
      </ul>`
  },
  {
    id: "extras",
    icon: "fa-layer-group",
    title: "8. Central de Ensaio, Célula, Partituras, Medleys, Pedidos, Relatórios & Admin",
    tags: "ensaio celula partituras medleys pedidos relatorios offline admin migracao",
    html: `
      <ul class="list-disc list-inside space-y-1 text-slate-200">
        <li><strong>Central de Ensaio:</strong> anotações gerais e por música para o ensaio da equipe (salvas na nuvem e incluídas no PDF do repertório).</li>
        <li><strong>Célula:</strong> sorteia automaticamente 5 louvores equilibrados (animação + adoração) para células e pequenos grupos.</li>
        <li><strong>Partituras & Medleys:</strong> acesso à pasta <code>Partituras</code> do Drive e construtor de Medleys com salvamento em <code>VS/_Medleys</code>.</li>
        <li><strong>Pedidos & Relatórios:</strong> acompanhamento das sugestões enviadas pela igreja no Google Forms e estatísticas completas do banco de músicas.</li>
        <li><strong>Memória Offline & Admin:</strong> gerencie cifras/VS salvos no dispositivo, sincronize a planilha ou migre arquivos antigos DOCX → TXT pelo menu lateral (<code>☰</code>).</li>
      </ul>`
  }
];

function filterLeiameCards(q) {
  const query = String(q || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  DOXA_LEIAME_SECTIONS.forEach(sec => {
    const el = document.getElementById(`leiame-card-${sec.id}`);
    if (!el) return;
    if (!query) { el.classList.remove("hidden"); return; }
    const hay = `${sec.title} ${sec.tags} ${el.textContent}`.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    el.classList.toggle("hidden", !hay.includes(query));
  });
}

function ensureLeiameDomAndNav() {
  const mainEl = document.querySelector("main");
  if (mainEl && !document.getElementById("view-leiame")) {
    const sec = document.createElement("section");
    sec.id = "view-leiame";
    sec.className = "hidden space-y-4 pb-20";
    sec.innerHTML = `
      <div class="bg-slate-900 border border-amber-500/40 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-xl">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-300 text-lg shrink-0">
            <i class="fa-solid fa-book-open"></i>
          </div>
          <div>
            <h2 class="text-base sm:text-lg font-black text-white leading-tight">Guia / Leia-me — Manual Completo do Aplicativo DOXA</h2>
            <p class="text-xs text-slate-400">Todas as abas, fluxos de culto, atalhos de palco e recursos disponíveis no DOXA v6.5.0</p>
          </div>
        </div>
        <input type="text" oninput="filterLeiameCards(this.value)" placeholder="Buscar no manual (ex: cifra txt, reaper, biblia, fundos)..." class="w-full sm:w-72 px-3 py-2 bg-black border border-slate-700 rounded-xl text-xs text-white" />
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        ${DOXA_LEIAME_SECTIONS.map(s => `
          <article id="leiame-card-${s.id}" class="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2.5 shadow-lg">
            <h3 class="text-sm font-black text-amber-300 flex items-center gap-2 border-b border-slate-800 pb-2">
              <i class="fa-solid ${s.icon} w-5 text-center"></i><span>${s.title}</span>
            </h3>
            <div class="text-xs text-slate-300 leading-relaxed space-y-2">${s.html}</div>
          </article>
        `).join("")}
      </div>
    `;
    mainEl.appendChild(sec);
  }

  const topNav = document.querySelector("header nav");
  if (topNav && !document.getElementById("tab-leiame")) {
    const b = document.createElement("button");
    b.id = "tab-leiame";
    b.type = "button";
    b.onclick = () => switchTab("leiame");
    b.className = "px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 text-slate-300 hover:text-white";
    b.innerHTML = `<i class="fa-solid fa-book-open text-amber-400"></i><span>Leia-me</span>`;
    topNav.appendChild(b);
  }

  const drawerList = document.querySelector("#side-drawer .space-y-1\\.5");
  const drawerDivider = drawerList ? drawerList.querySelector(".pt-2.border-t") : null;
  if (drawerList && !document.getElementById("drawer-tab-leiame")) {
    const db = document.createElement("button");
    db.id = "drawer-tab-leiame";
    db.type = "button";
    db.onclick = () => { if (typeof closeSideDrawer === "function") closeSideDrawer(); switchTab("leiame"); };
    db.className = "w-full px-3.5 py-2.5 rounded-xl text-left text-sm font-semibold flex items-center justify-between text-slate-300 hover:bg-slate-800";
    db.innerHTML = `<span class="flex items-center gap-3"><i class="fa-solid fa-book-open w-5 text-center text-amber-400"></i><span>Guia / Leia-me</span></span>`;
    if (drawerDivider) drawerList.insertBefore(db, drawerDivider);
    else drawerList.appendChild(db);
  }
}

function doxaNormalizeMenusAndLayout() {
  ensureLeiameDomAndNav();

  const menuVer = document.querySelector("#side-drawer span.text-\\[10px\\]");
  if (menuVer && (menuVer.textContent.includes("Menu") || menuVer.textContent.includes("DOXA"))) {
    menuVer.textContent = "DOXA v6.5.0";
  }

  const drawerList = document.querySelector("#side-drawer .space-y-1\\.5");
  if (drawerList) {
    const divider = drawerList.querySelector(".pt-2.border-t");
    const navButtons = Array.from(drawerList.children).filter(el => el.tagName === "BUTTON" && el.id && el.id.startsWith("drawer-tab-"));

    navButtons.forEach(btn => {
      const keepBadge = (btn.id === "drawer-tab-musicas" || btn.id === "drawer-tab-repertorios");
      if (!keepBadge) {
        const directSpans = Array.from(btn.children).filter(c => c.tagName === "SPAN");
        if (directSpans.length > 1) {
          for (let i = 1; i < directSpans.length; i++) directSpans[i].remove();
        }
      }
    });

    navButtons.sort((a, b) => {
      const tA = (a.querySelector("span span")?.textContent || a.textContent || "").trim();
      const tB = (b.querySelector("span span")?.textContent || b.textContent || "").trim();
      return tA.localeCompare(tB, "pt-BR", { sensitivity: "base" });
    });

    navButtons.forEach(btn => {
      if (divider) drawerList.insertBefore(btn, divider);
      else drawerList.appendChild(btn);
    });
  }

  const vsBadgeTop = document.getElementById("badge-total-vs");
  if (vsBadgeTop) vsBadgeTop.remove();

  const topNav = document.querySelector("header nav");
  if (topNav) {
    const topBtns = Array.from(topNav.children).filter(el => el.tagName === "BUTTON");
    topBtns.forEach(btn => btn.classList.add("whitespace-nowrap", "shrink-0"));
  }
}

const _prevSwitchTabBeforeLeiame = switchTab;
switchTab = function(tab) {
  ensureLeiameDomAndNav();
  if (tab === "leiame") {
    ["musicas", "repertorios", "midi", "vs", "pedidos", "relatorios", "gdrum", "pads", "partituras", "medleys", "celula", "ensaio", "remote", "projecao", "paineis", "biblia", "fundos", "leiame"].forEach(t => {
      document.getElementById(`view-${t}`)?.classList.toggle("hidden", t !== "leiame");
    });
    const pill = document.getElementById("active-tab-pill");
    if (pill) pill.textContent = "Guia / Leia-me";
    document.getElementById("stage-pro-toolbar")?.classList.add("hidden");
    window.scrollTo({ top: 0 });
    return;
  }
  document.getElementById("view-leiame")?.classList.add("hidden");
  _prevSwitchTabBeforeLeiame(tab);
};

doxaNormalizeMenusAndLayout();
setTimeout(doxaNormalizeMenusAndLayout, 150);
