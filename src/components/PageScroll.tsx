import { useElementScrollRestoration } from "@tanstack/react-router";
import { useLayoutEffect, useRef } from "react";
import { cn } from "~/lib/cn";
import { PAGE_SCROLL_ID, scrollKey } from "~/lib/scroll";

/**
 * The box a page scrolls in, and its main landmark: everything under the top bar. Every page is wrapped in one, so the
 * router can put the reader back where they were (see lib/scroll.ts).
 */
export function PageScroll({ className, ...props }: React.ComponentProps<"main">) {
  const ref = useRef<HTMLElement>(null);
  const remembered = useElementScrollRestoration({ id: PAGE_SCROLL_ID, getKey: scrollKey });

  // The router restores once, when the route has rendered. A page that was still loading then
  // had a placeholder in its place, so the position is applied again when the page itself mounts.
  // biome-ignore lint/correctness/useExhaustiveDependencies: on mount only; later scrolling is the reader's.
  useLayoutEffect(() => {
    if (ref.current && remembered) ref.current.scrollTop = remembered.scrollY;
  }, []);

  return (
    <main
      ref={ref}
      data-scroll-restoration-id={PAGE_SCROLL_ID}
      {...props}
      className={cn("text-ink flex-1 overflow-y-auto", className)}
    />
  );
}
