import { MediaItem } from '../types';

export interface MultiDiscoverFilterState {
  source: 'All Sources' | 'Catalog' | 'Emby' | 'Jellyfin' | 'Silo' | 'WebDAV' | 'IPTV VOD';
  type: 'All' | 'Movies' | 'Series';
  genre: string;
  language: string;
  year: 'All Years' | '2026' | '2025' | '2020–2024' | '2010s' | '2000s' | 'Classic';
  sort: 'Trending' | 'Recently Added' | 'Top Rated' | 'Release Date' | 'A–Z';
}

export const DEFAULT_MULTI_DISCOVER_FILTER: MultiDiscoverFilterState = {
  source: 'All Sources',
  type: 'All',
  genre: 'All Genres',
  language: 'All Languages',
  year: 'All Years',
  sort: 'Trending',
};

export const DISCOVER_SOURCES: MultiDiscoverFilterState['source'][] = [
  'All Sources',
  'Catalog',
  'Emby',
  'Jellyfin',
  'Silo',
  'WebDAV',
  'IPTV VOD',
];

export const DISCOVER_TYPES: MultiDiscoverFilterState['type'][] = ['All', 'Movies', 'Series'];

export const DISCOVER_GENRE_OPTIONS = [
  'All Genres',
  'Action',
  'Adventure',
  'Animation',
  'Comedy',
  'Crime',
  'Documentary',
  'Drama',
  'Family',
  'Fantasy',
  'History',
  'Horror',
  'Kids',
  'Music',
  'Mystery',
  'News',
  'Reality',
  'Romance',
  'Sci-Fi',
  'Soap',
  'Talk',
  'Thriller',
  'War',
  'Western',
];

export const ADULT_GENRE_OPTIONS = ['Adult', 'Erotic'];

export function getDiscoverGenreOptions(allowAdult: boolean): string[] {
  return allowAdult
    ? [...DISCOVER_GENRE_OPTIONS, ...ADULT_GENRE_OPTIONS]
    : DISCOVER_GENRE_OPTIONS;
}

export const DISCOVER_LANGUAGES = [
  'All Languages',
  'English',
  'Hindi',
  'Telugu',
  'Tamil',
  'Malayalam',
  'Kannada',
  'Bengali',
  'Marathi',
  'Punjabi',
  'Korean',
  'Japanese',
  'Spanish',
  'French',
  'German',
  'Arabic',
];

export const DISCOVER_YEARS: MultiDiscoverFilterState['year'][] = [
  'All Years',
  '2026',
  '2025',
  '2020–2024',
  '2010s',
  '2000s',
  'Classic',
];

export const DISCOVER_SORTS: MultiDiscoverFilterState['sort'][] = [
  'Trending',
  'Recently Added',
  'Top Rated',
  'Release Date',
  'A–Z',
];

export function countActiveDiscoverFilters(
  state: MultiDiscoverFilterState,
  includeSource = true
): number {
  let count = 0;
  if (includeSource && state.source !== 'All Sources') count++;
  if (state.type !== 'All') count++;
  if (state.genre !== 'All Genres') count++;
  if (state.language !== 'All Languages') count++;
  if (state.year !== 'All Years') count++;
  if (state.sort !== 'Trending') count++;
  return count;
}

