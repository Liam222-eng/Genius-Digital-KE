import React, { useRef, useState } from 'react';
import {
  ArrowRight,
  Compass,
  Globe,
  Headphones,
  Layers,
  LayoutGrid,
  Leaf,
  Mail,
  Palette,
  Phone,
  ShieldCheck,
} from 'lucide-react';
import { OFFICIAL_LOGO_WHITE_URL } from './BrandMark';
import { CmsImage } from './CmsImage';

interface HeroDeviceStageProps {
  laptopImageUrl?: string;
  phoneImageUrl?: string;
  businessName?: string;
  email?: string;
  whatsappDisplay?: string;
  location?: string;
  enableFloating?: boolean;
  animationSpeed?: 'slow' | 'normal' | 'fast';
  enableMovement?: boolean;
  enableGlows?: boolean;
}

function GlassChevronMark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 96 96" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="gdGlassChevTop" x1="16" y1="12" x2="72" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F4F7FA" stopOpacity="0.92" />
          <stop offset="45%" stopColor="#00F6C5" stopOpacity="0.72" />
          <stop offset="100%" stopColor="#00BFA5" stopOpacity="0.45" />
        </linearGradient>
        <linearGradient id="gdGlassChevBase" x1="14" y1="36" x2="82" y2="86" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#00F6C5" stopOpacity="0.88" />
          <stop offset="55%" stopColor="#00BFA5" stopOpacity="0.52" />
          <stop offset="100%" stopColor="#0F2532" stopOpacity="0.82" />
        </linearGradient>
      </defs>
      {/* Sculpted upper glass diamond */}
      <rect
        x="34"
        y="12"
        width="28"
        height="28"
        rx="9"
        transform="rotate(45 48 26)"
        fill="url(#gdGlassChevTop)"
        stroke="#F4F7FA"
        strokeOpacity="0.65"
        strokeWidth="1.5"
      />
      {/* Sculpted lower glass V-chevron */}
      <path
        d="M16 40C16 34.477 20.477 30 26 30H29.5C32.2 30 34.8 31.1 36.7 33L48 44.3L59.3 33C61.2 31.1 63.8 30 66.5 30H70C75.523 30 80 34.477 80 40V46.5C80 51.8 77.9 56.9 74.1 60.6L55.1 79.6C51.2 83.5 44.8 83.5 40.9 79.6L21.9 60.6C18.1 56.9 16 51.8 16 46.5V40Z"
        fill="url(#gdGlassChevBase)"
        stroke="#F4F7FA"
        strokeOpacity="0.62"
        strokeWidth="1.6"
      />
    </svg>
  );
}

function GlassQrMatrix({ className = '' }: { className?: string }) {
  const dots: Array<[number, number]> = [
    // top-left finder inner
    [2, 2], [3, 2], [2, 3], [3, 3],
    // top-right finder inner
    [9, 2], [10, 2], [9, 3], [10, 3],
    // bottom-left finder inner
    [2, 9], [3, 9], [2, 10], [3, 10],
    // data modules
    [6, 1], [6, 3], [6, 5], [1, 6], [3, 6], [5, 6], [7, 6], [9, 6], [11, 6],
    [6, 7], [8, 7], [10, 7], [11, 8], [7, 9], [9, 9], [6, 10], [8, 10], [10, 10],
    [11, 10], [6, 11], [9, 11], [11, 11], [8, 1], [8, 3], [8, 5], [5, 2], [5, 4],
  ];

  return (
    <svg viewBox="0 0 14 14" className={className} fill="none" aria-hidden="true">
      {/* Three crisp QR corner finders */}
      <rect x="0.8" y="0.8" width="4.4" height="4.4" rx="0.8" stroke="#091929" strokeWidth="1" />
      <rect x="8.8" y="0.8" width="4.4" height="4.4" rx="0.8" stroke="#091929" strokeWidth="1" />
      <rect x="0.8" y="8.8" width="4.4" height="4.4" rx="0.8" stroke="#091929" strokeWidth="1" />
      {dots.map(([x, y]) => (
        <rect
          key={`${x}-${y}`}
          x={x + 0.1}
          y={y + 0.1}
          width="0.95"
          height="0.95"
          rx="0.2"
          fill="#091929"
        />
      ))}
    </svg>
  );
}

