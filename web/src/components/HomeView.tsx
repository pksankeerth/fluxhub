import React, { useMemo, useState } from 'react';
import { RefreshCw, Sparkles, X } from 'lucide-react';
import { MediaItem, ReleaseNotification } from '../types';
import { PosterShelf } from './PosterShelf';

interface HomeViewProps {
  movies: MediaItem[];
  series: MediaItem[];
  continueWatching: MediaItem[];
  watchlist: MediaItem[];
  watchlistIds: string[];
  releaseBanner: ReleaseNotification | null;
  firstPosterRef: React.Ref<HTMLButtonElement>;
  onDismissBanner: () => void;
  onUpdateAndReload: () => void;
  onLeftAtStart: () => void;
  onToggleWatchlist: (item: MediaItem) => void;
  onRemoveContinueWatching?: (item: MediaItem) => void;
  onClearContinueWatching?: () => void;
  onSelectMedia: (item: MediaItem) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  movies,
  series,
  continueWatching,
  watchlist,
  watchlistIds,
  releaseBanner,
  firstPosterRef,
  onDismissBanner,
  onUpdateAndReload,
  onLeftAtStart,
  onToggleWatchlist,
  onRemoveContinueWatching,
  onClearContinueWatching,
  onSelectMedia,
}) => {
  const [showWhatsNew, setShowWhatsNew] = useState(false);

  const newReleasesMovies = useMemo(
    () => [...movies].sort((a, b) => b.year - a.year || b.rating - a.rating),
    [movies]
  );
  const newReleasesSeries = useMemo(
    () => [...series].sort((a, b) => b.year - a.year || b.rating - a.rating),
    [series]
  );
  const topRatedSeries = useMemo(
    () => [...series].sort((a, b) => b.rating - a.rating || b.votes - a.votes),
    [series]
  );

  return (
    <div className="flex h-full flex-col gap-6 overflow-y-auto px-5 pb-12 pt-5 no-scrollbar">
      {releaseBanner && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-cyan-400/35 bg-gradient-to-r from-cyan-500/15 via-blue-600/15 to-slate-900/80 px-4 py-3 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1 rounded-full bg-cyan-400 px-2.5 py-0.5 text-[11px] font-black text-slate-950">
              <Sparkles className="h-3 w-3" />
              v{releaseBanner.version}
            </span>
            <div>
              <p className="text-xs font-extrabold text-white">{releaseBanner.title}</p>
              <p className="text-[11px] text-slate-300">
                {releaseBanner.highlights[0]}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowWhatsNew(true)}
              className="rounded-full bg-white/15 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-white/25"
            >
              What&apos;s New
            </button>
            <button
              type="button"
              onClick={onUpdateAndReload}
              className="flex items-center gap-1.5 rounded-full bg-cyan-400 px-3.5 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-cyan-300"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Update & Reload</span>
            </button>
            <button
              type="button"
              onClick={onDismissBanner}
              className="rounded-full p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              aria-label="Dismiss update notification"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {continueWatching.length > 0 && (
        <PosterShelf
          title="Continue Watching"
          items={continueWatching}
          watchlistIds={watchlistIds}
          onToggleWatchlist={onToggleWatchlist}
          onRemoveItem={onRemoveContinueWatching}
          onClearAll={onClearContinueWatching}
          firstCardRef={firstPosterRef}
          onLeftAtStart={onLeftAtStart}
          onSelect={onSelectMedia}
        />
      )}

      <PosterShelf
        title="Popular · Movies"
        items={movies}
        watchlistIds={watchlistIds}
        onToggleWatchlist={onToggleWatchlist}
        firstCardRef={continueWatching.length === 0 ? firstPosterRef : undefined}
        onLeftAtStart={onLeftAtStart}
        onSelect={onSelectMedia}
      />

      <PosterShelf
        title="Popular · Series"
        items={series}
        watchlistIds={watchlistIds}
        onToggleWatchlist={onToggleWatchlist}
        onLeftAtStart={onLeftAtStart}
        onSelect={onSelectMedia}
      />

      {newReleasesMovies.length > 0 && (
        <PosterShelf
          title="New Releases · Movies"
          items={newReleasesMovies}
          watchlistIds={watchlistIds}
          onToggleWatchlist={onToggleWatchlist}
          onLeftAtStart={onLeftAtStart}
          onSelect={onSelectMedia}
        />
      )}

      {newReleasesSeries.length > 0 && (
        <PosterShelf
          title="New Releases · Series"
          items={newReleasesSeries}
          watchlistIds={watchlistIds}
          onToggleWatchlist={onToggleWatchlist}
          onLeftAtStart={onLeftAtStart}
          onSelect={onSelectMedia}
        />
      )}

      {topRatedSeries.length > 0 && (
        <PosterShelf
          title="Top Rated · Series"
          items={topRatedSeries}
          watchlistIds={watchlistIds}
          onToggleWatchlist={onToggleWatchlist}
          onLeftAtStart={onLeftAtStart}
          onSelect={onSelectMedia}
        />
      )}

      {watchlist.length > 0 && (
        <PosterShelf
          title="Watchlist"
          items={watchlist}
          watchlistIds={watchlistIds}
          onToggleWatchlist={onToggleWatchlist}
          onLeftAtStart={onLeftAtStart}
          onSelect={onSelectMedia}
        />
      )}

      {showWhatsNew && releaseBanner && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
          <div className="w-full max-w-md rounded-3xl border border-white/15 bg-[#0b1324] p-6 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-cyan-400 px-2.5 py-0.5 text-xs font-black text-slate-950">
                  v{releaseBanner.version}
                </span>
                <h3 className="text-lg font-extrabold text-white">What&apos;s New</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowWhatsNew(false)}
                className="rounded-full bg-white/10 p-1 text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <ul className="mb-5 flex flex-col gap-2 text-xs text-slate-200">
              {releaseBanner.highlights.map((h, i) => (
                <li key={i} className="rounded-xl bg-white/5 px-3 py-2">
                  • {h}
                </li>
              ))}
            </ul>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowWhatsNew(false);
                  onDismissBanner();
                }}
                className="rounded-full bg-white/10 px-4 py-2 text-xs font-bold text-white"
              >
                Close
              </button>
              <button
                type="button"
                onClick={onUpdateAndReload}
                className="rounded-full bg-cyan-400 px-5 py-2 text-xs font-extrabold text-slate-950"
              >
                Update & Reload
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
