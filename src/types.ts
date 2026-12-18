export type ReleaseTypeFilter = "" | "single" | "album" | "ep" | "music-video";

export type LiveCatalogProvider =
  | "all-india"
  | "indian-labels"
  | "jiosaavn"
  | "itunes"
  | "musicbrainz"
  | "deezer"
  | "audius";

export type ExternalSearchProvider =
  | "jiosaavn-web"
  | "gaana"
  | "hungama"
  | "wynk"
  | "youtube"
  | "youtube-music"
  | "spotify"
  | "soundcloud"
  | "bandcamp"
  | "instagram";

export type SearchProvider = LiveCatalogProvider | ExternalSearchProvider;

export interface Artist {
  id: string;
  name: string;
  type: string;
  location: string;
  country: string;
  tags: string[];
  profileUrl: string;
  instagram: string;
  youtube: string;
  spotify: string;
}

export interface MusicRelease {
  id: string;
  title: string;
  artistName: string;
  artistUrl: string;
  releaseType: string;
  releaseDate: string;
  genreOrTags: string[];
  location: string;
  platform: string;
  releaseUrl: string;
  artworkUrl?: string;
  followers?: number;
  label?: string;
  language?: string;
}

export interface LocalAccount {
  email: string;
  salt: string;
  passwordHash: string;
}
