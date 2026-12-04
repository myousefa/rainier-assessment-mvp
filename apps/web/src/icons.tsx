// Inline SVG icons. All are decorative: hidden from assistive technology.
import type { ReactNode } from "react";

type SvgProps = { size?: number; strokeWidth?: number; children: ReactNode };

function Svg({ size = 16, strokeWidth = 1.8, children }: SvgProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export const LogoIcon = () => (
  <Svg size={14} strokeWidth={2.2}>
    <path d="m3 20 6-11 4 6 3-4 5 9z" />
  </Svg>
);

export const TableIcon = () => (
  <Svg>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M3 10h18M9 4v16" />
  </Svg>
);
