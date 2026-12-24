import * as THREE from 'three';

export interface BrushedMetalSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function configureTexture(
  tex: THREE.CanvasTexture,
  maxAnisotropy: number,
  isColor: boolean,
): THREE.CanvasTexture {
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates subtle bead-blasted / brushed anodized aluminum maps for the
 * laptop unibody shell, lid, and hinge.
 */
export function createBrushedMetalTextures(maxAnisotropy: number): BrushedMetalSet {
  const size = 512;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  // Base dark space-slate anodized aluminum (subtle cool blue-titanium undertone)
  cCtx.fillStyle = '#2B3A47';
  cCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#4B4B4B'; // ~0.29 roughness multiplier base
  rCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Subtle horizontal brushed streaks
  for (let y = 0; y < size; y++) {
    const wave = Math.sin(y * 0.41) * 0.5 + Math.cos(y * 1.37) * 0.5;
    const jitter = (Math.random() - 0.5) * 2;
    const delta = Math.round(wave * 3 + jitter * 4);

    const cr = Math.min(255, Math.max(0, 43 + delta));
    const cg = Math.min(255, Math.max(0, 58 + delta));
    const cb = Math.min(255, Math.max(0, 71 + delta));
    cCtx.fillStyle = `rgb(${cr},${cg},${cb})`;
    cCtx.fillRect(0, y, size, 1);

    const rv = Math.min(255, Math.max(0, 74 + Math.round(jitter * 9)));
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(0, y, size, 1);

    const bv = Math.min(255, Math.max(0, 128 + Math.round(jitter * 14)));
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(0, y, size, 1);
  }

  // Fine anodized micro-grain speckles
  for (let i = 0; i < 9000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const a = Math.random() * 0.055;
    cCtx.fillStyle = Math.random() > 0.5 ? `rgba(180,210,225,${a})` : `rgba(8,14,22,${a})`;
    cCtx.fillRect(x, y, 1.5, 1.5);
  }

  const map = configureTexture(new THREE.CanvasTexture(colorCanvas), maxAnisotropy, true);
  const roughnessMap = configureTexture(new THREE.CanvasTexture(roughCanvas), maxAnisotropy, false);
  const bumpMap = configureTexture(new THREE.CanvasTexture(bumpCanvas), maxAnisotropy, false);

  for (const t of [map, roughnessMap, bumpMap]) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 2);
  }

  return { map, roughnessMap, bumpMap };
}

/**
 * Generates precision micro-perforated speaker grille pattern flanking the keyboard.
 */
export function createSpeakerGrilleTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 128;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#202D38';
  ctx.fillRect(0, 0, w, h);

  const cols = 10;
  const rows = 58;
  const padX = 18;
  const padY = 16;
  const stepX = (w - padX * 2) / (cols - 1);
  const stepY = (h - padY * 2) / (rows - 1);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const offsetX = r % 2 === 0 ? 0 : stepX * 0.48;
      const x = padX + c * stepX + offsetX;
      const y = padY + r * stepY;
      if (x > w - 10) continue;
      ctx.fillStyle = '#060C12';
      ctx.beginPath();
      ctx.arc(x, y, 2.0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return configureTexture(new THREE.CanvasTexture(canvas), maxAnisotropy, true);
}

/**
 * Generates a high-detail keyboard deck legend texture (color + subtle emissive backlight)
 * matching a full modern laptop ANSI layout.
 */
