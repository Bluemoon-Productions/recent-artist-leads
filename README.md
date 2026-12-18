# Radar — Indian artist and release search

Radar is a responsive React/Vite discovery workspace for finding the latest Indian music releases and pitching promotional deals to artists and labels.

## Search providers

### Popular in India · Live in-app song lists
- **All Indian Sources · Live (default):** Queries Indian Record Labels (YouTube RSS), JioSaavn India, and Apple Music India in parallel, merges and deduplicates tracks, and sorts newest release date first.
- **Indian Record Labels (YouTube RSS) · Live:** Pulls official YouTube Atom feeds from 12 Indian indie and major record labels (Azadi Records, Kalamkaar, Mass Appeal India, Indie Music Label, Desi Melodies, Universal Music India / VYRL, Zee Music Company, T-Series, Sony Music India, Saregama Music, Tips Official, Speed Records) with exact upload dates and label filtering.
- **JioSaavn (India) · Live:** Queries JioSaavn's public Indian catalog for trending drops, new albums, and artist/song searches with label, language, and date filtering.
- **Apple Music / iTunes (India) · Live:** Combines Apple Music India RSS charts with recent `country=IN` search sorted newest first.
- **MusicBrainz · Live:** Searches MusicBrainz releases (`date:[from TO to]`, `primarytype`, `tag`, `area`) or Indian artist records with social links.

### Indian & Global Platforms · Web Search
- **JioSaavn, Gaana, Hungama, Wynk Music:** Opens platform search or New Releases pages, plus an exact-date Google `site:` search when a date range is entered.
- **YouTube & YouTube Music:** Builds clean queries, maps recent date ranges to YouTube's native `sp` upload-date filter (`Today`, `This week`, `This month`, `This year`), and provides an exact-date `site:youtube.com` Google link.
- **Spotify:** Builds clean queries with Spotify's native `year:YYYY` / `year:YYYY-YYYY` search operator and an exact-date `site:open.spotify.com` Google link.
- **Instagram, SoundCloud, Bandcamp, Deezer, Audius:** Supported for artist release-announcement discovery and global/indie catalogs.

Every live release row also includes quick **Instagram** and **Contact / Promo** research links to help outreach teams locate the artist's social or booking route.

## Run locally

```bash
npm install
npm run dev
```

Build and preview (both `dev` and `preview` mount `/api/artists` and `/api/releases`):

```bash
npm run build
npm run preview
```

Run tests:

```bash
npm test
```

## Serverless APIs

- `GET /api/releases?provider=all-india|indian-labels|jiosaavn|itunes|musicbrainz|deezer|audius&query=...&community=...&niche=...&area=...&releaseType=...&label=...&dateFrom=...&dateTo=...`
- `GET /api/artists?query=...&community=...&niche=...&area=...&releaseType=...&dateFrom=...&dateTo=...`

Implemented as Vercel Functions in `api/releases.ts` and `api/artists.ts`, and mounted in both Vite dev and preview modes in `vite.config.ts`. See [VERCEL.md](./VERCEL.md) for deployment steps.
