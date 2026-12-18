import type { ExternalSearchProvider, ReleaseTypeFilter } from "../types.js";
import { splitFilterTerms } from "./filters.js";

export type { ExternalSearchProvider as SearchProvider };

export interface PlatformSearchFilters {
  query: string;
  community: string;
  niche: string;
  area: string;
  releaseType: ReleaseTypeFilter;
  dateFrom: string;
  dateTo: string;
  indiaFocus?: boolean;
}

export interface PlatformSearchResult {
  primaryUrl: string;
  primaryLabel: string;
  exactDateUrl?: string;
  exactDateLabel?: string;
  appliedNotes: string[];
  queryPreview: string;
}

function releaseTypeKeyword(releaseType: ReleaseTypeFilter): string {
  switch (releaseType) {
    case "single":
      return "single";
    case "album":
      return "album";
    case "ep":
      return "EP";
    case "music-video":
      return "music video";
    default:
      return "";
  }
}

function formatOrGroup(raw: string, useParens: boolean): string {
  const parts = splitFilterTerms(raw);
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0];
  const joined = parts.join(" OR ");
  return useParens ? `(${joined})` : joined;
}

function formatPlainTerms(raw: string): string {
  return splitFilterTerms(raw).join(" ");
}

function formatUtcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function parseIsoDateMs(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(ms) ? ms : null;
}

interface YouTubeDateMapping {
  sp?: string;
  label?: string;
  note?: string;
  appendYear?: string;
}

function mapYouTubeDateFilter(dateFrom: string, dateTo: string, referenceDate: Date): YouTubeDateMapping {
  if (!dateFrom && !dateTo) return {};

  const todayStr = formatUtcDate(referenceDate);
  const todayMs = parseIsoDateMs(todayStr)!;
  const fromMs = parseIsoDateMs(dateFrom);
  const toMs = parseIsoDateMs(dateTo);

  if (fromMs !== null) {
    const diffDays = Math.floor((todayMs - fromMs) / 86_400_000);
    const windowNotExpired = toMs === null || toMs >= todayMs - 366 * 86_400_000;

    if (windowNotExpired) {
      if (diffDays <= 1 && (toMs === null || toMs >= todayMs - 86_400_000)) {
        return {
          sp: "EgIIAg==",
          label: "Today",
          note: "Applied YouTube native upload filter: Today.",
        };
      }
      if (diffDays <= 7 && (toMs === null || toMs >= todayMs - 7 * 86_400_000)) {
        return {
          sp: "EgIIAw==",
          label: "This week",
          note: "Applied YouTube native upload filter: This week.",
        };
      }
      if (diffDays <= 31 && (toMs === null || toMs >= todayMs - 31 * 86_400_000)) {
        return {
          sp: "EgIIBA==",
          label: "This month",
          note: "Applied YouTube native upload filter: This month.",
        };
      }
      if (diffDays <= 366) {
        return {
          sp: "EgIIBQ==",
          label: "This year",
          note: "Applied YouTube native upload filter: This year.",
        };
      }
    }
  }

  const fromYear = dateFrom ? dateFrom.slice(0, 4) : "";
  const toYear = dateTo ? dateTo.slice(0, 4) : "";
  const singleYear = fromYear && (!toYear || fromYear === toYear) ? fromYear : "";

  return {
    appendYear: singleYear || undefined,
    note: singleYear
      ? `YouTube native presets cover up to 1 year; added "${singleYear}" to the query and prepared an exact-date Google (site:youtube.com) link.`
      : "YouTube native presets cover up to 1 year; use the exact-date Google (site:youtube.com) link for custom historical bounds.",
  };
}

function buildGoogleSiteSearchUrl(
  site: string,
  terms: string[],
  dateFrom: string,
  dateTo: string,
): string {
  const googleTerms = [
    `site:${site}`,
    ...terms,
    dateFrom && `after:${dateFrom}`,
    dateTo && `before:${dateTo}`,
  ].filter(Boolean);

  const url = new URL("https://www.google.com/search");
  url.searchParams.set("q", googleTerms.join(" "));
  return url.href;
}

