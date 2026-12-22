import { type KeyboardEvent, useRef, useState } from "react";

/**
 * Picking one mark of a chart by pointing at it or with the arrow keys, to read its number out
 * under the chart. `keys` says how far each arrow goes. Spread `props` on the chart's box, which is a slider to a screen reader.
 */
export function usePick(
  count: number,
  keys: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1 },
) {
  const [at, setAt] = useState<number | null>(null);
  const last = useRef(count - 1);
  const pick = (index: number) => {
    last.current = Math.max(0, Math.min(count - 1, index));
    setAt(last.current);
  };
  return {
    at,
    pick,
    /** The one read out to a screen reader before anything is picked: the newest. */
    current: at ?? last.current,
    props: {
      onFocus: () => pick(last.current),
      onBlur: () => setAt(null),
      onPointerLeave: () => setAt(null),
      onKeyDown: (event: KeyboardEvent) => {
        const step = keys[event.key];
        if (!step) return;
        event.preventDefault();
        pick(last.current + step);
      },
    },
  } as const;
}
