import sansLatin from "@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2?url";
import serifLatin from "@fontsource-variable/source-serif-4/files/source-serif-4-latin-wght-normal.woff2?url";
import {
  Bookmark,
  ChatTeardropDots,
  MagnifyingGlass,
  SpeakerHigh,
  SpeakerNone,
  UserCircle,
} from "@phosphor-icons/react";
import type { QueryClient } from "@tanstack/react-query";
import {
  createRootRouteWithContext,
  type ErrorComponentProps,
  HeadContent,
  Link,
  Outlet,
  Scripts,
  useNavigate,
} from "@tanstack/react-router";
import { clear } from "idb-keyval";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { PageScroll } from "~/components/PageScroll";
import type { SessionData } from "~/features/auth/auth.functions";
import "../app.css";
import { AcornIcon } from "~/components/AcornIcon";
import { Button } from "~/components/Button";
import { IconButton } from "~/components/IconButton";
import { LinkButton } from "~/components/LinkButton";
import { logout } from "~/features/auth/auth.functions";
import { authOptions } from "~/features/auth/auth.queries";
import { getMyFingerprint } from "~/features/entries/entries.functions";
import { trackedIdsOptions } from "~/features/entries/entries.queries";
import { FeedbackDialog } from "~/features/feedback/FeedbackDialog";
import { InstallDialog } from "~/features/install/InstallOffer";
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

  const handleLogout = useCallback(async () => {
    await logout();
    queryClient.clear();
    clear();
    window.location.href = "/";
  }, [queryClient]);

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
        <nav
          className={`shrink-0 sticky top-0 z-30 ${auth ? "hidden sm:block" : ""}`}
          style={{
            background: "var(--color-bg)",
            borderBottom: "1px solid var(--color-line)",
          }}
        >
          <div className="max-w-[1100px] mx-auto px-4 sm:px-6 flex items-center justify-between h-12">
            <div className="flex items-center gap-1 sm:gap-2">
              <Link
                to="/"
                className="flex items-center no-underline cursor-pointer text-accent"
                onClick={() => {
                  SoundEngine.click();
                  countSwitchTap();
                  topIfHere("/");
                }}
              >
                <AcornIcon size={24} />
              </Link>
              {import.meta.env.DEV && (
                <button
                  type="button"
                  onClick={switchSite}
                  title="Go to the live site"
                  className="dg-press text-[0.65rem] font-bold text-movie tracking-wider bg-movie/10 border border-movie/30 rounded-sm px-1.5 py-0.5"
                >
                  DEV
                </button>
              )}

              <div className="hidden sm:flex items-center gap-1">
                {auth && (
                  <NavButton to="/" exact>
                    catalog
                  </NavButton>
                )}
                <NavButton to="/search" exact={false}>
                  search
                </NavButton>
                {auth && (
                  <NavButton to="/profile" exact>
                    profile
                  </NavButton>
                )}
                {auth && (
                  <button
                    type="button"
                    onClick={() => setShowFeedback(true)}
                    className="dg-press no-underline text-xs tracking-[0.06em] uppercase rounded-sm py-[5px] px-2 sm:px-3 border bg-transparent border-transparent text-ink-2"
                  >
                    feedback
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1">
              {auth ? (
                <>
                  <Link
                    to="/profile"
                    className="text-xs text-accent mr-2 no-underline hover:text-accent"
                    onClick={() => SoundEngine.click()}
                  >
                    {auth.authMethod === "atproto" ? `@${auth.handle}` : auth.handle}
                  </Link>
                  <div className="mx-1 w-px h-4 bg-line" />
                  <Button variant="ghost" size="compact" onClick={handleLogout}>
                    sign out
                  </Button>
                </>
              ) : (
                <>
                  <SoundToggle />
                  <LinkButton
                    to="/login"
                    variant="accent"
                    size="compact"
                    className="hidden! sm:inline-flex!"
                    onClick={() => SoundEngine.click()}
                  >
                    sign in
                  </LinkButton>
                </>
              )}
            </div>
          </div>
        </nav>
        <Outlet />
        <footer className="hidden sm:block border-t border-line px-6 py-2 shrink-0">
          <div className="max-w-[1100px] mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-[0.7rem] text-ink-3">
            <span className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowHelp(true)}
                className="dg-press text-ink-3 hover:text-ink-2 bg-transparent border-none p-0 text-[0.7rem]"
              >
                shortcuts (?)
              </button>
            </span>
            <span>
              data from{" "}
              <a
                href="https://www.wikidata.org"
                target="_blank"
                rel="noopener noreferrer"
                className="text-ink-3 underline decoration-line hover:text-ink-2"
              >
                Wikidata
              </a>
            </span>
          </div>
        </footer>
        <BottomNav onFeedback={() => setShowFeedback(true)} />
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
              <Button variant="accent" onClick={reset}>
                Try again
              </Button>
              <a
                href="/"
                className="dg-press inline-flex items-center justify-center text-[0.85rem] text-ink-2 no-underline py-2 px-4 border border-line rounded-sm"
              >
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
        <LinkButton to="/" variant="accent">
          Go home
        </LinkButton>
      </div>
    </PageScroll>
  );
}

