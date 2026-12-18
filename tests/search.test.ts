import test from "node:test";
import assert from "node:assert/strict";
import { buildPlatformSearch } from "../src/lib/platform-search.js";
import {
  matchesDateRange,
  searchMusicBrainz,
  searchMusicBrainzReleases,
} from "../src/lib/musicbrainz.js";
import { searchIndianLabelReleases } from "../src/lib/indian-labels.js";
import { searchJioSaavnReleases } from "../src/lib/jiosaavn.js";
import { searchPublicReleases } from "../src/lib/releases.js";

const REF_DATE = new Date("2026-12-12T00:00:00Z");

test("YouTube search builds clean query and maps native sp upload-date filters", () => {
  const weekResult = buildPlatformSearch(
    "youtube",
    {
      query: "Seedhe Maut",
      community: "",
      niche: "hip hop",
      area: "Delhi",
      releaseType: "music-video",
      dateFrom: "2026-12-06",
      dateTo: "2026-12-12",
      indiaFocus: false,
    },
    REF_DATE,
  );

  const parsed = new URL(weekResult.primaryUrl);
  assert.equal(parsed.origin, "https://www.youtube.com");
  assert.equal(parsed.searchParams.get("search_query"), "Seedhe Maut hip hop Delhi music video");
  assert.equal(parsed.searchParams.get("sp"), "EgIIAw==");
  assert.ok(weekResult.exactDateUrl?.includes("site%3Ayoutube.com"));
  assert.ok(weekResult.exactDateUrl?.includes("after%3A2026-12-06"));
  assert.ok(weekResult.exactDateUrl?.includes("before%3A2026-12-12"));

  const blankWeekResult = buildPlatformSearch(
    "youtube",
    {
      query: "",
      community: "",
      niche: "",
      area: "",
      releaseType: "",
      dateFrom: "2026-11-20",
      dateTo: "",
    },
    REF_DATE,
  );
  const blankUrl = new URL(blankWeekResult.primaryUrl);
  assert.equal(blankUrl.searchParams.get("sp"), "EgIIBA==");
  assert.equal(blankUrl.searchParams.get("search_query"), "new hindi punjabi indie song official video");
});

test("Spotify search avoids noisy location/India injection and applies year: date filter", () => {
  const result = buildPlatformSearch(
    "spotify",
    {
      query: "Prateek Kuhad",
      community: "",
      niche: "indie",
      area: "Mumbai",
      releaseType: "album",
      dateFrom: "2025-02-01",
      dateTo: "2026-06-30",
      indiaFocus: false,
    },
    REF_DATE,
  );

  assert.equal(
    result.primaryUrl,
    `https://open.spotify.com/search/${encodeURIComponent("Prateek Kuhad indie album year:2025-2026")}`,
  );
  assert.ok(!result.queryPreview.includes("India"));
  assert.ok(!result.queryPreview.includes("Mumbai"));
  assert.ok(result.exactDateUrl?.includes("site%3Aopen.spotify.com"));
});

test("Indian platforms (JioSaavn, Gaana, Hungama, Wynk) build expected search and new-release URLs", () => {
  const jioBlank = buildPlatformSearch(
    "jiosaavn-web",
    {
      query: "",
      community: "",
      niche: "",
      area: "",
      releaseType: "",
      dateFrom: "2026-12-01",
      dateTo: "2026-12-12",
    },
    REF_DATE,
  );
  assert.equal(jioBlank.primaryUrl, "https://www.jiosaavn.com/new-releases");
  assert.ok(jioBlank.exactDateUrl?.includes("site%3Ajiosaavn.com"));

  const gaana = buildPlatformSearch(
    "gaana",
    {
      query: "Karan Aujla",
      community: "",
      niche: "",
      area: "",
      releaseType: "",
      dateFrom: "",
      dateTo: "",
    },
    REF_DATE,
  );
  assert.equal(gaana.primaryUrl, "https://gaana.com/search/Karan%20Aujla");

  const hungama = buildPlatformSearch(
    "hungama",
    {
      query: "",
      community: "",
      niche: "",
      area: "",
      releaseType: "",
      dateFrom: "",
      dateTo: "",
    },
    REF_DATE,
  );
  assert.equal(hungama.primaryUrl, "https://www.hungama.com/music/new-releases/");

  const wynk = buildPlatformSearch(
    "wynk",
    {
      query: "Diljit Dosanjh",
      community: "",
      niche: "",
      area: "",
      releaseType: "",
      dateFrom: "",
      dateTo: "",
    },
    REF_DATE,
  );
  assert.equal(wynk.primaryUrl, "https://wynk.in/music/search/Diljit%20Dosanjh");
});

