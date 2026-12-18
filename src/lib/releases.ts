import type { LiveCatalogProvider, MusicRelease, ReleaseTypeFilter } from "../types.js";
import {
  expandAreaTerms,
  expandGenreTerms,
  extractLanguageFilters,
  KNOWN_INDIAN_LANGUAGES,
  matchesAnyExpandedTerm,
  splitFilterTerms,
} from "./filters.js";
import { searchIndianLabelReleases } from "./indian-labels.js";
import { searchJioSaavnReleases } from "./jiosaavn.js";
import {
  matchesDateRange,
  readDateRange,
  readFilter,
  readReleaseType,
  searchMusicBrainzReleases,
} from "./musicbrainz.js";

export interface ReleaseSearchResponse {
  provider: LiveCatalogProvider;
  releases: MusicRelease[];
  total: number;
  note?: string;
}

interface ItunesItem {
  wrapperType?: string;
  kind?: string;
  artistId?: number;
  collectionId?: number;
  trackId?: number;
  artistName?: string;
  collectionName?: string;
  trackName?: string;
  collectionViewUrl?: string;
  trackViewUrl?: string;
  artistViewUrl?: string;
  artworkUrl100?: string;
  releaseDate?: string;
  primaryGenreName?: string;
  country?: string;
  trackCount?: number;
}

interface ItunesSearchResponse {
  resultCount?: number;
  results?: ItunesItem[];
}

interface AppleRssItem {
  id?: string;
  name?: string;
  artistName?: string;
  releaseDate?: string;
  kind?: string;
  url?: string;
  artistUrl?: string;
  artworkUrl100?: string;
  genres?: Array<{ name?: string }>;
}

interface AppleRssResponse {
  feed?: {
    results?: AppleRssItem[];
  };
}

interface DeezerAlbumSummary {
  id?: number;
  title?: string;
  link?: string;
  cover_medium?: string;
  record_type?: string;
  artist?: {
    id?: number;
    name?: string;
    link?: string;
  };
}

interface DeezerAlbumDetail extends DeezerAlbumSummary {
  release_date?: string;
  genres?: {
    data?: Array<{ name?: string }>;
  };
}

interface DeezerTrackSummary {
  id?: number;
  title?: string;
  link?: string;
  artist?: {
    id?: number;
    name?: string;
    link?: string;
  };
  album?: {
    id?: number;
    title?: string;
    cover_medium?: string;
  };
}

interface DeezerSearchResponse<T> {
  data?: T[];
  total?: number;
  error?: { message?: string };
}

interface AudiusTrack {
  id?: string;
  title?: string;
  permalink?: string;
  release_date?: string;
  created_at?: string;
  genre?: string;
  tags?: string;
  artwork?: {
    "150x150"?: string;
    "480x480"?: string;
  };
  user?: {
    name?: string;
    handle?: string;
    location?: string;
    follower_count?: number;
  };
}

interface AudiusSearchResponse {
  data?: AudiusTrack[];
}

async function fetchJsonSafe<T>(url: URL | string, fetcher: typeof fetch, providerLabel: string): Promise<T> {
  const response = await fetcher(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    throw new Error(`${providerLabel} returned HTTP ${response.status}. Please try again shortly.`);
  }

  const contentType = response.headers.get("content-type") ?? "";
  const rawText = await response.text();
  if (!contentType.includes("json") && rawText.trimStart().startsWith("<")) {
    throw new Error(`${providerLabel} returned HTML instead of JSON. Please try again shortly.`);
  }

  return JSON.parse(rawText) as T;
}

function normalizeItunesReleaseType(item: ItunesItem): string {
  if (item.kind === "music-video") return "Music Video";
  const collection = item.collectionName ?? "";
  if (/\bep\b|- ep$/i.test(collection)) return "EP";
  if (item.kind === "song" || /\bsingle\b|- single$/i.test(collection) || item.trackCount === 1) {
    return "Single";
  }
  return "Album";
}