export function applyMultiDiscoverFilters(
  items: MediaItem[],
  state: MultiDiscoverFilterState,
  options?: { allowAdult?: boolean }
): MediaItem[] {
  const allowAdult = options?.allowAdult ?? false;
  if ((state.genre === 'Adult' || state.genre === 'Erotic') && !allowAdult) {
    return [];
  }

  const filtered = items.filter((item) => {
    if (state.source !== 'All Sources') {
      const src = item.sourceName.toLowerCase();
      if (state.source === 'Catalog') {
        if (!src.includes('tmdb') && !src.includes('collections') && !src.includes('cinemeta')) {
          return false;
        }
      } else if (!src.includes(state.source.toLowerCase())) {
        return false;
      }
    }

    if (state.type === 'Movies' && item.isSeries) return false;
    if (state.type === 'Series' && !item.isSeries) return false;

    if (state.genre !== 'All Genres') {
      const gLower = item.genres.map((g) => g.toLowerCase());
      const text = `${item.title} ${gLower.join(' ')} ${item.synopsis}`.toLowerCase();
      if (state.genre === 'Action & Adventure') {
        if (!gLower.some((g) => g.includes('action') || g.includes('adventure'))) return false;
      } else if (state.genre === 'Adult') {
        const isAdultMatch =
          Boolean(item.isAdult) ||
          /(adult|18\+|xxx|nsfw|erotic)/i.test(text);
        if (!isAdultMatch) return false;
      } else if (state.genre === 'Erotic') {
        const isEroticMatch =
          /(erotic|sensual|adult|18\+|xxx)/i.test(text) || Boolean(item.isAdult);
        if (!isEroticMatch) return false;
      } else if (!gLower.some((g) => g.includes(state.genre.toLowerCase()))) {
        return false;
      }
    }

    if (state.language !== 'All Languages') {
      const itemLang = (item.language || 'English').toLowerCase();
      if (!itemLang.includes(state.language.toLowerCase())) return false;
    }

    switch (state.year) {
      case '2026':
        if (item.year !== 2026) return false;
        break;
      case '2025':
        if (item.year !== 2025) return false;
        break;
      case '2020–2024':
        if (item.year < 2020 || item.year > 2024) return false;
        break;
      case '2010s':
        if (item.year < 2010 || item.year > 2019) return false;
        break;
      case '2000s':
        if (item.year < 2000 || item.year > 2009) return false;
        break;
      case 'Classic':
        if (item.year >= 2000) return false;
        break;
      default:
        break;
    }

    return true;
  });

  const sorted = [...filtered];
  switch (state.sort) {
    case 'Top Rated':
      sorted.sort((a, b) => b.rating - a.rating);
      break;
    case 'Release Date':
      sorted.sort((a, b) => b.year - a.year);
      break;
    case 'Recently Added':
      sorted.sort((a, b) => (b.dateAdded || '').localeCompare(a.dateAdded || '') || b.year - a.year);
      break;
    case 'A–Z':
      sorted.sort((a, b) => a.title.localeCompare(b.title));
      break;
    default:
      break;
  }
  return sorted;
}

export type DiscoverQuickCategory =
  | 'Trending'
  | 'Movies'
  | 'Web Series'
  | 'Hindi & Indian'
  | 'Top Rated'
  | 'Now Playing';

export const DISCOVER_QUICK_CATEGORIES: DiscoverQuickCategory[] = [
  'Trending',
  'Movies',
  'Web Series',
  'Hindi & Indian',
  'Top Rated',
  'Now Playing',
];

export const LANGUAGE_ISO_MAP: Record<string, string> = {
  English: 'en',
  Hindi: 'hi',
  Telugu: 'te',
  Tamil: 'ta',
  Malayalam: 'ml',
  Kannada: 'kn',
  Bengali: 'bn',
  Marathi: 'mr',
  Punjabi: 'pa',
  Korean: 'ko',
  Japanese: 'ja',
  Spanish: 'es',
  French: 'fr',
  German: 'de',
  Arabic: 'ar',
};

const TMDB_GENRE_ID_MAP: Record<string, number> = {
  Action: 28,
  Adventure: 12,
  'Action & Adventure': 28,
  Animation: 16,
  Comedy: 35,
  Crime: 80,
  Documentary: 99,
  Drama: 18,
  Family: 10751,
  Fantasy: 14,
  History: 36,
  Horror: 27,
  Kids: 10762,
  Music: 10402,
  Mystery: 9648,
  News: 10763,
  Reality: 10764,
  Romance: 10749,
  'Sci-Fi': 878,
  Soap: 10766,
  Talk: 10767,
  Thriller: 53,
  War: 10752,
  Western: 37,
};

