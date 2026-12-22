/**
 * Publish the record definitions in src/lexicon, so other apps can look up what donguri writes
 * to people's AT Protocol accounts. Run it once, and again after a definition changes.
 *
 *   LEXICON_HANDLE=… LEXICON_APP_PASSWORD=… bun scripts/publish-lexicon.ts
 *
 * The account is donguri's own: whoever holds it speaks for these definitions. An app password
 * is made in that account's settings. The definitions are found through DNS, so the one record
 * this prints has to exist too: a TXT record at `_lexicon.catalog.donguri.app`.
 */
import { AtpAgent } from "@atproto/api";
import { Lexicons } from "@atproto/lexicon";
import entry from "../src/lexicon/app.donguri.catalog.entry.json";
import review from "../src/lexicon/app.donguri.catalog.review.json";

const COLLECTION = "com.atproto.lexicon.schema";
const docs = [entry, review];

// Refuses a definition that is not one.
new Lexicons(docs as unknown as ConstructorParameters<typeof Lexicons>[0]);

const identifier = process.env.LEXICON_HANDLE;
const password = process.env.LEXICON_APP_PASSWORD;
if (!identifier || !password) {
  console.error("The definitions are valid. Set LEXICON_HANDLE and LEXICON_APP_PASSWORD to publish.");
  process.exit(1);
}

const service = process.env.LEXICON_SERVICE ?? "https://bsky.social";
const agent = new AtpAgent({ service });
await agent.login({ identifier, password });
const repo = agent.assertDid;
for (const doc of docs) {
  await agent.com.atproto.repo.putRecord({
    repo,
    collection: COLLECTION,
    rkey: doc.id,
    record: { $type: COLLECTION, ...doc },
  });
  console.log("published", doc.id);
}
console.log(`DNS: _lexicon.catalog.donguri.app TXT "did=${repo}"`);
