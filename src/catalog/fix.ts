/**
 * Makes one small fix on Wikidata itself, for the standing list in issue 322.
 * Prints what it would do; --write logs in with a bot password and does it.
 *
 *   bun run wikidata:fix claim <item> <property> <value> --ref URL [--summary TEXT] [--write]
 *   bun run wikidata:fix qualifier <item> <property> <value> <qualifier> <text> [--ref URL] [--summary TEXT] [--write]
 *
 * `claim` adds a statement whose value is an item, with the page that says so as its reference:
 * a fix is safe to make when another source confirms it. `qualifier` adds a text qualifier, such as a
 * series ordinal, to the statement that already has that value, and the reference when there is one.
 */
import { USER_AGENT } from "./api";

const API = "https://www.wikidata.org/w/api.php";
/** Wikidata's bot policy asks for a limit on edits per minute. This one is ten. */
const EDIT_PACE_MS = 6000;

interface Snak {
  datavalue?: { value: unknown };
}
interface Statement {
  id: string;
  mainsnak: Snak;
  qualifiers?: Record<string, Snak[]>;
}
export type Claims = Record<string, Statement[]>;

export type Fix =
  | { kind: "claim"; item: string; property: string; value: string; ref?: string }
  | {
      kind: "qualifier";
      ref?: string;
      item: string;
      property: string;
      value: string;
      qualifier: string;
      text: string;
    };

const itemId = (snak: Snak) => (snak.datavalue?.value as { id?: string } | undefined)?.id;

/**
 * The API calls a fix needs, in order; none when Wikidata already says it.
 * A wbsetreference step with no statement goes on the statement the step before it made.
 * The reference is the page's address and the day it was read.
 */
export function plan(
  fix: Fix,
  claims: Claims,
  today = new Date().toISOString().slice(0, 10),
): Record<string, string>[] {
  const statement = claims[fix.property]?.find((s) => itemId(s.mainsnak) === fix.value);
  const snak = (property: string, type: string, value: unknown) => [
    { snaktype: "value", property, datavalue: { type, value } },
  ];
  const retrieved = {
    time: `+${today}T00:00:00Z`,
    timezone: 0,
    before: 0,
    after: 0,
    precision: 11,
    calendarmodel: "http://www.wikidata.org/entity/Q1985727",
  };
  const reference: Record<string, string>[] = fix.ref
    ? [
        {
          action: "wbsetreference",
          snaks: JSON.stringify({
            P854: snak("P854", "string", fix.ref),
            P813: snak("P813", "time", retrieved),
          }),
        },
      ]
    : [];
  if (fix.kind === "claim") {
    if (statement) return [];
    return [
      {
        action: "wbcreateclaim",
        entity: fix.item,
        property: fix.property,
        snaktype: "value",
        value: JSON.stringify({ "entity-type": "item", "numeric-id": Number(fix.value.slice(1)) }),
      },
      ...reference,
    ];
  }
  if (!statement) throw new Error(`${fix.item} has no ${fix.property} statement for ${fix.value}`);
  const existing = statement.qualifiers?.[fix.qualifier]?.map((q) => q.datavalue?.value);
  if (existing?.includes(fix.text)) return [];
  // Someone chose the value that is there. Changing it is not an obvious fix.
  if (existing?.length) {
    throw new Error(`${fix.qualifier} is already ${JSON.stringify(existing)}; not overwriting`);
  }
  return [
    {
      action: "wbsetqualifier",
      claim: statement.id,
      property: fix.qualifier,
      snaktype: "value",
      value: JSON.stringify(fix.text),
    },
    ...reference.map((step) => ({ ...step, statement: statement.id })),
  ];
}

const say = (line: string) => process.stdout.write(`${line}\n`);

// biome-ignore lint/suspicious/noExplicitAny: API responses, read a field or two at a time
type Json = any;
const cookies = new Map<string, string>();

async function api(params: Record<string, string>, post = false): Promise<Json> {
  for (;;) {
    // maxlag: Wikidata turns an edit away while its replicas are behind, and we wait.
    const body = new URLSearchParams({
      format: "json",
      ...(params.token ? { maxlag: "5" } : {}),
      ...params,
    });
    const response = await fetch(post ? API : `${API}?${body}`, {
      method: post ? "POST" : "GET",
      body: post ? body : undefined,
      headers: {
        "User-Agent": USER_AGENT,
        Cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join("; "),
      },
    });
    for (const cookie of response.headers.getSetCookie()) {
      const pair = cookie.split(";", 1)[0] ?? "";
      const at = pair.indexOf("=");
      cookies.set(pair.slice(0, at), pair.slice(at + 1));
    }
    const json: Json = await response.json();
    if (json.error?.code === "maxlag") {
      const seconds = Number(response.headers.get("retry-after")) || 5;
      say(`Wikidata is behind (${json.error.lag}s); trying again in ${seconds}s`);
      await new Promise((r) => setTimeout(r, seconds * 1000));
      continue;
    }
    if (json.error) throw new Error(`${json.error.code}: ${json.error.info}`);
    return json;
  }
}

