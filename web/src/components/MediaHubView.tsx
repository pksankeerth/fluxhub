import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Cloud,
  Download,
  Eye,
  EyeOff,
  Key,
  Layers,
  Puzzle,
  QrCode,
  Trash2,
  Upload,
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
  exportMasterConfigJson,
  generateNewCloudSyncId,
  getCloudSyncId,
  importMasterConfigJson,
  loadLocalSmtp,
  pullCloudSyncVault,
  pullPairingSession,
  pushCloudSyncVault,
  setCloudSyncId,
  type TvTransferPayload,
} from '../services/firebaseSync';
import { testDebridApiKey, testStremioManifest } from '../services/streamResolver';
import { DownloaderCard } from './DownloaderCard';
import { SendToTvCard, TvLinkReceiver } from './TvTransferPanel';

interface MediaHubViewProps {
  profiles: FloxProfile[];
  activeProfileId: string;
  watchlistIds: string[];
  smtpConfig?: SmtpConfig;
  servers: Record<ServerType, ServerConnection>;
  iptvConfig: IptvConfig;
  stremioAddons: StremioAddonConfig[];
  debridConfigs: Record<DebridServiceId, DebridConfig>;
  onSaveAddons: (addons: StremioAddonConfig[]) => void;
  onSaveDebrid: (debrid: Record<DebridServiceId, DebridConfig>) => void;
  onApplyImportedConfig: (
    servers: Record<ServerType, ServerConnection>,
    iptv: IptvConfig,
    addons: StremioAddonConfig[],
    debrid: Record<DebridServiceId, DebridConfig>
  ) => void;
  onReceiveTvSetup: (payload: TvTransferPayload) => void;
}

