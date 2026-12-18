import { describe, expect, it } from "vitest";
import { isPrivateAddress, parseFeed } from "./feed";

const rss = (items: string) =>
  `<?xml version="1.0"?><rss xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"><channel>
  <title>The Show</title><item-count>2</item-count>${items}</channel></rss>`;

describe("parseFeed", () => {
  it("lists episodes oldest first, though a feed gives the newest first", () => {
    const episodes = parseFeed(
      rss(`
      <item><title>Second &amp; last</title><guid isPermaLink="false">b</guid>
        <pubDate>Wed, 14 Jul 2021 10:00:00 GMT</pubDate><itunes:duration>1:30:00</itunes:duration></item>
      <item><title><![CDATA[First <one>]]></title><guid>a</guid>
        <pubDate>Thu, 08 Jul 2021 10:00:00 GMT</pubDate><itunes:duration>5400</itunes:duration></item>`),
    );
    expect(episodes).toEqual([
      { guid: "a", title: "First <one>", publishedOn: "2021-07-08", durationSeconds: 5400 },
      { guid: "b", title: "Second & last", publishedOn: "2021-07-14", durationSeconds: 5400 },
    ]);
  });

  it("knows an episode with no id by its audio address, and lists a repeated one once", () => {
    const episodes = parseFeed(
      rss(`
      <item><title>Two</title><enclosure url="https://cdn.example/2.mp3" type="audio/mpeg"/></item>
      <item><title>Two again</title><enclosure url="https://cdn.example/2.mp3" type="audio/mpeg"/></item>
      <item><title>One</title><link>https://example.org/one</link></item>`),
    );
    expect(episodes.map((episode) => episode.guid)).toEqual([
      "https://example.org/one",
      "https://cdn.example/2.mp3",
    ]);
    expect(episodes[1].title).toBe("Two");
  });

  it("reads an Atom feed, and gives nothing for a page that is not a feed", () => {
    const atom = `<feed xmlns="http://www.w3.org/2005/Atom"><title>Show</title>
      <entry><id>tag:x,2024:2</id><title>Two</title><published>2024-03-02T00:00:00Z</published></entry>
      <entry><id>tag:x,2024:1</id><title>One</title><published>2024-03-01T00:00:00Z</published></entry></feed>`;
    expect(parseFeed(atom).map((episode) => episode.title)).toEqual(["One", "Two"]);
    expect(parseFeed("<html><body>Not found</body></html>")).toEqual([]);
  });

  it("leaves out a length it cannot read", () => {
    const [episode] = parseFeed(
      rss("<item><guid>a</guid><itunes:duration>about an hour</itunes:duration></item>"),
    );
    expect(episode).toMatchObject({ title: null, publishedOn: null, durationSeconds: null });
  });
});

describe("isPrivateAddress", () => {
  it("refuses the machine itself and private networks, and lets public addresses through", () => {
    for (const address of [
      "127.0.0.1",
      "10.1.2.3",
      "172.16.0.9",
      "192.168.50.173",
      "169.254.169.254",
      "100.85.176.90",
      "0.0.0.0",
      "::1",
      "fd7a:115c:a1e0::1",
      "fe80::1",
      "::ffff:10.0.0.1",
      "not-an-address",
    ]) {
      expect(isPrivateAddress(address), address).toBe(true);
    }
    for (const address of ["8.8.8.8", "172.32.0.1", "100.63.0.1", "2606:4700::1111"]) {
      expect(isPrivateAddress(address), address).toBe(false);
    }
  });
});
