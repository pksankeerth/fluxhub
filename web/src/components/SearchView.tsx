import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Delete, Search, Space, Sparkles, X } from 'lucide-react';
import { FloxProfile, MediaItem } from '../types';
import { searchLiveCatalog } from '../services/discoverFilter';
import { filterMediaForProfile } from '../services/profileService';
import { PosterCard } from './PosterCard';

interface SearchViewProps {
  catalog: MediaItem[];
  activeProfile?: FloxProfile | null;
  pinUnlocked?: boolean;
  watchlistIds: string[];
  onToggleWatchlist: (item: MediaItem) => void;
  onSelectMedia: (item: MediaItem) => void;
}

type SearchTab = 'All' | 'Movies' | 'Series' | 'Soap' | 'Shows' | 'Live TV' | 'IPTV VOD';

const SEARCH_TABS: SearchTab[] = [
  'All',
  'Movies',
  'Series',
  'Soap',
  'Shows',
  'Live TV',
  'IPTV VOD',
];

const ABC_KEYS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const NUM_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '&', ':', '.', '?', '!'];

const TRENDING_SEARCHES = [
  'Dune',
  'Spider-Man',
  'Avengers',
  'Stranger Things',
  'Interstellar',
  'Breaking Bad',
  'Oppenheimer',
  'Inception',
  'RRR',
  'Squid Game',
];

