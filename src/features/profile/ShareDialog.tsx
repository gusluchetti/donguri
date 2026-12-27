import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "~/components/Button";
import { Dialog } from "~/components/Dialog";
import { Field } from "~/components/Field";
import { m } from "~/paraglide/messages";
import { type ProfileData, setSharing, setYearSharing } from "./profile.functions";
import { profileDataOptions } from "./profile.queries";
import { sharePath, shareYearPath } from "./share";

/** Sharing your profile. What the card shows is on the privacy page and on the card. */
export function ShareDialog({
  shareName,
  onClose,
}: {
  shareName: string | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  return (
    <LinkDialog
      title={m.share_your_profile()}
      about={m.anyone_with_the_link_can_see()}
      label={m.link_to_your_card()}
      sheetTitle={m.my_donguri()}
      path={shareName && sharePath(shareName)}
      onClose={onClose}
      set={async (shared) => {
        const name = await setSharing({ data: shared });
        queryClient.setQueryData(
          profileDataOptions().queryKey,
          // The years go with the card.
          (old) => old && { ...old, shareName: name, sharedYears: name ? old.sharedYears : [] },
        );
      }}
    />
  );
}

/** Sharing one year in review. Its address has the card's name in it, so the card comes along. */
export function ShareYearDialog({
  year,
  profile: { shareName, sharedYears },
  onClose,
}: {
  year: number;
  profile: Pick<ProfileData, "shareName" | "sharedYears">;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const words = { year: String(year) };
  return (
    <LinkDialog
      title={m.share_your_year(words)}
      about={
        shareName
          ? m.anyone_with_the_link_can_see_your_year(words)
          : m.anyone_with_the_link_can_see_your_year_and_card(words)
      }
      label={m.link_to_your_year(words)}
      sheetTitle={m.my_year_on_donguri(words)}
      path={shareName && sharedYears.includes(year) ? shareYearPath(shareName, year) : null}
      onClose={onClose}
      set={async (shared) => {
        const name = await setYearSharing({ data: { year, shared } });
        queryClient.setQueryData(profileDataOptions().queryKey, (old) => {
          if (!old) return old;
          const others = old.sharedYears.filter((other) => other !== year);
          return name
            ? { ...old, shareName: name, sharedYears: [...others, year] }
            : { ...old, sharedYears: others };
        });
      }}
    />
  );
}

/**
 * Makes a link, then gives it. A device with a share sheet (a phone) offers it; every device can
 * copy the link. Gustavo wanted few words here.
 */
function LinkDialog({
  title,
  about,
  label,
  sheetTitle,
  path,
  set: save,
  onClose,
}: {
  title: string;
  /** Who will see what, said before the link is made. */
  about: string;
  /** What the link is, for a screen reader. */
  label: string;
  sheetTitle: string;
  /** The link's path, or null while nothing is shared. */
  path: string | null;
  set: (shared: boolean) => Promise<void>;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const url = path ? `${window.location.origin}${path}` : "";
  const hasSheet = typeof navigator.share === "function";

  const set = async (shared: boolean) => {
    setBusy(true);
    setFailed(false);
    setCopied(false);
    try {
      await save(shared);
    } catch {
      setFailed(true);
    }
    setBusy(false);
  };

  return (
    <Dialog title={title} onClose={onClose}>
      <div className="flex flex-col gap-3">
        {path ? (
          <Field
            readOnly
            value={url}
            aria-label={label}
            className="w-full"
            onFocus={(event) => event.target.select()}
          />
        ) : (
          <p className="m-0">{about}</p>
        )}

        {failed && (
          <p role="alert" className="m-0 font-semibold">
            {m.that_did_not_work_try_again()}
          </p>
        )}

        {path ? (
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
                onClick={() => navigator.share({ title: sheetTitle, url }).catch(() => {})}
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
