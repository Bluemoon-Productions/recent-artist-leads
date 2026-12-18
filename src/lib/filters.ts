export function splitFilterTerms(raw: string): string[] {
  return raw
    .split(/[,/;|]+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

const LANGUAGE_MAP: Record<string, { mbCode: string; aliases: string[] }> = {
  hindi: { mbCode: "hin", aliases: ["hindi", "bollywood", "hindustani", "desi"] },
  punjabi: { mbCode: "pan", aliases: ["punjabi", "bhangra", "pollywood"] },
  tamil: { mbCode: "tam", aliases: ["tamil", "kollywood"] },
  telugu: { mbCode: "tel", aliases: ["telugu", "tollywood"] },
  marathi: { mbCode: "mar", aliases: ["marathi"] },
  bengali: { mbCode: "ben", aliases: ["bengali", "bangla"] },
  gujarati: { mbCode: "guj", aliases: ["gujarati"] },
  kannada: { mbCode: "kan", aliases: ["kannada", "sandalwood"] },
  malayalam: { mbCode: "mal", aliases: ["malayalam", "mollywood"] },
  haryanvi: { mbCode: "bgc", aliases: ["haryanvi"] },
  bhojpuri: { mbCode: "bho", aliases: ["bhojpuri"] },
  urdu: { mbCode: "urd", aliases: ["urdu", "sufi", "ghazal"] },
  rajasthani: { mbCode: "raj", aliases: ["rajasthani"] },
  odia: { mbCode: "ori", aliases: ["odia", "oriya"] },
  assamese: { mbCode: "asm", aliases: ["assamese"] },
  english: { mbCode: "eng", aliases: ["english"] },
};

const GENRE_SYNONYMS: Record<string, string[]> = {
  rap: ["rap", "hip-hop", "hip hop", "hip-hop/rap", "desi hip-hop", "trap", "drill"],
  "hip-hop": ["hip-hop", "hip hop", "hip-hop/rap", "rap", "desi hip-hop"],
  "hip hop": ["hip hop", "hip-hop", "hip-hop/rap", "rap", "desi hip-hop"],
  "indie pop": ["indie pop", "indie", "pop", "indian pop", "pop-hop", "alternative"],
  indie: ["indie", "independent", "indie pop", "indie rock", "alternative", "singer-songwriter"],
  pop: ["pop", "indie pop", "indian pop", "bollywood", "pop-hop"],
  "pop-hop": ["pop-hop", "pop", "hip-hop", "rap", "indie pop"],
  unplugged: ["unplugged", "acoustic", "folk", "singer-songwriter", "indie"],
  acoustic: ["acoustic", "unplugged", "folk", "singer-songwriter"],
  lofi: ["lofi", "lo-fi", "chill", "ambient"],
  "lo-fi": ["lo-fi", "lofi", "chill", "ambient"],
  bollywood: ["bollywood", "soundtrack", "hindi", "film"],
  electronic: ["electronic", "edm", "house", "techno", "bass", "dance"],
  rock: ["rock", "indie rock", "alternative", "metal"],
};

const AREA_ALIASES: Record<string, string[]> = {
  mumbai: ["mumbai", "bombay", "maharashtra", "navi mumbai", "thane"],
  maharashtra: ["maharashtra", "mumbai", "pune", "nagpur"],
  pune: ["pune", "maharashtra"],
  delhi: ["delhi", "new delhi", "delhi ncr", "ncr", "gurugram", "gurgaon", "noida"],
  "new delhi": ["new delhi", "delhi", "delhi ncr", "ncr"],
  punjab: ["punjab", "chandigarh", "mohali", "ludhiana", "amritsar", "jalandhar"],
  chandigarh: ["chandigarh", "punjab", "mohali"],
  bengaluru: ["bengaluru", "bangalore", "karnataka"],
  bangalore: ["bangalore", "bengaluru", "karnataka"],
  karnataka: ["karnataka", "bengaluru", "bangalore"],
  kolkata: ["kolkata", "calcutta", "west bengal"],
  "west bengal": ["west bengal", "kolkata"],
  chennai: ["chennai", "madras", "tamil nadu"],
  "tamil nadu": ["tamil nadu", "chennai"],
  hyderabad: ["hyderabad", "telangana"],
  telangana: ["telangana", "hyderabad"],
  jaipur: ["jaipur", "rajasthan"],
  rajasthan: ["rajasthan", "jaipur"],
};

export const KNOWN_INDIAN_LANGUAGES = Object.keys(LANGUAGE_MAP);

export function detectKnownLanguage(term: string): { key: string; mbCode: string; aliases: string[] } | null {
  const normalized = term.trim().toLowerCase();
  const entry = LANGUAGE_MAP[normalized];
  return entry ? { key: normalized, ...entry } : null;
}

export function expandGenreTerms(raw: string): string[] {
  const parts = splitFilterTerms(raw);
  const expanded = new Set<string>();
  for (const part of parts) {
    const lower = part.toLowerCase();
    expanded.add(lower);
    const syns = GENRE_SYNONYMS[lower];
    if (syns) {
      syns.forEach((item) => expanded.add(item));
    }
  }
  return Array.from(expanded);
}

export function expandAreaTerms(raw: string): string[] {
  const parts = splitFilterTerms(raw);
  const expanded = new Set<string>();
  for (const part of parts) {
    const lower = part.toLowerCase();
    expanded.add(lower);
    const aliases = AREA_ALIASES[lower];
    if (aliases) {
      aliases.forEach((item) => expanded.add(item));
    }
  }
  return Array.from(expanded);
}

export function matchesAnyExpandedTerm(haystack: string, candidates: string[]): boolean {
  if (candidates.length === 0) return true;
  const lower = haystack.toLowerCase();
  return candidates.some((candidate) => lower.includes(candidate));
}

export function extractLanguageFilters(rawCommunity: string): {
  languages: string[];
  otherCommunityTerms: string[];
} {
  const parts = splitFilterTerms(rawCommunity);
  const languages: string[] = [];
  const otherCommunityTerms: string[] = [];

  for (const part of parts) {
    const known = detectKnownLanguage(part);
    if (known) {
      languages.push(known.key);
    } else {
      otherCommunityTerms.push(part.toLowerCase());
    }
  }

  return { languages, otherCommunityTerms };
}
