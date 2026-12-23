import { createServerFn } from "@tanstack/react-start";
import { getCookie, setCookie } from "@tanstack/react-start/server";
import * as z from "zod/mini";
import { getSessionData } from "~/features/auth/auth.session";
import { canWith } from "~/features/plus/features";
import { canOf } from "~/features/plus/plus.access";
import {
  allowedLooks,
  DISPLAY_COOKIE,
  DISPLAY_MAX_AGE,
  type Display,
  parseDisplay,
  serializeDisplay,
} from "./display";

const same = (a: Display, b: Display) => serializeDisplay(a) === serializeDisplay(b);

/** The choices without the looks this person does not have. Only a paid look has to ask. */
async function theirs(asked: Display): Promise<Display> {
  if (same(allowedLooks(asked, canWith(false)), asked)) return asked;
  const session = await getSessionData();
  return session ? allowedLooks(asked, await canOf(session.userId)) : asked;
}

const keep = (display: Display) =>
  setCookie(DISPLAY_COOKIE, serializeDisplay(display), {
    path: "/",
    sameSite: "lax",
    secure: process.env.NODE_ENV !== "development",
    maxAge: DISPLAY_MAX_AGE,
  });

/** The display choices the request came with. Where Plus has ended, its looks go here. */
export const getDisplay = createServerFn({ method: "GET" }).handler(async () => {
  const asked = parseDisplay(getCookie(DISPLAY_COOKIE));
  const display = await theirs(asked);
  if (!same(display, asked)) keep(display);
  return display;
});

/**
 * Sets the same cookie the page already wrote for itself. Safari forgets a cookie written by a
 * page after seven days; one set by the server it keeps.
 */
export const keepDisplay = createServerFn({ method: "POST" })
  .validator(z.string().check(z.maxLength(256)))
  .handler(async ({ data }) => keep(await theirs(parseDisplay(data))));