const TMDB_GENRE_NAME_MAP: Record<number, string> = {
  28: 'Action',
  12: 'Adventure',
  16: 'Animation',
  35: 'Comedy',
  80: 'Crime',
  99: 'Documentary',
  18: 'Drama',
  10751: 'Family',
  14: 'Fantasy',
  36: 'History',
  27: 'Horror',
  10402: 'Music',
  9648: 'Mystery',
  10749: 'Romance',
  878: 'Sci-Fi',
  53: 'Thriller',
  10752: 'War',
  37: 'Western',
  10759: 'Action & Adventure',
  10765: 'Sci-Fi & Fantasy',
};

const ISO_TO_LANGUAGE_NAME: Record<string, string> = {
  en: 'English',
  hi: 'Hindi',
  te: 'Telugu',
  ta: 'Tamil',
  ml: 'Malayalam',
  kn: 'Kannada',
  bn: 'Bengali',
  mr: 'Marathi',
  pa: 'Punjabi',
  ko: 'Korean',
  ja: 'Japanese',
  es: 'Spanish',
  fr: 'French',
  de: 'German',
  ar: 'Arabic',
};

function getTmdbAuth(): { apiKey?: string; readToken?: string } {
  if (typeof window === 'undefined') return {};
  const raw =
    window.localStorage.getItem('fluxhub_tmdb_key')?.trim() ||
    window.localStorage.getItem('fluxhub_tmdb_read_token')?.trim() ||
    '';
  if (!raw) return {};
  if (raw.startsWith('eyJ') || raw.length > 45) return { readToken: raw };
  return { apiKey: raw };
}

function mapTmdbResult(raw: Record<string, unknown>, forceSeries?: boolean): MediaItem | null {
  const idNum = Number(raw.id || 0);
  if (!idNum) return null;
  const mediaType = String(raw.media_type || (forceSeries ? 'tv' : 'movie'));
  if (mediaType === 'person') return null;
  const isSeries = forceSeries ?? mediaType === 'tv';
  const title = String(raw.title || raw.name || '').trim();
  if (!title) return null;

  const dateStr = String(raw.release_date || raw.first_air_date || '');
  const year = parseInt(dateStr.slice(0, 4), 10) || 2025;
  const posterPath = typeof raw.poster_path === 'string' ? raw.poster_path : '';
  const backdropPath = typeof raw.backdrop_path === 'string' ? raw.backdrop_path : '';
  const origLang = String(raw.original_language || 'en').toLowerCase();
  const genreIds = Array.isArray(raw.genre_ids) ? raw.genre_ids.map(Number) : [];
  const genres = genreIds
    .map((gid) => TMDB_GENRE_NAME_MAP[gid])
    .filter((g): g is string => Boolean(g));

  return {
    id: `tmdb-${isSeries ? 'tv' : 'movie'}-${idNum}`,
    tmdbId: idNum,
    title,
    year,
    isSeries,
    isAdult: Boolean(raw.adult),
    genres: genres.length > 0 ? genres : [isSeries ? 'Series' : 'Drama'],
    rating: Number(raw.vote_average) || 7.2,
    votes: Number(raw.vote_count) || 120,
    runtimeMinutes: isSeries ? 45 : 120,
    synopsis: String(raw.overview || 'Stream via your connected sources or add-ons.'),
    posterUrl: posterPath.startsWith('/') ? `https://image.tmdb.org/t/p/w500${posterPath}` : undefined,
    backdropUrl: backdropPath.startsWith('/')
      ? `https://image.tmdb.org/t/p/w1280${backdropPath}`
      : undefined,
    sourceName: 'TMDB',
    qualityBadge: '4K UHD',
    language: ISO_TO_LANGUAGE_NAME[origLang] || origLang.toUpperCase(),
    languageCode: origLang.toUpperCase(),
  };
}

