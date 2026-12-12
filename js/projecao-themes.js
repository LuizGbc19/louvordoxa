// ============================================================================
// DOXA PROJEÇÃO v1.0 — MOTOR DE TEMAS ANIMADOS 60FPS + ÁUDIO REATIVO (CANVAS)
// Compartilhado entre telao.html e a prévia ao vivo no painel do operador.
// ============================================================================
(function(global) {
  const DOXA_PROJ_THEMES = [
    { id: "ouro_liquido",    nome: "Ouro Líquido",     cat: "DOXA",       preview: "linear-gradient(135deg,#090704,#3d2b07,#c9a449)" },
    { id: "orbita",          nome: "Órbita",           cat: "Espaço",     preview: "linear-gradient(135deg,#05050a,#1b1408,#e8c872)" },
    { id: "eclipse",         nome: "Eclipse",          cat: "Adoração",   preview: "radial-gradient(circle,#e8c872 0%,#261804 42%,#000 75%)" },
    { id: "luzes_palco",     nome: "Luzes de Palco",   cat: "Conferência",preview: "linear-gradient(135deg,#041016,#0d3b46,#2dd4bf)" },
    { id: "aurora_teal",     nome: "Aurora Worship",   cat: "Adoração",   preview: "linear-gradient(135deg,#020b12,#0c3547,#34d399)" },
    { id: "neon_festa",      nome: "Festa / Celebração",cat:"Celebração", preview: "linear-gradient(135deg,#190524,#6d28d9,#f59e0b)" },
    { id: "fogo_avivamento", nome: "Fogo & Glória",    cat: "Avivamento", preview: "linear-gradient(135deg,#180502,#7c2d12,#f59e0b)" },
    { id: "ceu_estrelado",   nome: "Noite de Adoração",cat: "Adoração",   preview: "linear-gradient(135deg,#02040d,#0f172a,#38bdf8)" },
    { id: "cromo_minimal",   nome: "Cromo Minimal",    cat: "Minimal",    preview: "linear-gradient(135deg,#09090b,#27272a,#a1a1aa)" },
    { id: "cruz_calvario",   nome: "Calvário",         cat: "Temático",   preview: "linear-gradient(135deg,#080503,#3b2308,#d4af37)" }
  ];

  function createThemeRenderer(canvas) {
    const ctx = canvas.getContext("2d");
    let themeId = "ouro_liquido";
    let animId = null;
    let startMs = performance.now();
    let audio = { kick: 0, snare: 0, energy: 0, explosion: false };
    let smoothKick = 0, smoothSnare = 0, smoothEnergy = 0;

    // Partículas reutilizáveis
    const particles = Array.from({ length: 85 }, () => ({
      x: Math.random(),
      y: Math.random(),
      vx: (Math.random() - 0.5) * 0.0007,
      vy: -0.0004 - Math.random() * 0.0014,
      r: 0.8 + Math.random() * 2.4,
      a: 0.2 + Math.random() * 0.7,
      phase: Math.random() * Math.PI * 2
    }));

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = canvas.clientWidth || window.innerWidth || 1280;
      const h = canvas.clientHeight || window.innerHeight || 720;
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }
    }

    function drawFrame(now) {
      resize();
      const w = canvas.width, h = canvas.height;
      const t = (now - startMs) * 0.001;

      const mult = audio.explosion ? 1.85 : 1.0;
      smoothKick += ((audio.kick * mult) - smoothKick) * 0.24;
      smoothSnare += ((audio.snare * mult) - smoothSnare) * 0.28;
      smoothEnergy += ((audio.energy * mult) - smoothEnergy) * 0.14;

      const k = Math.min(1.6, smoothKick);
      const s = Math.min(1.6, smoothSnare);
      const e = Math.min(1.6, smoothEnergy);

      ctx.save();

      if (themeId === "ouro_liquido") {
        const bg = ctx.createLinearGradient(0, 0, w, h);
        bg.addColorStop(0, "#030305");
        bg.addColorStop(0.5, "#110d05");
        bg.addColorStop(1, "#050403");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        // Ondas douradas líquidas
        for (let i = 0; i < 6; i++) {
          ctx.beginPath();
          const baseY = h * (0.18 + i * 0.14);
          ctx.moveTo(0, h);
          for (let x = 0; x <= w; x += Math.max(18, w / 48)) {
            const nx = x / w;
            const wave = Math.sin(nx * 5.2 + t * (0.55 + i * 0.12) + i) * (28 + k * 45)
                       + Math.cos(nx * 9.0 - t * 0.4 + i * 1.4) * (14 + s * 22);
            ctx.lineTo(x, baseY + wave);
          }
          ctx.lineTo(w, h);
          ctx.closePath();
          const g = ctx.createLinearGradient(0, baseY - 60, 0, baseY + 140);
          const alpha = 0.09 + (i % 2) * 0.05 + k * 0.07;
          g.addColorStop(0, `rgba(232, 200, 114, ${alpha})`);
          g.addColorStop(0.5, `rgba(201, 164, 73, ${alpha * 0.45})`);
          g.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = g;
          ctx.fill();
        }
        drawDust(w, h, t, "232,200,114", 0.7 + s * 0.9, 1 + k * 1.4);

      } else if (themeId === "orbita") {
        ctx.fillStyle = "#030306";
        ctx.fillRect(0, 0, w, h);
        const cx = w * 0.5, cy = h * 0.5;
        const glow = ctx.createRadialGradient(cx, cy, 10, cx, cy, Math.max(w, h) * 0.65);
        glow.addColorStop(0, `rgba(232, 200, 114, ${0.22 + k * 0.25})`);
        glow.addColorStop(0.45, `rgba(143, 111, 36, ${0.09 + e * 0.1})`);
        glow.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, w, h);

        const maxR = Math.min(w, h) * 0.46;
        for (let i = 1; i <= 5; i++) {
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(t * (0.12 * (i % 2 === 0 ? -1 : 1)) + i * 0.7);
          ctx.scale(1.25, 0.58 + Math.sin(t * 0.3 + i) * 0.08);
          ctx.beginPath();
          ctx.arc(0, 0, maxR * (i / 5) * (1 + k * 0.08), 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(232, 200, 114, ${0.14 + (i === 3 ? 0.18 : 0) + s * 0.22})`;
          ctx.lineWidth = (1.5 + k * 2.5);
          ctx.stroke();
          ctx.restore();
        }
        drawDust(w, h, t, "255,235,180", 0.5 + s * 0.8, 0.6);

      } else if (themeId === "eclipse") {
        ctx.fillStyle = "#020204";
        ctx.fillRect(0, 0, w, h);
        const cx = w * 0.5, cy = h * 0.5;
        const baseR = Math.min(w, h) * (0.21 + k * 0.045);

        // Corona solar
        const corona = ctx.createRadialGradient(cx, cy, baseR * 0.85, cx, cy, baseR * (2.6 + s * 0.7));
        corona.addColorStop(0, `rgba(255, 244, 210, ${0.85 + s * 0.15})`);
        corona.addColorStop(0.22, `rgba(232, 185, 80, ${0.42 + k * 0.28})`);
        corona.addColorStop(0.55, `rgba(120, 68, 12, ${0.15 + e * 0.12})`);
        corona.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = corona;
        ctx.fillRect(0, 0, w, h);

        // Disco escuro central
        ctx.beginPath();
        ctx.arc(cx, cy, baseR, 0, Math.PI * 2);
        ctx.fillStyle = "#030305";
        ctx.fill();
        ctx.lineWidth = 2.5 + s * 4;
        ctx.strokeStyle = `rgba(255, 232, 168, ${0.65 + s * 0.35})`;
        ctx.stroke();
        drawDust(w, h, t, "232,200,114", 0.5, 0.7);

      } else if (themeId === "luzes_palco") {
        const bg = ctx.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, "#020b10");
        bg.addColorStop(0.6, "#061d26");
        bg.addColorStop(1, "#03070a");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        const beamCount = 5;
        for (let i = 0; i < beamCount; i++) {
          const bx = w * (0.12 + (i / (beamCount - 1)) * 0.76);
          const angle = Math.sin(t * (0.45 + i * 0.11) + i * 1.3) * 0.38;
          ctx.save();
          ctx.translate(bx, -20);
          ctx.rotate(angle);
          const grad = ctx.createLinearGradient(0, 0, 0, h * 1.15);
          const col = (i % 2 === 0) ? "45, 212, 191" : "232, 200, 114";
          grad.addColorStop(0, `rgba(${col}, ${0.32 + s * 0.28})`);
          grad.addColorStop(0.55, `rgba(${col}, ${0.10 + k * 0.14})`);
          grad.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(-18, 0);
          ctx.lineTo(18, 0);
          ctx.lineTo(w * (0.14 + k * 0.05), h * 1.15);
          ctx.lineTo(-w * (0.14 + k * 0.05), h * 1.15);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        drawDust(w, h, t, "165,243,252", 0.6 + s * 0.7, 0.8);

      } else if (themeId === "aurora_teal") {
        ctx.fillStyle = "#020810";
        ctx.fillRect(0, 0, w, h);
        const colors = ["16,185,129", "6,182,212", "59,130,246", "232,200,114"];
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          const y0 = h * (0.25 + i * 0.16);
          ctx.moveTo(0, y0);
          for (let x = 0; x <= w; x += Math.max(20, w / 40)) {
            const nx = x / w;
            const y = y0 + Math.sin(nx * 4.5 + t * (0.4 + i * 0.15) + i * 2) * (55 + k * 60);
            ctx.lineTo(x, y);
          }
          ctx.lineTo(w, h);
          ctx.lineTo(0, h);
          ctx.closePath();
          const g = ctx.createLinearGradient(0, y0 - 80, 0, h);
          g.addColorStop(0, `rgba(${colors[i]}, ${0.16 + e * 0.12})`);
          g.addColorStop(0.6, `rgba(${colors[i]}, 0.03)`);
          g.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = g;
          ctx.fill();
        }
        drawDust(w, h, t, "110,231,183", 0.5, 0.5);

      } else if (themeId === "neon_festa") {
        const bg = ctx.createLinearGradient(0, 0, w, h);
        bg.addColorStop(0, "#0b0314");
        bg.addColorStop(0.5, "#19072e");
        bg.addColorStop(1, "#09040f");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        const cx = w * 0.5, cy = h * 0.5;
        const pulse = ctx.createRadialGradient(cx, cy, 10, cx, cy, Math.max(w, h) * (0.45 + k * 0.25));
        pulse.addColorStop(0, `rgba(245, 158, 11, ${0.25 + k * 0.35})`);
        pulse.addColorStop(0.5, `rgba(168, 85, 247, ${0.18 + s * 0.25})`);
        pulse.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = pulse;
        ctx.fillRect(0, 0, w, h);

        // Barras de energia nas laterais
        const bars = 28;
        const bw = w / bars;
        for (let i = 0; i < bars; i++) {
          const wave = (Math.sin(t * 3.5 + i * 0.45) * 0.5 + 0.5);
          const bh = h * (0.08 + wave * (0.14 + k * 0.32 + s * 0.15));
          ctx.fillStyle = (i % 2 === 0) ? `rgba(245,158,11,${0.16 + s * 0.2})` : `rgba(192,132,252,${0.16 + k * 0.2})`;
          ctx.fillRect(i * bw + 3, h - bh, bw - 6, bh);
        }
        drawDust(w, h, t, "251,191,36", 1.1 + s, 1.8 + k * 2.2);

      } else if (themeId === "fogo_avivamento") {
        const bg = ctx.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, "#050202");
        bg.addColorStop(0.55, "#1f0903");
        bg.addColorStop(1, "#451404");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        const glow = ctx.createRadialGradient(w * 0.5, h * 0.95, 10, w * 0.5, h * 0.85, Math.max(w, h) * (0.7 + k * 0.2));
        glow.addColorStop(0, `rgba(251, 146, 60, ${0.42 + k * 0.35})`);
        glow.addColorStop(0.45, `rgba(220, 38, 38, ${0.18 + s * 0.18})`);
        glow.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, w, h);
        drawDust(w, h, t, "251,191,36", 1.2 + s * 0.9, 2.2 + k * 2.5);

      } else if (themeId === "ceu_estrelado") {
        const bg = ctx.createLinearGradient(0, 0, w, h);
        bg.addColorStop(0, "#02040b");
        bg.addColorStop(0.5, "#081229");
        bg.addColorStop(1, "#030612");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        const neb = ctx.createRadialGradient(w * 0.3, h * 0.35, 10, w * 0.5, h * 0.5, Math.max(w, h) * 0.7);
        neb.addColorStop(0, `rgba(56, 189, 248, ${0.16 + e * 0.15})`);
        neb.addColorStop(0.5, `rgba(99, 102, 241, ${0.10 + k * 0.1})`);
        neb.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = neb;
        ctx.fillRect(0, 0, w, h);
        drawDust(w, h, t, "224,242,254", 0.9 + s * 0.7, 0.35);

      } else if (themeId === "cromo_minimal") {
        const bg = ctx.createLinearGradient(0, 0, w, h);
        bg.addColorStop(0, "#050507");
        bg.addColorStop(0.5, "#111116");
        bg.addColorStop(1, "#060608");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          const y0 = h * (0.28 + i * 0.15);
          for (let x = 0; x <= w; x += Math.max(20, w / 42)) {
            const y = y0 + Math.sin((x / w) * 4 + t * 0.45 + i * 1.1) * (24 + k * 34);
            if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = `rgba(228, 228, 231, ${0.10 + s * 0.16})`;
          ctx.lineWidth = 1.5 + k * 2;
          ctx.stroke();
        }
        drawDust(w, h, t, "228,228,231", 0.4, 0.45);

      } else if (themeId === "cruz_calvario") {
        const bg = ctx.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, "#060402");
        bg.addColorStop(0.5, "#1a1004");
        bg.addColorStop(1, "#040302");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        const cx = w * 0.5, cy = h * 0.44;
        const glow = ctx.createRadialGradient(cx, cy, 10, cx, cy, Math.min(w, h) * (0.55 + k * 0.14));
        glow.addColorStop(0, `rgba(232, 200, 114, ${0.32 + s * 0.2})`);
        glow.addColorStop(0.45, `rgba(180, 125, 36, ${0.12 + k * 0.1})`);
        glow.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, w, h);

        // Cruz sutil iluminada ao fundo
        const crossH = Math.min(w, h) * 0.56;
        const crossW = crossH * 0.56;
        const thick = Math.max(12, crossH * 0.085);
        ctx.fillStyle = `rgba(232, 200, 114, ${0.14 + s * 0.10})`;
        ctx.fillRect(cx - thick * 0.5, cy - crossH * 0.36, thick, crossH);
        ctx.fillRect(cx - crossW * 0.5, cy - crossH * 0.12, crossW, thick);
        drawDust(w, h, t, "232,200,114", 0.65, 0.9);
      }

      // Vinheta suave nas bordas para máxima legibilidade do texto branco
      const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.25, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
      vig.addColorStop(0, "rgba(0,0,0,0)");
      vig.addColorStop(1, "rgba(0,0,0,0.52)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);

      ctx.restore();
      animId = requestAnimationFrame(drawFrame);
    }

    function drawDust(w, h, t, rgb, brightness, speedMult) {
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.x += p.vx * speedMult;
        p.y += p.vy * speedMult;
        if (p.y < -0.02) { p.y = 1.02; p.x = Math.random(); }
        if (p.x < -0.02) p.x = 1.02;
        if (p.x > 1.02) p.x = -0.02;
        const tw = 0.45 + 0.55 * Math.sin(t * 2.4 + p.phase);
        ctx.beginPath();
        ctx.arc(p.x * w, p.y * h, p.r * (0.8 + brightness * 0.35), 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${Math.min(0.95, p.a * tw * brightness)})`;
        ctx.fill();
      }
    }

    return {
      start() { if (!animId) animId = requestAnimationFrame(drawFrame); },
      stop() { if (animId) { cancelAnimationFrame(animId); animId = null; } },
      setTheme(id) { themeId = id || "ouro_liquido"; },
      setAudio(a) { if (a) audio = Object.assign(audio, a); }
    };
  }

  global.DOXA_PROJ_THEMES = DOXA_PROJ_THEMES;
  global.createDoxaThemeRenderer = createThemeRenderer;
})(window);
