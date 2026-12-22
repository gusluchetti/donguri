import { useNavigate } from "@tanstack/react-router";
import { lazy, Suspense, useState } from "react";
import { Button, type ButtonLook } from "~/components/Button";
import { Dialog } from "~/components/Dialog";
import { m } from "~/paraglide/messages";

// Loaded once asked for: it can read the files of every service.
const load = () => import("./ImportStart");
const ImportStart = lazy(() => load().then((part) => ({ default: part.ImportStart })));

/** Asks where from, in a dialog; what was found has a page, which has room for it. */
export function ImportButton(look: ButtonLook) {
  const [asking, setAsking] = useState(false);
  const navigate = useNavigate();
  return (
    <>
      <Button {...look} onClick={() => setAsking(true)}>
        {m.import_()}
      </Button>
      {asking && (
        <Dialog title={m.import_()} wide onClose={() => setAsking(false)}>
          <Suspense>
            <ImportStart
              onRead={async (file) => {
                (await load()).picked.file = file;
                navigate({ to: "/import" });
              }}
            />
          </Suspense>
        </Dialog>
      )}
    </>
  );
}