export async function fetchLiveDiscoverCatalog(params: {
  category: DiscoverQuickCategory;
  genre: string;
  language: string;
  year: string;
  startPage: number;
  pageCount?: number;
  allowAdult?: boolean;
  signal?: AbortSignal;
}): Promise<{ items: MediaItem[]; totalResults: number; lastPage: number }> {
  const { category, genre, language, year, startPage, pageCount = 3, allowAdult = false, signal } = params;
  const auth = getTmdbAuth();
  const isoLang =
    LANGUAGE_ISO_MAP[language] ||
    (category === 'Hindi & Indian' ? 'hi' : '');
  const genreId = TMDB_GENRE_ID_MAP[genre];

  if (auth.apiKey || auth.readToken) {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (auth.readToken) headers['Authorization'] = `Bearer ${auth.readToken}`;

    const collected: MediaItem[] = [];
    const seen = new Set<string>();
    let totalResults = 0;

    const buildUrl = (page: number): string => {
      const qs = new URLSearchParams();
      if (auth.apiKey) qs.set('api_key', auth.apiKey);
      qs.set('page', String(page));
      qs.set('include_adult', allowAdult ? 'true' : 'false');
      if (isoLang) qs.set('with_original_language', isoLang);
      if (genreId) qs.set('with_genres', String(genreId));
      if (year === '2026' || year === '2025') {
        qs.set(category === 'Web Series' ? 'first_air_date_year' : 'primary_release_year', year);
      }

      if (category === 'Trending' && !isoLang && !genreId && year === 'All Years') {
        return `https://api.themoviedb.org/3/trending/all/week?${qs.toString()}`;
      }
      if (category === 'Now Playing' && !isoLang && !genreId) {
        return `https://api.themoviedb.org/3/movie/now_playing?${qs.toString()}`;
      }
      if (category === 'Top Rated') {
        qs.set('sort_by', 'vote_average.desc');
        qs.set('vote_count.gte', '200');
      } else {
        qs.set('sort_by', 'popularity.desc');
      }
      const endpoint = category === 'Web Series' ? 'discover/tv' : 'discover/movie';
      return `https://api.themoviedb.org/3/${endpoint}?${qs.toString()}`;
    };

    const pages = Array.from({ length: pageCount }, (_, i) => startPage + i);
    const reqCtrl = new AbortController();
    const timeoutId = window.setTimeout(() => reqCtrl.abort(), 8000);
    const onCallerAbort = () => reqCtrl.abort();
    signal?.addEventListener('abort', onCallerAbort, { once: true });
    let responses: Array<Record<string, unknown> | null> = [];
    try {
      responses = await Promise.all(
        pages.map((p) =>
          fetch(buildUrl(p), { headers, signal: reqCtrl.signal })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null)
        )
      );
    } finally {
      window.clearTimeout(timeoutId);
      signal?.removeEventListener('abort', onCallerAbort);
    }
    if (signal?.aborted) {
      return { items: [], totalResults: 0, lastPage: startPage };
    }

    for (const json of responses) {
      if (!json || !Array.isArray(json.results)) continue;
      if (!totalResults && typeof json.total_results === 'number') {
        totalResults = json.total_results;
      }
      for (const raw of json.results as Array<Record<string, unknown>>) {
        const mapped = mapTmdbResult(
          raw,
          category === 'Web Series' ? true : category === 'Movies' ? false : undefined
        );
        if (mapped && !seen.has(mapped.id)) {
          seen.add(mapped.id);
          collected.push(mapped);
        }
      }
    }

    if (collected.length > 0) {
      return {
        items: collected,
        totalResults: Math.max(totalResults, collected.length),
        lastPage: startPage + pageCount - 1,
      };
    }
  }

  // Zero-key Cinemeta public fallback (supports genres, Hindi & Indian, and languages)
  const skipParam = startPage > 1 ? `/skip=${(startPage - 1) * 20}` : '';
  const feeds: Array<{ url: string; isSeries: boolean; langLabel: string }> = [];

  const isIndianCategory =
    category === 'Hindi & Indian' ||
    ['Hindi', 'Telugu', 'Tamil', 'Malayalam', 'Kannada', 'Bengali', 'Marathi', 'Punjabi'].includes(
      language
    );

  if (isIndianCategory) {
    const terms =
      language !== 'All Languages'
        ? [language.toLowerCase()]
        : ['hindi', 'bollywood', 'telugu', 'tamil', 'malayalam', 'kannada'];
    for (const term of terms) {
      const langLabel = language !== 'All Languages' ? language : term.charAt(0).toUpperCase() + term.slice(1);
      feeds.push(
        {
          url: `https://v3-cinemeta.strem.io/catalog/movie/top/search=${encodeURIComponent(term)}.json`,
          isSeries: false,
          langLabel: langLabel === 'Bollywood' ? 'Hindi' : langLabel,
        },
        {
          url: `https://v3-cinemeta.strem.io/catalog/series/top/search=${encodeURIComponent(term)}.json`,
          isSeries: true,
          langLabel: langLabel === 'Bollywood' ? 'Hindi' : langLabel,
        }
      );
    }
  } else if (language !== 'All Languages' && language !== 'English') {
    const q = language.toLowerCase();
    feeds.push(
      {
        url: `https://v3-cinemeta.strem.io/catalog/movie/top/search=${encodeURIComponent(q)}.json`,
        isSeries: false,
        langLabel: language,
      },
      {
        url: `https://v3-cinemeta.strem.io/catalog/series/top/search=${encodeURIComponent(q)}.json`,
        isSeries: true,
        langLabel: language,
      }
    );
  } else if (genre !== 'All Genres') {
    const gParam = `/genre=${encodeURIComponent(genre)}`;
    if (category !== 'Web Series') {
      feeds.push({
        url: `https://v3-cinemeta.strem.io/catalog/movie/top${gParam}.json`,
        isSeries: false,
        langLabel: 'English',
      });
    }
    if (category !== 'Movies' && category !== 'Now Playing') {
      feeds.push({
        url: `https://v3-cinemeta.strem.io/catalog/series/top${gParam}.json`,
        isSeries: true,
        langLabel: 'English',
      });
    }
  } else if (category === 'Web Series') {
    feeds.push(
      { url: `https://v3-cinemeta.strem.io/catalog/series/top${skipParam}.json`, isSeries: true, langLabel: 'English' },
      { url: `https://v3-cinemeta.strem.io/catalog/series/imdbRating${skipParam}.json`, isSeries: true, langLabel: 'English' }
    );
  } else if (category === 'Movies' || category === 'Now Playing') {
    feeds.push(
      { url: `https://v3-cinemeta.strem.io/catalog/movie/top${skipParam}.json`, isSeries: false, langLabel: 'English' },
      { url: `https://v3-cinemeta.strem.io/catalog/movie/imdbRating${skipParam}.json`, isSeries: false, langLabel: 'English' }
    );
  } else {
    feeds.push(
      { url: `https://v3-cinemeta.strem.io/catalog/movie/top${skipParam}.json`, isSeries: false, langLabel: 'English' },
      { url: `https://v3-cinemeta.strem.io/catalog/series/top${skipParam}.json`, isSeries: true, langLabel: 'English' },
      { url: `https://v3-cinemeta.strem.io/catalog/movie/imdbRating${skipParam}.json`, isSeries: false, langLabel: 'English' }
    );
  }

  const items: MediaItem[] = [];
  const seen = new Set<string>();
  const results = await Promise.all(
    feeds.map((f) =>
      fetch(f.url, { signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => ({ j, isSeries: f.isSeries, langLabel: f.langLabel }))
        .catch(() => ({ j: null, isSeries: f.isSeries, langLabel: f.langLabel }))
    )
  );

  for (const { j, isSeries, langLabel } of results) {
    const metas = j?.metas;
    if (!Array.isArray(metas)) continue;
    for (const m of metas as Array<Record<string, unknown>>) {
      const imdbId = String(m.imdb_id || m.id || '');
      if (!imdbId || seen.has(imdbId)) continue;
      seen.add(imdbId);
      const releaseInfo = String(m.releaseInfo || '2024');
      const parsedYear = parseInt(releaseInfo.slice(0, 4), 10) || 2024;
      const genres = Array.isArray(m.genres) ? m.genres.map(String) : [isSeries ? 'Series' : 'Drama'];
      items.push({
        id: `cinemeta-${imdbId}`,
        imdbId: imdbId.startsWith('tt') ? imdbId : undefined,
        title: String(m.name || 'Untitled'),
        year: parsedYear,
        isSeries,
        genres: genre !== 'All Genres' && !genres.some((g) => g.toLowerCase() === genre.toLowerCase()) ? [genre, ...genres] : genres,
        rating: parseFloat(String(m.imdbRating || '7.6')) || 7.6,
        votes: 10000,
        runtimeMinutes: isSeries ? 45 : 118,
        synopsis: String(m.description || 'Trending title available across connected sources.'),
        posterUrl: typeof m.poster === 'string' ? m.poster : undefined,
        backdropUrl: typeof m.background === 'string' ? m.background : undefined,
        sourceName: 'TMDB',
        qualityBadge: '4K UHD',
        language: langLabel,
        languageCode: (LANGUAGE_ISO_MAP[langLabel] || 'EN').toUpperCase(),
      });
    }
  }

  return {
    items,
    totalResults: items.length,
    lastPage: startPage + pageCount - 1,
  };
}

