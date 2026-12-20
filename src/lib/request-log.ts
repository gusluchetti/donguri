// One line per request on the app's output, for the machine's log collector: what was asked,
// how it went, how long it took, which account asked, the name the browser or bot gave itself,
// and the network it came from. The account is its internal id, never a handle or an email; the
// network is the address cut short, never the address. Lines are JSON with kind "app", which
// the collector turns into fields to search and chart.
import { AsyncLocalStorage } from "node:async_hooks";

type Notes = { user?: string; fn?: string; error?: string; status?: number };

const notes = new AsyncLocalStorage<Notes>();

/** Add to the current request's line. Outside a request (scripts, tests) it does nothing. */
export function note(patch: Notes): void {
  const current = notes.getStore();
  if (current) Object.assign(current, patch);
}

/** What was thrown, as the line's `error`: a message, or whatever else it was, cut short. */
export function messageOf(error: unknown): string {
  const text = error instanceof Error ? error.message || error.name : String(error);
  return text.slice(0, 500);
}

/**
 * A page whose loader fails is not thrown to the server: the router keeps the error on the
 * route and the error page is answered with 500. Called before that page is drawn, so the
 * line for the 500 says what failed. An error that carries a 4xx status (a `Refused`) was the
 * caller's mistake: `asRefused` then answers with that status.
 */
export function noteFailedRoute(matches: readonly { status: string; error?: unknown }[]): void {
  const failed = matches.find((match) => match.status === "error");
  if (!failed) return;
  const status = (failed.error as { status?: unknown } | null)?.status;
  const refused = typeof status === "number" && status >= 400 && status < 500;
  note({ error: messageOf(failed.error), status: refused ? status : undefined });
}

/** The router's 500 for a failed page, with the status the failure asked for when it was a 4xx. */
export function asRefused(response: Response): Response {
  const status = notes.getStore()?.status;
  if (!status || response.status !== 500) return response;
  return new Response(response.body, { status, headers: response.headers });
}

// Asked every few seconds by Caddy and the collector; logging them would bury everything else.
const QUIET = new Set(["/api/health", "/api/metrics"]);

/**
 * A crawler that calls itself Chrome cannot be told from a person by its name, only by what it
 * does. A person asks for a whole page a few times a visit: the first one, a reload, a new tab.
 * After that the app changes pages itself. So a network that asks for more whole pages than this
 * in an hour, signed out, is a crawler.
 */
export const PAGES_AN_HOUR = 40;
const HOUR = 60 * 60 * 1000;
/** Networks counted at once before the stale ones are dropped. */
const NETWORKS_KEPT = 5000;

type Count = { since: number; pages: number; crawler: boolean };

// Kept in memory only. The key is a network, not an address.
const networks = new Map<string, Count>();

/** An address cut to its network, the way Caddy's log cuts it: IPv4 to /24, IPv6 to /48. */
export function networkOf(address: string): string {
  const text = address.trim();
  if (text.includes(":")) return text.split(":").slice(0, 3).join(":");
  return text.split(".").slice(0, 3).join(".");
}

/**
 * Whether this network is crawling, after counting this request when it asked for a whole page.
 * A network that crawled in its last hour stays a crawler from the first page of the next.
 */
export function crawling(network: string, page: boolean, now: number = Date.now()): boolean {
  if (!network) return false;
  let count = networks.get(network);
  if (!count || now - count.since >= HOUR) {
    const carried = !!count && now - count.since < 2 * HOUR && count.pages > PAGES_AN_HOUR;
    if (!page && !carried) return false;
    if (networks.size >= NETWORKS_KEPT) {
      for (const [key, old] of networks) if (now - old.since >= 2 * HOUR) networks.delete(key);
    }
    count = { since: now, pages: 0, crawler: carried };
    networks.set(network, count);
  }
  if (page) count.pages += 1;
  return count.crawler || count.pages > PAGES_AN_HOUR;
}

/** Forget every count: for tests. */
export function forgetNetworks(): void {
  networks.clear();
}

export function requestLine(
  request: {
    method: string;
    pathname: string;
    agent?: string;
    crawler?: boolean;
    network?: string;
  },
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
    agent: request.agent,
    // Many lines from one network are one visitor, whatever name each gives.
    net: request.network || undefined,
    // Only when true: the collector then counts the request with the bots, whatever its name.
    bot: request.crawler || undefined,
    error: noted.error,
  });
}

/** The status for a request whose browser left before the answer: nginx's, which logs know. */
const CLIENT_CLOSED = 499;

/**
 * A browser that cancels a request (a reload, a second click, leaving the page) makes whatever
 * was waiting on it fail with "The connection was closed.". Nothing went wrong on the server
 * and nobody saw an error, so the line says the browser left and carries no error.
 */
function hungUp(request: Request, noted: Notes): boolean {
  if (!request.signal.aborted) return false;
  noted.error = undefined;
  return true;
}

export async function logged(
  request: Request,
  handle: (request: Request) => Promise<Response>,
): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (QUIET.has(pathname)) return handle(request);

  const noted: Notes = {};
  const started = performance.now();
  // Caddy puts the address it saw last, whatever the request claimed before it.
  const network = networkOf(request.headers.get("x-forwarded-for")?.split(",").pop() ?? "");
  const asked = {
    method: request.method,
    pathname,
    // Some scanners send names thousands of characters long.
    agent: request.headers.get("user-agent")?.slice(0, 200) ?? "",
    crawler: false,
    network,
  };
  const page =
    request.method === "GET" && (request.headers.get("accept") ?? "").includes("text/html");
  const line = (status: number) =>
    process.stdout.write(`${requestLine(asked, status, performance.now() - started, noted)}\n`);
  try {
    const response = await notes.run(noted, () => handle(request));
    // Counted after the answer, when it is known whether an account asked: those are people.
    asked.crawler = !noted.user && crawling(network, page);
    line(response.status >= 500 && hungUp(request, noted) ? CLIENT_CLOSED : response.status);
    if (!asked.crawler) return response;
    // Caddy writes its own line for the request; this header tells it what the app found.
    const marked = new Response(response.body, response);
    marked.headers.set("X-Crawler", "1");
    return marked;
  } catch (error) {
    noted.error = messageOf(error);
    line(hungUp(request, noted) ? CLIENT_CLOSED : 500);
    throw error;
  }
}
