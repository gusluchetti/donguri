import sansLatin from "@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2?url";
import serifLatin from "@fontsource-variable/source-serif-4/files/source-serif-4-latin-wght-normal.woff2?url";
import {
  Books,
  ChatTeardropDots,
  MagnifyingGlass,
  SpeakerHigh,
  SpeakerNone,
  User,
} from "@phosphor-icons/react";
import type { QueryClient } from "@tanstack/react-query";
import {
  createRootRouteWithContext,
  type ErrorComponentProps,
  HeadContent,
  Link,
  Outlet,
  Scripts,
  useCanGoBack,
  useNavigate,
  useRouterState,
} from "@tanstack/react-router";
import { clear } from "idb-keyval";
import { type ReactNode, useEffect, useState } from "react";
import { PageScroll } from "~/components/PageScroll";
import type { SessionData } from "~/features/auth/auth.functions";
import "../app.css";
import { AcornMark } from "~/components/AcornMark";
import { Button, buttonClass } from "~/components/Button";
import { LinkButton } from "~/components/LinkButton";
import { authOptions } from "~/features/auth/auth.queries";
import { getMyFingerprint } from "~/features/entries/entries.functions";
import { trackedIdsOptions } from "~/features/entries/entries.queries";
import { FeedbackDialog } from "~/features/feedback/FeedbackDialog";
import { InstallDialog } from "~/features/install/InstallOffer";
import { SearchField, useRandomTitle } from "~/features/works/components/SearchField";
import { cn } from "~/lib/cn";
import { HelpOverlay } from "~/lib/hotkeys/HelpOverlay";
import { useHotkey, useHotkeySequence } from "~/lib/hotkeys/use-hotkey";
import { ogTags, pageTitle } from "~/lib/og";
import { checkCatalogFreshness } from "~/lib/query";
import { topIfHere } from "~/lib/scroll";
import { countSwitchTap, switchSite } from "~/lib/site-switch";
import { SoundEngine } from "~/lib/sound";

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
        content: "Track movies, TV, anime and games in one catalog that stays yours.",
      },
      ...ogTags({
        title: "donguri",
        description: "Track movies, TV, anime and games in one catalog that stays yours.",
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
      { rel: "preconnect", href: "https://image.tmdb.org", crossOrigin: "anonymous" },
      { rel: "preconnect", href: "https://s4.anilist.co", crossOrigin: "anonymous" },
      { rel: "preconnect", href: "https://images.igdb.com", crossOrigin: "anonymous" },
    ],
  }),
  beforeLoad: async ({ context }) => {
    const auth = await context.queryClient.ensureQueryData(authOptions());
    return { auth: auth as SessionData | null };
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
  return (
    <html lang="en">
      <head>
        {/* The browser bar takes the page's own background: the bg token (design-tokens.test.ts). */}
        <meta name="theme-color" content="#0f1216" />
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

  // Register service worker for PWA support + enable CSS :active on iOS Safari
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    document.addEventListener("touchstart", () => {}, { passive: true });
  }, []);

  // A deploy replaces the script files, so a page opened before it asks for ones that are
  // gone. Vite reports that; loading the page again gets the new build. At most once a
  // minute, so a file that is really missing cannot cause a reload loop.
  useEffect(() => {
    const reload = () => {
      const last = Number(sessionStorage.getItem("dg-reloaded-at"));
      if (Date.now() - last < 60_000) return;
      sessionStorage.setItem("dg-reloaded-at", String(Date.now()));
      window.location.reload();
    };
    window.addEventListener("vite:preloadError", reload);
    return () => window.removeEventListener("vite:preloadError", reload);
  }, []);

  // Warm up audio engine on first user gesture (pre-renders all sound buffers)
  useEffect(() => {
    const warmup = () => {
      SoundEngine.init();
      document.removeEventListener("pointerdown", warmup, true);
      document.removeEventListener("keydown", warmup, true);
    };
    document.addEventListener("pointerdown", warmup, { capture: true });
    document.addEventListener("keydown", warmup, { capture: true });
    return () => {
      document.removeEventListener("pointerdown", warmup, true);
      document.removeEventListener("keydown", warmup, true);
    };
  }, []);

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
  const [showFeedback, setShowFeedback] = useState(false);

  return (
    <RootDocument>
      <GlobalShortcuts showHelp={showHelp} setShowHelp={setShowHelp} />
      <div
        className="h-dvh overflow-hidden flex flex-col relative z-[2]"
        style={{ paddingTop: "env(safe-area-inset-top)" }}
      >
        <TopBar onFeedback={() => setShowFeedback(true)} />
        <Outlet />
        <footer className="max-sm:hidden shrink-0 border-t border-line">
          <div className="page h-8 flex items-center justify-between text-meta text-ink-3">
            <button type="button" className="linklike" onClick={() => setShowHelp(true)}>
              Shortcuts (?)
            </button>
            <span>
              Data from{" "}
              <a href="https://www.wikidata.org" target="_blank" rel="noopener noreferrer">
                Wikidata
              </a>
            </span>
          </div>
        </footer>
        {auth && <BottomBar onFeedback={() => setShowFeedback(true)} />}
      </div>

      {auth && showFeedback && <FeedbackDialog onClose={() => setShowFeedback(false)} />}
      {auth && <InstallDialog />}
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
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>Something went wrong · donguri</title>
        <HeadContent />
      </head>
      <body className="bg-bg m-0 p-0">
        <div className="min-h-dvh flex items-center justify-center text-ink">
          <div className="text-center px-4 py-16">
            <p className="font-serif text-[2rem] font-normal text-anime mb-2">error</p>
            <p className="text-[0.9rem] text-ink-2 mb-6">Something went wrong.</p>
            <div className="flex items-center justify-center gap-3">
              <Button variant="primary" onClick={reset}>
                Try again
              </Button>
              <a href="/" className={buttonClass({})}>
                Go home
              </a>
            </div>
          </div>
        </div>
        <Scripts />
      </body>
    </html>
  );
}

