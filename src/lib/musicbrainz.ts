import type { Artist, MusicRelease, ReleaseTypeFilter } from "../types.js";
import {
  detectKnownLanguage,
  expandGenreTerms,
  extractLanguageFilters,
  splitFilterTerms,
} from "./filters.js";

export type MusicBrainzArtist = Artist;

interface MusicBrainzRelation {
  type?: string;
  url?: { resource?: string };
}

interface MusicBrainzTag {
  name?: string;
  count?: number;
}

interface MusicBrainzArtistRecord {
  id?: string;
  name?: string;
  type?: string;
  country?: string;
  area?: { name?: string };
  "begin-area"?: { name?: string };
  tags?: MusicBrainzTag[];
  relations?: MusicBrainzRelation[];
}

interface MusicBrainzArtistResponse {
  count?: number;
  artists?: MusicBrainzArtistRecord[];
}

interface MusicBrainzArtistCredit {
  name?: string;
  artist?: {
    id?: string;
    name?: string;
  };
}

interface MusicBrainzReleaseRecord {
  id?: string;
  title?: string;
  date?: string;
  country?: string;
  "artist-credit"?: MusicBrainzArtistCredit[];
  "release-group"?: {
    id?: string;
    "primary-type"?: string;
  };
  tags?: MusicBrainzTag[];
}

interface MusicBrainzReleaseResponse {
  count?: number;
  releases?: MusicBrainzReleaseRecord[];
}

const MB_HEADERS = {
  Accept: "application/json",
  "User-Agent": "RadarArtistDirectory/1.1 (https://github.com/Bluemoon-Productions/recent-artist-leasd)",
};

