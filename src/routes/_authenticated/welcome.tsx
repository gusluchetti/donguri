import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import * as z from "zod/mini";
import { Button } from "~/components/Button";
import { LinkButton } from "~/components/LinkButton";
import { PageScroll } from "~/components/PageScroll";
import { authOptions } from "~/features/auth/auth.queries";
import { parseKinds, WELCOME_KINDS } from "~/features/welcome/welcome";
import { finishWelcome } from "~/features/welcome/welcome.functions";
import { welcomeTitlesOptions } from "~/features/welcome/welcome.queries";
import { CoverThumb } from "~/features/works/components/CoverThumb";
import { KindWord, kindOf } from "~/features/works/components/KindWord";
import { displayMediaType, genrePair } from "~/features/works/works.format";
import type { FilterType } from "~/features/works/works.view";
import { cn } from "~/lib/cn";
import { pageTitle } from "~/lib/og";

const searchSchema = z.object({
  /** Which screen: the welcome itself when absent. */
  step: z.catch(z.optional(z.enum(["kinds", "titles"])), undefined),
  /** The kinds picked on the first screen, for the second: "movie,anime". */
  kinds: z.catch(z.optional(z.string()), undefined),
});

/**
 * What a person sees once, after their first sign-in: what donguri is, which kinds they enjoy,
 * and a few well-known titles of those kinds to start their catalog with. Nothing here is
 * required: every screen can be skipped, and the address works again later.
 */
export const Route = createFileRoute("/_authenticated/welcome")({
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => ({ step: search.step, kinds: search.kinds }),
  loader: async ({ context, deps }) => {
    if (deps.step === "titles") {
      await context.queryClient.ensureQueryData(welcomeTitlesOptions(parseKinds(deps.kinds)));
    }
  },
  head: () => ({ meta: [{ title: pageTitle("Welcome") }] }),
  component: WelcomePage,
});

function WelcomePage() {
  const { step, kinds } = Route.useSearch();
  return (
    <PageScroll>
      <div className="page py-6 sm:py-10">
        <div className="welcome">
          {step === "kinds" ? (
            <Kinds picked={parseKinds(kinds)} />
          ) : step === "titles" ? (
            <Titles kinds={parseKinds(kinds)} />
          ) : (
            <Hello />
          )}
        </div>
      </div>
    </PageScroll>
  );
}

/** Ends the welcome with these picks (none, to skip) and goes to the catalog. */
function useFinish() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: (picks: string[]) => finishWelcome({ data: { picks } }),
    onSuccess: async () => {
      // The session now says "welcomed", and the catalog has the picks: read both again.
      await queryClient.fetchQuery({ ...authOptions(), staleTime: 0 });
      await queryClient.invalidateQueries();
      await router.invalidate();
      await navigate({ to: "/" });
    },
  });
}

function Hello() {
  const finish = useFinish();
  return (
    <>
      <h1 className="page-title">Welcome to donguri</h1>
      <p className="m-0 mt-1 max-w-[560px] text-ink-2">
        One catalog for movies, TV, anime, games, books, manga, comics, music and podcasts. Find a
        title, add it, rate it out of 100.
      </p>
      <p className="m-0 mt-2 max-w-[560px] text-ink-2">
        Your catalog is yours: it is kept in an open format, and you can export it or leave with it
        at any time.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <LinkButton to="/welcome" search={{ step: "kinds" }} variant="primary">
          Start
        </LinkButton>
        <button
          type="button"
          className="linklike"
          disabled={finish.isPending}
          onClick={() => finish.mutate([])}
        >
          Skip to my catalog
        </button>
        <span className="meta">Two questions. Under a minute.</span>
      </div>
      <div className="picks few mt-6" aria-hidden="true">
        {WELCOME_KINDS.map((kind) => (
          <div key={kind.type} className="pick on">
            <KindPoster kind={kind} />
            <span className="pick-name">
              <span className="kind" data-kind={kindOf(kind.type)}>
                {kind.label}
              </span>
            </span>
          </div>
        ))}
      </div>
    </>
  );
}

function KindPoster({ kind }: { kind: (typeof WELCOME_KINDS)[number] }) {
  return (
    <span className="pick-poster">
      <CoverThumb
        title={kind.poster.title}
        mediaType={kind.type}
        year={kind.poster.year}
        genre={kind.poster.genre}
        size={80}
      />
    </span>
  );
}