function matchesItunesTypeFilter(item: ItunesItem, filter: ReleaseTypeFilter): boolean {
  if (!filter) return true;
  const normalized = normalizeItunesReleaseType(item).toLowerCase();
  if (filter === "music-video") return normalized === "music video";
  if (filter === "ep") {
    return normalized === "ep" || (typeof item.trackCount === "number" && item.trackCount >= 2 && item.trackCount <= 6);
  }
  if (filter === "single") return normalized === "single" || item.kind === "song";
  if (filter === "album") return normalized === "album";
  return true;
}

function hasOtherLanguageGenre(genres: string[], requestedLanguages: string[]): boolean {
  if (requestedLanguages.length === 0) return false;
  const joined = genres.join(" ").toLowerCase();
  for (const lang of KNOWN_INDIAN_LANGUAGES) {
    if (requestedLanguages.includes(lang)) continue;
    if (joined.includes(lang)) return true;
  }
  return false;
}

async function searchItunesReleases(
  options: {
    query: string;
    community: string;
    niche: string;
    area: string;
    releaseType: ReleaseTypeFilter;
    dateFrom: string;
    dateTo: string;
  },
  fetcher: typeof fetch,
): Promise<ReleaseSearchResponse> {
  const { languages, otherCommunityTerms } = extractLanguageFilters(options.community);
  const queryTerms = splitFilterTerms(options.query);
  const nicheTerms = splitFilterTerms(options.niche);
  const expandedGenres = expandGenreTerms(options.niche);

  const entities: string[] =
    options.releaseType === "music-video"
      ? ["musicVideo"]
      : options.releaseType === "album" || options.releaseType === "ep"
        ? ["album"]
        : options.releaseType === "single"
          ? ["song"]
          : ["song", "album"];

  // Build focused iTunes search terms without injecting city/area names into track searches
  const searchStrings: string[] = [];
  if (queryTerms.length > 0) {
    searchStrings.push(...queryTerms.slice(0, 2));
  } else if (nicheTerms.length > 0) {
    const prefix = [languages[0], otherCommunityTerms[0]].filter(Boolean).join(" ");
    for (const genreTerm of nicheTerms.slice(0, 2)) {
      searchStrings.push([prefix, genreTerm].filter(Boolean).join(" "));
    }
  } else if (languages.length > 0 || otherCommunityTerms.length > 0) {
    searchStrings.push([languages[0], otherCommunityTerms[0]].filter(Boolean).join(" "));
  } else {
    searchStrings.push("hindi");
  }

  const searchTasks: Promise<ItunesSearchResponse>[] = [];
  for (const term of searchStrings) {
    for (const entity of entities) {
      const url = new URL("https://itunes.apple.com/search");
      url.searchParams.set("term", term);
      url.searchParams.set("country", "IN");
      url.searchParams.set("media", "music");
      url.searchParams.set("entity", entity);
      url.searchParams.set("sort", "recent");
      url.searchParams.set("limit", "100");
      searchTasks.push(fetchJsonSafe<ItunesSearchResponse>(url, fetcher, "Apple Music / iTunes"));
    }
  }

  const rssUrls: string[] = [];
  if (queryTerms.length === 0 && options.releaseType !== "music-video") {
    if (options.releaseType !== "album" && options.releaseType !== "ep") {
      rssUrls.push("https://rss.marketingtools.apple.com/api/v2/in/music/most-played/50/songs.json");
    }
    if (options.releaseType !== "single") {
      rssUrls.push("https://rss.marketingtools.apple.com/api/v2/in/music/most-played/50/albums.json");
    }
  }

  const [searchSettled, rssSettled] = await Promise.all([
    Promise.allSettled(searchTasks),
    Promise.allSettled(rssUrls.map((url) => fetchJsonSafe<AppleRssResponse>(url, fetcher, "Apple Music RSS"))),
  ]);

  const deduped = new Map<string, MusicRelease>();

  for (const res of rssSettled) {
    if (res.status !== "fulfilled") continue;
    for (const item of res.value.feed?.results ?? []) {
      if (!item.name || !item.artistName) continue;
      const releaseDate = (item.releaseDate ?? "").slice(0, 10);
      if (!matchesDateRange(releaseDate, options.dateFrom, options.dateTo)) continue;

      const isAlbum = item.kind === "albums" || item.kind === "album";
      const releaseType = isAlbum ? (/\bep\b/i.test(item.name) ? "EP" : "Album") : "Single";
      if (options.releaseType === "album" && releaseType !== "Album") continue;
      if (options.releaseType === "ep" && releaseType !== "EP") continue;
      if (options.releaseType === "single" && releaseType !== "Single") continue;

      const genres = (item.genres ?? []).map((g) => g.name).filter((name): name is string => Boolean(name));
      if (hasOtherLanguageGenre(genres, languages)) continue;

      const searchable = `${item.name} ${item.artistName} ${genres.join(" ")}`.toLowerCase();
      if (otherCommunityTerms.length > 0 && !otherCommunityTerms.some((term) => searchable.includes(term))) {
        continue;
      }
      if (expandedGenres.length > 0 && !matchesAnyExpandedTerm(searchable, expandedGenres)) {
        continue;
      }

      const dedupeKey = `${item.name.toLowerCase()}::${item.artistName.toLowerCase()}`;
      if (!deduped.has(dedupeKey)) {
        deduped.set(dedupeKey, {
          id: item.id ?? dedupeKey,
          title: item.name,
          artistName: item.artistName,
          artistUrl: item.artistUrl ?? "",
          releaseType,
          releaseDate,
          genreOrTags: genres,
          location: "India",
          platform: "Apple Music (IN)",
          releaseUrl: item.url ?? item.artistUrl ?? "",
          artworkUrl: item.artworkUrl100,
        });
      }
    }
  }

  let searchFailures = 0;
  for (const res of searchSettled) {
    if (res.status !== "fulfilled") {
      searchFailures += 1;
      continue;
    }
    for (const item of res.value.results ?? []) {
      const title = item.trackName ?? item.collectionName;
      if (!title || !item.artistName) continue;
      if (!matchesItunesTypeFilter(item, options.releaseType)) continue;

      const releaseDate = (item.releaseDate ?? "").slice(0, 10);
      if (!matchesDateRange(releaseDate, options.dateFrom, options.dateTo)) continue;

      const genres = item.primaryGenreName ? [item.primaryGenreName] : [];
      if (hasOtherLanguageGenre(genres, languages)) continue;
      if (queryTerms.length > 0 && expandedGenres.length > 0) {
        const meta = `${title} ${genres.join(" ")}`;
        if (!matchesAnyExpandedTerm(meta, expandedGenres)) continue;
      }

      const dedupeKey = `${title.toLowerCase()}::${item.artistName.toLowerCase()}`;
      if (!deduped.has(dedupeKey)) {
        deduped.set(dedupeKey, {
          id: String(item.trackId ?? item.collectionId ?? dedupeKey),
          title,
          artistName: item.artistName,
          artistUrl: item.artistViewUrl ?? "",
          releaseType: normalizeItunesReleaseType(item),
          releaseDate,
          genreOrTags: genres,
          location: item.country || "IND",
          platform: "Apple Music (IN)",
          releaseUrl: item.trackViewUrl ?? item.collectionViewUrl ?? item.artistViewUrl ?? "",
          artworkUrl: item.artworkUrl100,
        });
      }
    }
  }

  if (searchFailures === searchSettled.length && deduped.size === 0) {
    const firstRejected = searchSettled.find((r): r is PromiseRejectedResult => r.status === "rejected");
    if (firstRejected) throw firstRejected.reason;
  }

  const releases = Array.from(deduped.values()).sort((a, b) => b.releaseDate.localeCompare(a.releaseDate));
  const areaDisclaimer = options.area.trim()
    ? " Apple Music does not index artist cities, so city/area was not applied."
    : "";

  return {
    provider: "itunes",
    releases,
    total: releases.length,
    note: `Live songs & albums from Apple Music India (IN) sorted newest first.${areaDisclaimer}`,
  };
}

