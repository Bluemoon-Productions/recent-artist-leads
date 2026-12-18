import type { MusicRelease, ReleaseTypeFilter } from "../types.js";
import {
  expandAreaTerms,
  expandGenreTerms,
  extractLanguageFilters,
  KNOWN_INDIAN_LANGUAGES,
  matchesAnyExpandedTerm,
  splitFilterTerms,
} from "./filters.js";
import { matchesDateRange } from "./musicbrainz.js";

export type LabelCategory = "indie" | "major";

export interface IndianRecordLabel {
  id: string;
  name: string;
  category: LabelCategory;
  channelId: string;
  tags: string[];
  languages: string[];
  region: string;
}

export const INDIAN_RECORD_LABELS: IndianRecordLabel[] = [
  {
    id: "azadi-records",
    name: "Azadi Records",
    category: "indie",
    channelId: "UC9w42m30m9mC_WpIqG933fQ",
    tags: ["Indian Hip-Hop", "Indie", "Rap", "Desi Hip-Hop"],
    languages: ["hindi", "punjabi", "urdu", "english"],
    region: "New Delhi / Mumbai / Maharashtra",
  },
  {
    id: "kalamkaar",
    name: "Kalamkaar",
    category: "indie",
    channelId: "UC99IVRmbb0vJZ1Vge2HtMHg",
    tags: ["Desi Hip-Hop", "Rap", "Hip-Hop"],
    languages: ["hindi", "punjabi", "haryanvi"],
    region: "Delhi NCR / New Delhi",
  },
  {
    id: "mass-appeal-india",
    name: "Mass Appeal India",
    category: "indie",
    channelId: "UCCuVRDBPU8YNZhkPGux1NPQ",
    tags: ["Indian Hip-Hop", "Rap", "Indie", "Hip-Hop"],
    languages: ["hindi", "punjabi", "marathi", "english"],
    region: "Mumbai / Maharashtra / India",
  },
  {
    id: "indie-music-label",
    name: "Indie Music Label",
    category: "indie",
    channelId: "UCdNZZ9znjaiOXNi004mHxSg",
    tags: ["Indie Pop", "Hindi Pop", "Pop", "Singles"],
    languages: ["hindi", "punjabi"],
    region: "Mumbai / Maharashtra / India",
  },
  {
    id: "desi-melodies",
    name: "Desi Melodies",
    category: "major",
    channelId: "UCrVv-8DkJd8Z36Gf1_zM70Q",
    tags: ["Punjabi", "Hindi Pop", "Pop", "Music Video"],
    languages: ["punjabi", "hindi"],
    region: "Punjab / Chandigarh / Mohali",
  },
  {
    id: "vyrl-universal",
    name: "Universal Music India / VYRL",
    category: "major",
    channelId: "UC-lJ-F5mlPP6SYPkkq6gjwA",
    tags: ["Pop", "Indie Pop", "Hindi", "Indie"],
    languages: ["hindi", "punjabi", "english"],
    region: "Mumbai / Maharashtra / India",
  },
  {
    id: "zee-music",
    name: "Zee Music Company",
    category: "major",
    channelId: "UCFFbwnve3yF62-tVXkTyHqg",
    tags: ["Hindi", "Bollywood", "Pop", "Indie"],
    languages: ["hindi", "marathi", "punjabi", "bhojpuri"],
    region: "Mumbai / Maharashtra / India",
  },
  {
    id: "t-series",
    name: "T-Series",
    category: "major",
    channelId: "UCq-Fj5jknLsUf-MWSy4_brA",
    tags: ["Hindi", "Punjabi", "Bollywood", "Pop", "Rap"],
    languages: ["hindi", "punjabi", "haryanvi", "bhojpuri", "tamil", "telugu"],
    region: "Mumbai / Delhi / Noida",
  },
  {
    id: "sony-music-india",
    name: "Sony Music India",
    category: "major",
    channelId: "UC56gTxNs4f9xZ7Pa2i5xNzg",
    tags: ["Hindi", "Pop", "Indie", "Indie Pop"],
    languages: ["hindi", "tamil", "telugu", "punjabi"],
    region: "Mumbai / Maharashtra / India",
  },
  {
    id: "saregama-music",
    name: "Saregama Music",
    category: "major",
    channelId: "UCIs8jhyrk_x0e7lRla4v_Ww",
    tags: ["Hindi", "Regional", "Indie", "Pop"],
    languages: ["hindi", "bengali", "tamil", "telugu", "marathi", "punjabi"],
    region: "Kolkata / Mumbai / West Bengal",
  },
  {
    id: "tips-official",
    name: "Tips Official",
    category: "major",
    channelId: "UCJrDMFOdv1I2k8n9oK_V21w",
    tags: ["Hindi", "Punjabi", "Pop", "Bollywood"],
    languages: ["hindi", "punjabi"],
    region: "Mumbai / Maharashtra / India",
  },
  {
    id: "speed-records",
    name: "Speed Records",
    category: "major",
    channelId: "UCOsyDsO5tIt-VZ1iwjdQmew",
    tags: ["Punjabi", "Pop", "Bhangra", "Rap"],
    languages: ["punjabi", "hindi"],
    region: "Chandigarh / Punjab",
  },
];

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&apos;/g, "'");
}

