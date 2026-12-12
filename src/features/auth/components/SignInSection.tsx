import { GithubLogo, GoogleLogo } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { Button } from "~/components/Button";
import {
  getSignInMethods,
  initiateLogin,
  initiateOAuthLogin,
} from "~/features/auth/auth.functions";

export function SignInSection() {
  // Only offer what this server can actually complete.
  const { data: methods } = useQuery({
    queryKey: ["sign-in-methods"],
    queryFn: () => getSignInMethods(),
    staleTime: Number.POSITIVE_INFINITY,
  });
  const others = Boolean(methods?.google || methods?.github);

  return (
    <div className="flex flex-col gap-3">
      <div className="text-[0.8rem] text-dg-text-secondary uppercase tracking-wider">Sign in</div>

      <BlueskyLoginForm lastUsed={methods?.lastUsed === "atproto"} />

      {others && (
        <div className="flex items-center gap-3">
          <div className="flex-1 border-t border-dg-border-subtle" />
          <span className="text-[0.75rem] text-dg-text-tertiary">or</span>
          <div className="flex-1 border-t border-dg-border-subtle" />
        </div>
      )}

      {others && (
        <div className="flex flex-col gap-2">
          {methods?.google && (
            <OAuthButton
              provider="google"
              label="Continue with Google"
              lastUsed={methods.lastUsed === "google"}
              icon={<GoogleLogo size={16} weight="bold" />}
            />
          )}
          {methods?.github && (
            <OAuthButton
              provider="github"
              label="Continue with GitHub"
              lastUsed={methods.lastUsed === "github"}
              icon={<GithubLogo size={16} weight="bold" />}
            />
          )}
        </div>
      )}
    </div>
  );
}

/** Marks the sign-in this browser used last, so a returning user picks the same one. */
function LastUsed() {
  return (
    <span className="normal-case tracking-normal text-[0.65rem] text-dg-text-secondary border border-dg-border rounded-sm px-1.5 py-px font-semibold">
      last used
    </span>
  );
}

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
    <div className="border border-dg-border-subtle rounded p-4 sm:p-5 bg-dg-surface">
      <div className="flex items-center gap-2 text-dg-text-secondary text-[0.8rem] uppercase tracking-wider mb-3">
        <a
          href="https://atproto.com"
          target="_blank"
          rel="noopener noreferrer"
          className="text-inherit no-underline hover:text-dg-accent"
        >
          AT Protocol
        </a>
        <span className="normal-case tracking-normal text-[0.65rem] text-dg-accent border border-dg-accent/30 rounded-sm px-1.5 py-px font-semibold">
          recommended
        </span>
        {lastUsed && <LastUsed />}
      </div>

      {!useHandle ? (
        <Button
          variant="accent"
          disabled={loading}
          onClick={() => signIn()}
          className="w-full py-2.5! sm:py-2!"
        >
          {loading ? <span className="dg-ellipsis">Opening Bluesky</span> : "Sign in with Bluesky"}
        </Button>
      ) : (
        <form onSubmit={onSubmit}>
          <label htmlFor={inputId} className="sr-only">
            Your handle
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id={inputId}
              type="text"
              value={handle}
              onChange={(e) => setHandle(e.target.value)}
              placeholder="you.example.com"
              disabled={loading}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className="flex-1 bg-dg-bg border border-dg-border rounded-sm px-3 py-2.5 sm:py-2 text-base sm:text-[0.85rem] text-dg-text font-mono placeholder:text-dg-text-tertiary focus:outline-none focus:border-dg-accent disabled:opacity-50"
            />
            <Button
              type="submit"
              variant="accent"
              disabled={loading || !handle.trim()}
              className="py-2.5! sm:py-2!"
            >
              {loading ? <span className="dg-ellipsis">Signing in</span> : "Sign in"}
            </Button>
          </div>
        </form>
      )}

      {error && <p className="text-dg-movie text-[0.8rem] mt-2">{error}</p>}

      <button
        type="button"
        onClick={() => {
          setUseHandle(!useHandle);
          setError(null);
        }}
        className="mt-3 p-0 bg-transparent border-0 cursor-pointer text-[0.75rem] text-dg-text-secondary underline hover:text-dg-accent"
      >
        {useHandle ? "Sign in with Bluesky instead" : "Account on another server? Use your handle"}
      </button>
      <p className="text-[0.75rem] text-dg-text-tertiary mt-2">
        Your library is stored on your own data server, so you can take it with you. Like your posts
        there, it is public.
      </p>
    </div>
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
    <Button
      variant="secondary"
      onClick={onClick}
      disabled={loading}
      className="w-full py-2.5! sm:py-2!"
    >
      {loading ? (
        <span className="dg-ellipsis">Redirecting</span>
      ) : (
        <>
          {icon}
          {label}
          {lastUsed && <LastUsed />}
        </>
      )}
    </Button>
  );
}
