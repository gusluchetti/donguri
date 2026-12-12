import { describe, expect, it } from "vitest";
import { formatSamples } from "./metrics";

describe("formatSamples", () => {
  it("writes one header per name and one line per sample", () => {
    const text = formatSamples([
      { name: "donguri_accounts", help: "Accounts.", value: 18 },
      { name: "donguri_active_users", help: "Seen.", labels: { days: "1" }, value: 2 },
      { name: "donguri_active_users", help: "Seen.", labels: { days: "7" }, value: 5 },
    ]);
    expect(text).toBe(
      [
        "# HELP donguri_accounts Accounts.",
        "# TYPE donguri_accounts gauge",
        "donguri_accounts 18",
        "# HELP donguri_active_users Seen.",
        "# TYPE donguri_active_users gauge",
        'donguri_active_users{days="1"} 2',
        'donguri_active_users{days="7"} 5',
        "",
      ].join("\n"),
    );
  });

  it("keeps a label value from breaking the line", () => {
    const text = formatSamples([{ name: "x", help: "X.", labels: { stage: 'a"b\nc' }, value: 1 }]);
    expect(text).toContain('x{stage="a_b_c"} 1');
  });
});
