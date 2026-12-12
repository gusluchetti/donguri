import { At, GithubLogo, GoogleLogo } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "~/components/Button";
import {
  answerMerge,
  disconnectSignIn,
  getConnectedSignIns,
  getSignInMethods,
  initiateLogin,
  initiateOAuthLogin,
} from "~/features/auth/auth.functions";

const PROVIDERS = ["atproto", "google", "github"] as const;
type Provider = (typeof PROVIDERS)[number];

const NAME: Record<Provider, string> = { atproto: "Bluesky", google: "Google", github: "GitHub" };
const ICON: Record<Provider, React.ReactNode> = {
  atproto: <At size={18} weight="bold" />,
  google: <GoogleLogo size={18} weight="bold" />,
  github: <GithubLogo size={18} weight="bold" />,
};

const day = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/** Settings: the ways into this account, adding another, and merging one that has its own. */
export function ConnectedSignIns() {
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: ["connected-sign-ins"],
    queryFn: () => getConnectedSignIns(),
  });
  const { data: methods } = useQuery({
    queryKey: ["sign-in-methods"],
    queryFn: () => getSignInMethods(),
    staleTime: Number.POSITIVE_INFINITY,
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!data) return null;

  const connected = new Set(data.signIns.map((s) => s.provider));
  const canConnect = PROVIDERS.filter((p) => methods?.[p] && !connected.has(p));

  const failed = (err: unknown) => {
    setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    setBusy(null);
  };

  const connect = async (provider: Provider) => {
    setBusy(provider);
    setError(null);
    try {
      const { url } =
        provider === "atproto"
          ? await initiateLogin({ data: { connect: true } })
          : await initiateOAuthLogin({ data: { provider, connect: true } });
      window.location.href = url;
    } catch (err) {
      failed(err);
    }
  };

  const answer = async (merge: boolean) => {
    setBusy("merge");
    setError(null);
    try {
      await answerMerge({ data: { merge } });
      // A merge changes the library too, so everything on screen is out of date.
      await queryClient.invalidateQueries();
      setBusy(null);
    } catch (err) {
      failed(err);
    }
  };

  const disconnect = async (id: string, label: string) => {
    if (!window.confirm(`Disconnect ${label}? You will no longer be able to sign in with it.`)) {
      return;
    }
    setBusy(id);
    setError(null);
    try {
      await disconnectSignIn({ data: { id } });
      await queryClient.invalidateQueries({ queryKey: ["connected-sign-ins"] });
      setBusy(null);
    } catch (err) {
      failed(err);
    }
  };

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-[0.7rem] font-bold tracking-[0.12em] uppercase text-dg-text-tertiary m-0">
        sign-ins
      </h2>

      {data.merge && (
        <div className="border border-dg-accent/40 rounded p-3 flex flex-col gap-3 bg-dg-surface">
          <p className="text-sm text-dg-text m-0">
            That {NAME[data.merge.provider]} sign-in
            {data.merge.handle ? ` (${data.merge.handle})` : ""} already has its own account, with{" "}
            {data.merge.entries} {data.merge.entries === 1 ? "title" : "titles"} in its library.
          </p>
          <p className="text-[0.8rem] text-dg-text-secondary m-0">
            Merging moves its library and sign-ins into this account and deletes the other one.
            Where both have the same title, the one edited last is kept. This cannot be undone.
          </p>
          <div className="flex gap-2">
            <Button variant="accent" disabled={busy !== null} onClick={() => answer(true)}>
              {busy === "merge" ? <span className="dg-ellipsis">Merging</span> : "Merge accounts"}
            </Button>
            <Button variant="secondary" disabled={busy !== null} onClick={() => answer(false)}>
              Keep them separate
            </Button>
          </div>
        </div>
      )}

      <ul className="list-none m-0 p-0 flex flex-col gap-2">
        {data.signIns.map((s) => (
          <li
            key={s.id}
            className="flex items-center gap-3 border border-dg-border-subtle rounded p-3"
          >
            <span className="text-dg-text-secondary shrink-0">{ICON[s.provider]}</span>
            <span className="flex flex-col min-w-0 flex-1">
              <span className="text-sm text-dg-text truncate">
                {NAME[s.provider]}
                {s.handle ? ` · ${s.handle}` : ""}
              </span>
              <span className="text-[0.75rem] text-dg-text-tertiary">
                last used {day(s.lastLoginAt)}
              </span>
            </span>
            {s.current ? (
              <span className="text-[0.65rem] text-dg-accent border border-dg-accent/30 rounded-sm px-1.5 py-px font-semibold shrink-0">
                signed in with this
              </span>
            ) : (
              <Button
                variant="danger"
                size="compact"
                disabled={busy !== null}
                onClick={() => disconnect(s.id, NAME[s.provider])}
              >
                {busy === s.id ? <span className="dg-ellipsis">Removing</span> : "disconnect"}
              </Button>
            )}
          </li>
        ))}
      </ul>

      {canConnect.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {canConnect.map((p) => (
            <Button key={p} variant="secondary" disabled={busy !== null} onClick={() => connect(p)}>
              {busy === p ? (
                <span className="dg-ellipsis">Redirecting</span>
              ) : (
                <>
                  {ICON[p]}
                  Connect {NAME[p]}
                </>
              )}
            </Button>
          ))}
        </div>
      )}
      {canConnect.includes("atproto") && (
        <p className="text-[0.75rem] text-dg-text-tertiary m-0">
          Once you sign in with Bluesky, your library is stored on your own data server, where it is
          public.
        </p>
      )}
      {error && <p className="text-dg-movie text-[0.8rem] m-0">{error}</p>}
    </section>
  );
}
