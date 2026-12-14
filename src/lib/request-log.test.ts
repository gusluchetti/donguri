import { describe, expect, it, vi } from "vitest";
import { logged, note, requestLine } from "./request-log";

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

describe("logged", () => {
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
