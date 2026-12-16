import React, { useEffect, useMemo, useState } from 'react';
import { FloxProfile, MediaItem } from '../types';
import {
  applyMultiDiscoverFilters,
  DEFAULT_MULTI_DISCOVER_FILTER,
  getDiscoverGenreOptions,
  MultiDiscoverFilterState,
} from '../services/discoverFilter';
import { isRestrictedMode } from '../services/profileService';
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
  const [visibleLimit, setVisibleLimit] = useState(36);
  const allowAdultGenres = !isRestrictedMode(activeProfile, pinUnlocked);

  useEffect(() => {
    const allowed = getDiscoverGenreOptions(allowAdultGenres);
    if (!allowed.includes(filterState.genre)) {
      onFilterChange({ ...filterState, genre: 'All Genres' });
    }
  }, [allowAdultGenres, filterState, onFilterChange]);

  const filtered = useMemo(
    () => applyMultiDiscoverFilters(catalog, filterState, { allowAdult: allowAdultGenres }),
    [catalog, filterState, allowAdultGenres]
  );

  const pagedItems = filtered.slice(0, visibleLimit);

  return (
    <div className="flex h-full flex-col gap-4 overflow-hidden px-5 pt-4">
      {/* Header */}
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">Discover</h1>
          <p className="text-xs text-slate-400">
            Cross-Source Discovery · {filtered.length.toLocaleString()} titles
          </p>
        </div>
      </div>

      {/* Single-Row FloxTV Multi-Filter Dropdown Bar */}
      <CompactFilterBar
        filterState={filterState}
        onFilterChange={onFilterChange}
        showSource
        allowAdultGenres={allowAdultGenres}
        onReset={() => setVisibleLimit(36)}
      />

      {/* 6-Column Poster Grid + Pagination */}
      <div className="flex-1 overflow-y-auto pb-12 pt-1 no-scrollbar">
        {pagedItems.length === 0 ? (
          <div className="flex h-48 flex-col items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/5 text-center">
            <p className="text-sm font-bold text-white">No matching titles found</p>
            <button
              type="button"
              onClick={() => onFilterChange(DEFAULT_MULTI_DISCOVER_FILTER)}
              className="rounded-full bg-cyan-400 px-4 py-1.5 text-xs font-extrabold text-slate-950"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {pagedItems.map((item) => (
                <PosterCard
                  key={`disc-${item.id}`}
                  item={item}
                  showTypeBadge
                  inWatchlist={watchlistIds.includes(item.id)}
                  onToggleWatchlist={onToggleWatchlist}
                  onSelect={onSelectMedia}
                />
              ))}
            </div>

            {visibleLimit < filtered.length && (
              <div className="mt-6 flex justify-center">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((v) => v + 36)}
                  className="rounded-full bg-cyan-400 px-6 py-2 text-xs font-extrabold text-slate-950 hover:bg-cyan-300"
                >
                  Load More ({pagedItems.length} / {filtered.length})
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
