import { lazy, Suspense } from "react";
import { Button } from "~/components/Button";
import { m } from "~/paraglide/messages";
import { showInstall, useInstallOffer } from "./install";

// Most visits never show it.
const InstallDialog = lazy(() =>
  import("./InstallDialog").then((part) => ({ default: part.InstallDialog })),
);

/** The explanation, shown once on its own when `unasked` allows it, and whenever it is asked for. */
export function InstallOffer({ unasked }: { unasked: boolean }) {
  const offer = useInstallOffer();
  if (offer !== "dialog" && !(offer === "unasked" && unasked)) return null;
  return (
    <Suspense>
      <InstallDialog />
    </Suspense>
  );
}

/** A one-line reminder for people who closed the dialog with "not now". */
export function InstallBanner({ className }: { className?: string }) {
  if (useInstallOffer() !== "banner") return null;
  return (
    <div className={className}>
      <Button size="small" onClick={showInstall} className="w-full">
        {m.add_donguri_to_your_home_screen()}
      </Button>
    </div>
  );
}
