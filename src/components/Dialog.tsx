import { X } from "@phosphor-icons/react/dist/csr/X";
import { cn } from "~/lib/cn";
import { useHotkey } from "~/lib/hotkeys/use-hotkey";
import { m } from "~/paraglide/messages";
import { Button } from "./Button";

/**
 * A panel over the page, for one thing to answer or read. With `onClose` it has a close
 * button, and Escape or a click outside closes it; without, its own buttons are the way out.
 */
export function Dialog({
  title,
  onClose,
  wide,
  children,
}: {
  title: string;
  onClose?: () => void;
  wide?: boolean;
  children: React.ReactNode;
}) {
  useHotkey("Escape", () => onClose?.(), { enabled: !!onClose });
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a click outside the panel closes it; Escape and the close button do the same
    // biome-ignore lint/a11y/useKeyWithClickEvents: as above
    <div
      className="dialog-back"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose?.();
      }}
    >
      <div role="dialog" aria-label={title} className={cn("dialog", wide && "wide")}>
        <div className="mh mb-3">
          <h2>{title}</h2>
          {onClose && (
            <Button size="small" icon title={m.close()} onClick={onClose}>
              <X size={14} />
            </Button>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}
