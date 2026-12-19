import { Export } from "@phosphor-icons/react/dist/csr/Export";
import { Button } from "~/components/Button";
import { Dialog } from "~/components/Dialog";
import { closeInstall, install, showInstall, useInstallOffer, useOneTapInstall } from "./install";

/** The explanation, shown once on its own and again whenever it is asked for. */
export function InstallDialog() {
  const oneTap = useOneTapInstall();
  if (useInstallOffer() !== "dialog") return null;
  return (
    <Dialog title="Add donguri to your home screen">
      <ul className="m-0 pl-5 list-disc text-ink-2">
        <li>Full screen, without the browser's bars.</li>
        <li>Opens from its own icon, like any app.</li>
      </ul>
      {!oneTap && (
        <ol className="m-0 mt-3 pl-5 list-decimal">
          <li>
            Tap <Export size={16} className="inline align-text-bottom" /> Share in Safari.
          </li>
          <li>Choose "Add to Home Screen".</li>
        </ol>
      )}
      <div className="flex flex-wrap justify-end gap-2 mt-4">
        <Button size="small" onClick={() => closeInstall("never")}>
          Don't show again
        </Button>
        <Button
          variant={oneTap ? undefined : "primary"}
          size="small"
          onClick={() => closeInstall("later")}
        >
          Not now
        </Button>
        {oneTap && (
          <Button variant="primary" size="small" onClick={install}>
            Install
          </Button>
        )}
      </div>
    </Dialog>
  );
}

/** A one-line reminder for people who closed the dialog with "not now". */
export function InstallBanner({ className }: { className?: string }) {
  if (useInstallOffer() !== "banner") return null;
  return (
    <div className={className}>
      <Button size="small" onClick={showInstall} className="w-full">
        Add donguri to your home screen
      </Button>
    </div>
  );
}