export const MediaHubView: React.FC<MediaHubViewProps> = ({
  profiles,
  activeProfileId,
  watchlistIds,
  smtpConfig,
  servers,
  iptvConfig,
  stremioAddons,
  debridConfigs,
  onSaveAddons,
  onSaveDebrid,
  onApplyImportedConfig,
  onReceiveTvSetup,
}) => {
  const [section, setSection] = useState<'qr' | 'stremio' | 'debrid' | 'backup'>('qr');

  // Firebase Cloud Sync & QR Link to TV
  const [syncIdInput, setSyncIdInput] = useState<string>(() => getCloudSyncId());
  const [cloudBusy, setCloudBusy] = useState(false);
  const [qrStatus, setQrStatus] = useState<string | null>(null);

  // Stremio Addons
  const [newAddonUrl, setNewAddonUrl] = useState('');
  const [addonStatus, setAddonStatus] = useState<string | null>(null);
  const [testingAddon, setTestingAddon] = useState(false);

  // Debrid
  const [debridDraft, setDebridDraft] = useState<Record<DebridServiceId, DebridConfig>>(debridConfigs);
  const [debridVisible, setDebridVisible] = useState<Record<string, boolean>>({});
  const [debridStatus, setDebridStatus] = useState<string | null>(null);
  const [testingDebridId, setTestingDebridId] = useState<string | null>(null);
  const activeDebridCount = Object.values(debridDraft).filter(
    (d) => d.enabled && Boolean(d.apiKey.trim())
  ).length;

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
    <div className="flex h-full flex-col gap-5 overflow-y-auto px-5 pb-12 pt-5 no-scrollbar">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Layers className="h-6 w-6 text-cyan-400" />
          <div>
            <h1 className="text-2xl font-extrabold text-white">MediaHUB</h1>
            <p className="text-xs text-slate-400">
              QR Link-to-TV · Stremio Add-ons · Debrid Resolvers · Config Backup
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['qr', 'Send to TV / Link', QrCode],
              ['stremio', `Stremio (${stremioAddons.length})`, Puzzle],
              ['debrid', `Debrid & Providers (${activeDebridCount})`, Key],
              ['backup', 'Backup & Restore', Download],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                section === id
                  ? 'bg-cyan-400 text-slate-950'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Firebase Cloud Sync Bar (Always visible at top of MediaHUB) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-cyan-400/25 bg-gradient-to-r from-cyan-500/10 via-slate-900/70 to-slate-950/90 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <Cloud className="h-4 w-4 text-cyan-400" />
          <div>
            <p className="text-xs font-extrabold text-white">
              Firebase Cloud Sync · <span className="text-cyan-300">my-streaming-apps-cloud</span>
            </p>
            <p className="text-[11px] text-slate-400">
              Active Sync ID: <strong className="text-white">{syncIdInput || 'Not set'}</strong>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            value={syncIdInput}
            onChange={(e) => setSyncIdInput(e.target.value.toUpperCase())}
            placeholder="Sync ID (e.g. FH-7X9K2M)"
            className="w-40 rounded-xl border border-white/15 bg-black/30 px-3 py-1.5 text-xs font-bold tracking-wider text-white outline-none focus:border-cyan-400"
          />
          <button
            type="button"
            onClick={() => {
              const id = generateNewCloudSyncId();
              setSyncIdInput(id);
              setCloudSyncId(id);
              setQrStatus(`Generated Sync ID: ${id}`);
            }}
            className="rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[11px] font-bold text-slate-200 hover:bg-white/20"
          >
            New ID
          </button>
          <button
            type="button"
            disabled={cloudBusy}
            onClick={async () => {
              const id = (syncIdInput || generateNewCloudSyncId()).trim().toUpperCase();
              setSyncIdInput(id);
              setCloudSyncId(id);
              setCloudBusy(true);
              try {
                await pushCloudSyncVault({
                  syncId: id,
                  profiles,
                  activeProfileId,
                  servers,
                  iptv: iptvConfig,
                  addons: stremioAddons,
                  debrid: debridConfigs,
                  smtp: smtpConfig || loadLocalSmtp(),
                });
                setQrStatus(`Pushed profiles & settings to Firebase (${id}).`);
              } catch (err) {
                setQrStatus(err instanceof Error ? err.message : 'Push to Cloud failed.');
              } finally {
                setCloudBusy(false);
              }
            }}
            className="flex items-center gap-1 rounded-full bg-cyan-400 px-3.5 py-1.5 text-[11px] font-extrabold text-slate-950 hover:bg-cyan-300 disabled:opacity-50"
          >
            <Upload className="h-3 w-3" />
            <span>Push to Cloud</span>
          </button>
          <button
            type="button"
            disabled={cloudBusy || !syncIdInput.trim()}
            onClick={async () => {
              const id = syncIdInput.trim().toUpperCase();
              setCloudSyncId(id);
              setCloudBusy(true);
              try {
                const pulled = await pullCloudSyncVault({
                  syncId: id,
                  currentServers: servers,
                  currentIptv: iptvConfig,
                  currentAddons: stremioAddons,
                  currentDebrid: debridConfigs,
                });
                onApplyImportedConfig(pulled.servers, pulled.iptv, pulled.addons, pulled.debrid);
                setQrStatus(`Pulled config from Firebase (${id}) at ${pulled.pulledAt}.`);
              } catch (err) {
                setQrStatus(err instanceof Error ? err.message : 'Pull from Cloud failed.');
              } finally {
                setCloudBusy(false);
              }
            }}
            className="flex items-center gap-1 rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 text-[11px] font-bold text-white hover:bg-white/20 disabled:opacity-50"
          >
            <Download className="h-3 w-3" />
            <span>Pull from Cloud</span>
          </button>
        </div>
      </div>

      {qrStatus && (
        <div className="rounded-xl border border-cyan-400/30 bg-cyan-400/10 px-4 py-2.5 text-xs font-semibold text-cyan-200">
          {qrStatus}
        </div>
      )}

      {section === 'qr' && (
        <div className="flex flex-col gap-4">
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
              onPullFromCode={async (pin) => {
                const json = await pullPairingSession(pin);
                if (!json) {
                  throw new Error(`No config found for code ${pin}.`);
                }
                const res = importMasterConfigJson(json, servers, iptvConfig, stremioAddons, debridConfigs);
                onApplyImportedConfig(res.servers, res.iptv, res.addons, res.debrid);
                setQrStatus(`Pulled ${res.importedCount} provider(s) from code ${pin}.`);
              }}
            />
          </div>

          <DownloaderCard />
        </div>
      )}

      {section === 'stremio' && (
        <div className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-white/5 p-5">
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
                  res.ok ? `Valid manifest: ${res.name} v${res.version}` : res.error || 'Invalid manifest'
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
          <div className="flex flex-col gap-2">
            {stremioAddons.map((addon, idx) => (
              <div
                key={addon.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-white">{addon.name}</p>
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
                    className="rounded-lg bg-white/10 p-1.5 text-slate-300 disabled:opacity-30"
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
                    className="rounded-lg bg-white/10 p-1.5 text-slate-300 disabled:opacity-30"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onSaveAddons(
                        stremioAddons.map((a) => (a.id === addon.id ? { ...a, enabled: !a.enabled } : a))
                      )
                    }
                    className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                      addon.enabled ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10 text-slate-400'
                    }`}
                  >
                    {addon.enabled ? 'Active' : 'Disabled'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSaveAddons(stremioAddons.filter((a) => a.id !== addon.id))}
                    className="rounded-lg bg-rose-500/15 p-1.5 text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {section === 'debrid' && (
        <div className="flex flex-col gap-4">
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
                        const next = { ...debridDraft, [d.id]: { ...d, enabled: !d.enabled } };
                        setDebridDraft(next);
                        onSaveDebrid(next);
                      }}
                      className={`rounded-full px-3 py-0.5 text-[11px] font-bold ${
                        d.enabled ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10 text-slate-400'
                      }`}
                    >
                      {d.enabled ? (d.statusText?.startsWith('Active') ? 'Enabled' : 'Saved') : 'Disabled'}
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={visible ? 'text' : 'password'}
                      value={d.apiKey}
                      onChange={(e) =>
                        setDebridDraft({ ...debridDraft, [d.id]: { ...d, apiKey: e.target.value } })
                      }
                      placeholder="API Key / Token"
                      className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 pr-9 text-xs text-white outline-none focus:border-cyan-400"
                    />
                    <button
                      type="button"
                      onClick={() => setDebridVisible({ ...debridVisible, [d.id]: !visible })}
                      className="absolute right-2.5 top-2 text-slate-400 hover:text-white"
                    >
                      {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`truncate text-[11px] font-semibold ${
                        d.statusText?.startsWith('Active') || d.statusText?.startsWith('Connected') || d.statusText === 'Saved'
                          ? 'text-emerald-300'
                          : d.statusText?.includes('CORS')
                            ? 'text-cyan-300'
                            : d.statusText?.startsWith('Invalid') || d.statusText?.includes('failed')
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
                        className="rounded-full border border-cyan-400/50 px-3 py-1 text-[11px] font-bold text-cyan-300 disabled:opacity-50"
                      >
                        {testingDebridId === d.id ? 'Testing...' : 'Test Key'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const hasKey = Boolean(d.apiKey.trim());
                          const next = {
                            ...debridDraft,
                            [d.id]: {
                              ...d,
                              enabled: hasKey,
                              statusText: hasKey ? 'Saved' : 'Optional',
                            },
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

      {section === 'backup' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/5 p-5">
          <div>
            <h2 className="text-sm font-extrabold text-white">Config Backup & Restore (fluxhub_config.json)</h2>
            <p className="text-xs text-slate-400">
              Export or import all servers, Stremio add-ons, IPTV, and Debrid tokens cleanly.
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
      )}
    </div>
  );
};
