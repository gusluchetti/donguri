import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "~/components/Button";
import { Dialog } from "~/components/Dialog";
import { Field } from "~/components/Field";
import { setSharing } from "./profile.functions";
import { profileDataOptions } from "./profile.queries";
import { sharePath } from "./share";

/**
 * Sharing your profile: makes the card's link, then gives it. A device with a share sheet (a
 * phone) offers it; every device can copy the link. What the card shows is on the privacy page
 * and on the card: Gustavo wanted few words here.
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
          <Field
            readOnly
            value={url}
            aria-label="Link to your card"
            className="w-full"
            onFocus={(event) => event.target.select()}
          />
        ) : (
          <p className="m-0">Anyone with the link can see your card.</p>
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
