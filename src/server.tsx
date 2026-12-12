import { JoseKey } from "@atproto/jwk-jose";
import { createStartHandler, defaultStreamHandler } from "@tanstack/react-start/server";
import { catalogStatus } from "~/catalog/runs";
import { WebhookAuthError } from "./features/subscription/subscription.provider";
import { handlePaymentWebhook } from "./features/subscription/subscription.webhook";
import { cleanEnv, getPublicUrl } from "./lib/env";
import { formatSamples, productSamples } from "./metrics";
import { sitemapResponse } from "./sitemap";

const startHandler = createStartHandler(defaultStreamHandler);

const fetch = async (request: Request) => {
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
    return Response.json({ status: "ok", timestamp: new Date().toISOString() });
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

  if (url.pathname === "/api/webhooks/payment" && request.method === "POST") {
    const rawBody = await request.text();
    const signature = request.headers.get("x-signature") ?? "";
    try {
      await handlePaymentWebhook(rawBody, signature);
      return Response.json({ ok: true });
    } catch (e) {
      console.error("[webhook:payment]", e);
      const status = e instanceof WebhookAuthError ? 400 : 500;
      return Response.json({ error: "webhook failed" }, { status });
    }
  }

  if (url.pathname.startsWith("/sitemap")) {
    const sitemap = await sitemapResponse(url.pathname, getPublicUrl());
    if (sitemap) return sitemap;
  }

  // 301 redirect old /media/ paths to /catalog/
  if (url.pathname.startsWith("/media/")) {
    const newPath = url.pathname.replace(/^\/media\//, "/catalog/");
    return new Response(null, {
      status: 301,
      headers: { Location: `${newPath}${url.search}` },
    });
  }

  if (url.pathname === "/.well-known/jwks.json") {
    try {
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
      return Response.json({ error: "JWKS not configured" }, { status: 500 });
    }
  }

  return startHandler(request);
};

export default { fetch };
