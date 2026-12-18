import { useState, type FormEvent } from "react";
import {
  ArrowDownRight,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Disc3,
  Headphones,
  Instagram,
  LockKeyhole,
  Mail,
  Music2,
  Radio,
  Search,
  ShieldCheck,
  Sparkles,
  Youtube,
} from "lucide-react";
import type {
  Artist,
  ExternalSearchProvider,
  LiveCatalogProvider,
  LocalAccount,
  MusicRelease,
  ReleaseTypeFilter,
  SearchProvider,
} from "./types";
import { INDIAN_RECORD_LABELS } from "./lib/indian-labels";
import { buildPlatformSearch, type PlatformSearchResult } from "./lib/platform-search";

const ACCOUNTS_KEY = "radar-local-accounts-v1";
const SESSION_KEY = "radar-local-session-v1";

type Screen = "home" | "auth" | "dashboard";
type AuthMode = "login" | "signup";
type MusicBrainzMode = "releases" | "artists";

const LIVE_PROVIDERS = new Set<SearchProvider>([
  "all-india",
  "indian-labels",
  "jiosaavn",
  "itunes",
  "musicbrainz",
  "deezer",
  "audius",
]);

function isLiveProvider(provider: SearchProvider): provider is LiveCatalogProvider {
  return LIVE_PROVIDERS.has(provider);
}

function safeUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

