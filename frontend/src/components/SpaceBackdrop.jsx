import { useEffect, useRef } from 'react';

const STAR_PALETTE = [
  '255, 255, 255',   // Pure white O/A-type star
  '219, 234, 254',   // Ice blue B-type star
  '196, 181, 253',   // Soft Material You lavender
  '153, 246, 228',   // Cosmic mint cyan
  '254, 240, 199',   // Warm K-type gold star
  '251, 207, 232',   // Distant rose-pink nebula star
];

export default function SpaceBackdrop() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = document.documentElement.clientWidth || window.innerWidth;
    let height = document.documentElement.clientHeight || window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let animId = 0;

    // Pre-rendered Android 16 Deep-Space Nebula Buffer (0-cost per frame blitting)
    const nebulaCanvas = document.createElement('canvas');
    const nebCtx = nebulaCanvas.getContext('2d');

    let stars = [];
    let shootingStars = [];
    let embers = [];
    let nextShootAt = performance.now() + 1400;
    let scrollShiftY = 0;
    let targetScrollShiftY = 0;
    let scrollBoost = 0;

    const renderNebulaBuffer = () => {
      nebulaCanvas.width = Math.max(1, width);
      nebulaCanvas.height = Math.max(1, height);
      if (!nebCtx) return;

      nebCtx.clearRect(0, 0, width, height);

      // Deep Void Zenith-to-Horizon Cosmic Gradient
      const base = nebCtx.createRadialGradient(
        width * 0.52,
        height * 0.42,
        width * 0.05,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.85
      );
      base.addColorStop(0, 'rgba(15, 23, 42, 0.25)');
      base.addColorStop(0.55, 'rgba(7, 10, 25, 0.2)');
      base.addColorStop(1, 'rgba(2, 3, 8, 0.45)');
      nebCtx.fillStyle = base;
      nebCtx.fillRect(0, 0, width, height);

      // Android 16 Interstellar Nebula Dust Lobes
      const clouds = [
        { x: 0.16, y: 0.14, rx: 0.48, color: 'rgba(79, 70, 229, 0.16)' },
        { x: 0.82, y: 0.22, rx: 0.42, color: 'rgba(20, 184, 166, 0.12)' },
        { x: 0.55, y: 0.52, rx: 0.55, color: 'rgba(139, 92, 246, 0.08)' },
        { x: 0.72, y: 0.86, rx: 0.46, color: 'rgba(219, 39, 119, 0.1)' },
        { x: 0.24, y: 0.82, rx: 0.44, color: 'rgba(37, 99, 235, 0.13)' },
      ];
      clouds.forEach((c) => {
        const cx = width * c.x;
        const cy = height * c.y;
        const rad = Math.max(width, height) * c.rx;
        const g = nebCtx.createRadialGradient(cx, cy, 0, cx, cy, rad);
        g.addColorStop(0, c.color);
        g.addColorStop(0.55, c.color.replace(/[\d.]+\)$/, '0.03)'));
        g.addColorStop(1, 'rgba(0, 0, 0, 0)');
        nebCtx.fillStyle = g;
        nebCtx.fillRect(0, 0, width, height);
      });
    };

    const buildStars = () => {
      const areaFactor = Math.max(0.9, Math.min(2.0, (width * height) / (1440 * 900)));
      const total = Math.round(680 * areaFactor);
      stars = Array.from({ length: total }, (_, i) => {
        const layerRoll = Math.random();
        const depth =
          layerRoll < 0.46 ? 0.25 :
          layerRoll < 0.78 ? 0.55 :
          layerRoll < 0.94 ? 0.88 : 1.3;
        const isHero = i % 19 === 0 && depth >= 0.88;
        return {
          x: Math.random() * width,
          y: Math.random() * height,
          r: isHero
            ? 1.65 + Math.random() * 1.05
            : 0.38 + depth * (0.38 + Math.random() * 0.65),
          depth,
          isHero,
          color: STAR_PALETTE[i % STAR_PALETTE.length],
          baseAlpha: isHero ? 0.84 + Math.random() * 0.16 : 0.24 + Math.random() * 0.64,
          twinkleSpeed: 0.0007 + Math.random() * 0.0026,
          twinklePhase: Math.random() * Math.PI * 2,
          vx: -(0.005 + depth * 0.017),
          vy: 0.0018 + depth * 0.0065,
        };
      });
    };

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderNebulaBuffer();
      buildStars();
    };

    const spawnShootingStar = (highSpeed = false) => {
      const fromRight = Math.random() > 0.28;
      const startX = fromRight
        ? width * (0.35 + Math.random() * 0.65)
        : width * (0.05 + Math.random() * 0.45);
      const startY = height * (0.02 + Math.random() * 0.48);
      const baseSpeed = highSpeed ? 13 + Math.random() * 7 : 8.5 + Math.random() * 5.5;
      const angle = fromRight
        ? Math.PI * (0.72 + Math.random() * 0.14)
        : Math.PI * (0.16 + Math.random() * 0.14);

      shootingStars.push({
        x: startX,
        y: startY,
        vx: Math.cos(angle) * baseSpeed,
        vy: Math.sin(angle) * baseSpeed,
        len: highSpeed ? 135 + Math.random() * 90 : 90 + Math.random() * 85,
        width: highSpeed ? 2.1 : 1.5,
        life: 0,
        maxLife: highSpeed ? 44 + Math.random() * 18 : 38 + Math.random() * 20,
        tailHue: Math.random() > 0.45 ? '45, 212, 191' : '255, 110, 180',
        midHue: Math.random() > 0.5 ? '186, 230, 253' : '254, 240, 138',
      });
    };

    const drawFrame = (now) => {
      ctx.clearRect(0, 0, width, height);

      // Blit pre-rendered Android 16 cosmic nebula buffer
      ctx.drawImage(nebulaCanvas, 0, 0, width, height);

      // Dynamic Galaxy Wave Reacting to Open Tab Scroll
      scrollShiftY += (targetScrollShiftY - scrollShiftY) * 0.08;
      scrollBoost *= 0.9;
      if (scrollBoost > 0.01) {
        const bandShift = scrollShiftY * 0.14;
        const bandGrad = ctx.createLinearGradient(0, -height * bandShift, width, height * (1 - bandShift));
        bandGrad.addColorStop(0, `rgba(45, 212, 191, ${(scrollBoost * 0.06).toFixed(3)})`);
        bandGrad.addColorStop(0.5, `rgba(99, 102, 241, ${(scrollBoost * 0.08).toFixed(3)})`);
        bandGrad.addColorStop(1, `rgba(255, 110, 180, ${(scrollBoost * 0.05).toFixed(3)})`);
        ctx.fillStyle = bandGrad;
        ctx.fillRect(0, 0, width, height);
      }

      // Multi-Depth Spectral Starfield
      for (let i = 0; i < stars.length; i += 1) {
        const s = stars[i];
        if (!prefersReduced) {
          s.x += s.vx;
          s.y += s.vy - scrollBoost * s.depth * 1.2;
          if (s.x < -4) s.x = width + 4;
          if (s.y > height + 4) s.y = -4;
          if (s.y < -4) s.y = height + 4;
        }

        const twinkle = prefersReduced
          ? 0.85
          : 0.52 + 0.48 * Math.sin(now * s.twinkleSpeed + s.twinklePhase);
        const alpha = Math.min(1, s.baseAlpha * twinkle);

        ctx.fillStyle = `rgba(${s.color}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();

        if (s.isHero) {
          const arm = s.r * (3.1 + twinkle * 1.6);
          ctx.strokeStyle = `rgba(${s.color}, ${(alpha * 0.62).toFixed(3)})`;
          ctx.lineWidth = 0.85;
          ctx.beginPath();
          ctx.moveTo(s.x - arm, s.y);
          ctx.lineTo(s.x + arm, s.y);
          ctx.moveTo(s.x, s.y - arm);
          ctx.lineTo(s.x, s.y + arm);
          ctx.stroke();

          ctx.fillStyle = `rgba(${s.color}, ${(alpha * 0.16).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.r * 3.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Realistic Ionized Plasma Shooting Stars + Ember Sparks
      if (!prefersReduced && now >= nextShootAt) {
        spawnShootingStar(Math.random() > 0.65);
        nextShootAt = now + 2200 + Math.random() * 3600;
      }

      for (let i = shootingStars.length - 1; i >= 0; i -= 1) {
        const st = shootingStars[i];
        st.x += st.vx;
        st.y += st.vy;
        st.life += 1;

        // Spawn subtle glowing ionization embers behind meteor head
        if (Math.random() > 0.35) {
          embers.push({
            x: st.x + (Math.random() - 0.5) * 3,
            y: st.y + (Math.random() - 0.5) * 3,
            vx: -st.vx * 0.06 + (Math.random() - 0.5) * 0.5,
            vy: -st.vy * 0.06 + (Math.random() - 0.5) * 0.5,
            life: 0,
            maxLife: 16 + Math.random() * 12,
            color: st.tailHue,
          });
        }

        const progress = st.life / st.maxLife;
        const fade = progress < 0.18 ? progress / 0.18 : 1 - (progress - 0.18) / 0.82;
        const safeFade = Math.max(0, Math.min(1, fade));
        const mag = Math.hypot(st.vx, st.vy) || 1;
        const tailX = st.x - (st.vx / mag) * st.len;
        const tailY = st.y - (st.vy / mag) * st.len;

        const grad = ctx.createLinearGradient(tailX, tailY, st.x, st.y);
        grad.addColorStop(0, `rgba(${st.tailHue}, 0)`);
        grad.addColorStop(0.55, `rgba(${st.tailHue}, ${(safeFade * 0.45).toFixed(3)})`);
        grad.addColorStop(0.85, `rgba(${st.midHue}, ${(safeFade * 0.85).toFixed(3)})`);
        grad.addColorStop(1, `rgba(255, 255, 255, ${safeFade.toFixed(3)})`);

        ctx.strokeStyle = grad;
        ctx.lineWidth = st.width;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(st.x, st.y);
        ctx.stroke();

        // Bright meteoroid head flare
        const headGlow = ctx.createRadialGradient(st.x, st.y, 0, st.x, st.y, 8.5);
        headGlow.addColorStop(0, `rgba(255, 255, 255, ${safeFade.toFixed(3)})`);
        headGlow.addColorStop(0.45, `rgba(${st.midHue}, ${(safeFade * 0.55).toFixed(3)})`);
        headGlow.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = headGlow;
        ctx.beginPath();
        ctx.arc(st.x, st.y, 8.5, 0, Math.PI * 2);
        ctx.fill();

        if (st.life >= st.maxLife) {
          shootingStars.splice(i, 1);
        }
      }

      // Fade out detached meteor embers
      for (let i = embers.length - 1; i >= 0; i -= 1) {
        const em = embers[i];
        em.x += em.vx;
        em.y += em.vy;
        em.life += 1;
        const eAlpha = Math.max(0, 1 - em.life / em.maxLife) * 0.65;
        ctx.fillStyle = `rgba(${em.color}, ${eAlpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(em.x, em.y, 1.0, 0, Math.PI * 2);
        ctx.fill();
        if (em.life >= em.maxLife) embers.splice(i, 1);
      }

      if (!prefersReduced) {
        animId = requestAnimationFrame(drawFrame);
      }
    };

    const handleCosmosScroll = (e) => {
      if (prefersReduced || !e?.detail) return;
      const { pct = 0, boost = 0.4 } = e.detail;
      targetScrollShiftY = pct;
      scrollBoost = Math.min(1, Math.max(scrollBoost, boost));
    };

    resize();
    animId = requestAnimationFrame(drawFrame);
    window.addEventListener('resize', resize);
    window.addEventListener('briefready:cosmos-scroll', handleCosmosScroll);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('briefready:cosmos-scroll', handleCosmosScroll);
    };
  }, []);

  return (
    <div className="space-backdrop-wrap" aria-hidden="true">
      <canvas ref={canvasRef} className="space-backdrop-canvas" />
    </div>
  );
}
