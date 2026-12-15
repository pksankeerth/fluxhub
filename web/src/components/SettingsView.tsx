import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowDown,
  ArrowUp,
  Cloud,
  Download,
  Eye,
  EyeOff,
  Info,
  Key,
  Library,
  LogOut,
  Puzzle,
  QrCode,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  DebridConfig,
  DebridServiceId,
  IptvConfig,
  ServerConnection,
  ServerType,
  StremioAddonConfig,
} from '../types';
import {
  createWebPairingSession,
  exportMasterConfigJson,
  firebaseSignIn,
  firebaseSignOut,
  firebaseSignUp,
  importMasterConfigJson,
  pullPairingSession,
  pushPairingSessionToTv,
  type FirebaseUser,
} from '../services/firebaseSync';
import {
  testDebridApiKey,
  testIptvConnection,
  testStremioManifest,
} from '../services/streamResolver';
import { BringYourOwnLibraryHero, ServerLoginModal } from './LibraryViews';

export type SettingsTab = 'byol' | 'stremio' | 'debrid' | 'qr_link' | 'cloud' | 'about';

interface SettingsViewProps {
  initialTab?: SettingsTab;
  servers: Record<ServerType, ServerConnection>;
  iptvConfig: IptvConfig;
  stremioAddons: StremioAddonConfig[];
  debridConfigs: Record<DebridServiceId, DebridConfig>;
  firebaseUser: FirebaseUser | null;
  onSaveServer: (conn: ServerConnection) => void;
  onSaveIptv: (cfg: IptvConfig) => void;
  onSaveAddons: (addons: StremioAddonConfig[]) => void;
  onSaveDebrid: (debrid: Record<DebridServiceId, DebridConfig>) => void;
  onApplyImportedConfig: (
    servers: Record<ServerType, ServerConnection>,
    iptv: IptvConfig,
    addons: StremioAddonConfig[],
    debrid: Record<DebridServiceId, DebridConfig>
  ) => void;
  onSyncNow: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  initialTab = 'byol',
  servers,
  iptvConfig,
  stremioAddons,
  debridConfigs,
  firebaseUser,
  onSaveServer,
  onSaveIptv,
  onSaveAddons,
  onSaveDebrid,
  onApplyImportedConfig,
  onSyncNow,
}) => {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [modalTarget, setModalTarget] = useState<ServerType | null>(null);
  const [showIptvModal, setShowIptvModal] = useState(false);

  // Firebase Auth state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [cloudStatus, setCloudStatus] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  // IPTV 6-control state
  const [iptvMode, setIptvMode] = useState<'m3u' | 'xtream'>(iptvConfig.mode);
  const [m3uUrl, setM3uUrl] = useState(iptvConfig.m3uUrl);
  const [xtreamHost, setXtreamHost] = useState(iptvConfig.xtreamHost);
  const [xtreamUser, setXtreamUser] = useState(iptvConfig.xtreamUser);
  const [xtreamPass, setXtreamPass] = useState(iptvConfig.xtreamPass);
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
            ['byol', 'Bring Your Own Library', Library],
            ['stremio', 'Stremio Addons', Puzzle],
            ['debrid', 'Debrid & Providers', Key],
            ['qr_link', 'QR Code & Link to TV', QrCode],
            ['cloud', 'Firebase Cloud Sync', Cloud],
            ['about', 'About FluxHub Web', Info],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-bold transition ${
              tab === id
                ? 'bg-cyan-400/20 text-white ring-1 ring-cyan-400/50'
                : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <Icon className="h-4 w-4 text-cyan-400" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* Right Detail Pane */}
      <div className="flex-1 overflow-y-auto rounded-2xl border border-white/10 bg-white/5 p-6 backdrop-blur-xl no-scrollbar">
        {tab === 'byol' && (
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

        {tab === 'stremio' && (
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

        {tab === 'debrid' && (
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
                      <span className="truncate text-[11px] text-slate-400">
                        {d.statusText || 'Optional'}
                      </span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await testDebridApiKey(d.id, d.apiKey);
                            const next = {
                              ...debridDraft,
                              [d.id]: { ...d, enabled: res.ok, statusText: res.statusText },
                            };
                            setDebridDraft(next);
                            onSaveDebrid(next);
                          }}
                          className="rounded-full border border-cyan-400/50 px-3 py-1 text-[11px] font-bold text-cyan-300 hover:bg-cyan-400/15"
                        >
                          Test Key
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

        {tab === 'qr_link' && (
          <div className="flex flex-col gap-6">
            <div>
              <h2 className="text-xl font-extrabold text-white">QR Code & Link to TV</h2>
              <p className="text-xs text-slate-400">
                Push all configured providers to your Fire TV Stick or export/import fluxhub_config.json.
              </p>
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

        {tab === 'cloud' && (
          <div className="flex max-w-md flex-col gap-4">
            <div>
              <h2 className="text-xl font-extrabold text-white">Firebase Cloud Sync</h2>
              <p className="text-xs text-slate-400">
                Project: <span className="text-cyan-300">my-streaming-apps-cloud</span> · Syncs My List & all providers.
              </p>
            </div>

            {firebaseUser ? (
              <div className="flex flex-col gap-3 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-4">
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
                      setCloudStatus('Synced with Firebase.');
                    }}
                    className="flex items-center gap-1.5 rounded-full bg-cyan-400 px-4 py-2 text-xs font-extrabold text-slate-950"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>{syncing ? 'Syncing...' : 'Sync Now'}</span>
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
              <div className="flex flex-col gap-3">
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

            {cloudStatus && <p className="text-xs text-cyan-300">{cloudStatus}</p>}
          </div>
        )}

        {tab === 'about' && (
          <div className="flex flex-col gap-2">
            <h2 className="text-xl font-extrabold text-white">FluxHub Web</h2>
            <p className="text-xs text-slate-300">Version 0.1.2 (Aligned with FluxHub Fire TV v0.5.18)</p>
            <p className="text-xs text-slate-400">
              React + TypeScript + Vite + Tailwind CSS + hls.js · 100% Ad-Free
            </p>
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
              onSaveIptv({ mode: iptvMode, m3uUrl, xtreamHost, xtreamUser, xtreamPass });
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
            {iptvMode === 'm3u' ? (
              <label className="text-xs font-semibold text-slate-300">
                M3U Playlist URL
                <input
                  value={m3uUrl}
                  onChange={(e) => setM3uUrl(e.target.value)}
                  placeholder="https://.../playlist.m3u"
                  className="mt-1 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                />
              </label>
            ) : (
              <div className="flex flex-col gap-2.5">
                <label className="text-xs font-semibold text-slate-300">
                  Web Server URL
                  <input
                    value={xtreamHost}
                    onChange={(e) => setXtreamHost(e.target.value)}
                    placeholder="http://server:port"
                    className="mt-1 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-300">
                  Username
                  <input
                    value={xtreamUser}
                    onChange={(e) => setXtreamUser(e.target.value)}
                    placeholder="Username"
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
                      placeholder="Password"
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
              </div>
            )}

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
