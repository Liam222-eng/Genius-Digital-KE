import React from 'react';

interface StaticNetworkWatermarkProps {
  variant?: 'header' | 'corner' | 'band';
  className?: string;
}

/**
 * Static vector SVG network artwork designed specifically for document letterheads,
 * quotation previews, invoice previews, and print layouts. Never depends on animated
 * canvas and prints crisply in both colour and grayscale.
 */
export function StaticNetworkWatermark({
  variant = 'header',
  className = '',
}: StaticNetworkWatermarkProps) {
  if (variant === 'corner') {
    return (
      <svg
        viewBox="0 0 360 220"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className={`pointer-events-none select-none ${className}`}
      >
        <g stroke="#00BFA5" strokeWidth="0.9" opacity="0.22">
          <line x1="22" y1="196" x2="96" y2="148" />
          <line x1="96" y1="148" x2="178" y2="176" />
          <line x1="96" y1="148" x2="142" y2="88" />
          <line x1="142" y1="88" x2="236" y2="112" />
          <line x1="178" y1="176" x2="236" y2="112" />
          <line x1="236" y1="112" x2="314" y2="62" />
          <line x1="178" y1="176" x2="286" y2="196" />
          <line x1="236" y1="112" x2="286" y2="196" />
          <line x1="142" y1="88" x2="64" y2="54" />
          <line x1="64" y1="54" x2="96" y2="148" />
          <line x1="314" y1="62" x2="342" y2="144" />
          <line x1="286" y1="196" x2="342" y2="144" />
        </g>
        <g fill="#00F6D5" opacity="0.28">
          <circle cx="22" cy="196" r="2.6" />
          <circle cx="96" cy="148" r="3.4" />
          <circle cx="178" cy="176" r="2.8" />
          <circle cx="142" cy="88" r="3.2" />
          <circle cx="236" cy="112" r="3.6" />
          <circle cx="314" cy="62" r="2.8" />
          <circle cx="286" cy="196" r="2.6" />
          <circle cx="64" cy="54" r="2.2" />
          <circle cx="342" cy="144" r="2.4" />
        </g>
      </svg>
    );
  }

  if (variant === 'band') {
    return (
      <svg
        viewBox="0 0 800 84"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        className={`pointer-events-none select-none ${className}`}
      >
        <g stroke="#00F6D5" strokeWidth="0.7" opacity="0.18">
          <line x1="34" y1="68" x2="128" y2="24" />
          <line x1="128" y1="24" x2="246" y2="58" />
          <line x1="246" y1="58" x2="352" y2="20" />
          <line x1="352" y1="20" x2="468" y2="62" />
          <line x1="468" y1="62" x2="584" y2="22" />
          <line x1="584" y1="22" x2="692" y2="56" />
          <line x1="692" y1="56" x2="778" y2="18" />
          <line x1="128" y1="24" x2="352" y2="20" />
          <line x1="246" y1="58" x2="468" y2="62" />
          <line x1="584" y1="22" x2="778" y2="18" />
        </g>
        <g fill="#00F6D5" opacity="0.28">
          <circle cx="34" cy="68" r="2.2" />
          <circle cx="128" cy="24" r="2.8" />
          <circle cx="246" cy="58" r="2.4" />
          <circle cx="352" cy="20" r="2.6" />
          <circle cx="468" cy="62" r="2.4" />
          <circle cx="584" cy="22" r="2.8" />
          <circle cx="692" cy="56" r="2.2" />
          <circle cx="778" cy="18" r="2.5" />
        </g>
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 640 160"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      preserveAspectRatio="xMaxYMid slice"
      aria-hidden="true"
      className={`pointer-events-none select-none ${className}`}
    >
      <g stroke="#00F6D5" strokeWidth="0.9" opacity="0.28">
        <line x1="260" y1="142" x2="338" y2="86" />
        <line x1="338" y1="86" x2="424" y2="122" />
        <line x1="338" y1="86" x2="404" y2="30" />
        <line x1="404" y1="30" x2="496" y2="54" />
        <line x1="424" y1="122" x2="496" y2="54" />
        <line x1="424" y1="122" x2="532" y2="140" />
        <line x1="496" y1="54" x2="588" y2="28" />
        <line x1="496" y1="54" x2="606" y2="108" />
        <line x1="532" y1="140" x2="606" y2="108" />
        <line x1="588" y1="28" x2="626" y2="72" />
        <line x1="606" y1="108" x2="626" y2="72" />
        <line x1="210" y1="52" x2="338" y2="86" />
        <line x1="210" y1="52" x2="404" y2="30" />
      </g>
      <g fill="#00F6D5" opacity="0.46">
        <circle cx="260" cy="142" r="2.2" />
        <circle cx="338" cy="86" r="3.4" />
        <circle cx="424" cy="122" r="2.8" />
        <circle cx="404" cy="30" r="3" />
        <circle cx="496" cy="54" r="3.8" />
        <circle cx="532" cy="140" r="2.2" />
        <circle cx="588" cy="28" r="2.8" />
        <circle cx="606" cy="108" r="3.2" />
        <circle cx="626" cy="72" r="2.2" />
        <circle cx="210" cy="52" r="2" />
      </g>
      <g fill="#F5FAFC" opacity="0.65">
        <circle cx="338" cy="86" r="1.4" />
        <circle cx="496" cy="54" r="1.6" />
        <circle cx="606" cy="108" r="1.3" />
      </g>
    </svg>
  );
}
