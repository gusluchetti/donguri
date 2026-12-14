import { ArrowLeft, SpeakerHigh, SpeakerNone } from "@phosphor-icons/react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "~/components/Button";
import { PageScroll } from "~/components/PageScroll";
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
      <div className="max-w-[600px] mx-auto px-6 py-6 sm:py-8 flex flex-col gap-6 sm:gap-8">
        <div className="flex items-center gap-4">
          <Link
            to="/profile"
            className="text-ink-2 hover:text-ink no-underline"
            onClick={() => SoundEngine.navBack()}
          >
            <ArrowLeft size={20} weight="bold" />
          </Link>
          {/* Five quick taps: the hidden switch to the other site (see site-switch.ts). */}
          {/* biome-ignore lint/a11y/useKeyWithClickEvents: a hidden shortcut, not a control */}
          <h1 className="font-serif text-[1.6rem] font-normal m-0" onClick={() => countSwitchTap()}>
            settings
          </h1>
        </div>

        <SoundSection />
        <ConnectedSignIns />
        <AppSection />
      </div>
    </PageScroll>
  );
}

function SoundSection() {
  const [on, setOn] = useState(true);
  const [vol, setVol] = useState(1);

  useEffect(() => {
    setOn(SoundEngine.isEnabled());
    setVol(SoundEngine.getVolume());
  }, []);

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-[0.7rem] font-bold tracking-[0.12em] uppercase text-ink-3 m-0">sound</h2>
      <button
        type="button"
        onClick={() => {
          const next = SoundEngine.toggle();
          setOn(next);
          if (next) SoundEngine.toggleOn();
        }}
        className="dg-press flex items-center gap-3 bg-transparent border border-line rounded p-3 hover:border-line-strong w-full text-left"
      >
        {on ? (
          <SpeakerHigh size={20} weight="bold" className="text-accent shrink-0" />
        ) : (
          <SpeakerNone size={20} weight="bold" className="text-ink-3 shrink-0" />
        )}
        <span className="text-sm text-ink">{on ? "Sound on" : "Sound off"}</span>
      </button>
      <div className="flex items-center gap-3 px-1">
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={vol}
          disabled={!on}
          className="dg-range flex-1"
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
        <span className="text-[0.7rem] text-ink-3 tabular-nums w-8 text-right">
          {Math.round(vol * 100)}
        </span>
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
    <section className="flex flex-col gap-3">
      <h2 className="text-[0.7rem] font-bold tracking-[0.12em] uppercase text-ink-3 m-0">app</h2>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" onClick={check} disabled={state === "checking"}>
          {state === "checking" ? "checking" : "check for update"}
        </Button>
        {state === "current" && (
          <Button variant="secondary" onClick={reloadApp}>
            reload anyway
          </Button>
        )}
      </div>
      {state === "current" && (
        <p className="text-[0.75rem] text-ink-3 m-0">This is the latest version.</p>
      )}
      {state === "failed" && (
        <p className="text-[0.75rem] text-ink-3 m-0">
          Could not check. Try again when you are online.
        </p>
      )}
    </section>
  );
}

/** Where the app can be installed but is not: the way back to the offer, always there. */
function InstallEntry() {
  if (useInstallOffer() === "hidden") return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-[0.7rem] font-bold tracking-[0.12em] uppercase text-ink-3 m-0">app</h2>
      <Button variant="secondary" onClick={showInstall} className="self-start">
        add to home screen
      </Button>
    </section>
  );
}
