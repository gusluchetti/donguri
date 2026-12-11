import { ArrowLeft } from "@phosphor-icons/react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, notFound } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { LinkButton } from "~/components/LinkButton";
import {
  countryName,
  externalLink,
  formatRelease,
  formatRuntime,
  kindLabel,
  languageName,
  releaseYear,
} from "~/features/works/works.format";
import { workDetailOptions } from "~/features/works/works.queries";
import { ogTags, pageTitle } from "~/lib/og";

export const Route = createFileRoute("/works/$wikidataId")({
  loader: async ({ params, context }) => {
    const work = await context.queryClient.ensureQueryData(workDetailOptions(params.wikidataId));
    if (!work) throw notFound();
    return {
      title: work.title,
      description: work.description,
      year: releaseYear(work.releaseDate),
    };
  },
  head: ({ loaderData, params }) => {
    const title = loaderData
      ? `${loaderData.title}${loaderData.year ? ` (${loaderData.year})` : ""} — donguri`
      : "donguri";
    return {
      meta: [
        { title: pageTitle(title) },
        { name: "description", content: loaderData?.description ?? "Track on donguri" },
        ...ogTags({
          title,
          description: loaderData?.description ?? "Track on donguri",
          path: `/works/${params.wikidataId}`,
          type: "video.movie",
        }),
      ],
    };
  },
  notFoundComponent: () => (
    <div className="text-dg-text flex-1 flex flex-col items-center justify-center gap-3 font-body">
      <p className="m-0 text-dg-text-secondary">That work isn't in the catalog.</p>
      <LinkButton to="/works" variant="secondary">
        back to movies
      </LinkButton>
    </div>
  ),
  component: WorkPage,
});

function WorkPage() {
  const { wikidataId } = Route.useParams();
  const { data: work } = useSuspenseQuery(workDetailOptions(wikidataId));
  if (!work) return null;

  const facts: [string, ReactNode][] = [];
  const release = formatRelease(work.releaseDate, work.releasePrecision);
  if (release) facts.push(["released", release]);
  const runtime = formatRuntime(work.runtimeMinutes);
  if (runtime) facts.push(["runtime", runtime]);
  if (work.countries.length > 0) facts.push(["from", work.countries.map(countryName).join(", ")]);
  if (work.originalLanguage) facts.push(["language", languageName(work.originalLanguage)]);

  const links = work.externalIds
    .map((id) => externalLink(id.source, id.value))
    .filter((link) => link !== null);
  const otherTitles = work.titles.filter(
    (t) => t.title !== work.title && t.title !== work.originalTitle,
  );

  return (
    <div className="text-dg-text flex-1 font-body overflow-y-auto overflow-x-hidden">
      <div className="max-w-[800px] mx-auto px-g3 py-g3 sm:py-g4">
        <div className="mb-g2">
          <LinkButton to="/works" variant="secondary" size="compact" className="text-[0.8rem]">
            <ArrowLeft size={14} weight="bold" /> movies
          </LinkButton>
        </div>

        <article className="rounded border border-dg-border-subtle bg-dg-surface p-4 sm:p-5">
          <p className="m-0 text-[0.72rem] uppercase tracking-wide text-dg-movie">
            {kindLabel(work)}
          </p>
          <h1 className="font-display text-[1.6rem] leading-tight m-0 mt-1">{work.title}</h1>
          {work.originalTitle && (
            <p className="m-0 mt-0.5 text-[0.9rem] text-dg-text-secondary">{work.originalTitle}</p>
          )}
          {work.description && (
            <p className="m-0 mt-3 text-[0.9rem] text-dg-text-secondary">{work.description}</p>
          )}

          {facts.length > 0 && (
            <dl className="m-0 mt-4 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-[0.85rem]">
              {facts.map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-dg-text-tertiary">{label}</dt>
                  <dd className="m-0">{value}</dd>
                </div>
              ))}
            </dl>
          )}

          {links.length > 0 && (
            <p className="m-0 mt-4 flex flex-wrap gap-x-3 gap-y-1 text-[0.8rem]">
              {links.map((link) => (
                <a
                  key={link.url}
                  href={link.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-dg-accent no-underline hover:underline"
                >
                  {link.label}
                </a>
              ))}
              <a
                href={`https://www.wikidata.org/wiki/${work.wikidataId}`}
                target="_blank"
                rel="noreferrer"
                className="text-dg-accent no-underline hover:underline"
              >
                Wikidata
              </a>
            </p>
          )}
        </article>

        {otherTitles.length > 0 && (
          <section className="mt-g3">
            <h2 className="m-0 mb-1.5 text-[0.75rem] font-normal text-dg-text-tertiary">
              also known as
            </h2>
            <ul className="list-none m-0 p-0 flex flex-wrap gap-1.5">
              {otherTitles.map((t) => (
                <li
                  key={`${t.language}:${t.title}`}
                  className="rounded-sm border border-dg-border-subtle bg-dg-surface px-2 py-0.5 text-[0.78rem] text-dg-text-secondary"
                >
                  {t.title}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
