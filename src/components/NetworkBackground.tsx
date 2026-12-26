import React, { useEffect, useRef } from 'react';

interface NetworkBackgroundProps {
  variant?: 'hero' | 'global';
  className?: string;
  opacity?: number;
  enableMovement?: boolean;
  animationSpeed?: 'slow' | 'normal' | 'fast';
}

interface NetworkNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  depth: number; // 0.35 (far) .. 1.0 (near)
  phase: number;
}

interface NetworkPulse {
  from: number;
  to: number;
  progress: number;
  speed: number;
}

/**
 * Reusable Genius Digital Electric Cyan digital network canvas.
 * - `variant="hero"`: brighter, denser, higher-visibility mesh behind the homepage hero.
 * - `variant="global"`: subtle faded network (approx. 10-14% visual opacity) mounted
 *   behind all website pages and sections.
 * Respects `prefers-reduced-motion` by rendering a single static frame.
 */
export function NetworkBackground({
  variant = 'global',
  className = '',
  opacity = 1,
  enableMovement = true,
  animationSpeed = 'normal',
}: NetworkBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const isHero = variant === 'hero';
    const systemReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const reducedMotion = systemReduced || !enableMovement;
    const speedFactor = animationSpeed === 'slow' ? 0.5 : animationSpeed === 'fast' ? 1.65 : 1;

    let rafId = 0;
    let width = 0;
    let height = 0;
    let nodes: NetworkNode[] = [];
    let pulses: NetworkPulse[] = [];
    let lastTime = 0;

    const buildScene = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, Math.floor(rect.width || window.innerWidth));
      height = Math.max(1, Math.floor(rect.height || window.innerHeight));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const area = width * height;
      const densityDivisor = isHero ? 16500 : 28000;
      const minNodes = isHero ? 38 : 26;
      const maxNodes = isHero ? 88 : 56;
      const count = Math.max(minNodes, Math.min(maxNodes, Math.round(area / densityDivisor)));

      nodes = Array.from({ length: count }, (_, idx) => {
        // Pseudo-even spread with organic jitter so edges form a balanced mesh
        const cols = Math.ceil(Math.sqrt(count * (width / height)));
        const rows = Math.ceil(count / cols);
        const cx = (idx % cols) / Math.max(1, cols);
        const cy = Math.floor(idx / cols) / Math.max(1, rows);
        const depth = 0.35 + Math.random() * 0.65;
        const speedBase = (isHero ? 18 : 11) * depth;
        const angle = Math.random() * Math.PI * 2;
        return {
          x: Math.min(width - 8, Math.max(8, (cx + (Math.random() - 0.15) * (1 / cols)) * width)),
          y: Math.min(height - 8, Math.max(8, (cy + (Math.random() - 0.15) * (1 / rows)) * height)),
          vx: Math.cos(angle) * speedBase,
          vy: Math.sin(angle) * speedBase,
          radius: (isHero ? 1.5 : 1.15) + depth * (isHero ? 2.1 : 1.3),
          depth,
          phase: Math.random() * Math.PI * 2,
        };
      });

      pulses = [];
    };

    const drawFrame = (timeSec: number, dtSec: number) => {
      ctx.clearRect(0, 0, width, height);

      const linkDist = isHero
        ? Math.min(200, Math.max(125, width * 0.14))
        : Math.min(185, Math.max(120, width * 0.13));

      // Subtle perspective mesh grid lines in hero mode
      if (isHero) {
        const gridSpacing = 88;
        ctx.strokeStyle = 'rgba(22, 64, 74, 0.28)';
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        for (let gx = (timeSec * 4) % gridSpacing; gx < width; gx += gridSpacing) {
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx, height);
        }
        for (let gy = (timeSec * 2.5) % gridSpacing; gy < height; gy += gridSpacing) {
          ctx.moveTo(0, gy);
          ctx.lineTo(width, gy);
        }
        ctx.stroke();
      }

      // Advance positions
      if (dtSec > 0) {
        for (const node of nodes) {
          node.x += node.vx * dtSec;
          node.y += node.vy * dtSec;
          // Gentle wave drift for organic depth
          node.x += Math.sin(timeSec * 0.45 + node.phase) * 0.08 * node.depth;
          node.y += Math.cos(timeSec * 0.38 + node.phase) * 0.08 * node.depth;

          if (node.x < -12) node.x = width + 12;
          else if (node.x > width + 12) node.x = -12;
          if (node.y < -12) node.y = height + 12;
          else if (node.y > height + 12) node.y = -12;
        }
      }

      // Collect edges & render connecting lines
      const maxEdgesForPulses: Array<[number, number]> = [];
      const lineAlphaScale = isHero ? 0.42 : 0.14;

      ctx.lineWidth = isHero ? 0.95 : 0.7;
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < linkDist * linkDist) {
            const dist = Math.sqrt(distSq);
            const strength = 1 - dist / linkDist;
            const depthWeight = (a.depth + b.depth) * 0.5;
            const alpha = strength * depthWeight * lineAlphaScale;
            ctx.strokeStyle =
              i % 3 === 0
                ? `rgba(0, 246, 197, ${alpha.toFixed(3)})`
                : `rgba(0, 191, 165, ${alpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();

            if (isHero && strength > 0.35 && maxEdgesForPulses.length < 48) {
              maxEdgesForPulses.push([i, j]);
            }
          }
        }
      }

      // Spawn subtle traveling light pulses along edges (hero prominently, global occasionally)
      const pulseTargetCount = isHero ? 14 : 4;
      if (!reducedMotion && pulses.length < pulseTargetCount && Math.random() < (isHero ? 0.18 : 0.04)) {
        if (maxEdgesForPulses.length > 0) {
          const pick = maxEdgesForPulses[Math.floor(Math.random() * maxEdgesForPulses.length)];
          pulses.push({
            from: pick[0],
            to: pick[1],
            progress: 0,
            speed: 0.42 + Math.random() * 0.45,
          });
        } else if (nodes.length >= 2) {
          const i = Math.floor(Math.random() * nodes.length);
          const j = (i + 1) % nodes.length;
          const dx = nodes[i].x - nodes[j].x;
          const dy = nodes[i].y - nodes[j].y;
          if (dx * dx + dy * dy < linkDist * linkDist * 1.4) {
            pulses.push({ from: i, to: j, progress: 0, speed: 0.35 + Math.random() * 0.25 });
          }
        }
      }

      // Render pulses
      for (let pIdx = pulses.length - 1; pIdx >= 0; pIdx--) {
        const p = pulses[pIdx];
        p.progress += p.speed * dtSec;
        if (p.progress >= 1 || !nodes[p.from] || !nodes[p.to]) {
          pulses.splice(pIdx, 1);
          continue;
        }
        const a = nodes[p.from];
        const b = nodes[p.to];
        const px = a.x + (b.x - a.x) * p.progress;
        const py = a.y + (b.y - a.y) * p.progress;
        const fade = Math.sin(p.progress * Math.PI);
        const pulseAlpha = fade * (isHero ? 0.9 : 0.28);
        const grad = ctx.createRadialGradient(px, py, 0, px, py, isHero ? 8 : 5);
        grad.addColorStop(0, `rgba(245, 250, 252, ${pulseAlpha.toFixed(3)})`);
        grad.addColorStop(0.35, `rgba(0, 246, 197, ${(pulseAlpha * 0.85).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(0, 246, 197, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(px, py, isHero ? 8 : 5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Render glowing particles / nodes
      const nodeAlphaScale = isHero ? 0.88 : 0.22;
      for (const node of nodes) {
        const twinkle = reducedMotion ? 1 : 0.78 + 0.22 * Math.sin(timeSec * 1.6 + node.phase);
        const alpha = node.depth * twinkle * nodeAlphaScale;
        const glowRadius = node.radius * (isHero ? 4.2 : 3.0);

        const grad = ctx.createRadialGradient(node.x, node.y, 0, node.x, node.y, glowRadius);
        grad.addColorStop(0, `rgba(0, 246, 197, ${(alpha * 0.65).toFixed(3)})`);
        grad.addColorStop(0.5, `rgba(0, 191, 165, ${(alpha * 0.2).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(0, 246, 197, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(node.x, node.y, glowRadius, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = `rgba(245, 250, 252, ${(alpha * 0.85).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(node.x, node.y, Math.max(0.9, node.radius * 0.55), 0, Math.PI * 2);
        ctx.fill();
      }
    };

    buildScene();
    drawFrame(0, 0);

    let resizeTimer = 0;
    const onResize = () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        buildScene();
        if (reducedMotion) drawFrame(0, 0);
      }, 150);
    };
    window.addEventListener('resize', onResize);

    const loop = (nowMs: number) => {
      const rawDt = lastTime ? Math.min(0.05, (nowMs - lastTime) / 1000) : 0.016;
      const dtSec = rawDt * speedFactor;
      lastTime = nowMs;
      drawFrame((nowMs / 1000) * speedFactor, dtSec);
      rafId = window.requestAnimationFrame(loop);
    };

    const onVisibility = () => {
      if (document.hidden) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      } else if (!reducedMotion && !rafId) {
        lastTime = 0;
        rafId = window.requestAnimationFrame(loop);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    if (!reducedMotion) {
      rafId = window.requestAnimationFrame(loop);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(resizeTimer);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [variant, enableMovement, animationSpeed]);

  const baseClass =
    variant === 'hero'
      ? 'pointer-events-none absolute inset-0 w-full h-full'
      : 'pointer-events-none fixed inset-0 w-full h-full z-0';

  const clampedOpacity = Math.max(0, Math.min(1, opacity));

  return (
    <canvas
      ref={canvasRef}
      data-gd-network="true"
      aria-hidden="true"
      className={`${baseClass} ${className}`}
      style={clampedOpacity !== 1 ? { opacity: clampedOpacity } : undefined}
    />
  );
}
