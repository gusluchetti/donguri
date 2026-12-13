import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { type PosterSpec, posterSpec } from "./poster";

/** Image URLs already loaded in this session: a cover that mounts again shows at once. */
const loadedUrls = new Set<string>();

type Theme = "dark" | "light";

// The theme as the page shows it, read from <html data-theme>. Null on the server and while
// hydrating, so both render the same markup; the poster is drawn in the next render.
function subscribeTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}
const pageTheme = (): Theme =>
  document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
const noTheme = () => null;

/** The CSS variable holding a kind's stamp color; every poster color starts from it. */
function stampVariable(mediaType: string | undefined): string {
  const kind = mediaType === "tv_series" ? "tv" : mediaType;
  return `--color-dg-${kind === "tv" || kind === "anime" || kind === "game" ? kind : "movie"}`;
}

// Posters are pure functions of their inputs, so each is worked out once. A long scroll
// through the catalog would grow this without end; past the cap it starts over.
const specs = new Map<string, PosterSpec | null>();
const MAX_SPECS = 2000;

function specFor(
  title: string,
  year: number | null | undefined,
  variable: string,
  theme: Theme,
  width: number,
): PosterSpec | null {
  const key = `${theme}|${variable}|${width}|${year ?? ""}|${title}`;
  let spec = specs.get(key);
  if (spec === undefined) {
    const stamp = getComputedStyle(document.documentElement).getPropertyValue(variable).trim();
    spec = /^#[0-9a-f]{6}$/i.test(stamp) ? posterSpec({ title, year }, theme, stamp, width) : null;
    if (specs.size >= MAX_SPECS) specs.clear();
    specs.set(key, spec);
  }
  return spec;
}

type CoverThumbProps = {
  title: string;
  mediaType?: string;
  year?: number | null;
  /** Up to 60: a fixed thumbnail for list rows. Above: fills its container. */
  size?: number;
  posterUrl?: string;
  loading?: "lazy" | "eager";
};

/**
 * A title's cover. Until the catalog has images this is a drawn poster (see poster.ts);
 * a real image, when there is one, loads on top of it.
 */
export function CoverThumb({
  title,
  mediaType,
  year,
  size = 36,
  posterUrl,
  loading = "lazy",
}: CoverThumbProps) {
  const isLarge = size > 60;
  const theme = useSyncExternalStore(subscribeTheme, pageTheme, noTheme);
  // A cover that came from the server starts as a flat color; its poster fades in over it.
  // A cover created in the browser has its poster from the start and needs no fade.
  const fadeIn = useRef(theme === null).current;
  const variable = stampVariable(mediaType);
  // Large covers are drawn at the design's 80px and scaled, which also scales the dot pitch.
  const spec = theme ? specFor(title, year, variable, theme, isLarge ? 80 : size) : null;

  const alreadyCached = posterUrl ? loadedUrls.has(posterUrl) : false;
  const [loaded, setLoaded] = useState(alreadyCached || loading === "eager");

  const prevSrc = useRef(posterUrl);
  if (prevSrc.current !== posterUrl) {
    prevSrc.current = posterUrl;
    const nowCached = posterUrl ? loadedUrls.has(posterUrl) : false;
    if (loaded !== nowCached) setLoaded(nowCached);
  }

  // An image can finish loading before React attaches onLoad; then onLoad never fires.
  const imgRef = useRef<HTMLImageElement>(null);
  const loadedRef = useRef(loaded);
  loadedRef.current = loaded;
  useEffect(() => {
    const img = imgRef.current;
    if (img?.complete && img.naturalWidth > 0 && !loadedRef.current) {
      if (posterUrl) loadedUrls.add(posterUrl);
      setLoaded(true);
    }
  }, [posterUrl]);

  return (
    <div
      aria-hidden="true"
      className={`relative overflow-hidden rounded-[3px] ${isLarge ? "w-full h-full" : "shrink-0"}`}
      style={{
        ...(isLarge ? null : { width: size, height: Math.round(size * 1.5) }),
        // Before the poster is drawn: the stamp color sunk into the page, close to the ground.
        background: spec?.ground ?? `color-mix(in oklch, var(${variable}) 35%, var(--color-dg-bg))`,
        transition: fadeIn ? "background-color 220ms ease-out" : undefined,
      }}
    >
      {spec && (
        <div className={`absolute inset-0 ${fadeIn ? "dg-poster-in" : ""}`}>
          <svg
            className="absolute inset-0 block w-full h-full"
            viewBox={`0 0 ${spec.width} ${spec.height}`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path d={spec.letters} fill={spec.ink} />
            <path d={spec.dots} fill={spec.dotsFill} style={{ mixBlendMode: spec.dotsBlend }} />
          </svg>
          <div className="absolute inset-0" style={{ backgroundImage: spec.gradient }} />
        </div>
      )}
      {posterUrl && (
        <img
          ref={imgRef}
          src={posterUrl}
          alt=""
          loading={loading}
          onLoad={() => {
            loadedUrls.add(posterUrl);
            setLoaded(true);
          }}
          className="absolute inset-0 w-full h-full object-cover"
          style={{ opacity: loaded ? 1 : 0 }}
        />
      )}
    </div>
  );
}
