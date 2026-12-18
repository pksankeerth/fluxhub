import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, RotateCcw } from 'lucide-react';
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

interface FilterDropdownPillProps {
  label: string;
  value: string;
  options: string[];
  accent?: boolean;
  onSelect: (val: string) => void;
}

const FilterDropdownPill: React.FC<FilterDropdownPillProps> = ({
  label,
  value,
  options,
  accent = false,
  onSelect,
}) => {
  const [open, setOpen] = useState(false);
  const [anchorPos, setAnchorPos] = useState<{ top: number; left: number }>({ top: 120, left: 80 });
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const openDropdown = () => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect) {
      const top = Math.min(window.innerHeight - 280, rect.bottom + 6);
      const left = Math.min(window.innerWidth - 236, Math.max(12, rect.left));
      setAnchorPos({ top: Math.max(12, top), left });
    }
    setOpen((o) => !o);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        setTimeout(() => triggerRef.current?.focus(), 20);
      }
    };
    window.addEventListener('keydown', onKey);
    const t = window.setTimeout(() => {
      const selected = document.querySelector<HTMLElement>('[data-filter-popover="true"] [data-selected="true"]');
      const first = document.querySelector<HTMLElement>('[data-filter-popover="true"] button');
      (selected || first)?.focus();
    }, 30);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.clearTimeout(t);
    };
  }, [open]);

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        tabIndex={0}
        data-focusable="true"
        aria-label={label}
        aria-expanded={open}
        onClick={openDropdown}
        className={`flex items-center gap-1.5 rounded-xl border border-white/15 bg-slate-900 px-3 py-1.5 text-xs font-semibold outline-none transition hover:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF] ${
          accent ? 'text-[#00E5FF]' : 'text-white'
        }`}
      >
        <span>{value}</span>
        <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
      </button>

      {open &&
        createPortal(
          <div
            data-modal-root="true"
            data-filter-popover="true"
            className="fixed inset-0 z-[9999] bg-black/40"
            onClick={() => {
              setOpen(false);
              setTimeout(() => triggerRef.current?.focus(), 20);
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{ top: `${anchorPos.top}px`, left: `${anchorPos.left}px` }}
              className="fixed flex max-h-[65vh] w-56 flex-col gap-1 overflow-y-auto rounded-2xl border border-white/20 bg-[#0b1324] p-2.5 shadow-2xl no-scrollbar"
            >
              <p className="mb-1 px-2 text-[10px] font-extrabold uppercase tracking-wider text-[#00E5FF]">
                {label}
              </p>
              {options.map((opt) => {
                const isSelected = opt === value || value === `Type: ${opt}` || value === `Sort: ${opt}`;
                return (
                  <button
                    key={opt}
                    type="button"
                    tabIndex={0}
                    data-focusable="true"
                    data-selected={isSelected ? 'true' : undefined}
                    onClick={() => {
                      onSelect(opt);
                      setOpen(false);
                      setTimeout(() => triggerRef.current?.focus(), 20);
                    }}
                    className={`flex w-full items-center justify-between rounded-xl px-3 py-1.5 text-left text-xs font-semibold outline-none transition focus:ring-2 focus:ring-[#00E5FF] ${
                      isSelected
                        ? 'bg-[#00E5FF] text-slate-950'
                        : 'bg-white/5 text-slate-200 hover:bg-white/15'
                    }`}
                  >
                    <span>{opt}</span>
                    {isSelected && <span className="text-[10px] font-black">✓</span>}
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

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
          <FilterDropdownPill
            label="Source"
            value={filterState.source}
            options={DISCOVER_SOURCES}
            onSelect={(val) =>
              onFilterChange({
                ...filterState,
                source: val as MultiDiscoverFilterState['source'],
              })
            }
          />
        )}

        <FilterDropdownPill
          label="Type"
          value={filterState.type === 'All' ? 'Type: All' : filterState.type}
          options={DISCOVER_TYPES}
          onSelect={(val) =>
            onFilterChange({
              ...filterState,
              type: val as MultiDiscoverFilterState['type'],
            })
          }
        />

        <FilterDropdownPill
          label="Genre"
          value={genreOptions.includes(filterState.genre) ? filterState.genre : 'All Genres'}
          options={genreOptions}
          onSelect={(val) => onFilterChange({ ...filterState, genre: val })}
        />

        <FilterDropdownPill
          label="Language"
          value={filterState.language}
          options={DISCOVER_LANGUAGES}
          onSelect={(val) => onFilterChange({ ...filterState, language: val })}
        />

        <FilterDropdownPill
          label="Year"
          value={filterState.year}
          options={DISCOVER_YEARS}
          onSelect={(val) =>
            onFilterChange({
              ...filterState,
              year: val as MultiDiscoverFilterState['year'],
            })
          }
        />

        <FilterDropdownPill
          label="Sort"
          value={`Sort: ${filterState.sort}`}
          options={DISCOVER_SORTS}
          accent
          onSelect={(val) =>
            onFilterChange({
              ...filterState,
              sort: val as MultiDiscoverFilterState['sort'],
            })
          }
        />
      </div>

      {activeCount > 0 && (
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-cyan-400/20 px-2.5 py-1 text-[11px] font-bold text-cyan-300 ring-1 ring-cyan-400/40">
            {activeCount} Active
          </span>
          <button
            type="button"
            tabIndex={0}
            data-focusable="true"
            onClick={() => {
              onFilterChange(DEFAULT_MULTI_DISCOVER_FILTER);
              onReset?.();
            }}
            className="flex items-center gap-1 rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold text-white hover:bg-white/20 focus:ring-2 focus:ring-cyan-400"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Reset</span>
          </button>
        </div>
      )}
    </div>
  );
};
