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
  'Action & Adventure',
  'Animation',
  'Comedy',
  'Crime',
  'Documentary',
  'Drama',
  'Family',
  'Fantasy',
  'Horror',
  'Mystery',
  'Romance',
  'Sci-Fi',
  'Thriller',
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
  'Korean',
  'Japanese',
  'Spanish',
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
