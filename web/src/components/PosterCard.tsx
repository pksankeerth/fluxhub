import React, { useState } from 'react';
import { Bookmark, X } from 'lucide-react';
import { MediaItem } from '../types';
import { normalizePosterUrl } from '../services/catalogService';

interface PosterCardProps {
  item: MediaItem;
  showTypeBadge?: boolean;
  inWatchlist?: boolean;
  onToggleWatchlist?: (item: MediaItem) => void;
  onRemove?: (item: MediaItem) => void;
  onSelect: (item: MediaItem) => void;
  buttonRef?: React.Ref<HTMLButtonElement>;
  onKeyDown?: (e: React.KeyboardEvent<HTMLButtonElement>) => void;
}

export const PosterCard: React.FC<PosterCardProps> = React.memo(({
  item,
  showTypeBadge = false,
  inWatchlist = false,
  onToggleWatchlist,
  onRemove,
  onSelect,
  buttonRef,
  onKeyDown,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const resolvedUrl = normalizePosterUrl(item.posterUrl, item.backdropUrl, item.imdbId);

  return (
    <div className="group relative flex w-36 shrink-0 flex-col">
      <button
        ref={buttonRef}
        type="button"
        data-focusable="true"
        onClick={() => onSelect(item)}
        onKeyDown={onKeyDown}
        className="flex w-full flex-col text-left outline-none transition-transform duration-150 group-hover:scale-[1.06] focus:scale-[1.03] focus:ring-2 focus:ring-cyan-400 rounded-2xl"
      >
        <div className="relative aspect-[2/3] w-full overflow-hidden rounded-2xl border border-white/15 bg-gradient-to-br from-slate-800 via-slate-900 to-slate-950 shadow-lg group-hover:border-cyan-400 group-focus:border-2 group-focus:border-cyan-400 group-focus:shadow-cyan-500/25">
          {/* Styled fallback poster card always rendered underneath */}
          <div
            className={`flex h-full w-full flex-col justify-between p-2.5 transition-opacity ${
              imgLoaded && !imgFailed ? 'opacity-0' : 'opacity-100'
            }`}
          >
            <span className="w-fit rounded-md bg-cyan-400/20 px-1.5 py-0.5 text-[9px] font-extrabold tracking-wider text-cyan-300">
              {item.isSeries ? 'SERIES' : 'MOVIE'}
            </span>
            <div>
              <p className="line-clamp-3 text-xs font-bold leading-snug text-white">{item.title}</p>
              <p className="mt-0.5 text-[10px] text-slate-400">{item.year}</p>
            </div>
          </div>

          {resolvedUrl && !imgFailed && (
            <img
              src={resolvedUrl}
              alt={item.title}
              loading="lazy"
              decoding="async"
              onLoad={() => setImgLoaded(true)}
              onError={() => setImgFailed(true)}
              className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-200 ${
                imgLoaded ? 'opacity-100' : 'opacity-0'
              }`}
            />
          )}

          {showTypeBadge && imgLoaded && !imgFailed && (
            <span className="absolute left-2 top-2 rounded-md bg-black/75 px-1.5 py-0.5 text-[9px] font-extrabold tracking-wider text-cyan-300 backdrop-blur-sm">
              {item.isSeries ? 'SERIES' : 'MOVIE'}
            </span>
          )}
        </div>

        <p className="mt-2 w-full truncate text-xs font-semibold text-slate-200 group-hover:text-white group-focus:text-white">
          {item.title}
        </p>
        <p className="text-[10px] text-slate-400">
          {item.year} · ★ {item.rating.toFixed(1)}
        </p>
      </button>

      {/* Top-Right Remove (Continue Watching) & Watchlist Bookmark Icons */}
      {onRemove && !item.isCollection && (
        <button
          type="button"
          data-focusable="true"
          onClick={(e) => {
            e.stopPropagation();
            onRemove(item);
          }}
          title="Remove from Continue Watching"
          aria-label={`Remove ${item.title} from Continue Watching`}
          className="absolute right-2 top-2 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-black/75 text-white opacity-0 shadow-md backdrop-blur-md transition-all hover:bg-rose-500 hover:text-white group-hover:opacity-100 focus:opacity-100 focus:ring-2 focus:ring-cyan-400"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
      {onToggleWatchlist && !item.isCollection && (
        <button
          type="button"
          data-focusable="true"
          onClick={(e) => {
            e.stopPropagation();
            onToggleWatchlist(item);
          }}
          title={inWatchlist ? 'Remove from Watchlist' : 'Add to Watchlist'}
          aria-label={inWatchlist ? 'Remove from Watchlist' : 'Add to Watchlist'}
          className={`absolute top-2 z-10 flex h-7 w-7 items-center justify-center rounded-full shadow-md backdrop-blur-md transition-all ${
            onRemove ? 'right-10' : 'right-2'
          } ${
            inWatchlist
              ? 'bg-cyan-400 text-slate-950 opacity-100'
              : 'bg-black/70 text-white opacity-0 hover:bg-cyan-400 hover:text-slate-950 group-hover:opacity-100 focus:opacity-100'
          }`}
        >
          <Bookmark className={`h-3.5 w-3.5 ${inWatchlist ? 'fill-slate-950' : ''}`} />
        </button>
      )}
    </div>
  );
});
