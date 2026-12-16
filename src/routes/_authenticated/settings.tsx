import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "~/components/Button";
import { Choice } from "~/components/Choice";
import { PageScroll } from "~/components/PageScroll";
import { SectionHeading } from "~/components/SectionHeading";
import { ConnectedSignIns } from "~/features/auth/components/ConnectedSignIns";
import { DeleteAccountSection } from "~/features/auth/components/DeleteAccount";
import type { ExportFormat } from "~/features/entries/entries.export";
import { exportMyEntries } from "~/features/entries/entries.functions";
import { showInstall, useInstallOffer } from "~/features/install/install";
import { pageTitle } from "~/lib/og";
import { DATA_VERSION } from "~/lib/query";
import { setSound, soundIsOn } from "~/lib/sound";
import { getVersion } from "~/lib/version";

export const Route = createFileRoute("/_authenticated/settings")({
  loader: async () => ({ version: await getVersion() }),
  head: () => ({ meta: [{ title: pageTitle("Settings") }] }),
  component: SettingsPage,
});

function SettingsPage() {
  const { version } = Route.useLoaderData();
  return (
    <PageScroll>
      <div className="page py-4 sm:py-6">
        <h1 className="page-title">Settings</h1>
        <div className="split">
          <SoundSection />
          <ConnectedSignIns />
          <YourDataSection />
          <AppSection />
          <DeleteAccountSection />
        </div>
        <p className="meta m-0 mt-6">donguri {version}</p>
      </div>
    </PageScroll>
  );
}

const ON_OFF = [
  { value: "on", label: "On" },
  { value: "off", label: "Off" },
] as const;

function SoundSection() {
  const [on, setOn] = useState(true);
  useEffect(() => setOn(soundIsOn()), []);

  return (
    <section className="mt-4">
      <SectionHeading>Sound</SectionHeading>
      <Choice
        label="Sound"
        options={ON_OFF}
        value={on ? "on" : "off"}
        onChange={(next) => {
          setSound(next === "on");
          setOn(next === "on");
        }}
        className="mt-3 max-w-[320px]"
      />
      <p className="meta m-0 mt-2">Short, quiet sounds on buttons, choices and the rating knob.</p>
    </section>
  );
}

/** Hand a file made here to the browser, which saves it as a download. */
function saveFile({ name, type, text }: { name: string; type: string; text: string }) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

function YourDataSection() {
  const [making, setMaking] = useState<ExportFormat | null>(null);
  const [failed, setFailed] = useState(false);

  const download = async (format: ExportFormat) => {
    setMaking(format);
    setFailed(false);
    try {
      saveFile(await exportMyEntries({ data: { format } }));
    } catch {
      setFailed(true);
    } finally {
      setMaking(null);
    }
  };

  return (
    <section className="mt-4">
      <SectionHeading>Your data</SectionHeading>
      <div className="flex flex-wrap items-center gap-2 mt-3">
        <Button onClick={() => download("csv")} disabled={making !== null}>
          {making === "csv" ? <span className="dg-ellipsis">Making the file</span> : "Download CSV"}
        </Button>
        <Button onClick={() => download("json")} disabled={making !== null}>
          {making === "json" ? (
            <span className="dg-ellipsis">Making the file</span>
          ) : (
            "Download JSON"
          )}
        </Button>
      </div>
      <p className="meta m-0 mt-2">
        Every title in your catalog, with its status, rating, dates and watched episodes. CSV opens
        in a spreadsheet. JSON is for other apps.
      </p>
      <p className="meta m-0 mt-2">
        <Link to="/privacy">What donguri keeps about you</Link>
      </p>
      {failed && <p className="meta m-0 mt-2">Could not make the file. Try again.</p>}
    </section>
  );
}

/** Drop everything this device has cached of the app and load it again from the server. */
async function reloadApp() {
  const registration = await navigator.serviceWorker?.getRegistration();
  await registration?.update().catch(() => {});
  for (const key of await caches.keys()) await caches.delete(key);
  window.location.reload();
}

/** The build the server is handing out now, read from the service worker file it serves. */
async function latestBuild(): Promise<string | undefined> {
  const response = await fetch("/sw.js", { cache: "no-store" });
  return /donguri-([a-z0-9]+)/.exec(await response.text())?.[1];
}

/**
 * Only in the installed app, which has no reload button and can stay open for days on an
 * old build.
 */
function AppSection() {
  const [installed, setInstalled] = useState(false);
  const [state, setState] = useState<"idle" | "checking" | "current" | "failed">("idle");

  useEffect(() => {
    setInstalled(
      window.matchMedia("(display-mode: standalone)").matches ||
        (navigator as { standalone?: boolean }).standalone === true,
    );
  }, []);

  if (!installed) return <InstallEntry />;

  const check = async () => {
    setState("checking");
    try {
      const latest = await latestBuild();
      if (latest && latest !== DATA_VERSION) await reloadApp();
      else setState("current");
    } catch {
      setState("failed");
    }
  };

  return (
    <section className="mt-4">
      <SectionHeading>App</SectionHeading>
      <div className="flex flex-wrap items-center gap-2 mt-3">
        <Button onClick={check} disabled={state === "checking"}>
          {state === "checking" ? (
            <span className="dg-ellipsis">Checking</span>
          ) : (
            "Check for update"
          )}
        </Button>
        {state === "current" && <Button onClick={reloadApp}>Reload anyway</Button>}
      </div>
      {state === "current" && <p className="meta m-0 mt-2">This is the latest version.</p>}
      {state === "failed" && (
        <p className="meta m-0 mt-2">Could not check. Try again when you are online.</p>
      )}
    </section>
  );
}

/** Where the app can be installed but is not: the way back to the offer, always there. */
function InstallEntry() {
  if (useInstallOffer() === "hidden") return null;
  return (
    <section className="mt-4">
      <SectionHeading>App</SectionHeading>
      <Button onClick={showInstall} className="mt-3">
        Add to home screen
      </Button>
    </section>
  );
}
