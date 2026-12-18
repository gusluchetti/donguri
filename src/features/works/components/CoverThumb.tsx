import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { POSTER_KINDS, type PosterKind, type PosterSpec, posterSpec } from "./poster";
import { type NativeText, nativeLetters } from "./poster-native";

/** Image URLs already loaded in this session: a cover that mounts again shows at once. */
const loadedUrls = new Set<string>();

// False on the server and while hydrating, so both render the same markup; the poster needs
// the page's colors and is drawn in the next render.
const subscribeNothing = () => () => {};
const inBrowser = () => true;
const onServer = () => false;

/** A media type as pages name it, as one of the kinds a poster knows. */
function kindOf(mediaType: string | undefined): PosterKind {
  const kind = mediaType === "tv_series" ? "tv" : mediaType === "album" ? "music" : mediaType;
  return (POSTER_KINDS as readonly string[]).includes(kind ?? "") ? (kind as PosterKind) : "movie";
}

/** A kind's color in the page's tokens, as six digits: change the token and the posters follow. */
function stampOf(kind: PosterKind): string {
  return (
    getComputedStyle(document.documentElement)
      .getPropertyValue(`--color-${kind}`)
      .trim()
      // The built stylesheet shortens a six-digit color to three where it can; the poster wants six.
      .replace(/^#(.)(.)(.)$/, "#$1$1$2$2$3$3")
  );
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
    const stamp = stampOf(kind);
    const drawn = /^#[0-9a-f]{6}$/i.test(stamp)
      ? posterSpec({ title, year, genre, kind }, "dark", stamp, width)
      : null;
    if (drawn?.screen) share(drawn.screenId, drawn.screen);
    // A title with no Latin letters is set in its own script.
    spec = drawn && {
      ...drawn,
      native: drawn.letters ? [] : nativeLetters(title, drawn.width, drawn.height),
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

  // No picture for this title at the address: the drawn poster stays.
  const [failed, setFailed] = useState(false);
  // The picture is in hand, which `loaded` does not say for one asked for eagerly.
  const [arrived, setArrived] = useState(alreadyCached);

  const prevSrc = useRef(posterUrl);
  if (prevSrc.current !== posterUrl) {
    prevSrc.current = posterUrl;
    if (failed) setFailed(false);
    const nowCached = posterUrl ? loadedUrls.has(posterUrl) : false;
    if (loaded !== nowCached) setLoaded(nowCached);
    if (arrived !== nowCached) setArrived(nowCached);
  }

  // An image can finish loading before React attaches onLoad; then onLoad never fires.
  const imgRef = useRef<HTMLImageElement>(null);
  const loadedRef = useRef(loaded);
  loadedRef.current = loaded;
  useEffect(() => {
    const img = imgRef.current;
    if (img?.complete && img.naturalWidth > 0) {
      if (posterUrl) loadedUrls.add(posterUrl);
      setArrived(true);
      if (!loadedRef.current) setLoaded(true);
    }
  }, [posterUrl]);

  // An album's cover is square: it is shown whole on the poster's ground, not cut to the frame.
  const square = kind === "music";
  const whole = square && arrived && !failed;

  return (
    <div
      aria-hidden="true"
      data-cover=""
      className={`relative overflow-hidden ${isLarge ? "w-full h-full" : "shrink-0"}`}
      style={{
        ...(isLarge ? null : { width: size, height: Math.round(size * 1.5) }),
        // Before the poster is drawn: the stamp color sunk into the page, close to the ground.
        background:
          spec?.ground ?? `color-mix(in oklch, var(--color-${kind}) 35%, var(--color-bg))`,
        transition: fadeIn ? "background-color 220ms ease-out" : undefined,
      }}
    >
      {spec && (
        <div
          className={`absolute inset-0 ${fadeIn ? "dg-poster-in" : ""}`}
          style={{ background: spec.wash || undefined, visibility: whole ? "hidden" : undefined }}
        >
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
          <div className="absolute inset-0" style={{ backgroundImage: spec.gradient }} />
        </div>
      )}
      {posterUrl && !failed && (
        <img
          ref={imgRef}
          src={posterUrl}
          alt=""
          loading={loading}
          onLoad={() => {
            loadedUrls.add(posterUrl);
            setLoaded(true);
            setArrived(true);
          }}
          onError={() => setFailed(true)}
          referrerPolicy="no-referrer"
          className={`absolute inset-0 w-full h-full ${square ? "object-contain" : "object-cover"}`}
          style={{ opacity: loaded ? 1 : 0 }}
        />
      )}
    </div>
  );
}