function formatDeezerRecordType(value: string | undefined): string {
  switch ((value ?? "").toLowerCase()) {
    case "ep":
      return "EP";
    case "single":
      return "Single";
    case "album":
      return "Album";
    default:
      return "Release";
  }
}

async function searchDeezerReleases(
  options: {
    query: string;
    community: string;
    niche: string;
    area: string;
    releaseType: ReleaseTypeFilter;
    dateFrom: string;
    dateTo: string;
  },
  fetcher: typeof fetch,
): Promise<ReleaseSearchResponse> {
  if (options.releaseType === "music-video") {
    return {
      provider: "deezer",
      releases: [],
      total: 0,
      note: "Deezer public search indexes audio releases (singles, EPs, albums) rather than music videos.",
    };
  }

  const queryParts = splitFilterTerms(options.query);
  const nicheParts = splitFilterTerms(options.niche);
  const communityParts = splitFilterTerms(options.community);
  const searchQuery = [queryParts[0], communityParts[0], nicheParts[0]].filter(Boolean).join(" ") || "hindi";

  const albumUrl = new URL("https://api.deezer.com/search/album");
  albumUrl.searchParams.set("q", searchQuery);
  albumUrl.searchParams.set("limit", "25");

  const trackUrl = new URL("https://api.deezer.com/search/track");
  trackUrl.searchParams.set("q", searchQuery);
  trackUrl.searchParams.set("limit", "20");

  const [albumPayload, trackPayload] = await Promise.all([
    fetchJsonSafe<DeezerSearchResponse<DeezerAlbumSummary>>(albumUrl, fetcher, "Deezer"),
    options.releaseType === "single" || options.releaseType === ""
      ? fetchJsonSafe<DeezerSearchResponse<DeezerTrackSummary>>(trackUrl, fetcher, "Deezer")
      : Promise.resolve<DeezerSearchResponse<DeezerTrackSummary>>({ data: [] }),
  ]);

  if (albumPayload.error?.message) {
    throw new Error(`Deezer returned an error: ${albumPayload.error.message}`);
  }

  const albumIds = new Set<number>();
  const albumSummaries = new Map<number, DeezerAlbumSummary>();

  for (const album of albumPayload.data ?? []) {
    if (album.id) {
      albumIds.add(album.id);
      albumSummaries.set(album.id, album);
    }
  }
  for (const track of trackPayload.data ?? []) {
    if (track.album?.id && albumIds.size < 20) {
      albumIds.add(track.album.id);
      if (!albumSummaries.has(track.album.id)) {
        albumSummaries.set(track.album.id, {
          id: track.album.id,
          title: track.album.title ?? track.title,
          link: `https://www.deezer.com/album/${track.album.id}`,
          cover_medium: track.album.cover_medium,
          record_type: "single",
          artist: track.artist,
        });
      }
    }
  }

  const detailTargets = Array.from(albumIds).slice(0, 18);
  const detailSettled = await Promise.allSettled(
    detailTargets.map((id) =>
      fetchJsonSafe<DeezerAlbumDetail>(`https://api.deezer.com/album/${id}`, fetcher, "Deezer"),
    ),
  );

  const detailById = new Map<number, DeezerAlbumDetail>();
  detailSettled.forEach((entry, index) => {
    if (entry.status === "fulfilled" && entry.value?.id) {
      detailById.set(detailTargets[index], entry.value);
    }
  });

  const releases: MusicRelease[] = [];
  for (const id of detailTargets) {
    const summary = albumSummaries.get(id);
    const detail = detailById.get(id);
    const title = detail?.title ?? summary?.title;
    const artist = detail?.artist ?? summary?.artist;
    if (!title || !artist?.name) continue;

    const recordTypeRaw = (detail?.record_type ?? summary?.record_type ?? "album").toLowerCase();
    if (options.releaseType && recordTypeRaw !== options.releaseType) continue;

    const releaseDate = (detail?.release_date ?? "").slice(0, 10);
    if (!matchesDateRange(releaseDate, options.dateFrom, options.dateTo)) continue;

    const genres = (detail?.genres?.data ?? [])
      .map((g) => g.name)
      .filter((name): name is string => Boolean(name));

    releases.push({
      id: String(id),
      title,
      artistName: artist.name,
      artistUrl: artist.link ?? "",
      releaseType: formatDeezerRecordType(recordTypeRaw),
      releaseDate,
      genreOrTags: genres,
      location: "Global / Streaming",
      platform: "Deezer",
      releaseUrl: detail?.link ?? summary?.link ?? `https://www.deezer.com/album/${id}`,
      artworkUrl: detail?.cover_medium ?? summary?.cover_medium,
    });
  }

  releases.sort((a, b) => b.releaseDate.localeCompare(a.releaseDate));

  return {
    provider: "deezer",
    releases,
    total: releases.length,
    note: "Live results from Deezer public catalog with hydrated release dates.",
  };
}