function NotFound() {
  return (
    <PageScroll className="flex items-center justify-center">
      <div className="text-center px-4 py-16">
        <p className="font-serif text-[2rem] font-normal text-accent mb-2">404</p>
        <p className="text-[0.9rem] text-ink-2 mb-6">Page not found.</p>
        <LinkButton to="/" variant="primary">
          Go home
        </LinkButton>
      </div>
    </PageScroll>
  );
}

/** The pages the phone's bottom bar leads to. Anywhere else, a phone offers "back" instead. */
const TAB_PATHS = ["/", "/search", "/profile"];

const press = (path?: string) => () => {
  SoundEngine.click();
  if (path) topIfHere(path);
};

/**
 * The bar across the top: the name, then where you can go, then you. Under 640 wide the places
 * are in the bottom bar instead, and a page that is not one of them shows "back" for the name.
 */
function TopBar({ onFeedback }: { onFeedback: () => void }) {
  const { auth } = Route.useRouteContext();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const offersBack = useCanGoBack() && !TAB_PATHS.includes(pathname);
  const randomTitle = useRandomTitle();
  // Signed out there is no bottom bar, so the places stay up here at every width.
  const place = auth ? "max-sm:hidden" : undefined;

  return (
    <header className="bar">
      <div className="page h-full flex items-stretch gap-4 sm:gap-6">
        {offersBack && (
          <button
            type="button"
            className="linklike sm:hidden"
            onClick={() => {
              SoundEngine.navBack();
              window.history.back();
            }}
          >
            ‹ Back
          </button>
        )}
        <Link
          to="/"
          className={cn("brand", offersBack && "max-sm:hidden")}
          onClick={() => {
            countSwitchTap();
            press("/")();
          }}
        >
          <AcornMark />
          <span className="wm">donguri</span>
        </Link>
        {import.meta.env.DEV && (
          <Button
            size="small"
            className="self-center"
            onClick={switchSite}
            title="Go to the live site"
          >
            Dev
          </Button>
        )}

        <SearchField className="max-sm:hidden" />
        <button type="button" className="linklike text-cell max-lg:hidden" onClick={randomTitle}>
          Random title
        </button>

        <nav className="nav ml-auto" aria-label="Main">
          {auth && (
            <Link to="/" activeOptions={{ exact: true }} className={place} onClick={press("/")}>
              Catalog
            </Link>
          )}
          <Link to="/search" className={place} onClick={press()}>
            Search
          </Link>
          {auth ? (
            <>
              <button type="button" className={cn("linklike", place)} onClick={onFeedback}>
                Feedback
              </button>
              <Link to="/profile" onClick={press("/profile")}>
                {auth.authMethod === "atproto" ? `@${auth.handle}` : auth.handle}
              </Link>
            </>
          ) : (
            <span className="flex items-center gap-2">
              <SoundToggle />
              <LinkButton to="/login" size="small" onClick={press()}>
                Sign in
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
    <nav className="tabbar sm:hidden" aria-label="Main">
      <Link to="/" activeOptions={{ exact: true }} onClick={press("/")}>
        <Books size={22} />
        Catalog
      </Link>
      <Link to="/search" onClick={press()}>
        <MagnifyingGlass size={22} />
        Search
      </Link>
      <Link to="/profile" onClick={press("/profile")}>
        <User size={22} />
        Profile
      </Link>
      <button
        type="button"
        onClick={() => {
          SoundEngine.click();
          onFeedback();
        }}
      >
        <ChatTeardropDots size={22} />
        Feedback
      </button>
    </nav>
  );
}

function SoundToggle() {
  const [on, setOn] = useState(true);

  useEffect(() => {
    setOn(SoundEngine.isEnabled());
  }, []);

  return (
    <Button
      icon
      size="small"
      onClick={() => {
        const next = SoundEngine.toggle();
        setOn(next);
        if (next) SoundEngine.toggleOn();
      }}
      title={on ? "Turn sound off" : "Turn sound on"}
    >
      {on ? <SpeakerHigh size={14} /> : <SpeakerNone size={14} />}
    </Button>
  );
}
