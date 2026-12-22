import { LockSimple } from "@phosphor-icons/react/dist/csr/LockSimple";
import { createFileRoute, Link } from "@tanstack/react-router";
import { clear } from "idb-keyval";
import { useEffect, useState } from "react";
import { Button } from "~/components/Button";
import { Choice } from "~/components/Choice";
import { LinkButton } from "~/components/LinkButton";
import { PageScroll } from "~/components/PageScroll";
import { SectionHeading } from "~/components/SectionHeading";
import { ConnectedSignIns } from "~/features/auth/components/ConnectedSignIns";
import { DeleteAccountSection } from "~/features/auth/components/DeleteAccount";
import { useDisplay } from "~/features/display/display.queries";
import { THEMES, type Theme } from "~/features/display/themes";
import type { ExportFormat } from "~/features/entries/entries.export";
import { exportMyEntries } from "~/features/entries/entries.functions";
import { showInstall, useInstallOffer } from "~/features/install/install";
import { isFreePack, isFreeTheme } from "~/features/plus/plus";
import { latestBuild } from "~/lib/new-build";
import { pageTitle } from "~/lib/og";
import { DATA_VERSION } from "~/lib/query";
import { previewPack, setSound, soundIsOn } from "~/lib/sound";
import { PACK_NAMES, type SoundPack } from "~/lib/sound-packs";
import { getVersion } from "~/lib/version";
import { m } from "~/paraglide/messages";
import { getLocale, setLocale } from "~/paraglide/runtime";

export const Route = createFileRoute("/_authenticated/settings")({
  loader: () => getVersion(),
  head: () => ({ meta: [{ title: pageTitle(m.settings()) }] }),
  component: SettingsPage,
});

