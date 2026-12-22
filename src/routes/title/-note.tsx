import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "~/components/Button";
import { TextArea } from "~/components/Field";
import { SectionHeading } from "~/components/SectionHeading";
import { type EntryView, saveMyNote } from "~/features/entries/entries.functions";
import { libraryChanged } from "~/lib/query";
import { m } from "~/paraglide/messages";

/** As in entries.data.ts, which only the server loads. */
const NOTE_MAX = 10_000;

type Note = Pick<EntryView, "note" | "noteSpoilers" | "notePublic">;

/**
 * The note on a title. It is private; with an AT Protocol sign-in it can be published to that
 * account as a review, and taken down again.
 */
export function NoteSection({
  wikidataId,
  entry,
  canPublish,
}: {
  wikidataId: string;
  entry: Note;
  canPublish: boolean;
}) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<string | null>(null);
  const [spoilers, setSpoilers] = useState(entry.noteSpoilers);
  const [isPublic, setIsPublic] = useState(entry.notePublic);
  const [state, setState] = useState<"idle" | "saving" | "failed" | "unreached">("idle");

  const edit = () => {
    setDraft(entry.note ?? "");
    setSpoilers(entry.noteSpoilers);
    setIsPublic(entry.notePublic);
  };
  const save = async () => {
    setState("saving");
    try {
      const { reached } = await saveMyNote({
        data: { wikidataId, text: draft ?? "", spoilers, isPublic },
      });
      await libraryChanged(queryClient);
      setDraft(null);
      setState(reached ? "idle" : "unreached");
    } catch {
      setState("failed");
    }
  };

  const facts = [entry.notePublic && m.public(), entry.noteSpoilers && m.spoilers()].filter(
    Boolean,
  );
  return (
    <section className="mt-6">
      <SectionHeading
        end={
          draft === null &&
          entry.note && (
            <button type="button" className="linklike" onClick={edit}>
              {m.edit()}
            </button>
          )
        }
      >
        {m.note()}
      </SectionHeading>
      {draft !== null ? (
        <form
          className="mt-2 grid gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <TextArea
            aria-label={m.note()}
            className="w-full"
            rows={5}
            maxLength={NOTE_MAX}
            autoFocus
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            {canPublish && (
              <Button
                size="small"
                aria-pressed={isPublic}
                title={m.anyone_can_read_it_in_your()}
                onClick={() => setIsPublic(!isPublic)}
              >
                {m.public()}
              </Button>
            )}
            {canPublish && isPublic && (
              <Button size="small" aria-pressed={spoilers} onClick={() => setSpoilers(!spoilers)}>
                {m.spoilers()}
              </Button>
            )}
            <Button size="small" className="ml-auto" onClick={() => setDraft(null)}>
              {m.cancel()}
            </Button>
            <Button type="submit" size="small" variant="primary" disabled={state === "saving"}>
              {m.save()}
            </Button>
          </div>
        </form>
      ) : entry.note ? (
        <>
          <p className="m-0 mt-2 whitespace-pre-wrap break-words">{entry.note}</p>
          {facts.length > 0 && <p className="meta m-0 mt-1">{facts.join(" · ")}</p>}
        </>
      ) : (
        <Button size="small" className="mt-2" onClick={edit}>
          {m.add_note()}
        </Button>
      )}
      {state === "failed" && (
        <p role="alert" className="meta m-0 mt-1">
          {m.not_saved_try_again()}
        </p>
      )}
      {state === "unreached" && (
        <p role="alert" className="meta m-0 mt-1">
          {m.saved_here_your_bluesky_account_did()}
        </p>
      )}
    </section>
  );
}
