import React, { useEffect, useMemo, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { FloxProfile, MediaItem } from '../types';
import {
  applyMultiDiscoverFilters,
  DEFAULT_MULTI_DISCOVER_FILTER,
  DISCOVER_QUICK_CATEGORIES,
  DiscoverQuickCategory,
  fetchLiveDiscoverCatalog,
  getDiscoverGenreOptions,
  MultiDiscoverFilterState,
} from '../services/discoverFilter';
import { filterMediaForProfile, isRestrictedMode } from '../services/profileService';
import { CompactFilterBar } from './CompactFilterBar';
import { PosterCard } from './PosterCard';

interface DiscoverViewProps {
  catalog: MediaItem[];
  activeProfile: FloxProfile;
  pinUnlocked: boolean;
  watchlistIds: string[];
  filterState: MultiDiscoverFilterState;
  onFilterChange: (next: MultiDiscoverFilterState) => void;
  onToggleWatchlist: (item: MediaItem) => void;
  onSelectMedia: (item: MediaItem) => void;
}

export const DiscoverView: React.FC<DiscoverViewProps> = ({
  catalog,
  activeProfile,
  pinUnlocked,
  watchlistIds,
  filterState,
  onFilterChange,
  onToggleWatchlist,
  onSelectMedia,
}) => {
  const [quickCategory, setQuickCategory] = useState<DiscoverQuickCategory>('Trending');
  const [myLibrariesOnly, setMyLibrariesOnly] = useState(false);
  const [liveItems, setLiveItems] = useState<MediaItem[]>([]);
  const [totalResults, setTotalResults] = useState(0);
  const [lastPage, setLastPage] = useState(3);
  const [loadingLive, setLoadingLive] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(60);

  const allowAdultGenres = !isRestrictedMode(activeProfile, pinUnlocked);

  // Reset sticky filters on mount so Discover always opens populated immediately
  useEffect(() => {
    onFilterChange(DEFAULT_MULTI_DISCOVER_FILTER);
    setQuickCategory('Trending');
    setMyLibrariesOnly(false);
    setVisibleLimit(60);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const allowed = getDiscoverGenreOptions(allowAdultGenres);
    if (!allowed.includes(filterState.genre)) {
      onFilterChange({ ...filterState, genre: 'All Genres' });
    }
  }, [allowAdultGenres, filterState, onFilterChange]);

  // Fetch Pages 1-3 (60 canonical titles) when quick category or primary TMDB filters change
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setLoadingLive(true);
    fetchLiveDiscoverCatalog({
      category: quickCategory,
      genre: filterState.genre,
      language: filterState.language,
      year: filterState.year,
      startPage: 1,
      pageCount: 3,
      allowAdult: allowAdultGenres,
      signal: controller.signal,
    })
      .then((res) => {
        if (!active || controller.signal.aborted) return;
        setLiveItems(res.items);
        setTotalResults(res.totalResults);
        setLastPage(res.lastPage);
      })
      .finally(() => {
        if (active && !controller.signal.aborted) setLoadingLive(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [quickCategory, filterState.genre, filterState.language, filterState.year, allowAdultGenres]);

  // Index connected library items by tmdbId, imdbId, and normalized title for Playable badge matching
  const libraryLookup = useMemo(() => {
    const byTmdb = new Map<number, MediaItem>();
    const byImdb = new Map<string, MediaItem>();
    const byTitle = new Map<string, MediaItem>();
    for (const item of catalog) {
      const src = item.sourceName.toLowerCase();
      const isPersonal =
        src.includes('emby') ||
        src.includes('jellyfin') ||
        src.includes('silo') ||
        src.includes('webdav') ||
        src.includes('iptv');
      if (!isPersonal) continue;
      if (item.tmdbId) byTmdb.set(item.tmdbId, item);
      if (item.imdbId) byImdb.set(item.imdbId.toLowerCase(), item);
      byTitle.set(item.title.trim().toLowerCase(), item);
    }
    return { byTmdb, byImdb, byTitle };
  }, [catalog]);

  const combinedItems = useMemo(() => {
    const basePool = myLibrariesOnly
      ? catalog.filter((item) => {
          const src = item.sourceName.toLowerCase();
          return (
            src.includes('emby') ||
            src.includes('jellyfin') ||
            src.includes('silo') ||
            src.includes('webdav') ||
            src.includes('iptv')
          );
        })
      : [...liveItems, ...catalog];

    const seen = new Set<string>();
    const deduped: Array<MediaItem & { matchedSource?: string }> = [];
    for (const raw of basePool) {
      const key = raw.tmdbId
        ? `tmdb-${raw.tmdbId}`
        : raw.imdbId
          ? `imdb-${raw.imdbId}`
          : `${raw.title.toLowerCase()}-${raw.year}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const match =
        (raw.tmdbId ? libraryLookup.byTmdb.get(raw.tmdbId) : undefined) ||
        (raw.imdbId ? libraryLookup.byImdb.get(raw.imdbId.toLowerCase()) : undefined) ||
        libraryLookup.byTitle.get(raw.title.trim().toLowerCase());

      let matchedSource: string | undefined;
      if (match) {
        const s = match.sourceName;
        matchedSource = s.includes('IPTV') ? 'IPTV' : s.split('·')[0].trim();
      } else if (
        raw.sourceName.includes('Emby') ||
        raw.sourceName.includes('Jellyfin') ||
        raw.sourceName.includes('IPTV')
      ) {
        matchedSource = raw.sourceName.split('·')[0].trim();
      }

      deduped.push({
        ...raw,
        streamUrl: raw.streamUrl || match?.streamUrl,
        xtreamSeriesId: raw.xtreamSeriesId || match?.xtreamSeriesId,
        xtreamVodId: raw.xtreamVodId || match?.xtreamVodId,
        matchedSource,
      });
    }

    const safe = filterMediaForProfile(deduped, activeProfile, pinUnlocked);
    const categoryFiltered = safe.filter((item) => {
      if (quickCategory === 'Movies' || quickCategory === 'Now Playing') return !item.isSeries;
      if (quickCategory === 'Web Series') return item.isSeries;
      if (quickCategory === 'Hindi & Indian') {
        const lang = `${item.language || ''} ${item.languageCode || ''}`.toLowerCase();
        return /hi|hindi|telugu|tamil|malayalam|kannada|te|ta|ml|kn/.test(lang);
      }
      return true;
    });

    return applyMultiDiscoverFilters(categoryFiltered, filterState, {
      allowAdult: allowAdultGenres,
    }) as Array<MediaItem & { matchedSource?: string }>;
  }, [
    myLibrariesOnly,
    catalog,
    liveItems,
    libraryLookup,
    activeProfile,
    pinUnlocked,
    quickCategory,
    filterState,
    allowAdultGenres,
  ]);

  const playableCount = useMemo(
    () => combinedItems.filter((i) => Boolean(i.matchedSource)).length,
    [combinedItems]
  );

  const pagedItems = combinedItems.slice(0, visibleLimit);
  const effectiveTotal = Math.max(totalResults, combinedItems.length);

  const handleLoadMore = async () => {
    const nextLimit = visibleLimit + 40;
    setVisibleLimit(nextLimit);
    if (nextLimit > liveItems.length && !myLibrariesOnly) {
      const more = await fetchLiveDiscoverCatalog({
        category: quickCategory,
        genre: filterState.genre,
        language: filterState.language,
        year: filterState.year,
        startPage: lastPage + 1,
        pageCount: 2,
        allowAdult: allowAdultGenres,
      });
      if (more.items.length > 0) {
        setLiveItems((prev) => [...prev, ...more.items]);
        setLastPage(more.lastPage);
      }
    }
  };

  return (
    <div className="flex h-full min-w-0 flex-col gap-3.5 overflow-hidden px-5 pt-4">
      {/* Header + Live Counter */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">Discover</h1>
          <p className="text-xs text-slate-300">
            Showing <strong className="text-white">{pagedItems.length.toLocaleString()}</strong> of{' '}
            <strong className="text-white">{effectiveTotal.toLocaleString()}</strong> titles ·{' '}
            <strong className="text-cyan-300">{playableCount.toLocaleString()}</strong> ready in your sources
          </p>
        </div>

        <button
          type="button"
          tabIndex={0}
          data-focusable="true"
          onClick={() => {
            setMyLibrariesOnly((v) => !v);
            setVisibleLimit(60);
          }}
          className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition focus:ring-2 focus:ring-cyan-400 ${
            myLibrariesOnly
              ? 'bg-emerald-400 text-slate-950'
              : 'border border-white/15 bg-white/10 text-slate-200 hover:bg-white/20'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>My Libraries Only</span>
        </button>
      </div>

      {/* Top Quick-Category Pills */}
      <div className="flex max-w-full flex-wrap items-center gap-1.5">
        {DISCOVER_QUICK_CATEGORIES.map((cat, idx) => {
          const active = quickCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              tabIndex={0}
              data-focusable="true"
              data-initial-focus={idx === 0 ? 'true' : undefined}
              onClick={() => {
                setQuickCategory(cat);
                setVisibleLimit(60);
              }}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition focus:ring-2 focus:ring-cyan-400 ${
                active
                  ? 'bg-cyan-400 text-slate-950 shadow-lg shadow-cyan-500/20'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              {cat}
            </button>
          );
        })}
      </div>

      {/* Compact Filter Pills */}
      <CompactFilterBar
        filterState={filterState}
        onFilterChange={onFilterChange}
        showSource={false}
        allowAdultGenres={allowAdultGenres}
        onReset={() => {
          setQuickCategory('Trending');
          setMyLibrariesOnly(false);
          setVisibleLimit(60);
        }}
      />

      {/* Cinema Poster Grid */}
      <div className="flex-1 overflow-y-auto pb-12 pt-1 no-scrollbar">
        {loadingLive && pagedItems.length === 0 ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {Array.from({ length: 12 }).map((_, i) => (
              <div
                key={i}
                className="aspect-[2/3] w-36 animate-pulse rounded-2xl border border-white/10 bg-white/5"
              />
            ))}
          </div>
        ) : pagedItems.length === 0 ? (
          <div className="flex h-48 flex-col items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/5 text-center">
            <p className="text-sm font-bold text-white">No matching titles found</p>
            <button
              type="button"
              tabIndex={0}
              data-focusable="true"
              onClick={() => {
                onFilterChange(DEFAULT_MULTI_DISCOVER_FILTER);
                setQuickCategory('Trending');
                setMyLibrariesOnly(false);
              }}
              className="rounded-full bg-cyan-400 px-4 py-1.5 text-xs font-extrabold text-slate-950"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {pagedItems.map((item) => {
                const langTag =
                  item.languageCode ||
                  (item.language ? item.language.slice(0, 2).toUpperCase() : 'EN');
                return (
                  <div key={`disc-${item.id}`} className="relative flex flex-col">
                    <PosterCard
                      item={item}
                      inWatchlist={watchlistIds.includes(item.id)}
                      onToggleWatchlist={onToggleWatchlist}
                      onSelect={onSelectMedia}
                    />
                    {/* Corner Visual Badges: Language Tag + Playable Source */}
                    <div className="pointer-events-none absolute left-2 top-2 flex flex-col gap-1">
                      <span className="w-fit rounded-md bg-black/75 px-1.5 py-0.5 text-[9px] font-black tracking-wider text-amber-300 backdrop-blur-sm">
                        ★ {item.rating.toFixed(1)} · {langTag}
                      </span>
                      {item.matchedSource && (
                        <span className="w-fit rounded-md bg-emerald-400/90 px-1.5 py-0.5 text-[9px] font-black tracking-wider text-slate-950 shadow">
                          ▶ {item.matchedSource}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {(visibleLimit < combinedItems.length || !myLibrariesOnly) && (
              <div className="mt-6 flex justify-center">
                <button
                  type="button"
                  tabIndex={0}
                  data-focusable="true"
                  onClick={handleLoadMore}
                  className="rounded-full bg-cyan-400 px-6 py-2 text-xs font-extrabold text-slate-950 hover:bg-cyan-300 focus:ring-2 focus:ring-cyan-400"
                >
                  Load More (+40)
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