export function escapeLucene(value: string): string {
  return value.replace(/[+\-!(){}[\]^"~*?:\\/]/g, "\\$&");
}

function searchField(field: string, value: string): string {
  return `${field}:"${escapeLucene(value)}"`;
}

function buildOrField(field: string, values: string[]): string {
  const unique = Array.from(new Set(values.map((v) => v.trim()).filter(Boolean)));
  if (unique.length === 0) return "";
  if (unique.length === 1) return searchField(field, unique[0]);
  return `(${unique.map((val) => searchField(field, val)).join(" OR ")})`;
}

function buildCommunityClause(rawCommunity: string, forReleases: boolean): string {
  if (!rawCommunity) return "";
  const { languages, otherCommunityTerms } = extractLanguageFilters(rawCommunity);
  const clauses: string[] = [];

  for (const lang of languages) {
    const info = detectKnownLanguage(lang);
    if (forReleases && info) {
      clauses.push(`lang:${info.mbCode}`);
    }
    clauses.push(searchField("tag", lang));
  }
  for (const term of otherCommunityTerms) {
    clauses.push(searchField("tag", term));
  }

  if (clauses.length === 0) return "";
  return clauses.length === 1 ? clauses[0] : `(${clauses.join(" OR ")})`;
}

function buildNicheClause(rawNiche: string): string {
  if (!rawNiche) return "";
  const expanded = expandGenreTerms(rawNiche).slice(0, 8);
  return buildOrField("tag", expanded);
}

function socialProfile(relations: MusicBrainzRelation[] | undefined, domain: string): string {
  const resource = relations?.find((relation) => {
    try {
      const hostname = new URL(relation.url?.resource ?? "").hostname;
      return hostname === domain || hostname.endsWith(`.${domain}`);
    } catch {
      return false;
    }
  })?.url?.resource;
  return resource ?? "";
}

function topTags(tags: MusicBrainzTag[] | undefined): string[] {
  return (tags ?? [])
    .filter((tag): tag is { name: string; count?: number } => typeof tag.name === "string")
    .sort((left, right) => (right.count ?? 0) - (left.count ?? 0))
    .slice(0, 8)
    .map((tag) => tag.name);
}

function mapArtist(artist: MusicBrainzArtistRecord): MusicBrainzArtist | null {
  if (!artist.id || !artist.name) return null;
  return {
    id: artist.id,
    name: artist.name,
    type: artist.type ?? "Unknown",
    location: artist["begin-area"]?.name ?? artist.area?.name ?? "",
    country: artist.country ?? "",
    tags: topTags(artist.tags),
    profileUrl: `https://musicbrainz.org/artist/${artist.id}`,
    instagram: socialProfile(artist.relations, "instagram.com"),
    youtube: socialProfile(artist.relations, "youtube.com"),
    spotify: socialProfile(artist.relations, "spotify.com"),
  };
}

export function readFilter(params: URLSearchParams, name: string, maxLength: number): string {
  const value = (params.get(name) ?? "").trim();
  if (value.length > maxLength) {
    throw new Error(`${name} must be ${maxLength} characters or fewer.`);
  }
  return value;
}

export function readDateFilter(params: URLSearchParams, name: string): string {
  const value = (params.get(name) ?? "").trim();
  if (!value) return "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`${name} must be in YYYY-MM-DD format.`);
  }
  return value;
}

export function readDateRange(params: URLSearchParams): { dateFrom: string; dateTo: string } {
  const dateFrom = readDateFilter(params, "dateFrom");
  const dateTo = readDateFilter(params, "dateTo");
  if (dateFrom && dateTo && dateFrom > dateTo) {
    throw new Error("dateFrom must be on or before dateTo.");
  }
  return { dateFrom, dateTo };
}

export function readReleaseType(params: URLSearchParams): ReleaseTypeFilter {
  const value = (params.get("releaseType") ?? "").trim().toLowerCase();
  if (!value) return "";
  if (value === "single" || value === "album" || value === "ep" || value === "music-video") {
    return value;
  }
  throw new Error("releaseType must be single, album, ep, or music-video.");
}

export function matchesDateRange(rawDate: string | undefined, dateFrom: string, dateTo: string): boolean {
  if (!dateFrom && !dateTo) return true;
  if (!rawDate) return false;

  const trimmed = rawDate.trim().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    if (dateFrom && trimmed < dateFrom) return false;
    if (dateTo && trimmed > dateTo) return false;
    return true;
  }
  if (/^\d{4}-\d{2}$/.test(trimmed)) {
    const earliest = `${trimmed}-01`;
    const latest = `${trimmed}-31`;
    if (dateFrom && earliest < dateFrom) return false;
    if (dateTo && latest > dateTo) return false;
    return true;
  }
  if (/^\d{4}$/.test(trimmed)) {
    const earliest = `${trimmed}-01-01`;
    const latest = `${trimmed}-12-31`;
    if (dateFrom && earliest < dateFrom) return false;
    if (dateTo && latest > dateTo) return false;
    return true;
  }
  return false;
}

async function fetchMusicBrainzJson<T>(url: URL, fetcher: typeof fetch): Promise<T> {
  const requestOptions: RequestInit = { headers: MB_HEADERS };
  let response = await fetcher(url, { ...requestOptions, signal: AbortSignal.timeout(15000) });

  if (response.status === 429 || response.status === 503) {
    const retryAfter = Number(response.headers.get("Retry-After"));
    const waitMs = Number.isFinite(retryAfter) ? Math.min(Math.max(retryAfter, 1), 3) * 1000 : 1100;
    await new Promise((resolve) => setTimeout(resolve, waitMs));
    response = await fetcher(url, { ...requestOptions, signal: AbortSignal.timeout(15000) });
  }

  if (!response.ok) {
    throw new Error(`MusicBrainz returned HTTP ${response.status}. Please try again shortly.`);
  }

  const contentType = response.headers.get("content-type") ?? "";
  const body = await response.text();
  if (!contentType.includes("json") && body.trimStart().startsWith("<")) {
    throw new Error("MusicBrainz returned an HTML response instead of JSON. Please try again shortly.");
  }

  return JSON.parse(body) as T;
}

async function findIndianArtistIdsByArea(
  area: string,
  query: string,
  fetcher: typeof fetch,
): Promise<string[]> {
  const areaTerms = splitFilterTerms(area);
  const terms = ["country:IN"];
  const areaClause = buildOrField("area", areaTerms);
  if (areaClause) terms.push(areaClause);
  if (query) terms.push(buildOrField("artist", splitFilterTerms(query)));

  const url = new URL("https://musicbrainz.org/ws/2/artist/");
  url.searchParams.set("query", terms.join(" AND "));
  url.searchParams.set("fmt", "json");
  url.searchParams.set("limit", "25");

  const data = await fetchMusicBrainzJson<MusicBrainzArtistResponse>(url, fetcher);
  return (data.artists ?? [])
    .map((artist) => artist.id)
    .filter((id): id is string => typeof id === "string" && id.length > 0);
}