export const SearchView: React.FC<SearchViewProps> = ({
  catalog,
  activeProfile = null,
  pinUnlocked = false,
  watchlistIds,
  onToggleWatchlist,
  onSelectMedia,
}) => {
  const [query, setQuery] = useState('');
  const [numericMode, setNumericMode] = useState(false);
  const [typeFilter, setTypeFilter] = useState<SearchTab>('All');
  const [visibleLimit, setVisibleLimit] = useState(100);
  const [liveResults, setLiveResults] = useState<MediaItem[]>([]);
  const [searchingLive, setSearchingLive] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const keypadKeys = numericMode ? NUM_KEYS : ABC_KEYS;

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setLiveResults([]);
      setSearchingLive(false);
      return;
    }
    const controller = new AbortController();
    setSearchingLive(true);
    const timer = window.setTimeout(() => {
      searchLiveCatalog(q, controller.signal)
        .then((items) => {
          if (!controller.signal.aborted) {
            setLiveResults(items);
          }
        })
        .catch(() => undefined)
        .finally(() => {
          if (!controller.signal.aborted) {
            setSearchingLive(false);
          }
        });
    }, 300);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const appendChar = (ch: string) => {
    setQuery((prev) => prev + ch);
    setVisibleLimit(100);
  };

  const handleBackspace = () => {
    setQuery((prev) => prev.slice(0, -1));
    setVisibleLimit(100);
  };

  const handleClear = () => {
    setQuery('');
    setVisibleLimit(100);
  };

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const pool = q.length >= 2 ? [...liveResults, ...catalog] : catalog;
    const seen = new Set<string>();
    const deduped: MediaItem[] = [];

    for (const item of pool) {
      const key = item.imdbId
        ? `imdb:${item.imdbId.toLowerCase()}`
        : item.tmdbId
          ? `tmdb:${item.tmdbId}`
          : `${item.id}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const ct = item.contentType || (item.isSeries ? 'Series' : 'Movies');
      const srcLower = item.sourceName.toLowerCase();

      if (typeFilter === 'Movies' && (item.isSeries || ct === 'Live TV')) continue;
      if (typeFilter === 'Series' && !item.isSeries) continue;
      if (typeFilter === 'Soap' && ct !== 'Soaps') continue;
      if (typeFilter === 'Shows' && ct !== 'Shows') continue;
      if (typeFilter === 'Live TV' && ct !== 'Live TV') continue;
      if (typeFilter === 'IPTV VOD' && !(srcLower.includes('iptv') && ct !== 'Live TV')) {
        continue;
      }

      if (!q) {
        deduped.push(item);
        continue;
      }

      const matchesLocal =
        item.title.toLowerCase().includes(q) ||
        item.sourceName.toLowerCase().includes(q) ||
        item.genres.some((g) => g.toLowerCase().includes(q)) ||
        String(item.year).includes(q);
      const isLiveHit =
        item.sourceName === 'Cinemeta' ||
        item.sourceName === 'TVMaze' ||
        item.sourceName === 'TMDB';
      if (matchesLocal || isLiveHit) {
        deduped.push(item);
      }
    }
    return activeProfile
      ? filterMediaForProfile(deduped, activeProfile, pinUnlocked)
      : deduped;
  }, [catalog, liveResults, query, typeFilter, activeProfile, pinUnlocked]);

  const paged = results.slice(0, visibleLimit);

  return (
    <div className="flex h-full flex-col gap-4 overflow-hidden px-5 pt-4 md:flex-row">
      {/* LEFT COLUMN: Built-in TV Keypad Panel */}
      <aside className="flex w-full shrink-0 flex-col gap-3 rounded-3xl border border-white/10 bg-[#091120]/90 p-4 md:w-[320px] lg:w-[350px]">
        <div className="flex items-center gap-2 rounded-2xl border border-white/15 bg-black/40 px-3.5 py-2.5 focus-within:border-[#00E5FF]">
          <Search className="h-4 w-4 shrink-0 text-[#00E5FF]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setVisibleLimit(100);
            }}
            placeholder="Search movies, series, IPTV..."
            data-focusable="true"
            className="w-full bg-transparent text-sm font-semibold text-white outline-none placeholder:text-slate-500"
          />
          {query && (
            <button
              type="button"
              tabIndex={0}
              data-focusable="true"
              onClick={handleClear}
              aria-label="Clear search"
              className="rounded-full p-1 text-slate-400 hover:text-white focus:ring-2 focus:ring-[#00E5FF]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Action Row: Space, Backspace, Clear, 123 Toggle */}
        <div className="grid grid-cols-4 gap-2">
          <button
            type="button"
            tabIndex={0}
            data-focusable="true"
            onClick={() => appendChar(' ')}
            className="flex items-center justify-center gap-1 rounded-xl border border-white/10 bg-white/10 py-2 text-xs font-bold text-white outline-none transition hover:bg-white/20 focus:border-[#00E5FF] focus:bg-[#00E5FF]/20 focus:ring-2 focus:ring-[#00E5FF]"
          >
            <Space className="h-3.5 w-3.5" />
            <span>Space</span>
          </button>

          <button
            type="button"
            tabIndex={0}
            data-focusable="true"
            onClick={handleBackspace}
            aria-label="Backspace"
            className="flex items-center justify-center rounded-xl border border-white/10 bg-white/10 py-2 text-xs font-bold text-white outline-none transition hover:bg-white/20 focus:border-[#00E5FF] focus:bg-[#00E5FF]/20 focus:ring-2 focus:ring-[#00E5FF]"
          >
            <Delete className="h-4 w-4" />
          </button>

          <button
            type="button"
            tabIndex={0}
            data-focusable="true"
            onClick={handleClear}
            className="rounded-xl border border-white/10 bg-white/10 py-2 text-xs font-bold text-slate-200 outline-none transition hover:bg-rose-500/20 hover:text-rose-200 focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]"
          >
            Clear
          </button>

          <button
            type="button"
            tabIndex={0}
            data-focusable="true"
            onClick={() => setNumericMode((m) => !m)}
            className={`rounded-xl border py-2 text-xs font-extrabold outline-none transition focus:ring-2 focus:ring-[#00E5FF] ${
              numericMode
                ? 'border-[#00E5FF] bg-[#00E5FF] text-slate-950'
                : 'border-white/10 bg-white/10 text-cyan-300 hover:bg-white/20'
            }`}
          >
            {numericMode ? 'ABC' : '123'}
          </button>
        </div>

        {/* 6-Column Circular Keypad Grid */}
        <div className="grid grid-cols-6 gap-2 pt-1">
          {keypadKeys.map((keyChar, idx) => (
            <button
              key={keyChar}
              type="button"
              tabIndex={0}
              data-initial-focus={idx === 0 ? 'true' : undefined}
              data-focusable="true"
              onClick={() => appendChar(keyChar)}
              className="flex aspect-square items-center justify-center rounded-full border border-white/10 bg-white/[0.07] text-sm font-extrabold text-white outline-none transition hover:border-[#00E5FF]/60 hover:bg-white/15 focus:scale-105 focus:border-[#00E5FF] focus:bg-[#00E5FF] focus:text-slate-950 focus:ring-2 focus:ring-[#00E5FF]"
            >
              {keyChar}
            </button>
          ))}
        </div>
      </aside>

      {/* RIGHT COLUMN: Filter Pills, Trending Searches & Live Results */}
      <section className="flex min-w-0 flex-1 flex-col gap-4 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-2xl font-extrabold text-white">Search</h1>
            <p className="text-xs text-slate-400">
              {searchingLive
                ? 'Searching movies, series, shows & soaps across all countries...'
                : `Cross-Source Index (${results.length.toLocaleString()} titles) · Live + Local Libraries`}
            </p>
          </div>
        </div>

        {/* Horizontal Filter Pills */}
        <div className="flex flex-wrap gap-2">
          {SEARCH_TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              tabIndex={0}
              data-focusable="true"
              onClick={() => {
                setTypeFilter(tab);
                setVisibleLimit(100);
              }}
              className={`rounded-full px-4 py-1.5 text-xs font-bold outline-none transition focus:ring-2 focus:ring-[#00E5FF] ${
                typeFilter === tab
                  ? 'bg-[#00E5FF] text-slate-950'
                  : 'bg-white/10 text-slate-300 hover:bg-white/20'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto pb-10 pt-1 no-scrollbar">
          {/* Trending Searches when query is empty */}
          {query.trim() === '' && (
            <div className="mb-5 flex flex-col gap-2.5 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#00E5FF]" />
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
                  Trending Searches
                </h2>
              </div>
              <div className="flex flex-wrap gap-2">
                {TRENDING_SEARCHES.map((term) => (
                  <button
                    key={term}
                    type="button"
                    tabIndex={0}
                    data-focusable="true"
                    onClick={() => {
                      setQuery(term);
                      setVisibleLimit(100);
                    }}
                    className="rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-xs font-bold text-slate-200 outline-none transition hover:border-[#00E5FF] hover:bg-[#00E5FF]/15 hover:text-white focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Results Grid */}
          {paged.length === 0 && !searchingLive ? (
            <div className="rounded-2xl border border-white/10 bg-white/5 p-6 text-center text-xs text-slate-400">
              {query.trim().length >= 2
                ? `No matches found for "${query.trim()}" in ${typeFilter}. Try switching to All.`
                : 'Type on the keypad or select a Trending Search chip above.'}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-5">
              {paged.map((item) => (
                <div key={`search-${item.id}`} className="flex flex-col gap-1">
                  <PosterCard
                    item={item}
                    showTypeBadge
                    inWatchlist={watchlistIds.includes(item.id)}
                    onToggleWatchlist={onToggleWatchlist}
                    onSelect={onSelectMedia}
                  />
                  <span className="w-fit rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-bold text-cyan-300">
                    {item.sourceName}
                  </span>
                </div>
              ))}
            </div>
          )}

          {visibleLimit < results.length && (
            <div className="mt-6 flex justify-center">
              <button
                type="button"
                tabIndex={0}
                data-focusable="true"
                onClick={() => setVisibleLimit((v) => v + 100)}
                className="rounded-full bg-[#00E5FF] px-6 py-2 text-xs font-extrabold text-slate-950 outline-none hover:bg-cyan-300 focus:ring-2 focus:ring-[#00E5FF]"
              >
                Load More ({paged.length.toLocaleString()} / {results.length.toLocaleString()})
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