export async function searchLiveCatalog(
  query: string,
  signal?: AbortSignal
): Promise<MediaItem[]> {
  const q = query.trim();
  if (q.length < 2 || signal?.aborted) return [];

  const auth = getTmdbAuth();
  const out: MediaItem[] = [];
  const seen = new Set<string>();

  const pushUnique = (item: MediaItem) => {
    const key = item.imdbId
      ? `imdb:${item.imdbId.toLowerCase()}`
      : item.tmdbId
        ? `tmdb:${item.tmdbId}`
        : `ty:${item.title.toLowerCase()}:${item.year}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(item);
  };

  const tasks: Array<Promise<void>> = [
    // 1. Cinemeta live movie search (all countries, languages, genres)
    fetch(`https://v3-cinemeta.strem.io/catalog/movie/top/search=${encodeURIComponent(q)}.json`, { signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        const metas = Array.isArray(j?.metas) ? j.metas : [];
        for (const m of metas as Array<Record<string, unknown>>) {
          const imdbId = String(m.imdb_id || m.id || '');
          if (!imdbId) continue;
          const releaseInfo = String(m.releaseInfo || '2024');
          const year = parseInt(releaseInfo.slice(0, 4), 10) || 2024;
          const genres = Array.isArray(m.genres) ? m.genres.map(String) : ['Movie'];
          pushUnique({
            id: `cinemeta-movie-${imdbId}`,
            imdbId: imdbId.startsWith('tt') ? imdbId : undefined,
            title: String(m.name || 'Untitled'),
            year,
            isSeries: false,
            contentType: 'Movies',
            genres,
            rating: parseFloat(String(m.imdbRating || '7.2')) || 7.2,
            votes: 1000,
            runtimeMinutes: 115,
            synopsis: String(m.description || 'Available via connected sources & resolvers.'),
            posterUrl: typeof m.poster === 'string' ? m.poster : undefined,
            backdropUrl: typeof m.background === 'string' ? m.background : undefined,
            sourceName: 'Cinemeta',
            qualityBadge: '1080p',
            language: 'Multi',
          });
        }
      })
      .catch(() => undefined),

    // 2. Cinemeta live series/shows/soaps search
    fetch(`https://v3-cinemeta.strem.io/catalog/series/top/search=${encodeURIComponent(q)}.json`, { signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        const metas = Array.isArray(j?.metas) ? j.metas : [];
        for (const m of metas as Array<Record<string, unknown>>) {
          const imdbId = String(m.imdb_id || m.id || '');
          if (!imdbId) continue;
          const releaseInfo = String(m.releaseInfo || '2024');
          const year = parseInt(releaseInfo.slice(0, 4), 10) || 2024;
          const genres = Array.isArray(m.genres) ? m.genres.map(String) : ['Series'];
          const gLower = genres.join(' ').toLowerCase();
          const contentType: MediaItem['contentType'] = /soap/.test(gLower)
            ? 'Soaps'
            : /reality|talk|game|variety/.test(gLower)
              ? 'Shows'
              : 'Series';
          pushUnique({
            id: `cinemeta-series-${imdbId}`,
            imdbId: imdbId.startsWith('tt') ? imdbId : undefined,
            title: String(m.name || 'Untitled'),
            year,
            isSeries: true,
            contentType,
            genres,
            rating: parseFloat(String(m.imdbRating || '7.4')) || 7.4,
            votes: 1000,
            runtimeMinutes: 45,
            synopsis: String(m.description || 'Available via connected sources & resolvers.'),
            posterUrl: typeof m.poster === 'string' ? m.poster : undefined,
            backdropUrl: typeof m.background === 'string' ? m.background : undefined,
            sourceName: 'Cinemeta',
            qualityBadge: '1080p',
            language: 'Multi',
          });
        }
      })
      .catch(() => undefined),

    // 3. TVMaze live search (captures TV shows, soaps & newer web series)
    fetch(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(q)}`, { signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((arr) => {
        if (!Array.isArray(arr)) return;
        for (const entry of arr as Array<{ show?: Record<string, unknown> }>) {
          const show = entry?.show;
          if (!show) continue;
          const externals = (show.externals || {}) as Record<string, unknown>;
          const imdbId = typeof externals.imdb === 'string' ? externals.imdb : '';
          const image = (show.image || {}) as Record<string, unknown>;
          const poster = typeof image.medium === 'string' ? image.medium : typeof image.original === 'string' ? image.original : undefined;
          const premiered = String(show.premiered || '2024');
          const year = parseInt(premiered.slice(0, 4), 10) || 2024;
          const genres = Array.isArray(show.genres) ? show.genres.map(String) : ['Series'];
          const showType = String(show.type || '').toLowerCase();
          const contentType: MediaItem['contentType'] =
            showType.includes('soap') || genres.some((g) => /soap/i.test(g))
              ? 'Soaps'
              : showType.includes('reality') || showType.includes('talk') || showType.includes('game')
                ? 'Shows'
                : 'Series';
          pushUnique({
            id: `tvmaze-${show.id}`,
            imdbId: imdbId.startsWith('tt') ? imdbId : undefined,
            title: String(show.name || 'Untitled'),
            year,
            isSeries: true,
            contentType,
            genres,
            rating: Number((show.rating as Record<string, unknown> | undefined)?.average) || 7.0,
            votes: 500,
            runtimeMinutes: Number(show.runtime) || 42,
            synopsis: String(show.summary || '').replace(/<[^>]+>/g, '').trim() || 'Series indexed via TVMaze.',
            posterUrl: poster,
            sourceName: 'TVMaze',
            qualityBadge: '1080p',
            language: String(show.language || 'English'),
          });
        }
      })
      .catch(() => undefined),
  ];

  if (auth.apiKey || auth.readToken) {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (auth.readToken) headers['Authorization'] = `Bearer ${auth.readToken}`;
    const qs = new URLSearchParams({ query: q, include_adult: 'false' });
    if (auth.apiKey) qs.set('api_key', auth.apiKey);
    tasks.push(
      fetch(`https://api.themoviedb.org/3/search/multi?${qs.toString()}`, { headers, signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          const list = Array.isArray(j?.results) ? j.results : [];
          for (const raw of list as Array<Record<string, unknown>>) {
            const mapped = mapTmdbResult(raw);
            if (mapped) pushUnique(mapped);
          }
        })
        .catch(() => undefined)
    );
  }

  await Promise.allSettled(tasks);
  return out;
}

