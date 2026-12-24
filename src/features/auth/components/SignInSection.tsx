import { GithubLogo } from "@phosphor-icons/react/dist/csr/GithubLogo";
import { GoogleLogo } from "@phosphor-icons/react/dist/csr/GoogleLogo";
import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { Button } from "~/components/Button";
import { Field } from "~/components/Field";
import { SectionHeading } from "~/components/SectionHeading";
import {
  getSignInMethods,
  initiateLogin,
  initiateOAuthLogin,
} from "~/features/auth/auth.functions";
import { m } from "~/paraglide/messages";

/**
 * The ways to sign in: Bluesky first, then whatever else this server can complete. `to` is the
 * page to come back to.
 */
export function SignInSection({ to }: { to?: string }) {
  const { data: methods } = useQuery({
    queryKey: ["sign-in-methods"],
    queryFn: () => getSignInMethods(),
    staleTime: Number.POSITIVE_INFINITY,
  });
  const others = Boolean(methods?.google || methods?.github);

  return (
    <>
      <BlueskyLoginForm to={to} lastUsed={methods?.lastUsed === "atproto"} />
      {others && (
        <section className="mt-6">
          <SectionHeading>{m.other_ways()}</SectionHeading>
          <div className="flex flex-col gap-2 pt-3">
            {methods?.google && (
              <OAuthButton
                provider="google"
                to={to}
                label={m.continue_with_google()}
                lastUsed={methods.lastUsed === "google"}
                icon={<GoogleLogo size={16} />}
              />
            )}
            {methods?.github && (
              <OAuthButton
                provider="github"
                to={to}
                label={m.continue_with_github()}
                lastUsed={methods.lastUsed === "github"}
                icon={<GithubLogo size={16} />}
              />
            )}
          </div>
          <p className="meta m-0 mt-2">{m.with_google_or_github_your_catalog()}</p>
        </section>
      )}
    </>
  );
}

/** Said beside the sign-in this browser used last, so a returning person picks the same one. */
const LAST_USED = m.last_used;

function BlueskyLoginForm({ to, lastUsed }: { to?: string; lastUsed: boolean }) {
  const [handle, setHandle] = useState("");
  const [useHandle, setUseHandle] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();

  /** With no handle, Bluesky's own sign-in page asks who you are. */
  const signIn = async (withHandle?: string) => {
    setLoading(true);
    setError(null);
    try {
      const result = await initiateLogin({ data: { handle: withHandle, to } });
      window.location.href = result.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : m.failed_to_initiate_login());
      setLoading(false);
    }
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (handle.trim()) signIn(handle.trim());
  };

  return (
    <section className="mt-4">
      <SectionHeading end={lastUsed ? `${m.recommended()} · ${LAST_USED()}` : m.recommended()}>
        Bluesky
      </SectionHeading>
      <div className="pt-3">
        {!useHandle ? (
          <Button variant="primary" disabled={loading} onClick={() => signIn()} className="w-full">
            {loading ? (
              <span className="dg-ellipsis">{m.opening_bluesky()}</span>
            ) : (
              m.sign_in_with_bluesky()
            )}
          </Button>
        ) : (
          <form onSubmit={onSubmit} className="flex gap-2">
            <label htmlFor={inputId} className="sr-only">
              {m.your_handle()}
            </label>
            <Field
              id={inputId}
              value={handle}
              onChange={(e) => setHandle(e.target.value)}
              placeholder="you.example.com"
              disabled={loading}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className="flex-1 min-w-0"
            />
            <Button type="submit" variant="primary" disabled={loading || !handle.trim()}>
              {loading ? <span className="dg-ellipsis">{m.signing_in()}</span> : m.sign_in_2()}
            </Button>
          </form>
        )}
      </div>
      {error && (
        <p role="alert" className="m-0 mt-2 font-semibold">
          {error}
        </p>
      )}
      <button
        type="button"
        onClick={() => {
          setUseHandle(!useHandle);
          setError(null);
        }}
        className="linklike text-meta mt-2"
      >
        {useHandle ? m.sign_in_with_bluesky_instead() : m.account_on_another_server_use_your()}
      </button>
      <p className="meta m-0 mt-2">
        {m.your_catalog_is_saved_to_your()}{" "}
        <a href="https://atproto.com" target="_blank" rel="noopener noreferrer">
          AT Protocol
        </a>
        {m.format_so_you_can_take_it()}
      </p>
    </section>
  );
}

function OAuthButton({
  provider,
  to,
  label,
  icon,
  lastUsed,
}: {
  provider: "google" | "github";
  to?: string;
  label: string;
  icon?: React.ReactNode;
  lastUsed: boolean;
}) {
  const [loading, setLoading] = useState(false);

  const onClick = async () => {
    setLoading(true);
    try {
      const result = await initiateOAuthLogin({ data: { provider, to } });
      window.location.href = result.url;
    } catch {
      setLoading(false);
    }
  };

  return (
    <Button onClick={onClick} disabled={loading} className="w-full">
      {loading ? (
        <span className="dg-ellipsis">{m.redirecting()}</span>
      ) : (
        <>
          {icon}
          {label}
          {lastUsed && <span className="font-normal text-ink-3">{` · ${LAST_USED()}`}</span>}
        </>
      )}
    </Button>
  );
}