async function searchAudiusReleases(
  options: {
    query: string;
    community: string;
    niche: string;
    area: string;
    releaseType: ReleaseTypeFilter;
    dateFrom: string;
    dateTo: string;
  },
  fetcher: typeof fetch,
): Promise<ReleaseSearchResponse> {
  if (options.releaseType === "music-video") {
    return {
      provider: "audius",
      releases: [],
      total: 0,
      note: "Audius indexes audio tracks rather than music videos.",
    };
  }

  const queryTerm = [
    splitFilterTerms(options.query)[0],
    splitFilterTerms(options.community)[0],
    splitFilterTerms(options.niche)[0],
  ].filter(Boolean).join(" ") || "India";

  const url = new URL("https://api.audius.co/v1/tracks/search");
  url.searchParams.set("query", queryTerm);
  url.searchParams.set("app_name", "RadarArtistDirectory");
  url.searchParams.set("limit", "50");

  const payload = await fetchJsonSafe<AudiusSearchResponse>(url, fetcher, "Audius");
  const expandedAreas = expandAreaTerms(options.area);
  const expandedGenres = expandGenreTerms(options.niche);

  let mapped: MusicRelease[] = [];
  for (const track of payload.data ?? []) {
    if (!track.id || !track.title || !track.user?.name) continue;
    const releaseDate = (track.release_date || track.created_at || "").slice(0, 10);
    if (!matchesDateRange(releaseDate, options.dateFrom, options.dateTo)) continue;

    const tags = [
      track.genre ?? "",
      ...(track.tags ? track.tags.split(",").map((tag) => tag.trim()) : []),
    ].filter(Boolean);

    if (expandedGenres.length > 0 && !matchesAnyExpandedTerm(`${track.title} ${tags.join(" ")}`, expandedGenres)) {
      continue;
    }

    const permalink = track.permalink
      ? track.permalink.startsWith("http")
        ? track.permalink
        : `https://audius.co${track.permalink}`
      : "";
    const artistUrl = track.user.handle ? `https://audius.co/${track.user.handle}` : "";

    mapped.push({
      id: track.id,
      title: track.title,
      artistName: track.user.name,
      artistUrl,
      releaseType: "Track",
      releaseDate,
      genreOrTags: Array.from(new Set(tags)).slice(0, 8),
      location: track.user.location ?? "",
      platform: "Audius",
      releaseUrl: permalink || artistUrl,
      artworkUrl: track.artwork?.["150x150"] ?? track.artwork?.["480x480"],
      followers: typeof track.user.follower_count === "number" ? track.user.follower_count : undefined,
    });
  }

  if (expandedAreas.length > 0) {
    const locationMatched = mapped.filter((item) => matchesAnyExpandedTerm(item.location, expandedAreas));
    if (locationMatched.length > 0) {
      mapped = locationMatched;
    }
  }

  mapped.sort((a, b) => b.releaseDate.localeCompare(a.releaseDate));

  return {
    provider: "audius",
    releases: mapped,
    total: mapped.length,
    note: "Live tracks from the open Audius catalog, including creator follower counts when reported.",
  };
}

