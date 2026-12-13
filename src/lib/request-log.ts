// One line per request on the app's output, for the machine's log collector: what was asked,
// how it went, how long it took, and which account asked. The account is its internal id, never
// a handle or an email. Lines are JSON without a "msg" field, so the collector keeps them whole.
import { AsyncLocalStorage } from "node:async_hooks";

type Notes = { user?: string; fn?: string; error?: string };

const notes = new AsyncLocalStorage<Notes>();

/** Add to the current request's line. Outside a request (scripts, tests) it does nothing. */
export function note(patch: Notes): void {
  const current = notes.getStore();
  if (current) Object.assign(current, patch);
}

// Asked every few seconds by Caddy and the collector; logging them would bury everything else.
const QUIET = new Set(["/api/health", "/api/metrics"]);

export function requestLine(
  request: { method: string; pathname: string },
  status: number,
  ms: number,
  noted: Notes,
): string {
  const isFn = request.pathname.startsWith("/_serverFn/");
  return JSON.stringify({
    level: status >= 500 ? "error" : "info",
    kind: "app",
    method: request.method,
    // A function's address is a hash; its name says what was asked.
    path: isFn ? "/_serverFn" : request.pathname,
    fn: isFn ? noted.fn : undefined,
    status,
    ms: Math.round(ms),
    user: noted.user,
    error: noted.error,
  });
}

export async function logged(
  request: Request,
  handle: (request: Request) => Promise<Response>,
): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (QUIET.has(pathname)) return handle(request);

  const noted: Notes = {};
  const started = performance.now();
  const line = (status: number) =>
    process.stdout.write(
      `${requestLine({ method: request.method, pathname }, status, performance.now() - started, noted)}\n`,
    );
  try {
    const response = await notes.run(noted, () => handle(request));
    line(response.status);
    return response;
  } catch (error) {
    if (error instanceof Error) noted.error = error.message;
    line(500);
    throw error;
  }
}
