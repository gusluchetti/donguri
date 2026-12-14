import { useState } from "react";
import { Button } from "~/components/Button";
import { Choice } from "~/components/Choice";
import { Dialog } from "~/components/Dialog";
import { Field, TextArea } from "~/components/Field";
import { FEEDBACK_TYPES, submitFeedback } from "./feedback.functions";

const TYPE_LABELS: Record<(typeof FEEDBACK_TYPES)[number], string> = {
  bug: "Bug",
  enhancement: "Enhancement",
  question: "Question",
};

type FeedbackType = (typeof FEEDBACK_TYPES)[number];

const MIN_TITLE = 3;
const MIN_DESCRIPTION = 10;
export function FeedbackDialog({ onClose }: { onClose: () => void }) {
  const [type, setType] = useState<FeedbackType>("enhancement");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [touched, setTouched] = useState({ title: false, description: false });
  const [status, setStatus] = useState<"idle" | "sending" | "success" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");

  const titleError =
    title.length < MIN_TITLE ? `Title must be at least ${MIN_TITLE} characters` : null;
  const descriptionError =
    description.length < MIN_DESCRIPTION
      ? `Description must be at least ${MIN_DESCRIPTION} characters`
      : null;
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
      setErrorMsg(err instanceof Error ? err.message : "Something went wrong.");
    }
  };

  return (
    <Dialog title="Send feedback" onClose={onClose}>
      {status === "success" ? (
        <p className="m-0 py-4">
          <b>Sent. Thank you.</b> A GitHub issue has been created.
        </p>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <Choice
            label="Kind of feedback"
            options={FEEDBACK_TYPES.map((value) => ({ value, label: TYPE_LABELS[value] }))}
            value={type}
            onChange={setType}
          />

          <div>
            <Field
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={() => setTouched((t) => ({ ...t, title: true }))}
              placeholder="Short summary"
              aria-label="Short summary"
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
              placeholder="What happened? What did you expect?"
              aria-label="What happened? What did you expect?"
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
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="small" disabled={!canSubmit}>
              {sending ? <span className="dg-ellipsis">Sending</span> : "Send"}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
