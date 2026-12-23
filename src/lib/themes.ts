/**
 * The themes, by the names design/tokens.css gives them. `ground` is each one's page color, for
 * the browser's own bar, which cannot read a CSS variable; design-tokens.test.ts holds it to
 * the tokens.
 */
import { m } from "~/paraglide/messages";

export const THEMES = [
  {
    id: "dark",
    get name() {
      return m.dark();
    },
    ground: "#0f1216",
  },
  {
    id: "light",
    get name() {
      return m.light();
    },
    ground: "#ffffff",
  },
  {
    id: "paper",
    get name() {
      return m.warm_paper();
    },
    ground: "#f7f0e1",
  },
  {
    id: "midnight",
    get name() {
      return m.midnight();
    },
    ground: "#04060b",
  },
  {
    id: "forest",
    get name() {
      return m.forest();
    },
    ground: "#0d1510",
  },
] as const;
export type Theme = (typeof THEMES)[number]["id"];
