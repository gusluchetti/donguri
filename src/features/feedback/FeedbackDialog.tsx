import { useState } from "react";
import { Button } from "~/components/Button";
import { Choice } from "~/components/Choice";
import { Field, TextArea } from "~/components/Field";
import { useHotkey } from "~/lib/hotkeys/use-hotkey";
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
  useHotkey("Escape", onClose);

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

  const handleBackdropClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) onClose();
  };

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Esc handled via useHotkey
    <div
      role="dialog"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      onClick={handleBackdropClick}
    >
      <div className="bg-surface border border-line rounded max-w-[480px] w-[92vw] max-h-[80vh] overflow-y-auto p-4 sm:p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-[0.9rem] font-semibold text-ink m-0">Send feedback</h2>
          <button
            type="button"
            onClick={onClose}
            className="dg-press text-ink-3 hover:text-ink-2 bg-transparent border-none text-lg p-2 -m-2"
          >
            &times;
          </button>
        </div>

        {status === "success" ? (
          <div className="text-center py-6">
            <p className="text-accent text-[0.9rem] font-semibold">Sent. Thank you.</p>
            <p className="text-ink-3 text-[0.75rem] mt-1">A GitHub issue has been created.</p>
          </div>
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
                maxLength={200}
                className="w-full"
              />
              {touched.title && titleError && (
                <p className="text-movie text-[0.75rem] mt-1">{titleError}</p>
              )}
            </div>

            <div>
              <TextArea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                onBlur={() => setTouched((t) => ({ ...t, description: true }))}
                placeholder="What happened? What did you expect?"
                rows={4}
                maxLength={5000}
                className="w-full"
              />
              {touched.description && descriptionError && (
                <p className="text-movie text-[0.75rem] mt-1">{descriptionError}</p>
              )}
            </div>

            {status === "error" && <p className="text-movie text-[0.8rem]">{errorMsg}</p>}

            <div className="flex justify-end gap-2 mt-1">
              <Button type="button" size="small" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="small" disabled={!canSubmit}>
                {sending ? <span className="dg-ellipsis">Sending</span> : "Send"}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
