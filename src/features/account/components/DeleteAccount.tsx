import { useQuery } from "@tanstack/react-query";
import { clear } from "idb-keyval";
import { useId, useState } from "react";
import { Button } from "~/components/Button";
import { Choice } from "~/components/Choice";
import { Dialog } from "~/components/Dialog";
import { Field } from "~/components/Field";
import { SectionHeading } from "~/components/SectionHeading";
import { DELETE_PHRASE, deleteAccount } from "~/features/account/account.functions";
import { getConnectedSignIns } from "~/features/auth/auth.functions";
import { watchlistOptions } from "~/features/entries/entries.queries";
import { m } from "~/paraglide/messages";

/** Settings: the way out. The button only opens the dialog; the dialog asks. */
export function DeleteAccountSection() {
  const [asking, setAsking] = useState(false);
  return (
    <section className="mt-4">
      <SectionHeading>{m.danger_zone()}</SectionHeading>
      <div className="mt-3 flex justify-center">
        <Button onClick={() => setAsking(true)}>{m.delete_account()}</Button>
      </div>
      {asking && <DeleteAccountDialog onClose={() => setAsking(false)} />}
    </section>
  );
}

const ON_BLUESKY = [
  {
    value: "keep",
    get label() {
      return m.keep_it_there();
    },
  },
  {
    value: "remove",
    get label() {
      return m.remove_it_there_too();
    },
  },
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
  const confirmed = typed.trim().toLowerCase() === m.delete_phrase();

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
      setError(message || m.something_went_wrong_and_nothing_was());
      setDeleting(false);
    }
  };

  return (
    <Dialog title={m.delete_account()} onClose={deleting ? undefined : onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <p className="m-0">
          {entries ? m.delete_what_n({ count: entries.length }) : m.delete_what()}
        </p>
        <p className="meta m-0">{m.to_keep_your_catalog_close_this()}</p>

        {bluesky?.current && (
          <div>
            <p className="m-0 mb-2">{m.your_catalog_and_public_notes_are()}</p>
            <Choice
              label={m.your_catalog_on_bluesky()}
              options={ON_BLUESKY}
              value={onBluesky}
              onChange={setOnBluesky}
              disabled={deleting}
            />
          </div>
        )}
        {bluesky && !bluesky.current && (
          <p className="m-0">{m.your_catalog_and_public_notes_are_2()}</p>
        )}

        <div>
          <label htmlFor={field}>
            {m.type()} <b>{m.delete_phrase()}</b> {m.to_confirm()}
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
            {m.cancel()}
          </Button>
          <Button type="submit" variant="primary" size="small" disabled={!confirmed || deleting}>
            {deleting ? <span className="dg-ellipsis">{m.deleting()}</span> : m.delete_account()}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