async function searchAllIndianSources(
  options: {
    query: string;
    community: string;
    niche: string;
    area: string;
    releaseType: ReleaseTypeFilter;
    dateFrom: string;
    dateTo: string;
    labelFilter: string;
  },
  fetcher: typeof fetch,
): Promise<ReleaseSearchResponse> {
  const [labelsRes, jioRes, itunesRes] = await Promise.allSettled([
    searchIndianLabelReleases(options, fetcher),
    searchJioSaavnReleases(options, fetcher),
    searchItunesReleases(options, fetcher),
  ]);

  const activeSources: string[] = [];
  const merged = new Map<string, MusicRelease>();

  function addItem(item: MusicRelease) {
    const key = `${item.title.toLowerCase()}::${item.artistName.toLowerCase()}`;
    const existing = merged.get(key);
    if (!existing || item.releaseDate.length > existing.releaseDate.length) {
      merged.set(key, item);
    }
  }

  if (labelsRes.status === "fulfilled" && labelsRes.value.releases.length > 0) {
    activeSources.push(`Indian Labels (${labelsRes.value.releases.length})`);
    labelsRes.value.releases.forEach(addItem);
  }
  if (jioRes.status === "fulfilled" && jioRes.value.releases.length > 0) {
    activeSources.push(`JioSaavn (${jioRes.value.releases.length})`);
    jioRes.value.releases.forEach(addItem);
  }
  if (itunesRes.status === "fulfilled" && itunesRes.value.releases.length > 0) {
    activeSources.push(`Apple Music IN (${itunesRes.value.releases.length})`);
    itunesRes.value.releases.forEach(addItem);
  }

  if (
    labelsRes.status === "rejected" &&
    jioRes.status === "rejected" &&
    itunesRes.status === "rejected"
  ) {
    throw new Error("Could not reach Indian release feeds. Please check your connection and try again.");
  }

  const releases = Array.from(merged.values()).sort((a, b) => b.releaseDate.localeCompare(a.releaseDate));
  const areaHint = options.area.trim()
    ? " City/area filters Indian Record Labels directly; JioSaavn & Apple Music do not store artist cities."
    : "";

  return {
    provider: "all-india",
    releases,
    total: releases.length,
    note: activeSources.length > 0
      ? `Combined latest releases from ${activeSources.join(", ")}.${areaHint}`
      : `No matching releases found across Indian Labels, JioSaavn, or Apple Music India.${areaHint}`,
  };
}

