/** Check if an input-like element is focused (for sequence guards). */
import { m } from "~/paraglide/messages";

export function isInputFocused(): boolean {
  const el = document.activeElement;
  if (!el) return false;
  const tag = el.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if ((el as HTMLElement).isContentEditable) return true;
  return false;
}

export interface ShortcutDef {
  /** Key labels for display (each element = one keycap). */
  keys: string[];
  description: string;
}

export interface ShortcutSection {
  title: string;
  shortcuts: ShortcutDef[];
}

export const SHORTCUT_SECTIONS: ShortcutSection[] = [
  {
    get title() {
      return m.global();
    },
    shortcuts: [
      {
        keys: ["?"],
        get description() {
          return m.this_help();
        },
      },
      {
        keys: ["g c"],
        get description() {
          return m.go_to_your_catalog();
        },
      },
      {
        keys: ["g s"],
        get description() {
          return m.go_to_search();
        },
      },
      {
        keys: ["g p"],
        get description() {
          return m.go_to_your_profile();
        },
      },
    ],
  },
  {
    get title() {
      return m.search();
    },
    shortcuts: [
      {
        keys: ["j / ↓", "k / ↑"],
        get description() {
          return m.cursor_down_up();
        },
      },
      {
        keys: ["Enter", "l / →"],
        get description() {
          return m.open_item();
        },
      },
      {
        keys: ["/"],
        get description() {
          return m.search();
        },
      },
      {
        keys: ["Esc"],
        get description() {
          return m.leave_the_search_box();
        },
      },
      {
        keys: ["g g", "G"],
        get description() {
          return m.first_last_item();
        },
      },
      {
        keys: ["f f", "f m", "f t", "f a", "f g"],
        get description() {
          return m.filter_all_movie_tv_anime_game();
        },
      },
      {
        keys: ["a"],
        get description() {
          return m.add_to_your_catalog();
        },
      },
    ],
  },
  {
    get title() {
      return m.title_page();
    },
    shortcuts: [
      {
        keys: ["h / ←"],
        get description() {
          return m.go_back();
        },
      },
      {
        keys: ["f"],
        get description() {
          return m.favorite();
        },
      },
      {
        keys: ["s"],
        get description() {
          return m.save();
        },
      },
      {
        keys: ["D"],
        get description() {
          return m.remove();
        },
      },
      {
        keys: ["p", "w", "d", "a"],
        get description() {
          return m.planned_started_done_archived();
        },
      },
      {
        keys: ["= N"],
        get description() {
          return m.set_rating_0_100();
        },
      },
    ],
  },
];
