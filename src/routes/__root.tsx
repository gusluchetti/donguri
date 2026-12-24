import sansLatin from "@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2?url";
import serifLatin from "@fontsource-variable/source-serif-4/files/source-serif-4-latin-wght-normal.woff2?url";
import { Books } from "@phosphor-icons/react/dist/csr/Books";
import { ChatTeardropDots } from "@phosphor-icons/react/dist/csr/ChatTeardropDots";
import { MagnifyingGlass } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { SpeakerHigh } from "@phosphor-icons/react/dist/csr/SpeakerHigh";
import { SpeakerNone } from "@phosphor-icons/react/dist/csr/SpeakerNone";
import { User } from "@phosphor-icons/react/dist/csr/User";
import type { QueryClient } from "@tanstack/react-query";
import {
  createRootRouteWithContext,
  type ErrorComponentProps,
  HeadContent,
  Link,
  Outlet,
  Scripts,
  useCanGoBack,
  useHydrated,
  useNavigate,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import { clear } from "idb-keyval";
import { type ReactNode, useEffect, useState } from "react";
import { PageScroll } from "~/components/PageScroll";
import type { AuthState } from "~/features/account/account.functions";
import { rememberZone } from "~/features/activity/zone";
import { m } from "~/paraglide/messages";
import "../app.css";
import { AcornMark } from "~/components/AcornMark";
import { Button, buttonClass } from "~/components/Button";
import { HelpOverlay } from "~/components/HelpOverlay";
import { LinkButton } from "~/components/LinkButton";
import { authOptions } from "~/features/account/account.queries";
import { displayOptions, useDisplay } from "~/features/display/display.queries";
import { getMyFingerprint } from "~/features/entries/entries.functions";
import { trackedIdsOptions } from "~/features/entries/entries.queries";
import { FeedbackDialog } from "~/features/feedback/FeedbackDialog";
import { InstallOffer } from "~/features/install/InstallOffer";
import { OFFER_FROM } from "~/features/install/install";
import { SearchField, useRandomTitle } from "~/features/works/components/SearchField";
import { cn } from "~/lib/cn";
import { useHotkey, useHotkeySequence } from "~/lib/hotkeys/use-hotkey";
import { language } from "~/lib/language";
import { followNewBuilds } from "~/lib/new-build";
import { ogTags, pageTitle } from "~/lib/og";
import { cameFromPath } from "~/lib/page-change";
import { checkCatalogFreshness } from "~/lib/query";
import { topIfHere } from "~/lib/scroll";
import { listenForSounds, setPack, setSound, soundIsOn } from "~/lib/sound";
import { THEMES } from "~/lib/themes";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1, viewport-fit=cover",
      },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: "donguri" },
      { name: "mobile-web-app-capable", content: "yes" },
      { title: pageTitle() },
      {
        name: "description",
        content: m.track_movies_tv_anime_games_books(),
      },
      ...ogTags({
        title: "donguri",
        description: m.track_movies_tv_anime_games_books(),
        path: "/",
      }),
    ],
    links: [
      // The two typefaces every page opens with, fetched before first paint so text does not
      // show in a stand-in face first. Other scripts load when a page needs them (fonts.css).
      { rel: "preload", as: "font", type: "font/woff2", href: sansLatin, crossOrigin: "anonymous" },
      {
        rel: "preload",
        as: "font",
        type: "font/woff2",
        href: serifLatin,
        crossOrigin: "anonymous",
      },
      // The development site wears a filled tile, so its tabs are told from the live site's.
      { rel: "icon", href: import.meta.env.DEV ? "/favicon-dev.ico" : "/favicon.ico" },
      { rel: "manifest", href: "/manifest.json" },
      { rel: "apple-touch-icon", href: "/icon-180.png" },
      // Splash screens, one per device
      // iPhone X/XS/11 Pro: 1125×2436
      {
        rel: "apple-touch-startup-image",
        href: "/apple-splash-dark-1125-2436.png",
        media:
          "(device-width: 375px) and (device-height: 812px) and (-webkit-device-pixel-ratio: 3)",
      },
      // iPhone 12/13/14/15: 1170×2532
      {
        rel: "apple-touch-startup-image",
        href: "/apple-splash-dark-1170-2532.png",
        media:
          "(device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3)",
      },
      // iPhone 14/15 Plus: 1284×2778
      {
        rel: "apple-touch-startup-image",
        href: "/apple-splash-dark-1284-2778.png",
        media:
          "(device-width: 428px) and (device-height: 926px) and (-webkit-device-pixel-ratio: 3)",
      },
      // iPhone 14/15 Pro: 1179×2556
      {
        rel: "apple-touch-startup-image",
        href: "/apple-splash-dark-1179-2556.png",
        media:
          "(device-width: 393px) and (device-height: 852px) and (-webkit-device-pixel-ratio: 3)",
      },
      // iPhone 14/15 Pro Max: 1290×2796
      {
        rel: "apple-touch-startup-image",
        href: "/apple-splash-dark-1290-2796.png",
        media:
          "(device-width: 430px) and (device-height: 932px) and (-webkit-device-pixel-ratio: 3)",
      },
      // iPad mini/Air: 1536×2048
      {
        rel: "apple-touch-startup-image",
        href: "/apple-splash-dark-1536-2048.png",
        media:
          "(device-width: 768px) and (device-height: 1024px) and (-webkit-device-pixel-ratio: 2)",
      },
      // iPad Pro 11": 1668×2388
      {
        rel: "apple-touch-startup-image",
        href: "/apple-splash-dark-1668-2388.png",
        media:
          "(device-width: 834px) and (device-height: 1194px) and (-webkit-device-pixel-ratio: 2)",
      },
      // iPad Pro 12.9": 2048×2732
      {
        rel: "apple-touch-startup-image",
        href: "/apple-splash-dark-2048-2732.png",
        media:
          "(device-width: 1024px) and (device-height: 1366px) and (-webkit-device-pixel-ratio: 2)",
      },
    ],
  }),
  beforeLoad: async ({ context }) => {
    // The display choices ride along, so the page is drawn the chosen way from the first byte.
    const [auth] = await Promise.all([
      context.queryClient.ensureQueryData(authOptions()),
      context.queryClient.ensureQueryData(displayOptions()),
    ]);
    return { auth: auth as AuthState | null };
  },
  loader: async ({ context }) => {
    let trackedIds: Record<string, string | null> = {};
    if (context.auth) {
      try {
        const [ids, fingerprint] = await Promise.all([
          context.queryClient.fetchQuery(trackedIdsOptions()),
          getMyFingerprint(),
        ]);
        trackedIds = ids;
        checkCatalogFreshness(context.queryClient, fingerprint);
      } catch (err) {
        console.error("[root] getMyTrackedIds FAILED:", err, "(continuing with empty)");
      }
    }
    return { trackedIds };
  },
  staleTime: 5 * 60 * 1000,
  component: RootComponent,
  errorComponent: RootError,
  notFoundComponent: NotFound,
});

