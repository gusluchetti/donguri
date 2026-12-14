import { type Ref, useRef, useState } from "react";
import { cn } from "~/lib/cn";
import { SoundEngine } from "~/lib/sound";

/** Three quarters of a circle, open at the bottom: the ring a rating fills. */
const ARC = "M8.73 39.27A21.6 21.6 0 1 1 39.27 39.27";
/** Digits typed this close together are one number. */
const TYPING_WINDOW_MS = 900;

/**
 * Where the pointer sits around the knob's center, as a rating. The open quarter at the bottom
 * snaps to the nearer end.
 */
function ratingAt(el: HTMLElement, e: { clientX: number; clientY: number }) {
  const box = el.getBoundingClientRect();
  const angle =
    (Math.atan2(e.clientY - box.top - box.height / 2, e.clientX - box.left - box.width / 2) * 180) /
    Math.PI;
  const turn = (((angle - 135) % 360) + 360) % 360;
  if (turn <= 270) return turn / 2.7;
  return turn < 315 ? 100 : 0;
}

/**
 * The rating control: a coin you turn. Its ring fills to the rating; its face takes the rating's
 * color and carries the number. Drag around it, use the arrow keys (Shift for tens), or focus it
 * and type; Delete takes the rating away. `value` null is a title not rated yet.
 */
export function Knob({
  value,
  onChange,
  disabled,
  label = "Your rating",
  className,
  ref,
}: {
  value: number | null;
  onChange: (value: number | null) => void;
  disabled?: boolean;
  label?: string;
  className?: string;
  ref?: Ref<HTMLDivElement>;
}) {
  const [held, setHeld] = useState(false);
  const typed = useRef({ text: "", at: 0 });

  const set = (next: number) => {
    const rating = Math.max(0, Math.min(100, Math.round(next)));
    if (rating === value) return;
    SoundEngine.knobTick();
    onChange(rating);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled || e.ctrlKey || e.metaKey || e.altKey) return;
    const step = e.shiftKey ? 10 : 1;
    const now = value ?? 0;
    if (e.key === "ArrowUp" || e.key === "ArrowRight") set(now + step);
    else if (e.key === "ArrowDown" || e.key === "ArrowLeft") set(now - step);
    else if (e.key === "PageUp") set(now + 10);
    else if (e.key === "PageDown") set(now - 10);
    else if (e.key === "Home") set(0);
    else if (e.key === "End") set(100);
    else if (e.key === "Delete" || e.key === "Backspace") onChange(null);
    else if (/^\d$/.test(e.key)) {
      const at = Date.now();
      const text = (at - typed.current.at < TYPING_WINDOW_MS ? typed.current.text : "") + e.key;
      typed.current = { text, at };
      set(Number(text.slice(-3)));
    } else return;
    e.preventDefault();
  };

  return (
    <div
      ref={ref}
      role="slider"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value ?? 0}
      aria-valuetext={value == null ? "Not rated" : undefined}
      aria-disabled={disabled || undefined}
      tabIndex={disabled ? undefined : 0}
      className={cn("knob", value == null && "none", held && "held", className)}
      style={{ "--v": value ?? 0 } as React.CSSProperties}
      onKeyDown={onKeyDown}
      onPointerDown={(e) => {
        if (disabled) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        set(ratingAt(e.currentTarget, e));
      }}
      onPointerMove={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        setHeld(true);
        const next = ratingAt(e.currentTarget, e);
        // Crossing the open quarter would jump from one end to the other: stay put instead.
        if (value == null || Math.abs(next - value) < 55) set(next);
      }}
      onPointerUp={() => setHeld(false)}
      onPointerCancel={() => setHeld(false)}
    >
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <path className="trk" d={ARC} />
        <path className="val" pathLength={100} d={ARC} />
      </svg>
      <i className="face" />
      <b className={cn("n", value === 100 && "w")}>{value ?? "–"}</b>
    </div>
  );
}