export interface RichMediaDetails {
  runtimeMinutes?: number;
  genres?: string[];
  backdropUrl?: string;
  cast: Array<{ name: string; character?: string; profileUrl?: string }>;
  trailerUrl?: string;
  watchProviders: string[];
  recommendations: MediaItem[];
}

export async function fetchRichMediaDetails(item: MediaItem): Promise<RichMediaDetails> {
  const empty: RichMediaDetails = {
    cast: [],
    watchProviders: [],
    recommendations: [],
  };

  const auth = getTmdbAuth();
  if (item.tmdbId && (auth.apiKey || auth.readToken)) {
    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (auth.readToken) headers['Authorization'] = `Bearer ${auth.readToken}`;
      const seg = item.isSeries ? 'tv' : 'movie';
      const qs = new URLSearchParams({
        append_to_response: 'credits,videos,watch/providers,recommendations',
      });
      if (auth.apiKey) qs.set('api_key', auth.apiKey);
      const res = await fetch(`https://api.themoviedb.org/3/${seg}/${item.tmdbId}?${qs.toString()}`, {
        headers,
        signal: AbortSignal.timeout(7000),
      });
      if (res.ok) {
        const j = await res.json();
        const castRaw = Array.isArray(j?.credits?.cast) ? j.credits.cast : [];
        const cast = castRaw.slice(0, 10).map((c: Record<string, unknown>) => ({
          name: String(c.name || ''),
          character: c.character ? String(c.character) : undefined,
          profileUrl:
            typeof c.profile_path === 'string'
              ? `https://image.tmdb.org/t/p/w185${c.profile_path}`
              : undefined,
        }));

        const videos = Array.isArray(j?.videos?.results) ? j.videos.results : [];
        const yt =
          videos.find(
            (v: Record<string, unknown>) =>
              v.site === 'YouTube' && (v.type === 'Trailer' || v.type === 'Teaser')
          ) || videos.find((v: Record<string, unknown>) => v.site === 'YouTube');
        const trailerUrl = yt?.key ? `https://www.youtube.com/watch?v=${yt.key}` : undefined;

        const wpResults = j?.['watch/providers']?.results || {};
        const region = wpResults.IN || wpResults.US || Object.values(wpResults)[0] || {};
        const flatrate = Array.isArray((region as Record<string, unknown>).flatrate)
          ? ((region as Record<string, unknown>).flatrate as Array<Record<string, unknown>>)
          : [];
        const watchProviders = flatrate
          .map((p) => String(p.provider_name || ''))
          .filter(Boolean)
          .slice(0, 6);

        const recsRaw = Array.isArray(j?.recommendations?.results) ? j.recommendations.results : [];
        const recommendations = recsRaw
          .map((r: Record<string, unknown>) => mapTmdbResult(r, item.isSeries))
          .filter((x: MediaItem | null): x is MediaItem => Boolean(x))
          .slice(0, 12);

        return {
          runtimeMinutes: Number(j?.runtime) || undefined,
          genres: Array.isArray(j?.genres)
            ? j.genres.map((g: Record<string, unknown>) => String(g.name || '')).filter(Boolean)
            : undefined,
          backdropUrl:
            typeof j?.backdrop_path === 'string'
              ? `https://image.tmdb.org/t/p/w1280${j.backdrop_path}`
              : undefined,
          cast,
          trailerUrl,
          watchProviders,
          recommendations,
        };
      }
    } catch {
      // fall through to Cinemeta
    }
  }

  if (item.imdbId && item.imdbId.startsWith('tt')) {
    try {
      const seg = item.isSeries ? 'series' : 'movie';
      const res = await fetch(`https://v3-cinemeta.strem.io/meta/${seg}/${item.imdbId}.json`, {
        signal: AbortSignal.timeout(6000),
      });
      if (res.ok) {
        const j = await res.json();
        const meta = j?.meta || {};
        const castList = Array.isArray(meta.cast) ? meta.cast : [];
        const cast = castList.slice(0, 10).map((name: unknown) => ({ name: String(name) }));
        const trailers = Array.isArray(meta.trailers) ? meta.trailers : [];
        const ytSource = trailers[0]?.source;
        const trailerUrl = ytSource ? `https://www.youtube.com/watch?v=${ytSource}` : undefined;
        const runtimeStr = String(meta.runtime || '');
        const runtimeMinutes = parseInt(runtimeStr, 10) || undefined;
        return {
          runtimeMinutes,
          genres: Array.isArray(meta.genres) ? meta.genres.map(String) : undefined,
          backdropUrl: typeof meta.background === 'string' ? meta.background : undefined,
          cast,
          trailerUrl,
          watchProviders: [],
          recommendations: [],
        };
      }
    } catch {
      // ignore
    }
  }

  return empty;
}