function SettingsPage() {
  const version = Route.useLoaderData();
  return (
    <PageScroll>
      <div className="page py-4 sm:py-6">
        <h1 className="page-title">{m.settings()}</h1>
        <div className="split">
          <ThemeSection />
          <SoundSection />
          <LanguageSection />
          <PlusSection />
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
  {
    value: "on",
    get label() {
      return m.on();
    },
  },
  {
    value: "off",
    get label() {
      return m.off();
    },
  },
] as const;

function PlusSection() {
  return (
    <section className="mt-4">
      <SectionHeading>{m.plus()}</SectionHeading>
      <div className="mt-3 flex justify-center">
        <LinkButton to="/plus">
          {Route.useRouteContext().auth?.plus ? m.your_plan() : m.see_plans()}
        </LinkButton>
      </div>
    </section>
  );
}

function Look({ theme }: { theme: Theme }) {
  return (
    <span className="look" data-theme={theme} aria-hidden="true">
      <b>{m.title()}</b>
      <span>{m.link()}</span>
      <i />
    </span>
  );
}

/** Each theme as it looks: a card that wears it. A locked one leads to the plans. */
function ThemeSection() {
  const [{ theme: picked }, setDisplay] = useDisplay();
  const plus = Route.useRouteContext().auth?.plus;
  return (
    <section className="mt-4">
      <SectionHeading>{m.theme()}</SectionHeading>
      <fieldset className="options" aria-label={m.theme()}>
        {THEMES.map((theme) =>
          plus || isFreeTheme(theme.id) ? (
            <label key={theme.id} className="option">
              <Look theme={theme.id} />
              <span className="name">
                <input
                  type="radio"
                  name="theme"
                  checked={theme.id === picked}
                  onChange={() => setDisplay({ theme: theme.id })}
                />
                {theme.name}
              </span>
            </label>
          ) : (
            <Link key={theme.id} to="/plus" className="option locked">
              <Look theme={theme.id} />
              <span className="name">
                <LockSimple size={14} aria-label={m.plus()} />
                {theme.name}
              </span>
            </Link>
          ),
        )}
      </fieldset>
    </section>
  );
}

const LANGUAGES = [
  { value: "en", label: "English" },
  { value: "pt", label: "Português" },
] as const;

function LanguageSection() {
  return (
    <section className="mt-4">
      <SectionHeading>{m.language()}</SectionHeading>
      <Choice
        label={m.language()}
        options={LANGUAGES}
        value={getLocale()}
        // The copy kept on this device has words in the old one. Then the page loads again.
        onChange={(next) => clear().finally(() => setLocale(next))}
        className="mt-3"
      />
    </section>
  );
}

function SoundSection() {
  const [{ sounds }, setDisplay] = useDisplay();
  const plus = Route.useRouteContext().auth?.plus;
  const [on, setOn] = useState(true);
  useEffect(() => setOn(soundIsOn()), []);

  return (
    <section className="mt-4">
      <SectionHeading>{m.sound()}</SectionHeading>
      <Choice
        label={m.sound()}
        options={ON_OFF}
        value={on ? "on" : "off"}
        onChange={(next) => {
          setSound(next === "on");
          setOn(next === "on");
        }}
        className="mt-3"
      />
      <fieldset className="m-0 mt-2 border-0 p-0" aria-label={m.sounds()} disabled={!on}>
        {(Object.keys(PACK_NAMES) as SoundPack[]).map((pack) => (
          <div key={pack} className="pack">
            {plus || isFreePack(pack) ? (
              <label className="name">
                <input
                  type="radio"
                  name="sounds"
                  checked={pack === sounds}
                  onChange={() => setDisplay({ sounds: pack })}
                />
                {PACK_NAMES[pack]}
              </label>
            ) : (
              <Link to="/plus" className="name locked">
                <LockSimple size={14} aria-label={m.plus()} />
                {PACK_NAMES[pack]}
              </Link>
            )}
            <Button
              size="small"
              aria-label={m.play_x({ pack: PACK_NAMES[pack] })}
              onClick={() => previewPack(pack)}
            >
              {m.play()}
            </Button>
          </div>
        ))}
      </fieldset>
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

const FORMATS = { csv: "CSV", json: "JSON" } satisfies Record<ExportFormat, string>;

function YourDataSection() {
  const [making, setMaking] = useState(false);
  const [failed, setFailed] = useState(false);

  const download = async (format: ExportFormat) => {
    setMaking(true);
    setFailed(false);
    try {
      saveFile(await exportMyEntries({ data: { format } }));
    } catch {
      setFailed(true);
    } finally {
      setMaking(false);
    }
  };

  return (
    <section className="mt-4">
      <SectionHeading>{m.your_data()}</SectionHeading>
      {/* A menu more than a field: it goes back to its name once a form is picked. */}
      <select
        className="btn mx-auto mt-3 block"
        aria-label={m.export_as()}
        value=""
        disabled={making}
        onChange={(event) => download(event.target.value as ExportFormat)}
      >
        <option value="" hidden>
          {making ? m.making_the_file() : m.export_as()}
        </option>
        {Object.entries(FORMATS).map(([format, name]) => (
          <option key={format} value={format}>
            {name}
          </option>
        ))}
      </select>
      <p className="meta m-0 mt-2 text-center">
        <Link to="/privacy">{m.privacy()}</Link>
      </p>
      {failed && <p className="meta m-0 mt-2 text-center">{m.could_not_make_the_file_try()}</p>}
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
      <SectionHeading>{m.app()}</SectionHeading>
      <div className="flex flex-wrap items-center justify-center gap-2 mt-3">
        <Button onClick={check} disabled={state === "checking"}>
          {state === "checking" ? (
            <span className="dg-ellipsis">{m.checking()}</span>
          ) : (
            m.check_for_update()
          )}
        </Button>
        {state === "current" && <Button onClick={reloadApp}>{m.reload_anyway()}</Button>}
      </div>
      {state === "current" && <p className="meta m-0 mt-2">{m.this_is_the_latest_version()}</p>}
      {state === "failed" && <p className="meta m-0 mt-2">{m.could_not_check_try_again_when()}</p>}
    </section>
  );
}

/** Where the app can be installed but is not: the way back to the offer, always there. */
function InstallEntry() {
  if (useInstallOffer() === "hidden") return null;
  return (
    <section className="mt-4">
      <SectionHeading>{m.app()}</SectionHeading>
      <div className="mt-3 flex justify-center">
        <Button onClick={showInstall}>{m.add_to_home_screen()}</Button>
      </div>
    </section>
  );
}
