import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { DownloaderCard } from './DownloaderCard';
import { SendToTvCard, TvLinkReceiver } from './TvTransferPanel';
import { BuiltInSourcesManager } from './BuiltInSourcesManager';
import {
  FluxHubUiPrefs,
  loadUiPrefs,
  PlayerEngineMode,
  saveUiPrefs,
} from '../services/sourcesRegistry';
import { type TvTransferPayload } from '../services/firebaseSync';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Download,
  Eye,
  EyeOff,
  Info,
  Layers,
  LogOut,
  Palette,
  PlayCircle,
  RefreshCw,
  Trash2,
  Tv,
  Upload,
  User,
} from 'lucide-react';
import {
  DebridConfig,
  DebridServiceId,
  FloxProfile,
  IptvConfig,
  ServerConnection,
  ServerType,
  SmtpConfig,
  StremioAddonConfig,
} from '../types';
import {
  createWebPairingSession,
  exportMasterConfigJson,
  firebaseSignIn,
  firebaseSignOut,
  firebaseSignUp,
  generateNewCloudSyncId,
  getCloudSyncId,
  getLastPulledLabel,
  getLastPushedLabel,
  importMasterConfigJson,
  pullCloudSyncVault,
  pullPairingSession,
  pushCloudSyncVault,
  pushPairingSessionToTv,
  saveLocalSmtp,
  sendTestSmtpEmail,
  setCloudSyncId,
  type FirebaseUser,
} from '../services/firebaseSync';
import {
  testDebridApiKey,
  testIptvConnection,
  testStremioManifest,
} from '../services/streamResolver';
import { BringYourOwnLibraryHero, ServerLoginModal } from './LibraryViews';

export type SettingsTab =
  | 'account'
  | 'appearance'
  | 'playback'
  | 'sources'
  | 'reading'
  | 'devices_backup'
  | 'about';

