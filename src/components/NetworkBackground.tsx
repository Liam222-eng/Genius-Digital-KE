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
  radius: number;
  depth: number; // 0.45 (far) .. 1.0 (near)
}

/**
 * Deterministic PRNG so the static Midnight Ocean network renders identically
 * on every resize/reload with balanced visual rhythm and zero jitter.
 */
function createSeededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/**
 * Subtle Midnight Ocean (#091929) digital network pattern designed for crisp
 * white (#FFFFFF) backgrounds.
 * - `variant="hero"`: clean, clearly visible geometric mesh behind the homepage hero.
 * - `variant="global"`: lighter background lattice mounted behind inner pages.
 * Renders statically (no shaking, pulsing, or neon colors) for zero distraction
 * and optimal performance on slow connections.
 */
export function NetworkBackground({
  variant = 'global',
  className = '',
  opacity = 1,
}: NetworkBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const isHero = variant === 'hero';

    const drawScene = () => {
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(1, Math.floor(rect.width || window.innerWidth));
      const height = Math.max(1, Math.floor(rect.height || window.innerHeight));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const rand = createSeededRandom(isHero ? 20260417 : 20260929);

      const area = width * height;
      const densityDivisor = isHero ? 18500 : 32000;
      const minNodes = isHero ? 36 : 24;
      const maxNodes = isHero ? 78 : 50;
      const count = Math.max(minNodes, Math.min(maxNodes, Math.round(area / densityDivisor)));

      const cols = Math.ceil(Math.sqrt(count * (width / height)));
      const rows = Math.ceil(count / cols);

      const nodes: NetworkNode[] = Array.from({ length: count }, (_, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const cx = (col + 0.5) / Math.max(1, cols);
        const cy = (row + 0.5) / Math.max(1, rows);
        const jitterX = (rand() - 0.5) * (0.72 / Math.max(1, cols));
        const jitterY = (rand() - 0.5) * (0.72 / Math.max(1, rows));
        const depth = 0.45 + rand() * 0.55;

        return {
          x: Math.min(width - 10, Math.max(10, (cx + jitterX) * width)),
          y: Math.min(height - 10, Math.max(10, (cy + jitterY) * height)),
          radius: (isHero ? 1.5 : 1.15) + depth * (isHero ? 1.6 : 1.1),
          depth,
        };
      });

      const linkDist = isHero
        ? Math.min(210, Math.max(130, width * 0.145))
        : Math.min(185, Math.max(120, width * 0.13));

      // Subtle architectural grid lines in hero mode (soft teal refraction)
      if (isHero) {
        const gridSpacing = 96;
        ctx.strokeStyle = 'rgba(0, 246, 197, 0.045)';
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        for (let gx = gridSpacing / 2; gx < width; gx += gridSpacing) {
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx, height);
        }
        for (let gy = gridSpacing / 2; gy < height; gy += gridSpacing) {
          ctx.moveTo(0, gy);
          ctx.lineTo(width, gy);
        }
        ctx.stroke();
      }

      // Connecting lines — translucent aqua/teal refraction on Midnight Ocean
      const lineAlphaScale = isHero ? 0.16 : 0.08;
      ctx.lineWidth = isHero ? 0.8 : 0.6;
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
            const alpha = Math.max(0.015, strength * depthWeight * lineAlphaScale);
            ctx.strokeStyle = `rgba(0, 246, 197, ${alpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }

      // Nodes & outer anchor rings — subtle ice/mint highlights
      const nodeAlphaScale = isHero ? 0.34 : 0.16;
      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i];
        const alpha = node.depth * nodeAlphaScale;

        // Subtle crisp outer ring on select anchor nodes in hero mode
        if (isHero && i % 5 === 0) {
          ctx.strokeStyle = `rgba(0, 246, 197, ${(alpha * 0.48).toFixed(3)})`;
          ctx.lineWidth = 0.75;
          ctx.beginPath();
          ctx.arc(node.x, node.y, node.radius + 3.2, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Translucent mint/ice node point
        ctx.fillStyle = i % 3 === 0
          ? `rgba(0, 246, 197, ${(alpha * 0.92).toFixed(3)})`
          : `rgba(215, 245, 250, ${(alpha * 0.72).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    drawScene();

    let resizeTimer = 0;
    const onResize = () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(drawScene, 150);
    };
    window.addEventListener('resize', onResize);

    return () => {
      window.clearTimeout(resizeTimer);
      window.removeEventListener('resize', onResize);
    };
  }, [variant]);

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