test("matchesDateRange handles exact and partial MusicBrainz dates strictly", () => {
  assert.equal(matchesDateRange("2026-11-15", "2026-11-01", "2026-12-12"), true);
  assert.equal(matchesDateRange("2026-10-31", "2026-11-01", "2026-12-12"), false);
  assert.equal(matchesDateRange("2026", "2026-11-01", "2026-12-12"), false);
  assert.equal(matchesDateRange("2026", "2026-01-01", "2026-12-31"), true);
  assert.equal(matchesDateRange("2026-11", "2026-11-01", "2026-12-12"), true);
});

test("Indian Record Labels RSS parser extracts artist, song, label, and filters by date", async () => {
  const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
  <feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/">
    <entry>
      <yt:videoId>vid123</yt:videoId>
      <title>Seedhe Maut - Khatta Flow (Official Music Video)</title>
      <link rel="alternate" href="https://www.youtube.com/watch?v=vid123"/>
      <published>2026-12-10T12:00:00+00:00</published>
      <media:thumbnail url="https://i.ytimg.com/vi/vid123/hqdefault.jpg"/>
    </entry>
    <entry>
      <yt:videoId>vidOld</yt:videoId>
      <title>Old Song - Throwback (Official Video)</title>
      <link rel="alternate" href="https://www.youtube.com/watch?v=vidOld"/>
      <published>2024-01-10T12:00:00+00:00</published>
    </entry>
  </feed>`;

  const mockFetch: typeof fetch = async () =>
    new Response(sampleXml, { status: 200, headers: { "Content-Type": "application/atom+xml" } });

  const result = await searchIndianLabelReleases(
    {
      query: "",
      community: "",
      niche: "",
      area: "",
      releaseType: "",
      dateFrom: "2026-12-01",
      dateTo: "2026-12-12",
      labelFilter: "azadi-records",
    },
    mockFetch,
  );

  assert.equal(result.activeLabels, 1);
  assert.equal(result.releases.length, 1);
  assert.equal(result.releases[0].artistName, "Seedhe Maut");
  assert.equal(result.releases[0].title, "Khatta Flow");
  assert.equal(result.releases[0].releaseDate, "2026-12-10");
  assert.equal(result.releases[0].label, "Azadi Records");
});

test("JioSaavn and All-India aggregator merge and sort latest Indian releases", async () => {
  const labelXml = `<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015">
    <entry>
      <yt:videoId>yt99</yt:videoId>
      <title>New Track | Indie Singer | Official Video</title>
      <link rel="alternate" href="https://www.youtube.com/watch?v=yt99"/>
      <published>2026-12-11T09:00:00+00:00</published>
    </entry>
  </feed>`;

  const mockFetch: typeof fetch = async (input) => {
    const url = input.toString();
    if (url.includes("youtube.com/feeds/videos.xml")) {
      return new Response(labelXml, { status: 200, headers: { "Content-Type": "application/xml" } });
    }
    if (url.includes("jiosaavn.com/api.php")) {
      return new Response(
        JSON.stringify({
          new_trending: [
            {
              id: "js1",
              title: "Raat Ki Rani",
              type: "song",
              perma_url: "https://www.jiosaavn.com/song/raat-ki-rani/123",
              year: "2026",
              language: "hindi",
              more_info: {
                release_date: "2026-12-09",
                label: "Universal Music India",
                primary_artists: "Nikhita Gandhi",
              },
            },
          ],
          results: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (url.includes("rss.marketingtools.apple.com")) {
      return new Response(
        JSON.stringify({
          feed: {
            results: [
              {
                id: "ap1",
                name: "Aawaaz",
                artistName: "King",
                releaseDate: "2026-12-08",
                kind: "songs",
                url: "https://music.apple.com/in/album/aawaaz/1",
                artistUrl: "https://music.apple.com/in/artist/king/1",
                genres: [{ name: "Pop" }],
              },
            ],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (url.includes("itunes.apple.com/search")) {
      return new Response(JSON.stringify({ results: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const jio = await searchJioSaavnReleases(
    {
      query: "",
      community: "",
      niche: "",
      area: "",
      releaseType: "",
      dateFrom: "2026-12-01",
      dateTo: "2026-12-12",
    },
    mockFetch,
  );
  assert.equal(jio.releases.length, 1);
  assert.equal(jio.releases[0].title, "Raat Ki Rani");

  const combined = await searchPublicReleases(
    new URLSearchParams({
      provider: "all-india",
      label: "azadi-records",
      dateFrom: "2026-12-01",
      dateTo: "2026-12-12",
    }),
    mockFetch,
  );
  assert.equal(combined.releases.length, 3);
  assert.deepEqual(
    combined.releases.map((r) => r.releaseDate),
    ["2026-12-11", "2026-12-09", "2026-12-08"],
  );
});

test("MusicBrainz releases and artists handle date filters and reject HTML safely", async () => {
  const seenUrls: string[] = [];
  const mockFetch: typeof fetch = async (input) => {
    const url = input.toString();
    seenUrls.push(url);
    if (url.includes("/ws/2/release/")) {
      return new Response(
        JSON.stringify({
          count: 2,
          releases: [
            {
              id: "rel-1",
              title: "Midnight in Mumbai",
              date: "2026-11-10",
              country: "IN",
              "artist-credit": [{ name: "Test Artist", artist: { id: "art-1", name: "Test Artist" } }],
              "release-group": { id: "rg-1", "primary-type": "Single" },
              tags: [{ name: "indie", count: 5 }],
            },
            {
              id: "rel-2",
              title: "Ambiguous Partial",
              date: "2026",
              country: "IN",
              "artist-credit": [{ name: "Other Artist", artist: { id: "art-2", name: "Other Artist" } }],
              "release-group": { id: "rg-2", "primary-type": "Single" },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    return new Response(
      JSON.stringify({
        artists: [
          {
            id: "art-1",
            name: "Test Artist",
            type: "Person",
            country: "IN",
            area: { name: "Mumbai" },
            tags: [{ name: "indie", count: 3 }],
            relations: [{ url: { resource: "https://open.spotify.com/artist/123" } }],
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };

  const relResult = await searchMusicBrainzReleases(
    new URLSearchParams({
      query: "Test Artist",
      releaseType: "single",
      dateFrom: "2026-11-01",
      dateTo: "2026-12-12",
    }),
    mockFetch,
  );
  assert.equal(relResult.releases.length, 1);
  assert.equal(relResult.releases[0].title, "Midnight in Mumbai");
  assert.ok(seenUrls[0].includes("date%3A%5B2026-11-01+TO+2026-12-12%5D"));

  const artistResult = await searchMusicBrainz(
    new URLSearchParams({
      dateFrom: "2026-11-01",
      dateTo: "2026-12-12",
    }),
    mockFetch,
  );
  assert.equal(artistResult.artists.length, 1);
  assert.equal(artistResult.artists[0].spotify, "https://open.spotify.com/artist/123");

  const htmlFetch: typeof fetch = async () =>
    new Response("<!doctype html><html><body>Error</body></html>", {
      status: 200,
      headers: { "Content-Type": "text/html" },
    });

  await assert.rejects(
    () => searchMusicBrainz(new URLSearchParams({ query: "test" }), htmlFetch),
    /HTML response instead of JSON/,
  );
});

test("Combined hindi + indie pop, rap + Mumbai, Delhi filters work across all Indian providers", async () => {
  const sampleXml = `<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015">
    <entry>
      <yt:videoId>vid-hindi</yt:videoId>
      <title>KR$NA - Prarthana (Official Music Video)</title>
      <link rel="alternate" href="https://www.youtube.com/watch?v=vid-hindi"/>
      <published>2026-12-10T12:00:00+00:00</published>
    </entry>
    <entry>
      <yt:videoId>vid-tamil</yt:videoId>
      <title>Artist - Song (Tamil) | Official Video</title>
      <link rel="alternate" href="https://www.youtube.com/watch?v=vid-tamil"/>
      <published>2026-12-11T12:00:00+00:00</published>
    </entry>
  </feed>`;

  const seenUrls: string[] = [];
  const mockFetch: typeof fetch = async (input) => {
    const url = input.toString();
    seenUrls.push(url);
    if (url.includes("youtube.com/feeds/videos.xml")) {
      return new Response(sampleXml, { status: 200, headers: { "Content-Type": "application/xml" } });
    }
    if (url.includes("jiosaavn.com/api.php")) {
      return new Response(
        JSON.stringify({
          new_trending: [
            {
              id: "js-hi",
              title: "Sajni",
              type: "song",
              perma_url: "https://www.jiosaavn.com/song/sajni/1",
              year: "2026",
              language: "hindi",
              more_info: { release_date: "2026-12-09", primary_artists: "Arijit Singh" },
            },
            {
              id: "js-ta",
              title: "Tamil Track",
              type: "song",
              perma_url: "https://www.jiosaavn.com/song/tamil/2",
              year: "2026",
              language: "tamil",
              more_info: { release_date: "2026-12-09", primary_artists: "Anirudh" },
            },
          ],
          results: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (url.includes("rss.marketingtools.apple.com")) {
      return new Response(
        JSON.stringify({
          feed: {
            results: [
              {
                id: "ap-rap",
                name: "Street Anthem",
                artistName: "Divine",
                releaseDate: "2026-12-08",
                kind: "songs",
                url: "https://music.apple.com/in/album/street/1",
                genres: [{ name: "Hip-Hop/Rap" }],
              },
            ],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (url.includes("itunes.apple.com/search")) {
      // Confirm city/area ("Mumbai, Delhi") is NOT polluted into iTunes search term
      assert.ok(!url.includes("Mumbai"));
      return new Response(JSON.stringify({ results: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const allIndia = await searchPublicReleases(
    new URLSearchParams({
      provider: "all-india",
      community: "hindi",
      niche: "indie pop, rap",
      area: "Mumbai, Delhi",
      dateFrom: "2026-12-01",
      dateTo: "2026-12-12",
    }),
    mockFetch,
  );

  // Should contain Hindi label track, Hindi JioSaavn track, and Hip-Hop/Rap Apple track — and exclude Tamil tracks
  assert.ok(allIndia.releases.some((r) => r.title === "Prarthana"));
  assert.ok(allIndia.releases.some((r) => r.title === "Sajni"));
  assert.ok(allIndia.releases.some((r) => r.title === "Street Anthem"));
  assert.ok(!allIndia.releases.some((r) => r.title === "Tamil Track"));
  assert.ok(!allIndia.releases.some((r) => r.title.includes("(Tamil)")));

  // Verify external searches expand comma-separated niche/area cleanly
  const yt = buildPlatformSearch(
    "youtube",
    {
      query: "",
      community: "hindi",
      niche: "indie pop, rap",
      area: "Mumbai, Delhi",
      releaseType: "",
      dateFrom: "",
      dateTo: "",
    },
    REF_DATE,
  );
  assert.equal(yt.queryPreview, "hindi (indie pop OR rap) (Mumbai OR Delhi)");
});