interface SettingsViewProps {
  initialTab?: SettingsTab;
  profiles: FloxProfile[];
  activeProfileId: string;
  watchlistIds: string[];
  servers: Record<ServerType, ServerConnection>;
  iptvConfig: IptvConfig;
  stremioAddons: StremioAddonConfig[];
  debridConfigs: Record<DebridServiceId, DebridConfig>;
  smtpConfig: SmtpConfig;
  firebaseUser: FirebaseUser | null;
  onSaveServer: (conn: ServerConnection) => void;
  onSaveIptv: (cfg: IptvConfig) => void;
  onSaveAddons: (addons: StremioAddonConfig[]) => void;
  onSaveDebrid: (debrid: Record<DebridServiceId, DebridConfig>) => void;
  onSaveSmtp: (smtp: SmtpConfig) => void;
  onOpenProfiles: () => void;
  onReceiveTvSetup: (payload: TvTransferPayload) => void;
  onApplyImportedConfig: (
    servers: Record<ServerType, ServerConnection>,
    iptv: IptvConfig,
    addons: StremioAddonConfig[],
    debrid: Record<DebridServiceId, DebridConfig>,
    profiles?: FloxProfile[],
    activeProfileId?: string,
    smtp?: SmtpConfig
  ) => void;
  onSyncNow: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  initialTab = 'account',
  profiles,
  activeProfileId,
  watchlistIds,
  servers,
  iptvConfig,
  stremioAddons,
  debridConfigs,
  smtpConfig,
  firebaseUser,
  onSaveServer,
  onSaveIptv,
  onSaveAddons,
  onSaveDebrid,
  onSaveSmtp,
  onOpenProfiles,
  onReceiveTvSetup,
  onApplyImportedConfig,
  onSyncNow,
}) => {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [sourcesSubTab, setSourcesSubTab] = useState<'builtin' | 'byol' | 'stremio' | 'debrid'>('builtin');
  const [uiPrefs, setUiPrefs] = useState<FluxHubUiPrefs>(() => loadUiPrefs());
  const [modalTarget, setModalTarget] = useState<ServerType | null>(null);
  const [showIptvModal, setShowIptvModal] = useState(false);

  // Firebase Auth & Cloud Sync ID state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [cloudStatus, setCloudStatus] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [cloudSyncId, setLocalSyncId] = useState(() => getCloudSyncId());
  const [syncIdInput, setSyncIdInput] = useState(() => getCloudSyncId());
  const [syncQrUrl, setSyncQrUrl] = useState<string | null>(null);
  const [lastPushed, setLastPushed] = useState(() => getLastPushedLabel());
  const [lastPulled, setLastPulled] = useState(() => getLastPulledLabel());
  const [smtpDraft, setSmtpDraft] = useState<SmtpConfig>(smtpConfig);
  const [smtpStatus, setSmtpStatus] = useState<string | null>(null);

  // IPTV 6-control state
  const [iptvMode, setIptvMode] = useState<'m3u' | 'xtream'>(iptvConfig.mode);
  const [m3uUrl, setM3uUrl] = useState(iptvConfig.m3uUrl);
  const [xtreamHost, setXtreamHost] = useState(iptvConfig.xtreamHost);
  const [xtreamUser, setXtreamUser] = useState(iptvConfig.xtreamUser);
  const [xtreamPass, setXtreamPass] = useState(iptvConfig.xtreamPass);
  const [epgUrl, setEpgUrl] = useState(iptvConfig.epgUrl || '');
  const [iptvPassVisible, setIptvPassVisible] = useState(false);
  const [iptvTestResult, setIptvTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [iptvTesting, setIptvTesting] = useState(false);

  // Stremio Addons state
  const [newAddonUrl, setNewAddonUrl] = useState('');
  const [addonStatus, setAddonStatus] = useState<string | null>(null);
  const [testingAddon, setTestingAddon] = useState(false);

  // Debrid state
  const [debridDraft, setDebridDraft] = useState<Record<DebridServiceId, DebridConfig>>(debridConfigs);
  const [debridVisible, setDebridVisible] = useState<Record<string, boolean>>({});
  const [debridStatus, setDebridStatus] = useState<string | null>(null);
  const [testingDebridId, setTestingDebridId] = useState<string | null>(null);

  // QR & Link to TV + Backup state
  const [tvPin, setTvPin] = useState('');
  const [qrStatus, setQrStatus] = useState<string | null>(null);
  const [devicePin, setDevicePin] = useState<string | null>(null);
  const [deviceQrDataUrl, setDeviceQrDataUrl] = useState<string | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setDebridDraft(debridConfigs);
  }, [debridConfigs]);

  const handleGenerateDeviceQr = async () => {
    setQrStatus('Creating pairing QR...');
    const masterJson = exportMasterConfigJson(servers, iptvConfig, stremioAddons, debridConfigs);
    const pin = await createWebPairingSession(masterJson);
    setDevicePin(pin);
    const qrPayload = `https://fluxhub-tv.web.app/?linkPin=${pin}`;
    const dataUrl = await QRCode.toDataURL(qrPayload, {
      width: 220,
      margin: 2,
      color: { dark: '#080C16', light: '#F8FAFC' },
    });
    setDeviceQrDataUrl(dataUrl);
    setQrStatus(`QR ready · Pairing Code: ${pin}`);
  };

  const handlePushToTv = async () => {
    setQrStatus('Pushing full config to TV...');
    try {
      const masterJson = exportMasterConfigJson(servers, iptvConfig, stremioAddons, debridConfigs);
      await pushPairingSessionToTv(tvPin, masterJson);
      setQrStatus(`Pushed all providers to TV code ${tvPin.trim().toUpperCase()}.`);
    } catch (e) {
      setQrStatus(e instanceof Error ? e.message : 'Push failed');
    }
  };

  const handlePullFromCode = async () => {
    if (!devicePin && !tvPin.trim()) return;
    const code = tvPin.trim() || devicePin || '';
    const raw = await pullPairingSession(code);
    if (!raw) {
      setQrStatus(`No config found yet for code ${code}.`);
      return;
    }
    const res = importMasterConfigJson(raw, servers, iptvConfig, stremioAddons, debridConfigs);
    onApplyImportedConfig(res.servers, res.iptv, res.addons, res.debrid);
    setQrStatus(`Imported ${res.importedCount} provider(s) from code ${code}.`);
  };

  const handleExportJson = () => {
    const json = exportMasterConfigJson(servers, iptvConfig, stremioAddons, debridConfigs);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'fluxhub_config.json';
    a.click();
    URL.revokeObjectURL(url);
    setQrStatus('Exported fluxhub_config.json.');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = importMasterConfigJson(text, servers, iptvConfig, stremioAddons, debridConfigs);
      onApplyImportedConfig(res.servers, res.iptv, res.addons, res.debrid);
      setQrStatus(`Imported ${res.importedCount} provider(s) from ${file.name}.`);
    } catch {
      setQrStatus('Invalid fluxhub_config.json file.');
    }
  };

  return (
    <div className="flex h-full gap-4 overflow-hidden px-5 pb-6 pt-5">
      {/* Left Tabbed Settings Rail */}
      <div className="flex w-60 shrink-0 flex-col gap-1.5 rounded-2xl border border-white/10 bg-white/5 p-3 backdrop-blur-xl">
        <p className="px-2 py-1 text-xs font-extrabold uppercase tracking-wider text-slate-400">
          Settings
        </p>
        {(
          [
            ['account', 'Account', User],
            ['appearance', 'Appearance', Palette],
            ['playback', 'Playback', PlayCircle],
            ['sources', 'Sources', Layers],
            ['reading', 'Reading', BookOpen],
            ['devices_backup', 'Devices & backup', Tv],
            ['about', 'About', Info],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            tabIndex={0}
            data-focusable="true"
            onClick={() => setTab(id)}
            className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-bold outline-none transition focus:ring-2 focus:ring-[#00E5FF] ${
              tab === id
                ? 'bg-[#00E5FF]/20 text-white ring-1 ring-[#00E5FF]/50'
                : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <Icon className="h-4 w-4 text-[#00E5FF]" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* Right Detail Pane */}
      <div className="flex-1 overflow-y-auto rounded-2xl border border-white/10 bg-white/5 p-6 backdrop-blur-xl no-scrollbar">
        {tab === 'appearance' && (
          <div className="flex flex-col gap-5">
            <div>
              <h2 className="text-xl font-extrabold text-white">Appearance</h2>
              <p className="text-xs text-slate-400">
                Customize TV focus highlights and poster density.
              </p>
            </div>
            <div className="flex flex-col gap-3">
              {[
                {
                  key: 'highContrastFocus' as const,
                  title: 'High-Contrast Cyan Focus Ring (#00E5FF)',
                  desc: 'Keep vivid focus outlines visible across all TV buttons and poster cards.',
                },
                {
                  key: 'compactPosterLabels' as const,
                  title: 'Compact Poster Metadata',
                  desc: 'Show tighter 1-line titles and badges below poster artwork.',
                },
              ].map((opt) => (
                <div
                  key={opt.key}
                  className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/5 p-4"
                >
                  <div>
                    <p className="text-sm font-bold text-white">{opt.title}</p>
                    <p className="text-xs text-slate-400">{opt.desc}</p>
                  </div>
                  <button
                    type="button"
                    tabIndex={0}
                    data-focusable="true"
                    onClick={() => {
                      const next = { ...uiPrefs, [opt.key]: !uiPrefs[opt.key] };
                      setUiPrefs(next);
                      saveUiPrefs(next);
                    }}
                    className={`rounded-full px-4 py-1.5 text-xs font-extrabold focus:ring-2 focus:ring-[#00E5FF] ${
                      uiPrefs[opt.key] ? 'bg-[#00E5FF] text-slate-950' : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {uiPrefs[opt.key] ? 'On' : 'Off'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'playback' && (
          <div className="flex flex-col gap-5">
            <div>
              <h2 className="text-xl font-extrabold text-white">Playback</h2>
              <p className="text-xs text-slate-400">
                Configure video decoding, autoplay, and preferred audio language.
              </p>
            </div>
            <div className="flex flex-col gap-3">
              {[
                {
                  key: 'autoplayNextEpisode' as const,
                  title: 'Autoplay Next Episode',
                  desc: 'Automatically queue the next episode when watching series.',
                },
                {
                  key: 'hardwareAcceleration' as const,
                  title: 'Hardware Video Acceleration',
                  desc: 'Use hardware decoding on Fire TV, Android TV, and desktop browsers.',
                },
              ].map((opt) => (
                <div
                  key={opt.key}
                  className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/5 p-4"
                >
                  <div>
                    <p className="text-sm font-bold text-white">{opt.title}</p>
                    <p className="text-xs text-slate-400">{opt.desc}</p>
                  </div>
                  <button
                    type="button"
                    tabIndex={0}
                    data-focusable="true"
                    onClick={() => {
                      const next = { ...uiPrefs, [opt.key]: !uiPrefs[opt.key] };
                      setUiPrefs(next);
                      saveUiPrefs(next);
                    }}
                    className={`rounded-full px-4 py-1.5 text-xs font-extrabold focus:ring-2 focus:ring-[#00E5FF] ${
                      uiPrefs[opt.key] ? 'bg-[#00E5FF] text-slate-950' : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {uiPrefs[opt.key] ? 'On' : 'Off'}
                  </button>
                </div>
              ))}
              <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/5 p-4">
                <div>
                  <p className="text-sm font-bold text-white">Player Engine</p>
                  <p className="text-xs text-slate-400">
                    Choose Native Media3 (4K/HEVC hardware playback on Fire TV/Android) or Web Player.
                  </p>
                </div>
                <button
                  type="button"
                  tabIndex={0}
                  data-focusable="true"
                  onClick={() => {
                    const order: PlayerEngineMode[] = ['auto', 'native', 'web'];
                    const nextEngine = order[(order.indexOf(uiPrefs.playerEngine) + 1) % order.length];
                    const next = { ...uiPrefs, playerEngine: nextEngine };
                    setUiPrefs(next);
                    saveUiPrefs(next);
                  }}
                  className="rounded-full bg-[#00E5FF] px-4 py-1.5 text-xs font-extrabold text-slate-950 hover:opacity-90 focus:ring-2 focus:ring-[#00E5FF]"
                >
                  {uiPrefs.playerEngine === 'auto'
                    ? 'Auto (Native on TV/Android)'
                    : uiPrefs.playerEngine === 'native'
                    ? 'Native Media3'
                    : 'Web Player'} ▾
                </button>
              </div>

              <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/5 p-4">
                <div>
                  <p className="text-sm font-bold text-white">Default Audio Language</p>
                  <p className="text-xs text-slate-400">Preferred audio track when multiple languages exist.</p>
                </div>
                <button
                  type="button"
                  tabIndex={0}
                  data-focusable="true"
                  onClick={() => {
                    const order: FluxHubUiPrefs['defaultAudioLang'][] = ['English', 'Original', 'Hindi'];
                    const nextLang = order[(order.indexOf(uiPrefs.defaultAudioLang) + 1) % order.length];
                    const next = { ...uiPrefs, defaultAudioLang: nextLang };
                    setUiPrefs(next);
                    saveUiPrefs(next);
                  }}
                  className="rounded-full bg-white/15 px-4 py-1.5 text-xs font-bold text-white hover:bg-white/25 focus:ring-2 focus:ring-[#00E5FF]"
                >
                  {uiPrefs.defaultAudioLang} ▾
                </button>
              </div>

              <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/5 p-4">
                <div>
                  <p className="text-sm font-bold text-white">Default Subtitle Language</p>
                  <p className="text-xs text-slate-400">Preferred subtitle track on playback start.</p>
                </div>
                <button
                  type="button"
                  tabIndex={0}
                  data-focusable="true"
                  onClick={() => {
                    const order: FluxHubUiPrefs['defaultSubtitleLang'][] = ['Off', 'English', 'Hindi', 'Spanish', 'Auto'];
                    const nextSub = order[(order.indexOf(uiPrefs.defaultSubtitleLang) + 1) % order.length];
                    const next = { ...uiPrefs, defaultSubtitleLang: nextSub };
                    setUiPrefs(next);
                    saveUiPrefs(next);
                  }}
                  className="rounded-full bg-white/15 px-4 py-1.5 text-xs font-bold text-white hover:bg-white/25 focus:ring-2 focus:ring-[#00E5FF]"
                >
                  {uiPrefs.defaultSubtitleLang} ▾
                </button>
              </div>
            </div>
          </div>
        )}

        {tab === 'reading' && (
          <div className="flex flex-col gap-5">
            <div>
              <h2 className="text-xl font-extrabold text-white">Reading</h2>
              <p className="text-xs text-slate-400">
                Control synopsis length, metadata cards, and content rating badges.
              </p>
            </div>
            <div className="flex flex-col gap-3">
              {[
                {
                  key: 'showFullSynopsis' as const,
                  title: 'Show Full Synopsis & Metadata',
                  desc: 'Display cast, runtime, and full plot summaries in the detail view.',
                },
                {
                  key: 'showContentRatings' as const,
                  title: 'Show Score & Language Badges',
                  desc: 'Render score and language pills on Discover and catalog posters.',
                },
              ].map((opt) => (
                <div
                  key={opt.key}
                  className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/5 p-4"
                >
                  <div>
                    <p className="text-sm font-bold text-white">{opt.title}</p>
                    <p className="text-xs text-slate-400">{opt.desc}</p>
                  </div>
                  <button
                    type="button"
                    tabIndex={0}
                    data-focusable="true"
                    onClick={() => {
                      const next = { ...uiPrefs, [opt.key]: !uiPrefs[opt.key] };
                      setUiPrefs(next);
                      saveUiPrefs(next);
                    }}
                    className={`rounded-full px-4 py-1.5 text-xs font-extrabold focus:ring-2 focus:ring-[#00E5FF] ${
                      uiPrefs[opt.key] ? 'bg-[#00E5FF] text-slate-950' : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {uiPrefs[opt.key] ? 'On' : 'Off'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'sources' && (
          <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-extrabold text-white">Sources</h2>
                <p className="text-xs text-slate-400">
                  Manage built-in resolvers (1–70), 5s Parallel Gather Mode, personal servers, Stremio add-ons, and Debrid keys.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['builtin', 'Built-in (1–70)'],
                    ['byol', 'Personal Servers'],
                    ['stremio', `Stremio (${stremioAddons.length})`],
                    ['debrid', 'Debrid'],
                  ] as const
                ).map(([sid, slabel]) => (
                  <button
                    key={sid}
                    type="button"
                    tabIndex={0}
                    data-focusable="true"
                    onClick={() => setSourcesSubTab(sid)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-bold outline-none transition focus:ring-2 focus:ring-[#00E5FF] ${
                      sourcesSubTab === sid
                        ? 'bg-[#00E5FF] text-slate-950'
                        : 'bg-white/10 text-slate-200 hover:bg-white/20'
                    }`}
                  >
                    {slabel}
                  </button>
                ))}
              </div>
            </div>

            {sourcesSubTab === 'builtin' && <BuiltInSourcesManager />}
          </div>
        )}

        {tab === 'sources' && sourcesSubTab === 'byol' && (
          <div className="flex flex-col gap-6">
            <BringYourOwnLibraryHero servers={servers} onOpenModal={(t) => setModalTarget(t)} />

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <button
                type="button"
                onClick={() => setModalTarget('webdav')}
                className="flex flex-col justify-between rounded-2xl border border-white/15 bg-white/5 p-4 text-left transition hover:border-cyan-400"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-extrabold text-white">WebDAV</span>
                  <span className="text-[11px] font-bold text-cyan-300">
                    {servers.webdav.connected ? 'Connected' : 'Optional'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  {servers.webdav.connected ? servers.webdav.serverUrl : 'Web Server URL, Username & Password'}
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIptvMode(iptvConfig.mode);
                  setM3uUrl(iptvConfig.m3uUrl);
                  setXtreamHost(iptvConfig.xtreamHost);
                  setXtreamUser(iptvConfig.xtreamUser);
                  setXtreamPass(iptvConfig.xtreamPass);
                  setEpgUrl(iptvConfig.epgUrl || '');
                  setIptvTestResult(null);
                  setShowIptvModal(true);
                }}
                className="flex flex-col justify-between rounded-2xl border border-white/15 bg-white/5 p-4 text-left transition hover:border-cyan-400"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-extrabold text-white">IPTV VOD / Live TV</span>
                  <span className="text-[11px] font-bold text-cyan-300">
                    {iptvConfig.m3uUrl || iptvConfig.xtreamHost ? 'Configured' : 'Optional'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-400">M3U URL or Xtream Server, Username & Password</p>
              </button>
            </div>
          </div>
        )}

        {tab === 'sources' && sourcesSubTab === 'stremio' && (
          <div className="flex flex-col gap-5">
            <div>
              <h2 className="text-xl font-extrabold text-white">Stremio Addons (manifest.json)</h2>
              <p className="text-xs text-slate-400">
                Add, reorder, test, or toggle manifest.json add-on endpoints used for stream resolution.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                value={newAddonUrl}
                onChange={(e) => setNewAddonUrl(e.target.value)}
                placeholder="https://example.com/manifest.json"
                className="min-w-[260px] flex-1 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
              />
              <button
                type="button"
                disabled={testingAddon}
                onClick={async () => {
                  setTestingAddon(true);
                  const res = await testStremioManifest(newAddonUrl);
                  setTestingAddon(false);
                  setAddonStatus(
                    res.ok
                      ? `Valid manifest: ${res.name} v${res.version}`
                      : res.error || 'Invalid manifest'
                  );
                }}
                className="rounded-full border border-cyan-400/60 bg-cyan-400/10 px-4 py-2 text-xs font-bold text-cyan-300"
              >
                {testingAddon ? 'Testing...' : 'Test Manifest'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  const clean = newAddonUrl.trim();
                  if (!clean.startsWith('http')) {
                    setAddonStatus('Enter a valid http(s):// manifest.json URL.');
                    return;
                  }
                  const res = await testStremioManifest(clean);
                  const next: StremioAddonConfig = {
                    id: `stremio-${Date.now()}`,
                    name: res.ok && res.name ? res.name : 'Custom Addon',
                    manifestUrl: clean,
                    enabled: true,
                    version: res.version,
                  };
                  onSaveAddons([...stremioAddons, next]);
                  setNewAddonUrl('');
                  setAddonStatus(`Added ${next.name}.`);
                }}
                className="rounded-full bg-cyan-400 px-5 py-2 text-xs font-extrabold text-slate-950"
              >
                Add Addon
              </button>
            </div>

            {addonStatus && <p className="text-xs font-semibold text-cyan-300">{addonStatus}</p>}

            <div className="flex flex-col gap-2.5">
              {stremioAddons.length === 0 ? (
                <p className="text-xs text-slate-400">No Stremio add-ons added yet.</p>
              ) : (
                stremioAddons.map((addon, idx) => (
                  <div
                    key={addon.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/5 px-4 py-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-white">
                        {addon.name}{' '}
                        {addon.version && (
                          <span className="text-[11px] font-normal text-slate-400">v{addon.version}</span>
                        )}
                      </p>
                      <p className="truncate text-xs text-slate-400">{addon.manifestUrl}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => {
                          const copy = [...stremioAddons];
                          [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                          onSaveAddons(copy);
                        }}
                        className="rounded-lg bg-white/10 p-1.5 text-slate-300 hover:bg-white/20 disabled:opacity-30"
                        title="Move Up"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === stremioAddons.length - 1}
                        onClick={() => {
                          const copy = [...stremioAddons];
                          [copy[idx + 1], copy[idx]] = [copy[idx], copy[idx + 1]];
                          onSaveAddons(copy);
                        }}
                        className="rounded-lg bg-white/10 p-1.5 text-slate-300 hover:bg-white/20 disabled:opacity-30"
                        title="Move Down"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const copy = stremioAddons.map((a) =>
                            a.id === addon.id ? { ...a, enabled: !a.enabled } : a
                          );
                          onSaveAddons(copy);
                        }}
                        className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                          addon.enabled
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-white/10 text-slate-400'
                        }`}
                      >
                        {addon.enabled ? 'Active' : 'Disabled'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onSaveAddons(stremioAddons.filter((a) => a.id !== addon.id))}
                        className="rounded-lg bg-rose-500/15 p-1.5 text-rose-300 hover:bg-rose-500/25"
                        title="Remove"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {tab === 'sources' && sourcesSubTab === 'debrid' && (
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-extrabold text-white">Debrid & Stream Providers</h2>
                <p className="text-xs text-slate-400">
                  Configure API tokens for Real-Debrid, TorBox, AllDebrid, Premiumize, and Easynews.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onSaveDebrid(debridDraft);
                  setDebridStatus('Saved all Debrid & provider keys.');
                }}
                className="rounded-full bg-cyan-400 px-5 py-2 text-xs font-extrabold text-slate-950"
              >
                Save All
              </button>
            </div>

            {debridStatus && <p className="text-xs font-semibold text-cyan-300">{debridStatus}</p>}

            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {Object.values(debridDraft).map((d) => {
                const visible = Boolean(debridVisible[d.id]);
                return (
                  <div
                    key={d.id}
                    className="flex flex-col gap-2.5 rounded-2xl border border-white/10 bg-white/5 p-4"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-extrabold text-white">{d.name}</span>
                      <button
                        type="button"
                        onClick={() => {
                          const next = {
                            ...debridDraft,
                            [d.id]: { ...d, enabled: !d.enabled },
                          };
                          setDebridDraft(next);
                          onSaveDebrid(next);
                        }}
                        className={`rounded-full px-3 py-0.5 text-[11px] font-bold ${
                          d.enabled
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-white/10 text-slate-400'
                        }`}
                      >
                        {d.enabled ? 'Enabled' : 'Disabled'}
                      </button>
                    </div>

                    <div className="relative">
                      <input
                        type={visible ? 'text' : 'password'}
                        value={d.apiKey}
                        onChange={(e) =>
                          setDebridDraft({
                            ...debridDraft,
                            [d.id]: { ...d, apiKey: e.target.value },
                          })
                        }
                        placeholder="API Key / Token"
                        className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 pr-9 text-xs text-white outline-none focus:border-cyan-400"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setDebridVisible({ ...debridVisible, [d.id]: !visible })
                        }
                        className="absolute right-2.5 top-2 text-slate-400 hover:text-white"
                      >
                        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`truncate text-[11px] font-semibold ${
                          d.statusText?.startsWith('Active') || d.statusText?.startsWith('Connected')
                            ? 'text-emerald-300'
                            : d.statusText?.startsWith('Invalid') || d.statusText?.includes('failed') || d.statusText?.includes('blocked')
                              ? 'text-rose-300'
                              : 'text-slate-400'
                        }`}
                      >
                        {d.statusText || 'Optional'}
                      </span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          disabled={testingDebridId === d.id}
                          onClick={async () => {
                            setTestingDebridId(d.id);
                            const res = await testDebridApiKey(d.id, d.apiKey);
                            setTestingDebridId(null);
                            const next = {
                              ...debridDraft,
                              [d.id]: { ...d, enabled: res.ok, statusText: res.statusText },
                            };
                            setDebridDraft(next);
                            onSaveDebrid(next);
                          }}
                          className="rounded-full border border-cyan-400/50 px-3 py-1 text-[11px] font-bold text-cyan-300 hover:bg-cyan-400/15 disabled:opacity-50"
                        >
                          {testingDebridId === d.id ? 'Testing...' : 'Test Key'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const next = {
                              ...debridDraft,
                              [d.id]: { ...d, enabled: Boolean(d.apiKey.trim()) },
                            };
                            setDebridDraft(next);
                            onSaveDebrid(next);
                            setDebridStatus(`Saved ${d.name}.`);
                          }}
                          className="rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold text-white hover:bg-white/25"
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'devices_backup' && (
          <div className="flex flex-col gap-6">
            <div>
              <h2 className="text-xl font-extrabold text-white">Link TV / Send to TV</h2>
              <p className="text-xs text-slate-400">
                One-tap 6-digit setup push from phone/tablet to Fire TV, or export/import fluxhub_config.json.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <TvLinkReceiver onReceiveSetup={onReceiveTvSetup} />
              <SendToTvCard
                profiles={profiles}
                activeProfileId={activeProfileId}
                servers={servers}
                iptvConfig={iptvConfig}
                stremioAddons={stremioAddons}
                debridConfigs={debridConfigs}
                watchlistIds={watchlistIds}
                smtpConfig={smtpConfig}
              />
            </div>

            {qrStatus && (
              <div className="rounded-xl border border-cyan-400/30 bg-cyan-400/10 px-4 py-2.5 text-xs font-semibold text-cyan-200">
                {qrStatus}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {/* Link a TV / Tablet */}
              <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/5 p-4">
                <h3 className="text-sm font-extrabold text-white">1. Link a TV / Tablet</h3>
                <p className="text-xs text-slate-400">
                  Enter the 6-digit pairing PIN displayed on your Fire TV Stick to push all saved servers, Stremio addons, IPTV, and Debrid keys.
                </p>
                <input
                  value={tvPin}
                  onChange={(e) => setTvPin(e.target.value)}
                  placeholder="Enter TV Pairing Code (e.g. 482910)"
                  className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handlePushToTv}
                    className="rounded-full bg-cyan-400 px-4 py-2 text-xs font-extrabold text-slate-950"
                  >
                    Push Config to TV
                  </button>
                  <button
                    type="button"
                    onClick={handlePullFromCode}
                    className="rounded-full bg-white/10 px-4 py-2 text-xs font-bold text-white hover:bg-white/20"
                  >
                    Pull from Code
                  </button>
                </div>
              </div>

              {/* Show QR Code for This Device */}
              <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/5 p-4">
                <h3 className="text-sm font-extrabold text-white">2. Show QR Code for This Device</h3>
                <p className="text-xs text-slate-400">
                  Generate a QR code + 6-digit PIN so your phone or tablet can push or pull your configuration.
                </p>
                {deviceQrDataUrl && (
                  <div className="flex items-center gap-4">
                    <img
                      src={deviceQrDataUrl}
                      alt="FluxHub Pairing QR"
                      className="h-32 w-32 rounded-xl border border-white/20 bg-white p-1"
                    />
                    <div>
                      <p className="text-xs text-slate-400">Pairing PIN</p>
                      <p className="text-2xl font-black tracking-widest text-cyan-300">{devicePin}</p>
                    </div>
                  </div>
                )}
                <button
                  type="button"
                  onClick={handleGenerateDeviceQr}
                  className="w-fit rounded-full bg-white/15 px-4 py-2 text-xs font-bold text-white hover:bg-white/25"
                >
                  {deviceQrDataUrl ? 'Regenerate QR Code' : 'Generate QR Code'}
                </button>
              </div>
            </div>

            {/* Config Backup (Export / Import JSON) */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/5 p-4">
              <div>
                <h3 className="text-sm font-extrabold text-white">3. Config Backup (fluxhub_config.json)</h3>
                <p className="text-xs text-slate-400">
                  Compatible with FluxHub Fire TV DataStore & WebDAV backup schema.
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="flex items-center gap-1.5 rounded-full bg-white/15 px-4 py-2 text-xs font-bold text-white hover:bg-white/25"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export JSON</span>
                </button>
                <label className="flex cursor-pointer items-center gap-1.5 rounded-full bg-cyan-400 px-4 py-2 text-xs font-extrabold text-slate-950">
                  <Upload className="h-3.5 w-3.5" />
                  <span>Import JSON</span>
                  <input type="file" accept=".json,application/json" onChange={handleImportFile} className="hidden" />
                </label>
              </div>
            </div>
          </div>
        )}

        {tab === 'account' && (
          <div className="flex flex-col gap-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-extrabold text-white">Profiles & Firebase Cloud Sync</h2>
                <p className="text-xs text-slate-400">
                  Project: <span className="text-cyan-300">my-streaming-apps-cloud</span> · Syncs Profiles, PINs, Watchlist, Continue Watching & Servers.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenProfiles}
                className="rounded-full bg-white/15 px-4 py-2 text-xs font-bold text-white hover:bg-white/25"
              >
                Manage / Switch Profiles ({profiles.length})
              </button>
            </div>

            {cloudStatus && (
              <div className="rounded-xl border border-cyan-400/30 bg-cyan-400/10 px-4 py-2.5 text-xs font-semibold text-cyan-200">
                {cloudStatus}
              </div>
            )}

            {/* Cloud Sync ID + Explicit Push & Pull */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/5 p-4">
                <h3 className="text-sm font-extrabold text-white">1. Cloud Sync ID (No Login Required)</h3>
                <p className="text-xs text-slate-400">
                  Create a new Sync ID or enter an existing Sync ID from Fire TV, Android TV, or tablet.
                </p>

                <div className="flex flex-wrap gap-2">
                  <input
                    value={syncIdInput}
                    onChange={(e) => setSyncIdInput(e.target.value.toUpperCase())}
                    placeholder="Enter Sync ID (e.g. FH-7X9K2M)"
                    className="min-w-[180px] flex-1 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold tracking-wider text-white outline-none focus:border-cyan-400"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!syncIdInput.trim()) return;
                      setCloudSyncId(syncIdInput);
                      setLocalSyncId(syncIdInput.trim().toUpperCase());
                      setCloudStatus(`Linked Cloud Sync ID: ${syncIdInput.trim().toUpperCase()}`);
                    }}
                    className="rounded-full bg-white/15 px-4 py-2 text-xs font-bold text-white hover:bg-white/25"
                  >
                    Connect ID
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const newId = generateNewCloudSyncId();
                      setLocalSyncId(newId);
                      setSyncIdInput(newId);
                      const qr = await QRCode.toDataURL(`https://fluxhub-tv.web.app/?syncId=${newId}`, {
                        width: 160,
                        margin: 1,
                      });
                      setSyncQrUrl(qr);
                      await pushCloudSyncVault({
                        syncId: newId,
                        profiles,
                        activeProfileId,
                        servers,
                        iptv: iptvConfig,
                        addons: stremioAddons,
                        debrid: debridConfigs,
                        smtp: smtpDraft,
                        firebaseUser,
                      })
                        .then((ts) => {
                          setLastPushed(ts);
                          setCloudStatus(`Created & initialized Cloud Sync ID: ${newId}`);
                        })
                        .catch((err) => setCloudStatus(err.message));
                    }}
                    className="rounded-full bg-cyan-400 px-4 py-2 text-xs font-extrabold text-slate-950"
                  >
                    Create New Cloud Sync ID
                  </button>

                  {cloudSyncId && (
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(cloudSyncId);
                        setCloudStatus(`Copied Sync ID ${cloudSyncId} to clipboard.`);
                      }}
                      className="rounded-full bg-white/10 px-3.5 py-2 text-xs font-bold text-cyan-300 hover:bg-white/20"
                    >
                      Copy ({cloudSyncId})
                    </button>
                  )}
                </div>

                {syncQrUrl && (
                  <img src={syncQrUrl} alt="Cloud Sync ID QR" className="h-28 w-28 rounded-xl bg-white p-1" />
                )}
              </div>

              {/* Explicit Push to Cloud & Pull from Cloud */}
              <div className="flex flex-col justify-between gap-3 rounded-2xl border border-white/10 bg-white/5 p-4">
                <div>
                  <h3 className="text-sm font-extrabold text-white">2. Push & Pull Cloud Vault</h3>
                  <p className="mt-1 text-xs text-slate-400">
                    Active Sync ID: <strong className="text-cyan-300">{cloudSyncId || 'Not set'}</strong>
                  </p>
                  <div className="mt-3 flex flex-col gap-1 text-xs text-slate-300">
                    <span>Last Pushed: <strong className="text-white">{lastPushed}</strong></span>
                    <span>Last Pulled: <strong className="text-white">{lastPulled}</strong></span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={syncing}
                    onClick={async () => {
                      const targetId = syncIdInput.trim() || cloudSyncId;
                      if (!targetId) {
                        setCloudStatus('Create or enter a Cloud Sync ID first.');
                        return;
                      }
                      setSyncing(true);
                      try {
                        const ts = await pushCloudSyncVault({
                          syncId: targetId,
                          profiles,
                          activeProfileId,
                          servers,
                          iptv: iptvConfig,
                          addons: stremioAddons,
                          debrid: debridConfigs,
                          smtp: smtpDraft,
                          firebaseUser,
                        });
                        setLastPushed(ts);
                        setCloudStatus(`Pushed ${profiles.length} profile(s) & all servers to ${targetId}.`);
                      } catch (e) {
                        setCloudStatus(e instanceof Error ? e.message : 'Push failed');
                      } finally {
                        setSyncing(false);
                      }
                    }}
                    className="flex items-center gap-1.5 rounded-full bg-cyan-400 px-4 py-2 text-xs font-extrabold text-slate-950 disabled:opacity-50"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Push to Cloud</span>
                  </button>

                  <button
                    type="button"
                    disabled={syncing}
                    onClick={async () => {
                      const targetId = syncIdInput.trim() || cloudSyncId;
                      if (!targetId) {
                        setCloudStatus('Enter a Cloud Sync ID first.');
                        return;
                      }
                      setSyncing(true);
                      try {
                        const pulled = await pullCloudSyncVault({
                          syncId: targetId,
                          currentServers: servers,
                          currentIptv: iptvConfig,
                          currentAddons: stremioAddons,
                          currentDebrid: debridConfigs,
                          firebaseUser,
                        });
                        setLastPulled(pulled.pulledAt);
                        if (pulled.smtp) setSmtpDraft(pulled.smtp);
                        onApplyImportedConfig(
                          pulled.servers,
                          pulled.iptv,
                          pulled.addons,
                          pulled.debrid,
                          pulled.profiles,
                          pulled.activeProfileId,
                          pulled.smtp
                        );
                        setCloudStatus(`Pulled profiles & connections from ${targetId}.`);
                      } catch (e) {
                        setCloudStatus(e instanceof Error ? e.message : 'Pull failed');
                      } finally {
                        setSyncing(false);
                      }
                    }}
                    className="flex items-center gap-1.5 rounded-full bg-white/15 px-4 py-2 text-xs font-bold text-white hover:bg-white/25 disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Pull from Cloud</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'about' && (
          <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-col gap-1.5">
                <h2 className="text-xl font-extrabold text-white">FluxHub Web</h2>
                <p className="text-xs text-slate-300">Version 0.3.10 (Aligned with FluxHub Fire TV v0.5.35 · Build 40)</p>
                <p className="text-xs text-slate-400">
                  React + TypeScript + Vite + Tailwind CSS + hls.js · 100% Ad-Free
                </p>
              </div>
              {typeof (window as unknown as { FluxHubAndroid?: { checkForUpdates?: () => void } })
                .FluxHubAndroid?.checkForUpdates === 'function' && (
                <button
                  type="button"
                  onClick={() =>
                    (
                      window as unknown as { FluxHubAndroid: { checkForUpdates: () => void } }
                    ).FluxHubAndroid.checkForUpdates()
                  }
                  className="flex items-center gap-1.5 rounded-full bg-cyan-400 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-cyan-300"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Check for Android / Fire TV Update</span>
                </button>
              )}
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-cyan-300">
                Disclaimer &amp; Sources Notice
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                FluxHub is a personal media aggregator and player interface. FluxHub does not host,
                store, or distribute any media files. All catalogs, metadata, and playback streams come
                exclusively from user-configured sources, personal servers (Emby, Jellyfin, WebDAV),
                Xtream Codes / IPTV playlists, Stremio addons, or public metadata APIs (TMDB).
              </p>
            </div>

            <DownloaderCard />

            {/* SMTP & Release Notification Settings */}
            <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/5 p-4">
              <h3 className="text-sm font-extrabold text-white">SMTP & Release Notification Settings</h3>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <input
                  value={smtpDraft.host}
                  onChange={(e) => setSmtpDraft({ ...smtpDraft, host: e.target.value })}
                  placeholder="SMTP Host (e.g. smtp.gmail.com)"
                  className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
                />
                <input
                  type="number"
                  value={smtpDraft.port}
                  onChange={(e) => setSmtpDraft({ ...smtpDraft, port: Number(e.target.value) || 587 })}
                  placeholder="Port (587)"
                  className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
                />
                <input
                  value={smtpDraft.username}
                  onChange={(e) => setSmtpDraft({ ...smtpDraft, username: e.target.value })}
                  placeholder="SMTP Username"
                  className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
                />
                <input
                  type="password"
                  value={smtpDraft.password}
                  onChange={(e) => setSmtpDraft({ ...smtpDraft, password: e.target.value })}
                  placeholder="SMTP Password / App Key"
                  className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
                />
                <input
                  value={smtpDraft.sender}
                  onChange={(e) => setSmtpDraft({ ...smtpDraft, sender: e.target.value })}
                  placeholder="Sender Email"
                  className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
                />
                <input
                  value={smtpDraft.recipient}
                  onChange={(e) => setSmtpDraft({ ...smtpDraft, recipient: e.target.value })}
                  placeholder="Recipient Email"
                  className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
                />
              </div>
              <input
                value={smtpDraft.relayUrl}
                onChange={(e) => setSmtpDraft({ ...smtpDraft, relayUrl: e.target.value })}
                placeholder="SMTP Relay URL (https://...)"
                className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
              />
              {smtpStatus && <p className="text-xs font-semibold text-cyan-300">{smtpStatus}</p>}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    saveLocalSmtp(smtpDraft);
                    onSaveSmtp(smtpDraft);
                    setSmtpStatus('Saved SMTP settings.');
                  }}
                  className="rounded-full bg-white/15 px-4 py-1.5 text-xs font-bold text-white hover:bg-white/25"
                >
                  Save SMTP
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    saveLocalSmtp(smtpDraft);
                    onSaveSmtp(smtpDraft);
                    const res = await sendTestSmtpEmail(smtpDraft);
                    setSmtpStatus(res.message);
                  }}
                  className="rounded-full border border-cyan-400/60 bg-cyan-400/10 px-4 py-1.5 text-xs font-bold text-cyan-300"
                >
                  Test Email
                </button>
              </div>
            </div>

            {/* Optional Email/Password Firebase Auth */}
            <div className="flex max-w-md flex-col gap-3 rounded-2xl border border-white/10 bg-white/5 p-4">
              <h3 className="text-sm font-extrabold text-white">Legacy Firebase Email Account (Optional)</h3>
              {firebaseUser ? (
                <div className="flex flex-col gap-3">
                  <p className="text-xs text-slate-300">
                    Signed in as <strong className="text-white">{firebaseUser.email}</strong>
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={syncing}
                      onClick={async () => {
                        setSyncing(true);
                        await onSyncNow();
                        setSyncing(false);
                        setCloudStatus('Synced with Firebase account.');
                      }}
                      className="flex items-center gap-1.5 rounded-full bg-cyan-400 px-4 py-2 text-xs font-extrabold text-slate-950"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>{syncing ? 'Syncing...' : 'Sync Account'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => firebaseSignOut()}
                      className="flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-2 text-xs font-bold text-white hover:bg-white/20"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-2.5">
                  <input
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email"
                    className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                  />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Password"
                    className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await firebaseSignIn(email, password);
                          setCloudStatus('Signed in & synced.');
                        } catch (e) {
                          setCloudStatus(e instanceof Error ? e.message : 'Sign-in failed');
                        }
                      }}
                      className="rounded-full bg-cyan-400 px-4 py-2 text-xs font-extrabold text-slate-950"
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await firebaseSignUp(email, password);
                          setCloudStatus('Account created & signed in.');
                        } catch (e) {
                          setCloudStatus(e instanceof Error ? e.message : 'Sign-up failed');
                        }
                      }}
                      className="rounded-full bg-white/10 px-4 py-2 text-xs font-bold text-white hover:bg-white/20"
                    >
                      Create Account
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {modalTarget && (
        <ServerLoginModal
          serverType={modalTarget}
          initial={servers[modalTarget]}
          onSave={onSaveServer}
          onClose={() => setModalTarget(null)}
        />
      )}

      {showIptvModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSaveIptv({ mode: iptvMode, m3uUrl, xtreamHost, xtreamUser, xtreamPass, epgUrl: epgUrl.trim() });
              setShowIptvModal(false);
            }}
            className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0b1324] p-6 shadow-2xl"
          >
            <h3 className="mb-3 text-lg font-extrabold text-white">IPTV VOD / Live TV Configuration</h3>
            <div className="mb-3 flex gap-2">
              {(['m3u', 'xtream'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setIptvMode(m)}
                  className={`rounded-full px-3 py-1 text-xs font-bold ${
                    iptvMode === m ? 'bg-cyan-400 text-slate-950' : 'bg-white/10 text-slate-300'
                  }`}
                >
                  {m === 'm3u' ? 'M3U URL' : 'Xtream Codes'}
                </button>
              ))}
            </div>
            <div className="flex flex-col gap-2.5">
              {iptvMode === 'm3u' ? (
                <label className="text-xs font-semibold text-slate-300">
                  Server / M3U Playlist URL
                  <input
                    value={m3uUrl}
                    onChange={(e) => setM3uUrl(e.target.value)}
                    placeholder="https://.../playlist.m3u"
                    className="mt-1 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                  />
                </label>
              ) : (
                <label className="text-xs font-semibold text-slate-300">
                  Server URL
                  <input
                    value={xtreamHost}
                    onChange={(e) => setXtreamHost(e.target.value)}
                    placeholder="http://server:port"
                    className="mt-1 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                  />
                </label>
              )}
              <label className="text-xs font-semibold text-slate-300">
                Username
                <input
                  value={xtreamUser}
                  onChange={(e) => setXtreamUser(e.target.value)}
                  placeholder={iptvMode === 'm3u' ? 'Username (optional for M3U)' : 'Username'}
                  className="mt-1 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                />
              </label>
              <label className="text-xs font-semibold text-slate-300">
                Password
                <div className="relative mt-1">
                  <input
                    type={iptvPassVisible ? 'text' : 'password'}
                    value={xtreamPass}
                    onChange={(e) => setXtreamPass(e.target.value)}
                    placeholder={iptvMode === 'm3u' ? 'Password (optional for M3U)' : 'Password'}
                    className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 pr-10 text-sm text-white outline-none focus:border-cyan-400"
                  />
                  <button
                    type="button"
                    onClick={() => setIptvPassVisible(!iptvPassVisible)}
                    className="absolute right-2.5 top-2 text-slate-400 hover:text-white"
                  >
                    {iptvPassVisible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </label>
              <label className="text-xs font-semibold text-slate-300">
                EPG URL (Optional)
                <input
                  value={epgUrl}
                  onChange={(e) => setEpgUrl(e.target.value)}
                  placeholder={
                    iptvMode === 'xtream'
                      ? 'Auto: /xmltv.php?username=...&password=...'
                      : 'https://.../epg.xml'
                  }
                  className="mt-1 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                />
              </label>
            </div>

            {iptvTestResult && (
              <div
                className={`mt-3 rounded-xl px-3 py-2 text-xs font-semibold ${
                  iptvTestResult.ok
                    ? 'border border-emerald-400/30 bg-emerald-500/15 text-emerald-300'
                    : 'border border-rose-400/30 bg-rose-500/15 text-rose-300'
                }`}
              >
                {iptvTestResult.text}
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={iptvTesting}
                onClick={async () => {
                  setIptvTesting(true);
                  const res = await testIptvConnection({
                    mode: iptvMode,
                    m3uUrl,
                    xtreamHost,
                    xtreamUser,
                    xtreamPass,
                  });
                  setIptvTesting(false);
                  setIptvTestResult({ ok: res.ok, text: res.message });
                }}
                className="rounded-full border border-cyan-400/60 bg-cyan-400/10 px-4 py-2 text-xs font-bold text-cyan-300"
              >
                {iptvTesting ? 'Testing...' : 'Test Connection'}
              </button>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowIptvModal(false)}
                  className="rounded-full bg-white/10 px-4 py-2 text-xs font-bold text-slate-200"
                >
                  Cancel
                </button>
                <button type="submit" className="rounded-full bg-cyan-400 px-5 py-2 text-xs font-extrabold text-slate-950">
                  Save
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
