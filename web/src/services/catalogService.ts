import { MediaItem } from '../types';

const CATALOG_CACHE_KEY = 'fluxhub_web_catalog_v1';

const CINEMETA_FEEDS: Array<{ url: string; isSeries: boolean }> = [
  { url: 'https://v3-cinemeta.strem.io/catalog/movie/top.json', isSeries: false },
  { url: 'https://v3-cinemeta.strem.io/catalog/movie/imdbRating.json', isSeries: false },
  { url: 'https://v3-cinemeta.strem.io/catalog/series/top.json', isSeries: true },
  { url: 'https://v3-cinemeta.strem.io/catalog/series/imdbRating.json', isSeries: true },
];

export function normalizePosterUrl(
  rawUrl?: string | null,
  backdropUrl?: string | null,
  imdbId?: string | null
): string | undefined {
  const norm = (val?: string | null): string | undefined => {
    const trimmed = val?.trim();
    if (!trimmed || trimmed.toLowerCase() === 'null') return undefined;
    if (trimmed.startsWith('/')) return `https://image.tmdb.org/t/p/w500${trimmed}`;
    if (trimmed.startsWith('https://')) return trimmed;
    if (trimmed.startsWith('http://')) return `https://${trimmed.slice(7)}`;
    return undefined;
  };
  const primary = norm(rawUrl);
  if (primary) return primary;
  const fallback = norm(backdropUrl);
  if (fallback) return fallback;
  if (imdbId && imdbId.startsWith('tt')) {
    return `https://images.metahub.space/poster/medium/${imdbId}/img`;
  }
  return undefined;
}

export const FALLBACK_CATALOG: MediaItem[] = [
  {
    id: 'cinemeta-tt15239678',
    imdbId: 'tt15239678',
    title: 'Dune: Part Two',
    year: 2024,
    isSeries: false,
    genres: ['Sci-Fi', 'Adventure', 'Drama'],
    rating: 8.5,
    votes: 520000,
    runtimeMinutes: 166,
    synopsis: 'Paul Atreides unites with Chani and the Fremen while seeking revenge against the conspirators who destroyed his family.',
    posterUrl: 'https://images.metahub.space/poster/medium/tt15239678/img',
    backdropUrl: 'https://images.metahub.space/background/medium/tt15239678/img',
    sourceName: 'TMDB',
    qualityBadge: '4K UHD',
    language: 'English',
  },
  {
    id: 'cinemeta-tt15398776',
    imdbId: 'tt15398776',
    title: 'Oppenheimer',
    year: 2023,
    isSeries: false,
    genres: ['Drama', 'History'],
    rating: 8.3,
    votes: 760000,
    runtimeMinutes: 180,
    synopsis: 'The story of American scientist J. Robert Oppenheimer and his role in the development of the atomic bomb.',
    posterUrl: 'https://images.metahub.space/poster/medium/tt15398776/img',
    backdropUrl: 'https://images.metahub.space/background/medium/tt15398776/img',
    sourceName: 'TMDB',
    qualityBadge: '4K UHD',
    language: 'English',
  },
  {
    id: 'cinemeta-tt0903747',
    imdbId: 'tt0903747',
    title: 'Breaking Bad',
    year: 2008,
    isSeries: true,
    genres: ['Crime', 'Drama', 'Thriller'],
    rating: 9.5,
    votes: 2200000,
    runtimeMinutes: 49,
    synopsis: 'A chemistry teacher diagnosed with inoperable lung cancer turns to manufacturing and selling methamphetamine.',
    posterUrl: 'https://images.metahub.space/poster/medium/tt0903747/img',
    backdropUrl: 'https://images.metahub.space/background/medium/tt0903747/img',
    sourceName: 'TMDB',
    qualityBadge: '4K UHD',
    language: 'English',
  },
  {
    id: 'cinemeta-tt2861424',
    imdbId: 'tt2861424',
    title: 'Rick and Morty',
    year: 2013,
    isSeries: true,
    genres: ['Animation', 'Comedy', 'Sci-Fi'],
    rating: 9.1,
    votes: 620000,
    runtimeMinutes: 23,
    synopsis: 'An animated series that follows the exploits of a super scientist and his not-so-bright grandson.',
    posterUrl: 'https://images.metahub.space/poster/medium/tt2861424/img',
    backdropUrl: 'https://images.metahub.space/background/medium/tt2861424/img',
    sourceName: 'TMDB',
    qualityBadge: '1080p',
    language: 'English',
  },
];

