// ============================================================================
// DOXA v6.4.0 — ABA "GUIA / LEIA-ME" + ORGANIZAÇÃO ALFABÉTICA DO MENU & HEADER
// ============================================================================
const DOXA_LEIAME_SECTIONS = [
  {
    id: "banco",
    icon: "fa-music",
    title: "Banco de Músicas & Como Salvar Cifra .TXT",
    tags: "musicas cifra txt salvar editar drive palco pdf",
    html: `
      <p>Gerencia todo o catálogo de louvores sincronizado com a Planilha Google (Tom, BPM, Categorias, Dificuldade, Referência Bíblica, YouTube, Cifra Club e Letra).</p>
      <div class="bg-black border border-amber-500/40 rounded-xl p-3 space-y-1.5">
        <strong class="text-amber-300 block">📄 Como salvar uma Cifra .TXT quando a música ainda não tem:</strong>
        <ol class="list-decimal list-inside space-y-1 text-slate-200">
          <li>Ative o cadeado <strong>Admin</strong> no topo (senha <code>doxa</code>).</li>
          <li>Na linha da música, clique no ícone de <strong>Lápis (Editar)</strong> — ou em <strong>+ Nova Música</strong>.</li>
          <li>Role até o bloco <strong>Cifra em Texto (.TXT)</strong> no final do modal.</li>
          <li>Cole a cifra (com <code>[Intro]</code>, <code>[Verso]</code>, <code>[Refrão]</code>, acordes e letra) ou clique em <strong>📂 Importar .TXT</strong>.</li>
          <li>Clique em <strong>✨ Limpar & Padronizar</strong> para remover sujeiras e depois em <strong>Salvar</strong>.</li>
        </ol>
        <p class="text-[11px] text-slate-400 pt-1">O DOXA grava automaticamente <code>Nome da Música.txt</code> na pasta <code>Cifras</code> do Google Drive, salva offline no aparelho e já libera o <strong>Modo Palco</strong>, a <strong>Transposição de Tom</strong>, o <strong>PDF Oficial Preto & Dourado</strong> e as letras do <strong>DOXA Projeção</strong>.</p>
      </div>`
  },
  {
    id: "repertorios",
    icon: "fa-calendar-days",
    title: "Repertórios / Cultos & Modo Palco",
    tags: "repertorios culto calendario palco transpor pdf whatsapp escala",
    html: `
      <ul class="list-disc list-inside space-y-1 text-slate-200">
        <li><strong>Calendário de Cultos:</strong> clique em qualquer dia marcado em dourado ou em <strong>Próximo Culto</strong>.</li>
        <li><strong>Modo Palco Integrado:</strong> abre todas as cifras do culto com transposição em tempo real (<code>- / +</code>), acordes em vermelho, Auto-Scroll, Metrônomo e Tela Cheia.</li>
        <li><strong>PDF Mesclado Oficial:</strong> gera a Capa de Ministração (com versículos propostos) + todas as cifras padronizadas.</li>
        <li><strong>WhatsApp:</strong> gera mensagem pronta para a <strong>Equipe</strong> (com Escala + Cifras) ou para a <strong>Igreja</strong> (YouTube + Letras com links encurtados).</li>
      </ul>`
  },
  {
    id: "projecao",
    icon: "fa-tv",
    title: "DOXA Projeção (Telão, Natal/Ano Novo, OBS & Bateria REAPER)",
    tags: "projecao telao obs retorno biblia pix timer natal ano novo audio reativo reaper",
    html: `
      <ul class="list-disc list-inside space-y-1 text-slate-200">
        <li><strong>2ª Tela / Telão:</strong> clique em <strong>Abrir Telão (2ª Tela)</strong>, arraste para o projetor/LED e dê duplo clique (ou tecla <code>F</code>) para Tela Cheia.</li>
        <li><strong>14 Temas Animados 60fps:</strong> inclui temas Preto & Dourado, Adoração, Conferência, <strong>Natal (Belém e Noite de Paz)</strong> e <strong>Ano Novo (Fogos Dourados e Novo Tempo)</strong>, além de vídeo/imagem local.</li>
        <li><strong>Áudio Reativo sem Conflito:</strong> lê os picos reais de <strong>Kick</strong>, <strong>Snare</strong> e <strong>Bateria</strong> direto do REAPER (via <code>DOXA_Playlist_Sync.lua v3.4</code>), sem abrir microfone nem travar o ASIO/WASAPI.</li>
        <li><strong>Conexão Local sem Bloqueio (REAPER):</strong> copie os arquivos da pasta <code>Para_REAPER_www_root</code> para a pasta <code>reaper_www_root</code> do REAPER e abra <code>http://127.0.0.1:8080/doxa_projecao_local.html</code>.</li>
        <li><strong>Atalhos de Palco:</strong> <code>Espaço</code>/<code>→</code> (Próxima frase) • <code>←</code> (Anterior) • <code>S</code> (Logo/Descanso) • <code>B</code> (Tela Preta) • <code>E</code> (Corrigir frase).</li>
        <li><strong>Extras de Culto:</strong> Bíblia rápida (<code>jo 3 16</code> + importação de Bíblia <code>.JSON</code> offline), Cronômetro, Pix com QR Code automático, Retorno de Palco e Faixa transparente para OBS.</li>
      </ul>`
  },
  {
    id: "remote",
    icon: "fa-tablet-screen-button",
    title: "REAPER Remote & Script DOXA_Playlist_Sync.lua",
    tags: "reaper remote controle tablet celular fade loop playlist teleprompter",
    html: `
      <ul class="list-disc list-inside space-y-1 text-slate-200">
        <li><strong>Controle pelo Tablet/Celular:</strong> coloque <code>doxa_reaper_remote.html</code> na pasta <code>reaper_www_root</code> do REAPER e acesse pelo IP da rede Wi-Fi (ex: <code>http://192.168.15.97:8080/doxa_reaper_remote.html</code>).</li>
        <li><strong>Transporte & Palco:</strong> Play, Pause, Stop, <strong>Fade Out 5s</strong>, <strong>Loop na Região Atual</strong> (sem voltar o cursor), <strong>Só Voz</strong> (muta a banda mantendo Click/Guia) e Mixer completo.</li>
        <li><strong>Teleprompter Integrado:</strong> acompanha a track <code>Lyrics</code> ao vivo ou exibe a <strong>Cifra .TXT</strong> rolando automaticamente conforme as Regiões do REAPER.</li>
        <li><strong>Integração com Telão:</strong> o card <strong>Projeção / Telão (DOXA)</strong> dentro do Remote permite passar frases, trocar temas, ativar Explosão e colocar Logo/Preto direto do tablet.</li>
      </ul>`
  },
  {
    id: "vs",
    icon: "fa-sliders",
    title: "VS / Mixer L-R & Gerador de Projetos REAPER (.RPP)",
    tags: "vs mixer multitrack iphone turbo rpp reaper exportar",
    html: `
      <ul class="list-disc list-inside space-y-1 text-slate-200">
        <li><strong>Mixer Turbo (PC/Android):</strong> toca todas as faixas da pasta VS do Google Drive em paralelo com Mute, Solo, Volume e Pan <code>L / C / R</code>.</li>
        <li><strong>Modo iPhone:</strong> escuta isolada por faixa ou gera um único mix estéreo WAV sem engasgos.</li>
        <li><strong>Exportar .RPP:</strong> baixa as pistas da nuvem para o notebook e monta o projeto do REAPER com pastas (Bateria, Trastes, Teclados), Continuous Pad no tom, Guia e MIDI.</li>
      </ul>`
  },
  {
    id: "midi",
    icon: "fa-wand-magic-sparkles",
    title: "MIDI & Holyrics + Gerador de Guia Falada (.WAV)",
    tags: "midi holyrics guia falada wav slides c2 d2",
    html: `
      <ul class="list-disc list-inside space-y-1 text-slate-200">
        <li><strong>Sincronização ao Vivo:</strong> aperte <code>Espaço</code> ouvindo o YouTube ou o Vocal do VS para marcar o tempo exato de cada slide e baixar o <code>.MID</code> (padrão <code>C2</code> = avançar / <code>D2</code> = tela preta).</li>
        <li><strong>Guia Falada (.WAV):</strong> gera automaticamente uma faixa de áudio em português anunciando <em>Intro, Verso, Refrão, Ponte, Final</em> 1 compasso antes de cada entrada.</li>
      </ul>`
  },
  {
    id: "ferramentas",
    icon: "fa-layer-group",
    title: "Bateria (gDrum), Continuous Pads, Partituras, Medleys, Ensaio & Célula",
    tags: "gdrum bateria pads partituras medleys ensaio celula pedidos relatorios",
    html: `
      <ul class="list-disc list-inside space-y-1 text-slate-200">
        <li><strong>Bateria Ao Vivo (gDrum):</strong> ritmos 4/4, 6/8, Pop Rock, Forró e Balada com 3 variações, 3 viradas, Acabamento, Final e Tap Tempo.</li>
        <li><strong>Continuous Pads:</strong> ambiência contínua nos 12 tons com crossfade suave, filtro Low-Pass e acompanhamento automático da transposição no Palco.</li>
        <li><strong>Central de Ensaio & Célula:</strong> organização de ensaios da equipe e gerador aleatório de 5 louvores para células.</li>
        <li><strong>Partituras, Medleys, Pedidos & Relatórios:</strong> biblioteca de partituras do Drive, medleys prontos, acompanhamento do formulário da igreja e estatísticas do repertório.</li>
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
            <h2 class="text-base sm:text-lg font-black text-white leading-tight">Guia / Leia-me — Manual Completo do DOXA v6.4.0</h2>
            <p class="text-xs text-slate-400">Tudo o que o aplicativo oferece, atalhos de palco e passo a passo de uso</p>
          </div>
        </div>
        <input type="text" oninput="filterLeiameCards(this.value)" placeholder="Buscar no guia (ex: cifra txt, reaper, telão)..." class="w-full sm:w-72 px-3 py-2 bg-black border border-slate-700 rounded-xl text-xs text-white" />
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

  // Botão no topo (desktop)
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

  // Botão no Menu Lateral (Drawer)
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

// ============================================================================
// ORGANIZA MENU LATERAL (ORDEM ALFABÉTICA + SÓ BADGES DE MÚSICAS E REPERTÓRIOS)
// E NORMALIZA O HEADER SUPERIOR PARA NÃO ESTOURAR / CORTAR NAS BORDAS
// ============================================================================
function doxaNormalizeMenusAndLayout() {
  ensureLeiameDomAndNav();

  // 1. Atualiza versão no cabeçalho do menu lateral
  const menuVer = document.querySelector("#side-drawer span.text-\\[10px\\]");
  if (menuVer && menuVer.textContent.includes("Menu")) {
    menuVer.textContent = "DOXA v6.4.0";
  }

  // 2. Menu Lateral: remove todos os badges exceto Banco de Músicas e Repertórios, e ordena A-Z!
  const drawerList = document.querySelector("#side-drawer .space-y-1\\.5");
  if (drawerList) {
    const divider = drawerList.querySelector(".pt-2.border-t");
    const navButtons = Array.from(drawerList.children).filter(el => el.tagName === "BUTTON" && el.id && el.id.startsWith("drawer-tab-"));

    navButtons.forEach(btn => {
      const keepBadge = (btn.id === "drawer-tab-musicas" || btn.id === "drawer-tab-repertorios");
      if (!keepBadge) {
        // Remove qualquer 2º filho (badge à direita: Novo, 5 Músicas, Palco, 12 Tons, 3.2, Ao Vivo, v1.1, Form...)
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

  // 3. Header Superior (Desktop): remove badge "3.2" de VS/Mixer, força linha única e ordena limpo
  const vsBadgeTop = document.getElementById("badge-total-vs");
  if (vsBadgeTop) vsBadgeTop.remove();

  const topNav = document.querySelector("header nav");
  if (topNav) {
    const topBtns = Array.from(topNav.children).filter(el => el.tagName === "BUTTON");
    topBtns.forEach(btn => {
      btn.classList.add("whitespace-nowrap", "shrink-0");
    });
  }
}

const _prevSwitchTabBeforeLeiame = switchTab;
switchTab = function(tab) {
  ensureLeiameDomAndNav();
  if (tab === "leiame") {
    ["musicas", "repertorios", "midi", "vs", "pedidos", "relatorios", "gdrum", "pads", "partituras", "medleys", "celula", "ensaio", "remote", "projecao", "leiame"].forEach(t => {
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

// Executa imediatamente e também após o DOM estabilizar (para pegar todos os módulos)
doxaNormalizeMenusAndLayout();
setTimeout(doxaNormalizeMenusAndLayout, 150);
