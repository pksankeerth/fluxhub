import React from 'react';
import { SlidersHorizontal, X } from 'lucide-react';
import { DiscoverFilterState, GenreFilterMode } from '../types';
import { DISCOVER_GENRES } from '../services/discoverFilter';

interface FiltersDrawerProps {
  draft: DiscoverFilterState;
  matchingCount: number;
  onChange: (next: DiscoverFilterState) => void;
  onApply: () => void;
  onClose: () => void;
}

const TYPES: DiscoverFilterState['typeFilter'][] = ['All', 'Movies', 'TV Shows', 'Shorts'];
const YEARS: DiscoverFilterState['yearFilter'][] = [
  'This year',
  '2020s',
  '2010s',
  '2000s',
  '1990s',
  'Older',
];

export const FiltersDrawer: React.FC<FiltersDrawerProps> = ({
  draft,
  matchingCount,
  onChange,
  onApply,
  onClose,
}) => {
  const toggleGenre = (genre: string) => {
    const inc = new Set(draft.includedGenres);
    const exc = new Set(draft.excludedGenres);

    if (inc.has(genre)) {
      inc.delete(genre);
      exc.add(genre);
    } else if (exc.has(genre)) {
      exc.delete(genre);
    } else {
      inc.add(genre);
    }

    onChange({
      ...draft,
      includedGenres: Array.from(inc),
      excludedGenres: Array.from(exc),
    });
  };

  const setGenreMode = (mode: GenreFilterMode) => {
    onChange({ ...draft, genreMode: mode });
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/60 backdrop-blur-sm">
      <div className="flex h-full w-full max-w-lg flex-col justify-between border-l border-white/15 bg-[#091122]/95 p-6 shadow-2xl">
        <div className="flex flex-col gap-5 overflow-y-auto pr-1 no-scrollbar">
          {/* Header */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <SlidersHorizontal className="h-5 w-5 text-cyan-400" />
              <h2 className="text-lg font-extrabold text-white">Filters</h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-slate-200 hover:bg-white/20"
              aria-label="Close Filters"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Type Segmented Bar */}
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">Type</p>
            <div className="grid grid-cols-4 gap-2 rounded-xl bg-white/5 p-1">
              {TYPES.map((t) => {
                const active = draft.typeFilter === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => onChange({ ...draft, typeFilter: t })}
                    className={`rounded-lg py-1.5 text-xs font-bold transition ${
                      active ? 'bg-cyan-400 text-slate-950' : 'text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    {t}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Genres + Boolean Mode */}
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Genres</p>
              <div className="flex gap-1">
                {(
                  [
                    ['any', '✓ Any (OR)'],
                    ['and', 'Must have (AND)'],
                    ['exclude', '− Exclude (NOT)'],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setGenreMode(mode)}
                    className={`rounded-full px-2.5 py-1 text-[10px] font-bold transition ${
                      draft.genreMode === mode
                        ? 'bg-cyan-400/20 text-cyan-300 ring-1 ring-cyan-400'
                        : 'bg-white/5 text-slate-400 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {DISCOVER_GENRES.map((genre) => {
                const isInc = draft.includedGenres.includes(genre);
                const isExc = draft.excludedGenres.includes(genre);
                return (
                  <button
                    key={genre}
                    type="button"
                    onClick={() => toggleGenre(genre)}
                    className={`truncate rounded-lg px-2 py-1.5 text-xs font-semibold transition ${
                      isInc
                        ? 'bg-cyan-400/25 text-cyan-200 ring-1 ring-cyan-400'
                        : isExc
                        ? 'bg-rose-500/25 text-rose-200 ring-1 ring-rose-400'
                        : 'bg-white/5 text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    {isInc ? `✓ ${genre}` : isExc ? `− ${genre}` : genre}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Release Year */}
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">Release year</p>
            <div className="flex flex-wrap gap-2">
              {YEARS.map((yr) => {
                const active = draft.yearFilter === yr;
                return (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => onChange({ ...draft, yearFilter: active ? 'All' : yr })}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'bg-cyan-400 text-slate-950'
                        : 'bg-white/10 text-slate-300 hover:bg-white/20'
                    }`}
                  >
                    {yr}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Bottom CTA */}
        <div className="mt-4 flex items-center gap-3 border-t border-white/10 pt-4">
          <button
            type="button"
            onClick={() =>
              onChange({
                ...draft,
                typeFilter: 'All',
                includedGenres: [],
                excludedGenres: [],
                yearFilter: 'All',
              })
            }
            className="rounded-full bg-white/10 px-4 py-2.5 text-xs font-bold text-slate-200 hover:bg-white/20"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={onApply}
            className="flex-1 rounded-full bg-white py-2.5 text-sm font-extrabold text-slate-950 shadow-lg hover:bg-cyan-300"
          >
            Show {matchingCount.toLocaleString()} titles
          </button>
        </div>
      </div>
    </div>
  );
};