function buildReleaseLuceneTerms(options: {
  query: string;
  community: string;
  niche: string;
  areaArtistIds?: string[];
  releaseType: ReleaseTypeFilter;
  dateFrom: string;
  dateTo: string;
}): string[] {
  const { query, community, niche, areaArtistIds, releaseType, dateFrom, dateTo } = options;
  const terms: string[] = [];

  if (areaArtistIds && areaArtistIds.length > 0) {
    terms.push(`arid:(${areaArtistIds.join(" OR ")})`);
  } else if (query) {
    terms.push("(country:IN OR country:XW)");
  } else {
    terms.push("country:IN");
  }

  if (query) {
    const queryParts = splitFilterTerms(query);
    const artistClause = buildOrField("artist", queryParts);
    const releaseClause = buildOrField("release", queryParts);
    terms.push(`(${artistClause} OR ${releaseClause})`);
  }

  const communityClause = buildCommunityClause(community, true);
  if (communityClause) terms.push(communityClause);

  const nicheClause = buildNicheClause(niche);
  if (nicheClause) terms.push(nicheClause);

  if (releaseType === "single" || releaseType === "album" || releaseType === "ep") {
    terms.push(`primarytype:${releaseType}`);
  }
  if (dateFrom || dateTo) {
    terms.push(`date:[${dateFrom || "*"} TO ${dateTo || "*"}]`);
  }

  return terms;
}

export async function searchMusicBrainzReleases(
  params: URLSearchParams,
  fetcher: typeof fetch = fetch,
): Promise<{ releases: MusicRelease[]; total: number }> {
  const query = readFilter(params, "query", 80);
  const community = readFilter(params, "community", 60);
  const niche = readFilter(params, "niche", 60);
  const area = readFilter(params, "area", 80);
  const releaseType = readReleaseType(params);
  const { dateFrom, dateTo } = readDateRange(params);

  let areaArtistIds: string[] | undefined;
  if (area) {
    areaArtistIds = await findIndianArtistIdsByArea(area, query, fetcher);
    if (areaArtistIds.length === 0) {
      return { releases: [], total: 0 };
    }
  }

  const terms = buildReleaseLuceneTerms({
    query,
    community,
    niche,
    areaArtistIds,
    releaseType,
    dateFrom,
    dateTo,
  });

  const url = new URL("https://musicbrainz.org/ws/2/release/");
  url.searchParams.set("query", terms.join(" AND "));
  url.searchParams.set("fmt", "json");
  url.searchParams.set("limit", "100");

  const result = await fetchMusicBrainzJson<MusicBrainzReleaseResponse>(url, fetcher);
  const deduped = new Map<string, MusicRelease>();

  for (const item of result.releases ?? []) {
    if (!item.id || !item.title) continue;
    const rawDate = item.date ?? "";
    if (!matchesDateRange(rawDate, dateFrom, dateTo)) continue;

    const credits = item["artist-credit"] ?? [];
    const primaryCredit = credits[0];
    const artistName = credits
      .map((credit) => credit.name ?? credit.artist?.name ?? "")
      .filter(Boolean)
      .join(", ") || "Unknown artist";
    const artistId = primaryCredit?.artist?.id ?? "";
    const groupId = item["release-group"]?.id;
    const dedupeKey = groupId || `${item.title.toLowerCase()}::${artistName.toLowerCase()}`;

    const candidate: MusicRelease = {
      id: item.id,
      title: item.title,
      artistName,
      artistUrl: artistId ? `https://musicbrainz.org/artist/${artistId}` : "",
      releaseType: item["release-group"]?.["primary-type"] ?? "Release",
      releaseDate: rawDate,
      genreOrTags: topTags(item.tags),
      location: area || item.country || "IN",
      platform: "MusicBrainz",
      releaseUrl: `https://musicbrainz.org/release/${item.id}`,
    };

    const existing = deduped.get(dedupeKey);
    if (!existing) {
      deduped.set(dedupeKey, candidate);
    } else if (
      (candidate.releaseDate.length > existing.releaseDate.length) ||
      (item.country === "IN" && existing.location !== "IN")
    ) {
      deduped.set(dedupeKey, candidate);
    }
  }

  const releases = Array.from(deduped.values());
  if (dateFrom || dateTo) {
    releases.sort((a, b) => b.releaseDate.localeCompare(a.releaseDate));
  }

  return {
    releases,
    total: dateFrom || dateTo ? releases.length : (result.count ?? releases.length),
  };
}

