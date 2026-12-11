import { describe, expect, it } from "vitest";
import { copyRow, legacyEntry, legacyUser, readDump } from "./restore";

async function* lines(text: string) {
  yield* text.split("\n");
}

describe("reading the dump", () => {
  it("decodes a COPY line: nulls, escapes, missing trailing fields", () => {
    expect(copyRow("a\\tb\t\\N\tc\\\\d\\nE", ["one", "two", "three", "four"])).toEqual({
      one: "a\tb",
      two: null,
      three: "c\\d\nE",
      four: null,
    });
  });

  it("collects only the asked tables, each COPY block up to its end mark", async () => {
    const dump = await readDump(
      lines(
        [
          "COPY public.media (id, title) FROM stdin;",
          "1\tIgnored",
          "\\.",
          'COPY public.users (id, "handle") FROM stdin;',
          "u1\talice",
          "u2\tbob",
          "\\.",
          "u3\tnot a row",
        ].join("\n"),
      ),
      ["users", "catalog_entries"],
    );
    expect(dump).toEqual({
      users: [
        { id: "u1", handle: "alice" },
        { id: "u2", handle: "bob" },
      ],
      catalog_entries: [],
    });
  });
});

describe("mapping old rows", () => {
  const user = { id: "u1", handle: "alice", created_at: "2025-03-01 10:00:00.5", email: null };

  it("takes the sign-in id from the column its provider used", () => {
    expect(
      legacyUser({ ...user, auth_method: "github", github_id: "42", did: null, avatar_url: null }),
    ).toMatchObject({
      id: "u1",
      provider: "github",
      subject: "42",
      createdAt: new Date("2025-03-01T10:00:00.5Z"),
    });
    expect(legacyUser({ ...user, auth_method: "atproto", did: null })).toBeNull();
    expect(legacyUser({ ...user, auth_method: "password", did: "x" })).toBeNull();
  });

  const entry = {
    user_id: "u1",
    media_wikidata_id: "Q1079",
    status: "completed",
    rating: "85",
    is_favorite: "t",
    replay_count: "2",
    watched_at: "2025-03-02",
    watched_episodes: '{"1":{"1":"2025-03-01"}}',
    episode_progress: null,
    completed_at: "2025-03-02 20:00:00",
    synced_at: null,
    created_at: "2025-03-01 10:00:00",
    updated_at: "2025-03-02 20:00:00",
  };

  it("carries an entry over as it was", () => {
    expect(legacyEntry(entry)).toEqual({
      legacyUserId: "u1",
      wikidataId: "Q1079",
      status: "completed",
      rating: 85,
      isFavorite: true,
      replayCount: 2,
      watchedOn: "2025-03-02",
      watchedEpisodes: { "1": { "1": "2025-03-01" } },
      episodeProgress: null,
      completedAt: new Date("2025-03-02T20:00:00Z"),
      syncedAt: null,
      createdAt: new Date("2025-03-01T10:00:00Z"),
      updatedAt: new Date("2025-03-02T20:00:00Z"),
    });
  });

  it("renames old statuses, drops values that make no sense, refuses what is not an entry", () => {
    expect(
      legacyEntry({
        ...entry,
        status: "watching",
        rating: "250",
        watched_at: "last week",
        watched_episodes: "{broken",
      }),
    ).toMatchObject({
      status: "in_progress",
      rating: null,
      watchedOn: null,
      watchedEpisodes: null,
    });
    expect(legacyEntry({ ...entry, status: null })).toBeNull();
    expect(legacyEntry({ ...entry, media_wikidata_id: "tt0903747" })).toBeNull();
  });
});
