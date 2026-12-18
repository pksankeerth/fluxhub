import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff, Key, RotateCcw, Zap } from 'lucide-react';
import {
  BuiltInSourceEntry,
  clearLocalFebBoxToken,
  loadBuiltInSources,
  loadLocalFebBoxToken,
  loadParallelGatherMode,
  resetBuiltInSources,
  saveBuiltInSources,
  saveLocalFebBoxToken,
  saveParallelGatherMode,
} from '../services/sourcesRegistry';

export const BuiltInSourcesManager: React.FC = () => {
  const [sources, setSources] = useState<BuiltInSourceEntry[]>(() => loadBuiltInSources());
  const [parallelGather, setParallelGather] = useState<boolean>(() => loadParallelGatherMode());
  const [febboxToken, setFebboxToken] = useState<string>(() => loadLocalFebBoxToken());
  const [showToken, setShowToken] = useState(false);
  const [tokenFeedback, setTokenFeedback] = useState<string | null>(null);
  const [searchFilter, setSearchFilter] = useState('');

  const enabledCount = sources.filter((s) => s.enabled).length;

  const moveSource = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= sources.length) return;
    const next = [...sources];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setSources(next);
    saveBuiltInSources(next);
  };

  const toggleSource = (id: string) => {
    const next = sources.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s));
    setSources(next);
    saveBuiltInSources(next);
  };

  const handleResetOrder = () => {
    const defaults = resetBuiltInSources();
    setSources(defaults);
    setSearchFilter('');
  };

  const filteredWithIndex = sources
    .map((src, idx) => ({ src, idx }))
    .filter(({ src }) =>
      !searchFilter.trim()
        ? true
        : src.name.toLowerCase().includes(searchFilter.trim().toLowerCase()) ||
          src.tier.toLowerCase().includes(searchFilter.trim().toLowerCase())
    );

  return (
    <div className="flex flex-col gap-5">
      {/* 5-Second Parallel Gather Mode Card */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#00E5FF]/25 bg-[#00E5FF]/10 p-4">
        <div className="flex items-center gap-3">
          <Zap className="h-5 w-5 text-[#00E5FF]" />
          <div>
            <p className="text-sm font-extrabold text-white">5-Second Parallel Gather Mode</p>
            <p className="text-[11px] text-slate-300">
              Query enabled sources concurrently with a strict 5-second timeout cap for faster stream discovery.
            </p>
          </div>
        </div>
        <button
          type="button"
          tabIndex={0}
          data-focusable="true"
          onClick={() => {
            const next = !parallelGather;
            setParallelGather(next);
            saveParallelGatherMode(next);
          }}
          className={`rounded-full px-4 py-1.5 text-xs font-extrabold outline-none transition focus:ring-2 focus:ring-[#00E5FF] ${
            parallelGather
              ? 'bg-[#00E5FF] text-slate-950'
              : 'bg-white/15 text-slate-200 hover:bg-white/25'
          }`}
        >
          {parallelGather ? 'Enabled (5s Cap)' : 'Disabled'}
        </button>
      </div>

      {/* Local-Only Optional FebBox Token Card */}
      <div className="flex flex-col gap-2.5 rounded-2xl border border-white/10 bg-white/5 p-4">
        <div className="flex items-center gap-2">
          <Key className="h-4 w-4 text-[#00E5FF]" />
          <h3 className="text-sm font-extrabold text-white">Optional FebBox Token (Local-Only)</h3>
        </div>
        <p className="text-[11px] text-slate-400">
          Stored strictly on this device in local storage. Never synced to external analytics or public repositories.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[240px] flex-1">
            <input
              type={showToken ? 'text' : 'password'}
              value={febboxToken}
              onChange={(e) => setFebboxToken(e.target.value)}
              data-focusable="true"
              placeholder="Paste optional FebBox UI token..."
              className="w-full rounded-xl border border-white/15 bg-black/30 px-3 py-2 pr-9 text-xs text-white outline-none focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]"
            />
            <button
              type="button"
              tabIndex={0}
              data-focusable="true"
              onClick={() => setShowToken((s) => !s)}
              aria-label={showToken ? 'Hide token' : 'Show token'}
              className="absolute right-2.5 top-2 text-slate-400 hover:text-white"
            >
              {showToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <button
            type="button"
            tabIndex={0}
            data-focusable="true"
            onClick={() => {
              saveLocalFebBoxToken(febboxToken);
              setTokenFeedback(febboxToken.trim() ? 'Saved locally on device.' : 'Token cleared.');
              window.setTimeout(() => setTokenFeedback(null), 2500);
            }}
            className="rounded-full bg-[#00E5FF] px-4 py-2 text-xs font-extrabold text-slate-950 hover:opacity-90 focus:ring-2 focus:ring-[#00E5FF]"
          >
            Save
          </button>
          <button
            type="button"
            tabIndex={0}
            data-focusable="true"
            onClick={() => {
              setFebboxToken('');
              clearLocalFebBoxToken();
              setTokenFeedback('Cleared local FebBox token.');
              window.setTimeout(() => setTokenFeedback(null), 2500);
            }}
            className="rounded-full bg-white/10 px-4 py-2 text-xs font-bold text-slate-200 hover:bg-white/20 focus:ring-2 focus:ring-[#00E5FF]"
          >
            Clear
          </button>
        </div>
        {tokenFeedback && (
          <p className="text-[11px] font-semibold text-emerald-300">{tokenFeedback}</p>
        )}
      </div>

      {/* Built-in Sources Manager (1-70) */}
      <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/5 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-white">
              Built-in Sources (1–70) · {enabledCount}/70 Active
            </h3>
            <p className="text-[11px] text-slate-400">
              Reorder priority with ↑ / ↓ or toggle individual resolvers on or off.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              data-focusable="true"
              placeholder="Filter sources..."
              className="w-40 rounded-xl border border-white/15 bg-black/30 px-3 py-1.5 text-xs text-white outline-none focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]"
            />
            <button
              type="button"
              tabIndex={0}
              data-focusable="true"
              onClick={handleResetOrder}
              className="flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-white/20 focus:ring-2 focus:ring-[#00E5FF]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Default order</span>
            </button>
          </div>
        </div>

        <div className="flex max-h-80 flex-col gap-1.5 overflow-y-auto pr-1 no-scrollbar">
          {filteredWithIndex.map(({ src, idx }) => (
            <div
              key={src.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/25 px-3 py-2"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="w-7 shrink-0 text-center font-mono text-[11px] font-bold text-slate-400">
                  #{idx + 1}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-white">{src.name}</p>
                  <p className="text-[10px] text-slate-400">{src.tier}</p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  tabIndex={0}
                  data-focusable="true"
                  disabled={idx === 0}
                  onClick={() => moveSource(idx, -1)}
                  aria-label={`Move ${src.name} up`}
                  className="rounded-lg bg-white/10 p-1.5 text-slate-200 hover:bg-white/20 focus:ring-2 focus:ring-[#00E5FF] disabled:opacity-30"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  tabIndex={0}
                  data-focusable="true"
                  disabled={idx === sources.length - 1}
                  onClick={() => moveSource(idx, 1)}
                  aria-label={`Move ${src.name} down`}
                  className="rounded-lg bg-white/10 p-1.5 text-slate-200 hover:bg-white/20 focus:ring-2 focus:ring-[#00E5FF] disabled:opacity-30"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  tabIndex={0}
                  data-focusable="true"
                  onClick={() => toggleSource(src.id)}
                  className={`ml-1 rounded-full px-3 py-1 text-[11px] font-extrabold outline-none transition focus:ring-2 focus:ring-[#00E5FF] ${
                    src.enabled
                      ? 'bg-emerald-500/25 text-emerald-300 ring-1 ring-emerald-400/50'
                      : 'bg-white/10 text-slate-400'
                  }`}
                >
                  {src.enabled ? 'On' : 'Off'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
