import React from 'react';
import { RotateCcw } from 'lucide-react';
import {
  countActiveDiscoverFilters,
  DEFAULT_MULTI_DISCOVER_FILTER,
  DISCOVER_LANGUAGES,
  DISCOVER_SORTS,
  DISCOVER_SOURCES,
  DISCOVER_TYPES,
  DISCOVER_YEARS,
  getDiscoverGenreOptions,
  MultiDiscoverFilterState,
} from '../services/discoverFilter';

interface CompactFilterBarProps {
  filterState: MultiDiscoverFilterState;
  onFilterChange: (next: MultiDiscoverFilterState) => void;
  showSource?: boolean;
  allowAdultGenres?: boolean;
  onReset?: () => void;
}

export const CompactFilterBar: React.FC<CompactFilterBarProps> = ({
  filterState,
  onFilterChange,
  showSource = false,
  allowAdultGenres = false,
  onReset,
}) => {
  const genreOptions = getDiscoverGenreOptions(allowAdultGenres);
  const activeCount = countActiveDiscoverFilters(filterState, showSource);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/5 p-2.5 backdrop-blur-md">
      <div className="flex flex-wrap items-center gap-2">
        {showSource && (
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
        )}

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

        <select
          value={genreOptions.includes(filterState.genre) ? filterState.genre : 'All Genres'}
          onChange={(e) => onFilterChange({ ...filterState, genre: e.target.value })}
          aria-label="Genre"
          className="rounded-xl border border-white/15 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white outline-none focus:border-cyan-400"
        >
          {genreOptions.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>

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

      {activeCount > 0 && (
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-cyan-400/20 px-2.5 py-1 text-[11px] font-bold text-cyan-300 ring-1 ring-cyan-400/40">
            {activeCount} Active
          </span>
          <button
            type="button"
            onClick={() => {
              onFilterChange(DEFAULT_MULTI_DISCOVER_FILTER);
              onReset?.();
            }}
            className="flex items-center gap-1 rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold text-white hover:bg-white/20"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Reset</span>
          </button>
        </div>
      )}
    </div>
  );
};
