import { At } from "@phosphor-icons/react/dist/csr/At";
import { GithubLogo } from "@phosphor-icons/react/dist/csr/GithubLogo";
import { GoogleLogo } from "@phosphor-icons/react/dist/csr/GoogleLogo";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "~/components/Button";
import { SectionHeading } from "~/components/SectionHeading";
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
  atproto: <At size={16} />,
  google: <GoogleLogo size={16} />,
  github: <GithubLogo size={16} />,
};

/** Dates read the same everywhere in the app: 2026-12-13. */
const day = (iso: string) => new Date(iso).toISOString().slice(0, 10);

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
    setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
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
    <section className="mt-4">
      <SectionHeading>Sign-ins</SectionHeading>

      {data.merge && (
        <div className="py-2 border-b border-line-strong">
          <p className="m-0">
            That {NAME[data.merge.provider]} sign-in
            {data.merge.handle ? ` (${data.merge.handle})` : ""} already has its own account, with{" "}
            {data.merge.entries} {data.merge.entries === 1 ? "title" : "titles"} in its catalog.
          </p>
          <p className="meta m-0 mt-1">
            Merging moves its catalog and sign-ins into this account and deletes the other one.
            Where both have the same title, the one edited last is kept. This cannot be undone.
          </p>
          <div className="flex gap-2 mt-2">
            <Button variant="primary" disabled={busy !== null} onClick={() => answer(true)}>
              {busy === "merge" ? <span className="dg-ellipsis">Merging</span> : "Merge accounts"}
            </Button>
            <Button disabled={busy !== null} onClick={() => answer(false)}>
              Keep them separate
            </Button>
          </div>
        </div>
      )}

      <table className="rt">
        <thead>
          <tr>
            <th>Sign-in</th>
            <th>Last used</th>
            <th>
              <span className="sr-only">Change</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {data.signIns.map((s) => (
            <tr key={s.id}>
              <td>
                <span className="tc">
                  {ICON[s.provider]}
                  <span className="min-w-0 text-ink">
                    {NAME[s.provider]}
                    {s.handle ? ` \u00b7 ${s.handle}` : ""}
                  </span>
                </span>
              </td>
              <td className="when">{day(s.lastLoginAt)}</td>
              <td className="act">
                {s.current ? (
                  "Signed in with this"
                ) : (
                  <Button
                    size="small"
                    disabled={busy !== null}
                    onClick={() => disconnect(s.id, NAME[s.provider])}
                  >
                    {busy === s.id ? <span className="dg-ellipsis">Removing</span> : "Disconnect"}
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {canConnect.length > 0 && (
        <div className="flex flex-wrap gap-2 mt-3">
          {canConnect.map((p) => (
            <Button key={p} disabled={busy !== null} onClick={() => connect(p)}>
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
        <p className="meta m-0 mt-2">
          Once you sign in with Bluesky, your catalog is saved to your Bluesky account, where it is
          public.
        </p>
      )}
      {error && (
        <p role="alert" className="m-0 mt-2 font-semibold">
          {error}
        </p>
      )}
    </section>
  );
}
