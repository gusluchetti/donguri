import { Export } from "@phosphor-icons/react/dist/csr/Export";
import { Button } from "~/components/Button";
import { Dialog } from "~/components/Dialog";
import { m } from "~/paraglide/messages";
import { closeInstall, install, showInstall, useInstallOffer, useOneTapInstall } from "./install";

/** The explanation, shown once on its own and again whenever it is asked for. */
export function InstallDialog() {
  const oneTap = useOneTapInstall();
  if (useInstallOffer() !== "dialog") return null;
  return (
    <Dialog title={m.add_donguri_to_your_home_screen()}>
      <ul className="m-0 pl-5 list-disc text-ink-2">
        <li>{m.full_screen_without_the_browsers_bars()}</li>
        <li>{m.opens_from_its_own_icon_like()}</li>
      </ul>
      {!oneTap && (
        <ol className="m-0 mt-3 pl-5 list-decimal">
          <li>
            {m.tap()} <Export size={16} className="inline align-text-bottom" />{" "}
            {m.share_in_safari()}
          </li>
          <li>{m.choose_add_to_home_screen()}</li>
        </ol>
      )}
      <div className="flex flex-wrap justify-end gap-2 mt-4">
        <Button size="small" onClick={() => closeInstall("never")}>
          {m.dont_show_again()}
        </Button>
        <Button
          variant={oneTap ? undefined : "primary"}
          size="small"
          onClick={() => closeInstall("later")}
        >
          {m.not_now()}
        </Button>
        {oneTap && (
          <Button variant="primary" size="small" onClick={install}>
            {m.install()}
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
        {m.add_donguri_to_your_home_screen()}
      </Button>
    </div>
  );
}
