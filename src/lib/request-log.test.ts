import { beforeEach, describe, expect, it, vi } from "vitest";
import { Refused } from "./refused";
import {
  asRefused,
  crawling,
  forgetNetworks,
  logged,
  networkOf,
  note,
  noteFailedRoute,
  PAGES_AN_HOUR,
  requestLine,
} from "./request-log";

describe("requestLine", () => {
  it("names a server function instead of its hash", () => {
    const line = JSON.parse(
      requestLine({ method: "POST", pathname: "/_serverFn/abc123" }, 200, 12.6, {
        fn: "saveEntry",
        user: "01U",
      }),
    );
    expect(line).toEqual({
      level: "info",
      kind: "app",
      method: "POST",
      path: "/_serverFn",
      fn: "saveEntry",
      status: 200,
      ms: 13,
      user: "01U",
    });
    expect(line.msg).toBeUndefined();
  });

  it("marks a failure and leaves out a function name on a page", () => {
    const line = JSON.parse(
      requestLine({ method: "GET", pathname: "/search" }, 500, 3, { fn: "x", error: "boom" }),
    );
    expect(line.level).toBe("error");
    expect(line.error).toBe("boom");
    expect(line.fn).toBeUndefined();
  });
});

describe("crawling", () => {
  beforeEach(forgetNetworks);
  const t0 = 1_800_000_000_000;
  const minute = 60_000;

  it("cuts an address to its network", () => {
    expect(networkOf(" 203.0.113.77")).toBe("203.0.113");
    expect(networkOf("2001:db8:12:34::1")).toBe("2001:db8:12");
    expect(networkOf("")).toBe("");
  });

  it("is a crawler from the page after the hour's allowance, and only that network", () => {
    for (let n = 0; n < PAGES_AN_HOUR; n++) expect(crawling("203.0.113", true, t0 + n)).toBe(false);
    expect(crawling("203.0.113", true, t0 + minute)).toBe(true);
    // What it asks for besides pages is a crawler's too.
    expect(crawling("203.0.113", false, t0 + minute)).toBe(true);
    expect(crawling("198.51.100", true, t0 + minute)).toBe(false);
  });

  it("does not count what is not a whole page, or a request with no network", () => {
    for (let n = 0; n < 500; n++) expect(crawling("203.0.113", false, t0)).toBe(false);
    for (let n = 0; n < 500; n++) expect(crawling("", true, t0)).toBe(false);
  });

  it("stays a crawler into the next hour, and is forgiven after a quiet one", () => {
    for (let n = 0; n <= PAGES_AN_HOUR; n++) crawling("203.0.113", true, t0);
    expect(crawling("203.0.113", true, t0 + 61 * minute)).toBe(true);
    // That second hour had one page: the third starts clean.
    expect(crawling("203.0.113", true, t0 + 125 * minute)).toBe(false);
  });

  it("starts clean after a long silence", () => {
    for (let n = 0; n <= PAGES_AN_HOUR; n++) crawling("203.0.113", true, t0);
    expect(crawling("203.0.113", true, t0 + 3 * 60 * minute)).toBe(false);
  });
});

