import type { MusicRelease, ReleaseTypeFilter } from "../types.js";
import { expandGenreTerms, extractLanguageFilters, matchesAnyExpandedTerm, splitFilterTerms } from "./filters.js";
import { matchesDateRange } from "./musicbrainz.js";

interface JioSaavnSongItem {
  id?: string;
  title?: string;
  song?: string;
  subtitle?: string;
  perma_url?: string;
  image?: string;
  year?: string;
  language?: string;
  type?: string;
  more_info?: {
    release_date?: string;
    label?: string;
    language?: string;
    primary_artists?: string;
    singers?: string;
    artistMap?: {
      primary_artists?: Array<{ name?: string; perma_url?: string }>;
    };
  };
  primary_artists?: string;
  release_date?: string;
  label?: string;
}

interface JioSaavnSearchResponse {
  results?: JioSaavnSongItem[];
}

interface JioSaavnHomepageResponse {
  new_trending?: JioSaavnSongItem[];
  new_albums?: JioSaavnSongItem[];
  charts?: JioSaavnSongItem[];
  [key: string]: unknown;
}

const JIOSAAVN_HEADERS = {
  Accept: "application/json, text/plain, */*",
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  Referer: "https://www.jiosaavn.com/",
};

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function normalizeJioSaavnDate(item: JioSaavnSongItem): string {
  const raw = (item.more_info?.release_date ?? item.release_date ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const year = (item.year ?? "").trim();
  if (/^\d{4}$/.test(year)) return year;
  return "";
}

function mapJioSaavnItem(item: JioSaavnSongItem): MusicRelease | null {
  const rawTitle = item.title ?? item.song;
  const permaUrl = item.perma_url ?? "";
  if (!rawTitle || !permaUrl) return null;

  const primaryArtistsArr = item.more_info?.artistMap?.primary_artists ?? [];
  const artistName = decodeHtmlEntities(
    item.more_info?.primary_artists ??
      item.primary_artists ??
      (primaryArtistsArr.map((artist) => artist.name).filter(Boolean).join(", ") ||
        item.more_info?.singers ||
        item.subtitle ||
        "Indian Artist"),
  );
  const firstArtistUrl = primaryArtistsArr[0]?.perma_url ?? "";
  const label = decodeHtmlEntities(item.more_info?.label ?? item.label ?? "");
  const language = decodeHtmlEntities(item.more_info?.language ?? item.language ?? "");
  const releaseDate = normalizeJioSaavnDate(item);
  const itemType = (item.type ?? "").toLowerCase();
  const releaseType = itemType === "album" ? "Album" : "Single";
  const tags = [language, label].filter(Boolean);

  return {
    id: item.id ?? permaUrl,
    title: decodeHtmlEntities(rawTitle),
    artistName,
    artistUrl: firstArtistUrl,
    releaseType,
    releaseDate,
    genreOrTags: tags,
    location: "India",
    platform: "JioSaavn",
    releaseUrl: permaUrl.startsWith("http") ? permaUrl : `https://www.jiosaavn.com${permaUrl}`,
    artworkUrl: item.image?.replace("http://", "https://"),
    label: label || undefined,
    language: language || undefined,
  };
}

async function fetchJioSaavnJson<T>(url: URL, fetcher: typeof fetch): Promise<T> {
  const response = await fetcher(url, {
    headers: JIOSAAVN_HEADERS,
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) {
    throw new Error(`JioSaavn returned HTTP ${response.status}.`);
  }
  const body = await response.text();
  if (body.trimStart().startsWith("<")) {
    throw new Error("JioSaavn returned HTML instead of JSON (rate-limited or blocked).");
  }
  return JSON.parse(body) as T;
}

function buildSearchUrl(queryText: string, method: "search.getResults" | "search.getAlbumResults"): URL {
  const url = new URL("https://www.jiosaavn.com/api.php");
  url.searchParams.set("__call", method);
  url.searchParams.set("_format", "json");
  url.searchParams.set("_marker", "0");
  url.searchParams.set("cc", "in");
  url.searchParams.set("ctx", "web6dot0");
  url.searchParams.set("q", queryText);
  url.searchParams.set("p", "1");
  url.searchParams.set("n", "40");
  return url;
}

export async function searchJioSaavnReleases(
  options: {
    query: string;
    community: string;
    niche: string;
    area: string;
    releaseType: ReleaseTypeFilter;
    dateFrom: string;
    dateTo: string;
  },
  fetcher: typeof fetch = fetch,
): Promise<{ releases: MusicRelease[]; note: string }> {
  if (options.releaseType === "music-video") {
    return {
      releases: [],
      note: "JioSaavn indexes audio songs and albums rather than music videos.",
    };
  }

  const { languages, otherCommunityTerms } = extractLanguageFilters(options.community);
  const queryTerms = splitFilterTerms(options.query);
  const nicheTerms = splitFilterTerms(options.niche);
  const expandedGenres = expandGenreTerms(options.niche);
  const method = options.releaseType === "album" ? "search.getAlbumResults" : "search.getResults";
  const collected: JioSaavnSongItem[] = [];

  if (queryTerms.length > 0) {
    // Search directly for the artist/song terms without polluting with city/language keywords
    const tasks = queryTerms.slice(0, 2).map((term) =>
      fetchJioSaavnJson<JioSaavnSearchResponse>(buildSearchUrl(term, method), fetcher),
    );
    const settled = await Promise.allSettled(tasks);
    for (const res of settled) {
      if (res.status === "fulfilled") collected.push(...(res.value.results ?? []));
    }
    if (settled.every((res) => res.status === "rejected")) {
      throw (settled[0] as PromiseRejectedResult).reason;
    }
  } else {
    // Browsing latest releases filtered by language / niche (never send literal "hindi" or "Mumbai" alone as song title)
    const homeUrl = new URL("https://www.jiosaavn.com/api.php");
    homeUrl.searchParams.set("__call", "content.getHomepageData");
    homeUrl.searchParams.set("_format", "json");
    homeUrl.searchParams.set("_marker", "0");
    homeUrl.searchParams.set("cc", "in");
    homeUrl.searchParams.set("ctx", "web6dot0");

    const targetYear = options.dateFrom ? options.dateFrom.slice(0, 4) : String(new Date().getUTCFullYear());
    const searchQueries: string[] = [];

    if (nicheTerms.length > 0 || otherCommunityTerms.length > 0) {
      for (const term of [...otherCommunityTerms, ...nicheTerms].slice(0, 2)) {
        const langPrefix = languages[0] ? `${languages[0]} ` : "";
        searchQueries.push(`${langPrefix}${term}`.trim());
      }
    } else if (languages.length > 0) {
      searchQueries.push(`${languages[0]} new songs ${targetYear}`);
    } else {
      // Never use area as a song search query — it produces irrelevant results
      searchQueries.push(`latest songs ${targetYear}`);
    }

    const [homeRes, ...searchSettled] = await Promise.allSettled([
      fetchJioSaavnJson<JioSaavnHomepageResponse>(homeUrl, fetcher),
      ...searchQueries.map((q) => fetchJioSaavnJson<JioSaavnSearchResponse>(buildSearchUrl(q, method), fetcher)),
    ]);

    if (homeRes.status === "fulfilled") {
      for (const bucket of [homeRes.value.new_trending, homeRes.value.new_albums]) {
        if (Array.isArray(bucket)) {
          for (const entry of bucket) {
            if (entry && (entry.type === "song" || entry.type === "album" || entry.song || entry.title)) {
              collected.push(entry);
            }
          }
        }
      }
    }
    for (const res of searchSettled) {
      if (res.status === "fulfilled") {
        collected.push(...(res.value.results ?? []));
      }
    }

    if (homeRes.status === "rejected" && searchSettled.every((r) => r.status === "rejected")) {
      throw homeRes.reason;
    }
  }

  const deduped = new Map<string, MusicRelease>();
  for (const raw of collected) {
    const mapped = mapJioSaavnItem(raw);
    if (!mapped) continue;

    if (options.releaseType === "album" && mapped.releaseType.toLowerCase() !== "album") continue;
    if (options.releaseType === "single" && mapped.releaseType.toLowerCase() === "album") continue;

    // Filter by requested language using JioSaavn's native language field
    // Only filter when the item actually has a language field; items without it pass through
    if (languages.length > 0) {
      if (mapped.language) {
        const itemLang = mapped.language.toLowerCase();
        if (!languages.some((lang) => itemLang.includes(lang))) continue;
      } else if (queryTerms.length === 0) {
        // When browsing (no query), drop items with no language metadata to avoid noise
        continue;
      }
    }

    // Genre/niche filter: apply when metadata has genre/label info; skip only when JioSaavn returns no tags at all
    if (expandedGenres.length > 0 && mapped.genreOrTags.length > 0) {
      const meta = `${mapped.title} ${mapped.genreOrTags.join(" ")} ${mapped.label ?? ""}`.toLowerCase();
      if (!matchesAnyExpandedTerm(meta, expandedGenres)) continue;
    }

    if ((options.dateFrom || options.dateTo) && mapped.releaseDate) {
      if (mapped.releaseDate.length === 4) {
        const fromYear = options.dateFrom ? options.dateFrom.slice(0, 4) : "";
        const toYear = options.dateTo ? options.dateTo.slice(0, 4) : "";
        if (fromYear && mapped.releaseDate < fromYear) continue;
        if (toYear && mapped.releaseDate > toYear) continue;
      } else if (!matchesDateRange(mapped.releaseDate, options.dateFrom, options.dateTo)) {
        continue;
      }
    } else if ((options.dateFrom || options.dateTo) && !mapped.releaseDate) {
      continue;
    }

    const key = `${mapped.title.toLowerCase()}::${mapped.artistName.toLowerCase()}`;
    if (!deduped.has(key)) {
      deduped.set(key, mapped);
    }
  }

  const releases = Array.from(deduped.values()).sort((a, b) => b.releaseDate.localeCompare(a.releaseDate));
  const areaDisclaimer = options.area.trim()
    ? " JioSaavn does not index artist cities, so city/area was not applied to tracks."
    : "";

  return {
    releases,
    note: `Live tracks and albums from JioSaavn India.${areaDisclaimer}`,
  };
}
