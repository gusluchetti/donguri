import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "~/components/Button";
import { Dialog } from "~/components/Dialog";
import { Field } from "~/components/Field";
import { m } from "~/paraglide/messages";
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
    <Dialog title={m.share_your_profile()} onClose={onClose}>
      <div className="flex flex-col gap-3">
        {shareName ? (
          <Field
            readOnly
            value={url}
            aria-label={m.link_to_your_card()}
            className="w-full"
            onFocus={(event) => event.target.select()}
          />
        ) : (
          <p className="m-0">{m.anyone_with_the_link_can_see()}</p>
        )}

        {failed && (
          <p role="alert" className="m-0 font-semibold">
            {m.that_did_not_work_try_again()}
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
              {m.stop_sharing()}
            </Button>
            {hasSheet && (
              <Button
                type="button"
                size="small"
                // Closing the sheet without sharing is not a fault.
                onClick={() => navigator.share({ title: m.my_donguri(), url }).catch(() => {})}
              >
                {m.share()}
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
              {copied ? m.copied() : m.copy_link()}
            </Button>
          </div>
        ) : (
          <div className="flex justify-end gap-2">
            <Button type="button" size="small" onClick={onClose}>
              {m.cancel()}
            </Button>
            <Button
              type="button"
              variant="primary"
              size="small"
              disabled={busy}
              onClick={() => set(true)}
            >
              {m.make_the_link()}
            </Button>
          </div>
        )}
      </div>
    </Dialog>
  );
}