function RootDocument({ children }: { children: ReactNode }) {
  const [{ theme }] = useDisplay();
  return (
    <html lang={language()} data-theme={theme}>
      <head>
        {/* The browser bar takes the page's own background. */}
        <meta name="theme-color" content={THEMES.find(({ id }) => id === theme)?.ground} />
        <HeadContent />
      </head>
      <body className="bg-bg m-0 p-0">
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { auth, queryClient } = Route.useRouteContext();
  const router = useRouter();

  // Register service worker for PWA support + enable CSS :active on iOS Safari
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    document.addEventListener("touchstart", () => {}, { passive: true });
  }, []);

  // A tab opened before a deploy moves to the new build at its next page: see lib/new-build.ts.
  useEffect(() => followNewBuilds(router), [router]);

  // Buttons, choices and main actions sound by what part they are: see lib/sound.ts.
  useEffect(listenForSounds, []);
  const [{ sounds }] = useDisplay();
  useEffect(() => setPack(sounds), [sounds]);

  useEffect(rememberZone, []);

  // Global error handler: stale deploys + expired AT Protocol sessions
  useEffect(() => {
    const onError = (e: PromiseRejectionEvent) => {
      const msg = e.reason?.message ?? String(e.reason ?? "");
      if (/SESSION_EXPIRED/.test(msg)) {
        console.warn("[auth] session expired, forcing logout\u2026");
        e.preventDefault();
        queryClient.clear();
        clear();
        window.location.href = "/";
        return;
      }
      if (/server function/i.test(msg) || /Invalid server function ID/i.test(msg)) {
        console.warn("[version] stale client detected, reloading\u2026");
        window.location.reload();
      }
    };
    window.addEventListener("unhandledrejection", onError);
    return () => window.removeEventListener("unhandledrejection", onError);
  }, [queryClient]);

  const [showHelp, setShowHelp] = useState(false);
  const welcoming = useRouterState({
    select: (state) => state.location.pathname === "/welcome",
  });
  const [showFeedback, setShowFeedback] = useState(false);
  // Decided as the visit begins, so the offer never lands on the welcome or on a first import.
  const { trackedIds } = Route.useLoaderData();
  const [settledIn] = useState(() => Object.keys(trackedIds).length >= OFFER_FROM);

  return (
    <RootDocument>
      <GlobalShortcuts showHelp={showHelp} setShowHelp={setShowHelp} />
      <div
        className="h-dvh overflow-hidden flex flex-col relative z-[2]"
        style={{ paddingTop: "calc(var(--bar-h) + env(safe-area-inset-top))" }}
      >
        <TopBar />
        <Outlet />
        <footer className="max-sm:hidden shrink-0 border-t border-line">
          <div className="page h-8 flex items-center justify-between text-meta text-ink-3">
            <p className="m-0">
              <button type="button" className="linklike" onClick={() => setShowHelp(true)}>
                {m.shortcuts()}
              </button>
              {auth && (
                <>
                  {" \u00b7 "}
                  <button type="button" className="linklike" onClick={() => setShowFeedback(true)}>
                    {m.feedback()}
                  </button>
                </>
              )}
            </p>
            <p className="m-0">
              <Link to="/privacy">{m.privacy()}</Link>
              {" \u00b7 "}
              {m.data_from()}{" "}
              <a href="https://www.wikidata.org" target="_blank" rel="noopener noreferrer">
                Wikidata
              </a>{" "}
              {m.and()}{" "}
              <a href="https://www.igdb.com" target="_blank" rel="noopener noreferrer">
                IGDB
              </a>
            </p>
          </div>
        </footer>
        {auth && !welcoming && <BottomBar onFeedback={() => setShowFeedback(true)} />}
      </div>

      {auth && showFeedback && <FeedbackDialog onClose={() => setShowFeedback(false)} />}
      {auth && <InstallOffer unasked={settledIn && !welcoming} />}
    </RootDocument>
  );
}