export async function searchPublicReleases(
  params: URLSearchParams,
  fetcher: typeof fetch = fetch,
): Promise<ReleaseSearchResponse> {
  const rawProvider = (params.get("provider") ?? "all-india").trim().toLowerCase();
  if (
    rawProvider !== "all-india" &&
    rawProvider !== "indian-labels" &&
    rawProvider !== "jiosaavn" &&
    rawProvider !== "itunes" &&
    rawProvider !== "deezer" &&
    rawProvider !== "audius" &&
    rawProvider !== "musicbrainz"
  ) {
    throw new Error(
      "provider must be all-india, indian-labels, jiosaavn, itunes, musicbrainz, deezer, or audius.",
    );
  }

  const query = readFilter(params, "query", 80);
  const community = readFilter(params, "community", 60);
  const niche = readFilter(params, "niche", 60);
  const area = readFilter(params, "area", 80);
  const labelFilter = readFilter(params, "label", 60);
  const releaseType = readReleaseType(params);
  const { dateFrom, dateTo } = readDateRange(params);

  if (rawProvider === "all-india") {
    return searchAllIndianSources(
      { query, community, niche, area, releaseType, dateFrom, dateTo, labelFilter },
      fetcher,
    );
  }

  if (rawProvider === "indian-labels") {
    const result = await searchIndianLabelReleases(
      { query, community, niche, area, releaseType, dateFrom, dateTo, labelFilter },
      fetcher,
    );
    return {
      provider: "indian-labels",
      releases: result.releases,
      total: result.releases.length,
      note: `Live YouTube uploads from ${result.activeLabels} matching Indian record label channels, sorted newest first.`,
    };
  }

  if (rawProvider === "jiosaavn") {
    const result = await searchJioSaavnReleases(
      { query, community, niche, area, releaseType, dateFrom, dateTo },
      fetcher,
    );
    return {
      provider: "jiosaavn",
      releases: result.releases,
      total: result.releases.length,
      note: result.note,
    };
  }

  if (rawProvider === "musicbrainz") {
    const result = await searchMusicBrainzReleases(params, fetcher);
    return {
      provider: "musicbrainz",
      releases: result.releases,
      total: result.total,
      note: "Live releases from MusicBrainz matching your date, type, tag, and area filters.",
    };
  }

  if (rawProvider === "deezer") {
    return searchDeezerReleases({ query, community, niche, area, releaseType, dateFrom, dateTo }, fetcher);
  }

  if (rawProvider === "audius") {
    return searchAudiusReleases({ query, community, niche, area, releaseType, dateFrom, dateTo }, fetcher);
  }

  return searchItunesReleases({ query, community, niche, area, releaseType, dateFrom, dateTo }, fetcher);
}