/**
 * Layered frosted-glass 3D hero showcase modeled directly after the user's reference
 * composition: tall angled glass smartphone (left), wide glass tablet website display
 * (back-right) with stacked 3D glass emblem plates & stats bar, floating glass business
 * card (front-center) displaying real Genius Digital details, floating glass QR cube,
 * floating glass leaf disc, and glossy glass spheres.
 * Styled strictly in Genius Digital's official Midnight Ocean / Deep Teal / Electric Mint palette.
 */
export function HeroDeviceStage({
  laptopImageUrl,
  phoneImageUrl,
  businessName = 'Genius Digital',
  email = 'geniusdigitalcreatives@gmail.com',
  whatsappDisplay = '+254 790 774 787',
  location = 'Nairobi, Kenya',
  enableFloating = true,
  animationSpeed = 'normal',
  enableMovement = true,
  enableGlows = true,
}: HeroDeviceStageProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const floatSpeedClass =
    !enableFloating
      ? 'gd-float-paused'
      : animationSpeed === 'slow'
        ? 'gd-float-slow'
        : animationSpeed === 'fast'
          ? 'gd-float-fast'
          : '';

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!enableMovement) return;
    const el = stageRef.current;
    if (!el) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const rect = el.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
    const ny = (e.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
    setTilt({
      x: Math.max(-5, Math.min(5, ny * -8)),
      y: Math.max(-7, Math.min(7, nx * 10)),
    });
  };

  const handleLeave = () => {
    setTilt({ x: 0, y: 0 });
  };

  return (
    <div
      ref={stageRef}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      className={`relative w-full min-h-[360px] sm:min-h-[450px] lg:min-h-[500px] flex items-center justify-center select-none ${floatSpeedClass}`}
      role="img"
      aria-label="3D frosted glass tablet, smartphone, business card, and QR tile showcasing Genius Digital"
    >
      {/* Layered Electric Mint ambient aura behind the glass gadgets */}
      {enableGlows && (
        <div
          className="pointer-events-none absolute inset-0 rounded-full blur-3xl opacity-85"
          style={{
            background:
              'radial-gradient(ellipse at 56% 48%, rgba(0, 246, 197, 0.28) 0%, rgba(0, 191, 165, 0.16) 38%, transparent 74%)',
          }}
          aria-hidden="true"
        />
      )}

      {/* Interactive 3D Perspective Stage */}
      <div
        className="relative z-10 w-full max-w-[700px] h-[340px] sm:h-[420px] lg:h-[470px] transition-transform duration-300 ease-out"
        style={{
          transform: enableMovement
            ? `perspective(1800px) rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`
            : 'perspective(1800px)',
          transformStyle: 'preserve-3d',
        }}
      >
        {/* 1. Large Frosted-Glass Tablet / Desktop Display (Back-Right) */}
        <div className="gd-hero-laptop-float absolute top-[6%] sm:top-[5%] right-[1%] sm:right-[2%] w-[78%] sm:w-[75%] z-10">
          <div className="gd-frosted-device rounded-[18px] sm:rounded-[24px] p-[5px] sm:p-[7px]">
            <div className="rounded-[13px] sm:rounded-[18px] overflow-hidden aspect-[16/10] relative flex flex-col bg-[#0F2532]/85">
              {laptopImageUrl ? (
                <CmsImage
                  src={laptopImageUrl}
                  alt="Genius Digital desktop showcase"
                  className="w-full h-full object-cover"
                />
              ) : (
                <>
                  {/* Diagonal glass sheen overlay */}
                  <div
                    className="pointer-events-none absolute inset-0 z-10"
                    style={{
                      background:
                        'linear-gradient(125deg, rgba(244, 247, 250, 0.16) 0%, rgba(0, 246, 197, 0.08) 28%, transparent 56%, rgba(0, 191, 165, 0.18) 100%)',
                    }}
                    aria-hidden="true"
                  />

                  {/* Tablet Top Navigation Bar */}
                  <div className="relative z-20 px-3 sm:px-5 pt-2.5 sm:pt-3.5 pb-1.5 flex items-center justify-between gap-2">
                    <img
                      src={OFFICIAL_LOGO_WHITE_URL}
                      alt=""
                      className="h-3.5 sm:h-5 w-auto object-contain"
                      draggable={false}
                    />
                    <div className="hidden sm:flex items-center gap-3 text-[8px] lg:text-[9px] text-[#AABBC7]">
                      <span>Work</span>
                      <span>Services</span>
                      <span>About</span>
                      <span>Blog</span>
                      <span className="px-2.5 py-0.5 rounded-full border border-[#00F6C5]/45 text-[#F4F7FA] bg-[#091929]/45">
                        Contact Us
                      </span>
                    </div>
                  </div>

                  {/* Tablet Main Content Split */}
                  <div className="relative z-20 flex-1 px-3 sm:px-5 pt-1 sm:pt-2 pb-2 grid grid-cols-12 gap-2 items-center">
                    <div className="col-span-7 space-y-1.5 sm:space-y-2.5">
                      <p className="text-[11px] sm:text-[18px] lg:text-[21px] font-bold leading-[1.08] text-[#F4F7FA] tracking-tight">
                        Creative Solutions
                        <br />
                        for <span className="text-[#00F6C5]">Forward Thinkers</span>
                      </p>
                      <p className="text-[6.5px] sm:text-[8.5px] lg:text-[9.5px] text-[#AABBC7] leading-snug max-w-[210px]">
                        We combine strategy, design, and technology to build digital products that make an impact.
                      </p>
                      <div className="pt-0.5 sm:pt-1">
                        <span className="inline-flex items-center gap-1 px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-full bg-[#00BFA5] text-[#091929] text-[6.5px] sm:text-[8.5px] font-semibold shadow-[0_6px_16px_-6px_rgba(0,246,197,0.65)]">
                          Explore Our Work
                          <ArrowRight className="w-2.5 h-2.5" />
                        </span>
                      </div>
                    </div>

                    {/* Stacked 3D Translucent Glass Plates with Floating Emblem */}
                    <div className="col-span-5 relative flex items-center justify-center h-full min-h-[75px] sm:min-h-[125px]">
                      {/* Bottom plate */}
                      <div
                        className="absolute w-[62%] aspect-square rounded-[14px] sm:rounded-[20px] border border-[#00F6C5]/40"
                        style={{
                          transform: 'rotate(-24deg) skewX(8deg) translate(6px, 14px)',
                          background:
                            'linear-gradient(145deg, rgba(0, 246, 197, 0.25), rgba(15, 37, 50, 0.72))',
                          boxShadow: '0 14px 28px -10px rgba(0, 0, 0, 0.7)',
                        }}
                        aria-hidden="true"
                      />
                      {/* Middle plate */}
                      <div
                        className="absolute w-[62%] aspect-square rounded-[14px] sm:rounded-[20px] border border-[#00F6C5]/55"
                        style={{
                          transform: 'rotate(-24deg) skewX(8deg) translate(2px, 5px)',
                          background:
                            'linear-gradient(145deg, rgba(244, 247, 250, 0.16), rgba(0, 191, 165, 0.34))',
                          backdropFilter: 'blur(8px)',
                        }}
                        aria-hidden="true"
                      />
                      {/* Top plate with glass chevron mark */}
                      <div
                        className="relative w-[62%] aspect-square rounded-[14px] sm:rounded-[20px] border border-[#F4F7FA]/45 flex items-center justify-center"
                        style={{
                          transform: 'rotate(-24deg) skewX(8deg) translate(-3px, -5px)',
                          background:
                            'linear-gradient(145deg, rgba(0, 246, 197, 0.44), rgba(0, 191, 165, 0.22) 55%, rgba(9, 25, 41, 0.6))',
                          boxShadow:
                            'inset 0 1.5px 1px rgba(244, 247, 250, 0.5), 0 0 28px -6px rgba(0, 246, 197, 0.55)',
                          backdropFilter: 'blur(10px)',
                        }}
                      >
                        <GlassChevronMark className="w-[62%] h-[62%] rotate-[14deg]" />
                      </div>

                      {/* Tiny glass droplet above plates */}
                      <div
                        className="absolute -top-1 left-2 w-3.5 h-3.5 sm:w-5 sm:h-5 rounded-full gd-glass-orb gd-orb-drift-a"
                        aria-hidden="true"
                      />
                    </div>
                  </div>

                  {/* Tablet Bottom Translucent Stats Strip (truthful platform figures) */}
                  <div className="relative z-20 mx-3 sm:mx-5 mb-2.5 sm:mb-4 rounded-xl border border-[#00F6C5]/30 bg-[#091929]/55 backdrop-blur-md px-2.5 sm:px-4 py-1.5 sm:py-2.5 grid grid-cols-4 gap-1.5">
                    {[
                      { icon: Layers, value: '44+', label: 'Services' },
                      { icon: LayoutGrid, value: '4', label: 'Divisions' },
                      { icon: ShieldCheck, value: '100%', label: 'Custom' },
                      { icon: Headphones, value: 'Direct', label: 'Support' },
                    ].map((stat) => (
                      <div key={stat.label} className="flex items-center gap-1.5 min-w-0">
                        <span className="hidden sm:inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#00F6C5]/16 border border-[#00F6C5]/35 text-[#00F6C5] shrink-0">
                          <stat.icon className="w-3 h-3" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-[8px] sm:text-[11px] font-bold text-[#F4F7FA] leading-none tabular-nums">
                            {stat.value}
                          </p>
                          <p className="text-[5.5px] sm:text-[7px] text-[#AABBC7] truncate mt-0.5">
                            {stat.label}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Glossy sphere overlapping lower-middle of the tablet (just like reference) */}
          <div
            className="pointer-events-none absolute -bottom-2 right-[26%] w-10 h-10 sm:w-16 sm:h-16 rounded-full gd-glass-orb gd-orb-drift-b z-30"
            aria-hidden="true"
          >
            <div className="w-3 h-3 sm:w-4 sm:h-4 rounded-full bg-[#F4F7FA]/75 blur-[1px] absolute top-2 left-2.5" />
          </div>

          {/* Large glossy sphere on bottom-right edge of tablet */}
          <div
            className="pointer-events-none absolute -bottom-5 -right-3 sm:-right-5 w-11 h-11 sm:w-16 sm:h-16 rounded-full gd-glass-orb gd-orb-drift-a z-30"
            aria-hidden="true"
          >
            <div className="w-3 h-3 sm:w-4 sm:h-4 rounded-full bg-[#F4F7FA]/80 blur-[1px] absolute top-2 left-2.5" />
          </div>
        </div>

        {/* 2. Tall Frosted-Glass Smartphone (Front-Left) */}
        <div className="gd-hero-phone-float absolute top-[10%] sm:top-[8%] left-[4%] sm:left-[5%] w-[28%] sm:w-[27%] z-30">
          <div className="gd-frosted-device rounded-[20px] sm:rounded-[28px] p-[4px] sm:p-[6px]">
            <div className="rounded-[16px] sm:rounded-[22px] overflow-hidden aspect-[9/18.5] relative flex flex-col bg-[#0F2532]/90">
              {phoneImageUrl ? (
                <CmsImage
                  src={phoneImageUrl}
                  alt="Genius Digital mobile showcase"
                  className="w-full h-full object-cover"
                />
              ) : (
                <>
                  {/* Phone diagonal light sheen */}
                  <div
                    className="pointer-events-none absolute inset-0 z-10"
                    style={{
                      background:
                        'linear-gradient(150deg, rgba(0, 246, 197, 0.22) 0%, rgba(244, 247, 250, 0.08) 32%, transparent 58%, rgba(0, 191, 165, 0.16) 100%)',
                    }}
                    aria-hidden="true"
                  />

                  {/* Status bar */}
                  <div className="relative z-20 px-2.5 sm:px-3.5 pt-2 pb-1 flex items-center justify-between text-[6px] sm:text-[7.5px] font-semibold text-[#F4F7FA]">
                    <span>9:41</span>
                    <span className="w-6 sm:w-9 h-1 rounded-full bg-[#091929]/70 border border-[#00F6C5]/30" />
                    <span className="inline-flex items-center gap-0.5">
                      <span className="w-2.5 sm:w-3 h-1.5 rounded-[2px] border border-[#F4F7FA]/80 inline-block" />
                    </span>
                  </div>

                  {/* Mobile Header */}
                  <div className="relative z-20 px-2.5 sm:px-3.5 pt-1 flex items-center justify-between">
                    <img
                      src={OFFICIAL_LOGO_WHITE_URL}
                      alt=""
                      className="h-2.5 sm:h-3.5 w-auto object-contain"
                      draggable={false}
                    />
                    <span className="w-4 h-4 sm:w-5 sm:h-5 rounded-full border border-[#F4F7FA]/35 bg-[#091929]/45 flex flex-col items-center justify-center gap-[2px]">
                      <span className="w-2 h-[1px] bg-[#F4F7FA]" />
                      <span className="w-2 h-[1px] bg-[#F4F7FA]" />
                    </span>
                  </div>

                  {/* Mobile Hero Copy */}
                  <div className="relative z-20 px-2.5 sm:px-3.5 pt-3 sm:pt-5 space-y-1.5 sm:space-y-2 flex-1 flex flex-col">
                    <p className="text-[9.5px] sm:text-[13.5px] lg:text-[15px] font-bold leading-[1.1] text-[#F4F7FA]">
                      Elevate Your Brand <span className="text-[#00F6C5]">Experience</span>
                    </p>
                    <p className="text-[5.5px] sm:text-[7px] text-[#AABBC7] leading-snug">
                      We craft digital experiences that inspire, engage, and deliver results.
                    </p>
                    <div className="pt-0.5">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#00F6C5] text-[#091929] text-[6px] sm:text-[7.5px] font-semibold">
                        Get Started
                        <ArrowRight className="w-2 h-2" />
                      </span>
                    </div>

                    {/* Two Frosted Service Mini-Cards */}
                    <div className="mt-auto space-y-1.5 sm:space-y-2 pb-2 sm:pb-3 pt-2">
                      <div className="rounded-lg sm:rounded-xl border border-[#00F6C5]/35 bg-[#091929]/55 backdrop-blur-md p-1.5 sm:p-2.5 flex items-center justify-between gap-1.5">
                        <div className="min-w-0">
                          <p className="text-[6.5px] sm:text-[8.5px] font-semibold text-[#F4F7FA] truncate">
                            Brand Strategy
                          </p>
                          <p className="text-[4.8px] sm:text-[6px] text-[#AABBC7] leading-tight line-clamp-2">
                            Strong foundations for lasting impact.
                          </p>
                        </div>
                        <span className="hidden sm:inline-flex items-center justify-center w-6 h-6 rounded-lg bg-[#00F6C5]/15 border border-[#00F6C5]/35 text-[#00F6C5] shrink-0">
                          <Compass className="w-3 h-3" />
                        </span>
                      </div>

                      <div className="rounded-lg sm:rounded-xl border border-[#00F6C5]/35 bg-[#091929]/55 backdrop-blur-md p-1.5 sm:p-2.5 flex items-center justify-between gap-1.5">
                        <div className="min-w-0">
                          <p className="text-[6.5px] sm:text-[8.5px] font-semibold text-[#F4F7FA] truncate">
                            UI/UX Design
                          </p>
                          <p className="text-[4.8px] sm:text-[6px] text-[#AABBC7] leading-tight line-clamp-2">
                            Intuitive, modern user experiences.
                          </p>
                        </div>
                        <span className="hidden sm:inline-flex items-center justify-center w-6 h-6 rounded-lg bg-[#00F6C5]/15 border border-[#00F6C5]/35 text-[#00F6C5] shrink-0">
                          <Palette className="w-3 h-3" />
                        </span>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Small floating glass droplet on lower-right edge of phone */}
          <div
            className="pointer-events-none absolute top-[44%] -right-2 w-4 h-4 sm:w-6 sm:h-6 rounded-full gd-glass-orb gd-orb-drift-a"
            aria-hidden="true"
          />
        </div>

        {/* 3. Floating Circular Glass Leaf Disc (Far Left beside Smartphone) */}
        <div
          className="gd-glass-disc-float hidden sm:flex absolute top-[41%] left-[-1%] w-14 h-14 lg:w-16 lg:h-16 rounded-full gd-frosted-card items-center justify-center z-20"
          aria-hidden="true"
        >
          <Leaf className="w-6 h-6 lg:w-7 lg:h-7 text-[#00F6C5] drop-shadow-[0_0_10px_rgba(0,246,197,0.65)]" />
        </div>

        {/* 4. Floating Frosted-Glass Business Card (Front Bottom-Center) */}
        <div className="gd-glass-card-float absolute bottom-[4%] sm:bottom-[3%] left-[25%] sm:left-[26%] w-[46%] sm:w-[42%] z-40">
          <div className="gd-frosted-card rounded-[14px] sm:rounded-[18px] p-2.5 sm:p-4 relative overflow-hidden aspect-[1.72/1] flex flex-col justify-between">
            {/* Specular diagonal reflection */}
            <div
              className="pointer-events-none absolute -left-6 -top-6 w-28 h-28 rounded-full bg-[#00F6C5]/22 blur-2xl"
              aria-hidden="true"
            />

            <div className="relative z-10 flex items-center justify-between gap-2">
              <img
                src={OFFICIAL_LOGO_WHITE_URL}
                alt=""
                className="h-3.5 sm:h-5 w-auto object-contain"
                draggable={false}
              />
            </div>

            <div className="relative z-10 grid grid-cols-12 items-end gap-1.5">
              <div className="col-span-8 space-y-0.5 sm:space-y-1 min-w-0">
                <p className="text-[8.5px] sm:text-[12px] font-bold text-[#F4F7FA] leading-tight truncate">
                  {businessName}
                </p>
                <p className="text-[5.5px] sm:text-[7.5px] text-[#00F6C5] font-medium truncate">
                  Digital &amp; Creative Studio
                </p>
                <div className="pt-0.5 space-y-[2px] text-[5px] sm:text-[6.5px] text-[#AABBC7]">
                  <p className="flex items-center gap-1 truncate">
                    <Mail className="w-2 h-2 sm:w-2.5 sm:h-2.5 text-[#00F6C5] shrink-0" />
                    <span className="truncate">{email}</span>
                  </p>
                  <p className="flex items-center gap-1 truncate">
                    <Phone className="w-2 h-2 sm:w-2.5 sm:h-2.5 text-[#00F6C5] shrink-0" />
                    <span className="truncate">{whatsappDisplay}</span>
                  </p>
                  <p className="flex items-center gap-1 truncate">
                    <Globe className="w-2 h-2 sm:w-2.5 sm:h-2.5 text-[#00F6C5] shrink-0" />
                    <span className="truncate">{location}</span>
                  </p>
                </div>
              </div>

              <div className="col-span-4 flex items-center justify-end">
                <GlassChevronMark className="w-10 h-10 sm:w-16 sm:h-16 drop-shadow-[0_0_16px_rgba(0,246,197,0.45)]" />
              </div>
            </div>
          </div>
        </div>

        {/* 5. Floating Frosted-Glass QR Code Tile (Bottom-Right beside Business Card) */}
        <div
          className="gd-glass-qr-float absolute bottom-[8%] sm:bottom-[9%] right-[16%] sm:right-[18%] w-10 h-10 sm:w-14 sm:h-14 rounded-xl sm:rounded-2xl p-1.5 sm:p-2 z-30 border border-[#F4F7FA]/65 flex items-center justify-center"
          style={{
            background:
              'linear-gradient(145deg, rgba(244, 247, 250, 0.92) 0%, rgba(0, 246, 197, 0.48) 100%)',
            boxShadow:
              'inset 0 1.5px 1px rgba(244, 247, 250, 0.85), 0 16px 32px -10px rgba(0, 0, 0, 0.85), 0 0 24px -8px rgba(0, 246, 197, 0.45)',
          }}
          aria-hidden="true"
        >
          <GlassQrMatrix className="w-full h-full" />
        </div>
      </div>
    </div>
  );
}
