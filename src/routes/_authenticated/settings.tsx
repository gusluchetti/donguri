import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useId, useState } from "react";
import { Button } from "~/components/Button";
import { Choice } from "~/components/Choice";
import { PageScroll } from "~/components/PageScroll";
import { SectionHeading } from "~/components/SectionHeading";
import { ConnectedSignIns } from "~/features/auth/components/ConnectedSignIns";
import { showInstall, useInstallOffer } from "~/features/install/install";
import { pageTitle } from "~/lib/og";
import { DATA_VERSION } from "~/lib/query";
import { countSwitchTap } from "~/lib/site-switch";
import { SoundEngine } from "~/lib/sound";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({ meta: [{ title: pageTitle("Settings") }] }),
  component: SettingsPage,
});

function SettingsPage() {
  return (
    <PageScroll>
      <div className="page py-4 sm:py-6">
        {/* Five quick taps: the hidden switch to the other site (see site-switch.ts). */}
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: a hidden shortcut, not a control */}
        <h1 className="page-title" onClick={() => countSwitchTap()}>
          Settings
        </h1>
        <div className="split">
          <SoundSection />
          <ConnectedSignIns />
          <AppSection />
        </div>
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
  const [vol, setVol] = useState(1);
  const volumeId = useId();

  useEffect(() => {
    setOn(SoundEngine.isEnabled());
    setVol(SoundEngine.getVolume());
  }, []);

  return (
    <section className="mt-4">
      <SectionHeading>Sound</SectionHeading>
      <Choice
        label="Sound"
        options={ON_OFF}
        value={on ? "on" : "off"}
        onChange={(next) => {
          if ((next === "on") === on) return;
          const now = SoundEngine.toggle();
          setOn(now);
          if (now) SoundEngine.toggleOn();
        }}
        className="mt-3 max-w-[320px]"
      />
      <div className="flex items-center gap-3 mt-3 max-w-[320px]">
        <label htmlFor={volumeId} className="text-ink-2">
          Volume
        </label>
        <input
          id={volumeId}
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={vol}
          disabled={!on}
          className="range flex-1"
          onChange={(e) => {
            const v = Number.parseFloat(e.target.value);
            setVol(v);
            SoundEngine.setVolume(v);
          }}
          onMouseUp={() => {
            if (on) SoundEngine.click();
          }}
          onTouchEnd={() => {
            if (on) SoundEngine.click();
          }}
        />
        <span className="meta tabular-nums w-8 text-right">{Math.round(vol * 100)}</span>
      </div>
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