export function buildPlatformSearch(
  provider: ExternalSearchProvider,
  filters: PlatformSearchFilters,
  referenceDate: Date = new Date(),
): PlatformSearchResult {
  const query = formatPlainTerms(filters.query);
  const community = formatOrGroup(filters.community, false);
  const nicheOr = formatOrGroup(filters.niche, true);
  const nicheSpace = formatPlainTerms(filters.niche);
  const areaOr = formatOrGroup(filters.area, true);
  const areaFirst = splitFilterTerms(filters.area)[0] ?? "";
  const releaseTerm = releaseTypeKeyword(filters.releaseType);
  const dateFrom = filters.dateFrom.trim();
  const dateTo = filters.dateTo.trim();
  const hasCoreText = Boolean(query || community || nicheSpace);
  const includeIndia = Boolean(filters.indiaFocus);
  const hasDates = Boolean(dateFrom || dateTo);

  const notes: string[] = [];

  if (provider === "jiosaavn-web") {
    const includeArea = Boolean(areaFirst && !hasCoreText);
    if (filters.area.trim() && hasCoreText) {
      notes.push("JioSaavn web search matches song/artist titles, so city/area was omitted.");
    }
    const terms = [query, community, nicheSpace, includeArea ? areaFirst : "", releaseTerm].filter(Boolean);
    const searchQuery = terms.join(" ");
    const primaryUrl = searchQuery
      ? `https://www.jiosaavn.com/search/${encodeURIComponent(searchQuery)}`
      : "https://www.jiosaavn.com/new-releases";
    if (hasDates) {
      notes.push("Use the exact-date Google (site:jiosaavn.com) link for date bounds.");
    }
    return {
      primaryUrl,
      primaryLabel: searchQuery ? "Open JioSaavn search" : "Open JioSaavn New Releases",
      exactDateUrl: hasDates
        ? buildGoogleSiteSearchUrl(
            "jiosaavn.com",
            [query, formatOrGroup(filters.community, true), nicheOr, areaOr, releaseTerm].filter(Boolean),
            dateFrom,
            dateTo,
          )
        : undefined,
      exactDateLabel: hasDates ? "Exact date range via Google (site:jiosaavn.com)" : undefined,
      appliedNotes: notes,
      queryPreview: searchQuery || "JioSaavn New Releases",
    };
  }

  if (provider === "gaana") {
    const includeArea = Boolean(areaFirst && !hasCoreText);
    if (filters.area.trim() && hasCoreText) {
      notes.push("Gaana web search matches song/artist titles, so city/area was omitted.");
    }
    const terms = [query, community, nicheSpace, includeArea ? areaFirst : "", releaseTerm].filter(Boolean);
    const searchQuery = terms.join(" ");
    const primaryUrl = searchQuery
      ? `https://gaana.com/search/${encodeURIComponent(searchQuery)}`
      : "https://gaana.com/newrelease";
    if (hasDates) {
      notes.push("Use the exact-date Google (site:gaana.com) link for date bounds.");
    }
    return {
      primaryUrl,
      primaryLabel: searchQuery ? "Open Gaana search" : "Open Gaana New Releases",
      exactDateUrl: hasDates
        ? buildGoogleSiteSearchUrl(
            "gaana.com",
            [query, formatOrGroup(filters.community, true), nicheOr, areaOr, releaseTerm].filter(Boolean),
            dateFrom,
            dateTo,
          )
        : undefined,
      exactDateLabel: hasDates ? "Exact date range via Google (site:gaana.com)" : undefined,
      appliedNotes: notes,
      queryPreview: searchQuery || "Gaana New Releases",
    };
  }

  if (provider === "hungama") {
    const includeArea = Boolean(areaFirst && !hasCoreText);
    if (filters.area.trim() && hasCoreText) {
      notes.push("Hungama web search matches song/artist titles, so city/area was omitted.");
    }
    const terms = [query, community, nicheSpace, includeArea ? areaFirst : "", releaseTerm].filter(Boolean);
    const searchQuery = terms.join(" ");
    const primaryUrl = searchQuery
      ? `https://www.hungama.com/search/${encodeURIComponent(searchQuery)}/`
      : "https://www.hungama.com/music/new-releases/";
    if (hasDates) {
      notes.push("Use the exact-date Google (site:hungama.com) link for date bounds.");
    }
    return {
      primaryUrl,
      primaryLabel: searchQuery ? "Open Hungama search" : "Open Hungama New Releases",
      exactDateUrl: hasDates
        ? buildGoogleSiteSearchUrl(
            "hungama.com",
            [query, formatOrGroup(filters.community, true), nicheOr, areaOr, releaseTerm].filter(Boolean),
            dateFrom,
            dateTo,
          )
        : undefined,
      exactDateLabel: hasDates ? "Exact date range via Google (site:hungama.com)" : undefined,
      appliedNotes: notes,
      queryPreview: searchQuery || "Hungama New Releases",
    };
  }

  if (provider === "wynk") {
    const includeArea = Boolean(areaFirst && !hasCoreText);
    if (filters.area.trim() && hasCoreText) {
      notes.push("Wynk web search matches song/artist titles, so city/area was omitted.");
    }
    const terms = [query, community, nicheSpace, includeArea ? areaFirst : "", releaseTerm].filter(Boolean);
    const searchQuery = terms.join(" ") || "latest hindi songs";
    const primaryUrl = `https://wynk.in/music/search/${encodeURIComponent(searchQuery)}`;
    if (hasDates) {
      notes.push("Use the exact-date Google (site:wynk.in) link for date bounds.");
    }
    return {
      primaryUrl,
      primaryLabel: "Open Wynk Music search",
      exactDateUrl: hasDates
        ? buildGoogleSiteSearchUrl(
            "wynk.in",
            [query, formatOrGroup(filters.community, true), nicheOr, areaOr, releaseTerm].filter(Boolean),
            dateFrom,
            dateTo,
          )
        : undefined,
      exactDateLabel: hasDates ? "Exact date range via Google (site:wynk.in)" : undefined,
      appliedNotes: notes,
      queryPreview: searchQuery,
    };
  }

  if (provider === "youtube") {
    const ytDate = mapYouTubeDateFilter(dateFrom, dateTo, referenceDate);
    if (ytDate.note) notes.push(ytDate.note);

    const terms = [
      query,
      formatOrGroup(filters.community, true),
      nicheOr,
      areaOr,
      releaseTerm,
      includeIndia ? "India" : "",
      ytDate.appendYear ?? "",
    ].filter(Boolean);

    const searchQuery = terms.length > 0 ? terms.join(" ") : "new hindi punjabi indie song official video";
    const url = new URL("https://www.youtube.com/results");
    url.searchParams.set("search_query", searchQuery);
    if (ytDate.sp) {
      url.searchParams.set("sp", ytDate.sp);
    }

    const exactDateTerms = [
      query,
      formatOrGroup(filters.community, true),
      nicheOr,
      areaOr,
      releaseTerm,
      includeIndia ? "India" : "",
    ].filter(Boolean);

    return {
      primaryUrl: url.href,
      primaryLabel: ytDate.label ? `Open YouTube (${ytDate.label})` : "Open YouTube results",
      exactDateUrl: hasDates
        ? buildGoogleSiteSearchUrl(
            "youtube.com",
            exactDateTerms.length ? exactDateTerms : ["hindi", "punjabi", "indie", "official video"],
            dateFrom,
            dateTo,
          )
        : undefined,
      exactDateLabel: hasDates ? "Exact date range via Google (site:youtube.com)" : undefined,
      appliedNotes: notes,
      queryPreview: searchQuery,
    };
  }

  if (provider === "youtube-music") {
    const fromYear = dateFrom ? dateFrom.slice(0, 4) : "";
    const toYear = dateTo ? dateTo.slice(0, 4) : "";
    const singleYear = fromYear && (!toYear || fromYear === toYear) ? fromYear : "";

    const includeArea = Boolean(areaFirst && !hasCoreText);
    if (filters.area.trim() && hasCoreText) {
      notes.push(`Omitted city/area "${filters.area.trim()}" from YouTube Music query so it does not restrict song matches.`);
    }

    const terms = [
      query,
      community,
      nicheSpace,
      includeArea ? areaFirst : "",
      releaseTerm,
      includeIndia ? "India" : "",
      singleYear,
    ].filter(Boolean);

    const searchQuery = terms.length > 0 ? terms.join(" ") : "latest hindi indie songs";
    const url = new URL("https://music.youtube.com/search");
    url.searchParams.set("q", searchQuery);

    if (hasDates) {
      notes.push("YouTube Music lacks a URL date-range parameter; use the exact-date Google link for strict date filtering.");
    }

    return {
      primaryUrl: url.href,
      primaryLabel: "Open YouTube Music results",
      exactDateUrl: hasDates
        ? buildGoogleSiteSearchUrl(
            "music.youtube.com",
            [query, formatOrGroup(filters.community, true), nicheOr, areaOr, releaseTerm].filter(Boolean),
            dateFrom,
            dateTo,
          )
        : undefined,
      exactDateLabel: hasDates ? "Exact date range via Google (site:music.youtube.com)" : undefined,
      appliedNotes: notes,
      queryPreview: searchQuery,
    };
  }

  if (provider === "spotify") {
    const referenceYear = referenceDate.getUTCFullYear();
    const fromYear = dateFrom ? dateFrom.slice(0, 4) : "";
    const toYear = dateTo ? dateTo.slice(0, 4) : "";
    let yearOperator = "";

    if (fromYear && toYear) {
      yearOperator = fromYear === toYear ? `year:${fromYear}` : `year:${fromYear}-${toYear}`;
      notes.push(`Applied Spotify search operator: ${yearOperator}.`);
    } else if (fromYear) {
      yearOperator = Number(fromYear) >= referenceYear ? `year:${fromYear}` : `year:${fromYear}-${referenceYear}`;
      notes.push(`Applied Spotify search operator: ${yearOperator}.`);
    } else if (toYear) {
      yearOperator = `year:1950-${toYear}`;
      notes.push(`Applied Spotify search operator: ${yearOperator}.`);
    }

    const includeArea = Boolean(areaFirst && !hasCoreText);
    if (filters.area.trim() && hasCoreText) {
      notes.push(`Omitted city/area "${filters.area.trim()}" from Spotify query because Spotify search does not index artist cities.`);
    }

    const terms = [
      query,
      formatOrGroup(filters.community, false),
      nicheOr,
      includeArea ? areaFirst : "",
      filters.releaseType === "music-video" ? "" : releaseTerm,
      includeIndia ? "India" : "",
      !hasCoreText && !includeArea ? "hindi punjabi indie" : "",
      yearOperator,
    ].filter(Boolean);

    const searchQuery = terms.join(" ");
    if (hasDates) {
      notes.push("Spotify supports year-level filtering natively; use the Google (site:open.spotify.com) link for day/month indexing.");
    }

    return {
      primaryUrl: `https://open.spotify.com/search/${encodeURIComponent(searchQuery)}`,
      primaryLabel: yearOperator ? `Open Spotify (${yearOperator})` : "Open Spotify results",
      exactDateUrl: hasDates
        ? buildGoogleSiteSearchUrl(
            "open.spotify.com",
            [query, formatOrGroup(filters.community, true), nicheOr, areaOr, releaseTerm].filter(Boolean),
            dateFrom,
            dateTo,
          )
        : undefined,
      exactDateLabel: hasDates ? "Exact date range via Google (site:open.spotify.com)" : undefined,
      appliedNotes: notes,
      queryPreview: searchQuery,
    };
  }

  if (provider === "soundcloud") {
    const terms = [
      query,
      community,
      nicheSpace,
      areaFirst,
      filters.releaseType === "music-video" ? "" : releaseTerm,
      includeIndia ? "India" : "",
    ].filter(Boolean);
    const searchQuery = terms.length > 0 ? terms.join(" ") : "India hip hop indie";
    const endpoint = filters.releaseType === "album"
      ? "https://soundcloud.com/search/albums"
      : "https://soundcloud.com/search/tracks";
    const url = new URL(endpoint);
    url.searchParams.set("q", searchQuery);

    if (hasDates) {
      notes.push("SoundCloud public web search does not accept URL date params; use the exact-date Google (site:soundcloud.com) link.");
    }

    return {
      primaryUrl: url.href,
      primaryLabel: "Open SoundCloud results",
      exactDateUrl: hasDates
        ? buildGoogleSiteSearchUrl(
            "soundcloud.com",
            [query, formatOrGroup(filters.community, true), nicheOr, areaOr].filter(Boolean),
            dateFrom,
            dateTo,
          )
        : undefined,
      exactDateLabel: hasDates ? "Exact date range via Google (site:soundcloud.com)" : undefined,
      appliedNotes: notes,
      queryPreview: searchQuery,
    };
  }

  if (provider === "bandcamp") {
    const terms = [
      query,
      community,
      nicheSpace,
      areaFirst,
      filters.releaseType === "ep" ? "EP" : "",
      includeIndia ? "India" : "",
    ].filter(Boolean);
    const searchQuery = terms.length > 0 ? terms.join(" ") : "India";
    const url = new URL("https://bandcamp.com/search");
    url.searchParams.set("q", searchQuery);
    if (filters.releaseType === "album") url.searchParams.set("item_type", "a");
    if (filters.releaseType === "single") url.searchParams.set("item_type", "t");

    if (hasDates) {
      notes.push("Bandcamp search does not accept custom URL date bounds; use the exact-date Google (site:bandcamp.com) link.");
    }

    return {
      primaryUrl: url.href,
      primaryLabel: "Open Bandcamp results",
      exactDateUrl: hasDates
        ? buildGoogleSiteSearchUrl(
            "bandcamp.com",
            [query, formatOrGroup(filters.community, true), nicheOr, areaOr].filter(Boolean),
            dateFrom,
            dateTo,
          )
        : undefined,
      exactDateLabel: hasDates ? "Exact date range via Google (site:bandcamp.com)" : undefined,
      appliedNotes: notes,
      queryPreview: searchQuery,
    };
  }

  // Instagram via Google site search
  const igTerms = [
    query,
    formatOrGroup(filters.community, true),
    nicheOr,
    areaOr,
    releaseTerm || '"new song" OR "new release" OR "single" OR "album" OR "EP"',
    includeIndia ? "India" : "",
  ].filter(Boolean);
  if (dateFrom || dateTo) {
    notes.push("Applied Google after:/before: date operators on indexed public Instagram pages.");
  }

  const primaryUrl = buildGoogleSiteSearchUrl("instagram.com", igTerms, dateFrom, dateTo);
  return {
    primaryUrl,
    primaryLabel: "Open Instagram web results",
    appliedNotes: notes,
    queryPreview: [
      "site:instagram.com",
      ...igTerms,
      dateFrom && `after:${dateFrom}`,
      dateTo && `before:${dateTo}`,
    ].filter(Boolean).join(" "),
  };
}

export function buildPlatformSearchUrl(
  provider: ExternalSearchProvider,
  filters: PlatformSearchFilters,
  referenceDate?: Date,
): string {
  return buildPlatformSearch(provider, filters, referenceDate).primaryUrl;
}
