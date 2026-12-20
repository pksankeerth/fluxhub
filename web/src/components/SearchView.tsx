import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Mic, Search, X } from 'lucide-react';
import { MediaItem } from '../types';
import { searchLiveCatalog } from '../services/discoverFilter';
import { PosterCard } from './PosterCard';

interface SearchViewProps {
  catalog: MediaItem[];
  watchlistIds: string[];
  onToggleWatchlist: (item: MediaItem) => void;
  onSelectMedia: (item: MediaItem) => void;
}

type SearchTab = 'All' | 'Movies' | 'Series' | 'Shows' | 'Soaps';

export const SearchView: React.FC<SearchViewProps> = ({
  catalog,
  watchlistIds,
  onToggleWatchlist,
  onSelectMedia,
}) => {
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState(false);
  const [typeFilter, setTypeFilter] = useState<SearchTab>('All');
  const [visibleLimit, setVisibleLimit] = useState(100);
  const [liveResults, setLiveResults] = useState<MediaItem[]>([]);
  const [searchingLive, setSearchingLive] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const openKeyboard = () => {
    const win = window as unknown as {
      FluxHubBridge?: { showSoftKeyboard?: () => void };
      FluxHubAndroid?: { showSoftKeyboard?: () => void };
    };
    (win.FluxHubBridge || win.FluxHubAndroid)?.showSoftKeyboard?.();
  };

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
    }, 320);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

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
      if (typeFilter !== 'All') {
        const ct = item.contentType || (item.isSeries ? 'Series' : 'Movies');
        if (ct !== typeFilter) continue;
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
      const isLiveHit = item.sourceName === 'Cinemeta' || item.sourceName === 'TVMaze' || item.sourceName === 'TMDB';
      if (matchesLocal || isLiveHit) {
        deduped.push(item);
      }
    }
    return deduped;
  }, [catalog, liveResults, query, typeFilter]);

  const paged = results.slice(0, visibleLimit);

  return (
    <div className="flex h-full flex-col gap-4 overflow-hidden px-5 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-white">Search</h1>
          <p className="text-xs text-slate-400">
            {searchingLive
              ? 'Searching movies, series, shows & soaps across all countries...'
              : `Cross-Source Index (${results.length.toLocaleString()} titles) · Live + Local Libraries`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!editing ? (
            <button
              type="button"
              data-initial-focus="true"
              data-focusable="true"
              onClick={() => {
                setEditing(true);
                setTimeout(() => {
                  inputRef.current?.focus();
                  openKeyboard();
                }, 20);
              }}
              className="flex w-72 items-center justify-between rounded-full border border-white/20 bg-white/10 px-4 py-2 text-xs text-slate-300 transition hover:border-cyan-400 focus:border-cyan-400 focus:outline-none"
            >
              <span className="flex items-center gap-2 truncate">
                <Search className="h-4 w-4 text-cyan-400" />
                <span className="truncate">{query || 'Search movies, series, shows, soaps...'}</span>
              </span>
              <Mic className="h-4 w-4 text-slate-400" />
            </button>
          ) : (
            <div className="flex w-72 items-center gap-2 rounded-full border border-cyan-400 bg-slate-900 px-4 py-1.5">
              <Search className="h-4 w-4 text-cyan-400" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setVisibleLimit(100);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' || e.key === 'Enter') setEditing(false);
                }}
                onBlur={() => setEditing(false)}
                placeholder="Type title, source, genre, or year..."
                className="w-full bg-transparent text-xs text-white outline-none"
              />
              {query && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setQuery('')}
                  className="text-slate-400 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {(['All', 'Movies', 'Series', 'Shows', 'Soaps'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => {
              setTypeFilter(tab);
              setVisibleLimit(100);
            }}
            className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
              typeFilter === tab
                ? 'bg-cyan-400 text-slate-950'
                : 'bg-white/10 text-slate-300 hover:bg-white/20'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto pb-10 pt-1 no-scrollbar">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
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

        {visibleLimit < results.length && (
          <div className="mt-6 flex justify-center">
            <button
              type="button"
              onClick={() => setVisibleLimit((v) => v + 100)}
              className="rounded-full bg-cyan-400 px-6 py-2 text-xs font-extrabold text-slate-950 hover:bg-cyan-300"
            >
              Load More ({paged.length.toLocaleString()} / {results.length.toLocaleString()})
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
