import { ArrowLeft, Monitor, Moon, SpeakerHigh, SpeakerNone, Sun } from "@phosphor-icons/react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "~/components/Button";
import { NavToggle } from "~/components/NavToggle";
import { ConnectedSignIns } from "~/features/auth/components/ConnectedSignIns";
import { SoundEngine } from "~/features/catalog/catalog.sound";
import { showInstall, useInstallOffer } from "~/features/install/install";
import { pageTitle } from "~/lib/og";
import { DATA_VERSION } from "~/lib/query";
import { countSwitchTap } from "~/lib/site-switch";
import { type ThemePreference, useTheme } from "~/lib/theme";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({ meta: [{ title: pageTitle("settings — donguri") }] }),
  component: SettingsPage,
});

function SettingsPage() {
  return (
    <div className="text-dg-text flex-1 overflow-y-auto font-body">
      <div className="max-w-[600px] mx-auto px-g3 py-g3 sm:py-g4 flex flex-col gap-g3 sm:gap-g4">
        <div className="flex items-center gap-g2">
          <Link
            to="/profile"
            className="text-dg-text-secondary hover:text-dg-text no-underline"
            onClick={() => SoundEngine.navBack()}
          >
            <ArrowLeft size={20} weight="bold" />
          </Link>
          {/* Five quick taps: the hidden switch to the other site (see site-switch.ts). */}
          {/* biome-ignore lint/a11y/useKeyWithClickEvents: a hidden shortcut, not a control */}
          <h1
            className="font-display text-[1.6rem] font-normal m-0"
            onClick={() => countSwitchTap()}
          >
            settings
          </h1>
        </div>

        <SoundSection />
        <ThemeSection />
        <ConnectedSignIns />
        <AppSection />
      </div>
    </div>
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
      <h2 className="text-[0.7rem] font-bold tracking-[0.12em] uppercase text-dg-text-tertiary m-0">
        sound
      </h2>
      <button
        type="button"
        onClick={() => {
          const next = SoundEngine.toggle();
          setOn(next);
          if (next) SoundEngine.toggleOn();
        }}
        className="dg-press flex items-center gap-3 bg-transparent border border-dg-border-subtle rounded p-3 hover:border-dg-border-strong w-full text-left"
      >
        {on ? (
          <SpeakerHigh size={20} weight="bold" className="text-dg-accent shrink-0" />
        ) : (
          <SpeakerNone size={20} weight="bold" className="text-dg-text-tertiary shrink-0" />
        )}
        <span className="text-sm text-dg-text">{on ? "Sound on" : "Sound off"}</span>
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
        <span className="text-[0.7rem] text-dg-text-tertiary tabular-nums font-mono w-8 text-right">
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
      <h2 className="text-[0.7rem] font-bold tracking-[0.12em] uppercase text-dg-text-tertiary m-0">
        app
      </h2>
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
        <p className="text-[0.75rem] text-dg-text-tertiary m-0">This is the latest version.</p>
      )}
      {state === "failed" && (
        <p className="text-[0.75rem] text-dg-text-tertiary m-0">
          Could not check. Try again when you are online.
        </p>
      )}
    </section>
  );
}

/** In a Safari tab on an iPhone or iPad: the way back to the install steps, always there. */
function InstallEntry() {
  if (useInstallOffer() === "hidden") return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-[0.7rem] font-bold tracking-[0.12em] uppercase text-dg-text-tertiary m-0">
        app
      </h2>
      <Button variant="secondary" onClick={showInstall} className="self-start">
        add to home screen
      </Button>
    </section>
  );
}

const THEME_OPTIONS: { value: ThemePreference; label: string; icon: React.ReactNode }[] = [
  { value: "system", label: "System", icon: <Monitor size={14} weight="bold" /> },
  { value: "dark", label: "Dark", icon: <Moon size={14} weight="bold" /> },
  { value: "light", label: "Light", icon: <Sun size={14} weight="bold" /> },
];

function ThemeSection() {
  const { preference, setThemePreference } = useTheme();

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-[0.7rem] font-bold tracking-[0.12em] uppercase text-dg-text-tertiary m-0">
        theme
      </h2>
      <NavToggle
        options={THEME_OPTIONS}
        value={preference}
        onChange={(v) => {
          setThemePreference(v);
          SoundEngine.click();
        }}
      />
    </section>
  );
}
