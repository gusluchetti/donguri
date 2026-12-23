import { type ReactNode, useState } from "react";
import type { EntityRole } from "~/features/works/works.entities";
import type { FullWork } from "~/features/works/works.functions";
import { m } from "~/paraglide/messages";

/** What each kind of link from a work is called. */
const ENTITY_LABELS: Record<EntityRole, string> = {
  get director() {
    return m.director();
  },
  get creator() {
    return m.creator();
  },
  get author() {
    return m.author();
  },
  get illustrator() {
    return m.illustrator();
  },
  get performer() {
    return m.artist();
  },
  get label() {
    return m.label();
  },
  get host() {
    return m.host();
  },
  get composer() {
    return m.type_album();
  },
  get developer() {
    return m.developer();
  },
  get publisher() {
    return m.publisher();
  },
  get company() {
    return m.studio();
  },
  get broadcaster() {
    return m.network();
  },
  get subject() {
    return m.about();
  },
  get location() {
    return m.set_in();
  },
  get cast() {
    return m.cast();
  },
  get voice() {
    return m.voices();
  },
};

/** Long lists few readers want at a glance: shown once asked for. */
const DETAIL_ROLES: ReadonlySet<EntityRole> = new Set(["subject", "location"]);

/** A cast can run to dozens of names: the first few are shown, the rest once asked for. */
const CAST_ROLES: ReadonlySet<EntityRole> = new Set(["cast", "voice"]);
const CAST_SHOWN = 8;

const names = (items: { name: string }[]) => items.map((item) => item.name).join(", ");

/** Who made the picture and its license, each with the link an open license asks for. */
function PictureCredit({ file, author, license, licenseUrl }: NonNullable<FullWork["picture"]>) {
  const page = `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file.replaceAll(" ", "_"))}`;
  return (
    <div>
      <dt>{m.picture()}</dt>
      <dd>
        <a href={page} target="_blank" rel="noopener noreferrer">
          {author ?? "Wikimedia Commons"}
        </a>
        {", "}
        {licenseUrl ? (
          <a href={licenseUrl} target="_blank" rel="noopener noreferrer">
            {license}
          </a>
        ) : (
          license
        )}
      </dd>
    </div>
  );
}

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
            <dt>{m.platforms()}</dt>
            <dd>{names(work.platforms)}</dd>
          </div>
        )}
        {work.tags.length > 0 && (
          <div>
            <dt>{m.tags()}</dt>
            <dd>{names(work.tags)}</dd>
          </div>
        )}
        {work.picture && <PictureCredit {...work.picture} />}
      </dl>
      {more ??
        (hasDetails && (
          <button
            type="button"
            className="linklike text-meta mt-1"
            onClick={() => setShowDetails(!showDetails)}
          >
            {showDetails ? m.fewer_facts() : m.more_facts()}
          </button>
        ))}
    </>
  );
}
