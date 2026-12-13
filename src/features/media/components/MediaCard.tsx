import { Link } from "@tanstack/react-router";
import { SoundEngine } from "~/features/catalog/catalog.sound";
import { CoverThumb } from "~/features/catalog/components/CoverThumb";
import { StampBadge } from "~/features/catalog/components/StampBadge";
import { displayMediaType } from "~/features/media/media-types";
import type { Media } from "~/features/works/works-as-media";

export function MediaCard({ item, index = 0 }: { item: Media; index?: number }) {
  return (
    <Link
      to="/catalog/$wikidataId"
      params={{ wikidataId: item.wikidataId }}
      className="shrink-0 w-[120px] no-underline text-inherit group"
      onClick={() => SoundEngine.navForward()}
    >
      <div className="w-full aspect-[2/3] rounded overflow-hidden relative">
        <div className="w-full h-full group-hover:scale-[1.03]">
          <CoverThumb
            title={item.title ?? "?"}
            mediaType={displayMediaType(item.mediaType, item.animationOrigin)}
            year={item.startYear}
            size={120}
            posterUrl={item.posterUrl ?? undefined}
            loading="eager"
          />
        </div>
      </div>
      <div className="mt-1.5 text-[0.7rem] font-medium text-dg-text truncate group-hover:text-dg-accent">
        {item.title ?? item.wikidataId}
      </div>
      <div className="mt-0.5 flex items-center gap-1">
        <StampBadge type={displayMediaType(item.mediaType, item.animationOrigin)} index={index} />
      </div>
    </Link>
  );
}
