import React, { useEffect, useRef, useState } from 'react';
import type { FirebaseUser } from './services/firebaseSync';
import {
  DebridConfig,
  DebridServiceId,
  DiscoverFilterState,
  IptvConfig,
  MediaItem,
  NavSection,
  ServerConnection,
  ServerType,
  StreamCandidate,
  StremioAddonConfig,
} from './types';
import { fetchLiveCatalog, loadCachedCatalog } from './services/catalogService';
import { DEFAULT_DISCOVER_FILTER } from './services/discoverFilter';
import {
  loadLocalDebrid,
  loadLocalIptv,
  loadLocalMyList,
  loadLocalServers,
  loadLocalStremioAddons,
  observeAuth,
  pushToFirebase,
  saveLocalDebrid,
  saveLocalIptv,
  saveLocalMyList,
  saveLocalServers,
  saveLocalStremioAddons,
  syncWithFirebase,
} from './services/firebaseSync';
import { LeftNavRail } from './components/LeftNavRail';
import { PosterShelf } from './components/PosterShelf';
import { DiscoverView } from './components/DiscoverView';
import { SearchView } from './components/SearchView';
import { IptvVodView, PersonalLibraryView, WebDavView } from './components/LibraryViews';
import { SettingsTab, SettingsView } from './components/SettingsView';
import { DetailsModal } from './components/DetailsModal';
import { WebPlayerOverlay } from './components/WebPlayerOverlay';

