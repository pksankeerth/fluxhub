import React, { useMemo, useRef, useState } from 'react';
import { Mic, Search, SlidersHorizontal, X } from 'lucide-react';
import { DiscoverFilterState, MediaItem } from '../types';
import { applyDiscoverFilters } from '../services/discoverFilter';
import { PosterCard } from './PosterCard';
import { FiltersDrawer } from './FiltersDrawer';

interface DiscoverViewProps {
  catalog: MediaItem[];
  filterState: DiscoverFilterState;
  onFilterChange: (next: DiscoverFilterState) => void;
  onSelectMedia: (item: MediaItem) => void;
}

const SOURCES = ['All', 'TMDB', 'Collections', 'Emby', 'Jellyfin', 'Silo', 'WebDAV'];
const SORTS: DiscoverFilterState['sortMode'][] = [
  'Popular',
  'Top rated',
  'Updated',
  'Newest',
  'Most voted',
  'A–Z',
  'Oldest',
];

export const DiscoverView: React.FC<DiscoverViewProps> = ({
  catalog,
  filterState,
  onFilterChange,
  onSelectMedia,
}) => {
  const [searchEditing, setSearchEditing] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [draftFilter, setDraftFilter] = useState<DiscoverFilterState>(filterState);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(
    () => applyDiscoverFilters(catalog, filterState),
    [catalog, filterState]
  );

  const draftMatchingCount = useMemo(
    () => applyDiscoverFilters(catalog, draftFilter).length,
    [catalog, draftFilter]
  );

  const activeBadge =
    (filterState.typeFilter !== 'All' ? 1 : 0) +
    filterState.includedGenres.length +
    filterState.excludedGenres.length +
    (filterState.yearFilter !== 'All' ? 1 : 0);

  return (
    <div className="flex h-full flex-col gap-3 overflow-hidden px-5 pt-4">
      {/* Header */}
      <div className="flex items-baseline justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">Discover</h1>
          <p className="text-xs text-slate-400">
            Movies and TV shows · {filtered.length.toLocaleString()} titles
          </p>
        </div>
      </div>

      {/* Row 1: Source Pills */}
      <div className="flex flex-wrap gap-2">
        {SOURCES.map((src) => {
          const active = filterState.sourceFilter === src;
          return (
            <button
              key={src}
              type="button"
              onClick={() => onFilterChange({ ...filterState, sourceFilter: src })}
              className={`rounded-full px-3.5 py-1 text-xs font-semibold transition outline-none focus:ring-2 focus:ring-cyan-400 ${
                active
                  ? 'bg-cyan-400 text-slate-950'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              {src}
            </button>
          );
        })}
      </div>

      {/* Row 2: Sort Pills + Click-to-Activate Search + Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-1 flex-wrap gap-1.5">
          {SORTS.map((sort) => {
            const active = filterState.sortMode === sort;
            return (
              <button
                key={sort}
                type="button"
                onClick={() => onFilterChange({ ...filterState, sortMode: sort })}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition outline-none focus:ring-2 focus:ring-cyan-400 ${
                  active
                    ? 'bg-white text-slate-950'
                    : 'bg-white/10 text-slate-300 hover:bg-white/20'
                }`}
              >
                {sort}
              </button>
            );
          })}
        </div>

        {/* Click-to-activate non-trapping Search Pill */}
        {!searchEditing ? (
          <button
            type="button"
            onClick={() => {
              setSearchEditing(true);
              setTimeout(() => searchInputRef.current?.focus(), 20);
            }}
            className="flex w-52 items-center justify-between rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 text-xs text-slate-300 transition hover:border-cyan-400 focus:border-cyan-400 focus:outline-none"
          >
            <span className="flex items-center gap-2 truncate">
              <Search className="h-3.5 w-3.5 text-slate-400" />
              <span className="truncate">
                {filterState.searchQuery || 'Search Discover'}
              </span>
            </span>
            <Mic className="h-3.5 w-3.5 text-slate-400" />
          </button>
        ) : (
          <div className="flex w-52 items-center gap-1.5 rounded-full border border-cyan-400 bg-slate-900 px-3 py-1">
            <Search className="h-3.5 w-3.5 text-cyan-400" />
            <input
              ref={searchInputRef}
              value={filterState.searchQuery}
              onChange={(e) => onFilterChange({ ...filterState, searchQuery: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Escape' || e.key === 'Enter') {
                  setSearchEditing(false);
                }
              }}
              onBlur={() => setSearchEditing(false)}
              placeholder="Type to search..."
              className="w-full bg-transparent text-xs text-white outline-none placeholder:text-slate-500"
            />
            {filterState.searchQuery && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onFilterChange({ ...filterState, searchQuery: '' })}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            setDraftFilter(filterState);
            setShowFilters(true);
          }}
          className="flex items-center gap-1.5 rounded-full border border-cyan-400/70 bg-cyan-400/15 px-4 py-1.5 text-xs font-bold text-white transition hover:bg-cyan-400/25 focus:outline-none focus:ring-2 focus:ring-cyan-400"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-cyan-400" />
          <span>{activeBadge > 0 ? `Filters (${activeBadge})` : 'Filters'}</span>
        </button>
      </div>

      {/* 6-Column Poster Grid */}
      <div className="flex-1 overflow-y-auto pb-10 pt-2 no-scrollbar">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {filtered.map((item) => (
            <PosterCard
              key={`disc-${item.id}`}
              item={item}
              showTypeBadge
              onSelect={onSelectMedia}
            />
          ))}
        </div>
      </div>

      {showFilters && (
        <FiltersDrawer
          draft={draftFilter}
          matchingCount={draftMatchingCount}
          onChange={setDraftFilter}
          onApply={() => {
            onFilterChange(draftFilter);
            setShowFilters(false);
          }}
          onClose={() => setShowFilters(false)}
        />
      )}
    </div>
  );
};