function Kinds({ picked: fromAddress }: { picked: FilterType[] }) {
  const [picked, setPicked] = useState<readonly FilterType[]>(fromAddress);
  const toggle = (type: FilterType) =>
    setPicked((now) => (now.includes(type) ? now.filter((t) => t !== type) : [...now, type]));
  return (
    <>
      <h1 className="page-title">What do you usually enjoy?</h1>
      <p className="m-0 mt-1 text-ink-2">
        Pick at least one. It decides which titles you see next, and nothing else.
      </p>
      <div className="picks few mt-4">
        {WELCOME_KINDS.map((kind) => {
          const on = picked.includes(kind.type);
          return (
            <label
              key={kind.type}
              className={cn("pick", on && "on", picked.length > 0 && !on && "off")}
            >
              <KindPoster kind={kind} />
              <span className="pick-name">
                <input type="checkbox" checked={on} onChange={() => toggle(kind.type)} />
                <span className="kind" data-kind={kindOf(kind.type)}>
                  {kind.label}
                </span>
              </span>
            </label>
          );
        })}
      </div>
      <div className="pick-foot">
        {picked.length > 0 ? (
          <LinkButton
            to="/welcome"
            search={{ step: "titles", kinds: parseKinds(picked.join(",")).join(",") }}
            variant="primary"
          >
            Next
          </LinkButton>
        ) : (
          <Button variant="primary" disabled>
            Next
          </Button>
        )}
        <LinkButton to="/welcome">Back</LinkButton>
        <span className="meta">{picked.length} picked</span>
        <Link to="/welcome" search={{ step: "titles" }} className="ml-auto">
          Skip
        </Link>
      </div>
    </>
  );
}

function Titles({ kinds }: { kinds: FilterType[] }) {
  const [round, setRound] = useState(0);
  const [picked, setPicked] = useState<readonly string[]>([]);
  const { data: titles = [] } = useQuery({
    ...welcomeTitlesOptions(kinds, round),
    placeholderData: keepPreviousData,
  });
  const finish = useFinish();
  const toggle = (id: string) =>
    setPicked((now) => (now.includes(id) ? now.filter((p) => p !== id) : [...now, id]));
  return (
    <>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-1">
        <div>
          <h1 className="page-title">Have you finished any of these?</h1>
          <p className="m-0 mt-1 max-w-[560px] text-ink-2">
            Pick the ones you have finished. Three is a good start. What you are still on can be
            added later.
          </p>
        </div>
        <button
          type="button"
          className="linklike ml-auto"
          // Past the last round the list comes back shorter or empty: start over.
          onClick={() => setRound(titles.length < 6 ? 0 : round + 1)}
        >
          Show other titles
        </button>
      </div>
      <div className="picks mt-4">
        {titles.map((work) => {
          const on = picked.includes(work.wikidataId);
          const type = displayMediaType(work.mediaType, work.animationOrigin);
          return (
            <label key={work.wikidataId} className={cn("pick", on && "on")}>
              <span className="pick-poster">
                <CoverThumb
                  title={work.title}
                  mediaType={type}
                  year={work.startYear}
                  genre={genrePair(work.genres)}
                  size={80}
                  posterUrl={work.posterUrl ?? undefined}
                />
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => toggle(work.wikidataId)}
                  aria-label={work.title}
                />
              </span>
              <span className="tt">{work.title}</span>
              <span className="tk">
                <span>
                  <KindWord type={type} />
                  {work.startYear ? ` · ${work.startYear}` : ""}
                </span>
              </span>
            </label>
          );
        })}
      </div>
      <div className="pick-foot">
        <Button
          variant="primary"
          disabled={picked.length === 0 || finish.isPending}
          onClick={() => finish.mutate([...picked])}
        >
          {picked.length > 0 ? `Add ${picked.length} and finish` : "Add and finish"}
        </Button>
        <LinkButton to="/welcome" search={{ step: "kinds", kinds: kinds.join(",") || undefined }}>
          Back
        </LinkButton>
        <span className="meta">{picked.length} picked</span>
        <span className="ml-auto flex items-baseline gap-2">
          <button
            type="button"
            className="linklike"
            disabled={finish.isPending}
            onClick={() => finish.mutate([])}
          >
            Skip
          </button>
          <span className="meta max-sm:hidden">Your catalog will start empty.</span>
        </span>
      </div>
      {finish.isError && (
        <p role="alert" className="m-0 mt-2 font-semibold">
          That did not save. Try again.
        </p>
      )}
    </>
  );
}
