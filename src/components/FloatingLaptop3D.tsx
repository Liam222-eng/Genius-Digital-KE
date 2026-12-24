import React, { useState } from 'react';
import { OFFICIAL_LOGO_WHITE_URL } from './BrandMark';
import { StaticNetworkWatermark } from './StaticNetworkWatermark';

/**
 * Realistic metallic 3D floating laptop exclusively for the right side of the
 * Genius Digital homepage hero. Uses layered CSS 3D perspective, gentle float
 * motion, subtle pointer-reactive tilt, natural metallic bevel/sheen reflections,
 * soft Electric Cyan ambient lighting, and a razor-sharp live Genius Digital
 * interface rendered directly on the glass display.
 */
export function FloatingLaptop3D() {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      rx: -py * 8,
      ry: px * 11,
    });
  };

  const handlePointerLeave = () => {
    setTilt({ rx: 0, ry: 0 });
  };

  return (
    <div
      className="relative w-full min-h-[320px] sm:min-h-[390px] lg:min-h-[450px] flex items-center justify-center select-none"
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      style={{ perspective: '1400px' }}
    >
      {/* Ambient cyan lighting halo behind the floating laptop */}
      <div
        className="pointer-events-none absolute -inset-6 rounded-full opacity-70 blur-3xl"
        style={{
          background:
            'radial-gradient(circle at 52% 48%, rgba(0, 246, 213, 0.24), rgba(0, 191, 165, 0.12) 40%, transparent 72%)',
        }}
        aria-hidden="true"
      />

      {/* Pointer tilt wrapper */}
      <div
        className="relative w-full max-w-[540px] transition-transform duration-300 ease-out"
        style={{
          transformStyle: 'preserve-3d',
          transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
        }}
      >
        {/* Continuous gentle 3D floating & subtle rotation */}
        <div className="gd-laptop-float w-full">
          {/* Metallic Display Lid */}
          <div
            className="relative rounded-t-[18px] p-[9px] sm:p-[11px] border border-[#3B5966]/75 shadow-[0_24px_65px_-22px_rgba(0,0,0,0.85),0_0_48px_-14px_rgba(0,246,213,0.34)]"
            style={{
              background:
                'linear-gradient(145deg, #273D4A 0%, #0E1F2C 28%, #071420 70%, #1B3340 100%)',
              transform: 'rotateX(4deg)',
              transformOrigin: 'bottom center',
            }}
          >
            {/* Outer brushed aluminum rim highlight */}
            <div
              className="pointer-events-none absolute inset-x-4 top-0 h-[1px] bg-gradient-to-r from-transparent via-[#A8D5DE]/60 to-transparent"
              aria-hidden="true"
            />
            {/* Top bezel webcam notch */}
            <div
              className="pointer-events-none absolute top-[4px] left-1/2 -translate-x-1/2 w-12 h-[4px] rounded-b-md bg-[#040B12] flex items-center justify-center"
              aria-hidden="true"
            >
              <span className="w-1 h-1 rounded-full bg-[#00F6D5]/70" />
            </div>

            {/* Inner glowing display screen — live Genius Digital website/dashboard preview */}
            <div className="relative aspect-[16/10] w-full rounded-[8px] overflow-hidden bg-[#061421] border border-[#1B3B49]/90 flex flex-col">
              {/* Subtle digital network graphics inside screen */}
              <StaticNetworkWatermark
                variant="header"
                className="absolute inset-0 w-full h-full opacity-55"
              />
              <div
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    'radial-gradient(280px circle at 82% 24%, rgba(0, 246, 213, 0.2), transparent 65%), radial-gradient(220px circle at 12% 85%, rgba(0, 191, 165, 0.14), transparent 68%)',
                }}
                aria-hidden="true"
              />

              {/* Miniature top browser/app bar */}
              <div className="relative z-10 px-3.5 py-2 border-b border-[#1B3B49]/80 bg-[#061421]/85 flex items-center justify-between gap-3">
                <img
                  src={OFFICIAL_LOGO_WHITE_URL}
                  alt="Genius Digital interface preview"
                  draggable={false}
                  className="h-3.5 sm:h-4 w-auto object-contain"
                />
                <div className="hidden sm:flex items-center gap-3 text-[8px] font-medium text-[#A8BBC5]">
                  <span>Services</span>
                  <span>Portfolio</span>
                  <span>Pricing</span>
                  <span className="px-2 py-0.5 rounded bg-[#00F6D5] text-[#061421] font-semibold">
                    Quote
                  </span>
                </div>
              </div>

              {/* Miniature hero & dashboard split content */}
              <div className="relative z-10 flex-1 p-3.5 sm:p-5 flex flex-col justify-between gap-3">
                <div className="grid grid-cols-12 gap-3 items-center">
                  <div className="col-span-7 space-y-1.5 sm:space-y-2">
                    <p className="text-[7px] sm:text-[8px] font-medium text-[#00F6D5] tracking-wider uppercase">
                      Creative Technology Agency
                    </p>
                    <p className="text-[12px] sm:text-[15px] font-bold leading-[1.12] text-[#F5FAFC] tracking-tight">
                      Future-ready <span className="text-[#00F6D5]">digital</span> systems & brand design
                    </p>
                    <p className="text-[7.5px] sm:text-[8.5px] text-[#A8BBC5] leading-snug max-w-[190px]">
                      Web platforms, UI/UX architecture, brand identity, and structured KES quotations.
                    </p>
                  </div>

                  {/* Mini cyan node / KPI panel */}
                  <div className="col-span-5 bg-[#102C38]/85 border border-[#00F6D5]/30 rounded-lg p-2 sm:p-2.5 space-y-2 backdrop-blur-sm">
                    <div className="flex items-center justify-between text-[7px] text-[#A8BBC5]">
                      <span>Live Estimate</span>
                      <span className="text-[#00F6D5] font-semibold">KES</span>
                    </div>
                    <p className="text-[11px] sm:text-[13px] font-bold text-[#F5FAFC] tabular-nums">
                      115,000
                    </p>
                    {/* Crisp SVG mini trend line */}
                    <svg viewBox="0 0 120 30" className="w-full h-5 sm:h-6" fill="none" aria-hidden="true">
                      <defs>
                        <linearGradient id="gdScreenGrad" x1="0" y1="0" x2="0" y2="30">
                          <stop offset="0%" stopColor="#00F6D5" stopOpacity="0.4" />
                          <stop offset="100%" stopColor="#00F6D5" stopOpacity="0" />
                        </linearGradient>
                      </defs>
                      <path
                        d="M0 24 L22 18 L44 21 L68 10 L92 14 L120 4 L120 30 L0 30 Z"
                        fill="url(#gdScreenGrad)"
                      />
                      <path
                        d="M0 24 L22 18 L44 21 L68 10 L92 14 L120 4"
                        stroke="#00F6D5"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <circle cx="120" cy="4" r="2.5" fill="#F5FAFC" />
                    </svg>
                  </div>
                </div>

                {/* Miniature service module strip */}
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: 'Web Platforms', metric: '99.9%', tag: 'Live' },
                    { label: 'Brand Systems', metric: '8 Kits', tag: 'A4 PDF' },
                    { label: 'Client Portal', metric: 'Active', tag: 'Synced' },
                  ].map((card) => (
                    <div
                      key={card.label}
                      className="rounded-md bg-[#102C38]/75 border border-[#1B3B49] px-2 py-1.5 sm:px-2.5 sm:py-2"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[6.5px] sm:text-[7.5px] text-[#A8BBC5] truncate">
                          {card.label}
                        </span>
                        <span className="w-1.5 h-1.5 rounded-full bg-[#00F6D5] shrink-0" />
                      </div>
                      <p className="text-[9px] sm:text-[10.5px] font-semibold text-[#F5FAFC] mt-0.5 tabular-nums">
                        {card.metric}
                      </p>
                      <p className="text-[6px] sm:text-[7px] text-[#00BFA5]">{card.tag}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Natural diagonal metallic glass sheen reflection */}
              <div
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    'linear-gradient(125deg, rgba(245,250,252,0.12) 0%, rgba(245,250,252,0.03) 26%, transparent 45%, rgba(0,246,213,0.04) 100%)',
                }}
                aria-hidden="true"
              />
            </div>
          </div>

          {/* Brushed Metallic Hinge & Keyboard Deck Base */}
          <div className="relative -mx-[4.5%] sm:-mx-[5.5%]" style={{ transformStyle: 'preserve-3d' }}>
            {/* Top flat deck edge with perspective slant */}
            <div
              className="h-[18px] sm:h-[22px] rounded-t-[4px] border-x border-t border-[#446372]/60 relative overflow-hidden"
              style={{
                background:
                  'linear-gradient(180deg, #1E333F 0%, #2C4654 45%, #12242F 100%)',
                transform: 'perspective(500px) rotateX(62deg)',
                transformOrigin: 'top center',
              }}
            >
              {/* Recessed keyboard hint strip */}
              <div
                className="mx-auto mt-[3px] w-[72%] h-[6px] rounded-[2px] opacity-65"
                style={{
                  background:
                    'repeating-linear-gradient(90deg, #061421 0px, #061421 7px, #1D3542 7px, #1D3542 9px)',
                }}
                aria-hidden="true"
              />
            </div>

            {/* Front chamfered aluminum lip */}
            <div
              className="-mt-[6px] h-[11px] sm:h-[13px] rounded-b-[14px] border border-[#3C5B69]/70 shadow-[0_18px_40px_-8px_rgba(0,0,0,0.9),0_4px_24px_-4px_rgba(0,246,213,0.3)] relative flex items-start justify-center"
              style={{
                background:
                  'linear-gradient(90deg, #0E1F2A 0%, #375361 20%, #527382 50%, #375361 80%, #0E1F2A 100%)',
              }}
            >
              {/* Thumb notch */}
              <div
                className="w-16 sm:w-20 h-[4px] rounded-b-md bg-[#091929]/90 border-x border-b border-[#1B3B49]/80"
                aria-hidden="true"
              />
              {/* Cyan edge bounce light */}
              <div
                className="pointer-events-none absolute inset-x-10 -bottom-[2px] h-[2px] bg-gradient-to-r from-transparent via-[#00F6D5]/70 to-transparent blur-[1px]"
                aria-hidden="true"
              />
            </div>
          </div>

          {/* Ground shadow & soft Electric Cyan reflection beneath floating laptop */}
          <div
            className="mx-auto mt-7 w-[78%] h-5 rounded-full blur-xl opacity-75"
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(0, 246, 213, 0.34) 0%, rgba(0, 191, 165, 0.12) 48%, transparent 78%)',
            }}
            aria-hidden="true"
          />
        </div>
      </div>
    </div>
  );
}
