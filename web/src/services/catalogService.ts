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
            synopsis: String(m.description || 'Stream via FluxHub built-in resolvers or your connected media server.'),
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
