import type { AnyRouter } from "@tanstack/react-router";
import { DATA_VERSION } from "~/lib/query";

/** The build the server is handing out now, read from the service worker file it serves. */
export async function latestBuild(): Promise<string | undefined> {
  const response = await fetch("/sw.js", { cache: "no-store" });
  return /donguri-([a-z0-9]+)/.exec(await response.text())?.[1];
}

/**
 * A deploy replaces the script files, so a page opened before it asks for ones that are gone.
 * Such a page is never reloaded under the person's hands: the next page they go to is fetched
 * whole from the server, which brings the new build with it. The page learns of a new build
 * two ways: a script it asks for is missing (Vite reports that), or, when the tab is looked at
 * again, the server names a build other than this one.
 */
export function followNewBuilds(router: AnyRouter): () => void {
  let behind = false;
  let asked = Date.now();

  const onMissingScript = () => {
    behind = true;
    // Only fetched ahead for a link under the pointer: nothing to do until they go somewhere.
    if (!router.state.isLoading) return;
    // On the way to a page whose script is gone: load that page from the server. At most once a
    // minute, so a file that is really missing cannot cause a reload loop.
    const last = Number(sessionStorage.getItem("dg-reloaded-at"));
    if (Date.now() - last < 60_000) return;
    sessionStorage.setItem("dg-reloaded-at", String(Date.now()));
    window.location.reload();
  };

  const onLookedAt = () => {
    if (behind || document.visibilityState !== "visible" || Date.now() - asked < 5 * 60_000) return;
    asked = Date.now();
    latestBuild().then(
      (latest) => {
        if (latest && latest !== DATA_VERSION) behind = true;
      },
      () => {},
    );
  };

  // A plain click on a link to another page: keep it from the router, and the browser follows
  // the link by itself. Without this the router would first try the missing script and show its
  // error for a moment.
  const onClick = (event: MouseEvent) => {
    if (!behind || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!(link instanceof HTMLAnchorElement) || link.target || link.origin !== location.origin)
      return;
    if (link.pathname !== location.pathname) event.stopPropagation();
  };
  // Any other way to another page (a shortcut, a button).
  const stopRouter = router.subscribe("onBeforeNavigate", ({ pathChanged, toLocation }) => {
    if (behind && pathChanged) window.location.assign(toLocation.href);
  });
  window.addEventListener("click", onClick, true);
  window.addEventListener("vite:preloadError", onMissingScript);
  document.addEventListener("visibilitychange", onLookedAt);
  return () => {
    stopRouter();
    window.removeEventListener("click", onClick, true);
    window.removeEventListener("vite:preloadError", onMissingScript);
    document.removeEventListener("visibilitychange", onLookedAt);
  };
}
