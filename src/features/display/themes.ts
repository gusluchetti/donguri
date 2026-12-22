/**
 * The themes, by the names design/tokens.css gives them. `ground` is each one's page color, for
 * the browser's own bar, which cannot read a CSS variable; design-tokens.test.ts holds it to
 * the tokens.
 */
export const THEMES = [
  { id: "dark", name: "Dark", ground: "#0f1216" },
  { id: "light", name: "Light", ground: "#ffffff" },
  { id: "paper", name: "Warm Paper", ground: "#f7f0e1" },
  { id: "midnight", name: "Midnight", ground: "#04060b" },
  { id: "forest", name: "Forest", ground: "#0d1510" },
] as const;
export type Theme = (typeof THEMES)[number]["id"];
