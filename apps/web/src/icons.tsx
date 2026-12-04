// Inline SVG icons. All are decorative: hidden from assistive technology.
import type { FieldType } from "@app/shared";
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

export const CheckIcon = () => (
  <Svg size={13} strokeWidth={3}>
    <path d="m5 12 5 5 9-10" />
  </Svg>
);

export const FilterIcon = () => (
  <Svg size={20}>
    <path d="M3 6h18M6 12h12M10 18h4" />
  </Svg>
);

export const CloseIcon = () => (
  <Svg size={14} strokeWidth={2}>
    <path d="M18 6 6 18M6 6l12 12" />
  </Svg>
);

export const TrashIcon = () => (
  <Svg>
    <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
  </Svg>
);

export const ChatIcon = () => (
  <Svg size={18} strokeWidth={1.9}>
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    <path d="M8 9h8M8 13h5" />
  </Svg>
);

export const SendIcon = () => (
  <Svg size={18} strokeWidth={2.2}>
    <path d="M12 19V5M5 12l7-7 7 7" />
  </Svg>
);

export const PlusIcon = () => (
  <Svg strokeWidth={2}>
    <path d="M12 5v14M5 12h14" />
  </Svg>
);

/** The column-header icon for a field type. */
export function TypeIcon({ type }: { type: FieldType }) {
  switch (type) {
    case "text":
      return (
        <Svg size={15}>
          <path d="M3 6h18M3 12h12M3 18h15" />
        </Svg>
      );
    case "reference":
      return (
        <Svg size={15}>
          <path d="M7 17 17 7M8 7h9v9" />
        </Svg>
      );
    case "enum":
      return (
        <Svg size={15}>
          <circle cx="12" cy="12" r="9" />
          <path d="m8 10 4 4 4-4" />
        </Svg>
      );
    case "money":
      return (
        <Svg size={15}>
          <rect x="2" y="6" width="20" height="12" rx="2" />
          <circle cx="12" cy="12" r="2.5" />
        </Svg>
      );
    case "percent":
      return (
        <Svg size={15}>
          <path d="M19 5 5 19" />
          <circle cx="6.5" cy="6.5" r="2.5" />
          <circle cx="17.5" cy="17.5" r="2.5" />
        </Svg>
      );
    case "boolean":
      return (
        <Svg size={15}>
          <rect x="3" y="3" width="18" height="18" rx="3" />
          <path d="m8 12 3 3 5-6" />
        </Svg>
      );
    case "date":
      return (
        <Svg size={15}>
          <rect x="3" y="5" width="18" height="16" rx="2" />
          <path d="M16 3v4M8 3v4M3 11h18" />
        </Svg>
      );
    case "number":
      return (
        <Svg size={15}>
          <path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18" />
        </Svg>
      );
  }
}
