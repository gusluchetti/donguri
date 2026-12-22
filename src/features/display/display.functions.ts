import { createServerFn } from "@tanstack/react-start";
import { getCookie, setCookie } from "@tanstack/react-start/server";
import * as z from "zod/mini";
import { DISPLAY_COOKIE, DISPLAY_MAX_AGE, parseDisplay, serializeDisplay } from "./display";

/** The display choices the request came with. */
export const getDisplay = createServerFn({ method: "GET" }).handler(() =>
  parseDisplay(getCookie(DISPLAY_COOKIE)),
);

/**
 * Sets the same cookie the page already wrote for itself. Safari forgets a cookie written by a
 * page after seven days; one set by the server it keeps.
 */
export const keepDisplay = createServerFn({ method: "POST" })
  .validator(z.string().check(z.maxLength(256)))
  .handler(({ data }) => {
    setCookie(DISPLAY_COOKIE, serializeDisplay(parseDisplay(data)), {
      path: "/",
      sameSite: "lax",
      secure: process.env.NODE_ENV !== "development",
      maxAge: DISPLAY_MAX_AGE,
    });
  });
