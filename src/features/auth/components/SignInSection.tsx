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

/** The ways to sign in: Bluesky first, then whatever else this server can complete. */
export function SignInSection() {
  const { data: methods } = useQuery({
    queryKey: ["sign-in-methods"],
    queryFn: () => getSignInMethods(),
    staleTime: Number.POSITIVE_INFINITY,
  });
  const others = Boolean(methods?.google || methods?.github);

  return (
    <>
      <BlueskyLoginForm lastUsed={methods?.lastUsed === "atproto"} />
      {others && (
        <section className="mt-6">
          <SectionHeading>Other ways</SectionHeading>
          <div className="flex flex-col gap-2 pt-3">
            {methods?.google && (
              <OAuthButton
                provider="google"
                label="Continue with Google"
                lastUsed={methods.lastUsed === "google"}
                icon={<GoogleLogo size={16} />}
              />
            )}
            {methods?.github && (
              <OAuthButton
                provider="github"
                label="Continue with GitHub"
                lastUsed={methods.lastUsed === "github"}
                icon={<GithubLogo size={16} />}
              />
            )}
          </div>
          <p className="meta m-0 mt-2">
            With Google or GitHub, your catalog is private and kept on donguri only.
          </p>
        </section>
      )}
    </>
  );
}

/** Said beside the sign-in this browser used last, so a returning person picks the same one. */
const LAST_USED = "last used";

function BlueskyLoginForm({ lastUsed }: { lastUsed: boolean }) {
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
      const result = await initiateLogin({ data: { handle: withHandle } });
      window.location.href = result.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to initiate login");
      setLoading(false);
    }
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (handle.trim()) signIn(handle.trim());
  };

  return (
    <section className="mt-4">
      <SectionHeading end={lastUsed ? `Recommended · ${LAST_USED}` : "Recommended"}>
        Bluesky
      </SectionHeading>
      <div className="pt-3">
        {!useHandle ? (
          <Button variant="primary" disabled={loading} onClick={() => signIn()} className="w-full">
            {loading ? (
              <span className="dg-ellipsis">Opening Bluesky</span>
            ) : (
              "Sign in with Bluesky"
            )}
          </Button>
        ) : (
          <form onSubmit={onSubmit} className="flex gap-2">
            <label htmlFor={inputId} className="sr-only">
              Your handle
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
              {loading ? <span className="dg-ellipsis">Signing in</span> : "Sign in"}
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
        {useHandle ? "Sign in with Bluesky instead" : "Account on another server? Use your handle"}
      </button>
      <p className="meta m-0 mt-2">
        Your catalog is saved to your Bluesky account, in the open{" "}
        <a href="https://atproto.com" target="_blank" rel="noopener noreferrer">
          AT Protocol
        </a>{" "}
        format, so you can take it with you. Like your posts there, it is public.
      </p>
    </section>
  );
}

function OAuthButton({
  provider,
  label,
  icon,
  lastUsed,
}: {
  provider: "google" | "github";
  label: string;
  icon?: React.ReactNode;
  lastUsed: boolean;
}) {
  const [loading, setLoading] = useState(false);

  const onClick = async () => {
    setLoading(true);
    try {
      const result = await initiateOAuthLogin({ data: { provider } });
      window.location.href = result.url;
    } catch {
      setLoading(false);
    }
  };

  return (
    <Button onClick={onClick} disabled={loading} className="w-full">
      {loading ? (
        <span className="dg-ellipsis">Redirecting</span>
      ) : (
        <>
          {icon}
          {label}
          {lastUsed && <span className="font-normal text-ink-3">{` · ${LAST_USED}`}</span>}
        </>
      )}
    </Button>
  );
}
