import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "~/components/Button";
import { Dialog } from "~/components/Dialog";
import { Field } from "~/components/Field";
import { setSharing } from "./profile.functions";
import { profileDataOptions } from "./profile.queries";
import { sharePath } from "./share";

const WHAT_SHOWS =
  "your handle, the year you joined and four figures: titles in your catalog, done, average rating and done this year. No titles.";

/**
 * Sharing your profile: says what the card shows before it exists, then gives its link. A
 * device with a share sheet (a phone) offers it; every device can copy the link.
 */
export function ShareDialog({
  shareName,
  onClose,
}: {
  shareName: string | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const url = shareName ? `${window.location.origin}${sharePath(shareName)}` : "";
  const hasSheet = typeof navigator.share === "function";

  const set = async (shared: boolean) => {
    setBusy(true);
    setFailed(false);
    setCopied(false);
    try {
      const name = await setSharing({ data: shared });
      queryClient.setQueryData(profileDataOptions().queryKey, (old) =>
        old ? { ...old, shareName: name } : old,
      );
    } catch {
      setFailed(true);
    }
    setBusy(false);
  };

  return (
    <Dialog title="Share your profile" onClose={onClose}>
      <div className="flex flex-col gap-3">
        {shareName ? (
          <>
            <Field
              readOnly
              value={url}
              aria-label="Link to your card"
              className="w-full"
              onFocus={(event) => event.target.select()}
            />
            <p className="meta m-0">Anyone with this link sees {WHAT_SHOWS}</p>
          </>
        ) : (
          <p className="m-0">
            Sharing makes a small page that anyone with its link can open. It shows {WHAT_SHOWS}
          </p>
        )}

        {failed && (
          <p role="alert" className="m-0 font-semibold">
            That did not work. Try again.
          </p>
        )}

        {shareName ? (
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              size="small"
              className="mr-auto"
              disabled={busy}
              onClick={() => set(false)}
            >
              Stop sharing
            </Button>
            {hasSheet && (
              <Button
                type="button"
                size="small"
                // Closing the sheet without sharing is not a fault.
                onClick={() => navigator.share({ title: "My donguri", url }).catch(() => {})}
              >
                Share
              </Button>
            )}
            <Button
              type="button"
              variant="primary"
              size="small"
              onClick={async () => {
                await navigator.clipboard.writeText(url);
                setCopied(true);
              }}
            >
              {copied ? "Copied" : "Copy link"}
            </Button>
          </div>
        ) : (
          <div className="flex justify-end gap-2">
            <Button type="button" size="small" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              size="small"
              disabled={busy}
              onClick={() => set(true)}
            >
              Make the link
            </Button>
          </div>
        )}
      </div>
    </Dialog>
  );
}
