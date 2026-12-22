import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DebridConfig,
  DebridServiceId,
  FloxProfile,
  IptvConfig,
  MediaItem,
  NavSection,
  ReleaseNotification,
  ServerConnection,
  ServerType,
  SmtpConfig,
  StreamCandidate,
  StremioAddonConfig,
} from './types';
import { fetchLiveCatalog, loadCachedCatalog } from './services/catalogService';
import {
  DEFAULT_MULTI_DISCOVER_FILTER,
  MultiDiscoverFilterState,
} from './services/discoverFilter';
import {
  checkReleaseNotification,
  loadLocalDebrid,
  loadLocalIptv,
  loadLocalServers,
  loadLocalSmtp,
  loadLocalStremioAddons,
  markReleaseSeen,
  observeAuth,
  pushToFirebase,
  saveLocalDebrid,
  saveLocalDownloaderCode,
  saveLocalIptv,
  saveLocalMyList,
  saveLocalServers,
  saveLocalSmtp,
  saveLocalStremioAddons,
  setCloudSyncId,
  syncWithFirebase,
  type FirebaseUser,
  type TvTransferPayload,
} from './services/firebaseSync';
import {
  filterIptvForProfile,
  filterMediaForProfile,
  getActiveProfileId,
  loadProfiles,
  saveProfiles,
  setActiveProfileId,
} from './services/profileService';
import { fetchEmbyJellyfinHubData } from './services/streamResolver';
import {
  loadAllServerCatalogsFromDb,
  loadIptvCatalogFromDb,
} from './services/indexedCatalogDb';
import { LeftNavRail } from './components/LeftNavRail';
import { HomeView } from './components/HomeView';
import { DiscoverView } from './components/DiscoverView';
import { SearchView } from './components/SearchView';
import { IptvVodView } from './components/IptvVodView';
import { MyMediaView } from './components/MyMediaView';
import { MediaHubView } from './components/MediaHubView';
import { ProfilesView } from './components/ProfilesView';
import { SettingsTab, SettingsView } from './components/SettingsView';
import { DetailsModal } from './components/DetailsModal';
import { PlayerMediaContext, WebPlayerOverlay } from './components/WebPlayerOverlay';
import { PosterShelf } from './components/PosterShelf';
import { loadUiPrefs } from './services/sourcesRegistry';
import { installSpatialNavigation } from './utils/spatialNav';

const APP_VERSION = '0.3.24';
const ALIGNED_APP_VERSION = '0.5.49';
const ALIGNED_BUILD_NUMBER = 54;
const RESUME_PROFILE_KEY = 'fluxhub_resume_profile_v1';

interface ResumeProfilePayload {
  profileId: string;
  pinUnlocked: boolean;
  ts: number;
}

function consumeResumeProfile(): ResumeProfilePayload | null {
  try {
    const raw = localStorage.getItem(RESUME_PROFILE_KEY);
    if (!raw) return null;
    localStorage.removeItem(RESUME_PROFILE_KEY);
    const parsed = JSON.parse(raw) as Partial<ResumeProfilePayload>;
    if (
      typeof parsed.profileId === 'string' &&
      typeof parsed.ts === 'number' &&
      Date.now() - parsed.ts <= 30_000
    ) {
      return {
        profileId: parsed.profileId,
        pinUnlocked: Boolean(parsed.pinUnlocked),
        ts: parsed.ts,
      };
    }
  } catch {
    // ignore malformed resume payload
  }
  return null;
}