export function loadCachedCatalog(): MediaItem[] {
  try {
    const raw = localStorage.getItem(CATALOG_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as MediaItem[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore
  }
  return FALLBACK_CATALOG;
}

export async function fetchLiveCatalog(): Promise<MediaItem[]> {
  const byId = new Map<string, MediaItem>();

  await Promise.all(
    CINEMETA_FEEDS.map(async ({ url, isSeries }) => {
      try {
        const res = await fetch(url);
        if (!res.ok) return;
        const json = await res.json();
        const metas = Array.isArray(json?.metas) ? json.metas : [];
        for (let i = 0; i < Math.min(metas.length, 40); i++) {
          const m = metas[i];
          const imdbId = String(m.imdb_id || m.id || '').trim();
          const title = String(m.name || '').trim();
          if (!imdbId || !title) continue;
          const id = `cinemeta-${imdbId}`;
          if (byId.has(id)) continue;

          const yearMatch = String(m.releaseInfo || m.year || '').match(/\d{4}/);
          const year = yearMatch ? Number(yearMatch[0]) : 2024;
          const genres = Array.isArray(m.genres) ? m.genres.map(String) : [isSeries ? 'Drama' : 'Action'];
          const rating = Number(m.imdbRating) || 7.4;
          const runtimeMatch = String(m.runtime || '').match(/\d+/);
          const runtimeMinutes = runtimeMatch ? Number(runtimeMatch[0]) : isSeries ? 45 : 115;

          byId.set(id, {
            id,
            imdbId,
            title,
            year,
            isSeries,
            isShort: runtimeMinutes > 0 && runtimeMinutes < 35 && !isSeries,
            genres,
            rating,
            votes: Math.round(rating * 12000) + (40 - i) * 500,
            runtimeMinutes,
            synopsis: String(m.description || 'Stream via OmiaHub built-in resolvers or your connected media server.'),
            posterUrl: normalizePosterUrl(m.poster, m.background, imdbId),
            backdropUrl: normalizePosterUrl(m.background, m.poster, imdbId),
            sourceName: i % 3 === 0 ? 'Collections' : 'TMDB',
            qualityBadge: i < 8 ? '4K UHD' : '1080p',
            language: 'English',
          });
        }
      } catch {
        // continue gracefully
      }
    })
  );

  const merged = Array.from(byId.values());
  if (merged.length > 0) {
    try {
      localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify(merged));
    } catch {
      // ignore quota error
    }
    return merged;
  }
  return loadCachedCatalog();
}

export interface EpisodeMeta {
  season: number;
  episode: number;
  title: string;
  overview?: string;
  thumbnailUrl?: string;
  airDate?: string;
}

export interface SeriesEpisodesResult {
  seasons: number[];
  episodesBySeason: Record<number, EpisodeMeta[]>;
}

export async function resolveExternalImdbId(
  item: MediaItem,
  signal?: AbortSignal
): Promise<string | undefined> {
  if (item.imdbId?.startsWith('tt')) return item.imdbId;
  if (signal?.aborted) return undefined;

  // 1. TVMaze externals.imdb lookup
  if (item.id.startsWith('tvmaze-')) {
    const showId = item.id.replace('tvmaze-', '').trim();
    if (/^\d+$/.test(showId)) {
      try {
        const res = await fetch(`https://api.tvmaze.com/shows/${showId}`, { signal });
        if (res.ok) {
          const json = (await res.json()) as { externals?: { imdb?: string | null } };
          const imdb = json?.externals?.imdb?.trim();
          if (imdb && imdb.startsWith('tt')) return imdb;
        }
      } catch {
        // continue to Cinemeta fallback
      }
    }
  }

  // 2. TMDB external_ids lookup when key is configured
  if (item.tmdbId && typeof window !== 'undefined') {
    const rawKey =
      window.localStorage.getItem('fluxhub_tmdb_key')?.trim() ||
      window.localStorage.getItem('fluxhub_tmdb_read_token')?.trim() ||
      '';
    if (rawKey) {
      try {
        const isBearer = rawKey.startsWith('eyJ') || rawKey.length > 45;
        const headers: Record<string, string> = { Accept: 'application/json' };
        if (isBearer) headers['Authorization'] = `Bearer ${rawKey}`;
        const qs = isBearer ? '' : `?api_key=${encodeURIComponent(rawKey)}`;
        const seg = item.isSeries ? 'tv' : 'movie';
        const res = await fetch(
          `https://api.themoviedb.org/3/${seg}/${item.tmdbId}/external_ids${qs}`,
          { headers, signal }
        );
        if (res.ok) {
          const json = (await res.json()) as { imdb_id?: string | null };
          if (json.imdb_id?.startsWith('tt')) return json.imdb_id;
        }
      } catch {
        // continue to Cinemeta fallback
      }
    }
  }

  // 3. Cinemeta title + year search
  const cleanTitle = item.title.replace(/\s*·\s*S\d+E\d+$/i, '').trim();
  if (!cleanTitle || signal?.aborted) return undefined;
  try {
    const seg = item.isSeries ? 'series' : 'movie';
    const res = await fetch(
      `https://v3-cinemeta.strem.io/catalog/${seg}/top/search=${encodeURIComponent(cleanTitle)}.json`,
      { signal }
    );
    if (res.ok) {
      const json = (await res.json()) as {
        metas?: Array<{ id?: string; imdb_id?: string; name?: string; releaseInfo?: string }>;
      };
      const normTarget = cleanTitle.toLowerCase().replace(/[^a-z0-9]/g, '');
      const metas = Array.isArray(json.metas) ? json.metas : [];
      const exact = metas.find((m) => {
        const normName = String(m.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        const yr = parseInt(String(m.releaseInfo || '').slice(0, 4), 10);
        const yearOk = !yr || !item.year || Math.abs(yr - item.year) <= 2;
        return normName === normTarget && yearOk;
      });
      const hit = exact || metas[0];
      const cand = String(hit?.imdb_id || hit?.id || '').trim();
      if (cand.startsWith('tt')) return cand;
    }
  } catch {
    // ignore
  }
  return undefined;
}

export async function fetchSeriesEpisodes(params: {
  imdbId?: string;
  tmdbId?: number;
  title?: string;
  signal?: AbortSignal;
}): Promise<SeriesEpisodesResult> {
  const { imdbId, tmdbId, title, signal } = params;
  const empty: SeriesEpisodesResult = { seasons: [], episodesBySeason: {} };
  if (signal?.aborted) return empty;

  let resolvedImdb = imdbId && imdbId.startsWith('tt') ? imdbId : '';

  // If no IMDb ID, try TMDB TV season endpoint when key is present, or resolve IMDb ID via Cinemeta search
  if (!resolvedImdb && tmdbId) {
    const rawKey =
      (typeof window !== 'undefined' &&
        (window.localStorage.getItem('fluxhub_tmdb_key')?.trim() ||
          window.localStorage.getItem('fluxhub_tmdb_read_token')?.trim())) ||
      '';
    if (rawKey) {
      try {
        const isBearer = rawKey.startsWith('eyJ') || rawKey.length > 45;
        const headers: Record<string, string> = { Accept: 'application/json' };
        if (isBearer) headers['Authorization'] = `Bearer ${rawKey}`;
        const qs = isBearer ? '' : `?api_key=${encodeURIComponent(rawKey)}`;
        const tvRes = await fetch(`https://api.themoviedb.org/3/tv/${tmdbId}${qs}`, {
          headers,
          signal,
        });
        if (tvRes.ok) {
          const tvJson = (await tvRes.json()) as {
            seasons?: Array<{ season_number?: number }>;
          };
          const seasonNums = (tvJson.seasons || [])
            .map((s) => Number(s.season_number || 0))
            .filter((n) => n > 0)
            .slice(0, 12);
          const episodesBySeason: Record<number, EpisodeMeta[]> = {};
          await Promise.all(
            seasonNums.map(async (sNum) => {
              const sRes = await fetch(
                `https://api.themoviedb.org/3/tv/${tmdbId}/season/${sNum}${qs}`,
                { headers, signal }
              ).catch(() => null);
              if (!sRes?.ok) return;
              const sJson = (await sRes.json()) as {
                episodes?: Array<Record<string, unknown>>;
              };
              const eps = Array.isArray(sJson.episodes) ? sJson.episodes : [];
              episodesBySeason[sNum] = eps.map((ep, idx) => {
                const stillPath = typeof ep.still_path === 'string' ? ep.still_path : '';
                return {
                  season: sNum,
                  episode: Number(ep.episode_number) || idx + 1,
                  title: String(ep.name || `Episode ${idx + 1}`),
                  overview: ep.overview ? String(ep.overview) : undefined,
                  thumbnailUrl: stillPath.startsWith('/')
                    ? `https://image.tmdb.org/t/p/w500${stillPath}`
                    : undefined,
                  airDate: ep.air_date ? String(ep.air_date) : undefined,
                };
              });
            })
          );
          const seasons = Object.keys(episodesBySeason)
            .map(Number)
            .sort((a, b) => a - b);
          if (seasons.length > 0) {
            return { seasons, episodesBySeason };
          }
        }
      } catch {
        // fall through to Cinemeta search
      }
    }
  }

  if (!resolvedImdb && title?.trim()) {
    try {
      const sRes = await fetch(
        `https://v3-cinemeta.strem.io/catalog/series/top/search=${encodeURIComponent(title.trim())}.json`,
        { signal }
      );
      if (sRes.ok) {
        const sJson = (await sRes.json()) as { metas?: Array<{ id?: string; imdb_id?: string }> };
        const first = sJson.metas?.[0];
        const cand = String(first?.imdb_id || first?.id || '');
        if (cand.startsWith('tt')) resolvedImdb = cand;
      }
    } catch {
      // ignore
    }
  }

  if (!resolvedImdb || signal?.aborted) return empty;

  try {
    const res = await fetch(
      `https://v3-cinemeta.strem.io/meta/series/${encodeURIComponent(resolvedImdb)}.json`,
      { signal }
    );
    if (!res.ok) return empty;
    const json = (await res.json()) as {
      meta?: { videos?: Array<Record<string, unknown>> };
    };
    const videos = Array.isArray(json.meta?.videos) ? json.meta!.videos : [];
    const bySeason: Record<number, EpisodeMeta[]> = {};
    for (const v of videos) {
      const sNum = Number(v.season ?? 0);
      const eNum = Number(v.episode ?? v.number ?? 0);
      if (sNum <= 0 || eNum <= 0) continue;
      if (!bySeason[sNum]) bySeason[sNum] = [];
      bySeason[sNum].push({
        season: sNum,
        episode: eNum,
        title: String(v.name || v.title || `Episode ${eNum}`),
        overview: v.overview ? String(v.overview) : undefined,
        thumbnailUrl: typeof v.thumbnail === 'string' ? v.thumbnail : undefined,
        airDate: typeof v.released === 'string' ? v.released.slice(0, 10) : undefined,
      });
    }
    const seasons = Object.keys(bySeason)
      .map(Number)
      .sort((a, b) => a - b);
    for (const s of seasons) {
      bySeason[s].sort((a, b) => a.episode - b.episode);
    }
    return { seasons, episodesBySeason: bySeason };
  } catch {
    return empty;
  }
}
