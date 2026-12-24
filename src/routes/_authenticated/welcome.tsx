import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import * as z from "zod/mini";
import { Button } from "~/components/Button";
import { LinkButton } from "~/components/LinkButton";
import { PageScroll } from "~/components/PageScroll";
import type { WorkType } from "~/db/words";
import { authOptions } from "~/features/account/account.queries";
import { ImportButton } from "~/features/import/ImportButton";
import { parseKinds, WELCOME_KINDS } from "~/features/welcome/welcome";
import { finishWelcome } from "~/features/welcome/welcome.functions";
import { welcomeTitlesOptions } from "~/features/welcome/welcome.queries";
import { CoverThumb } from "~/features/works/components/CoverThumb";
import { kindOf, TypeWord } from "~/features/works/components/TypeWord";
import { genrePair, typePlural } from "~/features/works/works.format";
import { cn } from "~/lib/cn";
import { pageTitle } from "~/lib/og";
import { m } from "~/paraglide/messages";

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
  head: () => ({ meta: [{ title: pageTitle(m.welcome()) }] }),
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
      <h1 className="page-title">{m.welcome_to_donguri()}</h1>
      <p className="m-0 mt-1 max-w-[560px] text-ink-2">{m.one_catalog_for_movies_tv_anime_2()}</p>
      <p className="m-0 mt-2 max-w-[560px] text-ink-2">{m.your_catalog_is_yours_it_is()}</p>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <LinkButton to="/welcome" search={{ step: "kinds" }} variant="primary">
          {m.start()}
        </LinkButton>
        <ImportButton />
        <button
          type="button"
          className="linklike"
          disabled={finish.isPending}
          onClick={() => finish.mutate([])}
        >
          {m.skip_to_my_catalog()}
        </button>
        <span className="meta">{m.two_questions_under_a_minute()}</span>
      </div>
      <p className="meta m-0 mt-2 max-w-[560px]">{m.import_from_elsewhere()}</p>
      <div className="picks few mt-6" aria-hidden="true">
        {WELCOME_KINDS.map((kind) => (
          <div key={kind.type} className="pick on">
            <KindPoster kind={kind} />
            <span className="pick-name">
              <span className="kind" data-kind={kindOf(kind.type)}>
                {typePlural(kind.type)}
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
        type={kind.type}
        year={kind.poster.year}
        genre={kind.poster.genre}
        size={80}
      />
    </span>
  );
}

function Kinds({ picked: fromAddress }: { picked: WorkType[] }) {
  const [picked, setPicked] = useState<readonly WorkType[]>(fromAddress);
  const toggle = (type: WorkType) =>
    setPicked((now) => (now.includes(type) ? now.filter((t) => t !== type) : [...now, type]));
  return (
    <>
      <h1 className="page-title">{m.what_do_you_usually_enjoy()}</h1>
      <p className="m-0 mt-1 text-ink-2">{m.pick_at_least_one_it_decides()}</p>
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
                  {typePlural(kind.type)}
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
            {m.next()}
          </LinkButton>
        ) : (
          <Button variant="primary" disabled>
            {m.next()}
          </Button>
        )}
        <LinkButton to="/welcome">{m.back()}</LinkButton>
        <span className="meta">{m.n_picked({ n: picked.length })}</span>
        <Link to="/welcome" search={{ step: "titles" }} className="ml-auto">
          {m.skip()}
        </Link>
      </div>
    </>
  );
}

function Titles({ kinds }: { kinds: WorkType[] }) {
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
          <h1 className="page-title">{m.have_you_finished_any_of_these()}</h1>
          <p className="m-0 mt-1 max-w-[560px] text-ink-2">{m.pick_the_ones_you_have_finished()}</p>
        </div>
        <button
          type="button"
          className="linklike ml-auto"
          // Past the last round the list comes back shorter or empty: start over.
          onClick={() => setRound(titles.length < 6 ? 0 : round + 1)}
        >
          {m.show_other_titles()}
        </button>
      </div>
      <div className="picks mt-4">
        {titles.map((work) => {
          const on = picked.includes(work.wikidataId);
          const type = work.type;
          return (
            <label key={work.wikidataId} className={cn("pick", on && "on")}>
              <span className="pick-poster">
                <CoverThumb
                  title={work.title}
                  type={type}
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
                  <TypeWord type={type} />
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
          {picked.length > 0 ? m.add_n({ n: picked.length }) : m.add()}
        </Button>
        <LinkButton to="/welcome" search={{ step: "kinds", kinds: kinds.join(",") || undefined }}>
          {m.back()}
        </LinkButton>
        <span className="meta">{m.n_picked({ n: picked.length })}</span>
        <span className="ml-auto flex items-baseline gap-2">
          <button
            type="button"
            className="linklike"
            disabled={finish.isPending}
            onClick={() => finish.mutate([])}
          >
            {m.skip()}
          </button>
          <span className="meta max-sm:hidden">{m.your_catalog_will_start_empty()}</span>
        </span>
      </div>
      {finish.isError && (
        <p role="alert" className="m-0 mt-2 font-semibold">
          {m.that_did_not_save_try_again()}
        </p>
      )}
    </>
  );
}
