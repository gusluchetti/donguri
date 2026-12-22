import { paraglideVitePlugin } from "@inlang/paraglide-js";

/** Shared by the build and the tests: the words in messages/ become functions in src/paraglide. */
export const paraglide = () =>
  paraglideVitePlugin({
    project: "./project.inlang",
    outdir: "./src/paraglide",
    outputStructure: "message-modules",
    emitTsDeclarations: true,
    strategy: ["cookie", "preferredLanguage", "baseLocale"],
    cookieName: "donguri-language",
    cookieSameSite: "lax",
    cookieSecure: "auto",
    isServer: "import.meta.env.SSR",
  });