export function createKeyboardLegendTexture(
  maxAnisotropy: number,
  keyLabel: string,
  opts?: { align?: 'center' | 'left' | 'right'; isTouchId?: boolean; isSpace?: boolean; fontScale?: number },
): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const w = opts?.isSpace ? 256 : 128;
  const h = 128;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = w;
  colorCanvas.height = h;
  const cCtx = colorCanvas.getContext('2d')!;

  const emCanvas = document.createElement('canvas');
  emCanvas.width = w;
  emCanvas.height = h;
  const eCtx = emCanvas.getContext('2d')!;

  // Matte obsidian PBT-style keycap surface
  cCtx.fillStyle = '#121820';
  cCtx.fillRect(0, 0, w, h);

  // Subtle rim highlight on keycap face
  const grad = cCtx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#1D2733');
  grad.addColorStop(1, '#0F151C');
  roundRect(cCtx, 6, 6, w - 12, h - 12, 14);
  cCtx.fillStyle = grad;
  cCtx.fill();

  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);

  if (opts?.isTouchId) {
    // Precision recessed biometric Touch ID ring
    cCtx.strokeStyle = '#334857';
    cCtx.lineWidth = 4;
    cCtx.beginPath();
    cCtx.arc(w / 2, h / 2, 34, 0, Math.PI * 2);
    cCtx.stroke();

    eCtx.strokeStyle = 'rgba(0, 246, 213, 0.35)';
    eCtx.lineWidth = 2.5;
    eCtx.beginPath();
    eCtx.arc(w / 2, h / 2, 34, 0, Math.PI * 2);
    eCtx.stroke();
  } else if (keyLabel) {
    const scale = opts?.fontScale ?? 1;
    const isMulti = keyLabel.length > 1;
    const fontSize = Math.round((isMulti ? 22 : 40) * scale);
    cCtx.font = `500 ${fontSize}px "Space Grotesk", system-ui, sans-serif`;
    eCtx.font = cCtx.font;

    cCtx.fillStyle = '#C9DCE6';
    eCtx.fillStyle = '#9EFBF0'; // soft backlit white-cyan legend glow

    cCtx.textBaseline = 'middle';
    eCtx.textBaseline = 'middle';

    let tx = w / 2;
    if (opts?.align === 'left') {
      cCtx.textAlign = 'left';
      eCtx.textAlign = 'left';
      tx = 18;
    } else if (opts?.align === 'right') {
      cCtx.textAlign = 'right';
      eCtx.textAlign = 'right';
      tx = w - 18;
    } else {
      cCtx.textAlign = 'center';
      eCtx.textAlign = 'center';
    }

    const ty = isMulti ? h * 0.62 : h * 0.52;
    cCtx.fillText(keyLabel, tx, ty);
    eCtx.fillText(keyLabel, tx, ty);
  }

  return {
    map: configureTexture(new THREE.CanvasTexture(colorCanvas), maxAnisotropy, true),
    emissiveMap: configureTexture(new THREE.CanvasTexture(emCanvas), maxAnisotropy, true),
  };
}

/**
 * Generates a soft radial shadow + subtle Electric Cyan floor reflection
 * beneath the floating laptop.
 */
export function createContactShadowTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, w, h);

  ctx.save();
  ctx.scale(1, 0.5);
  // Subtle dark contact core shadow
  const darkGrad = ctx.createRadialGradient(w / 2, h, 24, w / 2, h, 220);
  darkGrad.addColorStop(0, 'rgba(2, 8, 15, 0.72)');
  darkGrad.addColorStop(0.5, 'rgba(4, 14, 24, 0.34)');
  darkGrad.addColorStop(1, 'rgba(4, 14, 24, 0)');
  ctx.fillStyle = darkGrad;
  ctx.beginPath();
  ctx.arc(w / 2, h, 220, 0, Math.PI * 2);
  ctx.fill();

  // Soft Electric Cyan glow pool cast beneath the laptop edges
  const cyanGrad = ctx.createRadialGradient(w / 2, h, 10, w / 2, h, 245);
  cyanGrad.addColorStop(0, 'rgba(0, 246, 213, 0.30)');
  cyanGrad.addColorStop(0.45, 'rgba(0, 191, 165, 0.14)');
  cyanGrad.addColorStop(1, 'rgba(0, 191, 165, 0)');
  ctx.fillStyle = cyanGrad;
  ctx.beginPath();
  ctx.arc(w / 2, h, 245, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  return configureTexture(new THREE.CanvasTexture(canvas), maxAnisotropy, true);
}

/**
 * Subtle studio diagonal softbox glare texture layered on top of the glass display.
 */
