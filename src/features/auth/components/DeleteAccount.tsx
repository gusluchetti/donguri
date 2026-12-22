import { useQuery } from "@tanstack/react-query";
import { clear } from "idb-keyval";
import { useId, useState } from "react";
import { Button } from "~/components/Button";
import { Choice } from "~/components/Choice";
import { Dialog } from "~/components/Dialog";
import { Field } from "~/components/Field";
import { SectionHeading } from "~/components/SectionHeading";
import { DELETE_PHRASE, deleteAccount, getConnectedSignIns } from "~/features/auth/auth.functions";
import { watchlistOptions } from "~/features/entries/entries.queries";

/** Settings: the way out. The button only opens the dialog; the dialog asks. */
export function DeleteAccountSection() {
  const [asking, setAsking] = useState(false);
  return (
    <section className="mt-4">
      <SectionHeading>Danger zone</SectionHeading>
      <Button onClick={() => setAsking(true)} className="mt-3">
        Delete account
      </Button>
      <p className="meta m-0 mt-2">
        Removes your catalog, sign-ins and sessions from donguri. You are asked to confirm first.
      </p>
      {asking && <DeleteAccountDialog onClose={() => setAsking(false)} />}
    </section>
  );
}

const ON_BLUESKY = [
  { value: "keep", label: "Keep it there" },
  { value: "remove", label: "Remove it there too" },
] as const;

function DeleteAccountDialog({ onClose }: { onClose: () => void }) {
  const { data: account } = useQuery({
    queryKey: ["connected-sign-ins"],
    queryFn: () => getConnectedSignIns(),
  });
  const { data: entries } = useQuery(watchlistOptions());
  const [onBluesky, setOnBluesky] = useState<"keep" | "remove">("keep");
  const [typed, setTyped] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = useId();

  const bluesky = account?.signIns.find((signIn) => signIn.provider === "atproto");
  const confirmed = typed.trim().toLowerCase() === DELETE_PHRASE;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!confirmed || deleting) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteAccount({
        data: {
          confirm: DELETE_PHRASE,
          removeRecords: !!bluesky?.current && onBluesky === "remove",
        },
      });
      // Nothing of the account stays on this device either.
      await clear();
      window.location.href = "/";
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      if (message.includes("SESSION_EXPIRED")) {
        window.location.href = "/login";
        return;
      }
      setError(message || "Something went wrong, and nothing was deleted. Try again.");
      setDeleting(false);
    }
  };

  return (
    <Dialog title="Delete account" onClose={deleting ? undefined : onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <p className="m-0">
          This deletes your account on donguri: your catalog
          {entries ? ` of ${entries.length} ${entries.length === 1 ? "title" : "titles"}` : ""},
          your sign-ins and your sessions. It cannot be undone.
        </p>
        <p className="meta m-0">
          To keep your catalog, close this and download it under Your data first. Backups keep a
          copy for up to 30 days. Feedback you sent stays on GitHub.
        </p>

        {bluesky?.current && (
          <div>
            <p className="m-0 mb-2">
              Your catalog and public notes are also in your Bluesky account, where anyone can read
              them.
            </p>
            <Choice
              label="Your catalog on Bluesky"
              options={ON_BLUESKY}
              value={onBluesky}
              onChange={setOnBluesky}
              disabled={deleting}
            />
          </div>
        )}
        {bluesky && !bluesky.current && (
          <p className="m-0">
            Your catalog and public notes are also in your Bluesky account, and stay there. To
            remove them there too, sign in with Bluesky and delete your account from there.
          </p>
        )}

        <div>
          <label htmlFor={field}>
            Type <b>{DELETE_PHRASE}</b> to confirm
          </label>
          <Field
            id={field}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            disabled={deleting}
            className="w-full mt-1"
          />
        </div>

        {error && (
          <p role="alert" className="m-0 font-semibold">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <Button size="small" onClick={onClose} disabled={deleting}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" size="small" disabled={!confirmed || deleting}>
            {deleting ? <span className="dg-ellipsis">Deleting</span> : "Delete account"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
