import { useState } from "react";
import { Button } from "~/components/Button";
import { Choice } from "~/components/Choice";
import { Dialog } from "~/components/Dialog";
import { Field, TextArea } from "~/components/Field";
import { m } from "~/paraglide/messages";
import { FEEDBACK_TYPES, submitFeedback } from "./feedback.functions";

const TYPE_LABELS: Record<(typeof FEEDBACK_TYPES)[number], string> = {
  get bug() {
    return m.bug();
  },
  get enhancement() {
    return m.enhancement();
  },
  get question() {
    return m.question();
  },
};

type FeedbackType = (typeof FEEDBACK_TYPES)[number];

const MIN_TITLE = 3;
const MIN_DESCRIPTION = 10;
export function FeedbackDialog({ onClose }: { onClose: () => void }) {
  const [type, setType] = useState<FeedbackType>("bug");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [touched, setTouched] = useState({ title: false, description: false });
  const [status, setStatus] = useState<"idle" | "sending" | "success" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");

  const titleError = title.length < MIN_TITLE ? m.title_min({ n: MIN_TITLE }) : null;
  const descriptionError =
    description.length < MIN_DESCRIPTION ? m.description_min({ n: MIN_DESCRIPTION }) : null;
  const sending = status === "sending";
  const canSubmit = !titleError && !descriptionError && !sending;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setStatus("sending");
    setErrorMsg("");
    try {
      await submitFeedback({ data: { type, title, description } });
      setStatus("success");
      setTimeout(onClose, 2000);
    } catch (err) {
      setStatus("error");
      setErrorMsg(err instanceof Error ? err.message : m.something_went_wrong());
    }
  };

  return (
    <Dialog title={m.send_feedback()} onClose={onClose}>
      {status === "success" ? (
        <p className="m-0 py-4">
          <b>{m.sent_thank_you()}</b> {m.a_github_issue_has_been_created()}
        </p>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <Choice
            label={m.kind_of_feedback()}
            options={FEEDBACK_TYPES.map((value) => ({ value, label: TYPE_LABELS[value] }))}
            value={type}
            onChange={setType}
          />

          <div>
            <Field
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={() => setTouched((t) => ({ ...t, title: true }))}
              placeholder={m.short_summary()}
              aria-label={m.short_summary()}
              maxLength={200}
              className="w-full"
            />
            {touched.title && titleError && <p className="meta m-0 mt-1">{titleError}</p>}
          </div>

          <div>
            <TextArea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              onBlur={() => setTouched((t) => ({ ...t, description: true }))}
              placeholder={m.what_happened_what_did_you_expect()}
              aria-label={m.what_happened_what_did_you_expect()}
              rows={4}
              maxLength={5000}
              className="w-full"
            />
            {touched.description && descriptionError && (
              <p className="meta m-0 mt-1">{descriptionError}</p>
            )}
          </div>

          {status === "error" && (
            <p role="alert" className="m-0 font-semibold">
              {errorMsg}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <Button type="button" size="small" onClick={onClose}>
              {m.cancel()}
            </Button>
            <Button type="submit" variant="primary" size="small" disabled={!canSubmit}>
              {sending ? <span className="dg-ellipsis">{m.sending()}</span> : m.send()}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
