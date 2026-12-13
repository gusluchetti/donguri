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
      <div className="bg-dg-surface border border-dg-border rounded max-w-[420px] w-[92vw] p-4 font-body flex flex-col gap-3">
        <h2 className="text-[0.95rem] font-semibold text-dg-text m-0">
          Add donguri to your home screen
        </h2>
        <ul className="m-0 pl-5 list-disc text-[0.85rem] text-dg-text-secondary leading-relaxed">
          <li>Full screen, without the browser's bars.</li>
          <li>Opens from its own icon, like any app.</li>
        </ul>
        {!oneTap && (
          <ol className="m-0 pl-5 list-decimal text-[0.85rem] text-dg-text leading-relaxed">
            <li>
              Tap <Export size={16} weight="bold" className="inline align-text-bottom" /> Share in
              Safari.
            </li>
            <li>Choose "Add to Home Screen".</li>
          </ol>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" size="compact" onClick={() => closeInstall("never")}>
            don't show again
          </Button>
          <Button
            variant={oneTap ? "secondary" : "accent"}
            size="compact"
            onClick={() => closeInstall("later")}
          >
            not now
          </Button>
          {oneTap && (
            <Button variant="accent" size="compact" onClick={install}>
              install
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
    <button
      type="button"
      onClick={showInstall}
      className={`dg-press w-full text-[0.75rem] text-dg-text-secondary bg-dg-surface border border-dg-border-subtle rounded-sm py-1.5 px-3 hover:text-dg-accent ${className}`}
    >
      add donguri to your home screen
    </button>
  );
}
