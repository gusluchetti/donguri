import { useId } from "react";

/**
 * The mark: an ink cap with a leaning stem over a nut filled with the accent pair. Drawn inline
 * so it takes its colors from the tokens. 22px in the top bar; it holds down to 16.
 */
export function AcornMark({ size = 22 }: { size?: number }) {
  const nut = useId();
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true" className="flex-none">
      <defs>
        <linearGradient id={nut} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: "var(--color-accent-top)" }} />
          <stop offset="1" style={{ stopColor: "var(--color-accent-bottom)" }} />
        </linearGradient>
      </defs>
      <g fill="var(--color-ink)">
        <path transform="rotate(14 16 8)" d="M14.3 1.5h3.4V8h-3.4z" />
        <path d="M3.5 17.5c0-5.500 5.500-10 12.500-10s12.500 4.500 12.500 10V19h-25z" />
      </g>
      <path
        d="M6.500 21h19v1c0 4.500-3.500 7.500-8 8.500l-1.500 1.200-1.500-1.200c-4.500-1-8-4-8-8.500z"
        fill={`url(#${nut})`}
      />
    </svg>
  );
}