/** Logs in with a bot password (Special:BotPasswords) and returns the token edits need. */
async function login(): Promise<string> {
  const name = process.env.WIKIDATA_BOT_USER;
  const password = process.env.WIKIDATA_BOT_PASSWORD;
  if (!name || !password) throw new Error("set WIKIDATA_BOT_USER and WIKIDATA_BOT_PASSWORD");
  const { query } = await api({ action: "query", meta: "tokens", type: "login" });
  const { login: result } = await api(
    { action: "login", lgname: name, lgpassword: password, lgtoken: query.tokens.logintoken },
    true,
  );
  if (result.result !== "Success") throw new Error(`login: ${result.reason ?? result.result}`);
  return (await api({ action: "query", meta: "tokens" })).query.tokens.csrftoken;
}

function parse(argv: string[]): { fix: Fix; summary?: string; write: boolean } {
  const words: string[] = [];
  const flags: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] ?? "";
    if (arg === "--write") flags.write = "yes";
    else if (arg === "--ref" || arg === "--summary") flags[arg.slice(2)] = argv[++i] ?? "";
    else words.push(arg);
  }
  const [kind, item = "", property = "", value = "", qualifier = "", text = ""] = words;
  const ids = kind === "qualifier" ? [item, property, value, qualifier] : [item, property, value];
  const wellFormed = ids.every((id) => /^[QP]\d+$/.test(id));
  if (
    !wellFormed ||
    (kind !== "claim" && kind !== "qualifier") ||
    (kind === "qualifier" && !text) ||
    (kind === "claim" && !flags.ref)
  ) {
    throw new Error(
      "usage: wikidata:fix claim <item> <property> <value> --ref URL | qualifier <item> <property> <value> <qualifier> <text>, then [--summary TEXT] [--write]",
    );
  }
  const fix: Fix =
    kind === "claim"
      ? { kind, item, property, value, ref: flags.ref }
      : { kind, item, property, value, qualifier, text, ref: flags.ref };
  return { fix, summary: flags.summary, write: flags.write === "yes" };
}

async function main() {
  const { fix, summary, write } = parse(process.argv.slice(2));
  const ids = [
    fix.item,
    fix.property,
    fix.value,
    ...(fix.kind === "qualifier" ? [fix.qualifier] : []),
  ];
  const { entities } = await api({
    action: "wbgetentities",
    ids: ids.join("|"),
    props: "labels|claims",
    languages: "en",
  });
  // The names are the check that each id is the thing it was meant to be.
  const name = (id: string) => {
    const label = entities[id]?.labels?.en?.value;
    if (!label) throw new Error(`${id} does not exist or has no English label`);
    return `${label} (${id})`;
  };
  const source = fix.ref ? `, reference ${fix.ref}` : "";
  say(
    fix.kind === "claim"
      ? `${name(fix.item)}: add ${name(fix.property)} = ${name(fix.value)}${source}`
      : `${name(fix.item)}: on ${name(fix.property)} = ${name(fix.value)}, add ${name(fix.qualifier)} = "${fix.text}"${source}`,
  );
  const steps = plan(fix, entities[fix.item].claims ?? {});
  if (steps.length === 0) return say("Already so on Wikidata. Nothing to do.");
  if (!write) return say("Dry run. Add --write to make the edit.");

  const token = await login();
  let statement = "";
  for (const step of steps) {
    const target = step.action === "wbsetreference" ? { statement, ...step } : step;
    await new Promise((r) => setTimeout(r, EDIT_PACE_MS));
    const result = await api(
      {
        ...target,
        token,
        // Fail rather than edit logged out, should the session be lost.
        assert: "user",
        // Marks the edit as a bot's once the account has the flag; ignored until then.
        bot: "1",
        // The policy wants every summary to say a bot did it, and what for.
        summary: `Bot: ${summary ?? "sourced fix to a film, series, book or game"}`,
      },
      true,
    );
    statement = result.claim?.id ?? statement;
    say(`${step.action}: https://www.wikidata.org/w/index.php?diff=${result.pageinfo?.lastrevid}`);
  }
}

if (import.meta.main) {
  main().catch((error) => {
    say(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
