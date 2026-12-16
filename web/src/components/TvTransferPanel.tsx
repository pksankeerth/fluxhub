import React, { useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, Send, Tv } from 'lucide-react';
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
  createTvTransferSession,
  getCloudSyncId,
  loadLocalDownloaderCode,
  loadLocalSmtp,
  sendTvTransferPayload,
  subscribeTvTransferSession,
  TvTransferPayload,
} from '../services/firebaseSync';

interface TvLinkReceiverProps {
  onReceiveSetup: (payload: TvTransferPayload) => void;
}

export const TvLinkReceiver: React.FC<TvLinkReceiverProps> = ({ onReceiveSetup }) => {
  const [pin6, setPin6] = useState<string>('');
  const [status, setStatus] = useState<'loading' | 'waiting' | 'received' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | null = null;
    setStatus('loading');
    setErrorMsg(null);

    createTvTransferSession()
      .then((code) => {
        if (!active) return;
        setPin6(code);
        setStatus('waiting');
        unsubscribe = subscribeTvTransferSession(code, (payload) => {
          if (!active) return;
          setStatus('received');
          onReceiveSetup(payload);
        });
      })
      .catch((err) => {
        if (!active) return;
        setStatus('error');
        setErrorMsg(err instanceof Error ? err.message : 'Unable to generate TV code.');
      });

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [nonce, onReceiveSetup]);

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-cyan-400/30 bg-gradient-to-br from-cyan-500/15 via-slate-900/70 to-slate-950/90 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Tv className="h-5 w-5 text-cyan-400" />
          <h3 className="text-sm font-extrabold text-white">Receive Setup on This TV</h3>
        </div>
        <button
          type="button"
          tabIndex={0}
          data-focusable="true"
          onClick={() => setNonce((n) => n + 1)}
          className="flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold text-slate-200 hover:bg-white/20"
        >
          <RefreshCw className="h-3 w-3" />
          <span>New Code</span>
        </button>
      </div>

      <p className="text-xs text-slate-300">
        On your phone or tablet, open <strong className="text-cyan-300">fluxhub-tv.web.app → Send to TV</strong> and enter this code:
      </p>

      {status === 'received' ? (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-4 text-sm font-extrabold text-emerald-300">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span>Setup received from your mobile/tablet!</span>
        </div>
      ) : status === 'error' ? (
        <p className="text-xs font-semibold text-rose-300">{errorMsg}</p>
      ) : (
        <div className="flex items-center justify-center rounded-2xl border border-white/15 bg-black/40 py-5">
          <span className="font-mono text-5xl font-black tracking-[0.28em] text-cyan-300">
            {status === 'loading' ? '••••••' : pin6}
          </span>
        </div>
      )}

      {status === 'waiting' && (
        <p className="text-center text-[11px] font-semibold text-slate-400">
          Listening live for mobile/tablet transfer...
        </p>
      )}
    </div>
  );
};

interface SendToTvCardProps {
  profiles: FloxProfile[];
  activeProfileId: string;
  servers: Record<ServerType, ServerConnection>;
  iptvConfig: IptvConfig;
  stremioAddons: StremioAddonConfig[];
  debridConfigs: Record<DebridServiceId, DebridConfig>;
  watchlistIds: string[];
  smtpConfig?: SmtpConfig;
}

export const SendToTvCard: React.FC<SendToTvCardProps> = ({
  profiles,
  activeProfileId,
  servers,
  iptvConfig,
  stremioAddons,
  debridConfigs,
  watchlistIds,
  smtpConfig,
}) => {
  const [pin6, setPin6] = useState('');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setFeedback({ ok: true, text: 'Sending to TV...' });
    try {
      const payload: TvTransferPayload = {
        profiles,
        activeProfileId,
        servers,
        iptv: iptvConfig,
        stremioAddons,
        debridConfigs,
        watchlistIds,
        syncId: getCloudSyncId() || undefined,
        smtp: smtpConfig || loadLocalSmtp(),
        downloaderCode: loadLocalDownloaderCode() || undefined,
      };
      await sendTvTransferPayload(pin6, payload);
      setFeedback({ ok: true, text: 'Delivered! Check your TV screen.' });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to send setup to TV.',
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <form
      onSubmit={handleSend}
      className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/5 p-5"
    >
      <div className="flex items-center gap-2">
        <Send className="h-5 w-5 text-cyan-400" />
        <h3 className="text-sm font-extrabold text-white">Send Setup to TV (One-Tap)</h3>
      </div>
      <p className="text-xs text-slate-400">
        Push all profiles, IPTV playlists, Emby/Jellyfin/Silo/WebDAV servers, Stremio add-ons, Debrid keys, and Watchlist straight to your Fire TV.
      </p>

      <input
        value={pin6}
        onChange={(e) => setPin6(e.target.value.replace(/\D/g, '').slice(0, 6))}
        inputMode="numeric"
        maxLength={6}
        data-focusable="true"
        placeholder="Enter 6-digit code shown on your TV"
        className="rounded-xl border border-white/15 bg-black/30 px-4 py-3 text-center font-mono text-2xl font-black tracking-[0.25em] text-white outline-none focus:border-cyan-400"
      />

      <button
        type="submit"
        disabled={sending || pin6.length !== 6}
        data-focusable="true"
        className="flex items-center justify-center gap-2 rounded-full bg-cyan-400 px-5 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-cyan-300 disabled:opacity-50"
      >
        <Send className="h-3.5 w-3.5" />
        <span>{sending ? 'Sending to TV...' : 'Send All Content & Settings to TV'}</span>
      </button>

      {feedback && (
        <p
          className={`text-xs font-semibold ${
            feedback.ok ? 'text-emerald-300' : 'text-rose-300'
          }`}
        >
          {feedback.text}
        </p>
      )}
    </form>
  );
};
