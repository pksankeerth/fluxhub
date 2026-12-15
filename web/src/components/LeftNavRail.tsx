import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Compass,
  FolderHeart,
  Home,
  Layers,
  Radio,
  Search,
  Settings,
} from 'lucide-react';
import { FloxProfile, NavSection } from '../types';

interface NavEntry {
  id: NavSection;
  label: string;
  renderIcon: (active: boolean) => React.ReactNode;
}

const NAV_ITEMS: NavEntry[] = [
  { id: 'search', label: 'Search', renderIcon: (a) => <Search className={`h-4 w-4 ${a ? 'text-cyan-400' : 'text-slate-300'}`} /> },
  { id: 'home', label: 'Home', renderIcon: (a) => <Home className={`h-4 w-4 ${a ? 'text-cyan-400' : 'text-slate-300'}`} /> },
  { id: 'iptv_vod', label: 'IPTV VOD', renderIcon: (a) => <Radio className={`h-4 w-4 ${a ? 'text-cyan-400' : 'text-slate-300'}`} /> },
  { id: 'my_media', label: 'My Media', renderIcon: (a) => <FolderHeart className={`h-4 w-4 ${a ? 'text-cyan-400' : 'text-slate-300'}`} /> },
  { id: 'discover', label: 'Discover', renderIcon: (a) => <Compass className={`h-4 w-4 ${a ? 'text-cyan-400' : 'text-slate-300'}`} /> },
  { id: 'watchlist', label: 'Watchlist', renderIcon: (a) => <Bookmark className={`h-4 w-4 ${a ? 'text-cyan-400' : 'text-slate-300'}`} /> },
  { id: 'media_hub', label: 'MediaHUB', renderIcon: (a) => <Layers className={`h-4 w-4 ${a ? 'text-cyan-400' : 'text-slate-300'}`} /> },
  { id: 'settings', label: 'Settings', renderIcon: (a) => <Settings className={`h-4 w-4 ${a ? 'text-cyan-400' : 'text-slate-300'}`} /> },
];

interface LeftNavRailProps {
  activeSection: NavSection;
  activeProfile: FloxProfile;
  expanded: boolean;
  onExpandChange: (expanded: boolean) => void;
  onSelect: (section: NavSection) => void;
  onSwitchProfile: () => void;
  onExitRailRight: () => void;
}

export const LeftNavRail: React.FC<LeftNavRailProps> = ({
  activeSection,
  activeProfile,
  expanded,
  onExpandChange,
  onSelect,
  onSwitchProfile,
  onExitRailRight,
}) => {
  const [focusedIndex, setFocusedIndex] = useState<number>(() =>
    Math.max(0, NAV_ITEMS.findIndex((item) => item.id === activeSection))
  );
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    const idx = NAV_ITEMS.findIndex((i) => i.id === activeSection);
    if (idx >= 0) setFocusedIndex(idx);
  }, [activeSection]);

  const handleKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = (idx + 1) % NAV_ITEMS.length;
      setFocusedIndex(next);
      btnRefs.current[next]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = (idx - 1 + NAV_ITEMS.length) % NAV_ITEMS.length;
      setFocusedIndex(prev);
      btnRefs.current[prev]?.focus();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      onExpandChange(false);
      onExitRailRight();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onExpandChange(false);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      onSelect(NAV_ITEMS[idx].id);
    }
  };

  return (
    <aside
      onMouseEnter={() => onExpandChange(true)}
      onMouseLeave={() => onExpandChange(false)}
      onFocus={() => onExpandChange(true)}
      className={`relative z-30 flex h-full shrink-0 flex-col justify-between border-r border-white/10 bg-[#070b14]/85 backdrop-blur-xl transition-all duration-200 ${
        expanded ? 'w-52' : 'w-16'
      }`}
    >
      <div className="flex flex-col gap-1 overflow-y-auto px-2 py-4 no-scrollbar">
        <div className="mb-3 flex items-center gap-2.5 px-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600 text-xs font-black text-slate-950 shadow-lg shadow-cyan-500/20">
            FH
          </div>
          {expanded && (
            <span className="truncate text-sm font-extrabold tracking-wide text-white">
              FluxHub
            </span>
          )}
        </div>

        {NAV_ITEMS.map((item, idx) => {
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              ref={(el) => {
                btnRefs.current[idx] = el;
              }}
              type="button"
              onClick={() => onSelect(item.id)}
              onKeyDown={(e) => handleKeyDown(e, idx)}
              className={`group flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left text-xs font-semibold transition-all outline-none focus:ring-2 focus:ring-cyan-400 ${
                isActive
                  ? 'bg-cyan-400/15 text-white ring-1 ring-cyan-400/40'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
              title={item.label}
            >
              <span className="flex h-5 w-5 shrink-0 items-center justify-center">
                {item.renderIcon(isActive)}
              </span>
              {expanded && <span className="truncate">{item.label}</span>}
            </button>
          );
        })}
      </div>

      {/* Bottom Rail Anchor: Profile -> Switch Profile */}
      <div className="border-t border-white/10 px-2 py-3">
        <button
          type="button"
          onClick={onSwitchProfile}
          title={`Switch Profile (${activeProfile.name})`}
          className="flex w-full items-center gap-2.5 rounded-xl bg-white/5 px-2 py-2 text-left transition hover:bg-white/15 focus:outline-none focus:ring-2 focus:ring-cyan-400"
        >
          <span
            style={{ backgroundColor: activeProfile.avatarColor }}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm shadow"
          >
            {activeProfile.avatarEmoji}
          </span>
          {expanded && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-bold text-white">{activeProfile.name}</p>
              <p className="truncate text-[10px] text-cyan-300">Switch Profile</p>
            </div>
          )}
        </button>
        {expanded && (
          <p className="mt-2 px-2 text-[10px] text-slate-500">FluxHub Web v0.1.8</p>
        )}
      </div>
    </aside>
  );
};