function externalLink(value: string | undefined, label: string) {
  const url = safeUrl(value);
  return url ? (
    <a className="table-link" href={url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${label} in a new tab`}>
      {label}<ArrowUpRight size={13} />
    </a>
  ) : <span className="muted-cell">—</span>;
}

function artistInstagramSearchUrl(artistName: string): string {
  const url = new URL("https://www.google.com/search");
  url.searchParams.set("q", `site:instagram.com "${artistName}" music`);
  return url.href;
}

function artistPromoContactSearchUrl(artistName: string): string {
  const url = new URL("https://www.google.com/search");
  url.searchParams.set("q", `"${artistName}" (booking OR management OR promo OR contact OR email) India`);
  return url.href;
}

function toBase64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}

function fromBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
}

async function passwordDigest(password: string, salt: Uint8Array): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 310_000, hash: "SHA-256" }, key, 256);
  return toBase64(new Uint8Array(bits));
}

async function fetchApiJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { headers: { Accept: "application/json" } });
  const contentType = response.headers.get("content-type") ?? "";
  const rawText = await response.text();

  if (!contentType.includes("application/json") && rawText.trimStart().startsWith("<")) {
    throw new Error(
      "The API endpoint returned an HTML page instead of JSON. Start the app with 'npm run dev', 'npm run preview', or deploy with Vercel API routes enabled.",
    );
  }

  let parsed: T & { error?: string };
  try {
    parsed = JSON.parse(rawText) as T & { error?: string };
  } catch {
    throw new Error(`Received an invalid JSON response (HTTP ${response.status}).`);
  }

  if (!response.ok) {
    throw new Error(parsed.error ?? `Request failed (HTTP ${response.status}).`);
  }

  return parsed;
}

function isoDateDaysAgo(daysAgo: number): string {
  const date = new Date(Date.now() - daysAgo * 86_400_000);
  return date.toISOString().slice(0, 10);
}

function providerBehaviorNote(provider: SearchProvider, mbMode: MusicBrainzMode): string {
  switch (provider) {
    case "all-india":
      return "Fetches latest Indian releases across Indian Record Labels (YouTube RSS), JioSaavn India, and Apple Music India in parallel, sorted newest first.";
    case "indian-labels":
      return "Live YouTube uploads directly from Indian indie & major record labels (Azadi Records, Kalamkaar, Mass Appeal India, T-Series, Zee, Sony, Saregama, Tips, Speed, VYRL, Desi Melodies) with exact upload dates.";
    case "jiosaavn":
      return "Live search across JioSaavn India tracks, new trending drops, and albums with artists, labels, languages, and release dates.";
    case "itunes":
      return "Live songs & albums from Apple Music India (IN) charts & recent search sorted newest first.";
    case "musicbrainz":
      return mbMode === "releases"
        ? "Live search across MusicBrainz releases with release-date range, primary type (single/album/EP), tags, and artist origin area."
        : "Live search across MusicBrainz Indian artist records with social links, tags, and area. Date filters narrow to artists with releases in that range.";
    case "jiosaavn-web":
      return "Opens JioSaavn search (or JioSaavn New Releases when query is blank), plus an exact-date Google (site:jiosaavn.com) link.";
    case "gaana":
      return "Opens Gaana search (or Gaana New Releases when query is blank), plus an exact-date Google (site:gaana.com) link.";
    case "hungama":
      return "Opens Hungama search (or Hungama New Releases when query is blank), plus an exact-date Google (site:hungama.com) link.";
    case "wynk":
      return "Opens Wynk Music search for Indian tracks and artists, plus an exact-date Google (site:wynk.in) link.";
    case "youtube":
      return "Builds a clean YouTube search URL and maps recent date ranges to YouTube's upload-date filters (Today / This week / This month / This year), plus an exact-date Google link.";
    case "youtube-music":
      return "Opens YouTube Music search for songs, albums, EPs, and artists, with an optional exact-date Google (site:music.youtube.com) link.";
    case "spotify":
      return "Opens Spotify search with clean artist/release terms and native year:YYYY-YYYY date filtering, plus an optional exact-date Google link.";
    case "deezer":
      return "Live search across Deezer's global catalog with hydrated album/single/EP release dates (limited Indian indie coverage compared to JioSaavn/Labels).";
    case "audius":
      return "Live search across Audius independent tracks with release dates, genres, creator locations, and follower counts.";
    case "soundcloud":
      return "Opens SoundCloud public track/album search, plus an exact-date Google (site:soundcloud.com) link when dates are selected.";
    case "bandcamp":
      return "Opens Bandcamp public release search, plus an exact-date Google (site:bandcamp.com) link when dates are selected.";
    case "instagram":
      return "Opens Google search limited to public, indexed Instagram pages with after:/before: date operators for artist announcements.";
  }
}

function providerIcon(provider: ExternalSearchProvider) {
  switch (provider) {
    case "youtube":
    case "youtube-music":
      return <Youtube size={23} />;
    case "instagram":
      return <Instagram size={23} />;
    case "soundcloud":
      return <Radio size={23} />;
    case "bandcamp":
      return <Headphones size={23} />;
    default:
      return <Music2 size={23} />;
  }
}

function providerDisplayTitle(provider: ExternalSearchProvider): string {
  switch (provider) {
    case "jiosaavn-web":
      return "Search JioSaavn songs & new releases";
    case "gaana":
      return "Search Gaana songs & new releases";
    case "hungama":
      return "Search Hungama music & new releases";
    case "wynk":
      return "Search Wynk Music India";
    case "youtube":
      return "Search YouTube videos and channels";
    case "youtube-music":
      return "Search YouTube Music tracks and albums";
    case "spotify":
      return "Search Spotify artists and releases";
    case "soundcloud":
      return "Search SoundCloud tracks and albums";
    case "bandcamp":
      return "Search Bandcamp independent releases";
    case "instagram":
      return "Search public Instagram posts";
  }
}

function App() {
  const [screen, setScreen] = useState<Screen>(() => localStorage.getItem(SESSION_KEY) ? "dashboard" : "home");
  const [authMode, setAuthMode] = useState<AuthMode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [busy, setBusy] = useState(false);

  const [provider, setProvider] = useState<SearchProvider>("all-india");
  const [mbMode, setMbMode] = useState<MusicBrainzMode>("releases");
  const [labelFilter, setLabelFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [community, setCommunity] = useState("");
  const [niche, setNiche] = useState("");
  const [areaFilter, setAreaFilter] = useState("");
  const [releaseType, setReleaseType] = useState<ReleaseTypeFilter>("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [indiaFocus, setIndiaFocus] = useState(false);

  const [artists, setArtists] = useState<Artist[]>([]);
  const [releases, setReleases] = useState<MusicRelease[]>([]);
  const [providerNote, setProviderNote] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [hasSearched, setHasSearched] = useState(false);
  const [totalMatches, setTotalMatches] = useState(0);
  const [externalSearch, setExternalSearch] = useState<PlatformSearchResult | null>(null);

  function resetResults(nextProvider?: SearchProvider) {
    if (nextProvider) setProvider(nextProvider);
    setArtists([]);
    setReleases([]);
    setProviderNote("");
    setExternalSearch(null);
    setHasSearched(false);
    setSearchError("");
    setTotalMatches(0);
  }

  function applyDatePreset(daysAgo: number | "year" | "clear") {
    if (daysAgo === "clear") {
      setDateFrom("");
      setDateTo("");
      return;
    }
    const today = isoDateDaysAgo(0);
    if (daysAgo === "year") {
      setDateFrom(`${today.slice(0, 4)}-01-01`);
      setDateTo(today);
      return;
    }
    setDateFrom(isoDateDaysAgo(daysAgo));
    setDateTo(today);
  }

  async function searchCatalog(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (dateFrom && dateTo && dateFrom > dateTo) {
      setArtists([]);
      setReleases([]);
      setTotalMatches(0);
      setExternalSearch(null);
      setSearchError("The start date must be on or before the end date.");
      return;
    }

    setSearchError("");
    setArtists([]);
    setReleases([]);
    setProviderNote("");
    setTotalMatches(0);
    setExternalSearch(null);
    setSearching(true);
    setHasSearched(true);

    try {
      if (!isLiveProvider(provider)) {
        setExternalSearch(
          buildPlatformSearch(provider, {
            query: query.trim(),
            community: community.trim(),
            niche: niche.trim(),
            area: areaFilter.trim(),
            releaseType,
            dateFrom,
            dateTo,
            indiaFocus,
          }),
        );
        return;
      }

      const params = new URLSearchParams();
      if (query.trim()) params.set("query", query.trim());
      if (community.trim()) params.set("community", community.trim());
      if (niche.trim()) params.set("niche", niche.trim());
      if (areaFilter.trim()) params.set("area", areaFilter.trim());
      if (releaseType) params.set("releaseType", releaseType);
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);
      if ((provider === "indian-labels" || provider === "all-india") && labelFilter !== "all") {
        params.set("label", labelFilter);
      }

      if (provider === "musicbrainz" && mbMode === "artists") {
        const result = await fetchApiJson<{ artists?: Artist[]; total?: number }>(
          `/api/artists?${params.toString()}`,
        );
        setArtists(result.artists ?? []);
        setTotalMatches(result.total ?? 0);
        return;
      }

      params.set("provider", provider);
      const result = await fetchApiJson<{ releases?: MusicRelease[]; total?: number; note?: string }>(
        `/api/releases?${params.toString()}`,
      );
      setReleases(result.releases ?? []);
      setTotalMatches(result.total ?? 0);
      setProviderNote(result.note ?? "");
    } catch (error) {
      setArtists([]);
      setReleases([]);
      setTotalMatches(0);
      setSearchError(error instanceof Error ? error.message : "Could not load live music records.");
    } finally {
      setSearching(false);
    }
  }

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthError("");
    setBusy(true);
    try {
      const normalizedEmail = email.trim().toLowerCase();
      const accounts = JSON.parse(localStorage.getItem(ACCOUNTS_KEY) ?? "[]") as LocalAccount[];
      if (authMode === "signup") {
        if (accounts.some((account) => account.email === normalizedEmail)) {
          setAuthError("An account for this email already exists on this browser.");
          return;
        }
        const salt = crypto.getRandomValues(new Uint8Array(16));
        accounts.push({ email: normalizedEmail, salt: toBase64(salt), passwordHash: await passwordDigest(password, salt) });
        localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
      } else {
        const account = accounts.find((item) => item.email === normalizedEmail);
        if (!account || await passwordDigest(password, fromBase64(account.salt)) !== account.passwordHash) {
          setAuthError("Email or password is incorrect. Accounts are saved only in this browser.");
          return;
        }
      }
      localStorage.setItem(SESSION_KEY, normalizedEmail);
      setScreen("dashboard");
      setPassword("");
    } catch (error) {
      setAuthError(error instanceof Error ? `Could not save your local account: ${error.message}` : "Could not save your local account.");
    } finally {
      setBusy(false);
    }
  }

  function logout() {
    localStorage.removeItem(SESSION_KEY);
    setScreen("home");
  }

  function enterAuth(mode: AuthMode) {
    setAuthMode(mode);
    setAuthError("");
    setScreen("auth");
  }

  const showingArtistsTable = provider === "musicbrainz" && mbMode === "artists";
  const showingReleasesTable = isLiveProvider(provider) && !showingArtistsTable;
  const activeCount = showingArtistsTable ? artists.length : releases.length;
  const supportsLabelFilter = provider === "all-india" || provider === "indian-labels";

  return (
    <div className="app-shell">
      <header className="site-header">
        <a className="wordmark" href="#home" onClick={(event) => { event.preventDefault(); setScreen("home"); }} aria-label="Radar home">
          <span className="brand-mark"><Disc3 size={21} strokeWidth={2.2} /></span>radar<span className="wordmark-period">.</span>
        </a>
        {screen === "dashboard" ? (
          <div className="header-right">
            <span className="local-badge"><span />Local workspace</span>
            <button className="text-button" onClick={logout}>Sign out <ArrowUpRight size={14} /></button>
          </div>
        ) : (
          <nav className="header-right">
            <a className="nav-link" href="#about" onClick={(event) => { event.preventDefault(); document.getElementById("about")?.scrollIntoView({ behavior: "smooth" }); }}>About</a>
            {screen === "auth" ? (
              <button className="button button-dark button-small" onClick={() => setScreen("home")}>Back home</button>
            ) : (
              <>
                <button className="text-button" onClick={() => enterAuth("login")}>Log in</button>
                <button className="button button-dark button-small" onClick={() => enterAuth("signup")}>Create account <ArrowUpRight size={14} /></button>
              </>
            )}
          </nav>
        )}
      </header>

      {screen === "home" && <Home onStart={() => enterAuth("signup")} />}
      {screen === "auth" && (
        <main className="auth-page">
          <div className="auth-orbit"><Disc3 size={178} strokeWidth={0.75} /><span>INDEPENDENT<br />BY DESIGN</span></div>
          <section className="auth-card">
            <span className="eyebrow"><LockKeyhole size={13} /> YOUR WORKSPACE</span>
            <h1>{authMode === "login" ? "Welcome back." : "Make some room."}</h1>
            <p className="auth-intro">{authMode === "login" ? "Pick up where your next discovery begins." : "Create a local account to start building your artist list."}</p>
            <form onSubmit={handleAuth} className="auth-form">
              <label>Email address<input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@studio.com" /></label>
              <label>Password<input type="password" autoComplete={authMode === "login" ? "current-password" : "new-password"} required minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters" /></label>
              {authError && <p className="form-error" role="alert">{authError}</p>}
              <button className="button button-orange auth-submit" disabled={busy}>{busy ? "One moment…" : authMode === "login" ? "Log in" : "Create account"} <ArrowRight size={16} /></button>
            </form>
            <p className="auth-switch">{authMode === "login" ? "New around here?" : "Already have an account?"} <button onClick={() => { setAuthMode(authMode === "login" ? "signup" : "login"); setAuthError(""); }}>{authMode === "login" ? "Create an account" : "Log in"}</button></p>
            <div className="auth-notice"><ShieldCheck size={16} /><span>This prototype saves a password hash and session in this browser only. It is not production authentication.</span></div>
          </section>
        </main>
      )}

      {screen === "dashboard" && (
        <main className="dashboard">
          <div className="dashboard-top">
            <div>
              <button className="back-link" onClick={() => setScreen("home")}><ArrowLeft size={14} /> Back to overview</button>
              <span className="eyebrow dashboard-eyebrow"><span className="eyebrow-dot" /> INDIA RELEASE RADAR · PROMO &amp; A&amp;R</span>
              <h1>Find the latest<br /><span>Indian releases.</span></h1>
              <p>Track newly released songs across Indian record labels, JioSaavn, Apple Music India, and major streaming platforms to pitch promotional deals.</p>
            </div>
            <div className="dashboard-counter">
              <span>{isLiveProvider(provider) ? "LIVE RELEASES" : "SEARCH SOURCE"}</span>
              <strong>{isLiveProvider(provider) ? String(activeCount).padStart(2, "0") : provider.toUpperCase().replace("-", " ")}</strong>
              <small>{isLiveProvider(provider) ? "live records loaded" : "public search link"}</small>
            </div>
          </div>

          <div className="prototype-notice">
            <span>INDIAN MUSIC RADAR</span> Use <strong>All Indian Sources · Live</strong> or <strong>Indian Record Labels</strong> to pull the newest song releases sorted by date, then jump straight to each artist&rsquo;s Instagram or booking search to pitch promo deals.
          </div>

          <section className="workspace-card">
            <div className="workspace-heading">
              <div><h2>Search latest Indian releases &amp; platforms</h2><p>Filter by source, record label, artist/song, genre, city/area, release type, and release date range.</p></div>
            </div>

            <form className="live-search-form" onSubmit={searchCatalog}>
              <div className="filter-toolbar">
                <label className="live-filter">
                  <span>Search on</span>
                  <select
                    aria-label="Search platform"
                    value={provider}
                    onChange={(event) => resetResults(event.target.value as SearchProvider)}
                  >
                    <optgroup label="Popular in India · Live song lists">
                      <option value="all-india">All Indian Sources · Live (Labels + JioSaavn + Apple)</option>
                      <option value="indian-labels">Indian Record Labels (YouTube RSS) · Live</option>
                      <option value="jiosaavn">JioSaavn (India) · Live</option>
                      <option value="itunes">Apple Music / iTunes (India) · Live</option>
                      <option value="musicbrainz">MusicBrainz · Live</option>
                    </optgroup>
                    <optgroup label="Indian platforms · Web search">
                      <option value="jiosaavn-web">JioSaavn · Web Search</option>
                      <option value="gaana">Gaana · Web Search</option>
                      <option value="hungama">Hungama · Web Search</option>
                      <option value="wynk">Wynk Music · Web Search</option>
                      <option value="youtube">YouTube</option>
                      <option value="youtube-music">YouTube Music</option>
                      <option value="spotify">Spotify</option>
                      <option value="instagram">Instagram · Public Web</option>
                    </optgroup>
                    <optgroup label="Global / Indie platforms">
                      <option value="deezer">Deezer · Live</option>
                      <option value="audius">Audius · Live</option>
                      <option value="soundcloud">SoundCloud · Web Search</option>
                      <option value="bandcamp">Bandcamp · Web Search</option>
                    </optgroup>
                  </select>
                </label>

                {supportsLabelFilter && (
                  <label className="live-filter">
                    <span>Indian record label</span>
                    <select aria-label="Indian record label" value={labelFilter} onChange={(event) => setLabelFilter(event.target.value)}>
                      <option value="all">All Indian Labels</option>
                      <option value="indie">Indie &amp; Hip-Hop Labels</option>
                      <option value="major">Major Indian Labels</option>
                      {INDIAN_RECORD_LABELS.map((label) => (
                        <option key={label.id} value={label.id}>{label.name}</option>
                      ))}
                    </select>
                  </label>
                )}

                {provider === "musicbrainz" && (
                  <label className="live-filter">
                    <span>MusicBrainz view</span>
                    <select
                      aria-label="MusicBrainz view"
                      value={mbMode}
                      onChange={(event) => {
                        setMbMode(event.target.value as MusicBrainzMode);
                        resetResults();
                      }}
                    >
                      <option value="releases">Releases (dates &amp; types)</option>
                      <option value="artists">Artists (social links)</option>
                    </select>
                  </label>
                )}

                <label className="live-filter"><span>Artist or song</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Leave blank for latest, or type artist" /></label>
                <label className="live-filter"><span>Community / language</span><input value={community} onChange={(event) => setCommunity(event.target.value)} placeholder="e.g. Hindi, Punjabi, Desi Hip-Hop" /></label>
                <label className="live-filter"><span>Niche / genre</span><input value={niche} onChange={(event) => setNiche(event.target.value)} placeholder="e.g. indie pop, rap" /></label>
                <label className="live-filter"><span>City / area / state</span><input value={areaFilter} onChange={(event) => setAreaFilter(event.target.value)} placeholder="e.g. Mumbai, Delhi" /></label>
                <button className="button button-orange search-submit" disabled={searching}>
                  <Search size={15} /> {searching ? "Searching…" : isLiveProvider(provider) ? "Fetch latest releases" : "Build search link"}
                </button>
              </div>

              <div className="filter-toolbar live-filter-row">
                <label className="live-filter">
                  <span>Release type</span>
                  <select aria-label="Release type" value={releaseType} onChange={(event) => setReleaseType(event.target.value as ReleaseTypeFilter)}>
                    <option value="">All types</option>
                    <option value="single">Single / Track</option>
                    <option value="album">Album</option>
                    <option value="ep">EP</option>
                    <option value="music-video">Music Video</option>
                  </select>
                </label>

                <div className="live-filter date-filter-group">
                  <span>Release / upload date range</span>
                  <div className="paired-inputs">
                    <input aria-label="Release date from" type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} />
                    <span>to</span>
                    <input aria-label="Release date to" type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} />
                  </div>
                  <div className="date-presets">
                    <button type="button" onClick={() => applyDatePreset(7)}>Last 7 days</button>
                    <button type="button" onClick={() => applyDatePreset(30)}>Last 30 days</button>
                    <button type="button" onClick={() => applyDatePreset("year")}>This year</button>
                    {(dateFrom || dateTo) && (
                      <button type="button" onClick={() => applyDatePreset("clear")}>Clear dates</button>
                    )}
                  </div>
                </div>

                {!isLiveProvider(provider) && (
                  <label className="live-filter checkbox-filter">
                    <span>Region keyword</span>
                    <span className="checkbox-inline">
                      <input type="checkbox" checked={indiaFocus} onChange={(event) => setIndiaFocus(event.target.checked)} />
                      Append &ldquo;India&rdquo; to query
                    </span>
                  </label>
                )}

                <div className="live-filter search-provider-note">
                  <span>Source behavior</span>
                  <p>{providerBehaviorNote(provider, mbMode)}</p>
                </div>
              </div>
            </form>

            <div className="availability-note">
              <strong>Filter behavior:</strong> Comma-separated values work as OR filters (e.g. <code>indie pop, rap</code> or <code>Mumbai, Delhi</code>). <em>Community / language</em> filters by Indian language on JioSaavn, Indian Labels, MusicBrainz, and Apple Music; <em>City / area / state</em> filters Indian Record Labels, MusicBrainz, and Audius (streaming catalogs like Apple Music &amp; JioSaavn do not index artist cities on tracks).
            </div>
            {searchError && <p className="form-error search-error" role="alert">{searchError}</p>}

            <div className="results-bar">
              <span>
                {isLiveProvider(provider) ? (
                  <><strong>{activeCount}</strong> {showingArtistsTable ? (activeCount === 1 ? "artist found" : "artists found") : (activeCount === 1 ? "release found" : "releases found")}</>
                ) : (
                  <strong>{externalSearch ? "Search ready" : "Choose a source"}</strong>
                )}
              </span>
              <span>
                {isLiveProvider(provider) && hasSearched
                  ? `${providerNote || `${provider.toUpperCase()} live catalog`} · ${totalMatches.toLocaleString()} matches`
                  : "Live Indian catalogs & platform searches · no demo data"}
              </span>
            </div>

            {externalSearch && !isLiveProvider(provider) && (
              <div className="external-search-card">
                <span className="external-search-icon">{providerIcon(provider)}</span>
                <div>
                  <strong>{providerDisplayTitle(provider)}</strong>
                  <p className="query-preview">Query: <code>{externalSearch.queryPreview}</code></p>
                  {externalSearch.appliedNotes.length > 0 && (
                    <p>{externalSearch.appliedNotes.join(" ")}</p>
                  )}
                </div>
                <div className="external-search-actions">
                  <a className="button button-dark" href={externalSearch.primaryUrl} target="_blank" rel="noopener noreferrer">
                    {externalSearch.primaryLabel} <ArrowUpRight size={15} />
                  </a>
                  {externalSearch.exactDateUrl && (
                    <a className="button button-outline" href={externalSearch.exactDateUrl} target="_blank" rel="noopener noreferrer">
                      {externalSearch.exactDateLabel} <ArrowUpRight size={15} />
                    </a>
                  )}
                </div>
              </div>
            )}

            {showingReleasesTable && (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>RELEASE</th>
                      <th>ARTIST</th>
                      <th>TYPE</th>
                      <th>RELEASE DATE</th>
                      <th>GENRE / LABEL / LANG</th>
                      <th>SOURCE</th>
                      <th>PROMO OUTREACH</th>
                    </tr>
                  </thead>
                  <tbody>
                    {releases.length > 0 ? releases.map((release) => (
                      <tr key={`${release.platform}-${release.id}`}>
                        <td>
                          <div className="artist-cell">
                            {safeUrl(release.artworkUrl) ? (
                              <img className="release-cover" src={release.artworkUrl} alt="" loading="lazy" />
                            ) : (
                              <span className="artist-avatar">
                                {release.title.split(/[\s—-]+/).filter(Boolean).map((part) => part[0]).slice(0, 2).join("").toUpperCase() || "♪"}
                              </span>
                            )}
                            <div>
                              <strong>{release.title}</strong>
                              <span>{release.label ? `${release.label} · ${release.platform}` : release.platform}</span>
                            </div>
                          </div>
                        </td>
                        <td>
                          {safeUrl(release.artistUrl) ? (
                            <a className="table-link cell-primary" href={release.artistUrl} target="_blank" rel="noopener noreferrer">
                              {release.artistName}<ArrowUpRight size={12} />
                            </a>
                          ) : (
                            <span className="cell-primary">{release.artistName}</span>
                          )}
                          {typeof release.followers === "number" ? (
                            <span className="cell-secondary">{release.followers.toLocaleString()} followers</span>
                          ) : (
                            <span className="cell-secondary">{release.location || "India"}</span>
                          )}
                        </td>
                        <td><span className="release-type">{release.releaseType}</span></td>
                        <td>
                          <span className="cell-primary">{release.releaseDate || "Date unlisted"}</span>
                        </td>
                        <td>
                          <span className="tag-list">
                            {release.genreOrTags.length ? release.genreOrTags.join(", ") : "Not tagged"}
                          </span>
                        </td>
                        <td>{externalLink(release.releaseUrl, release.platform)}</td>
                        <td>
                          <div className="outreach-links">
                            <a className="table-link" href={artistInstagramSearchUrl(release.artistName)} target="_blank" rel="noopener noreferrer">
                              Instagram <ArrowUpRight size={12} />
                            </a>
                            <a className="table-link" href={artistPromoContactSearchUrl(release.artistName)} target="_blank" rel="noopener noreferrer">
                              Contact / Promo <ArrowUpRight size={12} />
                            </a>
                          </div>
                        </td>
                      </tr>
                    )) : (
                      <tr>
                        <td className="empty-cell" colSpan={7}>
                          <div>
                            <Search size={22} />
                            <strong>{searchError ? "Live search didn’t complete." : hasSearched ? "No releases matched those filters." : "Ready to find latest Indian releases."}</strong>
                            <span>{searchError ? "Check the error above and try again." : hasSearched ? "Try clearing the artist filter, picking a wider date range, or switching to All Indian Sources." : "Click “Fetch latest releases” to pull recent Indian label, JioSaavn, and Apple Music releases."}</span>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {showingArtistsTable && (
              <div className="table-scroll">
                <table>
                  <thead><tr><th>ARTIST</th><th>TYPE</th><th>ORIGIN AREA / COUNTRY</th><th>CATALOG TAGS</th><th>INSTAGRAM</th><th>YOUTUBE</th><th>SPOTIFY</th><th>CATALOG SOURCE</th></tr></thead>
                  <tbody>
                    {artists.length ? artists.map((artist) => (
                      <tr key={artist.id}>
                        <td><div className="artist-cell"><span className="artist-avatar">{artist.name.split(/[\s—-]+/).filter(Boolean).map((part) => part[0]).slice(0, 2).join("").toUpperCase()}</span><div><strong>{artist.name}</strong><span>MusicBrainz artist record</span></div></div></td>
                        <td><span className="cell-primary">{artist.type}</span></td>
                        <td><strong className="cell-primary">{artist.location || "Not listed"}</strong><span className="cell-secondary">{artist.country || "Country not listed"}</span></td>
                        <td><span className="tag-list">{artist.tags.length ? artist.tags.join(", ") : "No tags recorded"}</span></td>
                        <td>{externalLink(artist.instagram, "Instagram")}</td>
                        <td>{externalLink(artist.youtube, "YouTube")}</td>
                        <td>{externalLink(artist.spotify, "Spotify")}</td>
                        <td>{externalLink(artist.profileUrl, "MusicBrainz record")}</td>
                      </tr>
                    )) : (
                      <tr>
                        <td className="empty-cell" colSpan={8}>
                          <div>
                            <Search size={22} />
                            <strong>{searchError ? "Live search didn’t complete." : hasSearched ? "No catalogue records matched." : "Ready to search."}</strong>
                            <span>{searchError ? "Check your connection and try again." : hasSearched ? "Try a broader artist, tag, date range, or area filter." : "Set your filters and click “Fetch latest releases”."}</span>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            <div className="table-footnote">
              <ShieldCheck size={14} /> Verify release dates, artist ownership, and official management/promo contacts on the source platform before outreach. Powered by official Indian label YouTube RSS feeds, JioSaavn, Apple Music India, and <a href="https://musicbrainz.org/doc/MusicBrainz_API" target="_blank" rel="noopener noreferrer">MusicBrainz API</a>.
            </div>
          </section>
          <footer className="dashboard-footer"><a className="wordmark" href="#home" onClick={(event) => { event.preventDefault(); setScreen("home"); }}><span className="brand-mark"><Disc3 size={18} /></span>radar<span className="wordmark-period">.</span></a><span>Built for better first listens. © {new Date().getFullYear()} Radar</span><span>Research thoughtfully. Reach out respectfully.</span></footer>
        </main>
      )}
    </div>
  );
}

function Home({ onStart }: { onStart: () => void }) {
  return (
    <>
      <main>
        <section className="hero">
          <div className="hero-copy">
            <span className="eyebrow"><span className="eyebrow-dot" /> A BETTER WAY INTO WHAT'S NEXT</span>
            <h1>Find the sound<br />before <span>the noise.</span></h1>
            <p className="hero-description">A thoughtful starting point for finding Indian artists and release announcements across public music platforms.</p>
            <div className="hero-actions"><button className="button button-orange" onClick={onStart}>Explore the directory <ArrowUpRight size={16} /></button><a className="learn-link" href="#about">Meet Radar <ArrowDownRight size={16} /></a></div>
            <div className="hero-note"><span className="avatar-stack"><i>♪</i><i>र</i><i>↗</i></span><span>For the people who make<br />music move forward.</span></div>
          </div>
          <div className="hero-art" aria-label="Abstract record illustration">
            <div className="art-stamp">SIDE A<br />THE NEXT WAVE</div>
            <div className="record record-one"><div className="record-lines" /><div className="record-label"><span>RADAR</span><Music2 size={26} /><small>INDIA · 01</small></div></div>
            <div className="art-ticket"><span>ON REPEAT</span><strong>Independent<br />sounds, closer.</strong><ArrowUpRight size={17} /></div>
            <span className="art-sparkle sparkle-one">✳</span><span className="art-sparkle sparkle-two">✳</span>
            <div className="art-coordinates">19°04′ N<br />72°52′ E</div>
          </div>
          <div className="hero-bottom"><span>DISCOVER DIFFERENTLY</span><span>INDIA, IN EVERY FREQUENCY</span><span>SCROLL TO TUNE IN <ArrowDown size={13} /></span></div>
        </section>

        <section className="intro-section" id="about">
          <div className="section-index">01 / THE IDEA</div>
          <div className="intro-content"><span className="eyebrow">A LITTLE LESS SEARCHING. A LOT MORE LISTENING.</span><h2>The next great<br />collaboration is<br /><span>already out there.</span></h2></div>
          <div className="intro-aside"><p>Finding independent musicians and newly released Indian tracks can mean searching across scattered record labels, streaming platforms, and social feeds.</p><p>Radar pulls live latest releases across Indian record labels, JioSaavn, Apple Music India and MusicBrainz, and builds clean date-filtered searches across Gaana, Hungama, Wynk, YouTube, Spotify and Instagram.</p><a href="#how" className="underlined-link">How it works <ArrowDownRight size={15} /></a></div>
        </section>

        <section className="how-section" id="how">
          <div className="how-heading"><div><span className="eyebrow">02 / YOUR NEW ROUTINE</span><h2>Good things<br />come into focus.</h2></div><p>Track fresh releases. Filter by date &amp; label.<br />Reach out early for promotional deals.</p></div>
          <div className="steps-grid">
            <article className="step-card"><span className="step-number">01</span><div className="step-icon"><Search size={21} /></div><h3>Track Indian releases.</h3><p>Pull newly released songs from Indian record labels, JioSaavn, and Apple Music India filtered by date, genre, and language.</p><span className="step-meta">LABELS · JIOSAAVN · APPLE MUSIC</span></article>
            <article className="step-card"><span className="step-number">02</span><div className="step-icon"><Disc3 size={21} /></div><h3>Search Indian platforms.</h3><p>Launch clean, date-filtered searches on Gaana, Hungama, Wynk, YouTube, YouTube Music, Spotify, and Instagram.</p><span className="step-meta">GAANA · HUNGAMA · WYNK · YOUTUBE</span></article>
            <article className="step-card"><span className="step-number">03</span><div className="step-icon"><ArrowUpRight size={21} /></div><h3>Pitch promo deals early.</h3><p>Jump from each latest release straight to the artist&rsquo;s Instagram or booking contact search to start a promotional conversation.</p><span className="step-meta">A THOUGHTFUL FIRST HELLO</span></article>
          </div>
        </section>

        <section className="manifesto">
          <span className="eyebrow"><Sparkles size={14} /> THE RADAR POINT OF VIEW</span>
          <h2>More signal.<br /><span>Less noise.</span></h2>
          <p>Discovery should open doors, not send another cold email. We help teams notice the music, find the source and approach artists like people—not leads on a spreadsheet.</p>
          <div className="manifesto-graphic"><span>LISTEN</span><i /><span>LEARN</span><i /><span>REACH OUT</span></div>
        </section>

        <section className="closing-cta">
          <div className="cta-orbit"><Disc3 size={99} strokeWidth={0.8} /><span>YOUR<br />NEXT<br />FAVORITE</span></div>
          <div><span className="eyebrow">03 / YOUR NEXT LISTEN</span><h2>Find the artist.<br />Follow the feeling.</h2><p>Open the directory and start with what you’re looking for.</p></div>
          <button className="button button-dark cta-button" onClick={onStart}>Check artist data now <ArrowUpRight size={16} /></button>
        </section>
      </main>
      <footer className="site-footer"><a className="wordmark" href="#home"><span className="brand-mark"><Disc3 size={18} /></span>radar<span className="wordmark-period">.</span></a><p>Independent music deserves to be found.<br />Made with care, for the ones who listen.</p><div className="footer-social"><a href="https://www.instagram.com/" target="_blank" rel="noopener noreferrer" aria-label="Instagram"><Instagram size={17} /></a><a href="https://www.youtube.com/" target="_blank" rel="noopener noreferrer" aria-label="YouTube"><Youtube size={18} /></a><a href="mailto:hello@radar.example" aria-label="Email Radar"><Mail size={17} /></a></div><div className="footer-bottom"><span>© {new Date().getFullYear()} RADAR. ALL RIGHTS RESERVED.</span><span>BUILT FOR THE MUSIC, NOT THE ALGORITHM.</span><a href="#about">ABOUT US <ArrowUpRight size={12} /></a></div></footer>
    </>
  );
}

export default App;
