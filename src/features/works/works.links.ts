/**
 * Where else a book, manga, comic, album or podcast can be found: one line per site, the id
 * Wikidata keeps for it put into the site's address. The order here is the order on the page.
 */
const SITES: Record<string, { label: string; url: (id: string) => string }> = {
  goodreads: { label: "Goodreads", url: (id) => `https://www.goodreads.com/work/${id}` },
  openlibrary: { label: "Open Library", url: (id) => `https://openlibrary.org/works/${id}` },
  librarything: { label: "LibraryThing", url: (id) => `https://www.librarything.com/work/${id}` },
  isfdb: { label: "ISFDB", url: (id) => `https://www.isfdb.org/cgi-bin/title.cgi?${id}` },
  mal_manga: { label: "MyAnimeList", url: (id) => `https://myanimelist.net/manga/${id}` },
  anilist_manga: { label: "AniList", url: (id) => `https://anilist.co/manga/${id}` },
  mangaupdates: {
    label: "MangaUpdates",
    url: (id) => `https://www.mangaupdates.com/series/${id}`,
  },
  ann_manga: {
    label: "ANN",
    url: (id) => `https://www.animenewsnetwork.com/encyclopedia/manga.php?id=${id}`,
  },
  comicvine: { label: "Comic Vine", url: (id) => `https://comicvine.gamespot.com/wd/${id}/` },
  gcd: { label: "Grand Comics Database", url: (id) => `https://www.comics.org/series/${id}/` },
  musicbrainz: {
    label: "MusicBrainz",
    url: (id) => `https://musicbrainz.org/release-group/${id}`,
  },
  discogs: { label: "Discogs", url: (id) => `https://www.discogs.com/master/${id}` },
  spotify_album: { label: "Spotify", url: (id) => `https://open.spotify.com/album/${id}` },
  apple_music: { label: "Apple Music", url: (id) => `https://music.apple.com/album/${id}` },
  allmusic: { label: "AllMusic", url: (id) => `https://www.allmusic.com/album/${id}` },
  genius: { label: "Genius", url: (id) => `https://genius.com/albums/${id}` },
  apple_podcasts: {
    label: "Apple Podcasts",
    url: (id) => `https://podcasts.apple.com/podcast/id${id}`,
  },
  spotify_show: { label: "Spotify", url: (id) => `https://open.spotify.com/show/${id}` },
  pocket_casts: { label: "Pocket Casts", url: (id) => `https://pca.st/podcast/${id}` },
  podcast_index: {
    label: "Podcast Index",
    url: (id) => `https://podcastindex.org/podcast/${id}`,
  },
  podchaser: { label: "Podchaser", url: (id) => `https://www.podchaser.com/podcasts/${id}` },
  // The feed is an address already, and only ever a web one.
  feed: { label: "Feed", url: (id) => id },
};

export type SiteLink = { label: string; url: string };

/** A link for each site in the list above that knows the work, one per site. */
export function siteLinks(externalIds: readonly { source: string; value: string }[]): SiteLink[] {
  const links: SiteLink[] = [];
  for (const [source, site] of Object.entries(SITES)) {
    const id = externalIds.find((e) => e.source === source)?.value;
    if (!id) continue;
    const url = site.url(source === "feed" ? id : encodeURI(id));
    if (/^https?:\/\//.test(url)) links.push({ label: site.label, url });
  }
  return links;
}