export async function searchMusicBrainz(
  params: URLSearchParams,
  fetcher: typeof fetch = fetch,
): Promise<{ artists: MusicBrainzArtist[]; total: number }> {
  const query = readFilter(params, "query", 80);
  const community = readFilter(params, "community", 60);
  const niche = readFilter(params, "niche", 60);
  const area = readFilter(params, "area", 80);
  const releaseType = readReleaseType(params);
  const { dateFrom, dateTo } = readDateRange(params);

  if (dateFrom || dateTo || releaseType) {
    const releaseTerms = buildReleaseLuceneTerms({
      query,
      community,
      niche,
      releaseType,
      dateFrom,
      dateTo,
    });
    const releaseUrl = new URL("https://musicbrainz.org/ws/2/release/");
    releaseUrl.searchParams.set("query", releaseTerms.join(" AND "));
    releaseUrl.searchParams.set("fmt", "json");
    releaseUrl.searchParams.set("limit", "100");

    const releaseResult = await fetchMusicBrainzJson<MusicBrainzReleaseResponse>(releaseUrl, fetcher);
    const artistIds = new Set<string>();
    for (const release of releaseResult.releases ?? []) {
      if (!matchesDateRange(release.date, dateFrom, dateTo)) continue;
      for (const credit of release["artist-credit"] ?? []) {
        if (credit.artist?.id) {
          artistIds.add(credit.artist.id);
          if (artistIds.size >= 25) break;
        }
      }
      if (artistIds.size >= 25) break;
    }

    if (artistIds.size === 0) {
      return { artists: [], total: 0 };
    }

    const artistTerms = [`arid:(${Array.from(artistIds).join(" OR ")})`];
    const areaClause = buildOrField("area", splitFilterTerms(area));
    if (areaClause) artistTerms.push(areaClause);

    const artistUrl = new URL("https://musicbrainz.org/ws/2/artist/");
    artistUrl.searchParams.set("query", artistTerms.join(" AND "));
    artistUrl.searchParams.set("fmt", "json");
    artistUrl.searchParams.set("limit", "25");
    artistUrl.searchParams.set("inc", "url-rels+tags");

    const artistResult = await fetchMusicBrainzJson<MusicBrainzArtistResponse>(artistUrl, fetcher);
    const artists = (artistResult.artists ?? [])
      .map(mapArtist)
      .filter((artist): artist is MusicBrainzArtist => artist !== null);

    return { artists, total: artists.length };
  }

  const terms = ["country:IN"];
  if (query) terms.push(buildOrField("artist", splitFilterTerms(query)));
  const communityClause = buildCommunityClause(community, false);
  if (communityClause) terms.push(communityClause);
  const nicheClause = buildNicheClause(niche);
  if (nicheClause) terms.push(nicheClause);
  const areaClause = buildOrField("area", splitFilterTerms(area));
  if (areaClause) terms.push(areaClause);

  const url = new URL("https://musicbrainz.org/ws/2/artist/");
  url.searchParams.set("query", terms.join(" AND "));
  url.searchParams.set("fmt", "json");
  url.searchParams.set("limit", "100");
  url.searchParams.set("inc", "url-rels+tags");

  const result = await fetchMusicBrainzJson<MusicBrainzArtistResponse>(url, fetcher);
  return {
    artists: (result.artists ?? []).map(mapArtist).filter((artist): artist is MusicBrainzArtist => artist !== null),
    total: result.count ?? 0,
  };
}
