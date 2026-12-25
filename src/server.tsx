import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createStartHandler, defaultStreamHandler } from "@tanstack/react-start/server";
import { picturesDir } from "~/catalog/files";
import { catalogStatus } from "~/catalog/runs";
import { getDb } from "~/db";
import { creemWebhook } from "~/features/plus/plus.access";
import { SHARE_PICTURE_PATH } from "~/features/profile/share";
import { sharedCard } from "~/features/profile/share.data";
import { sharePicture } from "~/features/profile/share.picture";
import { cleanEnv, getPublicUrl } from "./lib/env";
import { movedTo } from "./lib/moved";
import { asRefused, logged, messageOf, note, noteFailedRoute } from "./lib/request-log";
import { serverVersion } from "./lib/version";
import { formatSamples, productSamples } from "./metrics";
import { paraglideMiddleware } from "./paraglide/server";
import { sitemapResponse } from "./sitemap";

const startHandler = createStartHandler((page) => {
  noteFailedRoute(page.router.state.matches);
  return defaultStreamHandler(page);
});

/** Pages and server functions answer in the reader's language (lib/language.ts). */
const page = (request: Request) =>
  paraglideMiddleware(request, async () => asRefused(await startHandler(request)));

let drawing: Promise<boolean> | null = null;

/**
 * Whether this server draws pages, tried once on one that needs no database. The code of a page
 * is read when the first is asked for: here that is the health check, not the first visitor
 * after a deploy, and a build that cannot draw one is never sent any.
 */
function canDrawPages(): Promise<boolean> {
  drawing ??= page(new Request(`${getPublicUrl()}/login`))
    .then(async (response) => {
      await response.text();
      return response.ok;
    })
    .catch(() => false)
    .then((drawn) => {
      if (!drawn) drawing = null;
      return drawn;
    });
  return drawing;
}

const respond = async (request: Request) => {
  const url = new URL(request.url);

  if (url.pathname === "/.well-known/oauth-client-metadata.json") {
    const publicUrl = getPublicUrl();
    return Response.json(
      {
        client_id: `${publicUrl}/.well-known/oauth-client-metadata.json`,
        client_name: "donguri",
        client_uri: publicUrl,
        redirect_uris: [`${publicUrl}/auth/callback`],
        grant_types: ["authorization_code", "refresh_token"],
        scope: "atproto transition:generic",
        response_types: ["code"],
        application_type: "web",
        token_endpoint_auth_method: "private_key_jwt",
        token_endpoint_auth_signing_alg: "ES256",
        dpop_bound_access_tokens: true,
        jwks_uri: `${publicUrl}/.well-known/jwks.json`,
      },
      {
        headers: { "Cache-Control": "public, max-age=3600" },
      },
    );
  }

  if (url.pathname === "/api/health") {
    if (!(await canDrawPages())) return Response.json({ status: "starting" }, { status: 503 });
    return Response.json({
      status: "ok",
      version: await serverVersion(),
      timestamp: new Date().toISOString(),
    });
  }

  // For an outside monitor: answers 503 once scheduled catalog updates have stopped arriving.
  if (url.pathname === "/api/status") {
    const status = await catalogStatus();
    return Response.json(status, { status: status.stale ? 503 : 200 });
  }

  // For the machine's collector; the site's Caddy file does not let the public reach it.
  if (url.pathname === "/api/metrics") {
    return new Response(formatSamples(await productSamples()), {
      headers: { "Content-Type": "text/plain; version=0.0.4" },
    });
  }

  if (url.pathname === "/api/creem") return creemWebhook(request);

  if (url.pathname.startsWith("/sitemap")) {
    const sitemap = await sitemapResponse(url.pathname, getPublicUrl());
    if (sitemap) return sitemap;
  }

  // The picture a shared card's link shows where it is pasted. No card, no picture.
  const picture = url.pathname.match(SHARE_PICTURE_PATH);
  if (picture) {
    const card = await sharedCard(getDb(), picture[1]);
    if (!card) return new Response("Not found", { status: 404 });
    return new Response(sharePicture(card), {
      headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=600" },
    });
  }

  // Posters and covers, on a machine with no address of their own for them (IMAGES_URL).
  const poster = url.pathname.match(/^\/img\/([0-9a-f]{16}-[sl]\.(jpg|png))$/);
  if (poster) {
    const bytes = await readFile(join(picturesDir, poster[1])).catch(() => null);
    if (!bytes) return new Response("Not found", { status: 404 });
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": poster[2] === "png" ? "image/png" : "image/jpeg",
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  }

  // Addresses this site used to have, sent on for good: links and bookmarks keep working.
  const moved = movedTo(url.pathname);
  if (moved) {
    return new Response(null, { status: 301, headers: { Location: `${moved}${url.search}` } });
  }

  if (url.pathname === "/.well-known/jwks.json") {
    try {
      const { JoseKey } = await import("@atproto/jwk-jose");
      const key = await JoseKey.fromImportable(
        cleanEnv(process.env.OAUTH_PRIVATE_KEY_JWK),
        "donguri-key",
      );
      return Response.json(
        { keys: [key.publicJwk] },
        {
          headers: { "Cache-Control": "public, max-age=3600" },
        },
      );
    } catch (e) {
      console.error("[server:jwks] failed:", e);
      note({ error: messageOf(e) });
      return Response.json({ error: "JWKS not configured" }, { status: 500 });
    }
  }

  return page(request);
};

const fetch = (request: Request) => logged(request, respond);

export default { fetch };
