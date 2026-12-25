import React, { useRef, useState } from 'react';
import { ArrowRight, Code2, Layers, LineChart, Palette, ShieldCheck, Smartphone } from 'lucide-react';
import { OFFICIAL_LOGO_WHITE_URL } from './BrandMark';
import { CmsImage } from './CmsImage';

interface HeroDeviceStageProps {
  laptopImageUrl?: string;
  phoneImageUrl?: string;
}

/**
 * Layered 3D hero showcase featuring a floating laptop displaying the Genius Digital
 * website interface alongside a matching 3D smartphone, resting above a glossy
 * glass podium with floating translucent glass rings and Electric Mint glass orbs.
 * Strictly styled with the official Midnight Ocean / Deep Teal / Electric Mint system.
 */
export function HeroDeviceStage({ laptopImageUrl, phoneImageUrl }: HeroDeviceStageProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = stageRef.current;
    if (!el) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const rect = el.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
    const ny = (e.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
    setTilt({
      x: Math.max(-6, Math.min(6, ny * -10)),
      y: Math.max(-8, Math.min(8, nx * 12)),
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
      className="relative w-full min-h-[340px] sm:min-h-[420px] lg:min-h-[470px] flex items-center justify-center select-none"
      role="img"
      aria-label="3D laptop and smartphone displaying the Genius Digital website interface on desktop and mobile"
    >
      {/* Layered radial depth glow behind devices */}
      <div
        className="pointer-events-none absolute inset-0 rounded-full blur-3xl opacity-80"
        style={{
          background:
            'radial-gradient(ellipse at 56% 48%, rgba(0, 246, 197, 0.22) 0%, rgba(0, 191, 165, 0.12) 38%, transparent 72%)',
        }}
        aria-hidden="true"
      />

      {/* Abstract glossy glass orbital ring behind devices */}
      <div
        className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[310px] sm:w-[440px] lg:w-[540px] h-[165px] sm:h-[220px] lg:h-[260px] rounded-[50%] border border-[#00F6C5]/35 gd-orb-drift-b"
        style={{
          transform: `translate(-50%, -48%) rotate(-14deg) rotateX(62deg) rotateY(${tilt.y * 0.4}deg)`,
          boxShadow: '0 0 28px rgba(0, 246, 197, 0.16), inset 0 0 24px rgba(0, 191, 165, 0.18)',
        }}
        aria-hidden="true"
      />

      {/* Secondary intersecting glass ring */}
      <div
        className="pointer-events-none absolute right-[4%] top-[16%] w-[180px] sm:w-[240px] h-[180px] sm:h-[240px] rounded-full border border-[#00BFA5]/28"
        style={{
          transform: `rotateX(68deg) rotateY(-22deg) translate3d(${tilt.y * -0.8}px, ${tilt.x * 0.8}px, 0)`,
        }}
        aria-hidden="true"
      />

      {/* Floating Glossy Glass Sphere — Top Left */}
      <div
        className="pointer-events-none absolute top-[6%] left-[8%] sm:left-[12%] w-12 h-12 sm:w-16 sm:h-16 rounded-full gd-glass-orb gd-orb-drift-a z-20"
        aria-hidden="true"
      >
        <div className="w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full bg-[#F4F7FA]/65 blur-[1px] absolute top-2.5 left-3" />
      </div>

      {/* Floating Glossy Glass Sphere — Bottom Right */}
      <div
        className="pointer-events-none absolute bottom-[12%] right-[0%] sm:right-[2%] w-9 h-9 sm:w-12 sm:h-12 rounded-full gd-glass-orb gd-orb-drift-b z-30"
        aria-hidden="true"
      >
        <div className="w-2.5 h-2.5 rounded-full bg-[#F4F7FA]/60 blur-[1px] absolute top-2 left-2" />
      </div>

      {/* Tiny Accent Glass Droplet */}
      <div
        className="pointer-events-none absolute top-[22%] right-[10%] w-4 h-4 sm:w-5 sm:h-5 rounded-full gd-glass-orb opacity-80 gd-orb-drift-a"
        aria-hidden="true"
      />

      {/* Interactive Parallax Container */}
      <div
        className="relative z-10 w-full max-w-[650px] pt-4 pb-8 px-1 sm:px-4 transition-transform duration-300 ease-out"
        style={{
          transform: `perspective(1800px) rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`,
          transformStyle: 'preserve-3d',
        }}
      >
        {/* Translucent Glass Podium Slab beneath the devices */}
        <div
          className="pointer-events-none absolute inset-x-4 sm:inset-x-6 bottom-3 h-14 sm:h-16 rounded-2xl border border-[#00F6C5]/28"
          style={{
            background:
              'linear-gradient(180deg, rgba(15, 37, 50, 0.85) 0%, rgba(9, 25, 41, 0.94) 100%)',
            transform: 'perspective(1100px) rotateX(62deg)',
            boxShadow:
              '0 22px 50px -10px rgba(0, 0, 0, 0.85), 0 0 38px -12px rgba(0, 246, 197, 0.32), inset 0 1px 0 rgba(0, 246, 197, 0.4)',
          }}
          aria-hidden="true"
        />

        {/* Devices Grid */}
        <div className="relative flex items-end justify-center">
          {/* 3D Floating Laptop (Primary Device) */}
          <div className="gd-hero-laptop-float w-[88%] sm:w-[82%] lg:w-[86%] -ml-4 sm:-ml-8 lg:-ml-10">
            {/* Laptop Lid & Screen Bezel */}
            <div
              className="rounded-t-2xl p-[7px] sm:p-[10px] border border-[#16404A] shadow-[0_28px_60px_-20px_rgba(0,0,0,0.88),0_0_40px_-14px_rgba(0,246,197,0.28)]"
              style={{
                background:
                  'linear-gradient(145deg, #16404A 0%, #0F2532 45%, #091929 100%)',
              }}
            >
              {/* Camera dot */}
              <div className="flex justify-center pb-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#16404A] border border-[#00F6C5]/35" />
              </div>

              {/* Realistic Genius Digital Website Screen */}
              <div className="rounded-lg overflow-hidden bg-[#091929] border border-[#16404A] aspect-[16/10] flex flex-col relative">
                {laptopImageUrl ? (
                  <CmsImage
                    src={laptopImageUrl}
                    alt="Genius Digital desktop showcase"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <>
                {/* Browser / Website Header */}
                <div className="px-3 sm:px-4 py-2 bg-[#0F2532] border-b border-[#16404A] flex items-center justify-between gap-2">
                  <img
                    src={OFFICIAL_LOGO_WHITE_URL}
                    alt=""
                    className="h-3.5 sm:h-4 w-auto object-contain"
                    draggable={false}
                  />
                  <div className="hidden sm:flex items-center gap-3 text-[8px] text-[#AABBC7]">
                    <span className="text-[#00F6C5] font-semibold">Home</span>
                    <span>Services</span>
                    <span>Portfolio</span>
                    <span>Quote</span>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-[#00F6C5] text-[#091929] text-[7px] sm:text-[8px] font-semibold whitespace-nowrap">
                    Get a Quote
                  </span>
                </div>

                {/* Inside Website Body */}
                <div className="flex-1 p-3 sm:p-4 grid grid-cols-12 gap-2.5 sm:gap-3 items-center relative overflow-hidden">
                  <div
                    className="pointer-events-none absolute -right-10 -top-10 w-36 h-36 rounded-full opacity-25 blur-2xl"
                    style={{ background: '#00F6C5' }}
                    aria-hidden="true"
                  />

                  <div className="col-span-7 space-y-1.5 sm:space-y-2 relative z-10">
                    <p className="text-[7px] sm:text-[8px] text-[#00F6C5] font-medium tracking-wide">
                      Genius Digital · Nairobi
                    </p>
                    <p className="text-[11px] sm:text-[15px] font-bold leading-[1.12] text-[#F4F7FA]">
                      Grow Your <span className="text-[#00F6C5]">Business</span> Online
                    </p>
                    <p className="text-[7px] sm:text-[8.5px] text-[#AABBC7] leading-snug max-w-[190px]">
                      Modern websites, brand identity, software systems &amp; online business support.
                    </p>
                    <div className="flex items-center gap-1.5 pt-1">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#00F6C5] text-[#091929] text-[7px] sm:text-[8px] font-semibold">
                        Start Project <ArrowRight className="w-2.5 h-2.5" />
                      </span>
                      <span className="px-2 py-1 rounded border border-[#16404A] text-[#F4F7FA] text-[7px] sm:text-[8px]">
                        Our Work
                      </span>
                    </div>
                  </div>

                  {/* Mini UI Showcase Card */}
                  <div className="col-span-5 relative z-10 space-y-1.5 sm:space-y-2">
                    <div className="rounded-lg bg-[#0F2532] border border-[#16404A] p-2 sm:p-2.5 space-y-1.5">
                      <div className="flex items-center justify-between text-[7px] text-[#AABBC7]">
                        <span>Live Services</span>
                        <span className="text-[#00F6C5] font-semibold">4 Divisions</span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {[
                          { icon: Code2, label: 'Software' },
                          { icon: Palette, label: 'Branding' },
                          { icon: LineChart, label: 'Data' },
                          { icon: ShieldCheck, label: 'Cyber' },
                        ].map((s) => (
                          <div
                            key={s.label}
                            className="rounded bg-[#091929] border border-[#16404A] px-1.5 py-1 flex items-center gap-1"
                          >
                            <s.icon className="w-2.5 h-2.5 text-[#00F6C5] shrink-0" />
                            <span className="text-[7px] text-[#F4F7FA] truncate">{s.label}</span>
                          </div>
                        ))}
                      </div>
                      {/* Subtle progress wave SVG */}
                      <svg viewBox="0 0 120 24" className="w-full h-5" fill="none" aria-hidden="true">
                        <defs>
                          <linearGradient id="gdMiniChart" x1="0" y1="0" x2="0" y2="24">
                            <stop offset="0%" stopColor="#00F6C5" stopOpacity="0.35" />
                            <stop offset="100%" stopColor="#00F6C5" stopOpacity="0" />
                          </linearGradient>
                        </defs>
                        <path d="M2 20 C24 16, 40 18, 62 10 C82 4, 100 7, 118 2 L118 24 L2 24 Z" fill="url(#gdMiniChart)" />
                        <path d="M2 20 C24 16, 40 18, 62 10 C82 4, 100 7, 118 2" stroke="#00F6C5" strokeWidth="1.6" strokeLinecap="round" />
                      </svg>
                    </div>
                  </div>
                </div>
                  </>
                )}
              </div>
            </div>

            {/* Laptop Keyboard Base Lip */}
            <div
              className="relative -mx-[4%] h-2.5 sm:h-3.5 rounded-b-xl border border-[#16404A] shadow-[0_18px_32px_-8px_rgba(0,0,0,0.92)] flex items-center justify-center"
              style={{
                background:
                  'linear-gradient(90deg, #091929 0%, #16404A 22%, #00BFA5 50%, #16404A 78%, #091929 100%)',
              }}
            >
              <div className="w-16 sm:w-24 h-1 rounded-full bg-[#091929]/75" />
            </div>
          </div>

          {/* 3D Floating Smartphone positioned beside the laptop */}
          <div className="gd-hero-phone-float w-[30%] sm:w-[27%] lg:w-[26%] -ml-14 sm:-ml-16 lg:-ml-20 mb-0.5 z-20 shrink-0">
            <div
              className="rounded-[18px] sm:rounded-[24px] p-[4px] sm:p-[6px] border border-[#00F6C5]/40 shadow-[0_26px_54px_-14px_rgba(0,0,0,0.92),0_0_32px_-12px_rgba(0,246,197,0.34)]"
              style={{
                background:
                  'linear-gradient(155deg, #16404A 0%, #0F2532 50%, #091929 100%)',
              }}
            >
              {/* Screen */}
              <div className="rounded-[14px] sm:rounded-[18px] overflow-hidden bg-[#091929] border border-[#16404A] aspect-[9/19] flex flex-col relative">
                {phoneImageUrl ? (
                  <CmsImage
                    src={phoneImageUrl}
                    alt="Genius Digital mobile showcase"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <>
                {/* Notch bar */}
                <div className="pt-1.5 pb-1 px-3 flex justify-center bg-[#0F2532]">
                  <span className="w-8 sm:w-10 h-1 rounded-full bg-[#16404A]" />
                </div>

                {/* Mobile Hero Content */}
                <div className="flex-1 p-2 sm:p-3 flex flex-col justify-between relative overflow-hidden">
                  <div
                    className="pointer-events-none absolute -top-6 -right-6 w-20 h-20 rounded-full opacity-25 blur-xl"
                    style={{ background: '#00F6C5' }}
                    aria-hidden="true"
                  />

                  <div className="space-y-1.5 sm:space-y-2 relative z-10 text-center pt-1">
                    <img
                      src={OFFICIAL_LOGO_WHITE_URL}
                      alt=""
                      className="h-3 sm:h-4 w-auto object-contain mx-auto"
                      draggable={false}
                    />
                    <p className="text-[8px] sm:text-[10.5px] font-bold leading-tight text-[#F4F7FA]">
                      Digital <span className="text-[#00F6C5]">Solutions</span>
                    </p>
                    <p className="text-[6px] sm:text-[7px] text-[#AABBC7] leading-tight">
                      Web, brand &amp; online services.
                    </p>
                    <div className="pt-0.5">
                      <span className="inline-block px-2 py-0.5 sm:py-1 rounded bg-[#00F6C5] text-[#091929] text-[6px] sm:text-[7px] font-semibold">
                        Get Started
                      </span>
                    </div>
                  </div>

                  {/* Mobile Quick Service Cards */}
                  <div className="space-y-1 sm:space-y-1.5 relative z-10 pt-2">
                    {[
                      { icon: Layers, label: 'Web & UI/UX' },
                      { icon: Smartphone, label: 'App Systems' },
                      { icon: ShieldCheck, label: 'Cyber Help' },
                    ].map((row) => (
                      <div
                        key={row.label}
                        className="rounded-md bg-[#0F2532] border border-[#16404A] px-1.5 py-1 flex items-center gap-1"
                      >
                        <row.icon className="w-2 h-2 sm:w-2.5 sm:h-2.5 text-[#00F6C5] shrink-0" />
                        <span className="text-[6px] sm:text-[7px] text-[#F4F7FA] font-medium truncate">
                          {row.label}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