function extractTagValue(block: string, tagName: string): string {
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = block.match(new RegExp(`<${escaped}[^>]*>([\\s\\S]*?)<\\/${escaped}>`, "i"));
  return match ? decodeXmlEntities(match[1].trim()) : "";
}

function extractAttribute(block: string, tagName: string, attrName: string): string {
  const escapedTag = tagName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const escapedAttr = attrName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = block.match(new RegExp(`<${escapedTag}[^>]*\\b${escapedAttr}="([^"]*)"`, "i"));
  return match ? decodeXmlEntities(match[1].trim()) : "";
}

function parseArtistAndTitle(rawTitle: string, fallbackChannelName: string): { artistName: string; title: string } {
  const cleaned = rawTitle
    .replace(/\((official\s*(music\s*)?video|official\s*audio|lyric\s*video|full\s*song|full\s*video|teaser|trailer)[^)]*\)/gi, "")
    .replace(/\[(official\s*(music\s*)?video|official\s*audio|lyric\s*video)[^\]]*\]/gi, "")
    .trim();

  const dashSplit = cleaned.split(/\s+[-–—]\s+/);
  if (dashSplit.length >= 2 && dashSplit[0].length >= 2 && dashSplit[0].length <= 45) {
    return {
      artistName: dashSplit[0].trim(),
      title: dashSplit.slice(1).join(" - ").trim() || rawTitle,
    };
  }

  const pipeParts = cleaned.split(/\s*\|\s*/).map((part) => part.trim()).filter(Boolean);
  if (pipeParts.length >= 2) {
    const candidateArtist = pipeParts[1];
    if (
      candidateArtist.length >= 2 &&
      candidateArtist.length <= 50 &&
      !/official|video|audio|song|jukebox|teaser|trailer|new\s+song|latest/i.test(candidateArtist)
    ) {
      return {
        title: pipeParts[0],
        artistName: candidateArtist,
      };
    }
  }

  return {
    title: rawTitle,
    artistName: fallbackChannelName,
  };
}

function inferYoutubeReleaseType(rawTitle: string): string {
  const lower = rawTitle.toLowerCase();
  if (/\bep\b/.test(lower)) return "EP";
  if (/\balbum\b|full\s+album|jukebox/.test(lower)) return "Album";
  if (/music\s+video|official\s+video|\bmv\b/.test(lower)) return "Music Video";
  if (/audio|lyric|single/.test(lower)) return "Single";
  return "Music Video";
}

function matchesLabelReleaseType(rawTitle: string, filter: ReleaseTypeFilter): boolean {
  if (!filter) return true;
  const inferred = inferYoutubeReleaseType(rawTitle).toLowerCase();
  if (filter === "ep") return inferred === "ep";
  if (filter === "album") return inferred === "album";
  if (filter === "music-video") return inferred === "music video";
  if (filter === "single") return inferred === "single" || inferred === "music video";
  return true;
}

function hasConflictingLanguageTag(rawTitle: string, requestedLanguages: string[]): boolean {
  if (requestedLanguages.length === 0) return false;
  const lowerTitle = rawTitle.toLowerCase();
  for (const lang of KNOWN_INDIAN_LANGUAGES) {
    if (requestedLanguages.includes(lang)) continue;
    // Detect explicit regional language tags in video titles like "(Tamil)", "| Telugu Song", "[Bhojpuri]"
    if (new RegExp(`(?:\\(|\\[|\\||\\b)${lang}(?:\\)|\\]|\\s+song|\\s+video|\\s+version|\\b)`, "i").test(lowerTitle)) {
      if (new RegExp(`(?:\\(|\\[|\\|)\\s*${lang}\\b`, "i").test(lowerTitle)) {
        return true;
      }
    }
  }
  return false;
}

