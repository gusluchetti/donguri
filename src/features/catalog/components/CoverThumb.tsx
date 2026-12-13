import { useEffect, useRef, useState } from "react";
import { posterArt } from "~/lib/poster-art";

/** Image URLs already loaded in this session: a cover that mounts again shows at once. */
const loadedUrls = new Set<string>();

// One monospace glyph at font-size 100: how wide it advances and how tall a capital stands.
const GLYPH_WIDTH = 60;
const CAP_HEIGHT = 72;

type CoverThumbProps = {
  title: string;
  year?: number | null;
  /** Up to 60: a fixed thumbnail for list rows. Above: fills its container. */
  size?: number;
  posterUrl?: string;
  loading?: "lazy" | "eager";
};

/**
 * A title's cover. Until the catalog has images, this is a drawn poster: colors from the
 * title and year, and the initials stretched to fill the frame (see poster-art.ts).
 */
export function CoverThumb({
  title,
  year,
  size = 36,
  posterUrl,
  loading = "lazy",
}: CoverThumbProps) {
  const art = posterArt(title, year);
  const isLarge = size > 60;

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

  const rowHeight = 100 / art.rows.length;

  return (
    <div
      className={`dg-poster relative overflow-hidden border border-dg-border ${
        isLarge ? "w-full h-full rounded" : "shrink-0 rounded-[3px]"
      }`}
      style={isLarge ? undefined : { width: size, height: Math.round(size * 1.5) }}
    >
      <div className="dg-poster-art absolute inset-0" style={{ background: art.background }} />
      <svg
        className="dg-poster-letters absolute inset-0 w-full h-full"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {art.rows.map((row, r) =>
          row.map((letter, c) => (
            <svg
              // biome-ignore lint/suspicious/noArrayIndexKey: letters repeat; position is their identity
              key={`${r}-${c}`}
              x={(c * 100) / row.length + 3}
              y={r * rowHeight + 3}
              width={100 / row.length - 6}
              height={rowHeight - 6}
              viewBox={`0 0 ${GLYPH_WIDTH * letter.length} ${CAP_HEIGHT}`}
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <text x="0" y={CAP_HEIGHT} fontSize="100">
                {letter}
              </text>
            </svg>
          )),
        )}
      </svg>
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
