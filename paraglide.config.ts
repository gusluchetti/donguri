import { paraglideVitePlugin } from "@inlang/paraglide-js";

/** Shared by the build and the tests: the words in messages/ become functions in src/paraglide. */
export const paraglide = () =>
  paraglideVitePlugin({
    project: "./project.inlang",
    outdir: "./src/paraglide",
    // A file per text lets the build leave out what a page does not use. The dev server hands
    // files over one by one, so there it is a file per language.
    outputStructure: process.env.NODE_ENV === "production" ? "message-modules" : "locale-modules",
    emitTsDeclarations: true,
    strategy: ["cookie", "preferredLanguage", "baseLocale"],
    cookieName: "donguri-language",
    cookieSameSite: "lax",
    cookieSecure: "auto",
    isServer: "import.meta.env.SSR",
  });