export function selectLabels(labelFilter: string): IndianRecordLabel[] {
  const normalized = labelFilter.trim().toLowerCase();
  if (!normalized || normalized === "all") return INDIAN_RECORD_LABELS;
  if (normalized === "indie" || normalized === "major") {
    return INDIAN_RECORD_LABELS.filter((label) => label.category === normalized);
  }
  const exact = INDIAN_RECORD_LABELS.filter((label) => label.id === normalized);
  return exact.length > 0 ? exact : INDIAN_RECORD_LABELS;
}

export async function searchIndianLabelReleases(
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
  fetcher: typeof fetch = fetch,
): Promise<{ releases: MusicRelease[]; activeLabels: number }> {
  const { languages, otherCommunityTerms } = extractLanguageFilters(options.community);
  const queryTerms = splitFilterTerms(options.query).map((term) => term.toLowerCase());
  const expandedGenres = expandGenreTerms(options.niche);
  const expandedAreas = expandAreaTerms(options.area);

  // Pre-filter labels by language and area when specified so we don't fetch unrelated label feeds unnecessarily
  const labels = selectLabels(options.labelFilter).filter((label) => {
    if (languages.length > 0 && !languages.some((lang) => label.languages.includes(lang))) {
      return false;
    }
    if (expandedAreas.length > 0) {
      const regionLower = label.region.toLowerCase();
      // Match expanded area terms OR raw input terms directly against the region string
      const rawAreaTerms = splitFilterTerms(options.area).map((t) => t.toLowerCase());
      const allAreaTerms = Array.from(new Set([...expandedAreas, ...rawAreaTerms]));
      if (!allAreaTerms.some((term) => regionLower.includes(term))) return false;
    }
    return true;
  });

  if (labels.length === 0) {
    return { releases: [], activeLabels: 0 };
  }

  const feedResults = await Promise.allSettled(
    labels.map(async (label) => {
      const feedUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${label.channelId}`;
      const response = await fetcher(feedUrl, {
        headers: { Accept: "application/atom+xml, application/xml, text/xml" },
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} for ${label.name}`);
      }
      const xml = await response.text();
      return { label, xml };
    }),
  );

  const releases: MusicRelease[] = [];
  let activeLabels = 0;

  for (const result of feedResults) {
    if (result.status !== "fulfilled") continue;
    activeLabels += 1;
    const { label, xml } = result.value;
    const entries = xml.match(/<entry>[\s\S]*?<\/entry>/gi) ?? [];

    for (const entry of entries) {
      const videoId = extractTagValue(entry, "yt:videoId");
      const rawTitle = extractTagValue(entry, "title");
      const published = extractTagValue(entry, "published").slice(0, 10);
      const watchUrl =
        extractAttribute(entry, "link", "href") ||
        (videoId ? `https://www.youtube.com/watch?v=${videoId}` : "");
      const thumbnail = extractAttribute(entry, "media:thumbnail", "url");

      if (!rawTitle || !watchUrl) continue;
      if (/\b(teaser|promo|trailer|#shorts|shorts)\b/i.test(rawTitle) && !options.query) continue;
      if (!matchesDateRange(published, options.dateFrom, options.dateTo)) continue;
      if (!matchesLabelReleaseType(rawTitle, options.releaseType)) continue;
      if (hasConflictingLanguageTag(rawTitle, languages)) continue;

      const { artistName, title } = parseArtistAndTitle(rawTitle, label.name);
      const textAndTags = `${rawTitle} ${artistName} ${label.name} ${label.tags.join(" ")} ${label.languages.join(" ")} ${label.region}`.toLowerCase();

      if (queryTerms.length > 0 && !queryTerms.some((term) => `${rawTitle} ${artistName} ${label.name}`.toLowerCase().includes(term))) {
        continue;
      }
      if (otherCommunityTerms.length > 0 && !otherCommunityTerms.some((term) => textAndTags.includes(term))) {
        continue;
      }
      if (expandedGenres.length > 0 && !matchesAnyExpandedTerm(`${rawTitle} ${label.tags.join(" ")}`, expandedGenres)) {
        continue;
      }

      releases.push({
        id: videoId || watchUrl,
        title,
        artistName,
        artistUrl: `https://www.youtube.com/channel/${label.channelId}`,
        releaseType: inferYoutubeReleaseType(rawTitle),
        releaseDate: published,
        genreOrTags: label.tags,
        location: label.region,
        platform: `YouTube · ${label.name}`,
        releaseUrl: watchUrl,
        artworkUrl: thumbnail || undefined,
        label: label.name,
      });
    }
  }

  releases.sort((a, b) => b.releaseDate.localeCompare(a.releaseDate));
  return { releases, activeLabels };
}