function GlobalShortcuts({
  showHelp,
  setShowHelp,
}: {
  showHelp: boolean;
  setShowHelp: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  const navigate = useNavigate();

  useHotkey("?", () => setShowHelp((v) => !v));

  useHotkeySequence(["G", "C"], () => navigate({ to: "/" }));
  useHotkeySequence(["G", "S"], () => navigate({ to: "/search" }));
  useHotkeySequence(["G", "P"], () => navigate({ to: "/profile" }));

  return <HelpOverlay open={showHelp} onClose={() => setShowHelp(false)} />;
}

function RootError({ error, reset }: ErrorComponentProps) {
  useEffect(() => {
    console.error("[root] uncaught error:", error);
  }, [error]);

  return (
    <html lang={language()} data-theme="dark">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{m.something_went_wrong_donguri()}</title>
        <HeadContent />
      </head>
      <body className="bg-bg m-0 p-0">
        <div className="page py-6 text-ink">
          <h1 className="page-title">{m.something_went_wrong_2()}</h1>
          <p className="m-0 mt-1 mb-3 text-ink-2">{m.the_page_could_not_be_shown()}</p>
          <p className="m-0 flex gap-2">
            <Button variant="primary" onClick={reset}>
              {m.try_again()}
            </Button>
            <a href="/" className={buttonClass({})}>
              {m.go_home()}
            </a>
          </p>
        </div>
        <Scripts />
      </body>
    </html>
  );
}

function NotFound() {
  return (
    <PageScroll>
      <div className="page py-4 sm:py-6">
        <h1 className="page-title">{m.page_not_found()}</h1>
        <p className="m-0 mt-1 mb-3 text-ink-2">{m.there_is_nothing_at_this_address()}</p>
        <LinkButton to="/" variant="primary">
          {m.go_home()}
        </LinkButton>
      </div>
    </PageScroll>
  );
}

/** The pages the bars lead to. Any other page, reached from inside the app, offers "back". */
const TAB_PATHS = ["/", "/search", "/profile"];

const press = (path?: string) => () => {
  if (path) topIfHere(path);
};

/**
 * The bar across the top: the name, then where you can go, then you. A page that is not one of
 * those places has a link back to the page it was opened from, which returns to where that
 * page was left. Under 640 wide the places are in the bottom bar instead, and the link back
 * stands in for the name.
 */
function TopBar() {
  const { auth } = Route.useRouteContext();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const canGoBack = useCanGoBack();
  // The server cannot know what was open before, so the first drawing never offers it.
  const offersBack = useHydrated() && canGoBack && !TAB_PATHS.includes(pathname);
  const from = useRouterState({ select: (state) => cameFromPath(state.location) });
  const backTo = from === "/search" ? m.search() : from === "/" && auth ? m.catalog() : m.back();
  const randomTitle = useRandomTitle();
  // Signed out there is no bottom bar, so the places stay up here at every width.
  const place = auth ? "max-sm:hidden" : undefined;
  const step = useRouterState({
    select: (state) => (state.location.search as { step?: string }).step,
  });

  // Signing in comes back to this page (the server checks the address: lib/back-to.ts); from
  // the sign-in page, to where that was going.
  const here = useRouterState({
    select: ({ location }) =>
      location.pathname === "/login"
        ? (location.search as { to?: string }).to
        : location.pathname === "/"
          ? undefined
          : location.href,
  });

  // The welcome has nowhere else to go yet: the name, and how far along it is.
  if (pathname === "/welcome") {
    return (
      <header className="bar">
        <div className="page h-full flex items-center justify-between">
          <span className="brand">
            <AcornMark />
            <span className="wm">donguri</span>
          </span>
          {step && (
            <span className="text-meta text-ink-3">
              {m.step_n({ n: step === "kinds" ? 1 : 2 })}
            </span>
          )}
        </div>
      </header>
    );
  }

  return (
    <header className="bar">
      <div className="page h-full flex items-stretch gap-4 sm:gap-6">
        <div className="bar-start">
          <Link to="/" className={cn("brand", offersBack && "max-sm:hidden")} onClick={press("/")}>
            <AcornMark />
            <span className="wm">donguri</span>
            {/* The dev site only, so it is never taken for the live one. No build has it. */}
            {import.meta.env.DEV && (
              <span className="dev-stamp" aria-hidden="true">
                DEV
              </span>
            )}
          </Link>
          {offersBack && (
            <button
              type="button"
              className="linklike text-cell whitespace-nowrap"
              onClick={() => {
                window.history.back();
              }}
            >
              ‹ {backTo}
            </button>
          )}
        </div>

        <SearchField className="max-sm:hidden" />
        <button type="button" className="linklike text-cell max-lg:hidden" {...randomTitle}>
          {m.shuffle()}
        </button>

        <nav className="nav ml-auto" aria-label={m.main()}>
          {auth && (
            <Link
              to="/"
              activeOptions={{ exact: true, includeSearch: false }}
              className={place}
              onClick={press("/")}
            >
              {m.catalog()}
            </Link>
          )}
          <Link to="/search" className={place} onClick={press()}>
            {m.search()}
          </Link>
          {auth ? (
            <Link to="/profile" onClick={press("/profile")}>
              {auth.authMethod === "atproto" ? `@${auth.handle}` : auth.handle}
            </Link>
          ) : (
            <span className="flex items-center gap-2">
              <SoundToggle />
              <LinkButton to="/login" search={{ to: here }} size="small" onClick={press()}>
                {m.sign_in_2()}
              </LinkButton>
            </span>
          )}
        </nav>
      </div>
    </header>
  );
}

/** A phone's navigation: the same places as the top bar, under the thumb. */
function BottomBar({ onFeedback }: { onFeedback: () => void }) {
  return (
    <nav className="tabbar sm:hidden" aria-label={m.sections()}>
      <Link to="/" activeOptions={{ exact: true, includeSearch: false }} onClick={press("/")}>
        <Books size={22} />
        {m.catalog()}
      </Link>
      <Link to="/search" onClick={press()}>
        <MagnifyingGlass size={22} />
        {m.search()}
      </Link>
      <Link to="/profile" onClick={press("/profile")}>
        <User size={22} />
        {m.profile()}
      </Link>
      <button
        type="button"
        onClick={() => {
          onFeedback();
        }}
      >
        <ChatTeardropDots size={22} />
        {m.feedback()}
      </button>
    </nav>
  );
}

function SoundToggle() {
  const [on, setOn] = useState(true);

  useEffect(() => {
    setOn(soundIsOn());
  }, []);

  return (
    <Button
      icon
      size="small"
      onClick={() => {
        setSound(!on);
        setOn(!on);
      }}
      title={on ? m.turn_sound_off() : m.turn_sound_on()}
    >
      {on ? <SpeakerHigh size={14} /> : <SpeakerNone size={14} />}
    </Button>
  );
}
