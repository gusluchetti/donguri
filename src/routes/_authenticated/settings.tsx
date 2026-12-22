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
import { THEMES } from "~/features/display/themes";
import type { ExportFormat } from "~/features/entries/entries.export";
import { exportMyEntries } from "~/features/entries/entries.functions";
import { showInstall, useInstallOffer } from "~/features/install/install";
import { isFreePack, isFreeTheme } from "~/features/plus/plus";
import { isPlusOnSale } from "~/features/plus/plus.functions";
import { latestBuild } from "~/lib/new-build";
import { pageTitle } from "~/lib/og";
import { DATA_VERSION } from "~/lib/query";
import { previewPack, setSound, soundIsOn } from "~/lib/sound";
import { PACK_NAMES, type SoundPack } from "~/lib/sound-packs";
import { getVersion } from "~/lib/version";
import { m } from "~/paraglide/messages";
import { getLocale, setLocale } from "~/paraglide/runtime";

export const Route = createFileRoute("/_authenticated/settings")({
  loader: async () => {
    const [version, onSale] = await Promise.all([getVersion(), isPlusOnSale()]);
    return { version, onSale };
  },
  head: () => ({ meta: [{ title: pageTitle(m.settings()) }] }),
  component: SettingsPage,
});

function SettingsPage() {
  const { version, onSale } = Route.useLoaderData();
  return (
    <PageScroll>
      <div className="page py-4 sm:py-6">
        <h1 className="page-title">{m.settings()}</h1>
        <div className="split">
          {onSale && <PlusSection />}
          <ThemeSection />
          <SoundSection />
          <LanguageSection />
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
      <LinkButton to="/plus" className="mt-3">
        {Route.useRouteContext().auth?.plus ? m.your_plan() : m.see_plans()}
      </LinkButton>
    </section>
  );
}

/** Beside a look that comes with Plus, for someone without it. */
const PlusMark = () => <Link to="/plus">{m.plus()}</Link>;

/** Each theme as it looks: a card that wears it. */
function ThemeSection() {
  const [{ theme: picked }, setDisplay] = useDisplay();
  const plus = Route.useRouteContext().auth?.plus;
  return (
    <section className="mt-4">
      <SectionHeading>{m.theme()}</SectionHeading>
      <fieldset className="options" aria-label={m.theme()}>
        {THEMES.map((theme) => (
          <label key={theme.id} className="option">
            <span className="look" data-theme={theme.id} aria-hidden="true">
              <b>{m.title()}</b>
              <span>{m.link()}</span>
              <i />
            </span>
            <span className="name">
              <input
                type="radio"
                name="theme"
                checked={theme.id === picked}
                disabled={!plus && !isFreeTheme(theme.id)}
                onChange={() => setDisplay({ theme: theme.id })}
              />
              {theme.name}
              {!plus && !isFreeTheme(theme.id) && <PlusMark />}
            </span>
          </label>
        ))}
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
        className="mt-3 max-w-[320px]"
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
        className="mt-3 max-w-[320px]"
      />
      <fieldset className="m-0 mt-2 border-0 p-0" aria-label={m.sounds()} disabled={!on}>
        {(Object.keys(PACK_NAMES) as SoundPack[]).map((pack) => (
          <div key={pack} className="pack">
            <label>
              <input
                type="radio"
                name="sounds"
                checked={pack === sounds}
                disabled={!plus && !isFreePack(pack)}
                onChange={() => setDisplay({ sounds: pack })}
              />
              {PACK_NAMES[pack]}
              {!plus && !isFreePack(pack) && <PlusMark />}
            </label>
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
      <SectionHeading>{m.your_data()}</SectionHeading>
      <div className="flex flex-wrap items-center gap-2 mt-3">
        <LinkButton to="/import">{m.import_()}</LinkButton>
        <Button onClick={() => download("csv")} disabled={making !== null}>
          {making === "csv" ? (
            <span className="dg-ellipsis">{m.making_the_file()}</span>
          ) : (
            m.download_csv()
          )}
        </Button>
        <Button onClick={() => download("json")} disabled={making !== null}>
          {making === "json" ? (
            <span className="dg-ellipsis">{m.making_the_file()}</span>
          ) : (
            m.download_json()
          )}
        </Button>
      </div>
      <p className="meta m-0 mt-2">{m.every_title_in_your_catalog_with()}</p>
      <p className="meta m-0 mt-2">
        <Link to="/privacy">{m.what_donguri_keeps_about_you()}</Link>
      </p>
      {failed && <p className="meta m-0 mt-2">{m.could_not_make_the_file_try()}</p>}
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
      <div className="flex flex-wrap items-center gap-2 mt-3">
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
      <Button onClick={showInstall} className="mt-3">
        {m.add_to_home_screen()}
      </Button>
    </section>
  );
}
