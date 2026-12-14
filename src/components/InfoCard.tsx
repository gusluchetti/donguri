import type { ReactNode } from "react";
import { cn } from "~/lib/cn";

export function InfoCard({
  posterSlot,
  actions,
  aside,
  children,
  className,
}: {
  posterSlot: ReactNode;
  /**
   * A right-hand column, on a wide screen only: it runs the card's full height behind a rule,
   * and its content sits in the middle, never above the corner buttons. On a narrower screen it
   * is not shown, so the page
   * places the same content among the children there.
   */
  aside?: ReactNode;
  /**
   * Buttons that form the card's top right corner. They sit on the card's own border, so the
   * last one is exactly where the shuffle button is on the search page.
   */
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative rounded border border-dg-border-subtle bg-dg-surface mb-g3 sm:mb-g4",
        className,
      )}
      style={{ padding: "clamp(8px, 2%, 16px)", paddingBottom: "clamp(12px, 3%, 20px)" }}
    >
      {actions && <div className="absolute z-10 -top-px -right-px flex">{actions}</div>}
      <div
        className="flex flex-col sm:flex-row sm:items-stretch"
        style={{ gap: "clamp(8px, 2%, 16px)" }}
      >
        {/* Kept at its own shape at the top: a row that stretched it would distort the poster. */}
        <div className="shrink-0 self-start rounded overflow-hidden w-[clamp(100px,40%,160px)] mx-auto sm:mx-0 sm:w-[clamp(88px,24%,240px)] lg:w-[240px] aspect-[2/3]">
          {posterSlot}
        </div>
        <div className="min-w-0 flex-1 flex flex-col gap-1.5 sm:self-stretch">{children}</div>
        {aside && (
          <div className="hidden lg:flex flex-col justify-center shrink-0 w-[30%] -mt-4 -mb-5 pt-11 pb-5 pl-4 border-l border-dg-border-subtle">
            {aside}
          </div>
        )}
      </div>
    </div>
  );
}
