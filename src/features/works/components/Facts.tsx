import { type ReactNode, useState } from "react";
import type { EntityRole } from "~/features/works/works.entities";
import type { FullWork } from "~/features/works/works.functions";

/** What each kind of link from a work is called. */
const ENTITY_LABELS: Record<EntityRole, string> = {
  director: "Director",
  creator: "Creator",
  author: "Author",
  illustrator: "Illustrator",
  performer: "Artist",
  label: "Label",
  host: "Host",
  composer: "Music",
  developer: "Developer",
  publisher: "Publisher",
  company: "Studio",
  broadcaster: "Network",
  subject: "About",
  location: "Set in",
  cast: "Cast",
  voice: "Voices",
};

/** Long lists few readers want at a glance: shown once asked for. */
const DETAIL_ROLES: ReadonlySet<EntityRole> = new Set(["subject", "location"]);

/** A cast can run to dozens of names: the first few are shown, the rest once asked for. */
const CAST_ROLES: ReadonlySet<EntityRole> = new Set(["cast", "voice"]);
const CAST_SHOWN = 8;

const names = (items: { name: string }[]) => items.map((item) => item.name).join(", ");

/**
 * The facts about one title, a row each: who made it, where it ran, its platforms and tags.
 * The long lists open in place, unless `more` says where the rest is to be read.
 */
export function Facts({ work, more }: { work: FullWork; more?: ReactNode }) {
  const [showDetails, setShowDetails] = useState(false);
  const hasDetails = work.entities.some(
    (group) =>
      DETAIL_ROLES.has(group.role) ||
      (CAST_ROLES.has(group.role) && group.items.length > CAST_SHOWN),
  );
  const entities = showDetails
    ? work.entities
    : work.entities
        .filter((group) => !DETAIL_ROLES.has(group.role))
        .map((group) =>
          CAST_ROLES.has(group.role)
            ? { ...group, items: group.items.slice(0, CAST_SHOWN) }
            : group,
        );
  return (
    <>
      <dl className="facts">
        {entities.map((group) => (
          <div key={group.role}>
            <dt>{ENTITY_LABELS[group.role]}</dt>
            <dd>{names(group.items)}</dd>
          </div>
        ))}
        {work.platforms.length > 0 && (
          <div>
            <dt>Platforms</dt>
            <dd>{names(work.platforms)}</dd>
          </div>
        )}
        {work.tags.length > 0 && (
          <div>
            <dt>Tags</dt>
            <dd>{names(work.tags)}</dd>
          </div>
        )}
      </dl>
      {more ??
        (hasDetails && (
          <button
            type="button"
            className="linklike text-meta mt-1"
            onClick={() => setShowDetails(!showDetails)}
          >
            {showDetails ? "Fewer facts" : "More facts"}
          </button>
        ))}
    </>
  );
}
