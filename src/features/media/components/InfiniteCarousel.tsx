import type { Media } from "~/features/works/works-as-media";
import { MediaCard } from "./MediaCard";

const CARD_SLOT = 132; // 120px card + 12px gap
const PX_PER_SEC = 30;

export function InfiniteCarousel({ items }: { items: Media[] }) {
  // Two copies side by side, so the scroll can loop without a visible seam.
  const doubled = [0, 1].flatMap((copy) =>
    items.map((item, index) => ({ item, index, key: `${item.id}-${copy}` })),
  );
  const duration = (items.length * CARD_SLOT) / PX_PER_SEC;

  return (
    <div
      className="select-none overflow-x-clip pb-1"
      style={{
        maskImage: "linear-gradient(to right, transparent, black 15%, black 85%, transparent)",
        WebkitMaskImage:
          "linear-gradient(to right, transparent, black 15%, black 85%, transparent)",
      }}
    >
      <div
        className="flex gap-3"
        style={{
          width: "max-content",
          backfaceVisibility: "hidden",
          animation: `carouselScroll ${duration}s linear infinite`,
        }}
      >
        {doubled.map(({ item, index, key }) => (
          <MediaCard key={key} item={item} index={index} />
        ))}
      </div>
    </div>
  );
}