export function createScreenGlareTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 1024;
  const h = 640;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, w, h);

  // Primary diagonal studio softbox reflection
  const g1 = ctx.createLinearGradient(0, 0, w * 0.72, h * 0.85);
  g1.addColorStop(0, 'rgba(220, 248, 255, 0.24)');
  g1.addColorStop(0.28, 'rgba(200, 240, 252, 0.08)');
  g1.addColorStop(0.5, 'rgba(255, 255, 255, 0.0)');
  g1.addColorStop(1, 'rgba(0, 246, 213, 0.05)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, w, h);

  // Thin crisp sheen ribbon across upper-left quadrant
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(w * 0.08, 0);
  ctx.lineTo(w * 0.34, 0);
  ctx.lineTo(w * 0.12, h);
  ctx.lineTo(-w * 0.06, h);
  ctx.closePath();
  const ribbon = ctx.createLinearGradient(0, 0, w * 0.28, h);
  ribbon.addColorStop(0, 'rgba(245, 252, 255, 0.15)');
  ribbon.addColorStop(0.6, 'rgba(245, 252, 255, 0.03)');
  ribbon.addColorStop(1, 'rgba(245, 252, 255, 0)');
  ctx.fillStyle = ribbon;
  ctx.fill();
  ctx.restore();

  return configureTexture(new THREE.CanvasTexture(canvas), maxAnisotropy, true);
}

/**
 * Renders the razor-sharp Genius Digital Business Dashboard directly onto a
 * 1600×1000 (16:10) CanvasTexture using the exact brand identity & typography.
 * All figures are explicitly marked as demonstration data.
 */
