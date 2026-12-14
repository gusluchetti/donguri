import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { type PosterKind, type PosterSpec, posterSpec } from "./poster";
import { type NativeText, nativeLetters } from "./poster-native";

/** Image URLs already loaded in this session: a cover that mounts again shows at once. */
const loadedUrls = new Set<string>();

// False on the server and while hydrating, so both render the same markup; the poster needs
// the page's colors and is drawn in the next render.
const subscribeNothing = () => () => {};
const inBrowser = () => true;
const onServer = () => false;

/** A media type as pages name it, as one of the four kinds a poster knows. */
function kindOf(mediaType: string | undefined): PosterKind {
  const kind = mediaType === "tv_series" ? "tv" : mediaType;
  return kind === "tv" || kind === "anime" || kind === "game" ? kind : "movie";
}

/**
 * Screens do not depend on the title, so a page of posters has only a few. Each is put in the
 * page once, in a sheet that takes no room, and every poster with that screen points at it.
 */
let shared: SVGSVGElement | null = null;
function share(id: string, outline: string) {
  if (document.getElementById(id)) return;
  if (!shared?.isConnected) {
    shared = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    shared.setAttribute("width", "0");
    shared.setAttribute("height", "0");
    shared.setAttribute("aria-hidden", "true");
    shared.style.position = "absolute";
    document.body.append(shared);
  }
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.id = id;
  path.setAttribute("d", outline);
  shared.append(path);
}

/** A genre as stored, as words to print: "slice-of-life" is "Slice of life". */
const ODD_WORDS: Record<string, string> = { "sci-fi": "Sci-fi", rpg: "RPG", mmo: "MMO" };
const genreWord = (slug: string) =>
  ODD_WORDS[slug] ?? slug[0].toUpperCase() + slug.slice(1).replaceAll("-", " ");

// Posters are pure functions of their inputs, so each is worked out once. A long scroll
// through the catalog would grow this without end; past the cap it starts over.
type Drawn = PosterSpec & { native: NativeText[] };
const specs = new Map<string, Drawn | null>();
const MAX_SPECS = 2000;
/** For the poster bench (routes/dev/posters.tsx): draw every poster afresh. */
export const forgetPosters = () => {
  specs.clear();
  shared?.replaceChildren();
};

function specFor(
  title: string,
  year: number | null | undefined,
  genre: string | null | undefined,
  kind: PosterKind,
  width: number,
): Drawn | null {
  const key = `${kind}|${width}|${year ?? ""}|${genre ?? ""}|${title}`;
  let spec = specs.get(key);
  if (spec === undefined) {
    // The built stylesheet shortens a six-digit color to three where it can; the poster wants six.
    const stamp = getComputedStyle(document.documentElement)
      .getPropertyValue(`--color-${kind}`)
      .trim()
      .replace(/^#(.)(.)(.)$/, "#$1$1$2$2$3$3");
    const drawn = /^#[0-9a-f]{6}$/i.test(stamp)
      ? posterSpec({ title, year, genre, kind }, "dark", stamp, width)
      : null;
    if (drawn?.screen) share(drawn.screenId, drawn.screen);
    // A title with no Latin letters is set in its own script.
    spec = drawn && {
      ...drawn,
      native: drawn.letters ? [] : nativeLetters(title, drawn.width, drawn.height - drawn.foot),
    };
    if (specs.size >= MAX_SPECS) specs.clear();
    specs.set(key, spec);
  }
  return spec;
}

type CoverThumbProps = {
  title: string;
  mediaType?: string;
  year?: number | null;
  /** The title's first genre as stored, or its first two with a space between (`genrePair`). */
  genre?: string | null;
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
  genre,
  size = 36,
  posterUrl,
  loading = "lazy",
}: CoverThumbProps) {
  const isLarge = size > 60;
  const canDraw = useSyncExternalStore(subscribeNothing, inBrowser, onServer);
  // A cover that came from the server starts as a flat color; its poster fades in over it.
  // A cover created in the browser has its poster from the start and needs no fade.
  const fadeIn = useRef(!canDraw).current;
  const kind = kindOf(mediaType);
  // Large covers are drawn at the design's 80px and scaled, which also scales the dot pitch.
  const spec = canDraw ? specFor(title, year, genre, kind, isLarge ? 80 : size) : null;
  // One poster's letters clip its own ink: the clip needs a name no other poster has.
  const clip = `poster-${useId().replace(/\W/g, "")}`;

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
      data-cover=""
      className={`relative overflow-hidden ${isLarge ? "w-full h-full [container-type:size]" : "shrink-0"}`}
      style={{
        ...(isLarge ? null : { width: size, height: Math.round(size * 1.5) }),
        // Before the poster is drawn: the stamp color sunk into the page, close to the ground.
        background:
          spec?.ground ?? `color-mix(in oklch, var(--color-${kind}) 35%, var(--color-bg))`,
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
            <clipPath id={clip} className="font-sans font-black">
              {spec.letters ? (
                <path d={spec.letters} />
              ) : (
                spec.native.map((part) => (
                  <text
                    key={part.transform}
                    fontSize={part.size.toFixed(1)}
                    transform={part.transform}
                    {...(part.centered
                      ? { textAnchor: "middle", dominantBaseline: "central" }
                      : {
                          x: part.x?.toFixed(1),
                          y: 0,
                          textLength: part.textLength?.toFixed(1),
                          lengthAdjust: "spacingAndGlyphs",
                          rotate: part.rotate,
                        })}
                  >
                    {part.text}
                  </text>
                ))
              )}
            </clipPath>
            <g clipPath={`url(#${clip})`}>
              <rect width={spec.width} height={spec.height} fill={spec.ink} />
              {spec.screen && <use href={`#${spec.screenId}`} fill={spec.screenFill} />}
            </g>
          </svg>
          {spec.foot > 0 && (
            // The line of data: what the letters and colors say, in words. Its type follows the
            // poster's height and stops growing at the size of a table's small print.
            <div
              className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-[3cqw] px-[4cqw] font-medium leading-none whitespace-nowrap"
              style={{
                height: `${(100 * spec.foot) / spec.height}%`,
                background: spec.ink,
                color: spec.ground,
                fontSize: "min(var(--text-meta), 6.4cqh)",
              }}
            >
              <span className="truncate">
                {(genre ?? "").split(" ").filter(Boolean).map(genreWord).join(" · ")}
              </span>
              <span>{year}</span>
            </div>
          )}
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