function NavButton({
  to,
  exact,
  children,
}: {
  to: string;
  exact: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      to={to}
      activeOptions={{ exact }}
      className="dg-press no-underline text-xs tracking-[0.06em] uppercase rounded-sm py-[5px] px-2 sm:px-3 border relative"
      activeProps={{
        className: "bg-surface border-accent text-accent font-semibold",
      }}
      inactiveProps={{
        className: "bg-transparent border-transparent text-ink-2",
      }}
      onClick={() => {
        SoundEngine.click();
        topIfHere(to);
      }}
    >
      {children}
    </Link>
  );
}

function BottomNav({ onFeedback }: { onFeedback: () => void }) {
  const { auth } = Route.useRouteContext();
  const base =
    "flex-1 flex flex-col items-center justify-center gap-0.5 no-underline py-2 active:scale-95 active:opacity-80";
  const active = { className: `${base} text-accent` };
  const inactive = { className: `${base} text-ink-3` };

  if (!auth) return null;

  return (
    <nav
      className="sm:hidden shrink-0 border-t border-line z-30"
      style={{
        background: "var(--color-bg)",
        paddingBottom: "env(safe-area-inset-bottom)",
      }}
    >
      <div className="flex items-stretch h-14">
        <Link
          to="/"
          activeOptions={{ exact: true }}
          activeProps={active}
          inactiveProps={inactive}
          onClick={() => {
            SoundEngine.click();
            topIfHere("/");
          }}
        >
          <Bookmark size={22} weight="bold" />
          <span className="text-[0.625rem] uppercase tracking-wider">catalog</span>
        </Link>

        <Link
          to="/search"
          activeOptions={{ exact: false }}
          activeProps={active}
          inactiveProps={inactive}
          onClick={() => SoundEngine.click()}
        >
          <MagnifyingGlass size={22} weight="bold" />
          <span className="text-[0.625rem] uppercase tracking-wider">search</span>
        </Link>

        <Link
          to="/profile"
          activeOptions={{ exact: true }}
          activeProps={active}
          inactiveProps={inactive}
          onClick={() => {
            SoundEngine.click();
            topIfHere("/profile");
          }}
        >
          <UserCircle size={22} weight="bold" />
          <span className="text-[0.625rem] uppercase tracking-wider">profile</span>
        </Link>

        <button
          type="button"
          className={`${base} bg-transparent border-0 text-ink-3`}
          onClick={() => {
            SoundEngine.click();
            onFeedback();
          }}
        >
          <ChatTeardropDots size={22} weight="bold" />
          <span className="text-[0.625rem] uppercase tracking-wider">feedback</span>
        </button>
      </div>
    </nav>
  );
}

function SoundToggle() {
  const [on, setOn] = useState(true);

  useEffect(() => {
    setOn(SoundEngine.isEnabled());
  }, []);

  return (
    <IconButton
      size="nav"
      variant="ghost"
      onClick={() => {
        const next = SoundEngine.toggle();
        setOn(next);
        if (next) SoundEngine.toggleOn();
      }}
      style={{ color: on ? "var(--color-ink-2)" : "var(--color-ink-3)" }}
      aria-label={on ? "Mute sounds" : "Unmute sounds"}
      title={on ? "Mute sounds" : "Unmute sounds"}
    >
      {on ? <SpeakerHigh size={13} weight="bold" /> : <SpeakerNone size={13} weight="bold" />}
    </IconButton>
  );
}
