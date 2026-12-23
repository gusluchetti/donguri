import { Dialog } from "~/components/Dialog";
import { SHORTCUT_SECTIONS, type ShortcutSection } from "~/lib/hotkeys/shortcuts";
import { m } from "~/paraglide/messages";

export function HelpOverlay({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return (
    <Dialog title={m.keyboard_shortcuts()} onClose={onClose} wide>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-6 gap-y-4">
        {SHORTCUT_SECTIONS.map((section) => (
          <ShortcutGroup key={section.title} section={section} />
        ))}
      </div>
    </Dialog>
  );
}

function ShortcutGroup({ section }: { section: ShortcutSection }) {
  return (
    <div>
      <h3 className="sh">{section.title}</h3>
      <ul className="mini">
        {section.shortcuts.map((shortcut) => (
          <li key={shortcut.description}>
            <span className="text-ink-2">{shortcut.description}</span>
            <span className="flex items-center gap-0.5 shrink-0">
              {shortcut.keys.map((key) => (
                <kbd key={key}>{key}</kbd>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
