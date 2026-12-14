import { Export } from "@phosphor-icons/react";
import { Button } from "~/components/Button";
import { closeInstall, install, showInstall, useInstallOffer, useOneTapInstall } from "./install";

/** The explanation, shown once on its own and again whenever it is asked for. */
export function InstallDialog() {
  const oneTap = useOneTapInstall();
  if (useInstallOffer() !== "dialog") return null;
  return (
    <div
      role="dialog"
      aria-label="Add donguri to your home screen"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
    >
      <div className="bg-surface border border-line rounded max-w-[420px] w-[92vw] p-4 flex flex-col gap-3">
        <h2 className="text-[0.95rem] font-semibold text-ink m-0">
          Add donguri to your home screen
        </h2>
        <ul className="m-0 pl-5 list-disc text-[0.85rem] text-ink-2 leading-relaxed">
          <li>Full screen, without the browser's bars.</li>
          <li>Opens from its own icon, like any app.</li>
        </ul>
        {!oneTap && (
          <ol className="m-0 pl-5 list-decimal text-[0.85rem] text-ink leading-relaxed">
            <li>
              Tap <Export size={16} weight="bold" className="inline align-text-bottom" /> Share in
              Safari.
            </li>
            <li>Choose "Add to Home Screen".</li>
          </ol>
        )}
        <div className="flex flex-wrap justify-end gap-2">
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
      </div>
    </div>
  );
}

/** A one-line reminder for people who closed the dialog with "not now". */
export function InstallBanner({ className = "" }: { className?: string }) {
  if (useInstallOffer() !== "banner") return null;
  return (
    <Button size="small" onClick={showInstall} className={`w-full ${className}`}>
      Add donguri to your home screen
    </Button>
  );
}