describe("logged", () => {
  beforeEach(forgetNetworks);

  it("marks a signed-out network past its allowance, in the line and for Caddy", async () => {
    const out = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const ask = (address: string, user?: string) =>
      logged(
        new Request("https://x.test/title/Q1", {
          headers: {
            "User-Agent": "Mozilla/5.0 Chrome/152.0.0.0 Safari/537.36",
            Accept: "text/html,application/xhtml+xml",
            "X-Forwarded-For": `10.9.9.9, ${address}`,
          },
        }),
        async () => {
          if (user) note({ user });
          return new Response("page", { headers: { "Content-Type": "text/html" } });
        },
      );
    for (let n = 0; n < PAGES_AN_HOUR; n++) await ask("203.0.113.5");
    const person = await ask("198.51.100.7");
    const crawler = await ask("203.0.113.200");
    expect(person.headers.get("X-Crawler")).toBeNull();
    expect(crawler.headers.get("X-Crawler")).toBe("1");
    expect(await crawler.text()).toBe("page");
    expect(crawler.headers.get("Content-Type")).toBe("text/html");
    const lines = out.mock.calls.map(([text]) => JSON.parse(String(text)));
    expect(lines.filter((line) => line.bot)).toHaveLength(1);
    expect(lines.at(-1)).toMatchObject({ bot: true, path: "/title/Q1", net: "203.0.113" });
    // The network, never the address.
    expect(out.mock.calls.join("")).not.toContain("203.0.113.200");

    // An account on a busy network is a person, and its pages are not counted.
    for (let n = 0; n < PAGES_AN_HOUR * 2; n++) await ask("192.0.2.1", "01U");
    expect((await ask("192.0.2.1", "01U")).headers.get("X-Crawler")).toBeNull();
    expect((await ask("192.0.2.2")).headers.get("X-Crawler")).toBeNull();
    out.mockRestore();
  });

  it("prints one line carrying what the handler noted", async () => {
    const out = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const request = new Request("https://x.test/profile", {
      headers: { "User-Agent": `Firefox/162.0 ${"x".repeat(300)}` },
    });
    const response = await logged(request, async () => {
      await Promise.resolve();
      note({ user: "01U" });
      return new Response("ok", { status: 201 });
    });
    expect(response.status).toBe(201);
    expect(out).toHaveBeenCalledTimes(1);
    const line = JSON.parse(String(out.mock.calls[0][0]));
    expect(line).toMatchObject({ path: "/profile", status: 201, user: "01U" });
    expect(line.agent).toMatch(/^Firefox\/162\.0 x+$/);
    expect(line.agent).toHaveLength(200);
    // Nothing said where it came from: no network on the line.
    expect("net" in line).toBe(false);
    out.mockRestore();
  });

  it("says what failed when a page's loader did, though nothing was thrown", async () => {
    const out = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await logged(new Request("https://x.test/title/Q1"), async () => {
      noteFailedRoute([{ status: "success" }, { status: "error", error: new Error("no rows") }]);
      return new Response("error page", { status: 500 });
    });
    await logged(new Request("https://x.test/title/Q2"), async () => {
      noteFailedRoute([{ status: "success" }]);
      return new Response("page");
    });
    const [failed, fine] = out.mock.calls.map(([text]) => JSON.parse(String(text)));
    expect(failed).toMatchObject({ status: 500, level: "error", error: "no rows" });
    expect(fine.error).toBeUndefined();
    out.mockRestore();
  });

  it("answers a page that failed on the caller's mistake with its 4xx, not a 500", async () => {
    const out = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const page = () => new Response("error page", { status: 500 });
    const refused = await logged(new Request("https://x.test/auth/callback"), async () => {
      noteFailedRoute([{ status: "error", error: new Refused("Missing authorization code.") }]);
      return asRefused(page());
    });
    const broken = await logged(new Request("https://x.test/auth/callback?code=1"), async () => {
      noteFailedRoute([{ status: "error", error: new Error("Sign-in failed. Try again.") }]);
      return asRefused(page());
    });
    expect(refused.status).toBe(400);
    expect(await refused.text()).toBe("error page");
    expect(broken.status).toBe(500);
    const [first, second] = out.mock.calls.map(([text]) => JSON.parse(String(text)));
    expect(first).toMatchObject({
      status: 400,
      level: "info",
      error: "Missing authorization code.",
    });
    expect(second).toMatchObject({ status: 500, level: "error" });
    out.mockRestore();
  });

  it("says what was thrown when it was not an error", async () => {
    const out = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const thrown = logged(new Request("https://x.test/search"), () => Promise.reject("timed out"));
    await expect(thrown).rejects.toBe("timed out");
    expect(JSON.parse(String(out.mock.calls[0][0])).error).toBe("timed out");
    out.mockRestore();
  });

  it("does not call a browser hanging up a server error", async () => {
    const out = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const closed = () => new DOMException("The connection was closed.", "AbortError");
    const leaving = () => {
      const browser = new AbortController();
      const request = new Request("https://x.test/_serverFn/abc", { signal: browser.signal });
      return { browser, request };
    };

    // A server function: its failure is noted and answered with 500, not thrown.
    const answered = leaving();
    await logged(answered.request, async () => {
      note({ fn: "getWork" });
      answered.browser.abort(closed());
      note({ error: "The connection was closed." });
      return new Response(null, { status: 500 });
    });
    // Anything else: the failure is thrown.
    const thrown = leaving();
    await expect(
      logged(thrown.request, async () => {
        thrown.browser.abort(closed());
        throw closed();
      }),
    ).rejects.toThrow("The connection was closed.");
    // A real failure while the browser is still there stays an error.
    await logged(leaving().request, async () => {
      note({ error: "no rows" });
      return new Response(null, { status: 500 });
    });
    // An answer that was ready when the browser left is still that answer.
    const late = leaving();
    await logged(late.request, async () => {
      late.browser.abort(closed());
      return new Response("ok");
    });

    const lines = out.mock.calls.map(([text]) => JSON.parse(String(text)));
    expect(lines[0]).toMatchObject({ status: 499, level: "info", fn: "getWork" });
    expect(lines[1]).toMatchObject({ status: 499, level: "info" });
    expect("error" in lines[0] || "error" in lines[1]).toBe(false);
    expect(lines[2]).toMatchObject({ status: 500, level: "error", error: "no rows" });
    expect(lines[3].status).toBe(200);
    out.mockRestore();
  });

  it("keeps two requests at once apart", async () => {
    const out = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const one = (user: string, wait: number) =>
      logged(new Request(`https://x.test/${user}`), async () => {
        await new Promise((done) => setTimeout(done, wait));
        note({ user });
        return new Response("ok");
      });
    await Promise.all([one("a", 20), one("b", 1)]);
    const lines = out.mock.calls.map(([text]) => JSON.parse(String(text)));
    expect(lines.map((line) => `${line.path}=${line.user}`).sort()).toEqual(["/a=a", "/b=b"]);
    out.mockRestore();
  });

  it("stays silent for health checks and outside a request", async () => {
    const out = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await logged(new Request("https://x.test/api/health"), async () => new Response("ok"));
    note({ user: "nobody" });
    expect(out).not.toHaveBeenCalled();
    out.mockRestore();
  });

  it("logs a handler that throws, then lets the error through", async () => {
    const out = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await expect(
      logged(new Request("https://x.test/x"), async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(JSON.parse(String(out.mock.calls[0][0]))).toMatchObject({ status: 500, error: "boom" });
    out.mockRestore();
  });
});