export function App() {
  const [resumeState] = useState<ResumeProfilePayload | null>(() => consumeResumeProfile());
  const [profiles, setProfiles] = useState<FloxProfile[]>(() => loadProfiles());
  const [activeProfileId, setActiveProfileIdState] = useState<string>(
    () => resumeState?.profileId || getActiveProfileId()
  );
  const [pinUnlocked, setPinUnlocked] = useState<boolean>(() => Boolean(resumeState?.pinUnlocked));
  const [showSplash, setShowSplash] = useState<boolean>(() => !resumeState);
  const [showProfileSwitcher, setShowProfileSwitcher] = useState<boolean>(() => {
    if (resumeState) return false;
    const loaded = loadProfiles();
    return loaded.length > 1 || loaded.some((p) => p.hasPin);
  });

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) || profiles[0],
    [profiles, activeProfileId]
  );

  const [activeSection, setActiveSection] = useState<NavSection>('home');
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('account');
  const [railExpanded, setRailExpanded] = useState(false);

  const [catalog, setCatalog] = useState<MediaItem[]>(() => loadCachedCatalog());
  const [connectedLibraryItems, setConnectedLibraryItems] = useState<MediaItem[]>([]);
  const [servers, setServers] = useState<Record<ServerType, ServerConnection>>(() => loadLocalServers());
  const [iptvConfig, setIptvConfig] = useState<IptvConfig>(() => loadLocalIptv());
  const [stremioAddons, setStremioAddons] = useState<StremioAddonConfig[]>(() => loadLocalStremioAddons());
  const [debridConfigs, setDebridConfigs] = useState<Record<DebridServiceId, DebridConfig>>(() => loadLocalDebrid());
  const [smtpConfig, setSmtpConfig] = useState<SmtpConfig>(() => loadLocalSmtp());
  const [discoverFilter, setDiscoverFilter] = useState<MultiDiscoverFilterState>(DEFAULT_MULTI_DISCOVER_FILTER);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [releaseBanner, setReleaseBanner] = useState<ReleaseNotification | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [selectedMedia, setSelectedMedia] = useState<MediaItem | null>(null);
  const [activePlayback, setActivePlayback] = useState<{
    title: string;
    candidate: StreamCandidate;
    queue: StreamCandidate[];
    mediaContext?: PlayerMediaContext;
  } | null>(null);

  const firstPosterRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    fetchLiveCatalog().then((items) => setCatalog(items));
    checkReleaseNotification(APP_VERSION, {
      nativeVersion: ALIGNED_APP_VERSION,
      nativeBuild: ALIGNED_BUILD_NUMBER,
    }).then((note) => setReleaseBanner(note));
  }, []);

  // Ensure clicking or pressing Enter/OK on any input on Fire TV opens the soft keyboard
  useEffect(() => {
    const triggerKeyboardForTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
      if (target instanceof HTMLInputElement) {
        const t = (target.type || 'text').toLowerCase();
        if (!['text', 'search', 'email', 'password', 'url', 'tel', 'number'].includes(t)) return;
      }
      target.focus();
      const win = window as unknown as {
        FluxHubBridge?: { showSoftKeyboard?: () => void };
        FluxHubAndroid?: { showSoftKeyboard?: () => void };
      };
      (win.FluxHubBridge || win.FluxHubAndroid)?.showSoftKeyboard?.();
    };

    const onClick = (e: MouseEvent) => triggerKeyboardForTarget(e.target);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter') triggerKeyboardForTarget(e.target);
    };
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, []);

  // Load IndexedDB cached PrimeHub/PrimeServe + Flix-Stream catalogs for instant Search & Discover
  useEffect(() => {
    let active = true;
    const gatherConnected = async () => {
      const gathered: MediaItem[] = [];
      const [idbServers, idbIptv, embyData, jfData] = await Promise.all([
        loadAllServerCatalogsFromDb(),
        loadIptvCatalogFromDb(),
        fetchEmbyJellyfinHubData(servers.emby),
        fetchEmbyJellyfinHubData(servers.jellyfin),
      ]);
      if (!active) return;
      gathered.push(...idbServers);
      [embyData, jfData].forEach((d) => {
        if (!d) return;
        d.latestByView.forEach((v) => gathered.push(...v.items));
      });
      filterIptvForProfile(idbIptv.items, activeProfile, pinUnlocked)
        .filter((v) => !v.isLive)
        .forEach((v) => {
          gathered.push({
            id: v.id,
            title: v.title,
            year: 2025,
            isSeries: v.isSeries,
            genres: [v.category],
            rating: 7.5,
            votes: 100,
            runtimeMinutes: 95,
            synopsis: `IPTV VOD · ${v.category}`,
            posterUrl: v.posterUrl,
            sourceName: 'IPTV VOD',
            qualityBadge: '1080p',
            streamUrl: v.streamUrl,
            contentType: v.contentType,
            xtreamSeriesId: v.xtreamSeriesId,
            xtreamVodId: v.xtreamVodId,
          });
        });
      setConnectedLibraryItems(gathered);
    };
    gatherConnected();
    return () => {
      active = false;
    };
  }, [servers.emby, servers.jellyfin, iptvConfig, activeProfile, pinUnlocked]);

  useEffect(() => {
    return observeAuth(async (user) => {
      setFirebaseUser(user);
      if (user) {
        const synced = await syncWithFirebase(
          user,
          activeProfile.watchlistIds,
          servers,
          iptvConfig,
          stremioAddons,
          debridConfigs
        );
        setServers(synced.servers);
        setIptvConfig(synced.iptv);
        setStremioAddons(synced.addons);
        setDebridConfigs(synced.debrid);
      }
    });
  }, []);

  useEffect(() => {
    if (!showSplash) return;
    const dismiss = () => setShowSplash(false);
    const timer = window.setTimeout(dismiss, 1300);
    const onKey = () => dismiss();
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [showSplash]);

  useEffect(() => {
    if (showSplash) return;
    if (!showProfileSwitcher) {
      setTimeout(() => {
        if (activeSection === 'home' && firstPosterRef.current) {
          firstPosterRef.current.focus();
          return;
        }
        const main = document.querySelector<HTMLElement>('[data-main-content="true"]');
        const target =
          main?.querySelector<HTMLElement>('[data-initial-focus="true"]') ||
          main?.querySelector<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), [data-focusable="true"]');
        target?.focus();
      }, 60);
    } else {
      setTimeout(() => {
        const firstProfileBtn = document.querySelector<HTMLElement>('[data-profile-card="true"]');
        firstProfileBtn?.focus();
      }, 60);
    }
  }, [activeSection, showProfileSwitcher, showSplash]);

  const activeSectionRef = useRef(activeSection);
  useEffect(() => {
    activeSectionRef.current = activeSection;
  }, [activeSection]);

  useEffect(() => {
    return installSpatialNavigation({
      onExpandRail: () => setRailExpanded(true),
      onCollapseRail: () => setRailExpanded(false),
      onBackAtRoot: () => {
        if (activeSectionRef.current !== 'home') {
          setActiveSection('home');
          return 'went_home';
        }
        return 'at_home';
      },
    });
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToastMessage(null), 2200);
    return () => window.clearTimeout(t);
  }, [toastMessage]);

  const syncAll = (
    nextWatchlist: string[],
    nextServers: Record<ServerType, ServerConnection>,
    nextIptv: IptvConfig,
    nextAddons: StremioAddonConfig[],
    nextDebrid: Record<DebridServiceId, DebridConfig>
  ) => {
    if (firebaseUser) {
      pushToFirebase(firebaseUser, nextWatchlist, nextServers, nextIptv, nextAddons, nextDebrid).catch(() => undefined);
    }
  };

  const updateActiveProfileData = (updater: (p: FloxProfile) => FloxProfile) => {
    const nextProfiles = profiles.map((p) => (p.id === activeProfile.id ? updater(p) : p));
    setProfiles(nextProfiles);
    saveProfiles(nextProfiles);
    const updatedActive = nextProfiles.find((p) => p.id === activeProfile.id);
    if (updatedActive) {
      saveLocalMyList(updatedActive.watchlistIds);
      syncAll(updatedActive.watchlistIds, servers, iptvConfig, stremioAddons, debridConfigs);
    }
  };

  const handleToggleWatchlist = (item: MediaItem) => {
    const exists = activeProfile.watchlistIds.includes(item.id);
    updateActiveProfileData((p) => {
      const watchlistIds = exists
        ? p.watchlistIds.filter((id) => id !== item.id)
        : [...p.watchlistIds, item.id];
      return { ...p, watchlistIds, updatedAt: Date.now() };
    });
    setToastMessage(exists ? 'Removed from Watchlist' : 'Added to Watchlist');
  };

  const handleRecordContinueWatching = (item: MediaItem) => {
    updateActiveProfileData((p) => {
      const continueWatchingIds = [
        item.id,
        ...p.continueWatchingIds.filter((id) => id !== item.id),
      ].slice(0, 20);
      return { ...p, continueWatchingIds, updatedAt: Date.now() };
    });
  };

  const handleRemoveContinueWatching = (item: MediaItem) => {
    updateActiveProfileData((p) => ({
      ...p,
      continueWatchingIds: p.continueWatchingIds.filter((id) => id !== item.id),
      updatedAt: Date.now(),
    }));
  };

  const handleClearContinueWatching = () => {
    updateActiveProfileData((p) => ({
      ...p,
      continueWatchingIds: [],
      updatedAt: Date.now(),
    }));
  };

  const handleSaveServer = (conn: ServerConnection) => {
    const next = { ...servers, [conn.type]: conn };
    setServers(next);
    saveLocalServers(next);
    syncAll(activeProfile.watchlistIds, next, iptvConfig, stremioAddons, debridConfigs);
  };

  const handleSaveIptv = (cfg: IptvConfig) => {
    setIptvConfig(cfg);
    saveLocalIptv(cfg);
    syncAll(activeProfile.watchlistIds, servers, cfg, stremioAddons, debridConfigs);
  };

  const handleSaveAddons = (addons: StremioAddonConfig[]) => {
    setStremioAddons(addons);
    saveLocalStremioAddons(addons);
    syncAll(activeProfile.watchlistIds, servers, iptvConfig, addons, debridConfigs);
  };

  const handleSaveDebrid = (debrid: Record<DebridServiceId, DebridConfig>) => {
    setDebridConfigs(debrid);
    saveLocalDebrid(debrid);
    syncAll(activeProfile.watchlistIds, servers, iptvConfig, stremioAddons, debrid);
  };

  const handleReceiveTvSetup = useCallback((payload: TvTransferPayload) => {
    if (Array.isArray(payload.profiles) && payload.profiles.length > 0) {
      setProfiles(payload.profiles);
      saveProfiles(payload.profiles);
    }
    if (payload.activeProfileId) {
      setActiveProfileId(payload.activeProfileId);
      setActiveProfileIdState(payload.activeProfileId);
    }
    if (payload.servers) {
      setServers(payload.servers);
      saveLocalServers(payload.servers);
    }
    if (payload.iptv) {
      setIptvConfig(payload.iptv);
      saveLocalIptv(payload.iptv);
    }
    if (Array.isArray(payload.stremioAddons)) {
      setStremioAddons(payload.stremioAddons);
      saveLocalStremioAddons(payload.stremioAddons);
    }
    if (payload.debridConfigs) {
      setDebridConfigs(payload.debridConfigs);
      saveLocalDebrid(payload.debridConfigs);
    }
    if (Array.isArray(payload.watchlistIds)) {
      saveLocalMyList(payload.watchlistIds);
    }
    if (payload.syncId) {
      setCloudSyncId(payload.syncId);
    }
    if (payload.smtp) {
      setSmtpConfig(payload.smtp);
      saveLocalSmtp(payload.smtp);
    }
    if (payload.downloaderCode) {
      saveLocalDownloaderCode(payload.downloaderCode);
    }
    setToastMessage('Setup received from your mobile/tablet!');
  }, []);

  const handleApplyImportedConfig = (
    nextServers: Record<ServerType, ServerConnection>,
    nextIptv: IptvConfig,
    nextAddons: StremioAddonConfig[],
    nextDebrid: Record<DebridServiceId, DebridConfig>,
    nextProfiles?: FloxProfile[],
    nextActiveProfileId?: string,
    nextSmtp?: SmtpConfig
  ) => {
    setServers(nextServers);
    setIptvConfig(nextIptv);
    setStremioAddons(nextAddons);
    setDebridConfigs(nextDebrid);
    saveLocalServers(nextServers);
    saveLocalIptv(nextIptv);
    saveLocalStremioAddons(nextAddons);
    saveLocalDebrid(nextDebrid);
    if (nextProfiles && nextProfiles.length > 0) {
      setProfiles(nextProfiles);
      saveProfiles(nextProfiles);
    }
    if (nextActiveProfileId) {
      setActiveProfileId(nextActiveProfileId);
      setActiveProfileIdState(nextActiveProfileId);
    }
    if (nextSmtp) {
      setSmtpConfig(nextSmtp);
      saveLocalSmtp(nextSmtp);
    }
    syncAll(activeProfile.watchlistIds, nextServers, nextIptv, nextAddons, nextDebrid);
  };

  // Enforce strict profile parental/PIN filtering across all views
  const safeCatalog = useMemo(
    () => filterMediaForProfile(catalog, activeProfile, pinUnlocked),
    [catalog, activeProfile, pinUnlocked]
  );

  const crossSourceCatalog = useMemo(() => {
    const safeConnected = filterMediaForProfile(connectedLibraryItems, activeProfile, pinUnlocked);
    const map = new Map<string, MediaItem>();
    [...safeCatalog, ...safeConnected].forEach((m) => {
      if (!map.has(m.id)) map.set(m.id, m);
    });
    return Array.from(map.values());
  }, [safeCatalog, connectedLibraryItems, activeProfile, pinUnlocked]);

  const movies = useMemo(() => safeCatalog.filter((i) => !i.isSeries), [safeCatalog]);
  const series = useMemo(() => safeCatalog.filter((i) => i.isSeries), [safeCatalog]);
  const watchlistItems = useMemo(
    () => crossSourceCatalog.filter((i) => activeProfile.watchlistIds.includes(i.id)),
    [crossSourceCatalog, activeProfile.watchlistIds]
  );
  const continueWatchingItems = useMemo(
    () =>
      activeProfile.continueWatchingIds
        .map((id) => crossSourceCatalog.find((i) => i.id === id))
        .filter((x): x is MediaItem => Boolean(x)),
    [crossSourceCatalog, activeProfile.continueWatchingIds]
  );

  const launchPlayer = (
    title: string,
    candidate: StreamCandidate,
    queue: StreamCandidate[],
    mediaContext?: PlayerMediaContext
  ) => {
    const prefs = loadUiPrefs();
    const androidBridge = (
      window as unknown as {
        FluxHubAndroid?: { playNative?: (url: string, title: string, source: string) => void };
      }
    ).FluxHubAndroid;

    if (
      (prefs.playerEngine === 'native' || prefs.playerEngine === 'auto') &&
      typeof androidBridge?.playNative === 'function'
    ) {
      let rawUrl = candidate.url;
      if (rawUrl.startsWith('/api/proxy?url=')) {
        try {
          rawUrl = decodeURIComponent(rawUrl.replace('/api/proxy?url=', ''));
        } catch {
          // keep original url
        }
      }
      androidBridge.playNative(rawUrl, title, candidate.sourceName);
      return;
    }

    setActivePlayback({ title, candidate, queue, mediaContext });
  };

  const handleUpdateAndReload = useCallback(async () => {
    markReleaseSeen(APP_VERSION);
    try {
      localStorage.setItem(
        RESUME_PROFILE_KEY,
        JSON.stringify({
          profileId: activeProfile.id,
          pinUnlocked,
          ts: Date.now(),
        })
      );
    } catch {
      // ignore storage errors
    }
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations().catch(() => []);
      await Promise.all(regs.map((r) => r.unregister().catch(() => false)));
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set('v', String(Date.now()));
    window.location.replace(nextUrl.toString());
  }, [activeProfile.id, pinUnlocked]);

  if (showSplash) {
    return (
      <button
        type="button"
        tabIndex={0}
        onClick={() => setShowSplash(false)}
        className="fixed inset-0 z-50 flex h-screen w-screen flex-col items-center justify-center bg-[#070B14] px-6 text-center outline-none"
        aria-label="Skip splash screen"
      >
        <div className="relative flex flex-col items-center">
          <div className="pointer-events-none absolute -inset-16 rounded-full bg-[radial-gradient(circle,_rgba(236,72,153,0.22)_0%,_rgba(139,92,246,0.16)_38%,_transparent_70%)] blur-2xl" />
          <img
            src="/omiahub-logo.png"
            alt="OmiaHub"
            className="relative h-24 w-24 rounded-3xl object-contain shadow-[0_0_60px_rgba(236,72,153,0.3)] ring-1 ring-white/15 sm:h-28 sm:w-28"
          />
          <h1 className="relative mt-5 text-3xl font-black tracking-wide text-white sm:text-4xl">
            Omia<span className="bg-gradient-to-r from-[#ff7a6b] via-[#f4439c] to-[#9b5cff] bg-clip-text text-transparent">Hub</span>
          </h1>
          <p className="relative mt-2.5 text-xs font-medium tracking-[0.12em] text-slate-300 sm:text-sm">
            One Vault. Every Source. Your Way.
          </p>
        </div>
      </button>
    );
  }

  if (showProfileSwitcher) {
    return (
      <ProfilesView
        profiles={profiles}
        releaseBanner={releaseBanner}
        onUpdateAndReload={handleUpdateAndReload}
        onDismissUpdatePill={() => setReleaseBanner(null)}
        onSelectProfile={(prof, unlocked) => {
          setActiveProfileId(prof.id);
          setActiveProfileIdState(prof.id);
          setPinUnlocked(unlocked);
          setShowProfileSwitcher(false);
          setActiveSection('home');
        }}
        onUpdateProfiles={(next) => {
          setProfiles(next);
          saveProfiles(next);
        }}
      />
    );
  }

  return (
    <div className="relative flex h-screen w-screen overflow-hidden">
      <LeftNavRail
        activeSection={activeSection}
        activeProfile={activeProfile}
        expanded={railExpanded}
        onExpandChange={setRailExpanded}
        onSelect={(sec) => {
          setActiveSection(sec);
          setRailExpanded(false);
        }}
        onSwitchProfile={() => {
          setRailExpanded(false);
          setShowProfileSwitcher(true);
        }}
        onExitRailRight={() => firstPosterRef.current?.focus()}
      />

      <main data-main-content="true" className="flex-1 overflow-hidden">
        {activeSection === 'search' && (
          <SearchView
            catalog={crossSourceCatalog}
            activeProfile={activeProfile}
            pinUnlocked={pinUnlocked}
            watchlistIds={activeProfile.watchlistIds}
            onToggleWatchlist={handleToggleWatchlist}
            onSelectMedia={setSelectedMedia}
          />
        )}

        {activeSection === 'home' && (
          <HomeView
            movies={movies}
            series={series}
            continueWatching={continueWatchingItems}
            watchlist={watchlistItems}
            watchlistIds={activeProfile.watchlistIds}
            releaseBanner={releaseBanner}
            firstPosterRef={firstPosterRef}
            onDismissBanner={() => {
              markReleaseSeen(APP_VERSION);
              setReleaseBanner(null);
            }}
            onUpdateAndReload={handleUpdateAndReload}
            onLeftAtStart={() => setRailExpanded(true)}
            onToggleWatchlist={handleToggleWatchlist}
            onRemoveContinueWatching={handleRemoveContinueWatching}
            onClearContinueWatching={handleClearContinueWatching}
            onSelectMedia={setSelectedMedia}
          />
        )}

        {activeSection === 'iptv_vod' && (
          <IptvVodView
            iptvConfig={iptvConfig}
            activeProfile={activeProfile}
            pinUnlocked={pinUnlocked}
            watchlistIds={activeProfile.watchlistIds}
            onToggleWatchlist={handleToggleWatchlist}
            onSaveIptv={handleSaveIptv}
            onSelectMedia={setSelectedMedia}
            onPlayLiveChannel={(ch) => {
              const cand: StreamCandidate = {
                id: ch.id,
                title: ch.title,
                url: ch.streamUrl,
                sourceName: `IPTV · ${ch.category}`,
                qualityLabel: '1080p',
                editionLabel: 'Live TV',
                audioFormat: 'Live',
                fileSizeLabel: 'Stream',
                latencyMs: 50,
                isHls: ch.streamUrl.toLowerCase().includes('.m3u8'),
              };
              launchPlayer(ch.title, cand, [cand]);
            }}
          />
        )}

        {activeSection === 'my_media' && (
          <MyMediaView
            servers={servers}
            activeProfile={activeProfile}
            pinUnlocked={pinUnlocked}
            watchlistIds={activeProfile.watchlistIds}
            onToggleWatchlist={handleToggleWatchlist}
            onSaveServer={handleSaveServer}
            onSelectMedia={setSelectedMedia}
          />
        )}

        {activeSection === 'discover' && (
          <DiscoverView
            catalog={crossSourceCatalog}
            activeProfile={activeProfile}
            pinUnlocked={pinUnlocked}
            watchlistIds={activeProfile.watchlistIds}
            filterState={discoverFilter}
            onFilterChange={setDiscoverFilter}
            onToggleWatchlist={handleToggleWatchlist}
            onSelectMedia={setSelectedMedia}
          />
        )}

        {activeSection === 'watchlist' && (
          <div className="flex h-full flex-col gap-4 overflow-y-auto px-5 pb-12 pt-5 no-scrollbar">
            <h1 className="text-2xl font-extrabold text-white">
              Watchlist · {activeProfile.name} ({watchlistItems.length})
            </h1>
            {watchlistItems.length === 0 ? (
              <div className="flex flex-col items-start gap-3">
                <p className="text-sm text-slate-400">
                  No titles saved yet. Hover any poster or open Details to click + Watchlist.
                </p>
                <button
                  type="button"
                  data-initial-focus="true"
                  data-focusable="true"
                  onClick={() => setActiveSection('discover')}
                  className="rounded-full bg-cyan-400 px-5 py-2 text-xs font-extrabold text-slate-950 hover:bg-cyan-300"
                >
                  Browse Discover
                </button>
              </div>
            ) : (
              <PosterShelf
                title="Saved Titles"
                items={watchlistItems}
                watchlistIds={activeProfile.watchlistIds}
                onToggleWatchlist={handleToggleWatchlist}
                onSelect={setSelectedMedia}
              />
            )}
          </div>
        )}

        {activeSection === 'media_hub' && (
          <MediaHubView
            profiles={profiles}
            activeProfileId={activeProfile.id}
            watchlistIds={activeProfile.watchlistIds}
            smtpConfig={smtpConfig}
            servers={servers}
            iptvConfig={iptvConfig}
            stremioAddons={stremioAddons}
            debridConfigs={debridConfigs}
            onSaveAddons={handleSaveAddons}
            onSaveDebrid={handleSaveDebrid}
            onApplyImportedConfig={handleApplyImportedConfig}
            onReceiveTvSetup={handleReceiveTvSetup}
          />
        )}

        {activeSection === 'settings' && (
          <SettingsView
            initialTab={settingsTab}
            profiles={profiles}
            activeProfileId={activeProfile.id}
            watchlistIds={activeProfile.watchlistIds}
            servers={servers}
            iptvConfig={iptvConfig}
            stremioAddons={stremioAddons}
            debridConfigs={debridConfigs}
            smtpConfig={smtpConfig}
            firebaseUser={firebaseUser}
            onSaveServer={handleSaveServer}
            onSaveIptv={handleSaveIptv}
            onSaveAddons={handleSaveAddons}
            onSaveDebrid={handleSaveDebrid}
            onSaveSmtp={(cfg) => {
              setSmtpConfig(cfg);
              saveLocalSmtp(cfg);
            }}
            onOpenProfiles={() => setShowProfileSwitcher(true)}
            onApplyImportedConfig={handleApplyImportedConfig}
            onReceiveTvSetup={handleReceiveTvSetup}
            onNotify={(msg) => setToastMessage(msg)}
            onSyncNow={async () => {
              if (!firebaseUser) return;
              const synced = await syncWithFirebase(
                firebaseUser,
                activeProfile.watchlistIds,
                servers,
                iptvConfig,
                stremioAddons,
                debridConfigs
              );
              setServers(synced.servers);
              setIptvConfig(synced.iptv);
              setStremioAddons(synced.addons);
              setDebridConfigs(synced.debrid);
            }}
          />
        )}
      </main>

      {toastMessage && (
        <div className="pointer-events-none fixed bottom-6 right-6 z-50 rounded-full border border-cyan-400/40 bg-[#0b1324]/95 px-4 py-2 text-xs font-bold text-cyan-300 shadow-xl backdrop-blur-md">
          {toastMessage}
        </div>
      )}

      {selectedMedia && (
        <DetailsModal
          item={selectedMedia}
          inMyList={activeProfile.watchlistIds.includes(selectedMedia.id)}
          servers={servers}
          iptvConfig={iptvConfig}
          stremioAddons={stremioAddons}
          catalog={crossSourceCatalog}
          onToggleMyList={handleToggleWatchlist}
          onSelectSimilar={(nextItem) => setSelectedMedia(nextItem)}
          onPlay={(candidate, queue) => {
            handleRecordContinueWatching(selectedMedia);
            const title = selectedMedia.title;
            const ctx: PlayerMediaContext = {
              imdbId: selectedMedia.imdbId,
              tmdbId: selectedMedia.tmdbId,
              isSeries: selectedMedia.isSeries,
              stremioAddons,
            };
            setSelectedMedia(null);
            launchPlayer(title, candidate, queue, ctx);
          }}
          onClose={() => setSelectedMedia(null)}
        />
      )}

      {activePlayback && (
        <WebPlayerOverlay
          title={activePlayback.title}
          initialCandidate={activePlayback.candidate}
          queue={activePlayback.queue}
          mediaContext={activePlayback.mediaContext}
          onClose={() => setActivePlayback(null)}
        />
      )}
    </div>
  );
}

export default App;
