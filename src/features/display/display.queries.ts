import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  DEFAULT_DISPLAY,
  DISPLAY_COOKIE,
  DISPLAY_MAX_AGE,
  type Display,
  displayCookieIn,
  parseDisplay,
  serializeDisplay,
} from "./display";
import { getDisplay, keepDisplay } from "./display.functions";

/**
 * Read once: on the server from the request, in the browser from the cookie itself. The root
 * route loads it, so every page is drawn with it from the start.
 */
export function displayOptions() {
  return queryOptions({
    queryKey: ["display"],
    queryFn: () =>
      typeof document === "undefined"
        ? getDisplay()
        : parseDisplay(displayCookieIn(document.cookie)),
    staleTime: Infinity,
    gcTime: Infinity,
  });
}

/** The display choices, and a way to change one: it shows at once and is kept on the device. */
export function useDisplay() {
  const queryClient = useQueryClient();
  const { data: display = DEFAULT_DISPLAY } = useQuery(displayOptions());
  const change = (choice: Partial<Display>) => {
    const next = { ...display, ...choice };
    queryClient.setQueryData(displayOptions().queryKey, next);
    const value = serializeDisplay(next);
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    // biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is not in every browser the app runs in
    document.cookie = `${DISPLAY_COOKIE}=${value}; Path=/; Max-Age=${DISPLAY_MAX_AGE}; SameSite=Lax${secure}`;
    // With no connection the cookie above is enough; the server's copy only lasts longer.
    if (navigator.onLine) keepDisplay({ data: value }).catch(() => {});
  };
  return [display, change] as const;
}