export function drawDashboardCanvas(
  canvas: HTMLCanvasElement,
  logoImg?: HTMLImageElement | null,
) {
  const W = 1600;
  const H = 1000;
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const fontDisplay = '"Space Grotesk", system-ui, -apple-system, sans-serif';
  const fontMono = '"IBM Plex Mono", ui-monospace, monospace';

  // Background deep navy canvas
  ctx.fillStyle = '#061421';
  ctx.fillRect(0, 0, W, H);

  // Subtle ambient radial glows matching Genius Digital hero palette
  const topGlow = ctx.createRadialGradient(1320, 120, 20, 1320, 120, 620);
  topGlow.addColorStop(0, 'rgba(0, 246, 213, 0.13)');
  topGlow.addColorStop(0.55, 'rgba(0, 191, 165, 0.05)');
  topGlow.addColorStop(1, 'rgba(6, 20, 33, 0)');
  ctx.fillStyle = topGlow;
  ctx.fillRect(0, 0, W, H);

  const botGlow = ctx.createRadialGradient(240, 880, 20, 240, 880, 520);
  botGlow.addColorStop(0, 'rgba(0, 191, 165, 0.09)');
  botGlow.addColorStop(1, 'rgba(6, 20, 33, 0)');
  ctx.fillStyle = botGlow;
  ctx.fillRect(0, 0, W, H);

  // Faint background network lines inside dashboard
  ctx.save();
  ctx.strokeStyle = 'rgba(0, 246, 213, 0.06)';
  ctx.lineWidth = 1;
  const bgPts: Array<[number, number]> = [
    [100, 140], [320, 90], [580, 180], [920, 100], [1220, 190], [1480, 130],
    [1420, 460], [1510, 740], [1260, 900],
  ];
  for (let i = 0; i < bgPts.length - 1; i++) {
    ctx.beginPath();
    ctx.moveTo(bgPts[i][0], bgPts[i][1]);
    ctx.lineTo(bgPts[i + 1][0], bgPts[i + 1][1]);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(0, 246, 213, 0.16)';
  for (const [x, y] of bgPts) {
    ctx.beginPath();
    ctx.arc(x, y, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // ---- TOP NAVIGATION BAR ----
  const navH = 82;
  ctx.fillStyle = '#091929';
  ctx.fillRect(0, 0, W, navH);
  ctx.fillStyle = '#1B3B49';
  ctx.fillRect(0, navH - 1, W, 1);

  // Genius Digital Logo (left)
  if (logoImg && logoImg.complete && logoImg.naturalWidth > 0) {
    const targetH = 38;
    const ratio = logoImg.naturalWidth / logoImg.naturalHeight;
    const targetW = targetH * ratio;
    ctx.drawImage(logoImg, 44, (navH - targetH) / 2, targetW, targetH);
  } else {
    ctx.font = `700 26px ${fontDisplay}`;
    ctx.fillStyle = '#F5FAFC';
    ctx.textBaseline = 'middle';
    ctx.fillText('GENIUS', 44, navH / 2);
    const gw = ctx.measureText('GENIUS ').width;
    ctx.fillStyle = '#00F6D5';
    ctx.fillText('DIGITAL', 44 + gw, navH / 2);
  }

  // Primary nav items
  const navLinks = ['Overview', 'Projects', 'Quotes', 'Invoices', 'Clients'];
  ctx.font = `500 18px ${fontDisplay}`;
  ctx.textBaseline = 'middle';
  let navX = 430;
  navLinks.forEach((label, idx) => {
    const isActive = idx === 0;
    ctx.fillStyle = isActive ? '#00F6D5' : '#A8BBC5';
    ctx.fillText(label, navX, navH / 2);
    const lw = ctx.measureText(label).width;
    if (isActive) {
      ctx.fillStyle = '#00F6D5';
      ctx.fillRect(navX, navH - 3, lw, 3);
    }
    navX += lw + 44;
  });

  // Right nav actions: Clear demo label + Request Quote button
  ctx.font = `500 14px ${fontMono}`;
  ctx.fillStyle = '#A8BBC5';
  ctx.textAlign = 'right';
  ctx.fillText('DEMONSTRATION DATA', 1358, navH / 2);

  roundRect(ctx, 1384, 21, 172, 40, 8);
  ctx.fillStyle = '#00F6D5';
  ctx.fill();
  ctx.font = `600 15px ${fontDisplay}`;
  ctx.fillStyle = '#061421';
  ctx.textAlign = 'center';
  ctx.fillText('New Quotation', 1470, navH / 2);
  ctx.textAlign = 'left';

  // ---- DASHBOARD HEADER ----
  const padX = 44;
  ctx.font = `700 30px ${fontDisplay}`;
  ctx.fillStyle = '#F5FAFC';
  ctx.textBaseline = 'top';
  ctx.fillText('Business Operations Overview', padX, 106);

  ctx.font = `400 16px ${fontDisplay}`;
  ctx.fillStyle = '#A8BBC5';
  ctx.fillText(
    'Nairobi Studio · Illustrative sample dashboard preview (not live company performance)',
    padX,
    146,
  );

  // Subtle period label on right
  ctx.font = `500 15px ${fontMono}`;
  ctx.fillStyle = '#00F6D5';
  ctx.textAlign = 'right';
  ctx.fillText('Jul – Dec 2026 · Sample View', W - padX, 118);
  ctx.textAlign = 'left';

  // ---- 4 KPI SUMMARY CARDS ----
  const kpis = [
    {
      label: 'Revenue Overview (Sample)',
      value: 'KES 1,840,000',
      sub: '+18.4% vs prior half',
      accent: '#00F6D5',
    },
    {
      label: 'Projects Completed',
      value: '24',
      sub: 'Web, brand & UI systems',
      accent: '#00BFA5',
    },
    {
      label: 'Active Projects',
      value: '7',
      sub: '4 in design · 3 in build',
      accent: '#00F6D5',
    },
    {
      label: 'Pending Quotations',
      value: '5',
      sub: 'KES 412,500 est. value',
      accent: '#A8BBC5',
    },
  ];

  const kpiGap = 20;
  const kpiW = (W - padX * 2 - kpiGap * 3) / 4;
  const kpiY = 190;
  const kpiH = 126;

  kpis.forEach((k, i) => {
    const x = padX + i * (kpiW + kpiGap);
    roundRect(ctx, x, kpiY, kpiW, kpiH, 14);
    ctx.fillStyle = '#0E2433';
    ctx.fill();
    ctx.strokeStyle = i === 0 ? 'rgba(0, 246, 213, 0.48)' : '#1B3B49';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.font = `500 14px ${fontDisplay}`;
    ctx.fillStyle = '#A8BBC5';
    ctx.fillText(k.label, x + 22, kpiY + 22);

    ctx.font = `700 32px ${fontDisplay}`;
    ctx.fillStyle = '#F5FAFC';
    ctx.fillText(k.value, x + 22, kpiY + 50);

    ctx.font = `500 13px ${fontMono}`;
    ctx.fillStyle = k.accent;
    ctx.fillText(k.sub, x + 22, kpiY + 94);
  });

  // ---- MIDDLE ROW: ANALYTICS CHART (LEFT) + RECENT PROJECT ACTIVITY (RIGHT) ----
  const midY = 338;
  const midH = 334;
  const chartW = 980;
  const actX = padX + chartW + 22;
  const actW = W - padX - actX;

  // Chart panel
  roundRect(ctx, padX, midY, chartW, midH, 14);
  ctx.fillStyle = '#0E2433';
  ctx.fill();
  ctx.strokeStyle = '#1B3B49';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.font = `600 19px ${fontDisplay}`;
  ctx.fillStyle = '#F5FAFC';
  ctx.fillText('Revenue & Quotations Analytics', padX + 26, midY + 24);

  ctx.font = `400 13px ${fontMono}`;
  ctx.fillStyle = '#A8BBC5';
  ctx.fillText('Monthly sample figures (KES thousands)', padX + 26, midY + 50);

  // Legend
  ctx.fillStyle = '#00F6D5';
  ctx.fillRect(padX + chartW - 260, midY + 34, 16, 4);
  ctx.font = `500 13px ${fontDisplay}`;
  ctx.fillStyle = '#F5FAFC';
  ctx.fillText('Invoiced', padX + chartW - 236, midY + 27);

  ctx.fillStyle = 'rgba(0, 191, 165, 0.55)';
  ctx.fillRect(padX + chartW - 144, midY + 31, 14, 10);
  ctx.fillStyle = '#A8BBC5';
  ctx.fillText('Quoted', padX + chartW - 122, midY + 27);

  // Chart plot area
  const pLeft = padX + 74;
  const pRight = padX + chartW - 34;
  const pTop = midY + 92;
  const pBot = midY + midH - 46;
  const pW = pRight - pLeft;
  const pH = pBot - pTop;

  const yTicks = [0, 100, 200, 300, 400];
  ctx.font = `400 12px ${fontMono}`;
  yTicks.forEach((v) => {
    const yy = pBot - (v / 400) * pH;
    ctx.strokeStyle = 'rgba(168, 187, 197, 0.14)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.moveTo(pLeft, yy);
    ctx.lineTo(pRight, yy);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#7E98A6';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(v === 0 ? '0' : `${v}k`, pLeft - 14, yy);
  });
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  const months = ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const quotedData = [210, 265, 240, 310, 330, 390];
  const invoicedData = [175, 228, 215, 286, 308, 362];

  // Quoted bars
  months.forEach((m, i) => {
    const cx = pLeft + ((i + 0.5) / months.length) * pW;
    const bh = (quotedData[i] / 400) * pH;
    const bw = 38;
    roundRect(ctx, cx - bw / 2, pBot - bh, bw, bh, 5);
    ctx.fillStyle = 'rgba(0, 191, 165, 0.22)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(0, 191, 165, 0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.font = `500 13px ${fontDisplay}`;
    ctx.fillStyle = '#A8BBC5';
    ctx.textAlign = 'center';
    ctx.fillText(m, cx, pBot + 14);
  });
  ctx.textAlign = 'left';

  // Invoiced smooth area spline
  const pts = invoicedData.map((val, i) => ({
    x: pLeft + ((i + 0.5) / months.length) * pW,
    y: pBot - (val / 400) * pH,
  }));

  const drawSmoothPath = () => {
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 0; i < pts.length - 1; i++) {
      const midX = (pts[i].x + pts[i + 1].x) / 2;
      ctx.bezierCurveTo(midX, pts[i].y, midX, pts[i + 1].y, pts[i + 1].x, pts[i + 1].y);
    }
  };

  ctx.beginPath();
  drawSmoothPath();
  ctx.lineTo(pts[pts.length - 1].x, pBot);
  ctx.lineTo(pts[0].x, pBot);
  ctx.closePath();
  const areaGrad = ctx.createLinearGradient(0, pTop, 0, pBot);
  areaGrad.addColorStop(0, 'rgba(0, 246, 213, 0.32)');
  areaGrad.addColorStop(1, 'rgba(0, 246, 213, 0.0)');
  ctx.fillStyle = areaGrad;
  ctx.fill();

  ctx.beginPath();
  drawSmoothPath();
  ctx.strokeStyle = '#00F6D5';
  ctx.lineWidth = 3.5;
  ctx.stroke();

  // Glowing data nodes
  pts.forEach((p, idx) => {
    ctx.beginPath();
    ctx.arc(p.x, p.y, idx === pts.length - 1 ? 8 : 5, 0, Math.PI * 2);
    ctx.fillStyle = '#061421';
    ctx.fill();
    ctx.strokeStyle = '#00F6D5';
    ctx.lineWidth = 3;
    ctx.stroke();
  });

  // Clean tooltip callout for final point
  const lastPt = pts[pts.length - 1];
  roundRect(ctx, lastPt.x - 118, lastPt.y - 46, 114, 34, 7);
  ctx.fillStyle = '#143645';
  ctx.fill();
  ctx.strokeStyle = 'rgba(0, 246, 213, 0.65)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.font = `600 13px ${fontMono}`;
  ctx.fillStyle = '#F5FAFC';
  ctx.textAlign = 'center';
  ctx.fillText('Dec · 362k', lastPt.x - 61, lastPt.y - 36);
  ctx.textAlign = 'left';

  // ---- RIGHT PANEL: RECENT PROJECT ACTIVITY ----
  roundRect(ctx, actX, midY, actW, midH, 14);
  ctx.fillStyle = '#0E2433';
  ctx.fill();
  ctx.strokeStyle = '#1B3B49';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.font = `600 19px ${fontDisplay}`;
  ctx.fillStyle = '#F5FAFC';
  ctx.fillText('Recent Project Activity', actX + 24, midY + 24);

  const activities = [
    { project: 'Kilimani Bistro Web', note: 'Homepage layout approved', time: '14m ago', tag: 'Approved' },
    { project: 'Amani Clinic Portal', note: 'Mobile QA checks passed', time: '2h ago', tag: 'QA Done' },
    { project: 'Grace Chapel Brand', note: 'A4 brand PDF delivered', time: '5h ago', tag: 'Sent' },
    { project: 'Horizon Logistics', note: 'Revised quote requested', time: '1d ago', tag: 'Review' },
  ];

  activities.forEach((item, idx) => {
    const ry = midY + 76 + idx * 62;
    if (idx > 0) {
      ctx.fillStyle = '#1B3B49';
      ctx.fillRect(actX + 24, ry - 10, actW - 48, 1);
    }

    ctx.font = `600 15px ${fontDisplay}`;
    ctx.fillStyle = '#F5FAFC';
    ctx.fillText(item.project, actX + 24, ry + 2);

    ctx.font = `400 13.5px ${fontDisplay}`;
    ctx.fillStyle = '#A8BBC5';
    ctx.fillText(item.note, actX + 24, ry + 24);

    ctx.font = `500 12px ${fontMono}`;
    ctx.fillStyle = idx === 0 ? '#00F6D5' : '#00BFA5';
    ctx.textAlign = 'right';
    ctx.fillText(item.tag, actX + actW - 24, ry + 3);
    ctx.fillStyle = '#7E98A6';
    ctx.fillText(item.time, actX + actW - 24, ry + 24);
    ctx.textAlign = 'left';
  });

  // ---- BOTTOM PANEL: RECENT TRANSACTIONS ----
  const txY = 694;
  const txH = 246;
  roundRect(ctx, padX, txY, W - padX * 2, txH, 14);
  ctx.fillStyle = '#0E2433';
  ctx.fill();
  ctx.strokeStyle = '#1B3B49';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.font = `600 19px ${fontDisplay}`;
  ctx.fillStyle = '#F5FAFC';
  ctx.fillText('Recent Transactions', padX + 26, txY + 20);

  ctx.font = `400 13px ${fontMono}`;
  ctx.fillStyle = '#7E98A6';
  ctx.textAlign = 'right';
  ctx.fillText('Sample KES records for display', W - padX - 26, txY + 24);
  ctx.textAlign = 'left';

  // Table header
  const colX = {
    ref: padX + 26,
    client: padX + 210,
    service: padX + 580,
    date: padX + 960,
    amount: padX + 1230,
    status: W - padX - 26,
  };

  ctx.font = `500 12px ${fontMono}`;
  ctx.fillStyle = '#7E98A6';
  const hdrY = txY + 56;
  ctx.fillText('REFERENCE', colX.ref, hdrY);
  ctx.fillText('CLIENT', colX.client, hdrY);
  ctx.fillText('SERVICE', colX.service, hdrY);
  ctx.fillText('DATE', colX.date, hdrY);
  ctx.textAlign = 'right';
  ctx.fillText('AMOUNT (KES)', colX.amount, hdrY);
  ctx.fillText('STATUS', colX.status, hdrY);
  ctx.textAlign = 'left';

  ctx.fillStyle = '#1B3B49';
  ctx.fillRect(padX + 26, hdrY + 22, W - padX * 2 - 52, 1);

  const txRows = [
    { ref: 'INV-2041', client: 'Kilimani Bistro', service: 'Website Design & Build', date: '18 Dec 2026', amount: '145,000', status: 'Paid', color: '#00F6D5' },
    { ref: 'INV-2040', client: 'Amani Health Clinic', service: 'UI/UX & Client Portal', date: '12 Dec 2026', amount: '92,000', status: 'Paid', color: '#00F6D5' },
    { ref: 'INV-2039', client: 'Horizon Logistics', service: 'Brand Identity System', date: '04 Dec 2026', amount: '210,000', status: 'Partial', color: '#F59E0B' },
    { ref: 'QT-1182', client: 'Grace Chapel Nairobi', service: 'Event Graphics & Print', date: '01 Dec 2026', amount: '68,500', status: 'Pending', color: '#A8BBC5' },
  ];

  txRows.forEach((row, idx) => {
    const ry = hdrY + 34 + idx * 38;
    if (idx > 0) {
      ctx.fillStyle = 'rgba(27, 59, 73, 0.55)';
      ctx.fillRect(padX + 26, ry - 9, W - padX * 2 - 52, 1);
    }

    ctx.font = `500 14.5px ${fontMono}`;
    ctx.fillStyle = '#00F6D5';
    ctx.fillText(row.ref, colX.ref, ry);

    ctx.font = `500 15px ${fontDisplay}`;
    ctx.fillStyle = '#F5FAFC';
    ctx.fillText(row.client, colX.client, ry);

    ctx.font = `400 14.5px ${fontDisplay}`;
    ctx.fillStyle = '#A8BBC5';
    ctx.fillText(row.service, colX.service, ry);

    ctx.font = `400 13.5px ${fontMono}`;
    ctx.fillStyle = '#7E98A6';
    ctx.fillText(row.date, colX.date, ry);

    ctx.font = `600 15px ${fontMono}`;
    ctx.fillStyle = '#F5FAFC';
    ctx.textAlign = 'right';
    ctx.fillText(row.amount, colX.amount, ry);

    ctx.font = `600 13.5px ${fontDisplay}`;
    ctx.fillStyle = row.color;
    ctx.fillText(row.status, colX.status, ry);
    ctx.textAlign = 'left';
  });

  // Subtle bottom disclaimer
  ctx.font = `400 12.5px ${fontDisplay}`;
  ctx.fillStyle = '#6B8594';
  ctx.textAlign = 'center';
  ctx.fillText(
    'Genius Digital Nairobi · Demonstration interface showing sample figures only — live data is managed inside the authenticated Admin Portal.',
    W / 2,
    964,
  );
  ctx.textAlign = 'left';
}
