import React, { useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { MediaItem } from '../types';
import {
  applyMultiDiscoverFilters,
  countActiveDiscoverFilters,
  DEFAULT_MULTI_DISCOVER_FILTER,
  DISCOVER_GENRE_OPTIONS,
  DISCOVER_LANGUAGES,
  DISCOVER_SORTS,
  DISCOVER_SOURCES,
  DISCOVER_TYPES,
  DISCOVER_YEARS,
  MultiDiscoverFilterState,
} from '../services/discoverFilter';
import { PosterCard } from './PosterCard';

interface DiscoverViewProps {
  catalog: MediaItem[];
  watchlistIds: string[];
  filterState: MultiDiscoverFilterState;
  onFilterChange: (next: MultiDiscoverFilterState) => void;
  onToggleWatchlist: (item: MediaItem) => void;
  onSelectMedia: (item: MediaItem) => void;
}

export const DiscoverView: React.FC<DiscoverViewProps> = ({
  catalog,
  watchlistIds,
  filterState,
  onFilterChange,
  onToggleWatchlist,
  onSelectMedia,
}) => {
  const [visibleLimit, setVisibleLimit] = useState(36);

  const filtered = useMemo(
    () => applyMultiDiscoverFilters(catalog, filterState),
    [catalog, filterState]
  );

  const activeCount = useMemo(
    () => countActiveDiscoverFilters(filterState),
    [filterState]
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

        {activeCount > 0 && (
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-cyan-400/20 px-3 py-1 text-xs font-bold text-cyan-300 ring-1 ring-cyan-400/40">
              {activeCount} Active Filter{activeCount > 1 ? 's' : ''}
            </span>
            <button
              type="button"
              onClick={() => {
                onFilterChange(DEFAULT_MULTI_DISCOVER_FILTER);
                setVisibleLimit(36);
              }}
              className="flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-white hover:bg-white/20"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset</span>
            </button>
          </div>
        )}
      </div>

      {/* Single-Row FloxTV Multi-Filter Dropdown Bar */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-white/5 p-2.5 backdrop-blur-md">
        {/* 1. Source */}
        <select
          value={filterState.source}
          onChange={(e) =>
            onFilterChange({
              ...filterState,
              source: e.target.value as MultiDiscoverFilterState['source'],
            })
          }
          aria-label="Source"
          className="rounded-xl border border-white/15 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white outline-none focus:border-cyan-400"
        >
          {DISCOVER_SOURCES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        {/* 2. Type */}
        <select
          value={filterState.type}
          onChange={(e) =>
            onFilterChange({
              ...filterState,
              type: e.target.value as MultiDiscoverFilterState['type'],
            })
          }
          aria-label="Type"
          className="rounded-xl border border-white/15 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white outline-none focus:border-cyan-400"
        >
          {DISCOVER_TYPES.map((t) => (
            <option key={t} value={t}>
              Type: {t}
            </option>
          ))}
        </select>

        {/* 3. Genre */}
        <select
          value={filterState.genre}
          onChange={(e) => onFilterChange({ ...filterState, genre: e.target.value })}
          aria-label="Genre"
          className="rounded-xl border border-white/15 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white outline-none focus:border-cyan-400"
        >
          {DISCOVER_GENRE_OPTIONS.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>

        {/* 4. Language */}
        <select
          value={filterState.language}
          onChange={(e) => onFilterChange({ ...filterState, language: e.target.value })}
          aria-label="Language"
          className="rounded-xl border border-white/15 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white outline-none focus:border-cyan-400"
        >
          {DISCOVER_LANGUAGES.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>

        {/* 5. Year */}
        <select
          value={filterState.year}
          onChange={(e) =>
            onFilterChange({
              ...filterState,
              year: e.target.value as MultiDiscoverFilterState['year'],
            })
          }
          aria-label="Year"
          className="rounded-xl border border-white/15 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white outline-none focus:border-cyan-400"
        >
          {DISCOVER_YEARS.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>

        {/* 6. Sort */}
        <select
          value={filterState.sort}
          onChange={(e) =>
            onFilterChange({
              ...filterState,
              sort: e.target.value as MultiDiscoverFilterState['sort'],
            })
          }
          aria-label="Sort"
          className="rounded-xl border border-white/15 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-cyan-300 outline-none focus:border-cyan-400"
        >
          {DISCOVER_SORTS.map((s) => (
            <option key={s} value={s}>
              Sort: {s}
            </option>
          ))}
        </select>
      </div>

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
