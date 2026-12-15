import React, { useEffect, useState } from 'react';
import { FolderHeart, Layers, Puzzle, Key } from 'lucide-react';
import { DebridConfig, DebridServiceId, MediaItem, ServerConnection, ServerType, StremioAddonConfig } from '../types';
import { fetchPersonalServerLibrary } from '../services/streamResolver';
import { BringYourOwnLibraryHero, ServerLoginModal } from './LibraryViews';
import { PosterShelf } from './PosterShelf';

export const MyMediaView: React.FC<{
  servers: Record<ServerType, ServerConnection>;
  catalog: MediaItem[];
  onSaveServer: (conn: ServerConnection) => void;
  onSelectMedia: (item: MediaItem) => void;
}> = ({ servers, catalog, onSaveServer, onSelectMedia }) => {
  const [modalTarget, setModalTarget] = useState<ServerType | null>(null);
  const [libraryItems, setLibraryItems] = useState<MediaItem[]>([]);

  useEffect(() => {
    const load = async () => {
      const results = await Promise.all([
        fetchPersonalServerLibrary(servers.jellyfin),
        fetchPersonalServerLibrary(servers.emby),
      ]);
      setLibraryItems(results.flat());
    };
    load();
  }, [servers.jellyfin, servers.emby]);

  const anyConnected = Object.values(servers).some((s) => s.connected);
  const items = libraryItems.length > 0 ? libraryItems : catalog;

  return (
    <div className="flex h-full flex-col gap-6 overflow-y-auto px-5 pb-12 pt-5 no-scrollbar">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <FolderHeart className="h-6 w-6 text-cyan-400" />
          <div>
            <h1 className="text-2xl font-extrabold text-white">My Media</h1>
            <p className="text-xs text-slate-400">
              Emby, Jellyfin, Silo & WebDAV personal libraries
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setModalTarget('webdav')}
          className="rounded-full bg-white/10 px-4 py-1.5 text-xs font-bold text-white hover:bg-white/20"
        >
          {servers.webdav.connected ? 'WebDAV Connected' : 'Connect WebDAV'}
        </button>
      </div>

      <BringYourOwnLibraryHero servers={servers} onOpenModal={(t) => setModalTarget(t)} />

      {anyConnected && (
        <>
          <PosterShelf
            title="My Media · Movies"
            items={items.filter((i) => !i.isSeries)}
            onSelect={onSelectMedia}
          />
          <PosterShelf
            title="My Media · Series"
            items={items.filter((i) => i.isSeries)}
            onSelect={onSelectMedia}
          />
        </>
      )}

      {modalTarget && (
        <ServerLoginModal
          serverType={modalTarget}
          initial={servers[modalTarget]}
          onSave={onSaveServer}
          onClose={() => setModalTarget(null)}
        />
      )}
    </div>
  );
};

export const MediaHubView: React.FC<{
  stremioAddons: StremioAddonConfig[];
  debridConfigs: Record<DebridServiceId, DebridConfig>;
  onOpenSettingsTab: (tab: 'stremio' | 'debrid' | 'byol') => void;
}> = ({ stremioAddons, debridConfigs, onOpenSettingsTab }) => {
  const activeAddons = stremioAddons.filter((a) => a.enabled);
  const activeDebrid = Object.values(debridConfigs).filter((d) => d.enabled && d.apiKey);

  return (
    <div className="flex h-full flex-col gap-6 overflow-y-auto px-5 pb-12 pt-5 no-scrollbar">
      <div className="flex items-center gap-3">
        <Layers className="h-6 w-6 text-cyan-400" />
        <div>
          <h1 className="text-2xl font-extrabold text-white">MediaHUB</h1>
          <p className="text-xs text-slate-400">
            Built-In 52-Source Waterfall Engine + Optional Add-ons & Debrid Resolvers
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-5">
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-300">Built-In Engine</p>
          <p className="mt-1 text-2xl font-black text-white">52 Sources Active</p>
          <p className="mt-1 text-xs text-slate-300">
            Zero-setup HTTP waterfall active out-of-the-box for ▶ Play best.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onOpenSettingsTab('stremio')}
          className="rounded-2xl border border-white/15 bg-white/5 p-5 text-left transition hover:border-cyan-400"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-cyan-300">Stremio Add-ons</span>
            <Puzzle className="h-4 w-4 text-cyan-400" />
          </div>
          <p className="mt-1 text-2xl font-black text-white">{activeAddons.length} Active</p>
          <p className="mt-1 text-xs text-slate-400">Manage manifest.json add-ons in Settings</p>
        </button>

        <button
          type="button"
          onClick={() => onOpenSettingsTab('debrid')}
          className="rounded-2xl border border-white/15 bg-white/5 p-5 text-left transition hover:border-cyan-400"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-amber-300">Debrid & Usenet</span>
            <Key className="h-4 w-4 text-amber-300" />
          </div>
          <p className="mt-1 text-2xl font-black text-white">{activeDebrid.length} Connected</p>
          <p className="mt-1 text-xs text-slate-400">Real-Debrid, TorBox, AllDebrid, Premiumize</p>
        </button>
      </div>
    </div>
  );
};
