import React, { useMemo, useRef, useState } from 'react';
import { Mic, Search, X } from 'lucide-react';
import { MediaItem } from '../types';
import { PosterCard } from './PosterCard';

interface SearchViewProps {
  catalog: MediaItem[];
  onSelectMedia: (item: MediaItem) => void;
}

export const SearchView: React.FC<SearchViewProps> = ({ catalog, onSelectMedia }) => {
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState(false);
  const [typeFilter, setTypeFilter] = useState<'All' | 'Movies' | 'Series'>('All');
  const inputRef = useRef<HTMLInputElement | null>(null);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.filter((item) => {
      if (typeFilter === 'Movies' && item.isSeries) return false;
      if (typeFilter === 'Series' && !item.isSeries) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.genres.some((g) => g.toLowerCase().includes(q)) ||
        String(item.year).includes(q)
      );
    });
  }, [catalog, query, typeFilter]);

  return (
    <div className="flex h-full flex-col gap-4 overflow-hidden px-5 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-white">Search</h1>
          <p className="text-xs text-slate-400">{results.length} matching titles</p>
        </div>

        <div className="flex items-center gap-2">
          {!editing ? (
            <button
              type="button"
              onClick={() => {
                setEditing(true);
                setTimeout(() => inputRef.current?.focus(), 20);
              }}
              className="flex w-72 items-center justify-between rounded-full border border-white/20 bg-white/10 px-4 py-2 text-xs text-slate-300 transition hover:border-cyan-400 focus:border-cyan-400 focus:outline-none"
            >
              <span className="flex items-center gap-2 truncate">
                <Search className="h-4 w-4 text-cyan-400" />
                <span className="truncate">{query || 'Click to search movies & series...'}</span>
              </span>
              <Mic className="h-4 w-4 text-slate-400" />
            </button>
          ) : (
            <div className="flex w-72 items-center gap-2 rounded-full border border-cyan-400 bg-slate-900 px-4 py-1.5">
              <Search className="h-4 w-4 text-cyan-400" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' || e.key === 'Enter') setEditing(false);
                }}
                onBlur={() => setEditing(false)}
                placeholder="Type title, genre, or year..."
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

      <div className="flex gap-2">
        {(['All', 'Movies', 'Series'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setTypeFilter(tab)}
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
          {results.map((item) => (
            <PosterCard
              key={`search-${item.id}`}
              item={item}
              showTypeBadge
              onSelect={onSelectMedia}
            />
          ))}
        </div>
      </div>
    </div>
  );
};