export function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('home');
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('byol');
  const [railExpanded, setRailExpanded] = useState(false);
  const [catalog, setCatalog] = useState<MediaItem[]>(() => loadCachedCatalog());
  const [myListIds, setMyListIds] = useState<string[]>(() => loadLocalMyList());
  const [servers, setServers] = useState<Record<ServerType, ServerConnection>>(() => loadLocalServers());
  const [iptvConfig, setIptvConfig] = useState<IptvConfig>(() => loadLocalIptv());
  const [stremioAddons, setStremioAddons] = useState<StremioAddonConfig[]>(() => loadLocalStremioAddons());
  const [debridConfigs, setDebridConfigs] = useState<Record<DebridServiceId, DebridConfig>>(() => loadLocalDebrid());
  const [discoverFilter, setDiscoverFilter] = useState<DiscoverFilterState>(DEFAULT_DISCOVER_FILTER);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);

  const [selectedMedia, setSelectedMedia] = useState<MediaItem | null>(null);
  const [activePlayback, setActivePlayback] = useState<{
    title: string;
    candidate: StreamCandidate;
    queue: StreamCandidate[];
  } | null>(null);

  const firstPosterRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    fetchLiveCatalog().then((items) => setCatalog(items));
  }, []);

  useEffect(() => {
    return observeAuth(async (user) => {
      setFirebaseUser(user);
      if (user) {
        const synced = await syncWithFirebase(
          user,
          myListIds,
          servers,
          iptvConfig,
          stremioAddons,
          debridConfigs
        );
        setMyListIds(synced.myList);
        setServers(synced.servers);
        setIptvConfig(synced.iptv);
        setStremioAddons(synced.addons);
        setDebridConfigs(synced.debrid);
      }
    });
  }, []);

  useEffect(() => {
    if (activeSection === 'home' || activeSection === 'movies' || activeSection === 'series') {
      setTimeout(() => firstPosterRef.current?.focus(), 40);
    }
  }, [activeSection]);

  const syncAll = (
    nextList: string[],
    nextServers: Record<ServerType, ServerConnection>,
    nextIptv: IptvConfig,
    nextAddons: StremioAddonConfig[],
    nextDebrid: Record<DebridServiceId, DebridConfig>
  ) => {
    if (firebaseUser) {
      pushToFirebase(firebaseUser, nextList, nextServers, nextIptv, nextAddons, nextDebrid).catch(() => undefined);
    }
  };

  const handleToggleMyList = (item: MediaItem) => {
    const next = myListIds.includes(item.id)
      ? myListIds.filter((id) => id !== item.id)
      : [...myListIds, item.id];
    setMyListIds(next);
    saveLocalMyList(next);
    syncAll(next, servers, iptvConfig, stremioAddons, debridConfigs);
  };

  const handleSaveServer = (conn: ServerConnection) => {
    const next = { ...servers, [conn.type]: conn };
    setServers(next);
    saveLocalServers(next);
    syncAll(myListIds, next, iptvConfig, stremioAddons, debridConfigs);
  };

  const handleSaveIptv = (cfg: IptvConfig) => {
    setIptvConfig(cfg);
    saveLocalIptv(cfg);
    syncAll(myListIds, servers, cfg, stremioAddons, debridConfigs);
  };

  const handleSaveAddons = (addons: StremioAddonConfig[]) => {
    setStremioAddons(addons);
    saveLocalStremioAddons(addons);
    syncAll(myListIds, servers, iptvConfig, addons, debridConfigs);
  };

  const handleSaveDebrid = (debrid: Record<DebridServiceId, DebridConfig>) => {
    setDebridConfigs(debrid);
    saveLocalDebrid(debrid);
    syncAll(myListIds, servers, iptvConfig, stremioAddons, debrid);
  };

  const handleApplyImportedConfig = (
    nextServers: Record<ServerType, ServerConnection>,
    nextIptv: IptvConfig,
    nextAddons: StremioAddonConfig[],
    nextDebrid: Record<DebridServiceId, DebridConfig>
  ) => {
    setServers(nextServers);
    setIptvConfig(nextIptv);
    setStremioAddons(nextAddons);
    setDebridConfigs(nextDebrid);
    saveLocalServers(nextServers);
    saveLocalIptv(nextIptv);
    saveLocalStremioAddons(nextAddons);
    saveLocalDebrid(nextDebrid);
    syncAll(myListIds, nextServers, nextIptv, nextAddons, nextDebrid);
  };

  const movies = catalog.filter((i) => !i.isSeries);
  const series = catalog.filter((i) => i.isSeries);
  const myListItems = catalog.filter((i) => myListIds.includes(i.id));

  return (
    <div className="flex h-screen w-screen overflow-hidden">
      <LeftNavRail
        activeSection={activeSection}
        expanded={railExpanded}
        onExpandChange={setRailExpanded}
        onSelect={(sec) => {
          setActiveSection(sec);
          setRailExpanded(false);
        }}
        onOpenQrLink={() => {
          setSettingsTab('qr_link');
          setActiveSection('settings');
          setRailExpanded(false);
        }}
        onExitRailRight={() => firstPosterRef.current?.focus()}
      />

      <main className="flex-1 overflow-hidden">
        {activeSection === 'home' && (
          <div className="flex h-full flex-col gap-6 overflow-y-auto px-5 pb-12 pt-5 no-scrollbar">
            <PosterShelf
              title="Popular · Movies"
              items={movies}
              firstCardRef={firstPosterRef}
              onLeftAtStart={() => setRailExpanded(true)}
              onSelect={setSelectedMedia}
            />
            <PosterShelf
              title="Popular · Series"
              items={series}
              onLeftAtStart={() => setRailExpanded(true)}
              onSelect={setSelectedMedia}
            />
            {myListItems.length > 0 && (
              <PosterShelf
                title="My List"
                items={myListItems}
                onLeftAtStart={() => setRailExpanded(true)}
                onSelect={setSelectedMedia}
              />
            )}
          </div>
        )}

        {activeSection === 'discover' && (
          <DiscoverView
            catalog={catalog}
            filterState={discoverFilter}
            onFilterChange={setDiscoverFilter}
            onSelectMedia={setSelectedMedia}
          />
        )}

        {activeSection === 'search' && (
          <SearchView catalog={catalog} onSelectMedia={setSelectedMedia} />
        )}

        {activeSection === 'movies' && (
          <div className="flex h-full flex-col gap-6 overflow-y-auto px-5 pb-12 pt-5 no-scrollbar">
            <PosterShelf
              title={`Movies (${movies.length})`}
              items={movies}
              firstCardRef={firstPosterRef}
              onLeftAtStart={() => setRailExpanded(true)}
              onSelect={setSelectedMedia}
            />
          </div>
        )}

        {activeSection === 'series' && (
          <div className="flex h-full flex-col gap-6 overflow-y-auto px-5 pb-12 pt-5 no-scrollbar">
            <PosterShelf
              title={`Series (${series.length})`}
              items={series}
              firstCardRef={firstPosterRef}
              onLeftAtStart={() => setRailExpanded(true)}
              onSelect={setSelectedMedia}
            />
          </div>
        )}

        {activeSection === 'iptv_vod' && (
          <IptvVodView
            iptvConfig={iptvConfig}
            catalog={catalog}
            onSaveIptv={handleSaveIptv}
            onSelectMedia={setSelectedMedia}
          />
        )}

        {(activeSection === 'emby' || activeSection === 'jellyfin' || activeSection === 'silo') && (
          <PersonalLibraryView
            serverType={activeSection}
            servers={servers}
            catalog={catalog}
            onSaveServer={handleSaveServer}
            onSelectMedia={setSelectedMedia}
          />
        )}

        {activeSection === 'webdav' && (
          <WebDavView
            conn={servers.webdav}
            catalog={catalog}
            onSaveServer={handleSaveServer}
            onSelectMedia={setSelectedMedia}
          />
        )}

        {activeSection === 'my_list' && (
          <div className="flex h-full flex-col gap-4 overflow-y-auto px-5 pb-12 pt-5 no-scrollbar">
            <h1 className="text-2xl font-extrabold text-white">My List ({myListItems.length})</h1>
            {myListItems.length === 0 ? (
              <p className="text-sm text-slate-400">
                No titles saved yet. Open any movie or series and click + My List.
              </p>
            ) : (
              <PosterShelf title="Saved Titles" items={myListItems} onSelect={setSelectedMedia} />
            )}
          </div>
        )}

        {activeSection === 'settings' && (
          <SettingsView
            initialTab={settingsTab}
            servers={servers}
            iptvConfig={iptvConfig}
            stremioAddons={stremioAddons}
            debridConfigs={debridConfigs}
            firebaseUser={firebaseUser}
            onSaveServer={handleSaveServer}
            onSaveIptv={handleSaveIptv}
            onSaveAddons={handleSaveAddons}
            onSaveDebrid={handleSaveDebrid}
            onApplyImportedConfig={handleApplyImportedConfig}
            onSyncNow={async () => {
              if (!firebaseUser) return;
              const synced = await syncWithFirebase(
                firebaseUser,
                myListIds,
                servers,
                iptvConfig,
                stremioAddons,
                debridConfigs
              );
              setMyListIds(synced.myList);
              setServers(synced.servers);
              setIptvConfig(synced.iptv);
              setStremioAddons(synced.addons);
              setDebridConfigs(synced.debrid);
            }}
          />
        )}
      </main>

      {selectedMedia && (
        <DetailsModal
          item={selectedMedia}
          inMyList={myListIds.includes(selectedMedia.id)}
          servers={servers}
          stremioAddons={stremioAddons}
          onToggleMyList={handleToggleMyList}
          onPlay={(candidate, queue) => {
            const title = selectedMedia.title;
            setSelectedMedia(null);
            setActivePlayback({ title, candidate, queue });
          }}
          onClose={() => setSelectedMedia(null)}
        />
      )}

      {activePlayback && (
        <WebPlayerOverlay
          title={activePlayback.title}
          initialCandidate={activePlayback.candidate}
          queue={activePlayback.queue}
          onClose={() => setActivePlayback(null)}
        />
      )}
    </div>
  );
}

export default App;
