import { DiscoverFilterState, MediaItem } from '../types';

export const DISCOVER_GENRES = [
  'Action', 'Adventure', 'Animation', 'Comedy', 'Crime',
  'Documentary', 'Drama', 'Family', 'Fantasy', 'History',
  'Horror', 'Kids', 'Music', 'Mystery', 'Reality',
  'Romance', 'Sci-Fi', 'Thriller', 'War', 'Western',
];

export const DEFAULT_DISCOVER_FILTER: DiscoverFilterState = {
  sourceFilter: 'All',
  sortMode: 'Popular',
  searchQuery: '',
  typeFilter: 'All',
  genreMode: 'any',
  includedGenres: [],
  excludedGenres: [],
  yearFilter: 'All',
};

export function applyDiscoverFilters(items: MediaItem[], state: DiscoverFilterState): MediaItem[] {
  const currentYear = new Date().getFullYear();

  const filtered = items.filter((item) => {
    if (state.sourceFilter !== 'All') {
      const src = item.sourceName.toLowerCase();
      if (!src.includes(state.sourceFilter.toLowerCase())) return false;
    }

    if (state.searchQuery.trim()) {
      const q = state.searchQuery.trim().toLowerCase();
      const match =
        item.title.toLowerCase().includes(q) ||
        item.genres.some((g) => g.toLowerCase().includes(q));
      if (!match) return false;
    }

    if (state.typeFilter === 'Movies' && (item.isSeries || item.isShort)) return false;
    if (state.typeFilter === 'TV Shows' && !item.isSeries) return false;
    if (state.typeFilter === 'Shorts' && !item.isShort) return false;

    const itemGenres = item.genres.map((g) => g.toLowerCase());
    if (state.excludedGenres.some((ex) => itemGenres.includes(ex.toLowerCase()))) {
      return false;
    }
    if (state.includedGenres.length > 0) {
      if (state.genreMode === 'and') {
        const hasAll = state.includedGenres.every((inc) => itemGenres.includes(inc.toLowerCase()));
        if (!hasAll) return false;
      } else {
        const hasAny = state.includedGenres.some((inc) => itemGenres.includes(inc.toLowerCase()));
        if (!hasAny) return false;
      }
    }

    switch (state.yearFilter) {
      case 'This year':
        if (item.year < currentYear - 1) return false;
        break;
      case '2020s':
        if (item.year < 2020 || item.year > 2029) return false;
        break;
      case '2010s':
        if (item.year < 2010 || item.year > 2019) return false;
        break;
      case '2000s':
        if (item.year < 2000 || item.year > 2009) return false;
        break;
      case '1990s':
        if (item.year < 1990 || item.year > 1999) return false;
        break;
      case 'Older':
        if (item.year >= 1990) return false;
        break;
      default:
        break;
    }

    return true;
  });

  const sorted = [...filtered];
  switch (state.sortMode) {
    case 'Top rated':
      sorted.sort((a, b) => b.rating - a.rating);
      break;
    case 'Newest':
    case 'Updated':
      sorted.sort((a, b) => b.year - a.year);
      break;
    case 'Oldest':
      sorted.sort((a, b) => a.year - b.year);
      break;
    case 'Most voted':
      sorted.sort((a, b) => b.votes - a.votes);
      break;
    case 'A–Z':
      sorted.sort((a, b) => a.title.localeCompare(b.title));
      break;
    default:
      break;
  }
  return sorted;
}
