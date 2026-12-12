// ============================================================================
// DOXA PROJEÇÃO v1.3 — MOTOR DE TEMAS ANIMADOS ULTRA-LEVE + ÁUDIO REATIVO
// Resolução interna limitada (GPU upscale suave) + proporções normalizadas:
// 4x a 9x mais leve no notebook e 100% idêntico entre Prévia e Telão!
// ============================================================================
(function(global) {
  const DOXA_PROJ_THEMES = [
    { id: "ouro_liquido",    nome: "Ouro Líquido",        cat: "DOXA",       preview: "linear-gradient(135deg,#120d05,#5c400b,#e8c872)" },
    { id: "orbita",          nome: "Órbita",              cat: "Espaço",     preview: "linear-gradient(135deg,#0a0a16,#2c200b,#e8c872)" },
    { id: "eclipse",         nome: "Eclipse",             cat: "Adoração",   preview: "radial-gradient(circle,#f3d98b 0%,#452c08 42%,#09080c 78%)" },
    { id: "luzes_palco",     nome: "Luzes de Palco",      cat: "Conferência",preview: "linear-gradient(135deg,#071c26,#115e6e,#2dd4bf)" },
    { id: "aurora_teal",     nome: "Aurora Worship",      cat: "Adoração",   preview: "linear-gradient(135deg,#051826,#0e4f66,#34d399)" },
    { id: "neon_festa",      nome: "Festa / Celebração",  cat: "Celebração", preview: "linear-gradient(135deg,#250838,#7c3aed,#f59e0b)" },
    { id: "fogo_avivamento", nome: "Fogo & Glória",       cat: "Avivamento", preview: "linear-gradient(135deg,#290a04,#9a3412,#fbbf24)" },
    { id: "ceu_estrelado",   nome: "Noite de Adoração",   cat: "Adoração",   preview: "linear-gradient(135deg,#060c21,#172e5c,#38bdf8)" },
    { id: "cromo_minimal",   nome: "Cromo Minimal",       cat: "Minimal",    preview: "linear-gradient(135deg,#121218,#32323c,#d4d4d8)" },
    { id: "cruz_calvario",   nome: "Calvário",            cat: "Temático",   preview: "linear-gradient(135deg,#140c04,#4f300a,#e8c872)" },
    { id: "natal_ouro",      nome: "Natal (Belém)",       cat: "Natal",      preview: "linear-gradient(135deg,#071330,#1b3b75,#f5d276)" },
    { id: "natal_vermelho",  nome: "Natal (Noite de Paz)",cat: "Natal",      preview: "linear-gradient(135deg,#2b060d,#7f1d1d,#f5d276)" },
    { id: "ano_novo_fogos",  nome: "Ano Novo (Fogos)",    cat: "Ano Novo",   preview: "linear-gradient(135deg,#090914,#332508,#fbbf24)" },
    { id: "ano_novo_luz",    nome: "Ano Novo (Novo Tempo)",cat:"Ano Novo",   preview: "linear-gradient(135deg,#120d05,#6e4e10,#fde68a)" }
  ];

  function createThemeRenderer(canvas, opts) {
    const cfg = Object.assign({ maxWidth: 854, fps: 40 }, opts || {});
    const ctx = canvas.getContext("2d", { alpha: false });
    let themeId = "ouro_liquido";
    let animId = null;
    let startMs = performance.now();
    let lastDrawMs = 0;
    const minFrameMs = 1000 / Math.max(15, cfg.fps);
    let audio = { kick: 0, snare: 0, energy: 0, explosion: false };
    let smoothKick = 0, smoothSnare = 0, smoothEnergy = 0;

    // 55 partículas leves com tamanhos proporcionais à altura (idêntico na prévia e no telão!)
    const particles = Array.from({ length: 55 }, () => ({
      x: Math.random(),
      y: Math.random(),
      vx: (Math.random() - 0.5) * 0.0008,
      vy: -0.0004 - Math.random() * 0.0014,
      r: 0.0022 + Math.random() * 0.0046,
      a: 0.38 + Math.random() * 0.62,
      phase: Math.random() * Math.PI * 2
    }));

    const bokeh = Array.from({ length: 18 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 0.04 + Math.random() * 0.095,
      vx: (Math.random() - 0.5) * 0.00025,
      vy: (Math.random() - 0.5) * 0.0002,
      phase: Math.random() * Math.PI * 2
    }));

    const bursts = Array.from({ length: 5 }, (_, i) => ({
      cx: 0.16 + i * 0.17,
      cy: 0.22 + (i % 3) * 0.15,
      period: 2.6 + i * 0.45,
      offset: i * 0.72,
      hue: i % 2 === 0 ? "250, 204, 21" : "255, 243, 196"
    }));

    function resize() {
      const cw = canvas.clientWidth || window.innerWidth || 1280;
      const ch = canvas.clientHeight || window.innerHeight || 720;
      const aspect = cw / Math.max(1, ch);
      const targetW = Math.min(cfg.maxWidth, Math.max(320, Math.round(cw)));
      const targetH = Math.max(180, Math.round(targetW / aspect));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
    }

    function drawDust(w, h, t, rgb, brightness, speedMult, fallDown = false) {
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.x += p.vx * speedMult + (fallDown ? Math.sin(t + p.phase) * 0.00035 : 0);
        p.y += (fallDown ? Math.abs(p.vy) * 0.85 : p.vy) * speedMult;
        if (!fallDown && p.y < -0.02) { p.y = 1.02; p.x = Math.random(); }
        if (fallDown && p.y > 1.02) { p.y = -0.02; p.x = Math.random(); }
        if (p.x < -0.02) p.x = 1.02;
        if (p.x > 1.02) p.x = -0.02;
        const tw = 0.5 + 0.5 * Math.sin(t * 2.4 + p.phase);
        const rad = Math.max(1.0, p.r * h * (0.85 + brightness * 0.3));
        ctx.beginPath();
        ctx.arc(p.x * w, p.y * h, rad, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${Math.min(0.95, p.a * tw * brightness)})`;
        ctx.fill();
      }
    }

    function drawFrame(now) {
      animId = requestAnimationFrame(drawFrame);
      if (document.hidden) return;
      if (now - lastDrawMs < minFrameMs) return;
      lastDrawMs = now;

      resize();
      const w = canvas.width, h = canvas.height;
      const u = h / 540; // Unidade proporcional: garante 100% de igualdade visual entre prévia e telão!
      const t = (now - startMs) * 0.001;

      const mult = audio.explosion ? 1.85 : 1.0;
      smoothKick += ((audio.kick * mult) - smoothKick) * 0.28;
      smoothSnare += ((audio.snare * mult) - smoothSnare) * 0.30;
      smoothEnergy += ((audio.energy * mult) - smoothEnergy) * 0.16;

      const k = Math.min(1.6, smoothKick);
      const s = Math.min(1.6, smoothSnare);
      const e = Math.min(1.6, smoothEnergy);

      ctx.save();

      if (themeId === "ouro_liquido") {
        const bg = ctx.createLinearGradient(0, 0, w, h);
        bg.addColorStop(0, "#0b0905");
        bg.addColorStop(0.5, "#241908");
        bg.addColorStop(1, "#0d0a04");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        for (let i = 0; i < 5; i++) {
          ctx.beginPath();
          const baseY = h * (0.18 + i * 0.16);
          ctx.moveTo(0, h);
          const stepX = Math.max(20, w / 28);
          for (let x = 0; x <= w + stepX; x += stepX) {
            const nx = x / w;
            const wave = Math.sin(nx * 5.2 + t * (0.55 + i * 0.12) + i) * (24 + k * 38) * u
                       + Math.cos(nx * 9.0 - t * 0.4 + i * 1.4) * (12 + s * 18) * u;
            ctx.lineTo(x, baseY + wave);
          }
          ctx.lineTo(w, h);
          ctx.closePath();
          const g = ctx.createLinearGradient(0, baseY - 55 * u, 0, baseY + 130 * u);
          const alpha = 0.17 + (i % 2) * 0.08 + k * 0.10;
          g.addColorStop(0, `rgba(245, 212, 122, ${alpha})`);
          g.addColorStop(0.5, `rgba(201, 164, 73, ${alpha * 0.55})`);
          g.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = g;
          ctx.fill();
        }
        drawDust(w, h, t, "245,212,122", 0.85 + s * 0.9, 1 + k * 1.4);

      } else if (themeId === "orbita") {
        ctx.fillStyle = "#080812";
        ctx.fillRect(0, 0, w, h);
        const cx = w * 0.5, cy = h * 0.5;
        const glow = ctx.createRadialGradient(cx, cy, 8 * u, cx, cy, Math.max(w, h) * 0.68);
        glow.addColorStop(0, `rgba(245, 212, 122, ${0.34 + k * 0.25})`);
        glow.addColorStop(0.45, `rgba(180, 138, 46, ${0.15 + e * 0.12})`);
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
          ctx.strokeStyle = `rgba(245, 212, 122, ${0.22 + (i === 3 ? 0.22 : 0) + s * 0.24})`;
          ctx.lineWidth = (2 + k * 2.5) * u;
          ctx.stroke();
          ctx.restore();
        }
        drawDust(w, h, t, "255,240,190", 0.7 + s * 0.8, 0.65);

      } else if (themeId === "eclipse") {
        ctx.fillStyle = "#07070c";
        ctx.fillRect(0, 0, w, h);
        const cx = w * 0.5, cy = h * 0.5;
        const baseR = Math.min(w, h) * (0.21 + k * 0.045);

        const corona = ctx.createRadialGradient(cx, cy, baseR * 0.85, cx, cy, baseR * (2.8 + s * 0.7));
        corona.addColorStop(0, `rgba(255, 246, 214, ${0.92 + s * 0.08})`);
        corona.addColorStop(0.24, `rgba(240, 194, 88, ${0.52 + k * 0.28})`);
        corona.addColorStop(0.55, `rgba(148, 86, 18, ${0.24 + e * 0.14})`);
        corona.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = corona;
        ctx.fillRect(0, 0, w, h);

        ctx.beginPath();
        ctx.arc(cx, cy, baseR, 0, Math.PI * 2);
        ctx.fillStyle = "#060609";
        ctx.fill();
        ctx.lineWidth = (2.6 + s * 3.5) * u;
        ctx.strokeStyle = `rgba(255, 236, 178, ${0.78 + s * 0.22})`;
        ctx.stroke();
        drawDust(w, h, t, "245,212,122", 0.65, 0.7);

      } else if (themeId === "luzes_palco") {
        const bg = ctx.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, "#051924");
        bg.addColorStop(0.6, "#0b3545");
        bg.addColorStop(1, "#050f14");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        const beamCount = 5;
        for (let i = 0; i < beamCount; i++) {
          const bx = w * (0.12 + (i / (beamCount - 1)) * 0.76);
          const angle = Math.sin(t * (0.45 + i * 0.11) + i * 1.3) * 0.38;
          ctx.save();
          ctx.translate(bx, -15 * u);
          ctx.rotate(angle);
          const grad = ctx.createLinearGradient(0, 0, 0, h * 1.15);
          const col = (i % 2 === 0) ? "45, 212, 191" : "245, 212, 122";
          grad.addColorStop(0, `rgba(${col}, ${0.42 + s * 0.28})`);
          grad.addColorStop(0.55, `rgba(${col}, ${0.16 + k * 0.14})`);
          grad.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(-18 * u, 0);
          ctx.lineTo(18 * u, 0);
          ctx.lineTo(w * (0.15 + k * 0.05), h * 1.15);
          ctx.lineTo(-w * (0.15 + k * 0.05), h * 1.15);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        drawDust(w, h, t, "165,243,252", 0.75 + s * 0.7, 0.8);

      } else if (themeId === "aurora_teal") {
        ctx.fillStyle = "#041422";
        ctx.fillRect(0, 0, w, h);
        const colors = ["16,185,129", "6,182,212", "59,130,246", "245,212,122"];
        const stepX = Math.max(20, w / 26);
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          const y0 = h * (0.22 + i * 0.16);
          ctx.moveTo(0, y0);
          for (let x = 0; x <= w + stepX; x += stepX) {
            const nx = x / w;
            const y = y0 + Math.sin(nx * 4.5 + t * (0.4 + i * 0.15) + i * 2) * (46 + k * 48) * u;
            ctx.lineTo(x, y);
          }
          ctx.lineTo(w, h);
          ctx.lineTo(0, h);
          ctx.closePath();
          const g = ctx.createLinearGradient(0, y0 - 65 * u, 0, h);
          g.addColorStop(0, `rgba(${colors[i]}, ${0.26 + e * 0.14})`);
          g.addColorStop(0.6, `rgba(${colors[i]}, 0.06)`);
          g.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = g;
          ctx.fill();
        }
        drawDust(w, h, t, "110,231,183", 0.65, 0.5);

      } else if (themeId === "neon_festa") {
        const bg = ctx.createLinearGradient(0, 0, w, h);
        bg.addColorStop(0, "#140524");
        bg.addColorStop(0.5, "#2b0c4d");
        bg.addColorStop(1, "#12061c");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        const cx = w * 0.5, cy = h * 0.5;
        const pulse = ctx.createRadialGradient(cx, cy, 8 * u, cx, cy, Math.max(w, h) * (0.48 + k * 0.25));
        pulse.addColorStop(0, `rgba(245, 158, 11, ${0.34 + k * 0.35})`);
        pulse.addColorStop(0.5, `rgba(168, 85, 247, ${0.26 + s * 0.25})`);
        pulse.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = pulse;
        ctx.fillRect(0, 0, w, h);

        const bars = 24;
        const bw = w / bars;
        for (let i = 0; i < bars; i++) {
          const wave = (Math.sin(t * 3.5 + i * 0.45) * 0.5 + 0.5);
          const bh = h * (0.10 + wave * (0.16 + k * 0.34 + s * 0.16));
          ctx.fillStyle = (i % 2 === 0) ? `rgba(245,158,11,${0.24 + s * 0.2})` : `rgba(192,132,252,${0.24 + k * 0.2})`;
          ctx.fillRect(i * bw + 2 * u, h - bh, bw - 4 * u, bh);
        }
        drawDust(w, h, t, "251,191,36", 1.15 + s, 1.8 + k * 2.2);

      } else if (themeId === "fogo_avivamento") {
        const bg = ctx.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, "#120403");
        bg.addColorStop(0.55, "#361106");
        bg.addColorStop(1, "#6b1f06");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        const glow = ctx.createRadialGradient(w * 0.5, h * 0.95, 8 * u, w * 0.5, h * 0.85, Math.max(w, h) * (0.72 + k * 0.2));
        glow.addColorStop(0, `rgba(251, 146, 60, ${0.55 + k * 0.32})`);
        glow.addColorStop(0.45, `rgba(220, 38, 38, ${0.28 + s * 0.18})`);
        glow.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, w, h);
        drawDust(w, h, t, "253,224,71", 1.2 + s * 0.9, 2.2 + k * 2.5);

      } else if (themeId === "ceu_estrelado") {
        const bg = ctx.createLinearGradient(0, 0, w, h);
        bg.addColorStop(0, "#050b1f");
        bg.addColorStop(0.5, "#0f224d");
        bg.addColorStop(1, "#071029");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        const neb = ctx.createRadialGradient(w * 0.35, h * 0.35, 8 * u, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
        neb.addColorStop(0, `rgba(56, 189, 248, ${0.26 + e * 0.16})`);
        neb.addColorStop(0.5, `rgba(99, 102, 241, ${0.18 + k * 0.12})`);
        neb.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = neb;
        ctx.fillRect(0, 0, w, h);
        drawDust(w, h, t, "224,242,254", 1.0 + s * 0.7, 0.35);

      } else if (themeId === "cromo_minimal") {
        const bg = ctx.createLinearGradient(0, 0, w, h);
        bg.addColorStop(0, "#0d0d12");
        bg.addColorStop(0.5, "#1e1e26");
        bg.addColorStop(1, "#0f0f14");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        const stepX = Math.max(20, w / 28);
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          const y0 = h * (0.28 + i * 0.15);
          for (let x = 0; x <= w + stepX; x += stepX) {
            const y = y0 + Math.sin((x / w) * 4 + t * 0.45 + i * 1.1) * (22 + k * 30) * u;
            if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = `rgba(228, 228, 231, ${0.18 + s * 0.18})`;
          ctx.lineWidth = (1.8 + k * 2.0) * u;
          ctx.stroke();
        }
        drawDust(w, h, t, "228,228,231", 0.55, 0.45);

      } else if (themeId === "cruz_calvario") {
        const bg = ctx.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, "#0f0904");
        bg.addColorStop(0.5, "#2e1c07");
        bg.addColorStop(1, "#0b0703");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        const cx = w * 0.5, cy = h * 0.44;
        const glow = ctx.createRadialGradient(cx, cy, 8 * u, cx, cy, Math.min(w, h) * (0.58 + k * 0.15));
        glow.addColorStop(0, `rgba(245, 212, 122, ${0.44 + s * 0.22})`);
        glow.addColorStop(0.45, `rgba(196, 138, 42, ${0.20 + k * 0.12})`);
        glow.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, w, h);

        const crossH = Math.min(w, h) * 0.56;
        const crossW = crossH * 0.56;
        const thick = Math.max(8 * u, crossH * 0.085);
        ctx.fillStyle = `rgba(245, 212, 122, ${0.22 + s * 0.12})`;
        ctx.fillRect(cx - thick * 0.5, cy - crossH * 0.36, thick, crossH);
        ctx.fillRect(cx - crossW * 0.5, cy - crossH * 0.12, crossW, thick);
        drawDust(w, h, t, "245,212,122", 0.8, 0.9);

      } else if (themeId === "natal_ouro") {
        const bg = ctx.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, "#06112b");
        bg.addColorStop(0.55, "#112b5c");
        bg.addColorStop(1, "#091733");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        const sx = w * 0.5, sy = h * 0.22;
        const starGlow = ctx.createRadialGradient(sx, sy, 5 * u, sx, sy, Math.min(w, h) * (0.62 + k * 0.18));
        starGlow.addColorStop(0, `rgba(255, 250, 224, ${0.88 + s * 0.12})`);
        starGlow.addColorStop(0.18, `rgba(245, 210, 118, ${0.48 + k * 0.2})`);
        starGlow.addColorStop(0.55, `rgba(180, 134, 42, ${0.14 + e * 0.1})`);
        starGlow.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = starGlow;
        ctx.fillRect(0, 0, w, h);

        ctx.save();
        ctx.translate(sx, sy);
        for (let r = 0; r < 8; r++) {
          ctx.rotate(Math.PI / 4);
          const len = (r % 2 === 0 ? Math.min(w, h) * 0.42 : Math.min(w, h) * 0.22) * (1 + s * 0.22);
          const rg = ctx.createLinearGradient(0, 0, len, 0);
          rg.addColorStop(0, `rgba(255, 248, 220, ${0.75 + s * 0.2})`);
          rg.addColorStop(1, "rgba(245, 210, 118, 0)");
          ctx.fillStyle = rg;
          ctx.beginPath();
          ctx.moveTo(0, -3 * u);
          ctx.lineTo(len, 0);
          ctx.lineTo(0, 3 * u);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
        drawDust(w, h, t, "255,250,235", 0.9 + s * 0.4, 0.75, true);

      } else if (themeId === "natal_vermelho") {
        const bg = ctx.createLinearGradient(0, 0, w, h);
        bg.addColorStop(0, "#24050b");
        bg.addColorStop(0.5, "#5c111b");
        bg.addColorStop(1, "#26070c");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        bokeh.forEach(b => {
          b.x += b.vx; b.y += b.vy;
          if (b.x < -0.1) b.x = 1.1; if (b.x > 1.1) b.x = -0.1;
          if (b.y < -0.1) b.y = 1.1; if (b.y > 1.1) b.y = -0.1;
          const pulse = 0.55 + 0.45 * Math.sin(t * 1.4 + b.phase);
          const rad = b.r * h * (1 + k * 0.22);
          const g = ctx.createRadialGradient(b.x * w, b.y * h, 2, b.x * w, b.y * h, rad);
          g.addColorStop(0, `rgba(253, 224, 130, ${0.32 * pulse + s * 0.14})`);
          g.addColorStop(0.6, `rgba(234, 179, 8, ${0.12 * pulse})`);
          g.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(b.x * w, b.y * h, rad, 0, Math.PI * 2);
          ctx.fill();
        });
        drawDust(w, h, t, "255,244,214", 0.85, 0.65, true);

      } else if (themeId === "ano_novo_fogos") {
        const bg = ctx.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, "#070814");
        bg.addColorStop(0.6, "#1a1408");
        bg.addColorStop(1, "#0c0904");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        bursts.forEach(b => {
          const cycle = ((t + b.offset) % b.period) / b.period;
          const x0 = b.cx * w, y0 = b.cy * h;
          const maxR = Math.min(w, h) * (0.22 + k * 0.12);
          const rad = Math.pow(cycle, 0.55) * maxR;
          const alpha = Math.max(0, 1 - cycle);

          const core = ctx.createRadialGradient(x0, y0, 2, x0, y0, rad * 1.1);
          core.addColorStop(0, `rgba(${b.hue}, ${alpha * (0.48 + s * 0.3)})`);
          core.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = core;
          ctx.beginPath();
          ctx.arc(x0, y0, rad * 1.1, 0, Math.PI * 2);
          ctx.fill();

          const sparks = 16;
          for (let j = 0; j < sparks; j++) {
            const ang = (j / sparks) * Math.PI * 2;
            const px = x0 + Math.cos(ang) * rad;
            const py = y0 + Math.sin(ang) * rad + cycle * cycle * 20 * u;
            ctx.beginPath();
            ctx.arc(px, py, (2.0 + s * 1.8) * u, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(${b.hue}, ${alpha * 0.95})`;
            ctx.fill();
          }
        });
        drawDust(w, h, t, "253,224,71", 1.0 + s * 0.8, 1.3 + k * 1.5, false);

      } else if (themeId === "ano_novo_luz") {
        const bg = ctx.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, "#120e06");
        bg.addColorStop(0.55, "#3b2a09");
        bg.addColorStop(1, "#1a1204");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        const cx = w * 0.5, cy = h * 0.78;
        const sun = ctx.createRadialGradient(cx, cy, 10 * u, cx, cy, Math.max(w, h) * (0.78 + k * 0.16));
        sun.addColorStop(0, `rgba(255, 250, 224, ${0.72 + s * 0.2})`);
        sun.addColorStop(0.32, `rgba(245, 200, 86, ${0.38 + k * 0.2})`);
        sun.addColorStop(0.7, `rgba(161, 114, 24, ${0.14 + e * 0.1})`);
        sun.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = sun;
        ctx.fillRect(0, 0, w, h);

        ctx.save();
        ctx.translate(cx, cy);
        for (let i = 0; i < 10; i++) {
          const ang = (i / 10) * Math.PI * 2 + t * 0.08;
          ctx.save();
          ctx.rotate(ang);
          const rg = ctx.createLinearGradient(0, 0, Math.max(w, h) * 0.8, 0);
          rg.addColorStop(0, `rgba(254, 240, 138, ${0.22 + s * 0.16})`);
          rg.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = rg;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.max(w, h) * 0.8, -28 * u);
          ctx.lineTo(Math.max(w, h) * 0.8, 28 * u);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();
        drawDust(w, h, t, "254,249,195", 0.95 + s * 0.5, 1.1, false);
      }

      const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.35, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
      vig.addColorStop(0, "rgba(0,0,0,0)");
      vig.addColorStop(1, "rgba(0,0,0,0.22)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);

      ctx.restore();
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
